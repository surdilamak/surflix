/**
 * Deep link into the quick-look (IA v3): `?open=<movie|tv>:<tmdbId>` opens a title on Home or the Catalog,
 * and `&request=1` is the return path after "Sign in to request" (F3, spec card in 134:3574): once the
 * person is signed in, the request form opens for that title on the same URL, never on Home.
 */
'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';

/** The quick-look item for a title id, from GET /api/detail; null when it could not be loaded. */
export async function fetchTitleItem(type: 'movie' | 'tv', id: number): Promise<{ item: JellyseerrMediaItem; houseRuleBlocked: boolean } | null> {
  try {
    const res = await fetch(`/api/detail?type=${type}&id=${id}`);
    if (!res.ok) return null;
    const d = await res.json();
    const item = {
      id,
      mediaType: type,
      title: type === 'movie' ? d.title : undefined,
      name: type === 'tv' ? d.title : undefined,
      overview: d.overview,
      posterPath: d.posterPath,
      backdropPath: d.backdropPath,
      releaseDate: type === 'movie' ? d.releaseDate : undefined,
      firstAirDate: type === 'tv' ? d.releaseDate : undefined,
      voteAverage: d.voteAverage,
      mediaInfo: d.mediaInfo,
    } as JellyseerrMediaItem;
    return { item, houseRuleBlocked: d.houseRuleBlocked === true };
  } catch {
    return null;
  }
}

/**
 * Reads ?open=<movie|tv>:<id> (and &request=1) once per value and removes both from the URL. With
 * request=1 it waits until the session is known: signed in opens the form, signed out the quick-look.
 */
export function OpenParamV3({
  onOpen,
  signedIn,
  known,
}: {
  onOpen: (type: 'movie' | 'tv', id: number, request: boolean) => void;
  signedIn: boolean;
  known: boolean;
}) {
  const params = useSearchParams();
  const value = params.get('open');
  const wantsForm = params.get('request') === '1';
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!value) {
      handled.current = null;
      return;
    }
    if (handled.current === value || (wantsForm && !known)) return;
    handled.current = value;
    const m = /^(movie|tv):(\d+)$/.exec(value);
    const url = new URL(window.location.href);
    url.searchParams.delete('open');
    url.searchParams.delete('request');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (m) onOpen(m[1] as 'movie' | 'tv', Number(m[2]), wantsForm && signedIn);
  }, [value, wantsForm, known, signedIn, onOpen]);
  return null;
}

