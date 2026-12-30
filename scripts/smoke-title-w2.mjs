#!/usr/bin/env node
/**
 * Title page wave 2 (T5, the loader) test. LOCAL / SCRATCH ONLY: it inserts scratch rows into the database.
 *
 * The loader is server code, so it is driven through a harness route that exists only in a scratch clone:
 *   cp scripts/smoke-title-w2.route.ts <clone>/app/api/t5h/route.ts
 * Two server runs (same scratch DB):
 *   MODE=up   server with JELLYSEERR_URL=http://127.0.0.1:5099 (this script starts the mock there)
 *   MODE=down server with JELLYSEERR_URL=http://127.0.0.1:1
 *   SCRATCH_DB=/path/scratch.db BASE=http://localhost:3411 MODE=up node scripts/smoke-title-w2.mjs
 * Needs the sqlite3 CLI. The mock feeds BOTH Jellyseerr season shapes (full, and partial/missing).
 * Refuses a DB that looks like prod. Exit code 1 when any check fails.
 */
import http from 'node:http';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = (process.env.BASE || 'http://localhost:3411').replace(/\/+$/, '');
const DB = process.env.SCRATCH_DB;
const MODE = process.env.MODE === 'down' ? 'down' : 'up';
const MOCK_PORT = Number(process.env.MOCK_PORT || 5099);
if (!DB || /\/data\/surflix\.db$/.test(DB)) { console.error('Set SCRATCH_DB to a scratch copy. Refusing to run.'); process.exit(2); }

let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log(`PASS  ${n}`); };
const bad = (n, w) => { fail++; console.log(`FAIL  ${n}: ${w}`); };
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const truthy = (v, w) => { if (!v) throw new Error(w); };
async function check(n, fn) { try { await fn(); ok(n); } catch (e) { bad(n, e.message); } }
const sql = (q) => execFileSync('sqlite3', [DB, q], { encoding: 'utf8' }).trim();
const q1 = (s) => s.replace(/'/g, "''");

const get = async (type, id, lang = 'en', retry = false) => {
  const r = await fetch(`${BASE}/api/t5h?type=${type}&id=${id}&lang=${lang}${retry ? '&retry=1' : ''}`);
  if (r.status !== 200) throw new Error(`harness HTTP ${r.status}`);
  return r.json();
};

// ids: library rows (scratch) 7101..7104 tv, 7109 movie hanging, 7110 request-row-only hanging, 7120 movie full
const tvDetail = (id, mediaInfo) => ({
  id, name: `Mock Show ${id}`, overview: 'ov', firstAirDate: '2019-05-01', numberOfSeasons: 2, numberOfEpisodes: 18,
  episodeRunTime: [50], genres: [{ name: 'Drama' }], createdBy: [{ name: 'C1' }], networks: [{ name: 'Net' }],
  productionCompanies: [{ name: 'Studio' }], voteAverage: 8.1,
  credits: { cast: Array.from({ length: 12 }, (_, i) => ({ name: `Actor ${i + 1}` })), crew: [] },
  seasons: [{ seasonNumber: 0, episodeCount: 3, name: 'Specials' }, { seasonNumber: 1, episodeCount: 8 }, { seasonNumber: 2, episodeCount: 10 }],
  ...(mediaInfo ? { mediaInfo } : {}),
});
const S = (n, status) => ({ id: n, seasonNumber: n, status, createdAt: 'x', updatedAt: 'x' });
const DETAILS = {
  7101: tvDetail(7101, { status: 4, seasons: [S(0, 5), S(1, 5), S(2, 3)] }), // full shape
  7102: tvDetail(7102, { status: 4, seasons: [S(1, 5)] }),                  // partial: season 2 missing
  7103: tvDetail(7103, null),                                               // no mediaInfo
  7104: tvDetail(7104, { status: 5, seasons: [S(1, 5), { seasonNumber: 2 }] }), // season without a status
  7120: { id: 7120, title: 'Mock Movie', overview: 'ov-en', releaseDate: '2021-03-04', runtime: 101, genres: [{ name: 'Action' }], productionCompanies: [{ name: 'A' }, { name: 'B' }], voteAverage: 7.2, credits: { cast: [], crew: [{ job: 'Director', name: 'Dir' }] }, productionCountries: [{ iso_3166_1: 'ID' }], mediaInfo: { status: 5 } },
};
let mock = null;
if (MODE === 'up') {
  mock = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const m = u.pathname.match(/^\/api\/v1\/(movie|tv)\/(\d+)$/);
    // outage switch: while `${DB}.outage` exists the whole mock answers 500 (status too), like a Jellyseerr that is down
    if (fs.existsSync(`${DB}.outage`)) { res.statusCode = 500; res.end('{}'); return; }
    if (u.pathname === '/api/v1/status') { res.end('{"version":"mock"}'); return; }
    if (m && [7109, 7110].includes(Number(m[2]))) return; // never answers: the 4 s budget must cut it
    res.setHeader('content-type', 'application/json');
    if (m && DETAILS[Number(m[2])]) { res.end(JSON.stringify(DETAILS[Number(m[2])])); return; }
    if (m && fs.existsSync(`${DB}.mockids`) && fs.readFileSync(`${DB}.mockids`, 'utf8').split(',').includes(m[2])) {
      res.end(JSON.stringify({ id: Number(m[2]), title: `Lib ${m[2]}`, name: `Lib ${m[2]}`, overview: 'ov', releaseDate: '2000-01-01', credits: { cast: [], crew: [] } }));
      return;
    }
    res.statusCode = 500; res.end('{"message":"Unable to retrieve"}');
  });
  await new Promise((r) => mock.listen(MOCK_PORT, '127.0.0.1', r));
}

// --- scratch rows
const lib = (id, type, title, year, jf) =>
  sql(`INSERT OR REPLACE INTO LibraryTitle (id,tmdbId,mediaType,title,year,jellyfinId,updatedAt) VALUES ('w2${id}',${id},'${type}','${q1(title)}',${year},'${jf}',datetime('now'));`);
const cleanup = () => {
  sql(`DELETE FROM LibraryTitle WHERE id LIKE 'w2%'; DELETE FROM Request WHERE id LIKE 'w2%'; DELETE FROM Guest WHERE id='w2guest';`);
  try { fs.unlinkSync(`${DB}.mockids`); } catch {}
  try { fs.unlinkSync(`${DB}.outage`); } catch {}
};
cleanup();
for (const id of [7101, 7102, 7103, 7104]) lib(id, 'tv', `Library Show ${id}`, 2019, `jf${id}`);
lib(7109, 'movie', 'Library Hang', 2018, 'jf7109');
lib(7120, 'movie', 'Library Movie H1', 2021, 'jf7120');
sql(`INSERT INTO Guest (id,name,email,createdAt,lastActive) VALUES ('w2guest','W2','w2guest@cookie.local',datetime('now'),datetime('now'));`);
sql(`INSERT INTO Request (id,guestId,tmdbId,mediaType,title,posterPath,releaseDate,status,requestedAt) VALUES ('w2req','w2guest',7110,'movie','Request Only Title','/p.jpg','2017-02-02','PENDING_ADMIN',datetime('now'));`);
// 7111: requested, NOT in the library, and the mock answers 500 for it while /status is up (a TMDB blip)
sql(`INSERT INTO Request (id,guestId,tmdbId,mediaType,title,posterPath,releaseDate,status,requestedAt) VALUES ('w2req2','w2guest',7111,'movie','Requested Blip Title','/q.jpg','2016-01-01','APPROVED',datetime('now'));`);
lib(7121, 'movie', 'Library Outage Movie', 2020, 'jf7121');

// a library movie with approved connections (and reasonEn), and a saga member that is in the library
const conn = sql(`SELECT sourceTmdbId||'|'||sourceTitle||'|'||COALESCE(sourceYear,'') FROM FilmConnection WHERE status='APPROVED' AND sourceMediaType='movie' AND reasonEn IS NOT NULL AND reasonEn<>reason AND sourceTmdbId IN (SELECT tmdbId FROM LibraryTitle WHERE mediaType='movie') LIMIT 1;`).split('|');
const sagas = JSON.parse(fs.readFileSync(new URL('../lib/sagas.json', import.meta.url), 'utf8'));
let sagaPick = null;
for (const s of sagas) for (const e of s.entries) {
  if (sagaPick) break;
  const r = sql(`SELECT tmdbId FROM LibraryTitle WHERE mediaType='movie' AND year=${e.year} AND lower(title)='${q1(e.title.toLowerCase())}' LIMIT 1;`);
  if (r) sagaPick = { id: Number(r), saga: s.name };
}
const libIds = [Number(conn[0]), sagaPick?.id, 7121].filter(Boolean);
fs.writeFileSync(`${DB}.mockids`, libIds.join(','));

try {
  if (MODE === 'up') {
    await check('movie ok: kind, H1 from LibraryTitle, facts, house rule', async () => {
      const r = (await get('movie', 7120)).data;
      eq(r.kind, 'ok', 'kind');
      const d = r.details;
      eq(d.title, 'Library Movie H1', 'H1 from LibraryTitle');
      eq(d.year, 2021, 'year'); eq(d.runtime, 101, 'runtime'); eq(d.director, 'Dir', 'director');
      eq(d.studio, ['A', 'B'], 'studio'); eq(d.network, [], 'network'); eq(d.seasons, null, 'movie has no seasons');
      eq(d.inLibrary, true, 'inLibrary'); eq(d.jellyfinId, 'jf7120', 'jellyfinId'); eq(d.jsStatus, 5, 'jsStatus');
      eq(d.houseRuleBlocked, true, 'house rule (ID)'); eq(d.score.tmdb, 7.2, 'tmdb score');
    });
    await check('tv full season shape: season 0 dropped, statuses mapped, cast capped at 8', async () => {
      const d = (await get('tv', 7101)).data.details;
      eq(d.seasons, [{ number: 1, episodes: 8, status: 'ready' }, { number: 2, episodes: 10, status: 'busy' }], 'seasons');
      eq(d.cast.length, 8, 'cast 8'); eq(d.network, ['Net'], 'network'); eq(d.creators, ['C1'], 'creators');
      eq([d.seasonsCount, d.episodesCount], [2, 18], 'counts'); eq(d.jsStatus, 4, 'jsStatus');
    });
    await check('tv partial season data (a regular season missing) -> seasons null', async () => {
      eq((await get('tv', 7102)).data.details.seasons, null, 'seasons');
    });
    await check('tv without mediaInfo -> seasons null, jsStatus null', async () => {
      const d = (await get('tv', 7103)).data.details;
      eq(d.seasons, null, 'seasons'); eq(d.jsStatus, null, 'jsStatus');
    });
    await check('tv season entry without a status -> seasons null', async () => {
      eq((await get('tv', 7104)).data.details.seasons, null, 'seasons');
    });
    await check('mapSeasons status map (1 none, 2/3 busy, 4 partly, 5 ready)', async () => {
      const det = { seasons: [1, 2, 3, 4, 5].map((n) => ({ seasonNumber: n, episodeCount: n })), mediaInfo: { seasons: [1, 2, 3, 4, 5].map((n) => ({ seasonNumber: n, status: n })) } };
      const r = await (await fetch(`${BASE}/api/t5h?seasons=${encodeURIComponent(JSON.stringify(det))}`)).json();
      eq(r.map((s) => s.status), ['none', 'busy', 'busy', 'partly', 'ready'], 'map');
      const none = await (await fetch(`${BASE}/api/t5h?seasons=${encodeURIComponent(JSON.stringify({ seasons: [] }))}`)).json();
      eq(none, null, 'empty -> null');
    });
    await check('unknown id (Jellyseerr 500, ping up) -> notFound', async () => {
      eq((await get('movie', 99999999)).data.kind, 'notFound', 'kind');
    });
    await check('S3: requested title, TMDB 500 behind a healthy Jellyseerr -> partial, not notFound', async () => {
      const r = (await get('movie', 7111)).data;
      eq(r.kind, 'partial', 'kind'); eq(r.details.title, 'Requested Blip Title', 'title');
      const rr = (await get('movie', 7111, 'en', true)).data;
      eq(rr.kind, 'partial', 'retry kind');
    });
    await check('S3: no LibraryTitle row and no Request row, ping up -> still notFound', async () => {
      eq((await get('movie', 88888888, 'en', true)).data.kind, 'notFound', 'kind');
    });
    await check('post-outage recovery: a library title is never notFound, and is ok once the source is back', async () => {
      fs.writeFileSync(`${DB}.outage`, '1');
      const down = (await get('movie', 7121)).data;
      truthy(down.kind === 'partial', `during the outage: ${down.kind}`);
      const down2 = (await get('movie', 7121, 'en', true)).data;
      truthy(down2.kind === 'partial', `retry during the outage: ${down2.kind}`);
      fs.unlinkSync(`${DB}.outage`);
      // the ping result is remembered ~10 s: the title must not be a 404 even then
      const early = (await get('movie', 7121, 'en', true)).data;
      truthy(early.kind !== 'notFound', `right after recovery: ${early.kind}`);
      await new Promise((r) => setTimeout(r, 10500));
      const back = (await get('movie', 7121, 'en', true)).data;
      eq(back.kind, 'ok', 'after recovery');
    });
    await check('bad type/id never reaches the source', async () => {
      eq((await get('movie', 0)).data.kind, 'notFound', 'id 0');
    });
    if (conn[0]) await check('connections: total + top 3, reason follows the language', async () => {
      const id = Number(conn[0]);
      const en = (await get('movie', id, 'en')).data, idl = (await get('movie', id, 'id')).data;
      eq(en.kind, 'ok', 'kind');
      const c = en.details.connections;
      truthy(c.total >= 1 && c.top.length >= 1 && c.top.length <= 3 && c.total >= c.top.length, `counts ${c.total}/${c.top.length}`);
      truthy(c.top[0].title && c.top[0].relationship, 'row filled');
      const a = c.top.map((x) => x.reason), b = idl.details.connections.top.map((x) => x.reason);
      truthy(JSON.stringify(a) !== JSON.stringify(b) || a.length === 0, 'EN and ID reasons differ for at least the sampled title');
    });
    else bad('connections', 'no sample title with a reasonEn in the scratch DB');
    if (sagaPick) await check(`saga strip (${sagaPick.saga})`, async () => {
      const s = (await get('movie', sagaPick.id)).data.details.saga;
      truthy(s, 'saga present'); truthy(s.around.length >= 1 && s.around.length <= 5, 'around size');
      const here = s.around.filter((a) => a.here);
      eq(here.length, 1, 'one "here"');
      eq(here[0].n, s.position, 'n of here == position');
      truthy(s.around.every((a, i) => i === 0 || a.n === s.around[i - 1].n + 1), 'n is consecutive');
    });
    else bad('saga', 'no saga member found in the scratch library');
    await check('hanging source: partial within the 4 s budget (library row)', async () => {
      const r = await get('movie', 7109);
      eq(r.data.kind, 'partial', 'kind'); eq(r.data.details.title, 'Library Hang', 'title');
      eq(r.data.details.inLibrary, true, 'inLibrary');
      truthy(r.ms >= 3500 && r.ms < 6500, `took ${r.ms} ms`);
    });
    await check('hanging source, title only in a Request row -> partial from the Request', async () => {
      const r = (await get('movie', 7110)).data;
      eq(r.kind, 'partial', 'kind'); eq(r.details.title, 'Request Only Title', 'title');
      eq(r.details.year, 2017, 'year'); eq(r.details.posterPath, '/p.jpg', 'poster'); eq(r.details.inLibrary, false, 'inLibrary');
    });
  } else {
    await check('source down + title in LibraryTitle -> partial', async () => {
      const r = (await get('movie', 7120)).data;
      eq(r.kind, 'partial', 'kind'); eq(r.details.title, 'Library Movie H1', 'title'); eq(r.details.jellyfinId, 'jf7120', 'jf');
    });
    await check('source down + title only in a Request -> partial', async () => {
      eq((await get('movie', 7110)).data.kind, 'partial', 'kind');
    });
    await check('source down + unknown title -> down (not cached: retry works)', async () => {
      eq((await get('movie', 99999999)).data.kind, 'down', 'kind');
      eq((await get('movie', 99999999, 'en', true)).data.kind, 'down', 'retry kind');
    });
  }
} finally {
  cleanup();
  if (mock) { mock.closeAllConnections?.(); await new Promise((r) => mock.close(r)); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
