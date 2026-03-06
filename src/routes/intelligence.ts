import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { queryAll, queryOne, execute } from '../lib/db';
import { attributeActivities } from '../services/ai-attributor';
import { getTenantSecret } from './setup';

const intelligence = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Batch AI attribution for unattributed activities
intelligence.post('/attribute-pending', async (c) => {
  const tenant = c.get('tenant');
  const limit = parseInt(c.req.query('limit') || '20');

  // Get pending unattributed activities
  const pending = await queryAll<{
    id: string; source: string; description: string; raw_data: string | null;
    occurred_at: string; duration_minutes: number;
  }>(
    c.env.DB,
    `SELECT id, source, description, raw_data, occurred_at, duration_minutes
     FROM activities
     WHERE tenant_id = ? AND status = 'pending' AND client_id IS NULL
     ORDER BY occurred_at DESC LIMIT ?`,
    [tenant.id, limit]
  );

  if (!pending.length) return c.json({ attributed: 0, message: 'No pending activities to attribute' });

  // Load context
  const [clients, matters] = await Promise.all([
    queryAll<{ id: string; name: string; company: string | null; email: string | null }>(
      c.env.DB,
      "SELECT id, name, company, email FROM clients WHERE tenant_id = ? AND status = 'active'",
      [tenant.id]
    ),
    queryAll<{ id: string; client_id: string; title: string; matter_type: string; status: string }>(
      c.env.DB,
      "SELECT id, client_id, title, matter_type, status FROM matters WHERE tenant_id = ? AND status = 'active'",
      [tenant.id]
    ),
  ]);

  // Format for AI
  const activities = pending.map(p => {
    const raw = p.raw_data ? JSON.parse(p.raw_data) : {};
    return {
      source: p.source,
      raw_description: p.description,
      participants: raw.participants || [],
      timestamp: p.occurred_at,
      duration_hint: p.duration_minutes,
    };
  });

  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;
  const results = await attributeActivities(
    apiKey,
    activities,
    { clients, matters, attorneys: [], rules: [] }
  );

  // Update activities with attributions
  let attributed = 0;
  for (let i = 0; i < Math.min(results.length, pending.length); i++) {
    const result = results[i];
    const activity = pending[i];
    if (!result.client_id) continue;

    await execute(
      c.env.DB,
      `UPDATE activities SET client_id = ?, matter_id = ?, activity_type = ?,
       confidence = ?, ai_reasoning = ? WHERE id = ?`,
      [result.client_id, result.matter_id, result.activity_type,
       result.confidence, JSON.stringify({ reasoning: result.reasoning }),
       activity.id]
    );
    attributed++;
  }

  return c.json({ attributed, total: pending.length });
});

// Pricing intelligence
intelligence.get('/pricing', async (c) => {
  const tenant = c.get('tenant');

  const data = await queryAll<{
    matter_type: string;
    avg_fee: number;
    avg_cost: number;
    count: number;
  }>(
    c.env.DB,
    `SELECT m.matter_type,
       AVG(m.fee_amount) as avg_fee,
       AVG(COALESCE(costs.total_cost, 0)) as avg_cost,
       COUNT(DISTINCT m.id) as count
     FROM matters m
     LEFT JOIN (
       SELECT a.matter_id, SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost
       FROM activities a
       JOIN attorneys att ON a.attorney_id = att.id
       WHERE a.tenant_id = ? AND a.status IN ('approved', 'corrected', 'pending')
       GROUP BY a.matter_id
     ) costs ON costs.matter_id = m.id
     WHERE m.tenant_id = ? AND m.fee_amount > 0
     GROUP BY m.matter_type`,
    [tenant.id, tenant.id]
  );

  return c.json({
    insights: data.map(d => {
      const marginPct = d.avg_fee > 0 ? ((d.avg_fee - d.avg_cost) / d.avg_fee) * 100 : 0;
      return {
        matter_type: d.matter_type,
        avg_fee: Math.round(d.avg_fee),
        avg_cost: Math.round(d.avg_cost),
        avg_margin_percent: Math.round(marginPct * 10) / 10,
        count: d.count,
        recommendation: marginPct < 40
          ? `Your ${d.matter_type.replace(/_/g, ' ')} matters cost ~$${Math.round(d.avg_cost)} on average. At $${Math.round(d.avg_fee)} fee, margin is only ${Math.round(marginPct)}%. Consider $${Math.round(d.avg_cost / 0.6)} for 60% target margin.`
          : marginPct > 80
          ? `Strong ${Math.round(marginPct)}% margin on ${d.matter_type.replace(/_/g, ' ')} — well priced.`
          : `Healthy ${Math.round(marginPct)}% margin on ${d.matter_type.replace(/_/g, ' ')}.`,
      };
    }),
  });
});

// Attorney efficiency
intelligence.get('/attorney-efficiency', async (c) => {
  const tenant = c.get('tenant');
  const months = c.req.query('months') || '3';
  const since = new Date();
  since.setMonth(since.getMonth() - parseInt(months));

  const data = await queryAll(
    c.env.DB,
    `SELECT att.id, att.name, att.role, att.hourly_cost_rate,
       COUNT(DISTINCT a.id) as total_activities,
       COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
       COUNT(DISTINCT a.matter_id) as matters_touched,
       COUNT(DISTINCT a.client_id) as clients_served,
       COALESCE(SUM(DISTINCT CASE WHEN m.fee_amount > 0 THEN m.fee_amount ELSE 0 END), 0) as revenue_generated,
       SUM(CASE WHEN a.status = 'approved' AND a.reviewed_at IS NULL THEN 1 ELSE 0 END) as auto_approved_count,
       SUM(CASE WHEN a.status = 'corrected' THEN 1 ELSE 0 END) as corrected_count
     FROM attorneys att
     LEFT JOIN activities a ON a.attorney_id = att.id
       AND a.status IN ('approved', 'corrected', 'pending')
       AND a.occurred_at >= ?
     LEFT JOIN matters m ON a.matter_id = m.id
     WHERE att.tenant_id = ?
     GROUP BY att.id`,
    [since.toISOString(), tenant.id]
  );

  // Get avg margin per attorney's matters
  const marginData = await queryAll<{ attorney_id: string; avg_margin: number }>(
    c.env.DB,
    `SELECT m.assigned_attorney_id as attorney_id,
       AVG(CASE WHEN m.fee_amount > 0 THEN
         ((m.fee_amount - COALESCE(costs.total_cost, 0)) / m.fee_amount) * 100
       ELSE 0 END) as avg_margin
     FROM matters m
     LEFT JOIN (
       SELECT a.matter_id, SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost
       FROM activities a JOIN attorneys att ON a.attorney_id = att.id
       WHERE a.tenant_id = ? AND a.status IN ('approved','corrected','pending')
       GROUP BY a.matter_id
     ) costs ON costs.matter_id = m.id
     WHERE m.tenant_id = ? AND m.assigned_attorney_id IS NOT NULL
     GROUP BY m.assigned_attorney_id`,
    [tenant.id, tenant.id]
  );
  const marginMap = new Map(marginData.map(m => [m.attorney_id, m.avg_margin]));

  return c.json({
    attorneys: (data as any[]).map(d => {
      const totalHours = Math.round(d.total_minutes / 60 * 10) / 10;
      const costGenerated = Math.round(d.total_minutes / 60 * d.hourly_cost_rate);
      const pctAutoApproved = d.total_activities > 0 ? Math.round((d.auto_approved_count / d.total_activities) * 1000) / 10 : 0;
      const pctCorrected = d.total_activities > 0 ? Math.round((d.corrected_count / d.total_activities) * 1000) / 10 : 0;
      return {
        ...d,
        total_hours: totalHours,
        activity_count: d.total_activities,
        cost_generated: costGenerated,
        revenue_generated: d.revenue_generated,
        efficiency_ratio: costGenerated > 0 ? Math.round(d.revenue_generated / costGenerated * 10) / 10 : 0,
        avg_hours_per_matter: d.matters_touched > 0
          ? Math.round(d.total_minutes / 60 / d.matters_touched * 10) / 10
          : 0,
        avg_margin_on_matters: Math.round((marginMap.get(d.id) || 0) * 10) / 10,
        pct_auto_approved: pctAutoApproved,
        pct_corrected: pctCorrected,
      };
    }),
  });
});

export default intelligence;
