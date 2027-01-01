/**
 * SiteFooter: the one footer of the one-domain site (SITEWIDE-DIRECTION §3, owner decision 1).
 *
 * A full-bleed band in the surface colour, no logo, no icon, no orange:
 *  1. the brand line and the house rule (plain muted text);
 *  2. from 768: a directory of four groups (Watch / Explore / Account / Surflix). Account follows the viewer:
 *     signed out = Sign in + Get access, signed in = Your account, Requests, Watch later, Surflix streaming ↗;
 *  3. below 768 there is no directory (the bar and the tabs carry navigation): one wrapping row
 *     Help & contact · Terms · Privacy instead;
 *  4. the legal row at every width: "© {y} Surflix" and the Language switch (EN | ID text toggle, aria-pressed).
 *
 * Rendered only under ONE_DOMAIN (guest-shell.tsx, app/referensi/layout.tsx); the flag-off path keeps Footer /
 * PortalFooter. Galaxy is a full-height stage and has no footer, so this returns null there.
 * Tokens live on `.sf` itself (site-footer.css), because the Reference root does not load request.css.
 */
'use client';

import { usePathname } from 'next/navigation';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { homeWatchHref } from '@/lib/play-link';
import './site-footer.css';

/** the Galaxy stage fills the screen; it has no footer (its public and internal paths) */
function isGalaxy(path: string | null): boolean {
  return !!path && (path.startsWith('/explore/galaxy') || path.startsWith('/referensi/galaxy'));
}

function Lang() {
  const { t, lang, setLang } = useLang();
  return (
    <div className="sf-lang" role="group" aria-label={t('hub.footer.lang')}>
      <span className="sf-lang-label" aria-hidden="true">
        {t('hub.footer.lang')}
      </span>
      {(['en', 'id'] as const).map((l, i) => (
        <span key={l} className="sf-lang-item">
          {i > 0 && (
            <span className="sf-lang-sep" aria-hidden="true">
              |
            </span>
          )}
          <button
            type="button"
            className="sf-link sf-lang-btn"
            aria-pressed={lang === l}
            aria-label={t(l === 'en' ? 'hub.footer.lang.en' : 'hub.footer.lang.id')}
            onClick={() => setLang(l)}
          >
            {l.toUpperCase()}
          </button>
        </span>
      ))}
    </div>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  const { t } = useLang();
  const viewer = useViewerOptional();
  const config = useAppConfig();
  if (isGalaxy(pathname)) return null;

  const signedIn = viewer?.status === 'in';
  const jellyfin = config?.jellyfinUrl;
  const year = new Date().getFullYear();

  const help = (
    <a className="sf-link" href="/help">
      {t('hub.me.help.title')}
    </a>
  );
  const terms = (
    <a className="sf-link" href="/terms">
      {t('hub.footer.terms')}
    </a>
  );
  const privacy = (
    <a className="sf-link" href="/privacy">
      {t('hub.footer.privacy')}
    </a>
  );

  return (
    <footer className="sf">
      <div className="sf-band">
        <div className="sf-wrap">
          <p className="sf-brand">
            <span className="sf-brand-line">{t('hub.landing.footer.line')}</span>{' '}
            <span className="sf-rule">
              {t('hub.footer.rule')} {t('hub.footer.ruleText')}
            </span>
          </p>

          <nav className="sf-dir" aria-label={t('hub.footer.directory')}>
            <div className="sf-group">
              <h2 className="sf-group-t">{t('hub.footer.group.watch')}</h2>
              <ul role="list">
                <li><a className="sf-link" href="/">{t('pb.nav.home')}</a></li>
                <li><a className="sf-link" href="/catalog">{t('pb.nav.catalog')}</a></li>
                <li><a className="sf-link" href="/catalog?scope=on&sort=added">{t('hub.explore.newStrip.cta')}</a></li>
              </ul>
            </div>
            <div className="sf-group">
              <h2 className="sf-group-t">{t('hub.footer.group.explore')}</h2>
              <ul role="list">
                <li><a className="sf-link" href="/explore/connections">{t('hub.explore.connections.name')}</a></li>
                <li><a className="sf-link" href="/explore/order">{t('hub.explore.order.name')}</a></li>
                <li><a className="sf-link" href="/explore/galaxy">{t('hub.explore.galaxy.name')}</a></li>
              </ul>
            </div>
            <div className="sf-group">
              <h2 className="sf-group-t">{t('hub.footer.group.account')}</h2>
              {signedIn ? (
                <ul role="list">
                  <li><a className="sf-link" href="/me">{t('hub.me.title3')}</a></li>
                  <li><a className="sf-link" href="/me/requests">{t('hub.me.section.requests')}</a></li>
                  <li><a className="sf-link" href="/me/watch-later">{t('hub.me.section.later')}</a></li>
                  {jellyfin && (
                    <li>
                      <a className="sf-link" href={homeWatchHref(config, jellyfin)} target="_blank" rel="noopener">
                        {t('hub.footer.stream')}
                        <span aria-hidden="true"> ↗</span>
                        <span className="sf-sr">{t('pb.newTab')}</span>
                      </a>
                    </li>
                  )}
                </ul>
              ) : (
                <ul role="list">
                  <li>
                    <button type="button" className="sf-link" onClick={() => viewer?.openLogin()}>
                      {t('hub.nav.signIn')}
                    </button>
                  </li>
                  <li>
                    <GetAccessButton className="sf-link" />
                  </li>
                </ul>
              )}
            </div>
            <div className="sf-group">
              <h2 className="sf-group-t">{t('hub.footer.group.surflix')}</h2>
              <ul role="list">
                <li>{help}</li>
                <li>{terms}</li>
                <li>{privacy}</li>
              </ul>
            </div>
          </nav>

          {/* phones: no directory, one wrapping row of the three house links */}
          <nav className="sf-links" aria-label={t('hub.footer.links')}>
            {help}
            {terms}
            {privacy}
          </nav>

          <div className="sf-legal">
            <p className="sf-copy">{t('hub.footer.copy', { y: year })}</p>
            <Lang />
          </div>
        </div>
      </div>
    </footer>
  );
}
