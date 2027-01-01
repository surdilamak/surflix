/**
 * Check for lib/landing-cinema.ts (PLAN T1). Prints the hero slides, shelf, pair and strip and fails on duplicates.
 * Slides (HERO-CAROUSEL-DIRECTION §1): slide 1 = the pin's pick, slides 2-3 from pin+3 / pin+6 walking forward.
 *   npx tsx scripts/check-landing-cinema.ts                 today's pick
 *   npx tsx scripts/check-landing-cinema.ts --day 3         force pool index source day N (day N -> pool[N % 8])
 *   npx tsx scripts/check-landing-cinema.ts --all-days      days 0..7, must give 8 different heroes
 *   npx tsx scripts/check-landing-cinema.ts --missing 693134[,id...]   treat those tmdb ids as not in the library
 * Reads DATABASE_URL (a dev DB with the library). Read-only.
 */
import { getLandingCinemaData, HERO_POOL, type CinemaData } from '../lib/landing-cinema';

const args = process.argv.slice(2);
const val = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
let failed = 0;
const fail = (m: string) => {
  failed++;
  console.log(`  FAIL ${m}`);
};

let miss: Set<number> | undefined;
function check(label: string, d: CinemaData, quiet: boolean) {
  const keys: string[] = [];
  for (const h of d.slides) keys.push(`${h.mediaType}:${h.tmdbId}`);
  for (const p of [...d.shelf, ...(d.pair ? [d.pair.from, d.pair.to] : []), ...d.strip]) keys.push(`${p.mediaType}:${p.tmdbId}`);
  const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (!quiet) {
    console.log(`${label}`);
    console.log(`  hero  : ${d.hero ? `${d.hero.title} (${d.hero.year}) ${d.hero.mediaType}:${d.hero.tmdbId} steps ${JSON.stringify(d.hero.steps)} ${d.hero.href}` : 'none (plain room)'}`);
    console.log(`  slides: ${d.slides.length} ${d.slides.map((h) => `${h.title} [${h.steps.d}/${h.steps.t}/${h.steps.p}]`).join(' | ')}`);
    console.log(`  shelf : ${d.shelf.length} ${d.shelf.map((p) => p.title).join(' | ')}`);
    console.log(`  pair  : ${d.pair ? `${d.pair.from.title} > ${d.pair.to.title} [${d.pair.relationship}]` : 'none (text only)'}`);
    console.log(`  strip : ${d.strip.length} ${d.strip.map((p) => p.title).join(' | ')}`);
  }
  if (d.hero !== (d.slides[0] ?? null)) fail(`${label}: hero is not slides[0]`);
  if (!miss && d.slides.length !== 3) fail(`${label}: ${d.slides.length} slides, want 3 with the full pool`);
  if (dupes.length) fail(`${label}: duplicate titles ${dupes.join(', ')}`);
  if (d.shelf.length !== 12) fail(`${label}: shelf has ${d.shelf.length}, want 12`);
  if (d.strip.length !== 8) fail(`${label}: strip has ${d.strip.length}, want 8`);
}

async function main() {
  const missingArg = val('--missing');
  const missing = missingArg ? new Set(missingArg.split(',').map(Number)) : undefined;
  miss = missing;
  if (args.includes('--all-days')) {
    const heroes = new Set<string>();
    for (let n = 0; n < 8; n++) {
      const d = await getLandingCinemaData({ day: n, missing });
      check(`day ${n}`, d, false);
      if (d.hero) heroes.add(`${d.hero.mediaType}:${d.hero.tmdbId}`);
    }
    console.log(`distinct heroes over 8 days: ${heroes.size}`);
    if (heroes.size !== 8) fail(`want 8 different heroes, got ${heroes.size}`);
  } else {
    const day = val('--day');
    const d = await getLandingCinemaData({ day: day !== undefined ? Number(day) : undefined, missing });
    check(day !== undefined ? `day ${day}` : 'today (WIB)', d, false);
    if (missing && day !== undefined) {
      const skipped = HERO_POOL[Number(day) % 8];
      if (d.hero && missing.has(skipped.tmdbId)) console.log(`  skipped pool[${Number(day) % 8}] ${skipped.tmdbId}, showing ${d.hero.tmdbId}`);
    }
  }
  console.log(failed ? `\n${failed} FAIL` : '\nOK');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
