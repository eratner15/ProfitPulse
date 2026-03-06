import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { queryAll } from '../lib/db';
import { syncGoogle } from '../services/google-sync';
import { syncHighLevel } from '../services/highlevel-sync';
import { syncMonday } from '../services/monday-sync';
import { getTenantSecret } from './setup';
import { attributeActivities } from '../services/ai-attributor';

const sync = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Manual Google sync trigger (uses tenant's OAuth tokens + credentials)
sync.post('/google', async (c) => {
  const tenant = c.get('tenant');
  // Google sync uses tokens stored in integrations table, but needs tenant's
  // client_id/secret for token refresh — pass via env override
  const clientId = await getTenantSecret(c.env.DB, tenant.id, 'google_client_id', c.env.ENCRYPTION_KEY) || c.env.GOOGLE_CLIENT_ID;
  const clientSecret = await getTenantSecret(c.env.DB, tenant.id, 'google_client_secret', c.env.ENCRYPTION_KEY) || c.env.GOOGLE_CLIENT_SECRET;

  const envOverride = { ...c.env, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret };
  const result = await syncGoogle(c.env.DB, tenant.id, envOverride as Env);
  return c.json(result);
});

// Manual HighLevel sync trigger (uses tenant's API key)
sync.post('/highlevel', async (c) => {
  const tenant = c.get('tenant');
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'highlevel_api_key', c.env.ENCRYPTION_KEY) || c.env.HIGHLEVEL_API_KEY;
  const result = await syncHighLevel(c.env.DB, tenant.id, apiKey);
  return c.json(result);
});

// Manual monday.com sync trigger (uses tenant's API key)
sync.post('/monday', async (c) => {
  const tenant = c.get('tenant');
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'monday_api_key', c.env.ENCRYPTION_KEY) || c.env.MONDAY_API_KEY;
  const result = await syncMonday(c.env.DB, tenant.id, apiKey);
  return c.json(result);
});

// Sync status for all providers (enhanced with record counts)
sync.get('/status', async (c) => {
  const tenant = c.get('tenant');
  const integrations = await queryAll<{
    provider: string; status: string; last_sync_at: string | null; error_message: string | null; config: string;
  }>(c.env.DB, 'SELECT provider, status, last_sync_at, error_message, config FROM integrations WHERE tenant_id = ?', [tenant.id]);

  // Get record counts per source
  const sourceCounts = await queryAll<{ source: string; count: number }>(
    c.env.DB,
    `SELECT source, COUNT(*) as count FROM activities WHERE tenant_id = ? GROUP BY source`,
    [tenant.id]
  );
  const countMap = new Map(sourceCounts.map(s => [s.source, s.count]));

  const enhanced = integrations.map(i => ({
    ...i,
    records_pulled: countMap.get(i.provider) || 0,
  }));

  return c.json({ integrations: enhanced });
});

// Sync all providers at once
sync.post('/all', async (c) => {
  const tenant = c.get('tenant');
  const results: Record<string, any> = {};

  // Google
  try {
    const clientId = await getTenantSecret(c.env.DB, tenant.id, 'google_client_id', c.env.ENCRYPTION_KEY) || c.env.GOOGLE_CLIENT_ID;
    const clientSecret = await getTenantSecret(c.env.DB, tenant.id, 'google_client_secret', c.env.ENCRYPTION_KEY) || c.env.GOOGLE_CLIENT_SECRET;
    if (clientId && clientSecret) {
      const envOverride = { ...c.env, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret };
      results.google = await syncGoogle(c.env.DB, tenant.id, envOverride as Env);
    }
  } catch (e) { results.google = { success: false, error: String(e) }; }

  // HighLevel
  try {
    const hlKey = await getTenantSecret(c.env.DB, tenant.id, 'highlevel_api_key', c.env.ENCRYPTION_KEY) || c.env.HIGHLEVEL_API_KEY;
    if (hlKey) results.highlevel = await syncHighLevel(c.env.DB, tenant.id, hlKey);
  } catch (e) { results.highlevel = { success: false, error: String(e) }; }

  // monday.com
  try {
    const mondayKey = await getTenantSecret(c.env.DB, tenant.id, 'monday_api_key', c.env.ENCRYPTION_KEY) || c.env.MONDAY_API_KEY;
    if (mondayKey) results.monday = await syncMonday(c.env.DB, tenant.id, mondayKey);
  } catch (e) { results.monday = { success: false, error: String(e) }; }

  return c.json(results);
});

// Auto-attribute all unattributed synced activities
sync.post('/attribute', async (c) => {
  const tenant = c.get('tenant');

  const pending = await queryAll<{
    id: string; source: string; description: string; raw_data: string | null;
    occurred_at: string; duration_minutes: number;
  }>(c.env.DB,
    `SELECT id, source, description, raw_data, occurred_at, duration_minutes
     FROM activities WHERE tenant_id = ? AND status = 'pending' AND client_id IS NULL
     ORDER BY occurred_at DESC LIMIT 20`,
    [tenant.id]);

  if (!pending.length) return c.json({ attributed: 0 });

  const [clients, matters] = await Promise.all([
    queryAll<{ id: string; name: string; company: string | null; email: string | null }>(
      c.env.DB, "SELECT id, name, company, email FROM clients WHERE tenant_id = ? AND status = 'active'", [tenant.id]),
    queryAll<{ id: string; client_id: string; title: string; matter_type: string; status: string }>(
      c.env.DB, "SELECT id, client_id, title, matter_type, status FROM matters WHERE tenant_id = ? AND status = 'active'", [tenant.id]),
  ]);

  const activities = pending.map(p => {
    const raw = p.raw_data ? JSON.parse(p.raw_data) : {};
    return { source: p.source, raw_description: p.description, participants: raw.participants || [], timestamp: p.occurred_at, duration_hint: p.duration_minutes };
  });

  let results;
  try {
    const aiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;
    results = await attributeActivities(aiKey, activities, { clients, matters, attorneys: [], rules: [] });
  } catch (e) {
    return c.json({ error: `Attribution failed: ${String(e)}` }, 500);
  }

  let attributed = 0;
  const { execute } = await import('../lib/db');
  for (let i = 0; i < Math.min(results.length, pending.length); i++) {
    const r = results[i];
    if (!r.client_id) continue;
    await execute(c.env.DB,
      `UPDATE activities SET client_id = ?, matter_id = ?, activity_type = ?, confidence = ?, ai_reasoning = ? WHERE id = ?`,
      [r.client_id, r.matter_id, r.activity_type, r.confidence, JSON.stringify({ reasoning: r.reasoning }), pending[i].id]);
    attributed++;
  }

  return c.json({ attributed, total: pending.length });
});

export default sync;
