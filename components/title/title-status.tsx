/**
 * The title page's status block dispatcher (TITLE-PAGE-PLAN.md §2 `TitleStatus`, M5).
 * Runs useTitleState once for the page and hands the result to the signed-out or signed-in block; while the
 * viewer is still loading it shows the checking state, so no button flashes first (copy §16.1).
 * The partial page passes only what our own data knows (no Jellyseerr status, date or house rule); the hook
 * then relies on GET /api/requests/open (`inLibrary` makes a library title Ready, so Play still works).
 */
'use client';

import { useMemo } from 'react';
import { useViewer } from '@/components/connections/viewer-provider';
import { useTitleState } from '@/lib/hooks/use-title-state';
import { StatusChecking, StatusSignedOut, type TitleStatusInput } from './status-signed-out';
import { itemOf, StatusSignedIn } from './status-signed-in';

export function TitleStatus({ details }: { details: TitleStatusInput }) {
  const viewer = useViewer();
  const { type, tmdbId, title, posterPath, releaseDate, jsStatus, houseRuleBlocked } = details;
  // stable identity across renders, so the hook's lookups run once per title
  const input = useMemo<TitleStatusInput>(
    () => ({ type, tmdbId, title, posterPath, releaseDate, jsStatus, houseRuleBlocked }),
    [type, tmdbId, title, posterPath, releaseDate, jsStatus, houseRuleBlocked],
  );
  const item = useMemo(() => itemOf(input), [input]);
  const ts = useTitleState(item, true);

  if (viewer.status === 'loading') return <StatusChecking />;
  return viewer.status === 'in' ? <StatusSignedIn details={input} ts={ts} /> : <StatusSignedOut details={input} ts={ts} />;
}
