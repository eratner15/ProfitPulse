import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { Env, Tenant, HonoVariables } from '../types';
import { queryOne } from '../lib/db';

type AppEnv = { Bindings: Env; Variables: HonoVariables };

// ─── JWT using SubtleCrypto HS256 — no external deps ─────────────────────────

async function signJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const enc = new TextEncoder();
  const b64url = (buf: ArrayBuffer | Uint8Array) =>
    btoa(String.fromCharCode(...new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const h = b64url(enc.encode(JSON.stringify(header)));
  const p = b64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${h}.${p}`));
  return `${h}.${p}.${b64url(sig)}`;
}

async function verifyJwt(token: string, secret: string): Promise<Record<string, unknown> | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
  );
  const sigBuf = Uint8Array.from(atob(parts[2].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const valid = await crypto.subtle.verify('HMAC', key, sigBuf, enc.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) return null;
  const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
  if (payload.exp && Date.now() / 1000 > payload.exp) return null;
  return payload;
}

// ─── Auth middleware — validates JWT Bearer token ─────────────────────────────

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const path = c.req.path;

  // Public routes — no auth required
  if (path === '/api/auth/login' || path === '/api/auth/verify' || path === '/api/health' ||
      path === '/' || path === '/capture' || path === '/review' || path === '/settings' ||
      path === '/setup' || path === '/overview' || path === '/matters' || path === '/presentation' ||
      path.startsWith('/api/setup/google/callback')) {
    // For protected pages, still attach tenant if token present (for API calls from frontend)
    if (!path.startsWith('/api/')) {
      return next();
    }
  }

  // Check for Authorization header
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    // Fall back to X-Access-Code for backward compatibility during migration
    const accessCode = c.req.header('X-Access-Code');
    if (accessCode) {
      const tenant = await queryOne<Tenant>(
        c.env.DB,
        'SELECT * FROM tenants WHERE access_code = ?',
        [accessCode]
      );
      if (tenant) {
        c.set('tenant', tenant);
        c.set('admin', true);
        return next();
      }
    }
    return c.json({ error: 'Authentication required' }, 401);
  }

  const token = authHeader.slice(7);
  const payload = await verifyJwt(token, c.env.ADMIN_JWT_SECRET);
  if (!payload) {
    return c.json({ error: 'Invalid or expired token' }, 401);
  }

  // Attach tenant from JWT payload
  const tenantId = payload.tenant_id as string | undefined;
  const tenant = tenantId
    ? await queryOne<Tenant>(c.env.DB, 'SELECT * FROM tenants WHERE id = ?', [tenantId])
    : await queryOne<Tenant>(c.env.DB, 'SELECT * FROM tenants LIMIT 1', []);

  if (!tenant) {
    return c.json({ error: 'Tenant not found' }, 404);
  }

  c.set('tenant', tenant);
  c.set('admin', true);
  await next();
});

// ─── Auth routes ──────────────────────────────────────────────────────────────

const auth = new Hono<AppEnv>();

// POST /api/auth/login — password-based login, returns JWT
auth.post('/login', async (c) => {
  const body = await c.req.json<{ password?: string; access_code?: string }>().catch(() => ({} as { password?: string; access_code?: string }));

  // Support both password and access_code login
  if (body.password) {
    if (body.password !== c.env.ADMIN_PASSWORD) {
      return c.json({ error: 'Invalid password' }, 401);
    }
  } else if (body.access_code) {
    const tenant = await queryOne<Tenant>(
      c.env.DB,
      'SELECT * FROM tenants WHERE access_code = ?',
      [body.access_code]
    );
    if (!tenant) {
      return c.json({ error: 'Invalid access code' }, 401);
    }
    // Issue token with tenant_id
    const token = await signJwt({
      sub: 'admin',
      role: 'admin',
      tenant_id: tenant.id,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 86400 * 7,
    }, c.env.ADMIN_JWT_SECRET);
    return c.json({ token, tenant: { id: tenant.id, firm_name: tenant.firm_name, timezone: tenant.timezone } });
  } else {
    return c.json({ error: 'Password or access_code required' }, 400);
  }

  // Password login — single-tenant, get first tenant
  const tenant = await queryOne<Tenant>(c.env.DB, 'SELECT * FROM tenants LIMIT 1', []);
  const token = await signJwt({
    sub: 'admin',
    role: 'admin',
    tenant_id: tenant?.id,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 86400 * 7,
  }, c.env.ADMIN_JWT_SECRET);

  return c.json({
    token,
    tenant: tenant ? { id: tenant.id, firm_name: tenant.firm_name, timezone: tenant.timezone } : null,
  });
});

// POST /api/auth/verify — validate existing token (for frontend session checks)
auth.post('/verify', async (c) => {
  const authHeader = c.req.header('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'No token provided' }, 401);
  }

  const payload = await verifyJwt(authHeader.slice(7), c.env.ADMIN_JWT_SECRET);
  if (!payload) {
    return c.json({ error: 'Invalid or expired token' }, 401);
  }

  const tenantId = payload.tenant_id as string | undefined;
  const tenant = tenantId
    ? await queryOne<Tenant>(c.env.DB, 'SELECT id, firm_name, timezone FROM tenants WHERE id = ?', [tenantId])
    : await queryOne<Tenant>(c.env.DB, 'SELECT id, firm_name, timezone FROM tenants LIMIT 1', []);

  return c.json({ valid: true, tenant });
});

export default auth;
