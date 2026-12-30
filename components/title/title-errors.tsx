/**
 * Title page errors that need the browser (copy §16.4, Uli M2; frames 153-6142 and 162-7777).
 *  - TitleDown: the source is down and we do not know the title. Heading, body, Try again (Primary) and
 *    Back to the start (Text).
 *  - TitleRetry: the partial page's line in place of the synopsis, with Try again as a Text button.
 * Try again reloads the route as `?retry=1`: the page render then runs the loader with `{ retry: true }`, so a
 * cached failure is not served again, and DropRetryParam removes the parameter afterwards. (A server action
 * plus router.refresh() was tried first: the refreshed page still answered from the cached failure.)
 * While it runs the button reads `hub.title.loading` and is aria-disabled.
 * The 404 lives in app/(guest)/title/[type]/[id]/not-found.tsx (server).
 */
'use client';

import { useEffect, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLang } from '@/components/connections/lang-provider';
import type { TitleType } from '@/lib/title-page-types';
import { tpBtn } from './tp-btn';
import './status-tile.css';

function useRetry(type: TitleType, id: number) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const retry = () => start(() => router.replace(`/title/${type}/${id}?retry=1`, { scroll: false }));
  return { pending, retry };
}

/** after a "Try again" render: drop `?retry=1` from the address bar, so a reload or a shared link is clean */
export function DropRetryParam() {
  useEffect(() => {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('retry')) return;
    u.searchParams.delete('retry');
    window.history.replaceState(window.history.state, '', u.pathname + (u.search || '') + u.hash);
  }, []);
  return null;
}

function RetryButton({ type, id, kind }: { type: TitleType; id: number; kind: 'primary' | 'text' }) {
  const { t } = useLang();
  const { pending, retry } = useRetry(type, id);
  return (
    <button type="button" className={tpBtn(kind)} aria-disabled={pending || undefined} onClick={() => !pending && retry()}>
      {pending ? t('hub.title.loading') : t('hub.me.retry')}
    </button>
  );
}

export function TitleDown({ type, id }: { type: TitleType; id: number }) {
  const { t } = useLang();
  return (
    <div className="tp-page tp-page--error">
      <section className="tp-error" aria-labelledby="tp-error-h">
        <h1 id="tp-error-h" className="tp-error-h">
          {t('hub.title.down.title')}
        </h1>
        <p className="tp-error-body">{t('hub.title.down.body')}</p>
        <div className="tp-actions">
          <RetryButton type={type} id={id} kind="primary" />
          <Link href="/" className={tpBtn('text')}>
            {t('err.home')}
          </Link>
        </div>
      </section>
    </div>
  );
}

export function TitleRetry({ type, id }: { type: TitleType; id: number }) {
  const { t } = useLang();
  return (
    <div className="tp-partial">
      <p className="tp-synopsis">{t('hub.title.partial')}</p>
      <RetryButton type={type} id={id} kind="text" />
    </div>
  );
}
