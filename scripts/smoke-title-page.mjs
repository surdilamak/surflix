#!/usr/bin/env node
/**
 * Title page smoke test (wave 3, T6). node:http so Host can be set.
 *
 *   BASE=http://localhost:3000 ONE=1 MOVIE=603 TV=1399 node scripts/smoke-title-page.mjs
 *   DOWN_BASE=http://localhost:3412 ...   (optional) a second server whose JELLYSEERR_URL is unreachable:
 *                                         MOVIE_LIB must be a library id, it must give the partial page, not a 500/404.
 *
 * Needs a server with the one-domain flag (ONE=1 sends surflix_host=one), a library snapshot, and a Jellyseerr
 * (the mock) that knows MOVIE / TV and answers 404 for 99999999. Exit code 1 when any check fails.
 */
import http from 'node:http';

const BASE = new URL(process.env.BASE || 'http://localhost:3000');
const DOWN = process.env.DOWN_BASE ? new URL(process.env.DOWN_BASE) : null;
const MOVIE = process.env.MOVIE || '603', TV = process.env.TV || '1399', MOVIE_LIB = process.env.MOVIE_LIB || MOVIE;
const APEX = 'surflix.my.id';
let pass = 0, fail = 0, skip = 0;
const check = async (n, fn) => { try { await fn(); pass++; console.log(`PASS  ${n}`); } catch (e) { fail++; console.log(`FAIL  ${n}: ${e.message}`); } };
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: expected ${b}, got ${a}`); };
const truthy = (v, w) => { if (!v) throw new Error(w); };

const req = (base, path, host = APEX, cookie = '', extra = {}) => new Promise((resolve, reject) => {
  const c = ['surflix_host=one', cookie].filter(Boolean).join('; ');
  const r = http.request({ host: base.hostname, port: base.port, path, headers: { host, 'x-forwarded-proto': 'https', cookie: c, ...extra } }, (res) => {
    let d = ''; res.on('data', (x) => (d += x)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
  });
  r.on('error', reject); r.end();
});
const meta = (b, prop) => (b.match(new RegExp(`property="${prop}" content="([^"]+)"`)) || [])[1];

// 1. status codes
if ((await req(BASE, `/title/movie/${MOVIE}`)).status === 404 && (await req(BASE, `/title/tv/${TV}`)).status === 404) {
  console.log('SKIP  the /title route does not exist on this server yet (both ids 404). Redirect rows live in smoke-one-domain.mjs.');
  skip++; process.exit(0);
}
for (const [t, id] of [['movie', MOVIE], ['tv', TV]]) {
  await check(`/title/${t}/${id} -> 200`, async () => {
    const r = await req(BASE, `/title/${t}/${id}`);
    eq(r.status, 200, 'status');
    truthy(/<h1/.test(r.body), 'has an h1');
    // 5. no absolute request.* / reference.* links in the page
    const bad = r.body.match(/(?:href|src|action)="https?:\/\/(?:request|reference)\.[^"]*"/g);
    truthy(!bad, `absolute old-host links: ${(bad || []).slice(0, 3).join(' ')}`);
  });
  // 2. og:url is the public path
  await check(`/title/${t}/${id} og:url is the public path`, async () => {
    const r = await req(BASE, `/title/${t}/${id}`);
    eq(meta(r.body, 'og:url'), `https://${APEX}/title/${t}/${id}`, 'og:url');
  });
}
await check('unknown id -> 404', async () => eq((await req(BASE, '/title/movie/99999999')).status, 404, 'status'));
await check('bad type -> 404', async () => eq((await req(BASE, '/title/book/1')).status, 404, 'status'));
await check('bad id -> 404', async () => eq((await req(BASE, '/title/movie/abc')).status, 404, 'status'));
await check('404 page is noindex', async () => {
  const r = await req(BASE, '/title/movie/99999999');
  truthy(/name="robots" content="[^"]*noindex/.test(r.body) || /noindex/.test(r.headers['x-robots-tag'] || ''), 'noindex');
});
await check('old hosts redirect to the apex in one hop', async () => {
  for (const h of ['request.surflix.my.id', 'reference.surflix.my.id']) {
    const r = await req(BASE, `/title/movie/${MOVIE}`, h);
    eq(r.status, 307, `${h} status`);
    eq(r.headers.location, `https://${APEX}/title/movie/${MOVIE}`, `${h} location`);
  }
});
// 3. Jellyseerr down
if (DOWN) {
  await check('Jellyseerr down -> partial page (200, no crash)', async () => {
    const r = await req(DOWN, `/title/movie/${MOVIE_LIB}`);
    eq(r.status, 200, 'status');
    truthy(/<h1/.test(r.body), 'has an h1');
  });
  await check('Jellyseerr down + unknown id -> not a 500', async () => {
    const r = await req(DOWN, '/title/movie/99999999');
    truthy(r.status !== 500, `got ${r.status}`);
  });
} else { skip++; console.log('SKIP  Jellyseerr-down checks (set DOWN_BASE)'); }
// S5: title-facts is language-dependent, so the HTTP cache must be private
await check('title-facts: Cache-Control is private (no shared cache)', async () => {
  const r = await req(BASE, `/api/title-facts?type=movie&id=${MOVIE}`);
  if (r.status !== 200) throw new Error(`status ${r.status} (the mock must know MOVIE)`);
  eq(r.headers['cache-control'], 'private, max-age=300', 'cache-control');
});
// S1: a burst from one IP gets the `down` state (200, never 404) once over 60 renders a minute
await check('rate limit: over 60 renders/min from one IP -> 200 down page, never 404', async () => {
  const ip = { 'x-forwarded-for': `203.0.113.${100 + Math.floor(Math.random() * 100)}` };
  let last, saw404 = false;
  for (let i = 0; i < 66; i++) {
    last = await req(BASE, `/title/movie/${MOVIE}`, APEX, '', ip);
    if (last.status === 404) saw404 = true;
  }
  truthy(!saw404, 'a 404 appeared during the burst');
  eq(last.status, 200, 'status over the limit');
  truthy(/isn(?:'|&#x27;|&#39;)t loading right now/i.test(last.body), 'over the limit it is the down state (EN copy)');
  // another IP is not affected
  const other = await req(BASE, `/title/movie/${MOVIE}`, APEX, '', { 'x-forwarded-for': '198.51.100.9' });
  eq(other.status, 200, 'other IP');
});
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped`);
process.exit(fail ? 1 : 0);
