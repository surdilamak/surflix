/**
 * / (Home): server switch on the IA stage 2 nav flag. v1 renders the old Home unchanged
 * (components/guest/legacy/home-legacy.tsx); v2 renders the launcher (components/guest/home-view.tsx).
 * ONE_DOMAIN: Home v3 (components/guest/home-v3.tsx), signed in and out on one page.
 * Both keep the `?open=<movie|tv>:<tmdbId>` deep link (notifications, pushes, the bar search panel).
 */
import { navV2, oneDomain } from '@/lib/nav-flag';
import { HomeV3Page } from '@/components/guest/home-v3-page';
import HomeLegacy from '@/components/guest/legacy/home-legacy';
import { HomeView } from '@/components/guest/home-view';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  // IA v3 (ONE_DOMAIN): one Home for both states (the landing page renders the same component)
  if (await oneDomain()) return <HomeV3Page />;
  if (await navV2()) return <HomeView />;
  return <HomeLegacy />;
}
