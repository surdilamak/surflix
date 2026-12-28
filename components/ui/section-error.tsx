/**
 * SectionError: a compact "this part could not load" tile with a Retry button, for sections that
 * depend on Jellyseerr (search, discover, trending, upcoming). Used instead of an empty grid or a
 * "no results" message, so an outage never looks like "this title does not exist".
 */
'use client';

import { Icons } from './icons';
import { useLang } from '@/components/connections/lang-provider';

export function SectionError({ title, body, onRetry }: { title?: string; body?: string; onRetry: () => void }) {
  const { t } = useLang();
  return (
    <div role="status" className="rq-tile flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Icons.AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rq-accent" aria-hidden="true" />
        <div>
          <p className="rq-text font-medium text-white">{title ?? t('hub.unavailable.title')}</p>
          <p className="rq-small mt-0.5 text-rq-muted">{body ?? t('hub.unavailable.body')}</p>
        </div>
      </div>
      <button type="button" onClick={onRetry} className="rq-btn rq-btn-secondary shrink-0">
        <Icons.RefreshCw className="h-4 w-4" aria-hidden="true" />
        {t('hub.trending.retry')}
      </button>
    </div>
  );
}
