/**
 * One accent per screen state (Arka QA m3, same rule as m6): while the visitor is signed out
 * (or the session is still loading) the bar's orange "Get access" is the accent, so an in-page
 * button that would otherwise be orange drops to the secondary style. Signed in, the bar has no
 * orange button and the page's own primary takes the accent back.
 */
'use client';

import { useViewerOptional } from '../viewer-provider';

/** true when the page may use its own orange button */
export function usePageAccent(): boolean {
  return useViewerOptional()?.status === 'in';
}

/** class for the page's main button: primary when signed in, secondary otherwise */
export function useMainBtn(extra = ''): string {
  const accent = usePageAccent();
  return `rx-btn rx-btn--main${accent ? ' rx-btn--primary' : ''}${extra ? ` ${extra}` : ''}`;
}
