import { promptClaude } from '../lib/claude';
import { AttributionResult } from '../types';

interface AttributionContext {
  clients: { id: string; name: string; company: string | null; email: string | null }[];
  matters: { id: string; client_id: string; title: string; matter_type: string; status: string }[];
  attorneys: { id: string; name: string; email: string }[];
  rules: { match_value: string; client_id: string; matter_id?: string; rule_type: string }[];
}

const SYSTEM_PROMPT = `You are an AI assistant that attributes law firm work activities to clients and matters.
You will receive a free-text description of work done by an attorney, along with the firm's client and matter lists.
Your job is to parse the text into individual activities and attribute each to the correct client and matter.

INSTRUCTIONS:
1. Parse the input into separate work activities.
2. For each activity, match it to a client and matter from the provided lists.
3. Match by name, company name, or keywords in the matter title.
4. Estimate duration based on context clues. If the attorney says "2 hours", use 120 minutes. If no duration is mentioned, estimate conservatively:
   - Email: 5 min
   - Phone call: 15-30 min
   - Drafting: 30-60 min
   - Meeting: 30-60 min
   - Review: 15-30 min
   - Research: 20-45 min
5. Classify each activity type as one of: drafting, communication, research, meeting, admin, review, call, other
6. Rate confidence:
   - HIGH: clear name/company match to a client
   - MEDIUM: partial match or reasonable inference
   - LOW: best guess, weak signal
7. If an activity cannot be matched to any client, set client_id and matter_id to null.

Return ONLY a valid JSON array (no markdown, no backticks, no explanation). Each element:
{
  "client_id": "client ID or null",
  "matter_id": "matter ID or null",
  "activity_type": "drafting|communication|research|meeting|admin|review|call|other",
  "description": "clean 1-sentence description",
  "duration_minutes": number,
  "confidence": "high|medium|low",
  "reasoning": "1-sentence explanation"
}`;

export async function attributeCapture(
  apiKey: string,
  text: string,
  attorneyId: string,
  context: AttributionContext,
  date?: string
): Promise<AttributionResult[]> {
  const clientList = context.clients.map(c =>
    `  - ID: ${c.id} | Name: ${c.name} | Company: ${c.company || 'N/A'} | Email: ${c.email || 'N/A'}`
  ).join('\n');

  const matterList = context.matters.map(m =>
    `  - ID: ${m.id} | Client: ${m.client_id} | Title: ${m.title} | Type: ${m.matter_type} | Status: ${m.status}`
  ).join('\n');

  const ruleList = context.rules.length > 0
    ? context.rules.map(r => `  - ${r.rule_type}: "${r.match_value}" → client ${r.client_id}`).join('\n')
    : '  (none yet)';

  const userPrompt = `FIRM CONTEXT:

Active clients:
${clientList}

Active matters:
${matterList}

Known attribution patterns:
${ruleList}

ATTORNEY INPUT (${date || 'today'}):
"${text}"

Parse this into individual activities and attribute each to the correct client and matter. Return a JSON array.`;

  const response = await promptClaude(apiKey, SYSTEM_PROMPT, userPrompt);

  let cleaned = response.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  const results: AttributionResult[] = JSON.parse(cleaned);

  return results.map(r => ({
    ...r,
    attorney_id: attorneyId,
  }));
}

export async function attributeActivities(
  apiKey: string,
  activities: { source: string; raw_description: string; participants: string[]; timestamp: string; duration_hint?: number }[],
  context: AttributionContext
): Promise<AttributionResult[]> {
  const clientList = context.clients.map(c =>
    `  - ID: ${c.id} | Name: ${c.name} | Company: ${c.company || 'N/A'} | Email: ${c.email || 'N/A'}`
  ).join('\n');

  const matterList = context.matters.map(m =>
    `  - ID: ${m.id} | Client: ${m.client_id} | Title: ${m.title} | Type: ${m.matter_type} | Status: ${m.status}`
  ).join('\n');

  const activityList = activities.map((a, i) =>
    `Activity ${i + 1}:
  Source: ${a.source}
  Description: ${a.raw_description}
  Participants: ${a.participants.join(', ') || 'N/A'}
  Timestamp: ${a.timestamp}
  Duration hint: ${a.duration_hint ? a.duration_hint + ' minutes' : 'N/A'}`
  ).join('\n\n');

  const userPrompt = `FIRM CONTEXT:

Active clients:
${clientList}

Active matters:
${matterList}

ACTIVITIES TO CLASSIFY:
${activityList}

Attribute each activity to the correct client and matter. Return a JSON array with one result per activity, in the same order.`;

  const response = await promptClaude(apiKey, SYSTEM_PROMPT, userPrompt);

  let cleaned = response.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  return JSON.parse(cleaned);
}
