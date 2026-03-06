import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { queryAll, queryOne, execute } from '../lib/db';

const settings = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Get tenant settings
settings.get('/', async (c) => {
  const tenant = c.get('tenant');
  return c.json({
    id: tenant.id,
    firm_name: tenant.firm_name,
    owner_email: tenant.owner_email,
    timezone: tenant.timezone,
    settings: JSON.parse(tenant.settings || '{}'),
  });
});

// Update tenant settings
settings.put('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json();

  await execute(
    c.env.DB,
    'UPDATE tenants SET firm_name = ?, owner_email = ?, timezone = ?, settings = ? WHERE id = ?',
    [
      body.firm_name ?? tenant.firm_name,
      body.owner_email ?? tenant.owner_email,
      body.timezone ?? tenant.timezone,
      body.settings ? JSON.stringify(body.settings) : tenant.settings,
      tenant.id,
    ]
  );

  return c.json({ status: 'updated' });
});

// Get integration statuses
settings.get('/integrations', async (c) => {
  const tenant = c.get('tenant');
  const integrations = await queryAll(
    c.env.DB,
    "SELECT provider, status, last_sync_at, error_message, created_at FROM integrations WHERE tenant_id = ?",
    [tenant.id]
  );
  return c.json({ integrations });
});

// Disconnect an integration
settings.delete('/integrations/:provider', async (c) => {
  const tenant = c.get('tenant');
  const provider = c.req.param('provider');

  await execute(
    c.env.DB,
    "UPDATE integrations SET status = 'revoked', access_token_encrypted = NULL, refresh_token_encrypted = NULL WHERE tenant_id = ? AND provider = ?",
    [tenant.id, provider]
  );

  return c.json({ status: 'disconnected' });
});

// Get attribution rules
settings.get('/rules', async (c) => {
  const tenant = c.get('tenant');
  const rules = await queryAll(
    c.env.DB,
    `SELECT r.*, c.name as client_name
     FROM attribution_rules r
     LEFT JOIN clients c ON r.client_id = c.id
     WHERE r.tenant_id = ?
     ORDER BY r.times_applied DESC`,
    [tenant.id]
  );
  return c.json({ rules });
});

// Get AI cost setting
settings.get('/ai-cost', async (c) => {
  const tenant = c.get('tenant');
  const parsed = JSON.parse(tenant.settings || '{}');
  return c.json({ ai_cost_rate: parsed.ai_cost_rate ?? 0.05 });
});

// Update AI cost setting
settings.put('/ai-cost', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{ ai_cost_rate: number }>();
  const parsed = JSON.parse(tenant.settings || '{}');
  parsed.ai_cost_rate = body.ai_cost_rate;

  await execute(
    c.env.DB,
    'UPDATE tenants SET settings = ? WHERE id = ?',
    [JSON.stringify(parsed), tenant.id]
  );

  return c.json({ status: 'updated', ai_cost_rate: body.ai_cost_rate });
});

// Delete an attribution rule
settings.delete('/rules/:id', async (c) => {
  const tenant = c.get('tenant');
  const id = c.req.param('id');
  await execute(c.env.DB, 'DELETE FROM attribution_rules WHERE id = ? AND tenant_id = ?', [id, tenant.id]);
  return c.json({ status: 'deleted' });
});

export default settings;
