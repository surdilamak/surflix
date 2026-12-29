/**
 * Shared pieces of the stage 2 bar and tabs: the four areas and the link that reaches them from any
 * host (next/link on the Hub, an absolute usePortal() URL elsewhere).
 */
'use client';

import Link from 'next/link';
import { usePortal } from '@/lib/hooks/use-portal';
import { useOneDomain } from '@/components/one-domain-context';
import { hubPublicPath } from '@/lib/portal-urls';

export type SiteArea = 'home' | 'browse' | 'explore' | 'me';
/** which app renders the bar: on the Hub, area links are client-side navigations */
export type SiteHost = 'hub' | 'reference' | 'landing';

export const AREAS: Array<{ area: SiteArea; path: string; key: string }> = [
  { area: 'home', path: '/', key: 'pb.nav.home' },
  { area: 'browse', path: '/browse', key: 'pb.nav.browse' },
  { area: 'explore', path: '/explore', key: 'pb.nav.explore' },
  { area: 'me', path: '/me', key: 'pb.nav.me' },
];

/**
 * IA v3 (ONE_DOMAIN): three areas in the main nav, Browse renamed Catalog (IA-V3 §10.8). The account area
 * is not a nav item any more: it is the avatar menu (desktop) and the Account tab (phone).
 */
export const AREAS_V3: Array<{ area: Exclude<SiteArea, 'me'>; path: string; key: string }> = [
  { area: 'home', path: '/', key: 'pb.nav.home' },
  { area: 'browse', path: '/catalog', key: 'pb.nav.catalog' },
  { area: 'explore', path: '/explore', key: 'pb.nav.explore' },
];

/** An area link: next/link on the Hub (same app), a plain anchor across hosts. */
export function AreaLink({
  host,
  path,
  className,
  current,
  role,
  children,
}: {
  host: SiteHost;
  path: string;
  className?: string;
  current?: boolean;
  role?: string;
  children: React.ReactNode;
}) {
  const { hubHref } = usePortal();
  const one = useOneDomain();
  const props = { className, role, 'aria-current': current ? ('page' as const) : undefined };
  // one domain: every area is on this origin, so always a client-side navigation (T9, IA-V3 §7 rule 2)
  if (one) return <Link href={hubPublicPath(path)} {...props}>{children}</Link>;
  if (host === 'hub') return <Link href={path} {...props}>{children}</Link>;
  return <a href={hubHref(path)} {...props}>{children}</a>;
}

