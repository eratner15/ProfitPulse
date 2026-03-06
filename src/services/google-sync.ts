import { decryptToken, refreshGoogleToken, encryptToken } from '../lib/oauth';
import { generateId, queryAll, queryOne, execute } from '../lib/db';
import { Env } from '../types';

interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

async function getValidTokens(
  db: D1Database, tenantId: string, env: Env
): Promise<GoogleTokens | null> {
  const integration = await queryOne<{
    access_token_encrypted: string;
    refresh_token_encrypted: string;
    token_expires_at: string;
  }>(
    db,
    "SELECT access_token_encrypted, refresh_token_encrypted, token_expires_at FROM integrations WHERE tenant_id = ? AND provider = 'google' AND status = 'connected'",
    [tenantId]
  );
  if (!integration) return null;

  let accessToken = await decryptToken(integration.access_token_encrypted, env.ENCRYPTION_KEY);
  const refreshToken = await decryptToken(integration.refresh_token_encrypted, env.ENCRYPTION_KEY);

  // Refresh if expired or expiring in 5 minutes
  const expiresAt = new Date(integration.token_expires_at);
  if (expiresAt.getTime() - Date.now() < 5 * 60 * 1000) {
    try {
      const refreshed = await refreshGoogleToken(refreshToken, env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET);
      accessToken = refreshed.access_token;
      const newExpiresAt = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();
      const encryptedAccess = await encryptToken(accessToken, env.ENCRYPTION_KEY);
      await execute(
        db,
        "UPDATE integrations SET access_token_encrypted = ?, token_expires_at = ? WHERE tenant_id = ? AND provider = 'google'",
        [encryptedAccess, newExpiresAt, tenantId]
      );
      return { accessToken, refreshToken, expiresAt: newExpiresAt };
    } catch (e) {
      await execute(
        db,
        "UPDATE integrations SET status = 'error', error_message = ? WHERE tenant_id = ? AND provider = 'google'",
        [String(e), tenantId]
      );
      return null;
    }
  }

  return { accessToken, refreshToken, expiresAt: integration.token_expires_at };
}

async function googleFetch(url: string, accessToken: string): Promise<any> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Google API error ${res.status}: ${await res.text()}`);
  return res.json();
}

// Sync Gmail sent emails
async function syncGmail(db: D1Database, tenantId: string, accessToken: string, syncCursor: string | null): Promise<string | null> {
  const after = syncCursor || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const query = encodeURIComponent(`in:sent after:${after.replace(/-/g, '/')}`);
  const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=50`;

  let data: any;
  try {
    data = await googleFetch(url, accessToken);
  } catch (e) {
    console.error('Gmail sync error:', e);
    return syncCursor;
  }

  if (!data.messages?.length) return new Date().toISOString().split('T')[0];

  // Get attorneys for this tenant to match sender
  const attorneys = await queryAll<{ id: string; email: string }>(
    db, 'SELECT id, email FROM attorneys WHERE tenant_id = ?', [tenantId]
  );

  for (const msg of data.messages) {
    // Check for duplicate
    const existing = await queryOne(db, "SELECT id FROM activities WHERE source = 'google_email' AND source_id = ?", [msg.id]);
    if (existing) continue;

    // Fetch message metadata
    let detail: any;
    try {
      detail = await googleFetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=To&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      );
    } catch { continue; }

    const headers = detail.payload?.headers || [];
    const subject = headers.find((h: any) => h.name === 'Subject')?.value || '(no subject)';
    const to = headers.find((h: any) => h.name === 'To')?.value || '';
    const from = headers.find((h: any) => h.name === 'From')?.value || '';
    const dateStr = headers.find((h: any) => h.name === 'Date')?.value || '';
    const hasAttachment = detail.payload?.parts?.some((p: any) => p.filename) || false;

    // Match attorney
    const attorney = attorneys.find(a => from.toLowerCase().includes(a.email.toLowerCase()));

    const recipients = to.split(',').map((e: string) => e.trim());
    const id = generateId();

    await execute(
      db,
      `INSERT INTO activities (id, tenant_id, source, source_id, attorney_id, activity_type,
         description, duration_minutes, occurred_at, confidence, status, raw_data)
       VALUES (?, ?, 'google_email', ?, ?, 'communication', ?, ?, ?, 'low', 'pending', ?)`,
      [
        id, tenantId, msg.id, attorney?.id || null,
        `Email: ${subject}`,
        hasAttachment ? 8 : 5,
        dateStr ? new Date(dateStr).toISOString() : new Date().toISOString(),
        JSON.stringify({ subject, to, from, participants: recipients, has_attachment: hasAttachment }),
      ]
    );
  }

  return new Date().toISOString().split('T')[0];
}

// Sync Google Calendar events
async function syncCalendar(db: D1Database, tenantId: string, accessToken: string, syncCursor: string | null): Promise<string | null> {
  const timeMin = syncCursor || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(timeMin)}&maxResults=50&singleEvents=true&orderBy=startTime`;

  let data: any;
  try {
    data = await googleFetch(url, accessToken);
  } catch (e) {
    console.error('Calendar sync error:', e);
    return syncCursor;
  }

  const attorneys = await queryAll<{ id: string; email: string }>(
    db, 'SELECT id, email FROM attorneys WHERE tenant_id = ?', [tenantId]
  );

  for (const event of (data.items || [])) {
    if (event.status === 'cancelled') continue;

    const existing = await queryOne(db, "SELECT id FROM activities WHERE source = 'google_calendar' AND source_id = ?", [event.id]);
    if (existing) continue;

    const start = event.start?.dateTime || event.start?.date;
    const end = event.end?.dateTime || event.end?.date;
    const duration = start && end
      ? Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60000)
      : 30;

    const attendees = (event.attendees || []).map((a: any) => a.email);
    const attorney = attorneys.find(a =>
      attendees.includes(a.email) || event.organizer?.email === a.email
    );

    const id = generateId();
    await execute(
      db,
      `INSERT INTO activities (id, tenant_id, source, source_id, attorney_id, activity_type,
         description, duration_minutes, occurred_at, confidence, status, raw_data)
       VALUES (?, ?, 'google_calendar', ?, ?, 'meeting', ?, ?, ?, 'low', 'pending', ?)`,
      [
        id, tenantId, event.id, attorney?.id || null,
        `Meeting: ${event.summary || '(no title)'}`,
        Math.max(duration, 5),
        start ? new Date(start).toISOString() : new Date().toISOString(),
        JSON.stringify({ title: event.summary, attendees, duration, location: event.location }),
      ]
    );
  }

  return new Date().toISOString();
}

// Sync Google Drive document edits
async function syncDrive(db: D1Database, tenantId: string, accessToken: string, syncCursor: string | null): Promise<string | null> {
  const modifiedAfter = syncCursor || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const url = `https://www.googleapis.com/drive/v3/files?q=modifiedTime>'${modifiedAfter}' and mimeType!='application/vnd.google-apps.folder'&fields=files(id,name,modifiedTime,lastModifyingUser)&pageSize=50&orderBy=modifiedTime desc`;

  let data: any;
  try {
    data = await googleFetch(url, accessToken);
  } catch (e) {
    console.error('Drive sync error:', e);
    return syncCursor;
  }

  const attorneys = await queryAll<{ id: string; email: string }>(
    db, 'SELECT id, email FROM attorneys WHERE tenant_id = ?', [tenantId]
  );

  for (const file of (data.files || [])) {
    const sourceId = `drive_${file.id}_${file.modifiedTime}`;
    const existing = await queryOne(db, "SELECT id FROM activities WHERE source = 'google_docs' AND source_id = ?", [sourceId]);
    if (existing) continue;

    const attorney = attorneys.find(a =>
      file.lastModifyingUser?.emailAddress?.toLowerCase() === a.email.toLowerCase()
    );

    const id = generateId();
    await execute(
      db,
      `INSERT INTO activities (id, tenant_id, source, source_id, attorney_id, activity_type,
         description, duration_minutes, occurred_at, confidence, status, raw_data)
       VALUES (?, ?, 'google_docs', ?, ?, 'drafting', ?, 15, ?, 'low', 'pending', ?)`,
      [
        id, tenantId, sourceId, attorney?.id || null,
        `Document: ${file.name}`,
        new Date(file.modifiedTime).toISOString(),
        JSON.stringify({ name: file.name, modified: file.modifiedTime }),
      ]
    );
  }

  return new Date().toISOString();
}

// Main sync function — called by cron or manual trigger
export async function syncGoogle(db: D1Database, tenantId: string, env: Env): Promise<{ success: boolean; error?: string }> {
  const tokens = await getValidTokens(db, tenantId, env);
  if (!tokens) return { success: false, error: 'Google not connected or token invalid' };

  const integration = await queryOne<{ sync_cursor: string | null }>(
    db,
    "SELECT sync_cursor FROM integrations WHERE tenant_id = ? AND provider = 'google'",
    [tenantId]
  );
  const cursor = integration?.sync_cursor ? JSON.parse(integration.sync_cursor) : {};

  try {
    const [gmailCursor, calCursor, driveCursor] = await Promise.all([
      syncGmail(db, tenantId, tokens.accessToken, cursor.gmail || null),
      syncCalendar(db, tenantId, tokens.accessToken, cursor.calendar || null),
      syncDrive(db, tenantId, tokens.accessToken, cursor.drive || null),
    ]);

    const newCursor = JSON.stringify({ gmail: gmailCursor, calendar: calCursor, drive: driveCursor });
    await execute(
      db,
      "UPDATE integrations SET sync_cursor = ?, last_sync_at = datetime('now') WHERE tenant_id = ? AND provider = 'google'",
      [newCursor, tenantId]
    );

    return { success: true };
  } catch (e) {
    await execute(
      db,
      "UPDATE integrations SET error_message = ? WHERE tenant_id = ? AND provider = 'google'",
      [String(e), tenantId]
    );
    return { success: false, error: String(e) };
  }
}
