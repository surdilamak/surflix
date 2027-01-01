/**
 * Cinematic landing · the page (landing-cinematic PLAN §3 M6). The signed-out Home at `/` when the flag is on
 * (HomeV3 renders this instead of SignedOut). Sections in order: hero, value band, devices, request + Loved
 * shelf, Explore, FAQ, final CTA, footer line (the shell drops its own Footer on this page, guest-shell.tsx).
 *
 * The root keeps `lp-root` (scripts/smoke-one-domain.mjs asserts lp- markup on `/`) next to `lc-root`.
 * `<Reveal />` is mounted once here: every `[data-rv]` block below needs it (M1 report, open point 2).
 * No "Menus moved" note on this page (A1 F6): it is for new visitors, and the note mounting under the hero after
 * hydration pushed the value band down (CLS, A1 F5).
 * `data` null (DB down): the plain-room hero and the text sections, no posters (PLAN §5).
 */
'use client';

import { Reveal } from '@/components/reveal';
import type { CinemaData } from '@/lib/landing-cinema';
import { CinemaHeroSection } from './hero';
import { Devices, Faq, FooterLine, ValueBand } from './text-sections';
import { ExploreBand, FinalCta, RequestShelf } from './poster-sections';

export function LandingCinema({
  data,
  posterBase,
}: {
  data: CinemaData | null;
  posterBase: string;
}) {
  return (
    <div className="lp-root lc-root">
      <Reveal />
      <CinemaHeroSection slides={data?.slides ?? (data?.hero ? [data.hero] : [])} />
      <ValueBand />
      <Devices />
      <RequestShelf shelf={data?.shelf ?? []} posterBase={posterBase} />
      <ExploreBand pair={data?.pair ?? null} posterBase={posterBase} />
      <Faq />
      <FinalCta strip={data?.strip ?? []} posterBase={posterBase} />
      <FooterLine />
    </div>
  );
}
