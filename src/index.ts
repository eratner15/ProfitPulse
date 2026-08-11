import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Env, Tenant, HonoVariables } from './types';
import { authMiddleware } from './routes/auth';
import authRoutes from './routes/auth';
import clientRoutes from './routes/clients';
import matterRoutes from './routes/matters';
import attorneyRoutes from './routes/attorneys';
import captureRoutes from './routes/capture';
import reviewRoutes from './routes/review';
import analyticsRoutes from './routes/analytics';
import syncRoutes from './routes/sync';
import settingsRoutes from './routes/settings';
import reportRoutes from './routes/reports';
import intelligenceRoutes from './routes/intelligence';
import setupRoutes, { googleSetupCallback } from './routes/setup';
import feeScheduleRoutes from './routes/fee-schedules';
import { syncGoogle } from './services/google-sync';
import { syncHighLevel } from './services/highlevel-sync';
import { syncMonday } from './services/monday-sync';
import { sendWeeklyDigest } from './services/digest-mailer';
import { queryAll } from './lib/db';
import { getTenantSecret } from './routes/setup';

import indexHtml from '../public/index.html';
import captureHtml from '../public/capture.html';
import reviewHtml from '../public/review.html';
import settingsHtml from '../public/settings.html';
import setupHtml from '../public/setup.html';
import overviewHtml from '../public/overview.html';
import mattersHtml from '../public/matters.html';
import presentationHtml from '../public/presentation.html';
import stylesCss from '../public/styles.css';

const app = new Hono<{ Bindings: Env }>();

app.use('/*', cors({
  origin: ['https://profitpulse.cafecito-ai.com', 'https://profitpulse.evan-ratner.workers.dev'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Access-Code'],
}));

// Health check (no auth)
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'profitpulse',
    timestamp: new Date().toISOString(),
  });
});

// Auth routes (no auth middleware)
app.route('/api/auth', authRoutes);

// Google OAuth callback (no auth middleware — user returns from Google)
app.route('/', googleSetupCallback);

// Protected API routes
const api = new Hono<{ Bindings: Env; Variables: HonoVariables }>();
api.use('/*', authMiddleware);
api.route('/clients', clientRoutes);
api.route('/matters', matterRoutes);
api.route('/attorneys', attorneyRoutes);
api.route('/capture', captureRoutes);
api.route('/review', reviewRoutes);
api.route('/analytics', analyticsRoutes);
api.route('/sync', syncRoutes);
api.route('/settings', settingsRoutes);
api.route('/reports', reportRoutes);
api.route('/intelligence', intelligenceRoutes);
api.route('/setup', setupRoutes);
api.route('/fee-schedules', feeScheduleRoutes);
app.route('/api', api);

// Static assets
app.get('/styles.css', (c) => new Response(stylesCss as string, {
  headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
}));

// Static pages
app.get('/', (c) => c.html(indexHtml));
app.get('/capture', (c) => c.html(captureHtml));
app.get('/review', (c) => c.html(reviewHtml));
app.get('/settings', (c) => c.html(settingsHtml));
app.get('/setup', (c) => c.html(setupHtml));
app.get('/overview', (c) => c.html(overviewHtml));
app.get('/matters', (c) => c.html(mattersHtml));
app.get('/presentation', (c) => c.html(presentationHtml));

async function sendCronFailureAlert(env: Env, cronName: string, error: unknown): Promise<void> {
  if (!env.RESEND_API_KEY) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}` },
      body: JSON.stringify({
        from: 'ProfitPulse Alerts <notifications@cafecito-ai.com>',
        to: ['evan@cafecito-ai.com'],
        subject: `[ProfitPulse] Cron failure: ${cronName}`,
        html: `<div style="font-family:system-ui,sans-serif;max-width:600px;padding:20px;">
          <h2 style="color:#dc2626;">Cron Job Failed</h2>
          <p><strong>Job:</strong> ${cronName}</p>
          <p><strong>Time:</strong> ${new Date().toISOString()}</p>
          <p><strong>Error:</strong></p>
          <pre style="background:#f3f4f6;padding:12px;border-radius:4px;overflow-x:auto;">${error instanceof Error ? error.stack || error.message : String(error)}</pre>
        </div>`,
      }),
    });
  } catch { /* best effort */ }
}

export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    try {
      const tenants = await queryAll<{ id: string }>(env.DB, 'SELECT id FROM tenants');

      if (event.cron === '*/30 * * * *') {
        for (const tenant of tenants) {
          const hlKey = await getTenantSecret(env.DB, tenant.id, 'highlevel_api_key', env.ENCRYPTION_KEY).catch(() => null) || env.HIGHLEVEL_API_KEY;
          const mondayKey = await getTenantSecret(env.DB, tenant.id, 'monday_api_key', env.ENCRYPTION_KEY).catch(() => null) || env.MONDAY_API_KEY;

          ctx.waitUntil(syncGoogle(env.DB, tenant.id, env).catch(console.error));
          ctx.waitUntil(syncHighLevel(env.DB, tenant.id, hlKey).catch(console.error));
          ctx.waitUntil(syncMonday(env.DB, tenant.id, mondayKey).catch(console.error));
        }
      }

      if (event.cron === '0 12 * * 1') {
        for (const tenant of tenants) {
          const resendKey = await getTenantSecret(env.DB, tenant.id, 'resend_api_key', env.ENCRYPTION_KEY).catch(() => null) || env.RESEND_API_KEY;
          ctx.waitUntil(sendWeeklyDigest(env.DB, tenant.id, resendKey).catch(console.error));
        }
      }
    } catch (error) {
      ctx.waitUntil(sendCronFailureAlert(env, event.cron, error));
      throw error;
    }
  },
};
