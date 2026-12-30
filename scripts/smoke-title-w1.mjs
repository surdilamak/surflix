#!/usr/bin/env node
/**
 * Title page wave 1 smoke test (T2, T3, T4). LOCAL / SCRATCH ONLY: it writes rows into the database.
 *
 *   SCRATCH_DB=/path/scratch.db SESSION_SECRET=<same as the server> WEBHOOK_SECRET=<same as the server> \
 *   BASE=http://localhost:3411 node scripts/smoke-title-w1.mjs
 *
 * Start the server with JELLYSEERR_URL=http://127.0.0.1:5099 (this script starts the mock Jellyseerr on that
 * port itself), the same SESSION_SECRET / WEBHOOK_SECRET, and DATABASE_URL=file:$SCRATCH_DB.
 * Refuses to run when SCRATCH_DB is missing or looks like prod. Needs the sqlite3 CLI. Never prints a secret.
 * Exit code 1 when any check fails.
 */
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { sealData } from 'iron-session';

const BASE = (process.env.BASE || 'http://localhost:3411').replace(/\/+$/, '');
const DB = process.env.SCRATCH_DB;
const SECRET = process.env.SESSION_SECRET;
const WH = process.env.WEBHOOK_SECRET;
const MOCK_PORT = Number(process.env.MOCK_PORT || 5099);
if (!DB || /\/data\/surflix\.db$/.test(DB) || !SECRET || SECRET.length < 32 || !WH) {
  console.error('Set SCRATCH_DB (a scratch copy), SESSION_SECRET (32+ chars) and WEBHOOK_SECRET. Refusing to run.');
  process.exit(2);
}

let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log(`PASS  ${n}`); };
const bad = (n, w) => { fail++; console.log(`FAIL  ${n}: ${w}`); };
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
async function check(n, fn) { try { await fn(); ok(n); } catch (e) { bad(n, e.message); } }
const sql = (q) => execFileSync('sqlite3', [DB, q], { encoding: 'utf8' }).trim();

// --- mock Jellyseerr: 7001 no mediaInfo, 7002 processing (3), 7003 unknown status (1), 7004 pending (2), anything else 500
const detail = (id, lang) => ({
  id, title: `Mock ${id}`, overview: `overview-${lang}`, tagline: null, genres: [{ id: 1, name: lang === 'id' ? 'Aksi' : 'Action' }],
  releaseDate: '2020-01-01', credits: { cast: [], crew: [] }, productionCountries: [],
  ...(id === 7002 ? { mediaInfo: { status: 3 } } : id === 7003 ? { mediaInfo: { status: 1 } } : id === 7004 ? { mediaInfo: { status: 2 } } : {}),
});
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const m = u.pathname.match(/^\/api\/v1\/(movie|tv)\/(\d+)$/);
  if (u.pathname === '/api/v1/status') { res.end('{"version":"mock"}'); return; }
  if (m && [7001, 7002, 7003, 7004].includes(Number(m[2]))) {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(detail(Number(m[2]), u.searchParams.get('language') === 'id' ? 'id' : 'en')));
    return;
  }
  res.statusCode = 500; res.end('{"message":"Unable to retrieve"}');
});
await new Promise((r) => mock.listen(MOCK_PORT, '127.0.0.1', r));

// --- scratch data
const run = Date.now().toString(36);
const ids = { a: `ga${run}`, b: `gb${run}`, c: `gc${run}` };
for (const [k, g] of Object.entries(ids)) {
  sql(`INSERT INTO Guest (id,name,email,createdAt,lastActive,jellyfinUserId) VALUES ('${g}','T ${k}','${g}@cookie.local',datetime('now'),datetime('now'),'u-${g}');`);
}
const req = (g, tmdb, status, note, minsAgo) =>
  sql(`INSERT INTO Request (id,guestId,tmdbId,mediaType,title,status,adminNote,requestedAt) VALUES ('r${g}${tmdb}${status}','${g}',${tmdb},'movie','T ${tmdb}','${status}',${note ? `'${note}'` : 'NULL'},datetime('now','-${minsAgo} minutes'));`);
req(ids.a, 7101, 'REJECTED', 'Not a fit', 5);
req(ids.a, 7102, 'FAILED', null, 5);
req(ids.a, 7103, 'REJECTED', 'old', 20);
req(ids.a, 7103, 'PENDING_ADMIN', null, 2);
req(ids.c, 7005, 'AVAILABLE', null, 10);
sql(`INSERT INTO TitleFollow (id,guestId,tmdbId,mediaType,title,createdAt) VALUES ('f${run}c','${ids.c}',7005,'movie','T 7005',datetime('now'));`);

const cookie = async (g) => `surflix_viewer=${await sealData({ userId: `u-${g}`, name: 'T' }, { password: SECRET })}`;
const call = async (path, { method = 'GET', ck, body, headers } = {}) => {
  const res = await fetch(BASE + path, { method, redirect: 'manual', headers: { ...(ck ? { cookie: ck } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await res.json(); } catch {}
  return { status: res.status, j };
};
const [ckA, ckB] = [await cookie(ids.a), await cookie(ids.b)];
const hook = (tmdbId, type = 'MEDIA_AVAILABLE') =>
  call('/api/webhooks/jellyseerr', { method: 'POST', headers: { authorization: `Bearer ${WH}` }, body: { notification_type: type, media: { tmdbId: String(tmdbId), media_type: 'movie', title: `Mock ${tmdbId}` } } });
const notifCount = (g, tmdb) => Number(sql(`SELECT count(*) FROM Notification WHERE guestId='${g}' AND tmdbId=${tmdb} AND type='follow_available';`));

try {
  // T2: language
  await check('T2 /api/detail: id then en each get their own language', async () => {
    const id1 = (await call('/api/detail?type=movie&id=7001', { ck: 'surflix_lang=id' })).j;
    const en1 = (await call('/api/detail?type=movie&id=7001', { ck: 'surflix_lang=en' })).j;
    const none = (await call('/api/detail?type=movie&id=7001')).j;
    eq(id1.overview, 'overview-id', 'id overview'); eq(id1.genres[0], 'Aksi', 'id genre');
    eq(en1.overview, 'overview-en', 'en overview'); eq(none.overview, 'overview-en', 'no cookie overview');
    const id2 = (await call('/api/detail?type=movie&id=7001', { ck: 'surflix_lang=id' })).j;
    eq(id2.overview, 'overview-id', 'id again (cached)');
  });
  await check('T2 /api/title-facts: language keyed', async () => {
    const id1 = (await call('/api/title-facts?type=movie&id=7002', { ck: 'surflix_lang=id' })).j;
    const en1 = (await call('/api/title-facts?type=movie&id=7002', { ck: 'surflix_lang=en' })).j;
    eq(id1.overview, 'overview-id', 'id'); eq(id1.genres[0], 'Aksi', 'id genre'); eq(en1.overview, 'overview-en', 'en');
  });

  // T4: closed
  await check('T4 anonymous: closed null', async () => { eq((await call('/api/requests/open?type=movie&id=7101')).j.closed, null, 'closed'); });
  await check('T4 requester sees REJECTED with note', async () => {
    const c = (await call('/api/requests/open?type=movie&id=7101', { ck: ckA })).j.closed;
    eq(c?.status, 'REJECTED', 'status'); eq(c?.adminNote, 'Not a fit', 'note');
  });
  await check('T4 requester sees FAILED, note null', async () => {
    const c = (await call('/api/requests/open?type=movie&id=7102', { ck: ckA })).j.closed;
    eq(c?.status, 'FAILED', 'status'); eq(c?.adminNote, null, 'note');
  });
  // Wave 3: following without an open Surflix request (title busy in Jellyseerr only)
  await check('W3 requests/open: following true for a follower with no open request', async () => {
    const j = (await call('/api/requests/open?type=movie&id=7005', { ck: await cookie(ids.c) })).j;
    eq(j.open, false, 'open'); eq(j.following, true, 'following'); eq(j.mine, false, 'mine');
  });
  await check('W3 requests/open: following false for a non-follower and for anonymous', async () => {
    eq((await call('/api/requests/open?type=movie&id=7005', { ck: ckB })).j.following, false, 'other account');
    eq((await call('/api/requests/open?type=movie&id=7005')).j.following, false, 'anonymous');
  });
  await check('T4 another account: closed null', async () => { eq((await call('/api/requests/open?type=movie&id=7101', { ck: ckB })).j.closed, null, 'closed'); });
  await check('T4 newer open request: closed null', async () => {
    const j = (await call('/api/requests/open?type=movie&id=7103', { ck: ckA })).j;
    eq(j.closed, null, 'closed'); eq(j.open, true, 'open'); eq(j.mine, true, 'mine');
  });
  await check('T4 old fields intact', async () => {
    const j = (await call('/api/requests/open?type=movie&id=7101', { ck: ckA })).j;
    for (const k of ['open', 'status', 'following', 'mine', 'inLibrary']) if (!(k in j)) throw new Error(`missing ${k}`);
  });

  // T3: follow + delivery
  await check('T3 follow, Jellyseerr processing (3) and pending (2): 200', async () => {
    eq((await call('/api/follow', { method: 'POST', ck: ckA, body: { tmdbId: 7002, mediaType: 'movie', title: 'x' } })).status, 200, '7002');
    eq((await call('/api/follow', { method: 'POST', ck: ckB, body: { tmdbId: 7004, mediaType: 'movie', title: 'x' } })).status, 200, '7004');
  });
  await check('T3 follow, status 1 / no mediaInfo / unknown id: 409 notOpen', async () => {
    for (const id of [7003, 7001, 99999999]) {
      const r = await call('/api/follow', { method: 'POST', ck: ckA, body: { tmdbId: id, mediaType: 'movie', title: 'x' } });
      eq(r.status, 409, `${id} status`); eq(r.j.code, 'notOpen', `${id} code`);
    }
  });
  await check('T3 signed out follow: 401', async () => { eq((await call('/api/follow', { method: 'POST', body: { tmdbId: 7002, mediaType: 'movie', title: 'x' } })).status, 401, 'status'); });
  await check('T3 follower row has the Jellyseerr title', async () => { eq(sql(`SELECT title FROM TitleFollow WHERE guestId='${ids.a}' AND tmdbId=7002;`), 'Mock 7002', 'title'); });
  await check('T3 webhook MEDIA_AVAILABLE: one follow_available, and not twice', async () => {
    eq((await hook(7002)).status, 200, 'webhook status');
    eq(notifCount(ids.a, 7002), 1, 'after first');
    await hook(7002);
    eq(notifCount(ids.a, 7002), 1, 'after second');
    eq(notifCount(ids.b, 7004), 0, 'other title untouched');
  });
  await check('T3 webhook for a series MEDIA_PARTIALLY_AVAILABLE: movie ignored', async () => {
    await hook(7004, 'MEDIA_PARTIALLY_AVAILABLE');
    eq(notifCount(ids.b, 7004), 0, 'movie + partial must not notify');
  });
  await check('T3 requester who also follows is not notified twice', async () => {
    await hook(7005);
    eq(notifCount(ids.c, 7005), 0, 'requester got ready as requester already');
  });
  await check('T3 webhook without secret: 401', async () => {
    eq((await call('/api/webhooks/jellyseerr', { method: 'POST', body: { notification_type: 'MEDIA_AVAILABLE', media: { tmdbId: '1', media_type: 'movie' } } })).status, 401, 'status');
  });
} finally {
  mock.close();
  sql(`DELETE FROM Notification WHERE guestId IN ('${Object.values(ids).join("','")}');`);
  sql(`DELETE FROM Guest WHERE id IN ('${Object.values(ids).join("','")}');`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
