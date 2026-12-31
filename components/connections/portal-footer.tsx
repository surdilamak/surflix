/**
 * PortalFooter — one calm line: what this is, links, year.
 */
'use client';

import { usePortal } from '@/lib/hooks/use-portal';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { homeWatchHref } from '@/lib/play-link';
import { useLang } from './lang-provider';
import { useViewerOptional } from './viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';

/**
 * `v2` (IA stage 2 bar only): the contact link becomes Help & contact on the Hub, and the Jellyfin
 * link shows only when the viewer is signed in (same rule as the bar's Watch). v1 is unchanged.
 */
export function PortalFooter({ v2 = false }: { v2?: boolean } = {}) {
  const { hubHref, homeHref } = usePortal();
  const config = useAppConfig();
  const viewer = useViewerOptional();
  const { t } = useLang();
  const one = useOneDomain();
  const showWatch = !!config?.jellyfinUrl && (!v2 || viewer?.status === 'in');

  return (
    <footer className="ref-footer">
      <span>{one ? t('hub.footer.name3') : t('footer.what')}</span>
      <nav>
        {one ? <a href="/catalog">{t('pb.nav.catalog')}</a> : <a href={hubHref('/')}>{t('nav.hub')}</a>}
        {showWatch && (
          <a href={homeWatchHref(config, config?.jellyfinUrl ?? '')} target="_blank" rel="noopener">
            {t('detail.watch')}
          </a>
        )}
        {/* Legal pages are owned by the apex, so they are linked via homeHref(): from any
            subdomain it points to surflix.my.id, not reference.surflix.my.id/terms
            which would be redirected. */}
        <a href={homeHref('/terms')}>{t('footer.terms')}</a>
        <a href={homeHref('/privacy')}>{t('footer.privacy')}</a>
        {v2 ? (
          <a href={hubHref('/me/settings#help')}>{t('hub.me.help.title')}</a>
        ) : (
          <a href="mailto:admin@surflix.my.id">{t('footer.contact')}</a>
        )}
      </nav>
      <span>{new Date().getFullYear()}</span>
    </footer>
  );
}
