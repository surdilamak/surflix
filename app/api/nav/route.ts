/**
 * GET /api/nav?v=v2|v1|clear   or   /api/nav?host=one|split|clear
 *
 * Per-browser opt-in for the IA stage 2 navigation. Sets (v2, v1) or clears (clear) the cookie
 * `surflix_nav` on the parent domain, then redirects (302) back to the Referer when it is one of
 * our hosts, otherwise to `/`. No other effect.
 * `host=` does the same for the ONE_DOMAIN opt-in cookie `surflix_host` (one = on, split = off).
 * `lp=cine|off|clear` does the same for the cinematic landing cookie `surflix_lp` (cine = on, off = off).
 * `play=on|off|clear` does the same for the Play handoff cookie `surflix_play` (on = on, off = off, clear = follow
 * env PLAY_HANDOFF). The cookie wins over the env both ways (lib/handoff-token.ts handoffEnabled).
 */
import { NextRequest, NextResponse } from 'next/server';
import { LP_COOKIE, NAV_COOKIE } from '@/lib/nav-flag';
import { HOST_COOKIE } from '@/lib/one-domain';
import { PLAY_COOKIE } from '@/lib/handoff-token';

export const dynamic = 'force-dynamic';

const NINETY_DAYS = 60 * 60 * 24 * 90;

function isOurHost(host: string): boolean {
  return host === 'surflix.my.id' || host.endsWith('.surflix.my.id') || host === 'localhost' || host === '127.0.0.1';
}

/** Parent domain for the cookie so it carries across hosts; undefined for localhost / IPs. */
function cookieDomain(host: string): string | undefined {
  if (process.env.VIEWER_COOKIE_DOMAIN) return process.env.VIEWER_COOKIE_DOMAIN;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return undefined;
  const root = host.replace(/^(reference|request|www)\./, '');
  return root.includes('.') ? `.${root}` : undefined;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const hostParam = sp.get('host');
  const lpParam = sp.get('lp');
  const playParam = sp.get('play');
  let cookieName = NAV_COOKIE;
  let v = sp.get('v');
  let allowed = ['v2', 'v1', 'clear'];
  let msg = 'v must be v2, v1 or clear';
  if (hostParam !== null) {
    cookieName = HOST_COOKIE;
    v = hostParam;
    allowed = ['one', 'split', 'clear'];
    msg = 'host must be one, split or clear';
  } else if (lpParam !== null) {
    cookieName = LP_COOKIE;
    v = lpParam;
    allowed = ['cine', 'off', 'clear'];
    msg = 'lp must be cine, off or clear';
  } else if (playParam !== null) {
    cookieName = PLAY_COOKIE;
    v = playParam;
    allowed = ['on', 'off', 'clear'];
    msg = 'play must be on, off or clear';
  }
  if (v === null || !allowed.includes(v)) {
    return NextResponse.json({ error: msg, code: 'badParam' }, { status: 400 });
  }

  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host') || '').split(':')[0].toLowerCase();
  const proto = req.headers.get('x-forwarded-proto') || (host === 'localhost' || host === '127.0.0.1' ? 'http' : 'https');
  const origin = `${proto}://${req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost'}`;

  let target = new URL('/', origin).toString();
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      const r = new URL(referer);
      if ((r.protocol === 'https:' || r.protocol === 'http:') && isOurHost(r.hostname)) target = r.toString();
    } catch {}
  }

  const res = NextResponse.redirect(target, 302);
  res.headers.set('Cache-Control', 'private, no-store');
  const domain = cookieDomain(host);
  res.cookies.set(cookieName, v === 'clear' ? '' : v, {
    path: '/',
    sameSite: 'lax',
    secure: proto === 'https',
    maxAge: v === 'clear' ? 0 : NINETY_DAYS,
    ...(domain ? { domain } : {}),
  });
  return res;
}
