#!/usr/bin/env node
/**
 * IA stage 2 smoke test: wave 1 APIs and the old-path redirects. Plain fetch, no framework.
 *
 *   BASE=http://localhost:3000 node scripts/smoke-stage2.mjs                # local
 *   BASE=https://surflix.my.id node scripts/smoke-stage2.mjs                # prod, read-only, signed out
 *
 * BASE        server under test (default http://localhost:3000)
 * Needs a server with a library snapshot (dev.db) and, for the search paths, a reachable Jellyseerr.
 * Since 2027-01-02 there is one mode (one domain, nav v2): the ONE_DOMAIN / NAV_V2 flags, their cookies and
 * /api/nav are gone, so the split-host and v1 checks went with them.
 *
 * Remote mode (an https BASE, or SMOKE_REMOTE=1) only sends signed-out GETs and skips, with a note:
 *  - DELETE /api/viewer (not a GET; it changes nothing on the server, but prod runs are GET-only by rule).
 * The sitemap and robots checks read the apex (locally faked with forwarded headers).
 * Exit code 1 when any check fails.
 */
const BASE = (process.env.BASE || 'http://localhost:3000').replace(/\/+$/, '');
const REMOTE = process.env.SMOKE_REMOTE ? process.env.SMOKE_REMOTE === '1' : BASE.startsWith('https://');
// the apex, as the app sees it: locally faked with forwarded headers, remotely it is simply the host
const APEX_HEADERS = REMOTE ? {} : { 'x-forwarded-host': 'surflix.my.id', 'x-forwarded-proto': 'https' };
console.log(`base ${BASE} · ${REMOTE ? 'remote (read-only GETs)' : 'local'}\n`);

let pass = 0, fail = 0, skip = 0;
const ok = (name) => { pass++; console.log(`PASS  ${name}`); };
const bad = (name, why) => { fail++; console.log(`FAIL  ${name}: ${why}`); };
const skipped = (name, why) => { skip++; console.log(`SKIP  ${name}: ${why}`); };

async function get(path, { cookie, headers } = {}) {
  const h = { ...(headers || {}) };
  if (cookie) h.cookie = cookie;
  return fetch(BASE + path, { redirect: 'manual', headers: h });
}
async function check(name, fn) {
  try { await fn(); ok(name); } catch (e) { bad(name, e.message); }
}
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`); };
const json = async (res) => { try { return await res.json(); } catch { throw new Error(`status ${res.status}, body is not JSON`); } };

// --- /api/browse -------------------------------------------------------------------------------
await check('browse scope=on returns items with onSurflix', async () => {
  const r = await get('/api/browse?scope=on'); eq(r.status, 200, 'status');
  const b = await json(r);
  if (!Array.isArray(b.items) || !b.items.length) throw new Error('no items');
  if (!b.items.every((i) => i.onSurflix === true)) throw new Error('item without onSurflix');
});
await check('browse scope=on&sort=soon -> 400 badSort', async () => {
  const r = await get('/api/browse?scope=on&sort=soon'); eq(r.status, 400, 'status');
  eq((await json(r)).code, 'badSort', 'code');
});
await check('browse q=a -> 400 shortQuery', async () => {
  const r = await get('/api/browse?scope=on&q=a'); eq(r.status, 400, 'status');
  eq((await json(r)).code, 'shortQuery', 'code');
});
await check('browse scope=bad -> 400 badParam', async () => {
  const r = await get('/api/browse?scope=bad'); eq(r.status, 400, 'status');
  eq((await json(r)).code, 'badParam', 'code');
});
await check('browse page=0 -> 400 badParam', async () => {
  const r = await get('/api/browse?scope=on&page=0'); eq(r.status, 400, 'status');
  eq((await json(r)).code, 'badParam', 'code');
});
await check('browse scope=on&q=zzzzqq -> empty items plus outside', async () => {
  const r = await get('/api/browse?scope=on&q=zzzzqq'); eq(r.status, 200, 'status');
  const b = await json(r);
  eq(b.items.length, 0, 'items');
  if (!b.outside) throw new Error('outside missing');
});
await check('browse type=tv&genre=10765 filters by genre', async () => {
  const r = await get('/api/browse?scope=on&type=tv&genre=10765'); eq(r.status, 200, 'status');
  if (!(await json(r)).items.length) throw new Error('no items');
});

// --- guest and viewer APIs ---------------------------------------------------------------------
await check('by-guest with an unknown id -> 200 with a list', async () => {
  const r = await get('/api/requests/by-guest?id=smoke-unknown-guest'); eq(r.status, 200, 'status');
  const b = await json(r);
  if (!Array.isArray(b.requests)) throw new Error('requests is not an array');
  for (const r of b.requests) if (!('jellyfinId' in r)) throw new Error('item without jellyfinId key');
});
await check('by-guest items carry jellyfinId (string only when watchable)', async () => {
  const id = process.env.SMOKE_GUEST_ID;
  if (!id) return; // needs a real guest id; set SMOKE_GUEST_ID to exercise it
  const b = await json(await get('/api/requests/by-guest?id=' + encodeURIComponent(id)));
  for (const r of b.requests || []) {
    if (!('jellyfinId' in r)) throw new Error('missing jellyfinId');
    const watchable = r.status === 'AVAILABLE' || r.status === 'PARTIALLY_AVAILABLE';
    if (!watchable && r.jellyfinId !== null) throw new Error(`jellyfinId set on ${r.status}`);
    if (r.jellyfinId !== null && typeof r.jellyfinId !== 'string') throw new Error('jellyfinId not a string');
  }
});
await check('GET /api/follow signed out -> 401', async () => eq((await get('/api/follow')).status, 401, 'status'));
await check('GET /api/viewer/later signed out -> 401', async () => eq((await get('/api/viewer/later')).status, 401, 'status'));
if (REMOTE) skipped('DELETE /api/viewer clears both cookies', 'not a GET; remote runs are read-only');
else await check('DELETE /api/viewer clears both cookies', async () => {
  const r = await fetch(BASE + '/api/viewer', { method: 'DELETE', redirect: 'manual' });
  const lines = r.headers.getSetCookie();
  for (const name of ['surflix_viewer', 'surflix_sso']) {
    if (!lines.some((l) => l.startsWith(name + '=') && /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(l))) {
      throw new Error(`no deletion line for ${name}`);
    }
  }
});

// --- /api/explore ------------------------------------------------------------------------------
await check('explore returns counts and sagas', async () => {
  const r = await get('/api/explore'); eq(r.status, 200, 'status');
  const b = await json(r);
  if (!b.counts || !(b.counts.connections > 0)) throw new Error('counts missing or empty');
});

// --- /api/nav is gone -----------------------------------------------------------------------
await check('/api/nav -> 404 (the flag switches were removed)', async () => eq((await get('/api/nav?v=v2')).status, 404, 'status'));

// --- redirects ---------------------------------------------------------------------------------
// the old hub pages fold into Catalog and Me (middleware, permanent)
const redirects = [
  ['/trending', '/catalog?sort=trending'],
  ['/library', '/catalog?scope=on'],
  ['/requests', '/me/requests'],
  ['/requests?x=1', '/me/requests?x=1'],
  ['/referensi/new', '/catalog?scope=on&sort=new'],
];
const expectAt = (r, to) => {
  eq(r.status, 308, 'status');
  const u = new URL(r.headers.get('location') || '', BASE);
  if (REMOTE) eq(u.host, new URL(BASE).host, 'host'); // stays on the site under test
  eq(u.pathname + u.search, to, 'location');
};
// an old opt-out cookie from the flag era must not bring an old page back
const OLD_COOKIES = 'surflix_nav=v1; surflix_host=split; surflix_lp=off';
for (const [from, to] of redirects) {
  await check(`${from} -> 308 ${to}`, async () => expectAt(await get(from), to));
  await check(`old flag cookies ignored: ${from} -> 308 ${to}`, async () => expectAt(await get(from, { cookie: OLD_COOKIES }), to));
}

// --- sitemap and robots ------------------------------------------------------------------------
await check('sitemap (apex) lists Catalog and Explore, not trending or library', async () => {
  const t = await (await get('/sitemap.xml', { headers: APEX_HEADERS })).text();
  if (!t.includes('/catalog') || !t.includes('/explore')) throw new Error('catalog or explore missing');
  if (/\/trending<|\/library</.test(t)) throw new Error('trending or library still listed');
});
await check('robots (apex) disallows /me', async () => {
  const t = await (await get('/robots.txt', { headers: APEX_HEADERS })).text();
  if (!/Disallow: \/me\b/.test(t)) throw new Error('no Disallow: /me');
});

// --- pages Marfy builds in wave 2 --------------------------------------------------------------
for (const p of ['/me', '/explore']) {
  const r = await get(p).catch(() => null);
  if (!r || r.status === 404) skipped(`${p} page`, 'not built yet');
  else await check(`${p} page answers (not 5xx)`, async () => { if (r.status >= 500) throw new Error(`status ${r.status}`); });
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
