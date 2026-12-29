/**
 * My Surflix › Requests: the visitor's requests (account guestId, or this browser's when signed out),
 * from useMyRequests(), refreshed every 60s while the tab is visible. Long lists end in "Show {n} more".
 * States: loading (one skeleton after 300ms) · error (by-guest 500 → words + Retry) · empty
 * ("Nothing requested yet" + Browse) · list.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { useOneDomain } from '@/components/one-domain-context';
import { useLang } from '@/components/connections/lang-provider';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useMyRequests, watchHrefFor } from '@/lib/hooks/use-my-requests';
import { usePushStatus } from '@/lib/hooks/use-push-status';
import { EmptyState } from '@/components/ui/empty-state';
import { MeSection } from './me-section';
import { SignInLine } from './following-section';
import { useViewer } from '@/components/connections/viewer-provider';
import { RequestCard } from './request-card';

const FIRST = 8;
const POLL_MS = 60_000;

export function RequestsSection() {
  const { t } = useLang();
  const one = useOneDomain();
  const config = useAppConfig();
  const viewer = useViewer();
  const mine = useMyRequests();
  const push = usePushStatus();
  const [all, setAll] = useState(false);
  const [late, setLate] = useState(false);
  const firstSeen = useRef(new Map<string, string>());

  // poll while the tab is visible (useMyRequests itself refreshes on focus and after a request)
  const { refresh } = mine;
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const loading = mine.state === 'idle' || mine.state === 'loading';
  useEffect(() => {
    if (!loading) return setLate(false);
    const id = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(id);
  }, [loading]);

  // remember each request's status the first time this page saw it, to spot "turned ready just now"
  for (const r of mine.requests) if (!firstSeen.current.has(r.id)) firstSeen.current.set(r.id, r.status);

  const pushOff = push.status === 'default' || push.status === 'granted-no-push';
  const shown = all ? mine.requests : mine.requests.slice(0, FIRST);
  const rest = mine.requests.length - shown.length;

  return (
    <MeSection id="requests" title={t('hub.me.section.requests')}>
      {loading && late && (
        <div className="rq2-rgrid" aria-hidden="true">
          {[0, 1].map((i) => <div key={i} className="rq2-skel h-40" />)}
        </div>
      )}

      {mine.state === 'error' && (
        <div role="alert">
          <p className="rq2-empty-sentence">{t('hub.me.errorTitle')}</p>
          <button type="button" className="rq-btn rq-btn-secondary mt-4" onClick={() => mine.refresh()}>
            {t('hub.me.retry')}
          </button>
        </div>
      )}

      {/* signed out there is no requests state: requests belong to an account (IA-V3 §10.5, QA M1) */}
      {viewer.status === 'out' && <SignInLine text={t('hub.me.requests.signIn')} />}

      {viewer.status === 'in' && mine.state === 'ready' && mine.requests.length === 0 && (
        <EmptyState
          variant="v2"
          sentence={t('hub.me.requests.empty')}
          why={t('hub.me.requests.emptyWhy')}
          action={{ label: t(one ? 'hub.me.requests.emptyCta.v3' : 'hub.me.requests.emptyCta'), href: one ? '/catalog' : '/browse' }}
        />
      )}

      {mine.state === 'ready' && mine.requests.length > 0 && (
        <>
          <div className="rq2-rgrid">
            {shown.map((r) => (
              <RequestCard
                key={r.id}
                request={r}
                watchHref={watchHrefFor(r.jellyfinId, config)}
                justReady={r.status === 'AVAILABLE' && firstSeen.current.get(r.id) !== 'AVAILABLE'}
                onTurnOnPings={pushOff && mine.guestId ? () => push.enable(mine.guestId as string) : undefined}
              />
            ))}
          </div>
          {rest > 0 && (
            <button type="button" className="rq2-textbtn rq2-textbtn--edge mt-4" onClick={() => setAll(true)}>
              {t('hub.me.showMore', { n: rest })}
            </button>
          )}
        </>
      )}
    </MeSection>
  );
}
