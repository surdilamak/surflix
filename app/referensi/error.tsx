/**
 * Error boundary for Reference. Before this, any client exception (e.g. a failed 3D renderer) replaced
 * the whole page with Next's white "Application error" screen. It renders inside the Reference layout,
 * so the portal bar, footer and language stay, and offers a retry plus a way back to the home page.
 */
'use client';

import { useEffect } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import { usePortal } from '@/lib/hooks/use-portal';

export default function ReferenceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useLang();
  const { portalPath } = usePortal();

  useEffect(() => {
    console.error('[Reference] page error', error);
  }, [error]);

  return (
    <main className="ref-error" role="alert">
      <h1 className="ref-display">{t('err.title')}</h1>
      <p>{t('err.body')}</p>
      <div className="ref-error-actions">
        <button type="button" className="ref-btn" onClick={() => reset()}>
          {t('err.retry')}
        </button>
        <a className="ref-btn ref-btn--secondary" href={portalPath('/') || '/'}>
          {t('err.home')}
        </a>
      </div>
    </main>
  );
}
