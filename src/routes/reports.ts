import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { queryAll, queryOne } from '../lib/db';
import { generateDigestData, sendWeeklyDigest } from '../services/digest-mailer';
import { getTenantSecret } from './setup';

const reports = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Get weekly digest data
reports.get('/weekly-digest', async (c) => {
  const tenant = c.get('tenant');
  const data = await generateDigestData(c.env.DB, tenant.id);
  return c.json(data);
});

// Send weekly digest email
reports.post('/send-digest', async (c) => {
  const tenant = c.get('tenant');
  const resendKey = await getTenantSecret(c.env.DB, tenant.id, 'resend_api_key', c.env.ENCRYPTION_KEY) || c.env.RESEND_API_KEY;
  const result = await sendWeeklyDigest(c.env.DB, tenant.id, resendKey);
  return c.json(result);
});

// CSV export of approved activities for a month
// Supports both X-Access-Code header and ?code= query param (for browser link clicks)
reports.get('/export', async (c) => {
  const tenant = c.get('tenant');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);

  const activities = await queryAll<{
    occurred_at: string;
    attorney_name: string;
    client_name: string;
    matter_title: string;
    activity_type: string;
    description: string;
    duration_minutes: number;
    confidence: string;
    status: string;
  }>(
    c.env.DB,
    `SELECT a.occurred_at, att.name as attorney_name, c.name as client_name,
       m.title as matter_title, a.activity_type, a.description,
       a.duration_minutes, a.confidence, a.status
     FROM activities a
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     LEFT JOIN clients c ON a.client_id = c.id
     LEFT JOIN matters m ON a.matter_id = m.id
     WHERE a.tenant_id = ? AND a.status IN ('approved', 'corrected')
       AND strftime('%Y-%m', a.occurred_at) = ?
     ORDER BY a.occurred_at`,
    [tenant.id, month]
  );

  // Build CSV
  const headers = ['Date', 'Attorney', 'Client', 'Matter', 'Type', 'Description', 'Duration (min)', 'Confidence', 'Status'];
  const csvQuote = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
  const rows = activities.map(a => [
    csvQuote(a.occurred_at), csvQuote(a.attorney_name), csvQuote(a.client_name), csvQuote(a.matter_title),
    csvQuote(a.activity_type), csvQuote(a.description),
    a.duration_minutes, csvQuote(a.confidence), csvQuote(a.status),
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="profitpulse-${month}.csv"`,
    },
  });
});

// Pricing intelligence
reports.get('/pricing-intelligence', async (c) => {
  const tenant = c.get('tenant');

  const data = await queryAll<{
    matter_type: string;
    avg_fee: number;
    avg_cost: number;
    avg_margin_percent: number;
    count: number;
    min_cost: number;
    max_cost: number;
  }>(
    c.env.DB,
    `SELECT m.matter_type,
       AVG(m.fee_amount) as avg_fee,
       AVG(COALESCE(costs.total_cost, 0)) as avg_cost,
       CASE WHEN AVG(m.fee_amount) > 0
         THEN ((AVG(m.fee_amount) - AVG(COALESCE(costs.total_cost, 0))) / AVG(m.fee_amount)) * 100
         ELSE 0 END as avg_margin_percent,
       COUNT(DISTINCT m.id) as count,
       MIN(COALESCE(costs.total_cost, 0)) as min_cost,
       MAX(COALESCE(costs.total_cost, 0)) as max_cost
     FROM matters m
     LEFT JOIN (
       SELECT a.matter_id, SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost
       FROM activities a
       JOIN attorneys att ON a.attorney_id = att.id
       WHERE a.tenant_id = ? AND a.status IN ('approved', 'corrected', 'pending')
       GROUP BY a.matter_id
     ) costs ON costs.matter_id = m.id
     WHERE m.tenant_id = ? AND m.fee_amount > 0
     GROUP BY m.matter_type
     HAVING count > 0
     ORDER BY avg_margin_percent ASC`,
    [tenant.id, tenant.id]
  );

  const recommendations = data.map(d => {
    let recommendation = '';
    if (d.avg_margin_percent < 40) {
      const suggestedFee = d.avg_cost / 0.6; // target 60% margin
      recommendation = `Consider raising ${d.matter_type} fees to ~$${Math.round(suggestedFee).toLocaleString()} (currently avg $${Math.round(d.avg_fee).toLocaleString()})`;
    } else if (d.avg_margin_percent > 80) {
      recommendation = `Strong margin on ${d.matter_type} — consider competitive pricing or premium positioning`;
    }
    return { ...d, recommendation };
  });

  return c.json({ pricing: recommendations });
});

export default reports;
