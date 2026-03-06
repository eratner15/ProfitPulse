import { queryAll, queryOne } from '../lib/db';
import { calculateMonthlyCOGS } from './cogs-calculator';

interface DigestData {
  firm_name: string;
  week: string;
  total_revenue: number;
  total_cost: number;
  total_margin: number;
  margin_percent: number;
  clients: {
    name: string;
    revenue: number;
    cost: number;
    margin_percent: number;
    alert: string;
  }[];
  pending_review: number;
  top_alert: string | null;
}

export async function generateDigestData(
  db: D1Database, tenantId: string
): Promise<DigestData> {
  const tenant = await queryOne<{ firm_name: string }>(
    db, 'SELECT firm_name FROM tenants WHERE id = ?', [tenantId]
  );

  const currentMonth = new Date().toISOString().slice(0, 7);
  const cogs = await calculateMonthlyCOGS(db, tenantId, currentMonth);

  const totalRevenue = cogs.reduce((s, c) => s + c.revenue, 0);
  const totalCost = cogs.reduce((s, c) => s + c.total_cost, 0);
  const totalMargin = totalRevenue - totalCost;
  const marginPercent = totalRevenue > 0 ? (totalMargin / totalRevenue) * 100 : 0;

  // Get pending review count
  const pending = await queryOne<{ count: number }>(
    db,
    "SELECT COUNT(*) as count FROM activities WHERE tenant_id = ? AND status = 'pending'",
    [tenantId]
  );

  const lowMarginClients = cogs.filter(c => c.alert_level === 'low_margin');

  // Get current week string
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  const week = weekStart.toISOString().split('T')[0];

  return {
    firm_name: tenant?.firm_name || 'Your Firm',
    week,
    total_revenue: totalRevenue,
    total_cost: totalCost,
    total_margin: totalMargin,
    margin_percent: marginPercent,
    clients: cogs
      .sort((a, b) => a.margin_percent - b.margin_percent)
      .slice(0, 10)
      .map(c => ({
        name: c.client_name,
        revenue: c.revenue,
        cost: c.total_cost,
        margin_percent: c.margin_percent,
        alert: c.alert_level,
      })),
    pending_review: pending?.count || 0,
    top_alert: lowMarginClients.length > 0
      ? `${lowMarginClients.length} client${lowMarginClients.length > 1 ? 's' : ''} below 40% margin: ${lowMarginClients.map(c => c.client_name).join(', ')}`
      : null,
  };
}

function buildDigestHtml(data: DigestData): string {
  const fmt = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
  const alertColor = (a: string) => a === 'low_margin' ? '#C62828' : a === 'watch' ? '#F57F17' : '#2E7D32';

  return `
<!DOCTYPE html>
<html>
<head><style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a1a2e; margin: 0; padding: 0; background: #FAF8F4; }
  .container { max-width: 600px; margin: 0 auto; padding: 24px; }
  .header { text-align: center; padding: 20px 0; border-bottom: 2px solid #B8963E; margin-bottom: 24px; }
  .header h1 { font-size: 22px; margin: 0; color: #1a1a2e; }
  .header p { color: #B8963E; font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; margin: 4px 0 0; }
  .summary { display: flex; justify-content: space-between; margin-bottom: 24px; }
  .stat { text-align: center; flex: 1; }
  .stat .label { font-size: 11px; text-transform: uppercase; color: #4a4a5a; letter-spacing: 0.08em; }
  .stat .value { font-size: 24px; font-weight: 700; font-family: 'Courier New', monospace; }
  .alert { background: #fff8e1; border-left: 4px solid #F57F17; padding: 12px 16px; margin-bottom: 20px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  th { text-align: left; padding: 8px; font-size: 11px; text-transform: uppercase; color: #4a4a5a; border-bottom: 2px solid rgba(26,26,46,0.1); }
  th.num { text-align: right; }
  td { padding: 8px; font-size: 13px; border-bottom: 1px solid rgba(26,26,46,0.1); }
  td.num { text-align: right; font-family: 'Courier New', monospace; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50; }
  .footer { text-align: center; font-size: 12px; color: #4a4a5a; padding-top: 20px; border-top: 1px solid rgba(26,26,46,0.1); }
</style></head>
<body>
<div class="container">
  <div class="header">
    <h1>ProfitPulse Weekly Digest</h1>
    <p>${data.firm_name} — Week of ${data.week}</p>
  </div>

  <table><tr>
    <td style="text-align:center"><div style="font-size:11px;text-transform:uppercase;color:#4a4a5a">Revenue</div><div style="font-size:22px;font-weight:700;font-family:monospace">${fmt(data.total_revenue)}</div></td>
    <td style="text-align:center"><div style="font-size:11px;text-transform:uppercase;color:#4a4a5a">Cost</div><div style="font-size:22px;font-weight:700;font-family:monospace">${fmt(data.total_cost)}</div></td>
    <td style="text-align:center"><div style="font-size:11px;text-transform:uppercase;color:#4a4a5a">Margin</div><div style="font-size:22px;font-weight:700;font-family:monospace;color:${data.margin_percent >= 60 ? '#2E7D32' : data.margin_percent >= 40 ? '#F57F17' : '#C62828'}">${data.margin_percent.toFixed(1)}%</div></td>
  </tr></table>

  ${data.top_alert ? `<div class="alert">${data.top_alert}</div>` : ''}
  ${data.pending_review > 0 ? `<div class="alert" style="border-color:#B8963E">${data.pending_review} activities awaiting review</div>` : ''}

  <table>
    <thead><tr><th>Client</th><th class="num">Revenue</th><th class="num">Cost</th><th class="num">Margin</th></tr></thead>
    <tbody>
      ${data.clients.map(c => `
        <tr>
          <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${alertColor(c.alert)};margin-right:6px;vertical-align:middle"></span>${c.name}</td>
          <td class="num">${fmt(c.revenue)}</td>
          <td class="num">${fmt(c.cost)}</td>
          <td class="num" style="color:${alertColor(c.alert)}">${c.margin_percent.toFixed(1)}%</td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  <div class="footer">
    <p>Powered by <strong>ProfitPulse</strong> from Cafecito AI</p>
    <p><a href="https://profitpulse.cafecito-ai.com">Open Dashboard</a></p>
  </div>
</div>
</body>
</html>`;
}

export async function sendWeeklyDigest(
  db: D1Database, tenantId: string, resendApiKey: string
): Promise<{ success: boolean; error?: string }> {
  if (!resendApiKey) return { success: false, error: 'Resend API key not configured' };

  const tenant = await queryOne<{ owner_email: string | null; firm_name: string }>(
    db, 'SELECT owner_email, firm_name FROM tenants WHERE id = ?', [tenantId]
  );
  if (!tenant?.owner_email) return { success: false, error: 'No owner email configured' };

  const data = await generateDigestData(db, tenantId);
  const html = buildDigestHtml(data);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resendApiKey}`,
    },
    body: JSON.stringify({
      from: 'ProfitPulse <pulse@cafecito-ai.com>',
      to: [tenant.owner_email],
      subject: `ProfitPulse Weekly Digest — ${data.firm_name}`,
      html,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { success: false, error: `Resend error: ${err}` };
  }

  return { success: true };
}
