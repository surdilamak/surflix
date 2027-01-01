/**
 * Watch in order — index v2 (IA stage 2 round 2, Figma 106:3796 at 1440 / 106:3975 at 390).
 *
 * Header (title, tagline, lens switch) · "{n} sagas" + how sagas are built · one card per saga
 * (the whole card is the link): name, title count, the first posters in story order and "+N" ·
 * the lines of two titles as a compact list · "Not every title has one" with Browse connections.
 * Server data (listSagas) passed in by the page, so the list is in the first HTML.
 */
'use client';

import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl } from '@/lib/jellyfin';
import type { SagaCard } from '@/lib/connections';
import { useLang } from '../lang-provider';
import { ExploreLens } from './explore-lens';
import { PageHeader } from '@/components/guest/page-header';
import { useOneDomain } from '@/components/one-domain-context';

const DESK = 4; // posters on a card from 768px (frame 106:3796)
const PHONE = 3; // posters on a phone card (frame 106:3975)
const LANE = 12; // ONE_DOMAIN lane: more than a 1728 card can show, so the fade always has something to cut

export function SagaIndexV2({ sagas, jellyfinUrl }: { sagas: SagaCard[]; jellyfinUrl: string }) {
  const { t, lang } = useLang();
  const one = useOneDomain();
  const { portalPath } = usePortal();
  const fmt = (n: number) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
  const sagaHref = (id: string) => portalPath(`/timeline/${id}`) || `/timeline/${id}`;

  const titles = sagas.reduce((n, s) => n + s.total, 0);
  const runs = sagas.filter((s) => s.total > 2);
  const pairs = sagas.filter((s) => s.total === 2);

  return (
    <div className={one ? 'rx-page rx-page--one' : 'rx-page'}>
      {/* ONE_DOMAIN: the shared page head (SITEWIDE-DIRECTION §6.4), lens switch in the aside; flag off as before */}
      {one ? (
        <PageHeader title={t('hub.explore.order.name')} lead={t('hub.explore.order.desc')} aside={<ExploreLens current="order" />} />
      ) : (
      <header className="rx-head">
        <div className="rx-head-copy">
          <h1 className="rx-title">{t('hub.explore.order.name')}</h1>
          <p className="rx-sub">{t('hub.explore.order.desc')}</p>
        </div>
        <ExploreLens current="order" />
      </header>
      )}

      <section className="rx-sagas" aria-labelledby="rx-sagas-h">
        <h2 id="rx-sagas-h" className="rx-h2">{t('tl.index.heading', { n: fmt(sagas.length) })}</h2>
        <p className="rx-sagas-cap">{t('tl.index.caption', { n: fmt(titles) })}</p>

        {sagas.length === 0 ? (
          <p className="rx-state" style={{ marginTop: 24 }}>{t('rx.error')}</p>
        ) : (
          <ul className="rx-saga-grid">
            {runs.map((s) => {
              const shown = s.entries.slice(0, DESK);
              return (
                <li key={s.id} className="rx-tile rx-saga-card">
                  <h3 className="rx-saga-name">
                    <a className="rx-stretch" href={sagaHref(s.id)}>{s.name}</a>
                  </h3>
                  <p className="rx-saga-count">{t('tl.index.titles', { n: fmt(s.total) })}</p>
                  {one ? (
                    // ONE_DOMAIN (SITEWIDE-DIRECTION §6.4): the card fills with the lane, 96px posters in story order,
                    // ending in a right-edge fade where it is cut; no "+N" tile (the count above says how many)
                    <div className="rx-saga-lane" aria-hidden="true">
                      {s.entries.slice(0, LANE).map((e) => (
                        <span key={e.key} className="rx-saga-poster rx-saga-poster--lane">
                          {e.jellyfinId && jellyfinUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={posterUrl(e.jellyfinId, jellyfinUrl, 160)} alt="" width={64} height={96} loading="lazy" decoding="async" />
                          ) : (
                            <span className="rx-saga-ghost">{t('tl.missing')}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : (
                  <div className="rx-saga-shelf" aria-hidden="true">
                    {shown.map((e, i) => (
                      <span key={e.key} className="rx-saga-poster" data-desk-only={i >= PHONE ? '' : undefined}>
                        {e.jellyfinId && jellyfinUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={posterUrl(e.jellyfinId, jellyfinUrl, 160)} alt="" width={64} height={96} loading="lazy" decoding="async" />
                        ) : (
                          <span className="rx-saga-ghost">{t('tl.missing')}</span>
                        )}
                      </span>
                    ))}
                    {s.total > PHONE && (
                      <span className="rx-saga-rest">
                        <span className="rx-phone-only">+{s.total - Math.min(PHONE, shown.length)}</span>
                        <span className="rx-desk-only">+{s.total - shown.length}</span>
                      </span>
                    )}
                  </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {pairs.length > 0 && (
          <div className="rx-pairs">
            <h3 className="rx-pairs-h">{t('tl.index.pairs', { n: fmt(pairs.length) })}</h3>
            <ul>
              {pairs.map((s) => (
                <li key={s.id}>
                  <a href={sagaHref(s.id)}>{s.name}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rx-tile rx-none" aria-labelledby="rx-none-h">
        <div>
          <h2 id="rx-none-h" className="rx-h2">{t('tl.index.noneHeading')}</h2>
          <p className="rx-none-text">{t('tl.index.noneBody')}</p>
        </div>
        <a className="rx-btn" href={portalPath('') || '/'}>{t('rx.tl.browse')}</a>
      </section>
    </div>
  );
}
