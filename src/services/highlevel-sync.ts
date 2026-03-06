import { generateId, queryAll, queryOne, execute } from '../lib/db';

// HighLevel API v2 sync
// Pulls call logs, text messages, and contact activity

async function hlFetch(url: string, apiKey: string): Promise<any> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}`, 'Version': '2021-07-28' },
  });
  if (!res.ok) throw new Error(`HighLevel API error ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function syncHighLevel(
  db: D1Database, tenantId: string, apiKey: string
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!apiKey) return { success: false, count: 0, error: 'HighLevel API key not configured' };

  const integration = await queryOne<{ sync_cursor: string | null; config: string }>(
    db,
    "SELECT sync_cursor, config FROM integrations WHERE tenant_id = ? AND provider = 'highlevel'",
    [tenantId]
  );

  const config = integration?.config ? JSON.parse(integration.config) : {};
  const locationId = config.location_id;
  if (!locationId) return { success: false, count: 0, error: 'HighLevel location_id not configured' };

  const cursor = integration?.sync_cursor ? JSON.parse(integration.sync_cursor) : {};
  const since = cursor.last_sync || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const attorneys = await queryAll<{ id: string; email: string }>(
    db, 'SELECT id, email FROM attorneys WHERE tenant_id = ?', [tenantId]
  );

  let count = 0;

  try {
    // Sync conversations/messages
    const convsUrl = `https://services.leadconnectorhq.com/conversations/search?locationId=${locationId}&startAfterDate=${encodeURIComponent(since)}&limit=50`;
    let convData: any;
    try {
      convData = await hlFetch(convsUrl, apiKey);
    } catch (e) {
      console.error('HighLevel conversations sync error:', e);
      convData = { conversations: [] };
    }

    for (const conv of (convData.conversations || [])) {
      const sourceId = `hl_conv_${conv.id}`;
      const existing = await queryOne(db, "SELECT id FROM activities WHERE source = 'highlevel' AND source_id = ?", [sourceId]);
      if (existing) continue;

      const type = conv.type === 'CALL' ? 'call' : 'communication';
      const duration = conv.type === 'CALL' ? (conv.callDuration || 15) : 2;
      const description = conv.type === 'CALL'
        ? `Call: ${conv.contactName || conv.phone || 'Unknown'}`
        : `Text: ${conv.contactName || conv.phone || 'Unknown'}`;

      const id = generateId();
      await execute(
        db,
        `INSERT INTO activities (id, tenant_id, source, source_id, attorney_id, activity_type,
           description, duration_minutes, occurred_at, confidence, status, raw_data)
         VALUES (?, ?, 'highlevel', ?, ?, ?, ?, ?, ?, 'low', 'pending', ?)`,
        [
          id, tenantId, sourceId, attorneys[0]?.id || null,
          type, description, duration,
          conv.dateUpdated || conv.dateAdded || new Date().toISOString(),
          JSON.stringify({
            contact_name: conv.contactName, phone: conv.phone, email: conv.email,
            type: conv.type, participants: [conv.email, conv.phone].filter(Boolean),
          }),
        ]
      );
      count++;
    }

    // Update cursor
    const newCursor = JSON.stringify({ last_sync: new Date().toISOString() });
    await execute(
      db,
      "UPDATE integrations SET sync_cursor = ?, last_sync_at = datetime('now'), status = 'connected' WHERE tenant_id = ? AND provider = 'highlevel'",
      [newCursor, tenantId]
    );

    return { success: true, count };
  } catch (e) {
    await execute(
      db,
      "UPDATE integrations SET error_message = ? WHERE tenant_id = ? AND provider = 'highlevel'",
      [String(e), tenantId]
    );
    return { success: false, count, error: String(e) };
  }
}
