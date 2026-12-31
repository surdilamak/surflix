/**
 * Cinematic landing · the page (landing-cinematic PLAN §3 M6). The signed-out Home at `/` when the flag is on
 * (HomeV3 renders this instead of SignedOut). Sections in order: hero, value band, devices, request + Loved
 * shelf, Explore, FAQ, final CTA, footer line (the shell drops its own Footer on this page, guest-shell.tsx).
 *
 * The root keeps `lp-root` (scripts/smoke-one-domain.mjs asserts lp- markup on `/`) next to `lc-root`.
 * `<Reveal />` is mounted once here: every `[data-reveal]` block below needs it (M1 report, open point 2).
 * `afterHero`: the "Menus moved" note while it is still in its window (PLAN §5 gap 1); it sits under the hero
 * so the hero keeps the full first screen.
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
  afterHero,
}: {
  data: CinemaData | null;
  posterBase: string;
  afterHero?: React.ReactNode;
}) {
  return (
    <div className="lp-root lc-root">
      <Reveal />
      <CinemaHeroSection hero={data?.hero ?? null} />
      {afterHero}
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
