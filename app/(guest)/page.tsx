/**
 * / (Home): server switch on the IA stage 2 nav flag. v1 renders the old Home unchanged
 * (components/guest/legacy/home-legacy.tsx); v2 renders the launcher (components/guest/home-view.tsx).
 * Both keep the `?open=<movie|tv>:<tmdbId>` deep link (notifications, pushes, the bar search panel).
 */
import { navV2 } from '@/lib/nav-flag';
import HomeLegacy from '@/components/guest/legacy/home-legacy';
import { HomeView } from '@/components/guest/home-view';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (await navV2()) return <HomeView />;
  return <HomeLegacy />;
}
