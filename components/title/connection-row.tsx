/**
 * One "How it connects" row (TITLE-PAGE.md "Connection row", ruling 5 and 7): shelf tile, poster 56x84, the
 * other title and year, the relation label (rel.<type>[.<kind>].<dir>, no colour dot), the short reason
 * (1 line from 768, 2 below), a chevron. The whole row links to the other title's page. Server component.
 */
import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight, Film, Tv } from 'lucide-react';
import { relLabel, type Lang } from '@/lib/i18n';
import { posterUrl } from '@/lib/jellyfin';
import type { ConnectionRow as Row, SagaStrip, TitleType } from '@/lib/title-page-types';

/** the watch order opened at this title (plain module so server components can call it too) */
export function sagaHref(saga: Pick<SagaStrip, 'id'>, type: TitleType, tmdbId: number) {
  return `/explore/order/${encodeURIComponent(saga.id)}?film=${type}:${tmdbId}`;
}

export function ConnectionRow({ row, lang, jellyfinUrl }: { row: Row; lang: Lang; jellyfinUrl: string }) {
  const name = row.year ? `${row.title} (${row.year})` : row.title;
  return (
    <li>
      <Link href={`/title/${row.type}/${row.tmdbId}`} className="tp-conn">
        <TitlePoster type={row.type} jellyfinId={row.jellyfinId} jellyfinUrl={jellyfinUrl} width={56} height={84} className="tp-conn-poster" />
        <span className="tp-conn-body">
          <span className="tp-conn-title">{name}</span>
          <span className="tp-conn-rel">{relLabel(lang, row.relationship, row.direction, row.kind)}</span>
          {row.reason && <span className="tp-conn-reason">{row.reason}</span>}
        </span>
        <ChevronRight className="tp-conn-chev" aria-hidden="true" />
      </Link>
    </li>
  );
}

/**
 * One connection as the poster pair (SITEWIDE-DIRECTION §6.2, used when a title has 1 or 2): this title's poster
 * behind, the other's in front, then the relationship (dot in its colour + label), the other title and the short
 * reason. The whole block links to the other title's page, like a row. Server component.
 */
export function ConnectionPair({
  row,
  here,
  lang,
  jellyfinUrl,
}: {
  row: Row;
  here: { type: TitleType; jellyfinId: string | null; title: string; year: number | null };
  lang: Lang;
  jellyfinUrl: string;
}) {
  const name = row.year ? `${row.title} (${row.year})` : row.title;
  return (
    <li>
      <Link href={`/title/${row.type}/${row.tmdbId}`} className="tp-pair" data-rel={row.relationship}>
        <span className="tp-pair-art" aria-hidden="true">
          <TitlePoster type={here.type} jellyfinId={here.jellyfinId} jellyfinUrl={jellyfinUrl} width={120} height={180} className="tp-pair-back" />
          <TitlePoster type={row.type} jellyfinId={row.jellyfinId} jellyfinUrl={jellyfinUrl} width={100} height={150} className="tp-pair-front" />
        </span>
        <span className="tp-pair-body">
          <span className="tp-pair-rel">
            <span className="tp-pair-dot" aria-hidden="true" />
            {relLabel(lang, row.relationship, row.direction, row.kind)}
          </span>
          <span className="tp-pair-title">{name}</span>
          {row.reason && <span className="tp-pair-reason">{row.reason}</span>}
        </span>
      </Link>
    </li>
  );
}

/**
 * A poster from Jellyfin when the title is in the library. Otherwise the same quiet slot as the hero (Dimas MF1,
 * QA L1): surface fill, radius 8, one muted Film / Tv icon sized to the slot, no text (the caption names it).
 * `type` null (a watch-order entry that is not on Surflix) draws the Film icon.
 */
export function TitlePoster({
  type,
  jellyfinId,
  jellyfinUrl,
  width,
  height,
  className,
}: {
  type: TitleType | null;
  jellyfinId: string | null;
  jellyfinUrl: string;
  width: number;
  height: number;
  className?: string;
}) {
  if (jellyfinId && jellyfinUrl) {
    return (
      <Image
        src={posterUrl(jellyfinId, jellyfinUrl, width * 2)}
        alt=""
        width={width}
        height={height}
        sizes={`${width}px`}
        unoptimized
        className={`tp-poster ${className ?? ''}`}
      />
    );
  }
  const Icon = type === 'tv' ? Tv : Film;
  return (
    <span className={`tp-poster tp-poster--empty ${className ?? ''}`} style={{ width, height }} aria-hidden="true">
      <Icon className="tp-poster-icon" />
    </span>
  );
}
