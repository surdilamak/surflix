/**
 * Title page sections under the hero (TITLE-PAGE.md "Sections", copy §16.2 and §17.9-17.10; frames 152-5132,
 * 152-5664, 153-5908, 162-6212). Server component: everything comes from the loader's `TitleDetails`.
 *
 *  - How it connects   top 3 approved connections (ConnectionRow), header link "See how it connects (n)" to
 *                      the map (/explore/connections/{type}/{id}); n is the total, not 3.
 *  - Watch order       H2 (ruling 6) + SagaStrip; header link "See the watch order".
 *  - Seasons           series only: "Season n" / "e episodes" rows with a chip when per-season status is
 *                      known, otherwise the one summary line. Season 0 is already left out by the loader.
 *  - Cast and crew     Director or Creators, Cast (first 8), Studio or Network; each row hides on its own.
 * Every section hides when it has nothing (never "No connections yet").
 *
 * Layout (SITEWIDE-DIRECTION §6.2, owner decision 3): one column on the room in the order connections, watch
 * order, seasons, cast; --space-block between sections, heads at 24. No tiles: connection rows, season rows and
 * the cast list sit on the room. With 1 or 2 connections they show as the poster pair (this title behind, the
 * other in front, the relationship dot and label), not as a lone row. Header links move under the content
 * below 768. Styles: title-sections.css.
 */
import Link from 'next/link';
import { translate, type Lang } from '@/lib/i18n';
import type { SeasonRow, TitleDetails } from '@/lib/title-page-types';
import { StatusChip, type TitleChipState } from './status-tile';
import { ConnectionPair, ConnectionRow, sagaHref } from './connection-row';
import { SagaStrip } from './saga-strip';
import './title-sections.css';

type SectionDetails = Pick<
  TitleDetails,
  | 'type'
  | 'tmdbId'
  | 'title'
  | 'year'
  | 'jellyfinId'
  | 'connections'
  | 'saga'
  | 'seasons'
  | 'seasonsCount'
  | 'episodesCount'
  | 'director'
  | 'creators'
  | 'cast'
  | 'studio'
  | 'network'
>;

const SEASON_CHIP: Record<NonNullable<SeasonRow['status']>, TitleChipState | null> = {
  ready: 'ready',
  partly: 'partly',
  busy: 'downloading',
  none: null,
};

function jellyfinBase(): string {
  return (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
}

function Section({
  id,
  title,
  link,
  children,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section className="tp-sec" aria-labelledby={id}>
      <div className="tp-sec-head">
        <h2 id={id} className="tp-sec-h">
          {title}
        </h2>
        {link && (
          <Link href={link.href} className="tp-sec-link tp-sec-link--head">
            {link.label}
          </Link>
        )}
      </div>
      {children}
      {link && (
        <Link href={link.href} className="tp-sec-link tp-sec-link--foot">
          {link.label}
        </Link>
      )}
    </section>
  );
}

export function TitleSections({ details, lang }: { details: SectionDetails; lang: Lang }) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const jf = jellyfinBase();
  const { type, tmdbId } = details;

  const connections =
    details.connections.top.length > 0 ? (
      <Section
        id="tp-sec-connects"
        title={t('hub.title.connects')}
        link={{ href: `/explore/connections/${type}/${tmdbId}`, label: t('hub.detail.connections', { n: details.connections.total }) }}
      >
        {details.connections.top.length <= 2 ? (
          <ul className="tp-pairs">
            {details.connections.top.map((row) => (
              <ConnectionPair
                key={`${row.type}-${row.tmdbId}-${row.relationship}-${row.direction}`}
                row={row}
                here={{ type, jellyfinId: details.jellyfinId, title: details.title, year: details.year }}
                lang={lang}
                jellyfinUrl={jf}
              />
            ))}
          </ul>
        ) : (
          <ul className="tp-conn-list">
            {details.connections.top.map((row) => (
              <ConnectionRow key={`${row.type}-${row.tmdbId}-${row.relationship}-${row.direction}`} row={row} lang={lang} jellyfinUrl={jf} />
            ))}
          </ul>
        )}
      </Section>
    ) : null;

  const order = details.saga ? (
    <Section id="tp-sec-order" title={t('hub.title.order.h')} link={{ href: sagaHref(details.saga, type, tmdbId), label: t('hub.title.saga.cta') }}>
      <SagaStrip saga={details.saga} lang={lang} type={type} tmdbId={tmdbId} jellyfinUrl={jf} />
    </Section>
  ) : null;

  let seasons: React.ReactNode = null;
  if (type === 'tv' && details.seasons && details.seasons.length > 0) {
    seasons = (
      <Section id="tp-sec-seasons" title={t('hub.detail.seasons')}>
        <ul className="tp-seasons">
          {details.seasons.map((s) => {
            const chip = s.status ? SEASON_CHIP[s.status] : null;
            return (
              <li key={s.number} className="tp-season">
                <span className="tp-season-body">
                  <span className="tp-season-name">{t('hub.title.season', { n: s.number })}</span>
                  {s.episodes !== null && (
                    <span className="tp-season-eps">{s.episodes === 1 ? t('hub.title.episode') : t('hub.title.episodes', { n: s.episodes })}</span>
                  )}
                </span>
                {chip && <StatusChip state={chip} />}
              </li>
            );
          })}
        </ul>
      </Section>
    );
  } else if (type === 'tv' && details.seasonsCount) {
    const n = details.seasonsCount;
    const m = details.episodesCount;
    seasons = (
      <Section id="tp-sec-seasons" title={t('hub.detail.seasons')}>
        <p className="tp-season tp-season--summary">
          {m ? t(n === 1 ? 'hub.detail.seasonValue' : 'hub.detail.seasonsValue', { n, m }) : t(n === 1 ? 'hub.title.seasonShort' : 'hub.title.seasonsShort', { n })}
        </p>
      </Section>
    );
  }

  const crew: { label: string; value: string }[] = [];
  if (type === 'movie' && details.director) crew.push({ label: t('hub.detail.director'), value: details.director });
  if (type === 'tv' && details.creators?.length) crew.push({ label: t('hub.detail.creators'), value: details.creators.join(', ') });
  if (type === 'tv' && !details.creators?.length && details.director) crew.push({ label: t('hub.detail.director'), value: details.director });
  if (details.cast.length) crew.push({ label: t('hub.detail.cast'), value: details.cast.slice(0, 8).join(', ') });
  if (type === 'tv' && details.network.length) crew.push({ label: t('hub.detail.network'), value: details.network.join(', ') });
  else if (details.studio.length) crew.push({ label: t('hub.detail.studio'), value: details.studio.join(', ') });

  const cast = crew.length ? (
    <Section id="tp-sec-cast" title={t('hub.title.cast')}>
      <dl className="tp-crew">
        {crew.map((r) => (
          <div key={r.label} className="tp-crew-row">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  ) : null;

  const hasMain = !!(connections || order);
  const hasSide = !!(seasons || cast);
  if (!hasMain && !hasSide) return null;

  return (
    <div className="tp-sections">
      {connections}
      {order}
      {seasons}
      {cast}
    </div>
  );
}
