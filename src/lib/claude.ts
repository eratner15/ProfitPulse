// Direct fetch to Claude API — compatible with Cloudflare Workers
// (The Anthropic SDK uses Node.js APIs that don't work in Workers)

export async function promptClaude(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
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
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Claude API error ${res.status}: ${err}`);
  }

  const data: any = await res.json();
  const block = data.content?.[0];
  if (block?.type === 'text') return block.text;
  throw new Error('Unexpected response from Claude API');
}
