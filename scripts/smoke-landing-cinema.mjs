#!/usr/bin/env node
/**
 * Cinematic landing smoke test (landing-cinematic T4). node:http, no framework. Read-only: GETs only.
 *
 *   BASE=http://localhost:3000 ONE=1 LP=cine node scripts/smoke-landing-cinema.mjs   # flag on  (cookie surflix_lp=cine)
 *   BASE=http://localhost:3000 ONE=1 LP=off  node scripts/smoke-landing-cinema.mjs   # flag off (cookie surflix_lp=off)
 *
 * ONE=1 sends cookie surflix_host=one (the cinematic landing only exists under ONE_DOMAIN). The server needs a
 * library snapshot (scratch dev.db). LP=cine also checks that the signed-in Home (cookie surflix_viewer) has no
 * lc-root. Exit code 1 when any check fails.
 */
import http from 'node:http';

const BASE = new URL(process.env.BASE || 'http://localhost:3000');
const ONE = process.env.ONE === '1';
const LP = process.env.LP === 'off' ? 'off' : 'cine';
const APEX = 'surflix.my.id';

let pass = 0, fail = 0;
const ok = (n) => { pass++; console.log(`PASS  ${n}`); };
const bad = (n, why) => { fail++; console.log(`FAIL  ${n}: ${why}`); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const yes = (c, what) => { if (!c) throw new Error(what); };
async function check(name, fn) { try { await fn(); ok(name); } catch (e) { bad(name, e.message); } }

function get(path, cookie) {
  const cookies = [ONE ? 'surflix_host=one' : null, `surflix_lp=${LP}`, cookie].filter(Boolean).join('; ');
  return new Promise((resolve, reject) => {
    const r = http.request(
      { host: BASE.hostname, port: BASE.port, path, method: 'GET', headers: { host: APEX, 'x-forwarded-proto': 'https', cookie: cookies } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      }
    );
    r.on('error', reject);
    r.end();
  });
}

const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => m[0]);
const attr = (tag, a) => (tag.match(new RegExp(`\\s${a}="([^"]*)"`, 'i')) || [])[1];
const hasClass = (tag, c) => (attr(tag, 'class') || '').split(/\s+/).includes(c);
/** Opening <a ...> tags that carry class `c`. */
const links = (html, c) => tags(html, 'a').filter((t) => hasClass(t, c));
const visibleText = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');

const home = await get('/');
const html = home.body;

await check('GET / returns 200 html', async () => {
  eq(home.status, 200, 'status');
  yes(/html/.test(home.headers['content-type'] || ''), 'content-type');
});

await check('X-Robots-Tag: noindex', async () => {
  yes(/noindex/i.test(String(home.headers['x-robots-tag'] || '')), `header was ${home.headers['x-robots-tag']}`);
});

if (LP === 'cine') {
  await check('lc-root and lp-root present', async () => {
    const root = tags(html, 'div').concat(tags(html, 'main')).find((t) => hasClass(t, 'lc-root'));
    yes(root, 'no element with class lc-root');
    yes(hasClass(root, 'lp-root'), 'lc-root element lacks lp-root');
  });

  await check('hero: exactly one fetchpriority=high img with width and height', async () => {
    const hi = tags(html, 'img').filter((t) => /fetchpriority="high"/i.test(t));
    eq(hi.length, 1, 'fetchpriority=high imgs');
    yes(attr(hi[0], 'width') && attr(hi[0], 'height'), 'width/height missing');
    yes(hasClass(hi[0], 'lc-hero-img'), 'the high-priority img is not lc-hero-img');
  });

  await check('hero has data-lp-hero and a credit link to /title/', async () => {
    yes(/data-lp-hero/.test(html), 'data-lp-hero missing');
    const credit = links(html, 'lc-credit').concat(links(html, 'lc-credit--wide'));
    yes(credit.length > 0, 'no lc-credit link');
    yes(credit.every((t) => /^\/title\/(movie|tv)\/\d+/.test(attr(t, 'href') || '')), `credit hrefs: ${credit.map((t) => attr(t, 'href'))}`);
  });

  await check('12 shelf links', async () => {
    eq(links(html, 'lc-tile').filter((t) => !hasClass(t, 'lc-pair-back') && !hasClass(t, 'lc-pair-front')).length, 12, 'shelf links');
  });

  await check('2 pair links (to /title/)', async () => {
    const p = [...links(html, 'lc-pair-back'), ...links(html, 'lc-pair-front')];
    eq(p.length, 2, 'pair links');
    yes(p.every((t) => /^\/title\//.test(attr(t, 'href') || '')), 'pair href is not /title/');
  });

  await check('final CTA strip has 8 posters', async () => {
    yes(/data-lp-final/.test(html), 'data-lp-final missing');
    const strip = html.split('lc-strip')[1] || '';
    eq((strip.split('</ul>')[0].match(/data-tmdb=/g) || []).length, 8, 'strip posters');
  });

  await check('no duplicate data-tmdb across sections', async () => {
    const ids = [...html.matchAll(/data-tmdb="([^"]+)"/g)].map((m) => m[1]);
    yes(ids.length >= 22, `only ${ids.length} data-tmdb found`);
    const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
    eq(dup.length, 0, `duplicates ${[...new Set(dup)].join(',')}`);
  });

  await check('no tracking / pelacak text', async () => {
    // The FAQ question itself ("Do you track me or sell my data?" / "...dilacak atau datamu dijual?") is the one
    // allowed mention (hub.landing.faq.4.q); the claim it used to answer ("no tracking") was dropped in 5dd4a78.
    const text = visibleText(html).replace(/Do you track me or sell my data\?|dilacak atau datamu dijual\?/g, ' ');
    const m = text.match(/track|pelacak|dilacak/i);
    yes(!m, `found "${m && m[0]}" in the visible text`);
  });

  await check('signed-in Home has no lc-root', async () => {
    const r = await get('/', 'surflix_viewer=smoke');
    eq(r.status, 200, 'status');
    yes(!/lc-root/.test(r.body), 'lc-root present for a signed-in viewer');
  });
} else {
  await check('lc-root absent', async () => {
    yes(!/lc-root/.test(html), 'lc-root present with LP=off');
    yes(!/data-lp-hero/.test(html), 'data-lp-hero present with LP=off');
  });
  await check("today's lp2-hero present", async () => {
    yes(/lp2-hero/.test(html), 'lp2-hero missing');
  });
  await check('signed-in Home has no lc-root', async () => {
    const r = await get('/', 'surflix_viewer=smoke');
    eq(r.status, 200, 'status');
    yes(!/lc-root/.test(r.body), 'lc-root present for a signed-in viewer');
  });
}

// Review B1: the cinematic reveal (data-rv under .lc-root) must never match the legacy landing's own
// [data-reveal] blocks (app/landing, revealed by landing-fx.tsx with .is-in). Fetch the split-host landing (no
// surflix_host cookie, so ONE_DOMAIN off unless the server env forces it) and every stylesheet it links, then
// assert no rule gates [data-reveal] on html[data-js-reveal], and every [data-rv] rule is scoped to .lc-root.
// The computed-opacity proof needs a browser; this is the part that can be read from HTML + CSS.
function getRaw(path, cookie) {
  return new Promise((resolve, reject) => {
    const r = http.request(
      { host: BASE.hostname, port: BASE.port, path, method: 'GET', headers: { host: APEX, 'x-forwarded-proto': 'https', ...(cookie ? { cookie } : {}) } },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      }
    );
    r.on('error', reject);
    r.end();
  });
}
const legacy = await getRaw('/', `surflix_lp=${LP}`);
if (legacy.status === 200 && /\sdata-reveal[\s=>]/.test(legacy.body)) {
  await check('legacy landing: no CSS rule hides [data-reveal] behind data-js-reveal; [data-rv] scoped to .lc-root', async () => {
    const hrefs = tags(legacy.body, 'link').filter((t) => /stylesheet/.test(attr(t, 'rel') || '')).map((t) => attr(t, 'href'));
    yes(hrefs.length > 0, 'no stylesheet links');
    const bad = [];
    for (const h of hrefs) {
      const css = (await getRaw(h)).body.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/([^{}]+)\{/g)) {
        for (const sel of m[1].split(',')) {
          if (/data-js-reveal/.test(sel) && /\[data-reveal[\]=-]/.test(sel)) bad.push(sel.trim());
          if (/\[data-rv[\]=-]/.test(sel) && !/\.lc-root/.test(sel)) bad.push(sel.trim());
        }
      }
    }
    eq(bad.length, 0, `unscoped reveal selectors: ${bad.slice(0, 4).join(' | ')}`);
  });
} else {
  console.log('SKIP  legacy landing CSS check (the split-host landing is not served here: ONE_DOMAIN forced on?)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
