/**
 * Reference Portal — Just added: newest titles in the library. The newest leads the page as a big card;
 * the rest form one shelf in sequence. A finished map opens its map, one without is marked "Map coming"
 * and can still be watched right away.
 */
'use client';

import { usePortal } from '@/lib/hooks/use-portal';
import { useReveal } from '@/lib/hooks/use-reveal';
import { posterUrl, watchUrl } from '@/lib/jellyfin';
import { useLang } from '@/components/connections/lang-provider';
import { WatchLink } from '@/components/connections/watch-link';

export interface Row {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
  jellyfinId: string;
  addedAt: string;
  count: number;
}

const WEEK = 7 * 24 * 3600 * 1000;

/** Poster: opens the film's map when it has one, otherwise Jellyfin (signed-in viewers only). */
function PosterLink({ mapped, map, watch, row, children }: { mapped: boolean; map: string; watch: string; row: Row; children: React.ReactNode }) {
  return mapped ? (
    <a className="ref-new-poster" href={map}>
      {children}
    </a>
  ) : (
    <WatchLink className="ref-new-poster" href={watch} item={row.jellyfinId} playTitle={row.title}>
      {children}
    </WatchLink>
  );
}

export function JustAddedView({ rows, jellyfinUrl, serverId, now }: { rows: Row[]; jellyfinUrl: string; serverId?: string; now: number }) {
  const { t, lang } = useLang();
  const { portalPath } = usePortal();
  useReveal(rows.length > 0);

  const locale = lang === 'id' ? 'id-ID' : 'en-GB';
  const addedLabel = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const [lead, ...rest] = rows;

  const links = (r: Row) => {
    const map = portalPath(`/${r.mediaType}/${r.tmdbId}`) || '/';
    const watch = watchUrl(r.jellyfinId, jellyfinUrl, serverId);
    return { map, watch };
  };
  const state = (r: Row) =>
    r.count > 0 ? t(r.count === 1 ? 'new.mapped1' : 'new.mapped', { n: r.count }) : t('new.unmapped');

  return (
    <>
      <section className="ref-new-head">
        <div className="ref-new-intro">
          <h1 className="ref-display">{t('new.h1')}</h1>
          <p>{t('new.sub')}</p>
          {rows.length > 0 && <p className="ref-new-count">{t('new.count', { n: rows.length })}</p>}
        </div>

        {lead && (
          <article className="ref-new-lead">
            <PosterLink mapped={lead.count > 0} map={links(lead).map} watch={links(lead).watch} row={lead}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={posterUrl(lead.jellyfinId, jellyfinUrl, 480)} alt={lead.title} width={320} height={480} />
            </PosterLink>
            <div>
              <p className="ref-new-flag">{t('new.newest')}</p>
              <h2>
                {lead.title}
                {lead.year ? <small> {lead.year}</small> : null}
              </h2>
              <p className="ref-new-meta" data-mapped={lead.count > 0 ? '' : undefined}>
                {state(lead)}
                <span> · {t('new.added', { when: addedLabel(lead.addedAt) })}</span>
              </p>
              <p className="ref-new-links">
                {lead.count > 0 && <a href={links(lead).map}>{t('new.openMap')}</a>}
                <WatchLink href={links(lead).watch} signInText={t('viewer.watchSignin')} item={lead.jellyfinId} playTitle={lead.title} playChildren={t('hub.home3.play')}>{t('new.watch')}</WatchLink>
              </p>
            </div>
          </article>
        )}
      </section>

      <section className="ref-new-body">
        {rows.length === 0 ? (
          <p className="ref-new-note">{t('new.empty')}</p>
        ) : (
          <ul className="ref-new-grid">
            {rest.map((r, i) => {
              const { map, watch } = links(r);
              const fresh = now - +new Date(r.addedAt) < WEEK;
              return (
                <li key={`${r.mediaType}-${r.tmdbId}`} className="ref-reveal" style={{ '--d': `${(i % 6) * 50}ms` } as React.CSSProperties}>
                  <PosterLink mapped={r.count > 0} map={map} watch={watch} row={r}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={posterUrl(r.jellyfinId, jellyfinUrl, 360)} alt={r.title} loading="lazy" width={240} height={360} />
                    {/* The badge sits on the poster, not in the title paragraph: inside the title it
                        breaks the line rhythm and gets thrown onto its own line when the title is long. */}
                    {fresh && <em className="ref-new-badge">{t('new.week')}</em>}
                    {/* The caption strip stays inside the rounded card, like .lp-frame on the landing.
                        Difference: the landing truncates the title to one line; here the title shows in full,
                        because on the "what's new" page the title is the main content. See .ref-new-strip. */}
                    <span className="ref-new-strip">
                      {r.title}
                      {r.year ? <small> {r.year}</small> : null}
                    </span>
                  </PosterLink>
                  <p className="ref-new-meta" data-mapped={r.count > 0 ? '' : undefined}>
                    {state(r)}
                    <span> · {t('new.added', { when: addedLabel(r.addedAt) })}</span>
                  </p>
                  <p className="ref-new-links">
                    {r.count > 0 && <a href={map}>{t('new.openMap')}</a>}
                    <WatchLink href={watch} signInText={t('viewer.watchSignin')} item={r.jellyfinId} playTitle={r.title} playChildren={t('hub.home3.play')}>{t('new.watch')}</WatchLink>
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
