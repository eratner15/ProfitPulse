// Docket Suite entitlement check (B2).
// Calls venerable-gc's entitlements API to confirm this install's bundle
// account includes 'profitpulse'. Deliberately fail-open:
//   - Any of ENTITLEMENTS_URL / DOCKET_ACCOUNT_ID / ENTITLEMENTS_API_KEY
//     missing → standalone mode, no enforcement (pre-bundle behavior).
//   - Upstream unreachable → allow (availability over enforcement, v1).
// Cache: per-isolate, 5 minutes.

import type { Env } from '../types';

interface EntitlementDecision {
  ok: boolean;
  mode: 'standalone' | 'entitled' | 'denied' | 'upstream-error';
}

let cache: { decision: EntitlementDecision; expires: number } | null = null;
const TTL_MS = 5 * 60 * 1000;

export async function checkDocketEntitlement(env: Env): Promise<EntitlementDecision> {
  const url = env.ENTITLEMENTS_URL;
  const account = env.DOCKET_ACCOUNT_ID;
  const key = env.ENTITLEMENTS_API_KEY;
  if (!url || !account || !key) return { ok: true, mode: 'standalone' };

  if (cache && cache.expires > Date.now()) return cache.decision;

  let decision: EntitlementDecision;
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/api/v1/entitlements/${account}`, {
      headers: { 'X-Entitlements-Key': key },
    });
    if (!res.ok) {
      decision = { ok: true, mode: 'upstream-error' };
    } else {
      const data = (await res.json()) as { products?: string[] };
      decision = data.products?.includes('profitpulse')
        ? { ok: true, mode: 'entitled' }
        : { ok: false, mode: 'denied' };
    }
  } catch {
    decision = { ok: true, mode: 'upstream-error' };
  }

  cache = { decision, expires: Date.now() + TTL_MS };
  return decision;
}
