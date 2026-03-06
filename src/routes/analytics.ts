import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { queryAll, queryOne } from '../lib/db';

const analytics = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Main dashboard — monthly profitability
analytics.get('/dashboard', async (c) => {
  const tenant = c.get('tenant');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);
  const prevMonth = getPrevMonth(month);
  const attorneyFilter = c.req.query('attorney_id') || null;
  const matterTypeFilter = c.req.query('matter_type') || null;

  // Build optional WHERE clauses for filters
  const extraWhere: string[] = [];
  const extraParams: any[] = [];
  if (attorneyFilter) {
    extraWhere.push('AND a.attorney_id = ?');
    extraParams.push(attorneyFilter);
  }
  if (matterTypeFilter) {
    extraWhere.push('AND a.matter_id IN (SELECT id FROM matters WHERE matter_type = ?)');
    extraParams.push(matterTypeFilter);
  }
  const filterClause = extraWhere.join(' ');

  // Per-client cost from approved activities this month
  const clientCosts = await queryAll<{
    client_id: string;
    client_name: string;
    company: string | null;
    billing_type: string;
    total_minutes: number;
    total_cost: number;
    activity_count: number;
  }>(
    c.env.DB,
    `SELECT
       c.id as client_id, c.name as client_name, c.company, c.billing_type,
       COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
       COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) as total_cost,
       COUNT(a.id) as activity_count
     FROM clients c
     LEFT JOIN activities a ON a.client_id = c.id
       AND a.tenant_id = c.tenant_id
       AND a.status IN ('approved', 'corrected', 'pending')
       AND strftime('%Y-%m', a.occurred_at) = ?
       ${filterClause}
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     WHERE c.tenant_id = ? AND c.status = 'active'
     GROUP BY c.id
     ORDER BY total_cost DESC`,
    [month, ...extraParams, tenant.id]
  );

  // Per-client revenue from matters
  const clientRevenue = await queryAll<{
    client_id: string;
    revenue: number;
    matter_count: number;
  }>(
    c.env.DB,
    `SELECT
       c.id as client_id,
       COALESCE(SUM(CASE
         WHEN m.fee_type = 'flat_fee' THEN m.fee_amount
         WHEN m.fee_type = 'subscription_allocated' THEN m.fee_amount
         ELSE 0
       END), 0) as revenue,
       COUNT(m.id) as matter_count
     FROM clients c
     LEFT JOIN matters m ON m.client_id = c.id AND m.tenant_id = c.tenant_id
       AND m.status = 'active'
     WHERE c.tenant_id = ?
     GROUP BY c.id`,
    [tenant.id]
  );

  // Previous month costs for trend
  const prevCosts = await queryAll<{ client_id: string; total_cost: number }>(
    c.env.DB,
    `SELECT c.id as client_id,
       COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) as total_cost
     FROM clients c
     LEFT JOIN activities a ON a.client_id = c.id AND a.tenant_id = c.tenant_id
       AND a.status IN ('approved', 'corrected', 'pending')
       AND strftime('%Y-%m', a.occurred_at) = ?
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     WHERE c.tenant_id = ?
     GROUP BY c.id`,
    [prevMonth, tenant.id]
  );

  const prevCostMap = new Map(prevCosts.map(p => [p.client_id, p.total_cost]));
  const revenueMap = new Map(clientRevenue.map(r => [r.client_id, r]));

  // Build client profitability rows
  const clientRows = clientCosts.map(cc => {
    const rev = revenueMap.get(cc.client_id);
    const revenue = rev?.revenue || 0;
    const matterCount = rev?.matter_count || 0;
    const aiCost = cc.activity_count * 0.05;
    const totalCost = cc.total_cost + aiCost;
    const margin = revenue - totalCost;
    const marginPercent = revenue > 0 ? (margin / revenue) * 100 : 0;
    const prevCost = prevCostMap.get(cc.client_id) || 0;

    let alert: string = 'healthy';
    if (marginPercent < 40) alert = 'low_margin';
    else if (marginPercent < 60) alert = 'watch';

    let trend: string = 'stable';
    if (prevCost > 0) {
      const costDelta = cc.total_cost - prevCost;
      if (costDelta < -prevCost * 0.1) trend = 'improving';
      else if (costDelta > prevCost * 0.1) trend = 'declining';
    }

    return {
      client_id: cc.client_id,
      client_name: cc.client_name,
      company: cc.company,
      billing_type: cc.billing_type,
      matters_count: matterCount,
      revenue: Math.round(revenue * 100) / 100,
      attorney_hours: Math.round(cc.total_minutes / 60 * 100) / 100,
      attorney_cost: Math.round(cc.total_cost * 100) / 100,
      ai_cost: Math.round(aiCost * 100) / 100,
      total_cost: Math.round(totalCost * 100) / 100,
      margin: Math.round(margin * 100) / 100,
      margin_percent: Math.round(marginPercent * 10) / 10,
      alert,
      trend,
    };
  });

  // Firm-level summary
  const totalRevenue = clientRows.reduce((s, r) => s + r.revenue, 0);
  const totalCost = clientRows.reduce((s, r) => s + r.total_cost, 0);
  const totalMargin = totalRevenue - totalCost;
  const overallMarginPercent = totalRevenue > 0 ? (totalMargin / totalRevenue) * 100 : 0;

  return c.json({
    month,
    summary: {
      total_revenue: Math.round(totalRevenue * 100) / 100,
      total_cost: Math.round(totalCost * 100) / 100,
      total_margin: Math.round(totalMargin * 100) / 100,
      overall_margin_percent: Math.round(overallMarginPercent * 10) / 10,
    },
    clients: clientRows.sort((a, b) => b.total_cost - a.total_cost),
  });
});

// Dashboard matter-level view
analytics.get('/dashboard/matters', async (c) => {
  const tenant = c.get('tenant');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);

  const rows = await queryAll(
    c.env.DB,
    `SELECT m.id, m.title, m.matter_type, m.fee_amount, m.fee_type, m.status,
       m.matter_code, m.budgeted_hours, m.opened_date,
       c.id as client_id, c.name as client_name,
       att.name as attorney_name,
       COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
       COALESCE(SUM(a.duration_minutes / 60.0 * att2.hourly_cost_rate), 0) as attorney_cost,
       COALESCE(SUM(COALESCE(a.ai_cost, 0.05)), 0) as ai_cost,
       COUNT(a.id) as activity_count,
       MAX(a.occurred_at) as last_activity
     FROM matters m
     JOIN clients c ON m.client_id = c.id
     LEFT JOIN attorneys att ON m.assigned_attorney_id = att.id
     LEFT JOIN activities a ON a.matter_id = m.id AND a.status IN ('approved','corrected','pending')
       AND strftime('%Y-%m', a.occurred_at) = ?
     LEFT JOIN attorneys att2 ON a.attorney_id = att2.id
     WHERE m.tenant_id = ? AND m.status = 'active'
     GROUP BY m.id
     ORDER BY attorney_cost DESC`,
    [month, tenant.id]
  );

  const matters = (rows as any[]).map(r => {
    const revenue = r.fee_amount || 0;
    const totalCost = (r.attorney_cost || 0) + (r.ai_cost || 0);
    const margin = revenue - totalCost;
    const marginPercent = revenue > 0 ? (margin / revenue) * 100 : 0;
    let health = 'healthy';
    if (marginPercent < 40) health = 'low_margin';
    else if (marginPercent < 60) health = 'watch';

    return {
      id: r.id,
      title: r.title,
      matter_code: r.matter_code,
      matter_type: r.matter_type,
      fee_type: r.fee_type,
      client_id: r.client_id,
      client_name: r.client_name,
      attorney_name: r.attorney_name,
      revenue: Math.round(revenue * 100) / 100,
      attorney_cost: Math.round((r.attorney_cost || 0) * 100) / 100,
      ai_cost: Math.round((r.ai_cost || 0) * 100) / 100,
      total_cost: Math.round(totalCost * 100) / 100,
      total_hours: Math.round(((r.total_minutes || 0) / 60) * 100) / 100,
      margin: Math.round(margin * 100) / 100,
      margin_percent: Math.round(marginPercent * 10) / 10,
      last_activity: r.last_activity,
      opened_date: r.opened_date || null,
      activity_count: r.activity_count || 0,
      health,
    };
  });

  const totalRevenue = matters.reduce((s, r) => s + r.revenue, 0);
  const totalCost = matters.reduce((s, r) => s + r.total_cost, 0);
  const totalMargin = totalRevenue - totalCost;

  return c.json({
    month,
    summary: {
      total_revenue: Math.round(totalRevenue * 100) / 100,
      total_cost: Math.round(totalCost * 100) / 100,
      total_margin: Math.round(totalMargin * 100) / 100,
      overall_margin_percent: totalRevenue > 0 ? Math.round((totalMargin / totalRevenue) * 1000) / 10 : 0,
    },
    matters,
  });
});

// Alerts endpoint
analytics.get('/alerts', async (c) => {
  const tenant = c.get('tenant');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().split('T')[0];

  // Per-matter margins
  const matterMargins = await queryAll<{
    id: string; title: string; client_name: string; matter_type: string;
    fee_amount: number; total_cost: number;
  }>(
    c.env.DB,
    `SELECT m.id, m.title, c.name as client_name, m.matter_type, m.fee_amount,
       COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) + COALESCE(SUM(COALESCE(a.ai_cost, 0.05)), 0) as total_cost
     FROM matters m
     JOIN clients c ON m.client_id = c.id
     LEFT JOIN activities a ON a.matter_id = m.id AND a.status IN ('approved','corrected','pending')
       AND strftime('%Y-%m', a.occurred_at) = ?
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     WHERE m.tenant_id = ? AND m.status = 'active'
     GROUP BY m.id`,
    [month, tenant.id]
  );

  const red_matters: any[] = [];
  const yellow_matters: any[] = [];
  for (const m of matterMargins) {
    const revenue = m.fee_amount || 0;
    const margin = revenue - (m.total_cost || 0);
    const marginPct = revenue > 0 ? (margin / revenue) * 100 : (m.total_cost > 0 ? -100 : 0);
    const item = { id: m.id, title: m.title, client_name: m.client_name, matter_type: m.matter_type, margin_percent: Math.round(marginPct * 10) / 10 };
    if (marginPct < 40) red_matters.push(item);
    else if (marginPct < 60) yellow_matters.push(item);
  }

  // Unattributed count
  const unattributed = await queryOne<{ count: number }>(
    c.env.DB,
    `SELECT COUNT(*) as count FROM activities WHERE tenant_id = ? AND client_id IS NULL AND status = 'pending'`,
    [tenant.id]
  );

  // Reviewed today
  const reviewedToday = await queryOne<{ count: number }>(
    c.env.DB,
    `SELECT COUNT(*) as count FROM activities WHERE tenant_id = ? AND date(reviewed_at) = ? AND status IN ('approved','corrected')`,
    [tenant.id, today]
  );

  // Active matters count
  const activeMatters = await queryOne<{ count: number }>(
    c.env.DB,
    `SELECT COUNT(*) as count FROM matters WHERE tenant_id = ? AND status = 'active'`,
    [tenant.id]
  );

  // Avg cost per matter type for outlier detection
  const typeCosts = await queryAll<{ matter_type: string; avg_cost: number }>(
    c.env.DB,
    `SELECT m.matter_type,
       AVG(COALESCE(costs.total_cost, 0)) as avg_cost
     FROM matters m
     LEFT JOIN (
       SELECT a.matter_id, SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost
       FROM activities a JOIN attorneys att ON a.attorney_id = att.id
       WHERE a.tenant_id = ? AND a.status IN ('approved','corrected','pending')
       GROUP BY a.matter_id
     ) costs ON costs.matter_id = m.id
     WHERE m.tenant_id = ? AND m.status = 'active'
     GROUP BY m.matter_type`,
    [tenant.id, tenant.id]
  );
  const avgCostByType = new Map(typeCosts.map(t => [t.matter_type, t.avg_cost]));

  const above_avg_cost_matters = matterMargins.filter(m => {
    const avg = avgCostByType.get(m.matter_type) || 0;
    return avg > 0 && (m.total_cost || 0) > avg * 1.5;
  }).map(m => ({ id: m.id, title: m.title, matter_type: m.matter_type, cost: Math.round((m.total_cost || 0) * 100) / 100 }));

  return c.json({
    red_matters,
    yellow_matters,
    unattributed_count: unattributed?.count || 0,
    reviewed_today: reviewedToday?.count || 0,
    active_matters: activeMatters?.count || 0,
    above_avg_cost_matters,
  });
});

// Matter benchmarks
analytics.get('/matters/:matterId/benchmarks', async (c) => {
  const tenant = c.get('tenant');
  const matterId = c.req.param('matterId');

  const matter = await queryOne<{ matter_type: string; fee_amount: number }>(
    c.env.DB,
    'SELECT matter_type, fee_amount FROM matters WHERE id = ? AND tenant_id = ?',
    [matterId, tenant.id]
  );
  if (!matter) return c.json({ error: 'Matter not found' }, 404);

  // This matter's cost/hours
  const thisMatter = await queryOne<{ total_minutes: number; total_cost: number }>(
    c.env.DB,
    `SELECT COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
       COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) as total_cost
     FROM activities a
     JOIN attorneys att ON a.attorney_id = att.id
     WHERE a.matter_id = ? AND a.tenant_id = ? AND a.status IN ('approved','corrected','pending')`,
    [matterId, tenant.id]
  );

  // Avg across same matter_type
  const avg = await queryOne<{ avg_minutes: number; avg_cost: number; count: number }>(
    c.env.DB,
    `SELECT AVG(costs.total_minutes) as avg_minutes, AVG(costs.total_cost) as avg_cost, COUNT(*) as count
     FROM (
       SELECT m.id, COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
         COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) as total_cost
       FROM matters m
       LEFT JOIN activities a ON a.matter_id = m.id AND a.status IN ('approved','corrected','pending')
       LEFT JOIN attorneys att ON a.attorney_id = att.id
       WHERE m.tenant_id = ? AND m.matter_type = ?
       GROUP BY m.id
     ) costs`,
    [tenant.id, matter.matter_type]
  );

  const thisHours = (thisMatter?.total_minutes || 0) / 60;
  const thisCost = thisMatter?.total_cost || 0;
  const thisMargin = (matter.fee_amount || 0) - thisCost;
  const thisMarginPct = matter.fee_amount ? (thisMargin / matter.fee_amount) * 100 : 0;

  const avgHours = (avg?.avg_minutes || 0) / 60;
  const avgCost = avg?.avg_cost || 0;

  return c.json({
    matter_type: matter.matter_type,
    sample_size: avg?.count || 0,
    avg_hours: Math.round(avgHours * 10) / 10,
    avg_cost: Math.round(avgCost * 100) / 100,
    this_matter_hours: Math.round(thisHours * 10) / 10,
    this_matter_cost: Math.round(thisCost * 100) / 100,
    this_matter_margin: Math.round(thisMargin * 100) / 100,
    this_matter_margin_percent: Math.round(thisMarginPct * 10) / 10,
    delta_hours: Math.round((thisHours - avgHours) * 10) / 10,
    delta_cost: Math.round((thisCost - avgCost) * 100) / 100,
    outlier: avgCost > 0 && thisCost > avgCost * 1.5,
  });
});

// Per-client trend
analytics.get('/client/:clientId', async (c) => {
  const tenant = c.get('tenant');
  const clientId = c.req.param('clientId');
  const months = parseInt(c.req.query('months') || '6');

  const monthList = getLastNMonths(months);

  const data = await queryAll<{
    month: string;
    total_minutes: number;
    total_cost: number;
    activity_count: number;
  }>(
    c.env.DB,
    `SELECT
       strftime('%Y-%m', a.occurred_at) as month,
       SUM(a.duration_minutes) as total_minutes,
       SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost,
       COUNT(a.id) as activity_count
     FROM activities a
     JOIN attorneys att ON a.attorney_id = att.id
     WHERE a.tenant_id = ? AND a.client_id = ? AND a.status IN ('approved', 'corrected', 'pending')
       AND strftime('%Y-%m', a.occurred_at) >= ?
     GROUP BY strftime('%Y-%m', a.occurred_at)
     ORDER BY month`,
    [tenant.id, clientId, monthList[0]]
  );

  return c.json({ client_id: clientId, months: data });
});

// Client recent activities for a given month
analytics.get('/client/:clientId/activities', async (c) => {
  const tenant = c.get('tenant');
  const clientId = c.req.param('clientId');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);

  const activities = await queryAll(
    c.env.DB,
    `SELECT a.description, a.activity_type, a.duration_minutes, a.confidence,
       a.occurred_at, a.status, att.name as attorney_name, m.title as matter_title
     FROM activities a
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     LEFT JOIN matters m ON a.matter_id = m.id
     WHERE a.tenant_id = ? AND a.client_id = ?
       AND strftime('%Y-%m', a.occurred_at) = ?
     ORDER BY a.occurred_at DESC
     LIMIT 15`,
    [tenant.id, clientId, month]
  );

  return c.json({ activities });
});

// Practice area breakdown
analytics.get('/practice-areas', async (c) => {
  const tenant = c.get('tenant');
  const months = parseInt(c.req.query('months') || '6');
  const since = getLastNMonths(months)[0];

  const data = await queryAll(
    c.env.DB,
    `SELECT
       m.matter_type,
       COUNT(DISTINCT m.id) as matter_count,
       AVG(m.fee_amount) as avg_revenue,
       COALESCE(SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate), 0) / NULLIF(COUNT(DISTINCT m.id), 0) as avg_cost
     FROM matters m
     LEFT JOIN activities a ON a.matter_id = m.id AND a.status IN ('approved', 'corrected', 'pending')
       AND strftime('%Y-%m', a.occurred_at) >= ?
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     WHERE m.tenant_id = ?
     GROUP BY m.matter_type
     ORDER BY matter_count DESC`,
    [since, tenant.id]
  );

  return c.json({
    practice_areas: (data as any[]).map(d => ({
      ...d,
      avg_margin_percent: d.avg_revenue > 0
        ? Math.round(((d.avg_revenue - d.avg_cost) / d.avg_revenue) * 1000) / 10
        : 0,
    })),
  });
});

// Per-matter profitability
analytics.get('/matters', async (c) => {
  const tenant = c.get('tenant');
  const month = c.req.query('month') || new Date().toISOString().slice(0, 7);

  const rows = await queryAll(
    c.env.DB,
    `SELECT m.id, m.title, m.matter_type, m.fee_amount, m.fee_type, m.status, m.opened_date,
       c.id as client_id, c.name as client_name,
       att.name as attorney_name,
       COALESCE(SUM(a.duration_minutes), 0) as total_minutes,
       COALESCE(SUM(a.duration_minutes / 60.0 * att2.hourly_cost_rate), 0) as total_cost,
       COUNT(a.id) as activity_count,
       MAX(a.occurred_at) as last_activity
     FROM matters m
     JOIN clients c ON m.client_id = c.id
     LEFT JOIN attorneys att ON m.assigned_attorney_id = att.id
     LEFT JOIN activities a ON a.matter_id = m.id AND a.status IN ('approved','corrected','pending')
       AND strftime('%Y-%m', a.occurred_at) = ?
     LEFT JOIN attorneys att2 ON a.attorney_id = att2.id
     WHERE m.tenant_id = ? AND m.status = 'active'
     GROUP BY m.id
     ORDER BY total_cost DESC`,
    [month, tenant.id]
  );

  const matters = (rows as any[]).map(r => {
    const revenue = r.fee_amount || 0;
    const cost = r.total_cost || 0;
    const margin = revenue - cost;
    const marginPercent = revenue > 0 ? (margin / revenue) * 100 : 0;
    let health = 'healthy';
    if (marginPercent < 40) health = 'low_margin';
    else if (marginPercent < 60) health = 'watch';

    return {
      ...r,
      revenue: Math.round(revenue * 100) / 100,
      total_cost: Math.round(cost * 100) / 100,
      total_hours: Math.round((r.total_minutes / 60) * 100) / 100,
      margin: Math.round(margin * 100) / 100,
      margin_percent: Math.round(marginPercent * 10) / 10,
      health,
    };
  });

  return c.json({ month, matters });
});

// Per-matter staffing breakdown
analytics.get('/matters/:matterId/staffing', async (c) => {
  const tenant = c.get('tenant');
  const matterId = c.req.param('matterId');

  const rows = await queryAll(
    c.env.DB,
    `SELECT att.id as attorney_id, att.name, att.role, att.hourly_cost_rate,
       SUM(a.duration_minutes) as total_minutes,
       SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as cost,
       COUNT(a.id) as activity_count,
       MAX(a.occurred_at) as last_activity,
       SUM(CASE WHEN a.activity_type='drafting' THEN a.duration_minutes ELSE 0 END) as drafting_minutes,
       SUM(CASE WHEN a.activity_type='meeting' THEN a.duration_minutes ELSE 0 END) as meeting_minutes,
       SUM(CASE WHEN a.activity_type='research' THEN a.duration_minutes ELSE 0 END) as research_minutes,
       SUM(CASE WHEN a.activity_type IN ('communication','email') THEN a.duration_minutes ELSE 0 END) as communication_minutes,
       SUM(CASE WHEN a.activity_type='review' THEN a.duration_minutes ELSE 0 END) as review_minutes,
       SUM(CASE WHEN a.activity_type NOT IN ('drafting','meeting','research','communication','email','review') THEN a.duration_minutes ELSE 0 END) as admin_minutes
     FROM activities a
     JOIN attorneys att ON a.attorney_id = att.id
     WHERE a.matter_id = ? AND a.tenant_id = ?
       AND a.status IN ('approved','corrected','pending')
     GROUP BY att.id
     ORDER BY cost DESC`,
    [matterId, tenant.id]
  );

  const totalMinutes = (rows as any[]).reduce((s, r) => s + (r.total_minutes || 0), 0);

  const staffing = (rows as any[]).map(r => ({
    ...r,
    total_hours: Math.round((r.total_minutes / 60) * 100) / 100,
    cost: Math.round(r.cost * 100) / 100,
    percent_of_total: totalMinutes > 0 ? Math.round((r.total_minutes / totalMinutes) * 1000) / 10 : 0,
    drafting_hours: Math.round(((r.drafting_minutes || 0) / 60) * 100) / 100,
    meeting_hours: Math.round(((r.meeting_minutes || 0) / 60) * 100) / 100,
    research_hours: Math.round(((r.research_minutes || 0) / 60) * 100) / 100,
    communication_hours: Math.round(((r.communication_minutes || 0) / 60) * 100) / 100,
    review_hours: Math.round(((r.review_minutes || 0) / 60) * 100) / 100,
    admin_hours: Math.round(((r.admin_minutes || 0) / 60) * 100) / 100,
  }));

  return c.json({ staffing });
});

// Per-matter activity timeline
analytics.get('/matters/:matterId/activities', async (c) => {
  const tenant = c.get('tenant');
  const matterId = c.req.param('matterId');

  const activities = await queryAll(
    c.env.DB,
    `SELECT a.id, a.description, a.activity_type, a.duration_minutes, a.confidence,
       a.occurred_at, a.status, a.ai_reasoning, att.name as attorney_name
     FROM activities a
     LEFT JOIN attorneys att ON a.attorney_id = att.id
     WHERE a.matter_id = ? AND a.tenant_id = ?
       AND a.status IN ('approved','corrected','pending')
     ORDER BY a.occurred_at DESC
     LIMIT 50`,
    [matterId, tenant.id]
  );

  return c.json({ activities });
});

// Dormant clients
analytics.get('/dormant', async (c) => {
  const tenant = c.get('tenant');
  const monthsInactive = parseInt(c.req.query('months_inactive') || '6');
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - monthsInactive);
  const cutoffStr = cutoff.toISOString().split('T')[0];

  const dormant = await queryAll(
    c.env.DB,
    `SELECT id, name, company, last_activity_date, lifetime_revenue
     FROM clients
     WHERE tenant_id = ? AND status = 'active'
       AND (last_activity_date IS NULL OR last_activity_date < ?)
     ORDER BY lifetime_revenue DESC`,
    [tenant.id, cutoffStr]
  );

  const totalLifetimeValue = (dormant as any[]).reduce((s, d) => s + (d.lifetime_revenue || 0), 0);

  return c.json({ dormant, total_lifetime_value: totalLifetimeValue });
});

function getPrevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return d.toISOString().slice(0, 7);
}

function getLastNMonths(n: number): string[] {
  const months: string[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(d.toISOString().slice(0, 7));
  }
  return months;
}

export default analytics;
