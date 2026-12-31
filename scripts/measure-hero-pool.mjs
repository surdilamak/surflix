#!/usr/bin/env node
/**
 * Measures the cinematic landing's constants (slice landing-cinematic, task T2).
 * Spec: .geeky/slices/landing-cinematic/PLAN.md §2.2, numbers from .planning/design/landing-cinematic/INDEX.md v1.3 §1, §2, §4.
 *
 *   node scripts/measure-hero-pool.mjs            measure, print the TypeScript for lib/landing-cinema.ts
 *   node scripts/measure-hero-pool.mjs --verify   re-measure, exit 0 only when lib/landing-cinema.ts matches
 *
 * Hero pool, per title and width (1440 / 768 / 390):
 *   1. TMDB backdrop (w1280 for 1440 and 768, w780 for 390), cover-cropped (centre) into the Figma backdrop rectangle
 *      (hero + parallax overscan), then the hero is cut out of it.
 *   2. S0, then S1, then S2 scrims (bg #0d0d0f: left, bottom, veil; same colour, so layer order does not matter) are
 *      composited in sRGB over the text boxes of §2.
 *   3. First step where the brightest region (99th percentile of luminance) behind H1 (#fff), sub (#d4d4d8) and the
 *      invite link (#fff) gives >= 4.5:1. The credit (#a3a3ab) is measured and printed, not a gate (INDEX §2).
 *   4. Fails at S2 -> the title is dropped (exit 1, reason printed).
 *   5. The chosen step is raised to BROWSER_FLOOR where the real render disagreed (see that list).
 * Hero colour = mean colour of the full w1280 backdrop x 0.64. Poster colour = mean colour of the Jellyfin Primary
 * (maxWidth 342, the image that is served).
 *
 * Network: TMDB image CDN and the public Jellyfin image endpoint, GET only, one at a time.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TS_FILE = path.join(ROOT, 'lib/landing-cinema.ts');
const JELLYFIN = process.env.JELLYFIN_PUBLIC_URL || 'https://streaming.surflix.my.id';
const TMDB = 'https://image.tmdb.org/t/p';
const VERIFY = process.argv.includes('--verify');
// --fit-hero: cover-fit the image to the hero only (no parallax overscan above it). Diagnostic; the shipped geometry has the overscan.
const FIT_HERO = process.argv.includes('--fit-hero');

// ── INDEX §1: scrim steps. left = [alpha, width fraction] | null, bottom = [alpha, height fraction], veil = alpha ──
const STEPS = {
  d: [
    { left: [0.88, 0.6], bottom: [1, 0.45], veil: 0 },
    { left: [0.94, 0.7], bottom: [1, 0.55], veil: 0 },
    { left: [0.98, 0.8], bottom: [1, 0.65], veil: 0.1 },
  ],
  t: [
    { left: [0.88, 0.75], bottom: [1, 0.45], veil: 0 },
    { left: [0.98, 0.9], bottom: [1, 0.65], veil: 0.1 },
    { left: [0.98, 1.0], bottom: [1, 0.75], veil: 0.2 }, // 768 S2 is Dara's proposal, a backstop only
  ],
  p: [
    { left: null, bottom: [1, 0.65], veil: 0 },
    { left: null, bottom: [1, 0.8], veil: 0.2 },
    { left: null, bottom: [1, 0.88], veil: 0.3 },
  ],
};
const NAMES = ['S0', 'S1', 'S2'];

// ── browser-calibrated floors (prod QA A1 F2, Kirana: "trust the browser") ──
// This script cover-crops the TMDB image into the Figma frame; the browser's real render (object-position 45%, the
// actual line boxes of the balanced H1, the shorter hero of a 1280x800 laptop, and on phones the credit line under
// the invite that lifts the H1 44px, A1 F1) puts bright pixels behind H1/sub lines that the model misses.
// Measured in headless Chrome over all 8 titles at 1440x900, 1280x800, 768x1024, 390x844 and 375x812 (worst pixel
// behind each text line, text hidden). Each floor is the lowest step where every width in its range reads >= 4.5:1
// (Dark at 1280x800 is 4.44 even at S2: the best step, reported). The final step is max(modelled, floor), so --verify
// keeps matching lib/landing-cinema.ts. Re-measure in the browser before lowering one. Keys: 'd' >=1280,
// 't' 768-1279, 'p' <768. Worst pixel at the step below in brackets.
const BROWSER_FLOOR = {
  70523: { d: 'S2', t: 'S1', p: 'S1' }, // Dark (1280 S1 2.48, 768 S0 4.17 in Arka's run, 390 S0 3.42)
  1368337: { d: 'S2', p: 'S1' }, // The Odyssey (1440 S0 3.31, 1280 S1 4.37, 390 S0 3.72)
  872585: { d: 'S2', p: 'S2' }, // Oppenheimer (1440 S1 3.69, 375 S1 3.90)
  550: { d: 'S2', p: 'S1' }, // Fight Club (1280 S1 2.46, 390 S0 3.77)
  694: { d: 'S1', p: 'S1' }, // The Shining (1440 S0 3.76, 390 S0 3.66)
  693134: { d: 'S2', p: 'S2' }, // Dune: Part Two (1440 S1 4.35, 375 S1 4.35)
  496243: { p: 'S2' }, // Parasite (390 S1 4.44)
};

// ── INDEX §2: hero frame size, backdrop overscan above the hero, text boxes {x, y, w, h} in hero px ──
// (the 'p' boxes are INDEX §2's phone layout with the credit above the H1; since A1 F1 the credit sits under the
// invite and the H1 is 44px higher. BROWSER_FLOOR carries that difference; the browser numbers are the gate.)
const VIEW = {
  d: { w: 1440, h: 836, over: 96, src: 'w1280', boxes: {
    credit: [1191, 734, 217, 20], h1: [32, 420, 640, 128], sub: [32, 564, 520, 84], invite: [32, 736, 199, 20] } },
  t: { w: 768, h: 960, over: 64, src: 'w1280', boxes: {
    credit: [534, 858, 217, 20], h1: [17, 576, 560, 96], sub: [17, 688, 520, 84], invite: [17, 860, 199, 20] } },
  p: { w: 390, h: 724, over: 40, src: 'w780', boxes: {
    credit: [16, 397, 358, 20], h1: [16, 441, 358, 72], sub: [16, 517, 358, 75], invite: [16, 680, 199, 20] } },
};
const INK = [0xd4, 0xd4, 0xd8];
const TEXT = { h1: [255, 255, 255], sub: INK, invite: [255, 255, 255], credit: [0xa3, 0xa3, 0xab] };
const GATE = ['h1', 'sub', 'invite'];
const BG = [0x0d, 0x0d, 0x0f];
const MIN = 4.5;

// ── what to measure ──
const POOL = [
  [70523, 'tv', '/3jDXL4Xvj3AzDOF6UH1xeyHW8MH.jpg', 'Dark'],
  [1368337, 'movie', '/iDiTY1wA35YWzTmXLTtqaxtN6tc.jpg', 'The Odyssey'],
  [872585, 'movie', '/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg', 'Oppenheimer'],
  [670, 'movie', '/rwf5SUTiEsmfkXAgy15R0UtJUtv.jpg', 'Oldboy'],
  [550, 'movie', '/c6OLXfKAk5BKeR6broC8pYiCquX.jpg', 'Fight Club'],
  [694, 'movie', '/AdKA2F1SzYPhSZdEbjH1Zh75UVQ.jpg', 'The Shining'],
  [693134, 'movie', '/24Ov8wnusgnzXwjV1eDm0Lzo5da.jpg', 'Dune: Part Two'],
  [496243, 'movie', '/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg', 'Parasite'],
];
// Loved shelf/strip order: ruling 7's 14, then the 8 pool titles, then INDEX §4's six slack titles.
const LOVED_FIRST = [
  [238, 'movie', 'The Godfather'], [278, 'movie', 'The Shawshank Redemption'], [155, 'movie', 'The Dark Knight'],
  [129, 'movie', 'Spirited Away'], [680, 'movie', 'Pulp Fiction'], [157336, 'movie', 'Interstellar'],
  [807, 'movie', 'Se7en'], [244786, 'movie', 'Whiplash'], [372058, 'movie', 'Your Name.'],
  [1396, 'tv', 'Breaking Bad'], [95396, 'tv', 'Severance'], [769, 'movie', 'GoodFellas'],
  [335984, 'movie', 'Blade Runner 2049'], [27205, 'movie', 'Inception'],
];
const LOVED_SLACK = [
  [424, 'movie', "Schindler's List"], [122, 'movie', 'The Lord of the Rings: The Return of the King'],
  [31911, 'tv', 'Fullmetal Alchemist: Brotherhood'], [13, 'movie', 'Forrest Gump'],
  [324857, 'movie', 'Spider-Man: Into the Spider-Verse'], [1399, 'tv', 'Game of Thrones'],
];
const PAIR = [[149, 'movie', 'Akira'], [78, 'movie', 'Blade Runner']];

// ── helpers ──
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

async function fetchBuf(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'surflix-measure-hero-pool/1' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
async function meanColor(buf) {
  const s = await sharp(buf).removeAlpha().toColourspace('srgb').stats();
  return s.channels.slice(0, 3).map((c) => c.mean);
}

/** Cover-crop (centre) the backdrop into W x (H + over), return raw RGB of that rectangle. */
async function cropRaw(buf, v) {
  const rows = FIT_HERO ? v.h : v.h + v.over;
  if (FIT_HERO) v = { ...v, over: 0 };
  const { data, info } = await sharp(buf).removeAlpha().resize(v.w, rows, { fit: 'cover', position: 'centre' })
    .raw().toBuffer({ resolveWithObject: true });
  return { data, ch: info.channels };
}

/** Luminance p99 of the composited scrim over a box (hero px), as the WCAG relative luminance. */
function boxP99(raw, v, step, box) {
  const [bx, by, bw, bh] = box;
  const lums = [];
  const x0 = Math.max(0, Math.floor(bx)), x1 = Math.min(v.w, Math.ceil(bx + bw));
  const y0 = Math.max(0, Math.floor(by)), y1 = Math.min(v.h, Math.ceil(by + bh));
  for (let y = y0; y < y1; y++) {
    const dBottom = v.h - (y + 0.5);
    const aBot = step.bottom[0] * Math.max(0, 1 - dBottom / (step.bottom[1] * v.h));
    for (let x = x0; x < x1; x++) {
      const aLeft = step.left ? step.left[0] * Math.max(0, 1 - (x + 0.5) / (step.left[1] * v.w)) : 0;
      const keep = (1 - aLeft) * (1 - aBot) * (1 - step.veil);
      const i = ((y + (FIT_HERO ? 0 : v.over)) * v.w + x) * raw.ch;
      const r = raw.data[i] * keep + BG[0] * (1 - keep);
      const g = raw.data[i + 1] * keep + BG[1] * (1 - keep);
      const b = raw.data[i + 2] * keep + BG[2] * (1 - keep);
      lums.push(lum(r, g, b));
    }
  }
  lums.sort((a, b) => a - b);
  return lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.99))];
}

async function measureTitle(entry, log) {
  const [tmdbId, , backdrop, name] = entry;
  const [big, small, full] = await Promise.all([
    fetchBuf(`${TMDB}/w1280${backdrop}`), fetchBuf(`${TMDB}/w780${backdrop}`), null,
  ]);
  void full;
  const bufs = { w1280: big, w780: small };
  const color = hex((await meanColor(big)).map((c) => c * 0.64));
  const steps = {};
  const detail = {};
  for (const k of ['d', 't', 'p']) {
    const v = VIEW[k];
    const raw = await cropRaw(bufs[v.src], v);
    let chosen = null;
    detail[k] = [];
    for (let s = 0; s < 3; s++) {
      const row = {};
      let pass = true;
      for (const [bn, box] of Object.entries(v.boxes)) {
        const l = boxP99(raw, v, STEPS[k][s], box);
        const c = contrast(lum(...TEXT[bn]), l);
        row[bn] = c;
        if (GATE.includes(bn) && c < MIN) pass = false;
      }
      detail[k].push(row);
      if (pass) { chosen = s; break; }
    }
    if (chosen === null) {
      log(`  DROP ${name} (${tmdbId}): fails at S2 at ${v.w}: ${JSON.stringify(Object.fromEntries(Object.entries(detail[k][2]).map(([a, b]) => [a, +b.toFixed(2)])))}`);
      return { name, tmdbId, dropped: true, detail };
    }
    const floor = BROWSER_FLOOR[tmdbId]?.[k];
    steps[k] = NAMES[Math.max(chosen, floor ? NAMES.indexOf(floor) : 0)];
  }
  return { name, tmdbId, color, steps, detail };
}

function loadSeed() {
  const rows = JSON.parse(readFileSync(path.join(ROOT, 'scripts/library-seed.json'), 'utf8'));
  return new Map(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r]));
}

async function posterColor(jellyfinId) {
  const buf = await fetchBuf(`${JELLYFIN}/Items/${jellyfinId}/Images/Primary?maxWidth=342`);
  return hex(await meanColor(buf));
}

const pad = (n) => n.toFixed(2).padStart(5);

async function main() {
  const out = [];
  const log = (s) => { out.push(s); console.error(s); };
  const seed = loadSeed();

  // 1. hero pool
  const hero = [];
  for (const entry of POOL) {
    const r = await measureTitle(entry, log);
    hero.push({ entry, r });
    if (!r.dropped) {
      const f = (k) => r.detail[k].map((row, i) => `${NAMES[i]} ${pad(Math.min(row.h1, row.sub, row.invite))}`).join(' ');
      if (process.env.DETAIL) for (const k of ['d','t','p']) r.detail[k].forEach((row, i) => log(`    ${r.name} ${k} ${NAMES[i]} ` + Object.entries(row).map(([a, b]) => `${a} ${pad(b)}`).join('  ')));
      log(`${r.name.padEnd(15)} ${r.color} d=${r.steps.d} t=${r.steps.t} p=${r.steps.p} | min(h1,sub,invite) 1440: ${f('d')} | 768: ${f('t')} | 390: ${f('p')}`);
    }
  }

  // 2. posters
  const posters = new Map(); // key -> color
  const want = [...LOVED_FIRST, ...POOL.map(([id, mt, , n]) => [id, mt, n]), ...LOVED_SLACK, ...PAIR];
  for (const [id, mt, name] of want) {
    const row = seed.get(`${mt}:${id}`);
    if (!row?.jellyfinId) { log(`  MISSING from library-seed.json: ${name} (${mt}:${id})`); continue; }
    posters.set(`${mt}:${id}`, await posterColor(row.jellyfinId));
    await new Promise((res) => setTimeout(res, 120));
  }

  // 3. the TypeScript
  const dropped = hero.filter((h) => h.r.dropped);
  const ts = [];
  ts.push('export const HERO_POOL: HeroPoolEntry[] = [');
  for (const { entry, r } of hero) {
    if (r.dropped) continue;
    const [id, mt, bp, name] = entry;
    ts.push(`  { tmdbId: ${id}, mediaType: '${mt}', backdropPath: '${bp}', color: '${r.color}', steps: { d: '${r.steps.d}', t: '${r.steps.t}', p: '${r.steps.p}' } }, // ${name}`);
  }
  ts.push('];');
  ts.push('');
  ts.push('export const LOVED: LovedEntry[] = [');
  const lov = ([id, mt, name]) => `  { tmdbId: ${id}, mediaType: '${mt}', color: '${posters.get(`${mt}:${id}`) ?? '#232327'}' }, // ${name}`;
  for (const e of LOVED_FIRST) ts.push(lov(e));
  for (const { entry, r } of hero) if (!r.dropped) ts.push(lov([entry[0], entry[1], entry[3]]));
  for (const e of LOVED_SLACK) ts.push(lov(e));
  ts.push('];');
  ts.push('');
  ts.push('const PAIR_COLORS: Record<number, string> = {');
  for (const [id, mt, name] of PAIR) ts.push(`  ${id}: '${posters.get(`${mt}:${id}`) ?? '#232327'}', // ${name}`);
  ts.push('};');
  const text = ts.join('\n');

  if (!VERIFY) {
    console.log(text);
    if (dropped.length) process.exitCode = 1;
    return;
  }

  // --verify: compare against lib/landing-cinema.ts
  const src = readFileSync(TS_FILE, 'utf8');
  const problems = [];
  const norm = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const grab = (re) => { const m = src.match(re); return m ? norm(m[0]) : []; };
  const have = {
    hero: grab(/export const HERO_POOL[^=]*= \[[\s\S]*?\n\];/),
    loved: grab(/export const LOVED[^=]*= \[[\s\S]*?\n\];/),
    pair: grab(/const PAIR_COLORS[^=]*= \{[\s\S]*?\n\};/),
  };
  const wantTs = {
    hero: norm(text.slice(0, text.indexOf('\n\nexport const LOVED'))),
    loved: norm(text.slice(text.indexOf('export const LOVED'), text.indexOf('\n\nconst PAIR_COLORS'))),
    pair: norm(text.slice(text.indexOf('const PAIR_COLORS'))),
  };
  for (const k of Object.keys(wantTs)) {
    const a = have[k], b = wantTs[k];
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) problems.push(`${k}[${i}]\n    file:     ${a[i] ?? '(none)'}\n    measured: ${b[i] ?? '(none)'}`);
  }
  if (dropped.length) problems.push(`dropped at S2: ${dropped.map((d) => d.r.name).join(', ')}`);
  if (problems.length) {
    console.error(`VERIFY FAILED (${problems.length}):\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.error('VERIFY OK: lib/landing-cinema.ts matches the measurement');
}

main().catch((e) => { console.error(e); process.exit(2); });
