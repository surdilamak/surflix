/**
 * Smoke for GET /api/watch (PLAN sso-direct-play T1). GETs only, no DB access, node:http-free (fetch with redirect: 'manual').
 * Start the app with throwaway env, then:
 *   BASE=http://localhost:3741 SECRET=<SSO_SHARED_SECRET of that server> MODE=on  node scripts/smoke-watch-handoff.mjs
 *   MODE=off      server started without PLAY_HANDOFF      -> every answer is today's link, no cookie
 *   MODE=httpbase server started with an http:// or off-domain NEXT_PUBLIC_JELLYFIN_URL -> same fallback
 * The server needs JELLYFIN_SERVER_ID set (so nothing calls a real Jellyfin) and NEXT_PUBLIC_JELLYFIN_URL=https://streaming.surflix.my.id (mode on).
 */
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const BASE = process.env.BASE || 'http://localhost:3000';
const SECRET = process.env.SECRET || '';
const MODE = process.env.MODE || 'on';
const USER = '0123456789abcdef0123456789abcdef';
const ITEM = 'fedcba9876543210fedcba9876543210';
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };

function ssoCookie(userId = USER) {
  const p = Buffer.from(JSON.stringify({ u: userId, n: 'smoke', e: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  return `surflix_sso=${p}.${createHmac('sha256', SECRET).update(p).digest('base64url')}`;
}
async function watch(qs, cookie, headers = {}) {
  const r = await fetch(`${BASE}/api/watch?${qs}`, { redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...headers } });
  return { status: r.status, loc: r.headers.get('location') || '', cookies: r.headers.getSetCookie?.() ?? [], cc: r.headers.get('cache-control') };
}
const isDetails = (loc) => /\/web\/#\/details\?id=[0-9a-f]{32}/.test(loc);

function checkToken(loc, nonce, { item, returnTo }) {
  const t = loc.split('#t=')[1];
  const [p64, sig] = t.split('.');
  const kH = createHmac('sha256', SECRET).update('surflix-handoff-v1').digest();
  const exp = createHmac('sha256', kH).update(p64).digest();
  const got = Buffer.from(sig, 'base64url');
  ok(got.length === exp.length && timingSafeEqual(got, exp), 'token signature verifies with an independent HMAC');
  const p = JSON.parse(Buffer.from(p64, 'base64url').toString());
  const now = Math.floor(Date.now() / 1000);
  ok(p.v === 1 && p.u === USER && p.i === item && p.r === returnTo, `payload u/i/r as expected (r=${p.r})`);
  ok(p.e > now && p.e <= now + 61, 'expires in 60 s');
  ok(p.b === createHash('sha256').update(nonce).digest('base64url'), 'b = sha256(nonce cookie)');
  ok(/^[A-Za-z0-9_-]{22}$/.test(p.j), 'jti is 16 random bytes');
}

if (MODE === 'on') {
  console.log('flag on, signed in');
  let r = await watch(`item=${ITEM}&back=${encodeURIComponent('/title/movie/603')}`, ssoCookie());
  ok(r.status === 303, `303 (${r.status})`);
  ok(r.loc.startsWith('https://streaming.surflix.my.id/SurflixSso/Handoff#t='), 'Location is the plugin handoff page with the token in the fragment');
  ok(!r.loc.includes('?') , 'no query string on the handoff URL');
  const c = r.cookies.find((x) => x.startsWith('surflix_handoff='));
  ok(!!c && /Domain=\.surflix\.my\.id/.test(c) && /Path=\/SurflixSso/.test(c) && /HttpOnly/.test(c) && /Secure/.test(c) && /SameSite=Lax/i.test(c) && /Max-Age=120/.test(c), 'cookie attributes: ' + (c || 'missing').replace(/=[^;]+/, '=<nonce>'));
  ok(r.cc === 'no-store', 'Cache-Control no-store');
  if (c) checkToken(r.loc, c.split(';')[0].split('=')[1], { item: ITEM, returnTo: 'https://surflix.my.id/title/movie/603' });

  r = await watch(`item=${ITEM}&back=${encodeURIComponent('/title/tv/1')}`, ssoCookie(), { 'x-forwarded-host': 'request.surflix.my.id' });
  ok(r.loc.includes('#t=') && JSON.parse(Buffer.from(r.loc.split('#t=')[1].split('.')[0], 'base64url')).r === 'https://request.surflix.my.id/title/tv/1', 'returnTo uses the known origin of the request host');
  r = await watch(`item=${ITEM}&back=/x`, ssoCookie(), { 'x-forwarded-host': 'evil.example' });
  ok(JSON.parse(Buffer.from(r.loc.split('#t=')[1].split('.')[0], 'base64url')).r === 'https://surflix.my.id/x', 'an unknown Host header falls back to the apex origin, never echoed');

  r = await watch('to=home', ssoCookie());
  ok(r.status === 303 && r.loc.includes('/SurflixSso/Handoff#t=') && JSON.parse(Buffer.from(r.loc.split('#t=')[1].split('.')[0], 'base64url')).i === '', 'to=home: token with an empty item');
  r = await watch(`item=${ITEM}`, ssoCookie());
  ok(JSON.parse(Buffer.from(r.loc.split('#t=')[1].split('.')[0], 'base64url')).r === 'https://surflix.my.id/', 'no back = Surflix home');

  console.log('flag on, fallbacks (303 to today\'s link, no cookie)');
  const cases = [
    ['signed out', `item=${ITEM}&back=/title/movie/603`, undefined, 'details'],
    ['forged sso cookie', `item=${ITEM}&back=/x`, ssoCookie().replace(/.$/, (ch) => (ch === 'A' ? 'B' : 'A')), 'details'],
    ['non-hex viewer id', `item=${ITEM}&back=/x`, ssoCookie('not-a-hex-id'), 'details'],
    ['back=//evil.com', `item=${ITEM}&back=${encodeURIComponent('//evil.com')}`, ssoCookie(), 'details'],
    ['back=/\\evil.com', `item=${ITEM}&back=${encodeURIComponent('/\\evil.com')}`, ssoCookie(), 'details'],
    ['back=%2f%2fevil.com', `item=${ITEM}&back=${encodeURIComponent('/%2f%2fevil.com')}`, ssoCookie(), 'details'],
    ['back=https://evil.com', `item=${ITEM}&back=${encodeURIComponent('https://evil.com/')}`, ssoCookie(), 'details'],
    ['bad item (short)', 'item=123&back=/x', ssoCookie(), 'home'],
    ['bad item (injection)', `item=${encodeURIComponent('"><script>')}&back=/x`, ssoCookie(), 'home'],
    ['no item, no to', 'back=/x', ssoCookie(), 'home'],
    ['to=home signed out', 'to=home', undefined, 'home'],
  ];
  for (const [name, qs, cookie, want] of cases) {
    const r2 = await watch(qs, cookie);
    const good = r2.status === 303 && !r2.cookies.some((x) => x.startsWith('surflix_handoff')) && !r2.loc.includes('SurflixSso') && !r2.loc.includes('evil') && (want === 'details' ? isDetails(r2.loc) : !r2.loc.includes('#/details'));
    ok(good, `${name} -> ${r2.status} ${r2.loc.slice(0, 90)}`);
  }
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  ok(cfg.playHandoff === true, 'config.playHandoff true');
} else {
  console.log(`MODE=${MODE}: every answer is today's link, no cookie`);
  for (const qs of [`item=${ITEM}&back=/title/movie/603`, 'to=home']) {
    const r = await watch(qs, ssoCookie());
    ok(r.status === 303 && !r.cookies.length && !r.loc.includes('SurflixSso') && (qs.startsWith('to=') ? true : isDetails(r.loc)), `${qs.slice(0, 20)} -> ${r.status} ${r.loc}`);
  }
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  ok(cfg.playHandoff === false, 'config.playHandoff false');
}
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
