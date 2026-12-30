/**
 * Watch order strip (TITLE-PAGE.md "Watch order", ruling 6, Uli m9): "Part of {saga} · n of m" with the saga
 * linked to the watch order at this title, then up to 5 posters 120x180, captioned "{n} · {title}" and the
 * year. The current poster has a 2px ink outline and its second line reads "You are here". The strip scrolls
 * sideways when it does not fit (390); the current poster is scrolled into view once, horizontally only.
 * Entries that are not on Surflix use the placeholder poster and are not links.
 * A client component only for that one scroll effect; everything else is static.
 */
'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { translate, type Lang } from '@/lib/i18n';
import type { SagaStrip as Saga, TitleType } from '@/lib/title-page-types';
import { sagaHref, TitlePoster } from './connection-row';

export function SagaStrip({
  saga,
  lang,
  type,
  tmdbId,
  jellyfinUrl,
}: {
  saga: Saga;
  lang: Lang;
  type: TitleType;
  tmdbId: number;
  jellyfinUrl: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const here = list?.querySelector<HTMLElement>('[data-here]');
    if (!list || !here || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft = Math.max(0, here.offsetLeft - list.offsetLeft - (list.clientWidth - here.offsetWidth) / 2);
  }, []);

  // "Part of {name} · {n} of {total}": the saga name is a link, so split the sentence around it
  const [before, after = ''] = translate(lang, 'hub.title.saga', { n: saga.position, total: saga.total }).split('{name}');

  return (
    <>
      <p className="tp-saga-line">
        {before}
        <Link href={sagaHref(saga, type, tmdbId)} className="tp-saga-name">
          {saga.name}
        </Link>
        {after}
      </p>
      <ol ref={listRef} className="tp-saga" aria-label={saga.name}>
        {saga.around.map((e) => {
          const cap = (
            <>
              <TitlePoster title={e.title} jellyfinId={e.jellyfinId} jellyfinUrl={jellyfinUrl} width={120} height={180} className="tp-saga-poster" />
              <span className="tp-saga-cap">
                {e.n} · {e.title}
              </span>
              <span className="tp-saga-sub">{e.here ? translate(lang, 'hub.title.order.here') : e.year}</span>
            </>
          );
          const key = `${e.n}-${e.title}`;
          return (
            <li key={key} className="tp-saga-item" data-here={e.here ? '' : undefined} aria-current={e.here ? 'true' : undefined}>
              {!e.here && e.type && e.tmdbId ? (
                <Link href={`/title/${e.type}/${e.tmdbId}`} className="tp-saga-link">
                  {cap}
                </Link>
              ) : (
                <span className="tp-saga-link">{cap}</span>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
