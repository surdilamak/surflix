/**
 * Smoke for announcements (admin CRUD, publish, public /active, images). Writes to the server's DB, so point it at a
 * THROWAWAY local server only:
 *   BASE=http://localhost:3742 ADMIN_USER=smoke ADMIN_PASS=<plain password> node scripts/smoke-announcements.mjs
 * The server needs SESSION_SECRET, ADMIN_USERNAME + ADMIN_PASSWORD_HASH (bcrypt of ADMIN_PASS), a scratch DATABASE_URL
 * and ANNOUNCEMENT_DIR pointing at a scratch folder (also pass it here as ANNOUNCEMENT_DIR to check files on disk).
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:3000';
const DIR = process.env.ANNOUNCEMENT_DIR || '';
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(`  ${c ? 'ok  ' : 'FAIL'} ${m}`); };

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE)) { console.error('Refusing: BASE must be localhost'); process.exit(2); }

let cookie = '';
async function call(method, url, body, { raw, headers } = {}) {
  const r = await fetch(BASE + url, {
    method, redirect: 'manual',
    headers: { ...(cookie ? { cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body ? (raw ? body : JSON.stringify(body)) : undefined,
  });
  let json = null; try { json = await r.clone().json(); } catch {}
  return { status: r.status, json, res: r };
}
const active = async (qs = '', ck = '') => (await fetch(`${BASE}/api/announcements/active${qs}`, { headers: ck ? { cookie: ck } : {} })).json();
const ids = (j) => j.items.map((i) => i.id);
const png = (w = 600, h = 300) => sharp({ create: { width: w, height: h, channels: 3, background: '#ff5200' } }).png().toBuffer();
const form = (buf, name = 'a.png', type = 'image/png') => { const f = new FormData(); f.set('file', new Blob([buf], { type }), name); return f; };

console.log('auth');
let r = await call('GET', '/api/admin/announcements');
ok(r.status === 401 && r.json?.code === 'unauthorized', '401 without a session');
r = await call('POST', '/api/admin/announcements', { titleEn: 'x' });
ok(r.status === 401, 'POST 401 without a session');
r = await call('POST', '/api/admin/login', { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASS });
ok(r.status === 200, 'admin login');
cookie = (r.res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');

console.log('validation');
const bad = async (body, what) => { const x = await call('POST', '/api/admin/announcements', body); ok(x.status === 400 && x.json?.code === 'invalid', `${what} -> 400 (${x.status})`); };
await bad({}, 'title is required');
await bad({ titleEn: 'Hi <script>alert(1)</script>' }, 'HTML in title refused');
await bad({ titleEn: 'Hi', bodyEn: '<b>bold</b>' }, 'HTML in body refused');
await bad({ titleEn: 'Hi', bodyEn: 'Back soon <!-- note -->' }, 'HTML comment refused');
await bad({ titleEn: 'Hi', bodyEn: 'Done.</p>' }, 'closing tag refused');
await bad({ titleEn: 'Hi', bodyEn: 'a <b' }, 'a bare "<b" still reads as a tag');
for (const plain of ['Downtime < 5 min', 'a < b', 'Love it <3', '5 > 3 and 2 < 4', 'Arrow <- back']) {
  const x = await call('POST', '/api/admin/announcements', { titleEn: 'Plain', bodyEn: plain });
  ok(x.status === 201 && x.json.bodyEn === plain, `plain text with "<" accepted: ${plain} (${x.status})`);
  if (x.json?.id) await call('DELETE', `/api/admin/announcements/${x.json.id}`);
}
await bad({ titleEn: 'x'.repeat(81) }, 'title too long');
await bad({ titleEn: 'Hi', ctaUrl: 'javascript:alert(1)', ctaLabelEn: 'Go' }, 'javascript: link refused');
await bad({ titleEn: 'Hi', ctaUrl: 'http://example.com', ctaLabelEn: 'Go' }, 'http: link refused');
await bad({ titleEn: 'Hi', ctaUrl: '//evil.example/x', ctaLabelEn: 'Go' }, 'protocol-relative link refused');
await bad({ titleEn: 'Hi', ctaUrl: 'data:text/html,x', ctaLabelEn: 'Go' }, 'data: link refused');
await bad({ titleEn: 'Hi', ctaUrl: '/ok' }, 'link without a label refused');
await bad({ titleEn: 'Hi', format: 'popup' }, 'unknown format');
await bad({ titleEn: 'Hi', startsAt: '2030-01-02T00:00:00Z', endsAt: '2030-01-01T00:00:00Z' }, 'end before start');
await bad({ titleEn: 'Hi', startsAt: 'tomorrow' }, 'non-ISO date');
await bad({ titleEn: 'Hi', surprise: 1 }, 'unknown field refused');
r = await call('POST', '/api/admin/announcements', { titleEn: 'Hi' }, { headers: { origin: 'https://evil.example' } });
ok(r.status === 403, `cross-origin write refused (${r.status})`);

console.log('create, draft is private');
r = await call('POST', '/api/admin/announcements', { titleEn: 'Maintenance tonight', titleId: 'Pemeliharaan malam ini', bodyEn: 'Short break at 22:00.', format: 'banner', ctaUrl: '/explore', ctaLabelEn: 'See more', ctaLabelId: 'Lihat' });
ok(r.status === 201 && r.json.status === 'draft' && r.json.state === 'draft', 'created as draft');
const banner = r.json.id;
ok(!ids(await active()).includes(banner), 'draft not in /active');
r = await call('GET', `/api/admin/announcements/${banner}/preview?lang=id`);
ok(r.status === 200 && r.json.item.title === 'Pemeliharaan malam ini' && r.json.item.cta?.label === 'Lihat' && r.json.item.cta.external === false, 'preview of a draft (ID)');
r = await call('POST', '/api/admin/announcements/preview?lang=en', { titleEn: 'Unsaved', format: 'modal', bodyEn: 'b' });
ok(r.status === 200 && r.json.item.title === 'Unsaved', 'preview of unsaved form state');
r = await call('POST', '/api/admin/announcements/preview', { titleEn: '<i>x</i>' });
ok(r.status === 400, 'preview validates too');

console.log('publish + /active');
r = await call('POST', `/api/admin/announcements/${banner}/publish`);
ok(r.status === 200 && r.json.state === 'live', 'publish -> live');
r = await call('POST', `/api/admin/announcements/${banner}/publish`);
ok(r.status === 200, 'publish is idempotent');
let a = await fetch(`${BASE}/api/announcements/active?lang=id`); let aj = await a.json();
ok(/no-store/.test(a.headers.get('cache-control') || ''), 'active is no-store');
const it = aj.items.find((i) => i.id === banner);
ok(!!it && it.title === 'Pemeliharaan malam ini' && it.format === 'banner' && it.key === banner + '.1', 'shown in ID with a dismissal key');
ok(!!(await active('?lang=en')).items.find((i) => i.id === banner && i.title === 'Maintenance tonight'), 'EN text');
ok(!!(await active('?lang=xx')).items.find((i) => i.id === banner && i.title === 'Maintenance tonight'), 'unknown lang falls back to EN');
r = await call('PATCH', `/api/admin/announcements/${banner}`, { titleId: '' });
const en = (await active('?lang=id')).items.find((i) => i.id === banner);
ok(r.status === 200 && en.title === 'Maintenance tonight', 'empty ID title falls back to EN');
ok(en.key !== it.key, 'editing visible content changes the dismissal key');
const k1 = en.key;
await call('PATCH', `/api/admin/announcements/${banner}`, { startsAt: null, endsAt: new Date(Date.now() + 86400e3).toISOString(), audience: 'everyone', titleEn: 'Maintenance tonight' });
await call('POST', `/api/admin/announcements/${banner}/unpublish`); await call('POST', `/api/admin/announcements/${banner}/publish`);
ok((await active('?lang=id')).items.find((i) => i.id === banner)?.key === k1, 'schedule, audience, status and same-text saves keep the key');
await call('PATCH', `/api/admin/announcements/${banner}`, { titleId: 'Pemeliharaan' });
const k2 = (await active('?lang=id')).items.find((i) => i.id === banner).key;
ok(k2 !== k1, 'editing the ID title changes the key');

console.log('dismissal cookie');
const ck = `surflix_ann_dismissed=${encodeURIComponent(k2)}`;
ok(!ids(await active('?lang=id', ck)).includes(banner), 'dismissed key is left out');
ok(ids(await active('?lang=id&all=1', ck)).includes(banner), 'all=1 ignores the cookie');
ok(ids(await active('?lang=id', `surflix_ann_dismissed=${encodeURIComponent(k1)}`)).includes(banner), 'an old key does not hide the edited one');
ok(ids(await active('?lang=id', 'surflix_ann_dismissed=%E0%A4%A')).includes(banner), 'a garbage cookie is ignored');
ok((await active('', 'surflix_lang=id')).items.find((i) => i.id === banner)?.title === 'Pemeliharaan', 'lang falls back to the surflix_lang cookie');

console.log('window + audience');
const mk = async (extra) => { const x = await call('POST', '/api/admin/announcements', { titleEn: 'W', ...extra }); await call('POST', `/api/admin/announcements/${x.json.id}/publish`); return x.json; };
const future = await mk({ startsAt: new Date(Date.now() + 3600e3).toISOString() });
ok(future.state === 'scheduled' || (await call('GET', `/api/admin/announcements/${future.id}`)).json.state === 'scheduled', 'future start = scheduled');
ok(!ids(await active()).includes(future.id), 'not shown before startsAt');
const soon = await mk({ endsAt: new Date(Date.now() + 2500).toISOString() });
ok(ids(await active()).includes(soon.id), 'shown before endsAt');
r = await call('POST', '/api/admin/announcements', { titleEn: 'Old', endsAt: new Date(Date.now() - 1000).toISOString() });
r = await call('POST', `/api/admin/announcements/${r.json.id}/publish`);
ok(r.status === 400 && r.json.code === 'notPublishable', 'cannot publish an already-ended announcement');
const out = await mk({ audience: 'signed_out' });
const inn = await mk({ audience: 'signed_in' });
const i1 = ids(await active());
ok(i1.includes(out.id) && !i1.includes(inn.id), 'anonymous sees signed_out, not signed_in');
await new Promise((res) => setTimeout(res, 3000));
ok(!ids(await active()).includes(soon.id), 'hidden after endsAt');

console.log('modal needs a body; image');
r = await call('POST', '/api/admin/announcements', { titleEn: 'Modal', format: 'modal' });
const modal = r.json.id;
r = await call('POST', `/api/admin/announcements/${modal}/publish`);
ok(r.status === 400, 'modal without a message is not publishable');
await call('PATCH', `/api/admin/announcements/${modal}`, { bodyEn: 'Look at this', imageAltEn: 'Orange', ctaUrl: 'https://example.com/x', ctaLabelEn: 'Open' });
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(await png()), { raw: true });
ok(r.status === 200 && /^\/api\/announcements\/image\/[a-f0-9]{32}\.webp$/.test(r.json.imageUrl || ''), 'image uploaded');
const img1 = r.json.imageUrl;
let g = await fetch(BASE + img1);
const buf = Buffer.from(await g.arrayBuffer());
ok(g.status === 200 && g.headers.get('content-type') === 'image/webp' && (await sharp(buf).metadata()).format === 'webp', 'served as image/webp');
ok(/immutable/.test(g.headers.get('cache-control') || ''), 'immutable cache header');
if (DIR) ok(fs.existsSync(path.join(DIR, path.basename(img1))), 'file on disk');
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(await png(3000, 1500)), { raw: true });
const img2 = r.json.imageUrl;
ok(r.status === 200 && img2 !== img1 && (await sharp(Buffer.from(await (await fetch(BASE + img2)).arrayBuffer())).metadata()).width === 1600, 'replace: new file, resized to 1600 wide');
ok((await fetch(BASE + img1)).status === 404, 'old image deleted on replace');
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><script>1</script></svg>'), 'a.svg', 'image/svg+xml'), { raw: true });
ok(r.status === 400 && r.json.code === 'badImage', 'SVG refused');
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(Buffer.from('not an image'), 'a.png', 'image/png'), { raw: true });
ok(r.status === 400 && r.json.code === 'badImage', 'non-image with an image mime refused');
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(Buffer.alloc(2 * 1024 * 1024 + 10, 1)), { raw: true });
ok(r.status === 413, `over 2 MB refused (${r.status})`);
// chunked (no Content-Length): the server has to count while reading (Raka m1)
const chunked = async (buf) => {
  const fd = form(buf);
  const req = new Request('http://x/', { method: 'POST', body: fd });
  const type = req.headers.get('content-type');
  const bytes = new Uint8Array(await req.arrayBuffer());
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 64 * 1024) c.enqueue(bytes.subarray(i, i + 64 * 1024)); c.close(); } });
  const send = (body) => fetch(`${BASE}/api/admin/announcements/${modal}/image`, { method: 'POST', headers: { cookie, 'content-type': type }, body, duplex: 'half' });
  // after an early 413 the server closes that socket; the pool may hand it out once more, so one retry on a reset
  const res = await send(stream).catch(() => send(new Blob([bytes])));
  let json = null; try { json = await res.json(); } catch {}
  return { status: res.status, json };
};
r = await chunked(Buffer.alloc(5 * 1024 * 1024, 1));
ok(r.status === 413 && r.json?.code === 'tooBig', `chunked upload over 2 MB refused while streaming (${r.status})`);
r = await chunked(await png(640, 320));
ok(r.status === 200 && r.json.imageUrl && r.json.imageUrl !== img2, `chunked upload under 2 MB works (${r.status})`);
const img2b = r.json?.imageUrl;
ok((await fetch(BASE + img2)).status === 404 && (await fetch(BASE + img2b)).status === 200, 'chunked replace swapped the file');
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(await png(3000, 1500)), { raw: true });
const img2c = r.json.imageUrl;
ok(r.status === 200 && (await fetch(BASE + img2b)).status === 404, 'back to a normal upload');
// the folder is not writable: a friendly 500 with a code, no stray file, the current image kept (Raka m2)
if (DIR && process.getuid?.() !== 0) {
  const before = fs.readdirSync(DIR).sort().join();
  fs.chmodSync(DIR, 0o555);
  try {
    r = await call('POST', `/api/admin/announcements/${modal}/image`, form(await png()), { raw: true });
  } finally {
    fs.chmodSync(DIR, 0o755);
  }
  ok(r.status === 500 && r.json?.code === 'storage' && !/ENOENT|EACCES|\//.test(r.json?.error || ''), `unwritable folder -> 500 storage, no path in the message (${r.status} ${r.json?.code})`);
  ok(fs.readdirSync(DIR).sort().join() === before, 'no orphan file after a failed write');
  ok((await call('GET', `/api/admin/announcements/${modal}`)).json.imageUrl === img2c, 'current image kept after a failed write');
}
// two uploads at once: one file ends up on the row, the other is removed, nothing orphaned (Raka m2)
if (DIR) {
  const [u1, u2] = await Promise.all([
    call('POST', `/api/admin/announcements/${modal}/image`, form(await png(700, 350)), { raw: true }),
    call('POST', `/api/admin/announcements/${modal}/image`, form(await png(710, 355)), { raw: true }),
  ]);
  const now = (await call('GET', `/api/admin/announcements/${modal}`)).json.imageUrl;
  const onDisk = fs.readdirSync(DIR).filter((f) => f.endsWith('.webp'));
  ok(u1.status === 200 && u2.status === 200 && onDisk.includes(path.basename(now)) && !onDisk.includes(path.basename(img2c)), 'concurrent uploads: the row points at a file on disk, the old one is gone');
  const rows = (await call('GET', '/api/admin/announcements?limit=50')).json.items.map((x) => x.imageUrl && path.basename(x.imageUrl)).filter(Boolean);
  ok(onDisk.every((f) => rows.includes(f)), `concurrent uploads: no orphan files (${onDisk.length} on disk)`);
}
const img2final = (await call('GET', `/api/admin/announcements/${modal}`)).json.imageUrl;
ok((await fetch(BASE + img2final)).status === 200, 'failed uploads leave the current image alone');
ok((await fetch(`${BASE}/api/announcements/image/..%2F..%2Fetc%2Fpasswd`)).status === 404, 'path traversal -> 404');
ok((await fetch(`${BASE}/api/announcements/image/abc.webp`)).status === 404, 'unknown name -> 404');
r = await call('POST', `/api/admin/announcements/${modal}/publish`);
ok(r.status === 200, 'modal publishes');
const m = (await active('?lang=en')).items.find((i) => i.id === modal);
ok(m?.format === 'modal' && m.image?.url === img2final && m.image.alt === 'Orange' && m.cta?.external === true, 'modal in /active with image, alt and external CTA');

console.log('order');
const ordered = (await active()).items.map((i) => i.id);
const all = await Promise.all(ordered.map(async (id) => (await call('GET', `/api/admin/announcements/${id}`)).json));
ok(all.every((x, i) => i === 0 || all[i - 1].updatedAt > x.updatedAt || (all[i - 1].updatedAt === x.updatedAt && all[i - 1].id > x.id)), 'active is updatedAt desc, id desc');

console.log('image bumps the key');
r = await call('GET', `/api/admin/announcements/${modal}`);
const v0 = r.json.contentVersion;
r = await call('POST', `/api/admin/announcements/${modal}/image`, form(await png(800, 400)), { raw: true });
ok(r.json.contentVersion === v0 + 1, 'replacing the image bumps contentVersion');
const img3 = r.json.imageUrl;

console.log('duplicate');
r = await call('POST', `/api/admin/announcements/${modal}/duplicate`);
const dup = r.json;
ok(r.status === 201 && dup.status === 'draft' && dup.titleEn === 'Modal (copy)' && dup.contentVersion === 1 && dup.startsAt === null && dup.bodyEn === 'Look at this', 'duplicate is a draft copy');
ok(dup.imageUrl && dup.imageUrl !== img3 && (await fetch(BASE + dup.imageUrl)).status === 200, 'image file was copied under a new name');
ok(!ids(await active()).includes(dup.id), 'duplicate is not live');
r = await call('DELETE', `/api/admin/announcements/${dup.id}`);
ok((await fetch(BASE + img3)).status === 200 && (await fetch(BASE + dup.imageUrl)).status === 404, 'deleting the copy leaves the original image');
r = await call('POST', '/api/admin/announcements/nope/duplicate');
ok(r.status === 404, 'duplicate of a missing one -> 404');
r = await call('POST', `/api/admin/announcements/${modal}/duplicate`, undefined, { headers: { origin: 'https://evil.example' } });
ok(r.status === 403, 'duplicate refuses cross-origin');
{ const long = await call('POST', '/api/admin/announcements', { titleEn: 'x'.repeat(80) }); const d = await call('POST', `/api/admin/announcements/${long.json.id}/duplicate`);
  ok(d.json.titleEn.length <= 80 && d.json.titleEn.endsWith(' (copy)'), 'long title still fits after (copy)'); await call('DELETE', `/api/admin/announcements/${long.json.id}`); await call('DELETE', `/api/admin/announcements/${d.json.id}`); }
r = await fetch(`${BASE}/api/admin/announcements/${modal}/duplicate`, { method: 'POST' });
ok(r.status === 401, 'duplicate needs a session');

console.log('list, unpublish, delete');
r = await call('GET', '/api/admin/announcements?limit=2');
ok(r.status === 200 && r.json.items.length === 2 && !!r.json.nextCursor, 'list paginates');
r = await call('GET', `/api/admin/announcements?limit=50&cursor=${r.json.nextCursor}`);
ok(r.status === 200 && Array.isArray(r.json.items), 'next page');
r = await call('GET', '/api/admin/announcements?status=draft&limit=50');
ok(r.json.items.every((x) => x.status === 'draft'), 'status filter');
r = await call('POST', `/api/admin/announcements/${banner}/unpublish`);
ok(r.status === 200 && r.json.state === 'draft' && !ids(await active()).includes(banner), 'unpublish hides it now');
r = await call('DELETE', `/api/admin/announcements/${modal}`);
ok(r.status === 200 && (await fetch(BASE + img3)).status === 404, 'delete removes the row and the image');
r = await call('GET', `/api/admin/announcements/${modal}`);
ok(r.status === 404, 'gone');
for (const id of [banner, future.id, soon.id, out.id, inn.id]) await call('DELETE', `/api/admin/announcements/${id}`);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
