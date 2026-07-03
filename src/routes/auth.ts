import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { Env, Tenant } from '../types';
import { queryOne } from '../lib/db';
import { checkDocketEntitlement } from '../lib/entitlement';

// Auth middleware — validates X-Access-Code header and attaches tenant to context
export const authMiddleware = createMiddleware<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>(async (c, next) => {
  // Single-tenant mode: auto-select the first (only) tenant
  const tenant = await queryOne<Tenant>(
    c.env.DB,
    'SELECT * FROM tenants LIMIT 1',
    []
  );

  if (!tenant) {
    return c.json({ error: 'No tenant configured' }, 500);
  }

  // Docket Suite: enforce bundle entitlement when configured (no-op standalone)
  const entitlement = await checkDocketEntitlement(c.env);
  if (!entitlement.ok) {
    return c.json(
      { error: 'subscription_required', detail: 'This ProfitPulse install is part of a Docket Suite bundle whose subscription is inactive.', upgrade_url: 'https://legal.cafecito-ai.com' },
      402
    );
  }

  c.set('tenant', tenant);
  await next();
});

// Auth routes
const auth = new Hono<{ Bindings: Env }>();

auth.post('/verify', async (c) => {
  const body = await c.req.json<{ access_code: string }>();
  if (!body.access_code) {
    return c.json({ error: 'access_code required' }, 400);
  }

  const tenant = await queryOne<Tenant>(
    c.env.DB,
    'SELECT id, firm_name, owner_email, timezone, created_at FROM tenants WHERE access_code = ?',
    [body.access_code]
  );

  if (!tenant) {
    return c.json({ error: 'Invalid access code' }, 401);
  }

  return c.json({ tenant });
});

export default auth;
