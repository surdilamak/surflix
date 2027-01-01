/**
 * / (Home) for a signed-in visitor (the middleware rewrites a cookie-less `/` to app/landing/page.tsx, which renders
 * the same Home v3 in the same chrome): components/guest/home-v3.tsx.
 * The old `?open=<movie|tv>:<tmdbId>` deep link is redirected to /title/... by the middleware.
 */
import { HomeV3Page } from '@/components/guest/home-v3-page';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  return <HomeV3Page />;
}
