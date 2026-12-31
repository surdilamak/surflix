/**
 * Play handoff token (PLAN sso-direct-play §3.2). Pure apart from node:crypto.
 *
 * Surflix mints it in /api/watch; the Jellyfin plugin (jellyfin-plugin/Surflix.Sso/HandoffToken.cs) verifies it
 * and turns it into a Jellyfin web session. Both sides are checked against jellyfin-plugin/test-vectors.json.
 *
 *   kH      = HMAC-SHA256(key = SSO_SHARED_SECRET, msg = "surflix-handoff-v1")   (domain-separated from the surflix_sso cookie)
 *   token   = base64url(JSON payload) + "." + base64url(HMAC-SHA256(kH, payloadB64))
 *   payload = { v:1, u:<jellyfin user id, 32 hex>, i:<item id, 32 hex or "">, r:<absolute returnTo>,
 *               j:<16 random bytes b64url>, b:<b64url sha256(nonce)>, e:<epoch s, now+60> }
 *
 * The nonce travels in the HttpOnly cookie `surflix_handoff` (Path=/SurflixSso), so a token alone is useless.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const HANDOFF_COOKIE = 'surflix_handoff';
export const HANDOFF_TTL_S = 60;
/** The plugin rejects a token whose expiry is further away than this. */
export const HANDOFF_MAX_AHEAD_S = 120;
export const HANDOFF_COOKIE_MAX_AGE_S = 120;

export interface HandoffPayload {
  v: 1;
  u: string;
  i: string;
  r: string;
  j: string;
  b: string;
  e: number;
}

export type HandoffError = 'format' | 'signature' | 'version' | 'expired' | 'ahead' | 'nonce';

export function handoffKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('surflix-handoff-v1').digest();
}

export function nonceHash(nonce: string): string {
  return createHash('sha256').update(nonce, 'utf8').digest('base64url');
}

export function newNonce(): string {
  return randomBytes(16).toString('base64url');
}

export interface MintInput {
  secret: string;
  userId: string;
  itemId: string;
  returnTo: string;
  /** Test hooks. Production leaves them out. */
  now?: number;
  jti?: string;
  nonce?: string;
}

/** Returns the token and the nonce that must go in the cookie. */
export function mintHandoff(input: MintInput): { token: string; nonce: string; payload: HandoffPayload } {
  const nonce = input.nonce ?? newNonce();
  const now = Math.floor((input.now ?? Date.now()) / 1000);
  const payload: HandoffPayload = {
    v: 1,
    u: input.userId,
    i: input.itemId,
    r: input.returnTo,
    j: input.jti ?? randomBytes(16).toString('base64url'),
    b: nonceHash(nonce),
    e: now + HANDOFF_TTL_S,
  };
  const p64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', handoffKey(input.secret)).update(p64).digest('base64url');
  return { token: `${p64}.${sig}`, nonce, payload };
}

/** What the plugin does (minus the jti, Origin, user and returnTo checks, which need server state). Used by the check script. */
export function verifyHandoff(
  token: string,
  nonce: string,
  secret: string,
  nowMs = Date.now(),
): { ok: true; payload: HandoffPayload } | { ok: false; error: HandoffError } {
  const dot = token.indexOf('.');
  if (dot < 1) return { ok: false, error: 'format' };
  const p64 = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1), 'base64url');
  const expected = createHmac('sha256', handoffKey(secret)).update(p64).digest();
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, error: 'signature' };
  let p: HandoffPayload;
  try {
    p = JSON.parse(Buffer.from(p64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'format' };
  }
  if (p.v !== 1) return { ok: false, error: 'version' };
  if (typeof p.e !== 'number' || typeof p.b !== 'string') return { ok: false, error: 'format' };
  const now = Math.floor(nowMs / 1000);
  if (p.e < now) return { ok: false, error: 'expired' };
  if (p.e > now + HANDOFF_MAX_AHEAD_S) return { ok: false, error: 'ahead' };
  const a = Buffer.from(nonceHash(nonce));
  const b = Buffer.from(p.b);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, error: 'nonce' };
  return { ok: true, payload: p };
}

/** Per-browser test switch, set via /api/nav?play=on|off|clear (same pattern as surflix_lp). */
export const PLAY_COOKIE = 'surflix_play';

/**
 * Flag precedence, the same as the landing flag: cookie `surflix_play=on` -> on, `surflix_play=off` -> off,
 * otherwise env `PLAY_HANDOFF=1|true|on`. So the cookie wins both ways: a browser can opt in while the env is off
 * (test on prod alone) and can opt out while it is on. `playCookie` is the cookie value; callers read it.
 */
export function handoffEnabled(playCookie?: string): boolean {
  if (playCookie === 'on') return true;
  if (playCookie === 'off') return false;
  const v = (process.env.PLAY_HANDOFF || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'on';
}

/** Surflix can only hand off when SSO_SHARED_SECRET is valid and the Jellyfin URL is https under the cookie domain (or the nonce cookie would not reach the plugin). */
export function handoffTarget(playCookie?: string): { base: string; cookieDomain: string } | null {
  if (!handoffEnabled(playCookie)) return null;
  if ((process.env.SSO_SHARED_SECRET || '').length < 16) return null;
  const raw = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  const domain = (process.env.VIEWER_COOKIE_DOMAIN || '').trim().replace(/^\./, '').toLowerCase();
  if (!raw || !domain) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host !== domain && !host.endsWith(`.${domain}`)) return null;
  return { base: raw, cookieDomain: `.${domain}` };
}
