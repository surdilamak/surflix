/**
 * Reference Portal — one film's map. The body is client-side (components/connections/film-map-page.tsx);
 * this server wrapper only reads the IA stage 2 flag (navV2) so v1 and v2 can live side by side.
 */
import { navV2 } from '@/lib/nav-flag';
import { FilmMapPage } from '@/components/connections/film-map-page';

export default async function Page() {
  return <FilmMapPage v2={await navV2()} />;
}
