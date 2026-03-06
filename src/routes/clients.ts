import { Hono } from 'hono';
import { Env, Tenant, Client } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';

const clients = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// List all clients with summary stats
clients.get('/', async (c) => {
  const tenant = c.get('tenant');
  const rows = await queryAll<Client>(
    c.env.DB,
    `SELECT c.*,
       (SELECT COUNT(*) FROM matters m WHERE m.client_id = c.id AND m.status = 'active') as active_matters,
       (SELECT COUNT(*) FROM activities a WHERE a.client_id = c.id AND a.status = 'approved') as total_activities
     FROM clients c
     WHERE c.tenant_id = ?
     ORDER BY c.name`,
    [tenant.id]
  );
  return c.json({ clients: rows });
});

// Create client
clients.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json();
  const id = generateId();

  await execute(
    c.env.DB,
    `INSERT INTO clients (id, tenant_id, name, company, email, billing_type, status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, tenant.id, body.name, body.company || null, body.email || null,
     body.billing_type, body.status || 'active', body.notes || null]
  );

  const client = await queryOne<Client>(c.env.DB, 'SELECT * FROM clients WHERE id = ?', [id]);
  return c.json({ client }, 201);
});

// Update client
clients.put('/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');
  const body = await c.req.json();

  const existing = await queryOne<Client>(
    c.env.DB,
    'SELECT * FROM clients WHERE id = ? AND tenant_id = ?',
    [id, tenant.id]
  );
  if (!existing) return c.json({ error: 'Client not found' }, 404);

  await execute(
    c.env.DB,
    `UPDATE clients SET name = ?, company = ?, email = ?, billing_type = ?, status = ?, notes = ?
     WHERE id = ? AND tenant_id = ?`,
    [body.name ?? existing.name, body.company ?? existing.company, body.email ?? existing.email,
     body.billing_type ?? existing.billing_type, body.status ?? existing.status,
     body.notes ?? existing.notes, id, tenant.id]
  );

  const client = await queryOne<Client>(c.env.DB, 'SELECT * FROM clients WHERE id = ?', [id]);
  return c.json({ client });
});

// Get matters for a client
clients.get('/:id/matters', async (c) => {
  const tenant = c.get('tenant');
  const clientId = c.req.param('id');

  const matters = await queryAll(
    c.env.DB,
    `SELECT m.*, a.name as attorney_name
     FROM matters m
     LEFT JOIN attorneys a ON m.assigned_attorney_id = a.id
     WHERE m.client_id = ? AND m.tenant_id = ?
     ORDER BY m.opened_date DESC`,
    [clientId, tenant.id]
  );
  return c.json({ matters });
});

export default clients;
