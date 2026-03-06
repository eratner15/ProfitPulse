import { Hono } from 'hono';
import { Env, Tenant, Activity } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';

const review = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Get the most recent activity date (for default date picker)
review.get('/latest-date', async (c) => {
  const tenant = c.get('tenant');
  const row = await queryOne<{ latest: string }>(
    c.env.DB,
    "SELECT date(occurred_at) as latest FROM activities WHERE tenant_id = ? ORDER BY occurred_at DESC LIMIT 1",
    [tenant.id]
  );
  return c.json({ date: row?.latest || new Date().toISOString().split('T')[0] });
});

// Get daily activities for review
review.get('/daily', async (c) => {
  const tenant = c.get('tenant');
  const date = c.req.query('date') || new Date().toISOString().split('T')[0];
  const attorneyId = c.req.query('attorney_id');

  let sql = `
    SELECT a.*, c.name as client_name, c.company as client_company,
           m.title as matter_title, att.name as attorney_name
    FROM activities a
    LEFT JOIN clients c ON a.client_id = c.id
    LEFT JOIN matters m ON a.matter_id = m.id
    LEFT JOIN attorneys att ON a.attorney_id = att.id
    WHERE a.tenant_id = ? AND date(a.occurred_at) = ?`;
  const params: any[] = [tenant.id, date];

  if (attorneyId) {
    sql += ' AND a.attorney_id = ?';
    params.push(attorneyId);
  }

  sql += ' ORDER BY a.confidence DESC, a.occurred_at ASC';

  const activities = await queryAll<Activity & {
    client_name: string | null;
    client_company: string | null;
    matter_title: string | null;
    attorney_name: string | null;
  }>(c.env.DB, sql, params);

  // Group by client
  const grouped: Record<string, typeof activities> = {};
  for (const act of activities) {
    const key = act.client_id || 'unattributed';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(act);
  }

  // Summary stats
  const total = activities.length;
  const pending = activities.filter(a => a.status === 'pending').length;
  const approved = activities.filter(a => a.status === 'approved').length;
  const totalMinutes = activities.reduce((sum, a) => sum + a.duration_minutes, 0);

  return c.json({
    date,
    summary: { total, pending, approved, total_minutes: totalMinutes },
    grouped,
  });
});

// Approve single activity
review.post('/approve', async (c) => {
  const tenant = c.get('tenant');
  const { activity_id } = await c.req.json<{ activity_id: string }>();

  const activity = await queryOne<Activity>(
    c.env.DB,
    'SELECT * FROM activities WHERE id = ? AND tenant_id = ?',
    [activity_id, tenant.id]
  );
  if (!activity) return c.json({ error: 'Activity not found' }, 404);

  await execute(
    c.env.DB,
    "UPDATE activities SET status = 'approved', reviewed_at = datetime('now') WHERE id = ?",
    [activity_id]
  );

  return c.json({ status: 'approved', activity_id });
});

// Correct an activity's attribution
review.post('/correct', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{
    activity_id: string;
    client_id: string;
    matter_id?: string;
    activity_type?: string;
    duration_minutes?: number;
    correction_reason?: string;
  }>();

  const activity = await queryOne<Activity>(
    c.env.DB,
    'SELECT * FROM activities WHERE id = ? AND tenant_id = ?',
    [body.activity_id, tenant.id]
  );
  if (!activity) return c.json({ error: 'Activity not found' }, 404);

  // Save original attribution for learning
  const correctedFrom = JSON.stringify({
    client_id: activity.client_id,
    matter_id: activity.matter_id,
    activity_type: activity.activity_type,
    duration_minutes: activity.duration_minutes,
  });

  // Record correction in review_corrections table
  const correctionId = generateId();
  await execute(
    c.env.DB,
    `INSERT INTO review_corrections (id, tenant_id, activity_id, original_client_id, original_matter_id, corrected_client_id, corrected_matter_id, correction_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [correctionId, tenant.id, body.activity_id, activity.client_id, activity.matter_id,
     body.client_id, body.matter_id || activity.matter_id, body.correction_reason || null]
  );

  await execute(
    c.env.DB,
    `UPDATE activities SET client_id = ?, matter_id = ?, activity_type = ?,
     duration_minutes = ?, status = 'corrected', corrected_from = ?,
     reviewed_at = datetime('now')
     WHERE id = ?`,
    [body.client_id, body.matter_id || activity.matter_id,
     body.activity_type || activity.activity_type,
     body.duration_minutes || activity.duration_minutes,
     correctedFrom, body.activity_id]
  );

  // Learn from correction — create attribution rule if we can
  if (activity.raw_data) {
    try {
      const raw = JSON.parse(activity.raw_data);
      if (raw.participants) {
        for (const email of raw.participants) {
          if (email && email.includes('@')) {
            const domain = email.split('@')[1];
            const ruleId = generateId();
            await execute(
              c.env.DB,
              `INSERT OR IGNORE INTO attribution_rules (id, tenant_id, rule_type, match_value, client_id, matter_id, source)
               VALUES (?, ?, 'email_domain', ?, ?, ?, 'learned')`,
              [ruleId, tenant.id, domain, body.client_id, body.matter_id || null]
            );
          }
        }
      }
    } catch {}
  }

  return c.json({ status: 'corrected', activity_id: body.activity_id });
});

// Reject activity
review.post('/reject', async (c) => {
  const tenant = c.get('tenant');
  const { activity_id } = await c.req.json<{ activity_id: string }>();

  await execute(
    c.env.DB,
    "UPDATE activities SET status = 'rejected', reviewed_at = datetime('now') WHERE id = ? AND tenant_id = ?",
    [activity_id, tenant.id]
  );

  return c.json({ status: 'rejected', activity_id });
});

// Approve all high-confidence activities for a day
review.post('/approve-day', async (c) => {
  const tenant = c.get('tenant');
  const { date, attorney_id } = await c.req.json<{ date: string; attorney_id?: string }>();

  let sql = `UPDATE activities SET status = 'approved', reviewed_at = datetime('now')
    WHERE tenant_id = ? AND date(occurred_at) = ? AND status = 'pending' AND confidence = 'high'`;
  const params: any[] = [tenant.id, date];

  if (attorney_id) {
    sql += ' AND attorney_id = ?';
    params.push(attorney_id);
  }

  const result = await execute(c.env.DB, sql, params);

  return c.json({ status: 'approved', count: result.meta.changes });
});

// Bulk correct
review.post('/bulk-correct', async (c) => {
  const tenant = c.get('tenant');
  const { activity_ids, client_id, matter_id } = await c.req.json<{
    activity_ids: string[];
    client_id: string;
    matter_id?: string;
  }>();

  let count = 0;
  for (const id of activity_ids) {
    const result = await execute(
      c.env.DB,
      `UPDATE activities SET client_id = ?, matter_id = ?, status = 'corrected',
       reviewed_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`,
      [client_id, matter_id || null, id, tenant.id]
    );
    count += result.meta.changes;
  }

  return c.json({ status: 'corrected', count });
});

// Bulk approve by activity IDs or by matter_id
review.post('/approve-bulk', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{
    activity_ids?: string[];
    matter_id?: string;
    attorney_id?: string;
    date?: string;
  }>();

  let count = 0;

  if (body.activity_ids && body.activity_ids.length > 0) {
    for (const id of body.activity_ids) {
      const result = await execute(
        c.env.DB,
        `UPDATE activities SET status = 'approved', reviewed_at = datetime('now')
         WHERE id = ? AND tenant_id = ? AND status = 'pending'`,
        [id, tenant.id]
      );
      count += result.meta.changes;
    }
  } else if (body.matter_id || body.attorney_id || body.date) {
    // Approve by matter and/or attorney and/or date (at least one filter required)
    let sql = `UPDATE activities SET status = 'approved', reviewed_at = datetime('now')
      WHERE tenant_id = ? AND status = 'pending'`;
    const params: any[] = [tenant.id];

    if (body.matter_id) {
      sql += ' AND matter_id = ?';
      params.push(body.matter_id);
    }
    if (body.attorney_id) {
      sql += ' AND attorney_id = ?';
      params.push(body.attorney_id);
    }
    if (body.date) {
      sql += ' AND date(occurred_at) = ?';
      params.push(body.date);
    }

    const result = await execute(c.env.DB, sql, params);
    count = result.meta.changes;
  } else {
    return c.json({ error: 'Provide activity_ids or at least one filter (matter_id, attorney_id, date)' }, 400);
  }

  return c.json({ status: 'approved', count });
});

export default review;
