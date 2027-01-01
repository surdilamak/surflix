/**
 * Reference Portal — one film's map (public URL /explore/connections/{type}/{id}). The body is client-side
 * (components/connections/film-map-page.tsx).
 */
import { FilmMapPage } from '@/components/connections/film-map-page';

export default async function Page() {
  return <FilmMapPage />;
}
