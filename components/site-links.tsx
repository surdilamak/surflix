/**
 * Shared pieces of the stage 2 bar and tabs: the four areas and the link that reaches them from any
 * host (next/link on the Hub, an absolute usePortal() URL elsewhere).
 */
'use client';

import Link from 'next/link';
import { usePortal } from '@/lib/hooks/use-portal';

export type SiteArea = 'home' | 'browse' | 'explore' | 'me';
/** which app renders the bar: on the Hub, area links are client-side navigations */
export type SiteHost = 'hub' | 'reference' | 'landing';

export const AREAS: Array<{ area: SiteArea; path: string; key: string }> = [
  { area: 'home', path: '/', key: 'pb.nav.home' },
  { area: 'browse', path: '/browse', key: 'pb.nav.browse' },
  { area: 'explore', path: '/explore', key: 'pb.nav.explore' },
  { area: 'me', path: '/me', key: 'pb.nav.me' },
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
  const props = { className, role, 'aria-current': current ? ('page' as const) : undefined };
  if (host === 'hub') return <Link href={path} {...props}>{children}</Link>;
  return <a href={hubHref(path)} {...props}>{children}</a>;
}

