import { Hono } from 'hono';
import { Env, Tenant, Attorney } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';

const attorneys = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// List attorneys
attorneys.get('/', async (c) => {
  const tenant = c.get('tenant');
  const rows = await queryAll<Attorney>(
    c.env.DB,
    'SELECT * FROM attorneys WHERE tenant_id = ? ORDER BY name',
    [tenant.id]
  );
  return c.json({ attorneys: rows });
});

// Create attorney
attorneys.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json();
  const id = generateId();

  await execute(
    c.env.DB,
    `INSERT INTO attorneys (id, tenant_id, name, email, role, hourly_cost_rate)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, tenant.id, body.name, body.email, body.role || 'associate', body.hourly_cost_rate]
  );

  const attorney = await queryOne<Attorney>(c.env.DB, 'SELECT * FROM attorneys WHERE id = ?', [id]);
  return c.json({ attorney }, 201);
});

// Update attorney
attorneys.put('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');
  const body = await c.req.json();

  const existing = await queryOne<Attorney>(
    c.env.DB,
    'SELECT * FROM attorneys WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );
  if (!existing) return c.json({ error: 'Attorney not found' }, 404);

  await execute(
    c.env.DB,
    `UPDATE attorneys SET name = ?, email = ?, role = ?, hourly_cost_rate = ?, is_active = ?
     WHERE id = ? AND tenant_id = ?`,
    [body.name ?? existing.name, body.email ?? existing.email, body.role ?? existing.role,
     body.hourly_cost_rate ?? existing.hourly_cost_rate, body.is_active ?? existing.is_active,
     id, tenant.id]
  );

  const attorney = await queryOne<Attorney>(c.env.DB, 'SELECT * FROM attorneys WHERE id = ?', [id]);
  return c.json({ attorney });
});

// Delete (deactivate) attorney
attorneys.delete('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');

  const existing = await queryOne<Attorney>(
    c.env.DB,
    'SELECT * FROM attorneys WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );
  if (!existing) return c.json({ error: 'Attorney not found' }, 404);

  // Check if attorney has activities — soft delete if so, hard delete if not
  const hasActivities = await queryOne(
    c.env.DB,
    'SELECT id FROM activities WHERE attorney_id = ? LIMIT 1',
    [id]
  );

  if (hasActivities) {
    await execute(c.env.DB, 'UPDATE attorneys SET is_active = 0 WHERE id = ? AND tenant_id = ?', [id, tenant.id]);
    return c.json({ status: 'deactivated' });
  } else {
    await execute(c.env.DB, 'DELETE FROM attorneys WHERE id = ? AND tenant_id = ?', [id, tenant.id]);
    return c.json({ status: 'deleted' });
  }
});

export default attorneys;
