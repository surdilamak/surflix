/**
 * Request Hub links. Two shapes:
 *  - TopNav: inside PortalBar on one line with the logo and site pills (desktop), and in the hamburger
 *    menu on phones. Home / Trending / Library / Browse / My Requests.
 *  - PhoneNav: phones only, a compact second row under the bar with the three most-used links
 *    (Home / Browse / My requests), so they are reachable without the hamburger.
 * Both show the number of the visitor's open requests on My Requests (pendingCount from the guest layout).
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLang } from '@/components/connections/lang-provider';

const tabs = [
  { href: '/', key: 'hub.nav.home' },
  { href: '/trending', key: 'hub.nav.trending' },
  { href: '/library', key: 'hub.nav.library' },
  { href: '/browse', key: 'hub.nav.browse' },
  { href: '/requests', key: 'hub.nav.requests' },
];

const phoneTabs = [
  { href: '/', key: 'hub.nav.home' },
  { href: '/browse', key: 'hub.nav.browse' },
  { href: '/requests', key: 'hub.nav.requests' },
];

interface TopNavProps {
  pendingCount?: number;
}

function Count({ n }: { n: number }) {
  const { t } = useLang();
  if (n <= 0) return null;
  return (
    <>
      <span className="pb-count" aria-hidden="true">{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{t('hub.nav.openCount', { n })}</span>
    </>
  );
}

export function TopNav({ pendingCount = 0 }: TopNavProps) {
  const pathname = usePathname();
  const { t } = useLang();

  return (
    <nav className="pb-nav pb-nav--long" aria-label={t('hub.name')}>
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={pathname === tab.href ? 'page' : undefined}>
          {t(tab.key)}
          {tab.href === '/requests' && <Count n={pendingCount} />}
        </Link>
      ))}
    </nav>
  );
}

export function PhoneNav({ pendingCount = 0 }: TopNavProps) {
  const pathname = usePathname();
  const { t } = useLang();

  return (
    <nav className="pb-row" aria-label={t('hub.nav.quick')}>
      {phoneTabs.map((tab) => (
        <Link key={tab.href} href={tab.href} aria-current={pathname === tab.href ? 'page' : undefined}>
          {t(tab.key)}
          {tab.href === '/requests' && <Count n={pendingCount} />}
        </Link>
      ))}
    </nav>
  );
}
