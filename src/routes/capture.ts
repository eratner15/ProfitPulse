import { Hono } from 'hono';
import { Env, Tenant } from '../types';
import { generateId, queryAll, queryOne, execute } from '../lib/db';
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

// Auto-bootstrap: extract and create attorneys, clients, matters from document content
async function autoBootstrap(
  db: D1Database, tenantId: string, apiKey: string, content: string, fileName?: string
): Promise<{ attorneys: any[]; clients: any[]; matters: any[]; rules: any[]; created: { attorneys: number; clients: number; matters: number } }> {
  const context = await loadContext(db, tenantId);
  const hasData = context.clients.length > 0 || context.attorneys.length > 0;

  // If the system already has data, skip bootstrap
  if (hasData) return { ...context, created: { attorneys: 0, clients: 0, matters: 0 } };

  // Ask AI to extract firm entities from the document
  const bootstrapPrompt = `You are analyzing a document for a law firm. Extract ALL of the following entities you can find:

1. ATTORNEYS/STAFF: names, roles (partner/associate/paralegal/of_counsel), email addresses, hourly rates
2. CLIENTS: names, company names, email addresses, billing type (flat_fee/subscription/hourly)
3. MATTERS: titles, which client they belong to, matter type (business_formation/contract_review/litigation/employment/estate_planning/real_estate/ip/tax/other), fee amounts, fee type (flat_fee/subscription_allocated/hourly)
4. FEE SCHEDULES: default fees by matter type

Return ONLY valid JSON with this structure:
{
  "attorneys": [{"name":"Full Name","email":"email@example.com","role":"partner|associate|paralegal|of_counsel","hourly_cost_rate":number}],
  "clients": [{"name":"Contact Name","company":"Company Name or null","email":"email or null","billing_type":"flat_fee|subscription|hourly"}],
  "matters": [{"title":"Matter Title","client_name":"matching client name","matter_type":"business_formation|contract_review|litigation|employment|estate_planning|real_estate|ip|tax|other","fee_amount":number_or_null,"fee_type":"flat_fee|subscription_allocated|hourly"}],
  "fee_schedules": [{"matter_type":"type","default_fee_amount":number,"fee_type":"flat_fee"}]
}

If you cannot find certain entities, return empty arrays for those. Extract as much as possible. Use reasonable defaults for missing fields (e.g. $150/hr for unknown attorney rates, flat_fee for unknown billing types).`;

  let extracted: any;
  try {
    const raw = await promptClaude(apiKey, bootstrapPrompt,
      `${fileName ? 'Document: ' + fileName + '\n' : ''}Content:\n${content.slice(0, 15000)}`);
    let cleaned = raw.trim();
    if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    extracted = JSON.parse(objMatch ? objMatch[0] : cleaned);
  } catch (e) {
    console.error('Bootstrap extraction failed:', e);
    return { ...context, created: { attorneys: 0, clients: 0, matters: 0 } };
  }

  let createdAttorneys = 0, createdClients = 0, createdMatters = 0;

  // Create attorneys
  for (const att of (extracted.attorneys || [])) {
    if (!att.name) continue;
    const existing = await queryOne(db, "SELECT id FROM attorneys WHERE tenant_id = ? AND LOWER(name) = LOWER(?)", [tenantId, att.name]);
    if (existing) continue;
    const id = generateId();
    await execute(db,
      'INSERT INTO attorneys (id, tenant_id, name, email, role, hourly_cost_rate, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [id, tenantId, att.name, att.email || `${att.name.toLowerCase().replace(/\s+/g, '.')}@firm.com`, att.role || 'associate', att.hourly_cost_rate || 150]
    );
    createdAttorneys++;
  }

  // Create clients
  const clientIdMap: Record<string, string> = {};
  for (const cli of (extracted.clients || [])) {
    if (!cli.name && !cli.company) continue;
    const displayName = cli.name || cli.company;
    const existing = await queryOne<{id:string}>(db, "SELECT id FROM clients WHERE tenant_id = ? AND (LOWER(name) = LOWER(?) OR LOWER(company) = LOWER(?))",
      [tenantId, displayName, cli.company || displayName]);
    if (existing) { clientIdMap[displayName.toLowerCase()] = existing.id; continue; }
    const id = generateId();
    await execute(db,
      "INSERT INTO clients (id, tenant_id, name, company, email, billing_type, status) VALUES (?, ?, ?, ?, ?, ?, 'active')",
      [id, tenantId, displayName, cli.company || null, cli.email || null, cli.billing_type || 'flat_fee']
    );
    clientIdMap[displayName.toLowerCase()] = id;
    if (cli.company) clientIdMap[cli.company.toLowerCase()] = id;
    createdClients++;
  }

  // Create matters
  for (const mat of (extracted.matters || [])) {
    if (!mat.title) continue;
    // Find the client ID
    let clientId: string | null = null;
    if (mat.client_name) {
      clientId = clientIdMap[mat.client_name.toLowerCase()] || null;
      if (!clientId) {
        const found = await queryOne<{id:string}>(db,
          "SELECT id FROM clients WHERE tenant_id = ? AND (LOWER(name) LIKE ? OR LOWER(company) LIKE ?)",
          [tenantId, `%${mat.client_name.toLowerCase()}%`, `%${mat.client_name.toLowerCase()}%`]);
        clientId = found?.id || null;
      }
    }
    if (!clientId) continue; // Skip matters without a client match
    const existing = await queryOne(db, "SELECT id FROM matters WHERE tenant_id = ? AND LOWER(title) = LOWER(?) AND client_id = ?",
      [tenantId, mat.title, clientId]);
    if (existing) continue;
    const id = generateId();
    await execute(db,
      "INSERT INTO matters (id, tenant_id, client_id, title, matter_type, fee_amount, fee_type, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')",
      [id, tenantId, clientId, mat.title, mat.matter_type || 'other', mat.fee_amount || null, mat.fee_type || 'flat_fee']
    );
    createdMatters++;
  }

  // Create fee schedules
  for (const fs of (extracted.fee_schedules || [])) {
    if (!fs.matter_type || !fs.default_fee_amount) continue;
    const existing = await queryOne(db, "SELECT id FROM fee_schedules WHERE tenant_id = ? AND matter_type = ?", [tenantId, fs.matter_type]);
    if (existing) continue;
    await execute(db,
      'INSERT INTO fee_schedules (id, tenant_id, matter_type, default_fee_amount, fee_type) VALUES (?, ?, ?, ?, ?)',
      [generateId(), tenantId, fs.matter_type, fs.default_fee_amount, fs.fee_type || 'flat_fee']
    );
  }

  // Reload context with newly created entities
  const updated = await loadContext(db, tenantId);
  return { ...updated, created: { attorneys: createdAttorneys, clients: createdClients, matters: createdMatters } };
}

// Text brain dump capture
capture.post('/', async (c) => {
  const tenant = c.get('tenant');
  const body = await c.req.json<{ text: string; attorney_id: string; date?: string }>();

  if (!body.text || !body.attorney_id) {
    return c.json({ error: 'text and attorney_id required' }, 400);
  }

  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;

  // Auto-bootstrap entities if system is empty
  const bootstrap = await autoBootstrap(c.env.DB, tenant.id, apiKey, body.text);
  const context = bootstrap.created.clients > 0
    ? await loadContext(c.env.DB, tenant.id)
    : { clients: bootstrap.clients, matters: bootstrap.matters, attorneys: bootstrap.attorneys, rules: bootstrap.rules };

  // Resolve attorney ID — if __auto__, use first available
  let attorneyId = body.attorney_id;
  if (attorneyId === '__auto__') {
    const firstAtt = context.attorneys[0];
    attorneyId = firstAtt?.id || null as any;
  }

  let results;
  try {
    results = await attributeCapture(
      apiKey, body.text, attorneyId, context, body.date
    );
  } catch (e) {
    // Fallback: deterministic parser when AI is unavailable
    results = fallbackParse(body.text, context);
  }

  const date = body.date || new Date().toISOString().split('T')[0];
  const saved = await saveActivities(c.env.DB, tenant.id, attorneyId, date, 'manual', results);
  return c.json({
    activities: saved,
    bootstrapped: bootstrap.created.clients > 0 || bootstrap.created.attorneys > 0
      ? bootstrap.created : undefined,
  });
});

// File upload capture — extract activities from uploaded documents/images
capture.post('/upload', async (c) => {
  const tenant = c.get('tenant');
  const formData = await c.req.formData();
  const file = formData.get('file') as File | null;
  let attorneyId = formData.get('attorney_id') as string;
  const date = (formData.get('date') as string) || new Date().toISOString().split('T')[0];

  if (!file) {
    return c.json({ error: 'file required' }, 400);
  }

  // Server-side file size limit (10MB)
  if (file.size > 10 * 1024 * 1024) {
    return c.json({ error: 'File too large. Maximum size is 10MB.' }, 413);
  }

  const apiKey = await getTenantSecret(c.env.DB, tenant.id, 'anthropic_api_key', c.env.ENCRYPTION_KEY) || c.env.ANTHROPIC_API_KEY;

  // For text files, read content early so we can bootstrap from it
  let fileTextContent: string | null = null;
  const isImage = file.type.startsWith('image/');
  const isPDF = file.type === 'application/pdf';
  if (!isImage && !isPDF) {
    fileTextContent = await file.text();
  }

  // Auto-bootstrap entities if system is empty
  const bootstrapContent = fileTextContent || file.name;
  const bootstrap = await autoBootstrap(c.env.DB, tenant.id, apiKey, bootstrapContent, file.name);

  const context = bootstrap.created.clients > 0
    ? await loadContext(c.env.DB, tenant.id)
    : { clients: bootstrap.clients, matters: bootstrap.matters, attorneys: bootstrap.attorneys, rules: bootstrap.rules };

  // Resolve attorney ID — if __auto__, use first available
  if (attorneyId === '__auto__' || !attorneyId) {
    const firstAtt = context.attorneys[0];
    attorneyId = firstAtt?.id || null as any;
  }

  // Build client/matter context string for the prompt
  const clientList = context.clients.map(c =>
    `${c.id}: ${c.name} (${c.company || 'N/A'})`
  ).join('\n');
  const matterList = context.matters.map(m =>
    `${m.id}: ${m.title} [${m.matter_type}] (client: ${m.client_id})`
  ).join('\n');

  let extractedText: string;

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
      console.error('AI vision extraction failed:', err);
      // Return a helpful error instead of 500
      return c.json({
        error: 'Could not extract activities from this image. Try a clearer photo, or switch to the Brain Dump tab and type the content instead.',
        details: res.status === 413 ? 'File too large for AI processing' : `AI returned status ${res.status}`,
      }, 422);
    }

    const data: any = await res.json();
    extractedText = data.content?.[0]?.text || '[]';
  } else {
    // Text-based file — use already-read content
    const text = fileTextContent || await file.text();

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
    // Try to find a JSON array in the response
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      results = JSON.parse(arrMatch[0]);
    } else {
      results = JSON.parse(cleaned);
    }
  } catch (e) {
    // AI returned text instead of JSON — it couldn't extract activities
    if (extractedText.toLowerCase().includes("don't see") || extractedText.toLowerCase().includes('no activities') || extractedText.toLowerCase().includes('blank')) {
      return c.json({ error: 'No activities could be extracted from this file. Try a clearer image or different file format.' }, 422);
    }
    return c.json({ error: `Could not parse activities from this file. Try the Brain Dump tab instead.`, raw: extractedText.slice(0, 200) }, 422);
  }

  // Attach attorney_id
  results = results.map((r: any) => ({ ...r, attorney_id: attorneyId }));

  const saved = await saveActivities(c.env.DB, tenant.id, attorneyId, date, 'upload', results);
  return c.json({
    activities: saved,
    bootstrapped: bootstrap.created.clients > 0 || bootstrap.created.attorneys > 0
      ? bootstrap.created : undefined,
  });
});

// Deterministic fallback parser when AI is unavailable
function fallbackParse(text: string, context: { clients: any[]; matters: any[] }): any[] {
  // Split on common delimiters: "and", "then", periods, semicolons
  const segments = text.split(/(?:\band\b|(?:then\s)|[;.])\s*/i).filter(s => s.trim().length > 5);
  const results: any[] = [];

  for (const seg of segments) {
    const lower = seg.toLowerCase().trim();

    // Try to match a client
    let matchedClient: any = null;
    let matchedMatter: any = null;
    for (const c of context.clients) {
      const cName = (c.name || '').toLowerCase();
      const cCompany = (c.company || '').toLowerCase();
      if (cName && lower.includes(cName)) { matchedClient = c; break; }
      if (cCompany && lower.includes(cCompany)) { matchedClient = c; break; }
      // Try last name
      const lastName = cName.split(' ').pop() || '';
      if (lastName.length > 2 && lower.includes(lastName)) { matchedClient = c; break; }
    }

    // Try to match a matter
    if (matchedClient) {
      for (const m of context.matters) {
        if (m.client_id === matchedClient.id) {
          const mTitle = (m.title || '').toLowerCase();
          // Check for keywords from matter title
          const keywords = mTitle.split(/\s+/).filter((w: string) => w.length > 3);
          if (keywords.some((kw: string) => lower.includes(kw))) { matchedMatter = m; break; }
        }
      }
      // Default to first active matter for client
      if (!matchedMatter) {
        matchedMatter = context.matters.find(m => m.client_id === matchedClient.id) || null;
      }
    }

    // Detect duration
    let duration = 15;
    const durMatch = lower.match(/(\d+)\s*(?:min|minute)/);
    const hrMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hour|hr)/);
    if (durMatch) duration = parseInt(durMatch[1]);
    else if (hrMatch) duration = Math.round(parseFloat(hrMatch[1]) * 60);
    else if (/about\s+(\d+)\s+min/.test(lower)) duration = parseInt(lower.match(/about\s+(\d+)/)![1]);

    // Detect activity type
    let actType = 'other';
    if (/\b(email|emailing|wrote|respond|reply|sent)\b/i.test(lower)) actType = 'communication';
    else if (/\b(call|called|phone|spoke|discussed)\b/i.test(lower)) actType = 'call';
    else if (/\b(draft|drafting|wrote|writing|prepar)\b/i.test(lower)) actType = 'drafting';
    else if (/\b(review|reviewing|read|reading|redline)\b/i.test(lower)) actType = 'review';
    else if (/\b(meet|meeting|conference|in-person)\b/i.test(lower)) actType = 'meeting';
    else if (/\b(research|researching|looked up|investigated)\b/i.test(lower)) actType = 'research';

    // Clean description
    let desc = seg.trim();
    if (desc.length > 0) desc = desc.charAt(0).toUpperCase() + desc.slice(1);

    results.push({
      client_id: matchedClient?.id || null,
      matter_id: matchedMatter?.id || null,
      matter_title: matchedMatter?.title || null,
      activity_type: actType,
      description: desc,
      duration_minutes: duration,
      confidence: matchedClient ? 'medium' : 'low',
      reasoning: matchedClient ? `Matched "${matchedClient.name}" from text (fallback parser)` : 'No client match found (fallback parser)',
    });
  }

  return results.length > 0 ? results : [{
    client_id: null,
    matter_id: null,
    activity_type: 'other',
    description: text.trim().slice(0, 200),
    duration_minutes: 30,
    confidence: 'low',
    reasoning: 'Could not parse into separate activities (fallback parser)',
  }];
}

export default capture;
