/**
 * Landing v2 client islands: the parts that depend on who is looking (the rest of the page is
 * server-rendered in landing-v2.tsx).
 *
 *  - LpHeroDoor: signed out, [Get access] (Primary) [Sign in] and the admin line under them;
 *    signed in, [Watch ↗] (Primary, Jellyfin) [Browse]. While the session loads, the signed-out row
 *    is laid out but hidden, so nothing shifts. Its wrapper id is what the bar watches (quietAccess).
 *  - LpBand: the Get access band, signed out only. The bar watches its id too (round 2 QA M1).
 *  - LpWatchLink: the Watch door's link is a WatchLink, so a signed-out visitor gets the sign-in
 *    dialog, never the Jellyfin URL.
 */
'use client';

import { ArrowUpRight } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { WatchLink } from '@/components/connections/watch-link';
import { GetAccessButton } from '@/components/get-access-dialog';
import { ADMIN_EMAIL } from '@/components/connections/get-access';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { homeWatchHref } from '@/lib/play-link';

export const LP2_DOOR_ID = 'lp2-door';
export const LP2_BAND_ID = 'lp2-band';

export function LpHeroDoor({ watchHref, browseHref }: { watchHref: string; browseHref: string }) {
  const { t } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();

  if (viewer.status === 'in') {
    return (
      <div id={LP2_DOOR_ID} className="lp2-actions">
        {/* the Jellyfin home: /api/watch?to=home with the handoff on, like the bar (lib/play-link.ts) */}
        <a className="lp2-btn lp2-btn--primary" href={homeWatchHref(config, watchHref)} target="_blank" rel="noopener" aria-label={t('pb.watch.aria')}>
          {t('nav.watch')}
          <ArrowUpRight aria-hidden="true" />
        </a>
        <a className="lp2-btn lp2-btn--secondary" href={browseHref}>
          {t('pb.nav.browse')}
        </a>
      </div>
    );
  }

  return (
    <div id={LP2_DOOR_ID} className="lp2-door" data-wait={viewer.status === 'loading' ? '' : undefined}>
      <div className="lp2-actions">
        <GetAccessButton className="lp2-btn lp2-btn--primary" />
        <button type="button" className="lp2-btn lp2-btn--secondary" onClick={() => viewer.openLogin()}>
          {t('hub.nav.signIn')}
        </button>
      </div>
      <p className="lp2-note">{t('lp2.note', { email: ADMIN_EMAIL })}</p>
    </div>
  );
}

export function LpBand() {
  const { t } = useLang();
  const viewer = useViewer();
  if (viewer.status !== 'out') return null;
  return (
    <div className="lp2-wrap lp2-section">
    <section id={LP2_BAND_ID} className="lp2-band" aria-labelledby="lp2-band-h">
      <div className="lp2-band-copy">
        <h2 id="lp2-band-h" className="lp2-h3">{t('lp2.band.h')}</h2>
        <p className="lp2-body lp2-muted">{t('lp2.band.text', { email: ADMIN_EMAIL })}</p>
      </div>
      <div className="lp2-band-actions">
        <GetAccessButton className="lp2-btn lp2-btn--primary lp2-btn--wide" />
        <button type="button" className="lp2-btn lp2-btn--text" onClick={() => viewer.openLogin()}>
          {t('hub.nav.signIn')}
        </button>
      </div>
    </section>
    </div>
  );
}

/** The Watch door's title link (stretched over the card by CSS). */
export function LpWatchLink({ href, children }: { href: string; children: React.ReactNode }) {
  const config = useAppConfig();
  return (
    <WatchLink href={homeWatchHref(config, href)} className="lp2-stretch">
      {children}
    </WatchLink>
  );
}
