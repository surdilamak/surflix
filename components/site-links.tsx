/**
 * Shared pieces of the bar and tabs (components/site-bar-v3.tsx): the area names and the nav areas.
 */

export type SiteArea = 'home' | 'browse' | 'explore' | 'me';
/** which app renders the bar: on the Hub, area links are client-side navigations */
export type SiteHost = 'hub' | 'reference' | 'landing';

/**
 * IA v3: three areas in the main nav, Browse renamed Catalog (IA-V3 §10.8). The account area
 * is not a nav item any more: it is the avatar menu (desktop) and the Account tab (phone).
 */
export const AREAS_V3: Array<{ area: Exclude<SiteArea, 'me'>; path: string; key: string }> = [
  { area: 'home', path: '/', key: 'pb.nav.home' },
  { area: 'browse', path: '/catalog', key: 'pb.nav.catalog' },
  { area: 'explore', path: '/explore', key: 'pb.nav.explore' },
];
