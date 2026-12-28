/**
 * Error boundary for the Request Hub. Renders inside the guest layout (portal bar, footer and language
 * stay), in the Hub tile language, with a retry and a way home, instead of Next's white "Application error".
 */
'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Icons } from '@/components/ui/icons';
import { useLang } from '@/components/connections/lang-provider';

export default function HubError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLang();

  useEffect(() => {
    console.error('[Request Hub] page error', error);
  }, [error]);

  return (
    <div className="rq-wrap rq-narrow flex min-h-[60vh] flex-col items-center justify-center py-10 text-center" role="alert">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-rq bg-rq-surface">
        <Icons.AlertCircle className="h-6 w-6 text-rq-accent" aria-hidden="true" />
      </div>
      <h1 className="rq-h1">{t('err.title')}</h1>
      <p className="rq-text mt-2 max-w-md text-rq-muted">{t('err.body')}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => reset()} className="rq-btn rq-btn-primary">
          {t('err.retry')}
        </button>
        <Link href="/" className="rq-btn rq-btn-secondary">
          {t('err.home')}
        </Link>
      </div>
    </div>
  );
}
