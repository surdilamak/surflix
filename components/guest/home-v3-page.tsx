/**
 * Server entry of Home v3 (IA v3, ONE_DOMAIN). Both `/` routes render it: app/(guest)/page.tsx (signed-in
 * cookie) and app/landing/page.tsx (no cookie), so the page is the same whichever one the middleware picks.
 * It loads the signed-out content (posters, counts, one real connection) and reads only the presence of a
 * session cookie as a first-paint hint; who is looking is decided on the client (HomeV3).
 */
import { cookies } from 'next/headers';
import { getLandingV2Data } from '@/lib/landing-data';
import { HomeV3 } from './home-v3';

export async function HomeV3Page() {
  const jar = await cookies();
  const hint = jar.has('surflix_viewer') || jar.has('surflix_sso') ? 'in' : 'out';
  const data = await getLandingV2Data().catch((e) => {
    console.error('[home v3] landing data failed:', (e as Error).message);
    return null;
  });
  const posterBase = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  return <HomeV3 data={data} posterBase={posterBase} hint={hint} />;
}
