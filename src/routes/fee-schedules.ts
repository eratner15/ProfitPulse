import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';

const feeSchedules = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// List all fee schedules
feeSchedules.get('/', async (c) => {
  const tenant = c.get('tenant');
  const rows = await queryAll(
    c.env.DB,
    'SELECT * FROM fee_schedules WHERE tenant_id = ? ORDER BY matter_type',
    [tenant.id]
  );
  return c.json({ fee_schedules: rows });
});

// Create/upsert fee schedule
feeSchedules.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json();
  const id = generateId();

  await execute(
    c.env.DB,
    `INSERT INTO fee_schedules (id, tenant_id, matter_type, default_fee_amount, fee_type, notes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(tenant_id, matter_type) DO UPDATE SET
       default_fee_amount = excluded.default_fee_amount,
       fee_type = excluded.fee_type,
       notes = excluded.notes`,
    [id, tenant.id, body.matter_type, body.default_fee_amount || null,
     body.fee_type || 'flat_fee', body.notes || null]
  );

  return c.json({ status: 'created', id }, 201);
});

// Update fee schedule
feeSchedules.put('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');
  const body = await c.req.json();

  const existing = await queryOne(
    c.env.DB,
    'SELECT * FROM fee_schedules WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );
  if (!existing) return c.json({ error: 'Fee schedule not found' }, 404);

  await execute(
    c.env.DB,
    `UPDATE fee_schedules SET matter_type = ?, default_fee_amount = ?, fee_type = ?, notes = ?
     WHERE id = ? AND tenant_id = ?`,
    [body.matter_type, body.default_fee_amount, body.fee_type, body.notes || null, id, tenant.id]
  );

  return c.json({ status: 'updated' });
});

// Delete fee schedule
feeSchedules.delete('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');

  await execute(
    c.env.DB,
    'DELETE FROM fee_schedules WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );

  return c.json({ status: 'deleted' });
});

export default feeSchedules;
