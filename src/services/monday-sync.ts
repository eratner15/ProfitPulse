import { generateId, queryAll, queryOne, execute } from '../lib/db';

// monday.com GraphQL API sync
// Pulls item updates and activity logs

async function mondayQuery(query: string, apiKey: string): Promise<any> {
  const res = await fetch('https://api.monday.com/v2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: apiKey,
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`monday.com API error ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  if (data.errors?.length) throw new Error(`monday.com GraphQL error: ${data.errors[0].message}`);
  return data.data;
}

export async function syncMonday(
  db: D1Database, tenantId: string, apiKey: string
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!apiKey) return { success: false, count: 0, error: 'monday.com API key not configured' };

  const integration = await queryOne<{ sync_cursor: string | null; config: string }>(
    db,
    "SELECT sync_cursor, config FROM integrations WHERE tenant_id = ? AND provider = 'monday'",
    [tenantId]
  );

  const config = integration?.config ? JSON.parse(integration.config) : {};
  const boardIds = config.board_ids || [];

  const cursor = integration?.sync_cursor ? JSON.parse(integration.sync_cursor) : {};
  const since = cursor.last_sync || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const attorneys = await queryAll<{ id: string; email: string }>(
    db, 'SELECT id, email FROM attorneys WHERE tenant_id = ?', [tenantId]
  );

  let count = 0;

  try {
    // Get recent activity from boards
    for (const boardId of boardIds) {
      const query = `{
        boards(ids: [${boardId}]) {
          name
          items_page(limit: 50) {
            items {
              id
              name
              updated_at
              column_values {
                id
                title
                text
              }
              updates(limit: 5) {
                id
                body
                created_at
                creator {
                  email
                }
              }
            }
          }
        }
      }`;

      let data: any;
      try {
        data = await mondayQuery(query, apiKey);
      } catch (e) {
        console.error(`monday.com sync error for board ${boardId}:`, e);
        continue;
      }

      const board = data.boards?.[0];
      if (!board) continue;

      for (const item of (board.items_page?.items || [])) {
        // Process updates (comments/changes) as activities
        for (const update of (item.updates || [])) {
          if (new Date(update.created_at) < new Date(since)) continue;

          const sourceId = `monday_${update.id}`;
          const existing = await queryOne(db, "SELECT id FROM activities WHERE source = 'monday' AND source_id = ?", [sourceId]);
          if (existing) continue;

          const attorney = attorneys.find(a =>
            update.creator?.email?.toLowerCase() === a.email.toLowerCase()
          );

          // Strip HTML from update body
          const cleanBody = update.body?.replace(/<[^>]*>/g, '').trim() || '';
          const description = `${board.name}: ${item.name}${cleanBody ? ' — ' + cleanBody.slice(0, 100) : ''}`;

          const id = generateId();
          await execute(
            db,
            `INSERT INTO activities (id, tenant_id, source, source_id, attorney_id, activity_type,
               description, duration_minutes, occurred_at, confidence, status, raw_data)
             VALUES (?, ?, 'monday', ?, ?, 'admin', ?, 5, ?, 'low', 'pending', ?)`,
            [
              id, tenantId, sourceId, attorney?.id || null,
              description,
              new Date(update.created_at).toISOString(),
              JSON.stringify({ board: board.name, item: item.name, update_body: cleanBody }),
            ]
          );
          count++;
        }
      }
    }

    // Update cursor
    const newCursor = JSON.stringify({ last_sync: new Date().toISOString() });
    await execute(
      db,
      "UPDATE integrations SET sync_cursor = ?, last_sync_at = datetime('now'), status = 'connected' WHERE tenant_id = ? AND provider = 'monday'",
      [newCursor, tenantId]
    );

    return { success: true, count };
  } catch (e) {
    await execute(
      db,
      "UPDATE integrations SET error_message = ? WHERE tenant_id = ? AND provider = 'monday'",
      [String(e), tenantId]
    );
    return { success: false, count, error: String(e) };
  }
}
