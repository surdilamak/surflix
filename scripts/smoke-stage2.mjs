#!/usr/bin/env node
/**
 * IA stage 2 smoke test: wave 1 APIs and the flag-gated redirects. Plain fetch, no framework.
 *
 *   BASE=http://localhost:3000 node scripts/smoke-stage2.mjs                # local, split hosts (flag off)
 *   BASE=http://localhost:3000 ONE=1 node scripts/smoke-stage2.mjs          # local, ONE_DOMAIN (cookie surflix_host=one)
 *   BASE=https://surflix.my.id node scripts/smoke-stage2.mjs                # prod, read-only, signed out (ONE implied)
 *
 * BASE        server under test (default http://localhost:3000)
 * NAV_DEFAULT what a request WITHOUT a surflix_nav cookie should get: "v1" (default, env NAV_V2 unset)
 *             or "v2" (server started with NAV_V2=1)
 * Needs a server with a library snapshot (dev.db) and, for the search paths, a reachable Jellyseerr;
 * checks that need a page Marfy ships in wave 2 (/me, /explore) skip with a note while it is missing.
 * ONE         "1": expect the one-domain answers (redirects to /catalog, sitemap/robots of the apex). Locally it sends the
 *             cookie surflix_host=one; an https BASE implies it (prod runs ONE_DOMAIN=1), ONE=0 turns it off.
 *
 * Remote mode (an https BASE, or SMOKE_REMOTE=1) only sends signed-out GETs and skips, with a note:
 *  - DELETE /api/viewer (not a GET; it changes nothing on the server, but prod runs are GET-only by rule);
 *  - the checks that fake a host with x-forwarded-host (Cloudflare and the proxy set the real host, so the header
 *    cannot select request.* / reference.* there; smoke-one-domain.mjs covers the old hosts locally);
 *  - the v1 cookie opt-out (ONE_DOMAIN forces nav v2, so no cookie brings the old pages back).
 * The sitemap and robots checks then read the apex itself.
 * Exit code 1 when any check fails.
 */
const BASE = (process.env.BASE || 'http://localhost:3000').replace(/\/+$/, '');
const REMOTE = process.env.SMOKE_REMOTE ? process.env.SMOKE_REMOTE === '1' : BASE.startsWith('https://');
const ONE = process.env.ONE ? process.env.ONE === '1' : REMOTE;
const NAV_DEFAULT = ONE || process.env.NAV_DEFAULT === 'v2' ? 'v2' : 'v1';
// the apex, as the app sees it: locally faked with forwarded headers, remotely it is simply the host
const APEX_HEADERS = REMOTE ? {} : { 'x-forwarded-host': 'surflix.my.id', 'x-forwarded-proto': 'https' };
console.log(`base ${BASE} · ${REMOTE ? 'remote (read-only GETs)' : 'local'} · ${ONE ? 'ONE_DOMAIN' : 'split hosts'} · nav default ${NAV_DEFAULT}\n`);

let pass = 0, fail = 0, skip = 0;
const ok = (name) => { pass++; console.log(`PASS  ${name}`); };
const bad = (name, why) => { fail++; console.log(`FAIL  ${name}: ${why}`); };
const skipped = (name, why) => { skip++; console.log(`SKIP  ${name}: ${why}`); };

async function get(path, { cookie, headers } = {}) {
  const h = { ...(headers || {}) };
  // locally the flag is a per-browser cookie; prod has it in env, so nothing is sent there
  const c = [ONE && !REMOTE ? 'surflix_host=one' : null, cookie].filter(Boolean).join('; ');
  if (c) h.cookie = c;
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

// --- /api/nav ----------------------------------------------------------------------------------
await check('nav v=v2 -> 302 + surflix_nav=v2', async () => {
  const r = await get('/api/nav?v=v2'); eq(r.status, 302, 'status');
  if (!r.headers.getSetCookie().some((l) => l.startsWith('surflix_nav=v2'))) throw new Error('cookie missing');
});
await check('nav v=clear -> Max-Age=0', async () => {
  const r = await get('/api/nav?v=clear');
  if (!r.headers.getSetCookie().some((l) => l.startsWith('surflix_nav=;') && /Max-Age=0/i.test(l))) throw new Error('cookie not cleared');
});
await check('nav v=zzz -> 400', async () => eq((await get('/api/nav?v=zzz')).status, 400, 'status'));
await check('nav foreign Referer falls back to /', async () => {
  const r = await get('/api/nav?v=v2', { headers: { referer: 'https://evil.com/x' } });
  eq(new URL(r.headers.get('location'), BASE).pathname, '/', 'location');
});

// --- redirects ---------------------------------------------------------------------------------
const redirects = ONE
  ? [
      // ONE_DOMAIN: the old hub pages fold into Catalog and Me on the apex
      ['/trending', '/catalog?sort=trending'],
      ['/library', '/catalog?scope=on'],
      ['/requests', '/me/requests'],
      ['/requests?x=1', '/me/requests?x=1'],
      ['/referensi/new', '/catalog?scope=on&sort=new'],
    ]
  : [
      ['/trending', '/browse?scope=all&sort=trending'],
      ['/library', '/browse?scope=on&sort=new'],
      ['/requests', '/me/requests'],
      ['/requests?x=1', '/me/requests?x=1'],
      ['/referensi/new', '/browse?scope=on&sort=new'],
    ];
const REDIRECT = ONE ? 308 : 307; // middleware redirects are permanent under ONE_DOMAIN; page redirects stay 307
const expectAt = (r, to) => {
  eq(r.status, REDIRECT, 'status');
  const u = new URL(r.headers.get('location') || '', BASE);
  if (REMOTE) eq(u.host, new URL(BASE).host, 'host'); // stays on the site under test
  eq(u.pathname + u.search, to, 'location');
};
for (const [from, to] of redirects) {
  await check(`cookie v2: ${from} -> ${REDIRECT} ${to}`, async () => expectAt(await get(from, { cookie: 'surflix_nav=v2' }), to));
  if (ONE) {
    // ONE_DOMAIN forces nav v2: the v1 cookie must not bring the old page back
    await check(`cookie v1 (ignored under ONE_DOMAIN): ${from} -> ${REDIRECT} ${to}`, async () => expectAt(await get(from, { cookie: 'surflix_nav=v1' }), to));
  } else {
    await check(`cookie v1: ${from} -> 200`, async () => eq((await get(from, { cookie: 'surflix_nav=v1' })).status, 200, 'status'));
  }
  await check(`no cookie (default ${NAV_DEFAULT}): ${from}`, async () => {
    const r = await get(from);
    if (NAV_DEFAULT === 'v2') expectAt(r, to);
    else eq(r.status, 200, 'status');
  });
}
if (REMOTE || ONE) skipped('reference host: /new redirects to the request host', REMOTE ? 'needs a faked host header' : 'split hosts only (smoke-one-domain.mjs covers reference.* under ONE_DOMAIN)');
else await check('reference host: /new redirects to the request host', async () => {
  const r = await get('/referensi/new', { cookie: 'surflix_nav=v2', headers: { 'x-forwarded-host': 'reference.surflix.my.id', 'x-forwarded-proto': 'https' } });
  eq(r.status, 307, 'status');
  eq(r.headers.get('location'), 'https://request.surflix.my.id/browse?scope=on&sort=new', 'location');
});

// --- sitemap and robots ------------------------------------------------------------------------
const reqHost = { 'x-forwarded-host': 'request.surflix.my.id', 'x-forwarded-proto': 'https' };
if (ONE) {
  // one site: the apex's own sitemap and robots (no request.* host to ask for)
  await check('sitemap (apex) lists Catalog and Explore, not trending or library', async () => {
    const t = await (await get('/sitemap.xml', { headers: APEX_HEADERS })).text();
    if (!t.includes('/catalog') || !t.includes('/explore')) throw new Error('catalog or explore missing');
    if (/\/trending<|\/library</.test(t)) throw new Error('trending or library still listed');
  });
  await check('robots (apex) disallows /me', async () => {
    const t = await (await get('/robots.txt', { headers: APEX_HEADERS })).text();
    if (!/Disallow: \/me\b/.test(t)) throw new Error('no Disallow: /me');
  });
  for (const n of ['sitemap v1 (request host) lists trending and library', 'sitemap v2 (request host) drops trending and library', 'robots v2 disallows /me, v1 does not']) {
    skipped(n, REMOTE ? 'needs a faked host header' : 'split hosts only');
  }
} else {
await check('sitemap v1 (request host) lists trending and library', async () => {
  const t = await (await get('/sitemap.xml', { cookie: 'surflix_nav=v1', headers: reqHost })).text();
  if (!t.includes('/trending') || !t.includes('/library')) throw new Error('missing');
});
await check('sitemap v2 (request host) drops trending and library', async () => {
  const t = await (await get('/sitemap.xml', { cookie: 'surflix_nav=v2', headers: reqHost })).text();
  if (t.includes('/trending') || t.includes('/library')) throw new Error('still listed');
});
await check('robots v2 disallows /me, v1 does not', async () => {
  const a = await (await get('/robots.txt', { cookie: 'surflix_nav=v2', headers: reqHost })).text();
  const b = await (await get('/robots.txt', { cookie: 'surflix_nav=v1', headers: reqHost })).text();
  if (!/Disallow: \/me\b/.test(a)) throw new Error('v2 lacks /me');
  if (/Disallow: \/me\b/.test(b)) throw new Error('v1 has /me');
});
}

// --- pages Marfy builds in wave 2 --------------------------------------------------------------
for (const p of ['/me', '/explore']) {
  const r = await get(p, { cookie: 'surflix_nav=v2' }).catch(() => null);
  if (!r || r.status === 404) skipped(`${p} page`, 'not built yet');
  else await check(`${p} page answers (not 5xx)`, async () => { if (r.status >= 500) throw new Error(`status ${r.status}`); });
}

console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
