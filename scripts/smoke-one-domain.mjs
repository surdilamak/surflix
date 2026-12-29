#!/usr/bin/env node
/**
 * One-domain smoke test (plan T11). node:http so the Host header can be set. No framework.
 *
 *   BASE=http://localhost:3000 ONE=1 node scripts/smoke-one-domain.mjs   # flag on  (sends cookie surflix_host=one)
 *   BASE=http://localhost:3000 ONE=0 node scripts/smoke-one-domain.mjs   # flag off (no cookie: today's behaviour)
 *
 * The server needs a library snapshot (scratch dev.db). Exit code 1 when any check fails.
 */
import http from 'node:http';

const BASE = new URL(process.env.BASE || 'http://localhost:3000');
const ONE = process.env.ONE === '1';
const APEX = 'surflix.my.id';

let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log(`PASS  ${n}`); };
const bad = (n, why) => { fail++; console.log(`FAIL  ${n}: ${why}`); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${b}, got ${a}`); };
async function check(name, fn) { try { await fn(); ok(name); } catch (e) { bad(name, e.message); } }

function req(host, path, { method = 'GET', cookie, headers = {}, body } = {}) {
  const cookies = [ONE ? 'surflix_host=one' : null, cookie].filter(Boolean).join('; ');
  return new Promise((resolve, reject) => {
    const r = http.request(
      { host: BASE.hostname, port: BASE.port, path, method, headers: { host, 'x-forwarded-proto': 'https', ...(cookies ? { cookie: cookies } : {}), ...headers } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      }
    );
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

const REQ = 'request.surflix.my.id', REF = 'reference.surflix.my.id', LEG = 'surdilamak.my.id', LEGREQ = 'request.surdilamak.my.id';

async function redirectsTo(host, path, to, status) {
  const r = await req(host, path);
  eq(r.status, status, 'status');
  // Next writes ':' in a query as %3A; both decode to the same URL, so compare decoded
  eq(decodeURIComponent(r.headers.location || ''), decodeURIComponent(to), 'location');
  return r;
}

if (ONE) {
  const A = `https://${APEX}`;
  // [host, path, expected location (path on the apex)]
  const rows = [
    [REQ, '/requests', '/me/requests'],
    [REQ, '/requests?x=1', '/me/requests?x=1'],
    [REQ, '/browse?type=tv', '/catalog?type=tv'],
    [REQ, '/trending', '/catalog?sort=trending'],
    [REQ, '/library?x=1', '/catalog?scope=on&x=1'],
    [REQ, '/login', '/admin/login'],
    [REQ, '/admin/requests', '/admin/requests'],
    [REQ, '/me/settings', '/me/settings'],
    [REQ, '/?open=movie:5', '/?open=movie:5'],
    [REQ, '/referensi/galaxy?pending=1', '/explore/galaxy?pending=1'],
    [REQ, '/referensi/movie/62', '/explore/connections/movie/62'],
    [REQ, '/referensi/timeline/star-wars?film=movie:1', '/explore/order/star-wars?film=movie:1'],
    [REF, '/', '/explore/connections'],
    [REF, '/?saga=star-wars', '/explore/order/star-wars'],
    [REF, '/movie/603', '/explore/connections/movie/603'],
    [REF, '/tv/1?a=b', '/explore/connections/tv/1?a=b'],
    [REF, '/new', '/catalog?scope=on&sort=new'],
    [REF, '/galaxy?select=movie:1', '/explore/galaxy?select=movie:1'],
    [REF, '/timeline', '/explore/order'],
    [REF, '/timeline/star-wars?film=movie:1', '/explore/order/star-wars?film=movie:1'],
    [REF, '/timeline?saga=star-wars', '/explore/order/star-wars'],
    [REF, '/browse', '/catalog'],
    [REF, '/catalog', '/catalog'],
    [REF, '/me', '/me'],
    [REF, '/weird', '/weird'],
    [LEG, '/', '/'],
    [LEG, '/requests', '/me/requests'],
    [LEGREQ, '/library', '/catalog?scope=on'],
    [APEX, '/browse?sort=new', '/catalog?sort=new'],
    [APEX, '/referensi/timeline/x', '/explore/order/x'],
    [APEX, '/landing', '/'],
    [APEX, '/login', '/admin/login'],
    [APEX, '/requests', '/me/requests'],
  ];
  for (const [h, p, to] of rows) {
    await check(`ONE ${h}${p} -> 307 ${to}`, async () => {
      const r = await redirectsTo(h, p, A + to, 307);
      eq(r.headers['cache-control'], 'no-store', 'cache-control');
    });
  }
  await check('ONE www -> apex 308 (unchanged)', async () => redirectsTo('www.surflix.my.id', '/catalog?x=1', `${A}/catalog?x=1`, 308));

  // apex pages are served (rewrites and pass-through), not redirected
  for (const p of ['/explore/connections', '/explore/connections/movie/603', '/explore/order', '/explore/galaxy', '/catalog', '/catalog?scope=on', '/explore', '/']) {
    await check(`ONE apex ${p} -> 200`, async () => {
      const r = await req(APEX, p);
      eq(r.status, 200, 'status');
    });
  }
  await check('ONE apex / is the landing without a viewer cookie', async () => {
    const r = await req(APEX, '/');
    if (!/lp-/.test(r.body)) throw new Error('landing markup (lp-) missing');
  });
  await check('ONE apex /explore/order?saga=star-wars -> /explore/order/star-wars', async () => {
    const r = await req(APEX, '/explore/order?saga=star-wars');
    eq(r.status, 307, 'status');
    eq(new URL(r.headers.location, A).pathname, '/explore/order/star-wars', 'location');
  });
  await check('ONE apex film map og:image is on the apex', async () => {
    const r = await req(APEX, '/explore/connections/movie/603');
    const m = r.body.match(/property="og:image" content="([^"]+)"/);
    if (!m || !m[1].startsWith(`${A}/api/og/`)) throw new Error(`og:image = ${m && m[1]}`);
  });
  await check('ONE apex sitemap is the merged list', async () => {
    const r = await req(APEX, '/sitemap.xml');
    for (const s of ['/catalog', '/explore/connections', '/explore/galaxy', '/explore/order']) if (!r.body.includes(s)) throw new Error(`missing ${s}`);
    if (r.body.includes('/browse')) throw new Error('lists /browse');
    if (r.body.includes('/referensi')) throw new Error('lists /referensi');
  });
  await check('ONE old hosts keep their own sitemaps (200)', async () => {
    eq((await req(REQ, '/sitemap.xml')).status, 200, 'request sitemap');
    eq((await req(REF, '/sitemap.xml')).status, 200, 'reference sitemap');
  });
  await check('ONE /admin (signed out) -> /admin/login, /admin/login 200 (no loop)', async () => {
    const r = await req(APEX, '/admin');
    eq(r.status, 307, 'status');
    eq(new URL(r.headers.location, A).pathname, '/admin/login', 'location');
    eq((await req(APEX, '/admin/login')).status, 200, '/admin/login');
  });
} else {
  // flag off = today's rules
  await check('OFF reference host / is served (rewrite), no redirect', async () => eq((await req(REF, '/')).status, 200, 'status'));
  await check('OFF request host /browse -> 200', async () => eq((await req(REQ, '/browse')).status, 200, 'status'));
  await check('OFF apex /browse -> 308 request.*/browse', async () => redirectsTo(APEX, '/browse?x=1', 'https://request.surflix.my.id/browse?x=1', 308));
  await check('OFF apex /referensi/x -> 308 reference.*/x', async () => redirectsTo(APEX, '/referensi/movie/62', 'https://reference.surflix.my.id/movie/62', 308));
  await check('OFF request host /referensi/movie/62 -> 308 reference.*', async () => redirectsTo(REQ, '/referensi/movie/62', 'https://reference.surflix.my.id/movie/62', 308));
  await check('OFF reference host /browse -> 308 request.*', async () => redirectsTo(REF, '/browse', 'https://request.surflix.my.id/browse', 308));
  await check('OFF /explore/connections is NOT a route (404) on request host', async () => eq((await req(REQ, '/explore/connections')).status, 404, 'status'));
  await check('OFF /catalog is NOT a route (404) on request host', async () => eq((await req(REQ, '/catalog')).status, 404, 'status'));
  await check('OFF /login still works on request host', async () => eq((await req(REQ, '/login')).status, 200, 'status'));
  await check('OFF /admin/login works too', async () => eq((await req(REQ, '/admin/login')).status, 200, 'status'));
  await check('OFF /admin (signed out) -> /admin/login', async () => {
    const r = await req(REQ, '/admin');
    eq(r.status, 307, 'status');
    eq(new URL(r.headers.location, 'https://x').pathname, '/admin/login', 'location');
  });
  await check('OFF www -> apex 308', async () => redirectsTo('www.surflix.my.id', '/x', 'https://surflix.my.id/x', 308));
  await check('OFF sitemap on reference host lists /timeline (old list)', async () => {
    const r = await req(REF, '/sitemap.xml');
    if (!r.body.includes('/timeline')) throw new Error('no /timeline');
  });
}

// both modes: integrations and static files are never redirected
await check('request.* POST /api/webhooks/jellyseerr -> 401, not 30x', async () => {
  const r = await req(REQ, '/api/webhooks/jellyseerr', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  eq(r.status, 401, 'status');
});
await check('request.* POST /api/telegram/webhook -> not 30x', async () => {
  const r = await req(REQ, '/api/telegram/webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (r.status >= 300 && r.status < 400) throw new Error(`redirected ${r.status}`);
});
await check('request.* /sw.js -> 200', async () => eq((await req(REQ, '/sw.js')).status, 200, 'status'));
await check('reference.* /api/og/default -> 200', async () => eq((await req(REF, '/api/og/default')).status, 200, 'status'));

// new server pieces, both modes
await check('/api/me/summary signed out -> 401 needsLogin', async () => {
  const r = await req(REQ, '/api/me/summary');
  eq(r.status, 401, 'status');
  eq(JSON.parse(r.body).code, 'needsLogin', 'code');
});
await check('/api/me/ready-seen signed out -> 401', async () => {
  const r = await req(REQ, '/api/me/ready-seen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"all":true}' });
  eq(r.status, 401, 'status');
});
await check('/api/config defaultLang: Accept-Language id', async () => {
  const r = await req(REQ, '/api/config', { headers: { 'accept-language': 'id-ID,id;q=0.9,en;q=0.5' } });
  eq(JSON.parse(r.body).defaultLang, ONE ? 'id' : 'en', 'defaultLang');
  const r2 = await req(REQ, '/api/config', { headers: { 'accept-language': 'en-US,en;q=0.9,id;q=0.5' } });
  eq(JSON.parse(r2.body).defaultLang, 'en', 'defaultLang (en)');
  const r3 = await req(REQ, '/api/config', { cookie: 'surflix_lang=en', headers: { 'accept-language': 'id' } });
  if (r3.headers['set-cookie']) throw new Error('config must not set a cookie');
});
await check('/api/detail returns originCountries and houseRuleBlocked', async () => {
  const r = await req(REQ, '/api/detail?type=movie&id=603');
  if (r.status !== 200) throw new Error(`status ${r.status}`);
  const b = JSON.parse(r.body);
  if (!Array.isArray(b.originCountries) || typeof b.houseRuleBlocked !== 'boolean') throw new Error('fields missing');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
