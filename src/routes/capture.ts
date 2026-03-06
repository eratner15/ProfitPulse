import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { generateId, queryAll, execute } from '../lib/db';
import { attributeCapture } from '../services/ai-attributor';
import { promptClaude } from '../lib/claude';
import { getTenantSecret } from './setup';

const capture = new Hono<{
  Bindings: Env;
  Variables: { tenant: Tenant };
}>();

// Helper: load attribution context for a tenant
async function loadContext(db: D1Database, tenantId: string) {
  const [clients, matters, attorneys, rules] = await Promise.all([
    queryAll<{ id: string; name: string; company: string | null; email: string | null }>(
      db, "SELECT id, name, company, email FROM clients WHERE tenant_id = ? AND status = 'active'", [tenantId]
    ),
    queryAll<{ id: string; client_id: string; title: string; matter_type: string; status: string }>(
      db, "SELECT id, client_id, title, matter_type, status FROM matters WHERE tenant_id = ? AND status = 'active'", [tenantId]
    ),
    queryAll<{ id: string; name: string; email: string }>(
      db, "SELECT id, name, email FROM attorneys WHERE tenant_id = ? AND is_active = 1", [tenantId]
    ),
    queryAll<{ match_value: string; client_id: string; matter_id?: string; rule_type: string }>(
      db, "SELECT match_value, client_id, matter_id, rule_type FROM attribution_rules WHERE tenant_id = ?", [tenantId]
    ),
  ]);
  return { clients, matters, attorneys, rules };
}

// Helper: save attributed activities to DB
async function saveActivities(
  db: D1Database, tenantId: string, attorneyId: string, date: string, source: string,
  results: any[]
) {
  const saved = [];
  for (const result of results) {
    const id = generateId();
    await execute(
      db,
      `INSERT INTO activities (id, tenant_id, source, attorney_id, client_id, matter_id,
         activity_type, description, duration_minutes, occurred_at, confidence, status, ai_reasoning)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [id, tenantId, source, attorneyId, result.client_id, result.matter_id,
       result.activity_type, result.description, result.duration_minutes,
       `${date} 12:00:00`, result.confidence, JSON.stringify({ reasoning: result.reasoning })]
    );
    saved.push({ id, ...result });
  }
  return saved;
}

// Text brain dump capture
capture.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{ text: string; attorney_id: string; date?: string }>();

  if (!body.text || !body.attorney_id) {
    return c.json({ error: 'text and attorney_id required' }, 400);
  }

  const context = await loadContext(c.env.DB, tenant.id);
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;

  let results;
  try {
    results = await attributeCapture(
      apiKey, body.text, body.attorney_id, context, body.date
    );
  } catch (e) {
    return c.json({ error: `AI attribution failed: ${String(e)}` }, 500);
  }

  const date = body.date || new Date().toISOString().split('T')[0];
  const saved = await saveActivities(c.env.DB, tenant.id, body.attorney_id, date, 'manual', results);
  return c.json({ activities: saved });
});

// File upload capture — extract activities from uploaded documents/images
capture.post('/upload', async (c) => {
  const tenant = c.get('tenant');
  const formData = await c.req.formData();
  const file = formData.get('file') as File | null;
  const attorneyId = formData.get('attorney_id') as string;
  const date = (formData.get('date') as string) || new Date().toISOString().split('T')[0];

  if (!file || !attorneyId) {
    return c.json({ error: 'file and attorney_id required' }, 400);
  }

  const context = await loadContext(c.env.DB, tenant.id);
  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;

  // Build client/matter context string for the prompt
  const clientList = context.clients.map(c =>
    `${c.id}: ${c.name} (${c.company || 'N/A'})`
  ).join('\n');
  const matterList = context.matters.map(m =>
    `${m.id}: ${m.title} [${m.matter_type}] (client: ${m.client_id})`
  ).join('\n');

  let extractedText: string;

  // Handle images vs text files
  const isImage = file.type.startsWith('image/');
  const isPDF = file.type === 'application/pdf';

  if (isImage || isPDF) {
    // Use Claude vision to extract text from image/PDF
    const arrayBuf = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    // Chunk-based base64 encoding to avoid stack overflow
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    const mediaType = isPDF ? 'application/pdf' : file.type as string;

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4096,
        system: `You extract work activities from documents and images for a law firm.
Given the image, identify all work activities (meetings, calls, drafting, emails, reviews, etc.).
For each activity, determine which client and matter it belongs to using this context:

CLIENTS:
${clientList}

MATTERS:
${matterList}

Return ONLY a valid JSON array. Each element:
{"client_id":"ID or null","matter_id":"ID or null","activity_type":"drafting|communication|research|meeting|admin|review|call|other","description":"1-sentence description","duration_minutes":number,"confidence":"high|medium|low","reasoning":"why"}`,
        messages: [{
          role: 'user',
          content: [
            isPDF
              ? { type: 'document', source: { type: 'base64', media_type: mediaType, data: base64 } }
              : { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
            { type: 'text', text: 'Extract all work activities from this document/image and attribute them to the correct clients and matters. Return a JSON array.' }
          ]
        }],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      return c.json({ error: `AI extraction failed: ${err}` }, 500);
    }

    const data: any = await res.json();
    extractedText = data.content?.[0]?.text || '[]';
  } else {
    // Text-based file (CSV, TXT, XLSX, DOCX, etc.) — read as text and process
    const text = await file.text();

    try {
      extractedText = await promptClaude(
        apiKey,
        `You extract work activities from documents for a law firm.
Given the document content, identify all work activities.
For each activity, determine which client and matter it belongs to using this context:

CLIENTS:
${clientList}

MATTERS:
${matterList}

Return ONLY a valid JSON array. Each element:
{"client_id":"ID or null","matter_id":"ID or null","activity_type":"drafting|communication|research|meeting|admin|review|call|other","description":"1-sentence description","duration_minutes":number,"confidence":"high|medium|low","reasoning":"why"}`,
        `Document filename: ${file.name}\nDocument content:\n${text.slice(0, 10000)}`
      );
    } catch (e) {
      return c.json({ error: `AI extraction failed: ${String(e)}` }, 500);
    }
  }

  // Parse results
  let results;
  try {
    let cleaned = extractedText.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    }
    results = JSON.parse(cleaned);
  } catch (e) {
    return c.json({ error: `Failed to parse AI response: ${String(e)}`, raw: extractedText }, 500);
  }

  // Attach attorney_id
  results = results.map((r: any) => ({ ...r, attorney_id: attorneyId }));

  const saved = await saveActivities(c.env.DB, tenant.id, attorneyId, date, 'upload', results);
  return c.json({ activities: saved });
});

export default capture;
