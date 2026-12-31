/**
 * Server entry of Home v3 (IA v3, ONE_DOMAIN). Both `/` routes render it: app/(guest)/page.tsx (signed-in
 * cookie) and app/landing/page.tsx (no cookie), so the page is the same whichever one the middleware picks.
 * It loads the signed-out content (posters, counts, one real connection) and reads only the presence of a
 * session cookie as a first-paint hint; who is looking is decided on the client (HomeV3).
 */
import { cookies } from 'next/headers';
import { getLandingV2Data } from '@/lib/landing-data';
import { getLandingCinemaData, type CinemaData } from '@/lib/landing-cinema';
import { LP_COOKIE, landingCinema, oneDomain } from '@/lib/nav-flag';
import { HomeV3 } from './home-v3';

/**
 * The cinematic landing (flag on: ONE_DOMAIN + landingCinema()) also loads getLandingCinemaData(); flag off loads
 * nothing new and renders today's markup. `lcday`: QA-only day override (PLAN A1 item 2, `/?lcday=N` on the
 * landing route), honoured only for a browser that opted in with the cookie `surflix_lp=cine`, never via the env.
 */
export async function HomeV3Page({ lcday }: { lcday?: string } = {}) {
  const jar = await cookies();
  const hint = jar.has('surflix_viewer') || jar.has('surflix_sso') ? 'in' : 'out';
  const data = await getLandingV2Data().catch((e) => {
    console.error('[home v3] landing data failed:', (e as Error).message);
    return null;
  });
  const posterBase = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  let cine: CinemaData | null | undefined;
  if ((await oneDomain()) && (await landingCinema())) {
    const day = jar.get(LP_COOKIE)?.value === 'cine' && lcday && /^\d{1,3}$/.test(lcday) ? Number(lcday) : undefined;
    cine = await getLandingCinemaData(day === undefined ? {} : { day }).catch((e) => {
      console.error('[home v3] cinematic landing data failed:', (e as Error).message);
      return null;
    });
  }
  // `cine` is left out (not passed as undefined) when the flag is off, so the flag-off RSC payload is unchanged
  return <HomeV3 data={data} posterBase={posterBase} hint={hint} {...(cine !== undefined ? { cine } : {})} />;
}
