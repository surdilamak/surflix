/**
 * Server entry of Home v3 (IA v3). Both `/` routes render it: app/(guest)/page.tsx (signed-in
 * cookie) and app/landing/page.tsx (no cookie), so the page is the same whichever one the middleware picks.
 * It loads the signed-out content (posters, counts, one real connection) and reads only the presence of a
 * session cookie as a first-paint hint; who is looking is decided on the client (HomeV3).
 */
import { cookies } from 'next/headers';
import { getLandingV2Data } from '@/lib/landing-data';
import { getLandingCinemaData, HERO_POOL, type CinemaData } from '@/lib/landing-cinema';
import { HERO_COOKIE, heroPin } from '@/lib/hero-pin';
import { HeroPin } from '@/components/landing-cinema/hero-pin';
import { HomeV3 } from './home-v3';

/**
 * Also loads the cinematic landing's data (getLandingCinemaData). `lcday`: QA-only day override (PLAN A1 item 2,
 * `/?lcday=N` on the landing route, 0-999; it used to need the `surflix_lp=cine` opt-in cookie, which went away with
 * the rollout flags). Without it the hero is random per browser session: index from the session cookie `surflix_hero`, or a fresh
 * random one that HeroPin then stores (so the backdrop stays put while the visitor moves around).
 */
export async function HomeV3Page({ lcday }: { lcday?: string } = {}) {
  const jar = await cookies();
  const hint = jar.has('surflix_viewer') || jar.has('surflix_sso') ? 'in' : 'out';
  const data = await getLandingV2Data().catch((e) => {
    console.error('[home v3] landing data failed:', (e as Error).message);
    return null;
  });
  const posterBase = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  let pin: number | undefined;
  const qa = lcday && /^\d{1,3}$/.test(lcday) ? Number(lcday) : undefined;
  const session = heroPin(jar.get(HERO_COOKIE)?.value, HERO_POOL.length);
  if (session.fresh) pin = session.pin;
  const cine: CinemaData | null = await getLandingCinemaData({ day: qa ?? session.pin }).catch((e) => {
    console.error('[home v3] cinematic landing data failed:', (e as Error).message);
    return null;
  });
  return (
    <>
      <HomeV3 data={data} posterBase={posterBase} hint={hint} cine={cine} />
      {pin !== undefined && <HeroPin pin={pin} />}
    </>
  );
}
