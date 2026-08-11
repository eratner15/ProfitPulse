import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';
import { encryptToken, decryptToken } from '../lib/oauth';

const setup = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Get setup status — which keys are configured (never returns actual keys)
setup.get('/status', async (c) => {
  const tenant = c.get('tenant');

  const secrets = await queryAll<{ key_name: string; updated_at: string }>(
    c.env.DB,
    'SELECT key_name, updated_at FROM tenant_secrets WHERE tenant_id = ?',
    [tenant.id]
  );

  const integrations = await queryAll<{ provider: string; status: string; last_sync_at: string | null }>(
    c.env.DB,
    'SELECT provider, status, last_sync_at FROM integrations WHERE tenant_id = ?',
    [tenant.id]
  );

  const configured = new Set(secrets.map(s => s.key_name));
  const integrationMap = Object.fromEntries(integrations.map(i => [i.provider, i]));
  const secretUpdated = (key: string) => secrets.find(s => s.key_name === key)?.updated_at;
  const isConfigured = (key: string, envFallback?: string) => configured.has(key) || Boolean(envFallback);

  return c.json({
    keys: {
      google_client_id: { configured: isConfigured('google_client_id', c.env.GOOGLE_CLIENT_ID), updated: secretUpdated('google_client_id') },
      google_client_secret: { configured: isConfigured('google_client_secret', c.env.GOOGLE_CLIENT_SECRET), updated: secretUpdated('google_client_secret') },
      highlevel_api_key: { configured: isConfigured('highlevel_api_key', c.env.HIGHLEVEL_API_KEY), updated: secretUpdated('highlevel_api_key') },
      monday_api_key: { configured: isConfigured('monday_api_key', c.env.MONDAY_API_KEY), updated: secretUpdated('monday_api_key') },
      resend_api_key: { configured: isConfigured('resend_api_key', c.env.RESEND_API_KEY), updated: secretUpdated('resend_api_key') },
      anthropic_api_key: { configured: isConfigured('anthropic_api_key', c.env.ANTHROPIC_API_KEY), updated: secretUpdated('anthropic_api_key') },
    },
    integrations: {
      google: integrationMap['google'] || { status: 'not_connected' },
      highlevel: integrationMap['highlevel'] || { status: 'not_connected' },
      monday: integrationMap['monday'] || { status: 'not_connected' },
    },
  });
});

// Save a secret key (encrypted at rest)
setup.post('/keys', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{ key_name: string; value: string }>();

  const validKeys = ['google_client_id', 'google_client_secret', 'highlevel_api_key', 'monday_api_key', 'resend_api_key', 'anthropic_api_key'];
  if (!validKeys.includes(body.key_name)) {
    return c.json({ error: `Invalid key name. Must be one of: ${validKeys.join(', ')}` }, 400);
  }
  if (!body.value?.trim()) {
    return c.json({ error: 'Value is required' }, 400);
  }

  const encrypted = await encryptToken(body.value.trim(), c.env.ENCRYPTION_KEY);

  const existing = await queryOne(
    c.env.DB,
    'SELECT id FROM tenant_secrets WHERE tenant_id = ? AND key_name = ?',
    [tenant.id, body.key_name]
  );

  if (existing) {
    await execute(
      c.env.DB,
      "UPDATE tenant_secrets SET encrypted_value = ?, updated_at = datetime('now') WHERE tenant_id = ? AND key_name = ?",
      [encrypted, tenant.id, body.key_name]
    );
  } else {
    await execute(
      c.env.DB,
      'INSERT INTO tenant_secrets (id, tenant_id, key_name, encrypted_value) VALUES (?, ?, ?, ?)',
      [generateId(), tenant.id, body.key_name, encrypted]
    );
  }

  // If HighLevel or monday key was saved, create/update integration record
  if (body.key_name === 'highlevel_api_key') {
    await upsertIntegration(c.env.DB, tenant.id, 'highlevel');
  } else if (body.key_name === 'monday_api_key') {
    await upsertIntegration(c.env.DB, tenant.id, 'monday');
  }

  return c.json({ status: 'saved', key_name: body.key_name });
});

// Delete a secret key
setup.delete('/keys/:keyName', async (c) => {
  const tenant = c.get('tenant');
  const keyName = c.req.param('keyName');

  await execute(
    c.env.DB,
    'DELETE FROM tenant_secrets WHERE tenant_id = ? AND key_name = ?',
    [tenant.id, keyName]
  );

  return c.json({ status: 'deleted', key_name: keyName });
});

// Start Google OAuth using tenant's own credentials
setup.post('/google/connect', async (c) => {
  const tenant = c.get('tenant');

  const clientId = await getTenantSecret(c.env.DB, tenant.id, 'google_client_id', c.env.ENCRYPTION_KEY);
  if (!clientId) {
    return c.json({ error: 'Google Client ID not configured. Add it in Setup first.' }, 400);
  }

  const scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/drive.metadata.readonly',
  ];

  const redirectUri = 'https://profitpulse.cafecito-ai.com/api/setup/google/callback';
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state: tenant.id,
  });

  return c.json({ auth_url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
});

// Test HighLevel connection
setup.post('/highlevel/test', async (c) => {
  const tenant = c.get('tenant');
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'highlevel_api_key', c.env.ENCRYPTION_KEY);
  if (!apiKey) return c.json({ error: 'HighLevel API key not configured' }, 400);

  try {
    const res = await fetch('https://services.leadconnectorhq.com/locations/', {
      headers: { Authorization: `Bearer ${apiKey}`, 'Version': '2021-07-28' },
    });
    if (!res.ok) throw new Error(`API returned ${res.status}`);
    return c.json({ status: 'connected', message: 'HighLevel connection successful' });
  } catch (e) {
    console.error('HighLevel test failed:', e);
    return c.json({ status: 'error', message: 'Connection failed. Check your API key and try again.' });
  }
});

// Test monday.com connection
setup.post('/monday/test', async (c) => {
  const tenant = c.get('tenant');
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'monday_api_key', c.env.ENCRYPTION_KEY);
  if (!apiKey) return c.json({ error: 'monday.com API key not configured' }, 400);

  try {
    const res = await fetch('https://api.monday.com/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: apiKey },
      body: JSON.stringify({ query: '{ me { name email } }' }),
    });
    if (!res.ok) throw new Error(`API returned ${res.status}`);
    const data: any = await res.json();
    return c.json({ status: 'connected', user: data.data?.me });
  } catch (e) {
    console.error('monday.com test failed:', e);
    return c.json({ status: 'error', message: 'Connection failed. Check your API key and try again.' });
  }
});

// Helper: get decrypted tenant secret
export async function getTenantSecret(
  db: D1Database, tenantId: string, keyName: string, encryptionKey: string
): Promise<string | null> {
  const row = await queryOne<{ encrypted_value: string }>(
    db,
    'SELECT encrypted_value FROM tenant_secrets WHERE tenant_id = ? AND key_name = ?',
    [tenantId, keyName]
  );
  if (!row) return null;
  return decryptToken(row.encrypted_value, encryptionKey);
}

async function upsertIntegration(db: D1Database, tenantId: string, provider: string) {
  const existing = await queryOne(
    db,
    'SELECT id FROM integrations WHERE tenant_id = ? AND provider = ?',
    [tenantId, provider]
  );
  if (!existing) {
    await execute(
      db,
      "INSERT INTO integrations (id, tenant_id, provider, status) VALUES (?, ?, ?, 'pending')",
      [generateId(), tenantId, provider]
    );
  }
}

export default setup;

// Google OAuth callback (no auth middleware)
export const googleSetupCallback = new Hono<{ Bindings: Env }>();

googleSetupCallback.get('/api/setup/google/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state'); // tenant_id
  const error = c.req.query('error');

  if (error || !code || !state) {
    return c.html('<html><body><h2>Connection failed</h2><p>Please try again from setup.</p></body></html>');
  }

  try {
    // Get tenant's Google credentials
    const clientId = await getTenantSecret(c.env.DB, state, 'google_client_id', c.env.ENCRYPTION_KEY);
    const clientSecret = await getTenantSecret(c.env.DB, state, 'google_client_secret', c.env.ENCRYPTION_KEY);
    if (!clientId || !clientSecret) throw new Error('Google credentials not found');

    const redirectUri = 'https://profitpulse.cafecito-ai.com/api/setup/google/callback';

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: clientId, client_secret: clientSecret,
        redirect_uri: redirectUri, grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) throw new Error(`Token exchange failed (status ${tokenRes.status})`);
    const tokens: any = await tokenRes.json();

    const encAccess = await encryptToken(tokens.access_token, c.env.ENCRYPTION_KEY);
    const encRefresh = await encryptToken(tokens.refresh_token, c.env.ENCRYPTION_KEY);
    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

    const existing = await queryOne(c.env.DB, "SELECT id FROM integrations WHERE tenant_id = ? AND provider = 'google'", [state]);
    if (existing) {
      await execute(c.env.DB,
        `UPDATE integrations SET status = 'connected', access_token_encrypted = ?,
         refresh_token_encrypted = ?, token_expires_at = ?, error_message = NULL
         WHERE tenant_id = ? AND provider = 'google'`,
        [encAccess, encRefresh, expiresAt, state]);
    } else {
      await execute(c.env.DB,
        `INSERT INTO integrations (id, tenant_id, provider, status, access_token_encrypted,
         refresh_token_encrypted, token_expires_at) VALUES (?, ?, 'google', 'connected', ?, ?, ?)`,
        [generateId(), state, encAccess, encRefresh, expiresAt]);
    }

    return c.html(`<html><body style="font-family:system-ui;text-align:center;padding:60px 20px">
      <h2 style="color:#2E7D32">Google Workspace Connected!</h2>
      <p>You can close this window and return to ProfitPulse.</p>
      <script>setTimeout(()=>window.close(),3000)</script>
    </body></html>`);
  } catch (e) {
    const errMsg = String(e).replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c] || c));
    return c.html(`<html><body style="font-family:system-ui;text-align:center;padding:60px 20px">
      <h2 style="color:#C62828">Connection Failed</h2>
      <p>${errMsg}</p>
      <p><a href="/setup">Back to Setup</a></p>
    </body></html>`);
  }
});
