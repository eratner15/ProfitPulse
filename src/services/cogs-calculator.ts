import { generateId, queryAll, queryOne, execute } from '../lib/db';

interface ClientCOGS {
  client_id: string;
  client_name: string;
  revenue: number;
  attorney_cost: number;
  ai_cost: number;
  total_cost: number;
  margin: number;
  margin_percent: number;
  total_hours: number;
  matter_count: number;
  alert_level: string;
}

export async function calculateMonthlyCOGS(
  db: D1Database, tenantId: string, month: string
): Promise<ClientCOGS[]> {
  // Get approved activities with attorney costs for the month
  const activityCosts = await queryAll<{
    client_id: string;
    total_minutes: number;
    total_cost: number;
    activity_count: number;
  }>(
    db,
    `SELECT a.client_id,
       SUM(a.duration_minutes) as total_minutes,
       SUM(a.duration_minutes / 60.0 * att.hourly_cost_rate) as total_cost,
       COUNT(a.id) as activity_count
     FROM activities a
     JOIN attorneys att ON a.attorney_id = att.id
     WHERE a.tenant_id = ? AND a.status IN ('approved', 'corrected', 'pending')
       AND a.client_id IS NOT NULL
       AND strftime('%Y-%m', a.occurred_at) = ?
     GROUP BY a.client_id`,
    [tenantId, month]
  );

  // Get client info and matter revenue
  const clients = await queryAll<{
    id: string;
    name: string;
    billing_type: string;
  }>(
    db,
    "SELECT id, name, billing_type FROM clients WHERE tenant_id = ? AND status = 'active'",
    [tenantId]
  );

  const matterRevenue = await queryAll<{
    client_id: string;
    revenue: number;
    matter_count: number;
  }>(
    db,
    `SELECT client_id,
       SUM(CASE WHEN fee_type IN ('flat_fee', 'subscription_allocated') THEN COALESCE(fee_amount, 0) ELSE 0 END) as revenue,
       COUNT(*) as matter_count
     FROM matters WHERE tenant_id = ? AND status = 'active'
     GROUP BY client_id`,
    [tenantId]
  );

  const costMap = new Map(activityCosts.map(a => [a.client_id, a]));
  const revMap = new Map(matterRevenue.map(r => [r.client_id, r]));

  const results: ClientCOGS[] = [];

  for (const client of clients) {
    const cost = costMap.get(client.id);
    const rev = revMap.get(client.id);

    const attorneyCost = cost?.total_cost || 0;
    const aiCost = (cost?.activity_count || 0) * 0.05;
    const totalCost = attorneyCost + aiCost;
    const revenue = rev?.revenue || 0;
    const margin = revenue - totalCost;
    const marginPercent = revenue > 0 ? (margin / revenue) * 100 : 0;

    let alertLevel = 'healthy';
    if (marginPercent < 40) alertLevel = 'low_margin';
    else if (marginPercent < 60) alertLevel = 'watch';

    const row: ClientCOGS = {
      client_id: client.id,
      client_name: client.name,
      revenue,
      attorney_cost: attorneyCost,
      ai_cost: aiCost,
      total_cost: totalCost,
      margin,
      margin_percent: marginPercent,
      total_hours: (cost?.total_minutes || 0) / 60,
      matter_count: rev?.matter_count || 0,
      alert_level: alertLevel,
    };

    // Upsert into monthly_cogs
    const existing = await queryOne(
      db,
      'SELECT id FROM monthly_cogs WHERE tenant_id = ? AND month = ? AND client_id = ?',
      [tenantId, month, client.id]
    );

    if (existing) {
      await execute(
        db,
        `UPDATE monthly_cogs SET revenue = ?, attorney_cost = ?, ai_cost = ?, total_cost = ?,
         margin = ?, margin_percent = ?, total_hours = ?, matter_count = ?, alert_level = ?
         WHERE tenant_id = ? AND month = ? AND client_id = ?`,
        [revenue, attorneyCost, aiCost, totalCost, margin, marginPercent,
         row.total_hours, row.matter_count, alertLevel, tenantId, month, client.id]
      );
    } else {
      await execute(
        db,
        `INSERT INTO monthly_cogs (id, tenant_id, month, client_id, revenue, attorney_cost, ai_cost,
         total_cost, margin, margin_percent, total_hours, matter_count, alert_level)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [generateId(), tenantId, month, client.id, revenue, attorneyCost, aiCost, totalCost,
         margin, marginPercent, row.total_hours, row.matter_count, alertLevel]
      );
    }

    results.push(row);
  }

  return results;
}
