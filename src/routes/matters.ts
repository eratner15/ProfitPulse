import { Hono } from 'hono';
import { Env, Tenant, Matter } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';

const matters = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// List all active matters
matters.get('/', async (c) => {
  const tenant = c.get('tenant');
  const status = c.req.query('status') || 'active';

  const rows = await queryAll<Matter & { client_name: string; attorney_name: string | null }>(
    c.env.DB,
    `SELECT m.*, c.name as client_name, a.name as attorney_name
     FROM matters m
     JOIN clients c ON m.client_id = c.id
     LEFT JOIN attorneys a ON m.assigned_attorney_id = a.id
     WHERE m.tenant_id = ? AND m.status = ?
     ORDER BY m.opened_date DESC`,
    [tenant.id, status]
  );
  return c.json({ matters: rows });
});

// Create matter
matters.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json();
  const id = generateId();

  // Verify client exists and belongs to tenant
  const client = await queryOne(
    c.env.DB,
    'SELECT id FROM clients WHERE id = ? AND tenant_id = ?',
    [body.client_id, tenant.id]
  );
  if (!client) return c.json({ error: 'Client not found' }, 404);

  await execute(
    c.env.DB,
    `INSERT INTO matters (id, tenant_id, client_id, title, matter_type, fee_amount, fee_type, status, assigned_attorney_id, notes, matter_code, budgeted_hours, practice_area)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, tenant.id, body.client_id, body.title, body.matter_type,
     body.fee_amount || null, body.fee_type, body.status || 'active',
     body.assigned_attorney_id || null, body.notes || null,
     body.matter_code || null, body.budgeted_hours || null, body.practice_area || null]
  );

  const matter = await queryOne<Matter>(c.env.DB, 'SELECT * FROM matters WHERE id = ?', [id]);
  return c.json({ matter }, 201);
});

// Update matter
matters.put('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');
  const body = await c.req.json();

  const existing = await queryOne<Matter>(
    c.env.DB,
    'SELECT * FROM matters WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );
  if (!existing) return c.json({ error: 'Matter not found' }, 404);

  await execute(
    c.env.DB,
    `UPDATE matters SET title = ?, matter_type = ?, fee_amount = ?, fee_type = ?,
     status = ?, assigned_attorney_id = ?, notes = ?, closed_date = ?,
     matter_code = ?, budgeted_hours = ?, practice_area = ?
     WHERE id = ? AND tenant_id = ?`,
    [body.title ?? existing.title, body.matter_type ?? existing.matter_type,
     body.fee_amount ?? existing.fee_amount, body.fee_type ?? existing.fee_type,
     body.status ?? existing.status, body.assigned_attorney_id ?? existing.assigned_attorney_id,
     body.notes ?? existing.notes, body.closed_date ?? existing.closed_date,
     body.matter_code ?? (existing as any).matter_code ?? null,
     body.budgeted_hours ?? (existing as any).budgeted_hours ?? null,
     body.practice_area ?? (existing as any).practice_area ?? null,
     id, tenant.id]
  );

  const matter = await queryOne<Matter>(c.env.DB, 'SELECT * FROM matters WHERE id = ?', [id]);
  return c.json({ matter });
});

export default matters;
