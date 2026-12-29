/**
 * My Surflix › Asked about (following): titles someone else requested that the visitor asked to be
 * notified about. Poster, state chip, "Stop notifying me" (DELETE /api/follow). Signed in only; signed
 * out shows one line and Sign in. States: loading · error + Retry · empty · list.
 * API: GET /api/follow (.planning/api/API-CONTRACT.md, IA stage 2).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { useOneDomain } from '@/components/one-domain-context';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { StatusChip, type GuestStatus } from '@/components/ui/status-chip';
import { tmdbImage } from '@/lib/utils';
import { MeSection } from './me-section';

interface FollowItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string | null;
  followedAt: string;
  notifiedAt: string | null;
  state: 'requested' | 'approved' | 'downloading' | 'partly' | 'ready' | 'closed';
}

const CHIP: Record<FollowItem['state'], GuestStatus> = {
  requested: 'PENDING_ADMIN',
  approved: 'APPROVED',
  downloading: 'PROCESSING',
  partly: 'PARTIALLY_AVAILABLE',
  ready: 'AVAILABLE',
  closed: 'NONE',
};

const FIRST = 12;

export function SignInLine({ text }: { text: string }) {
  const { t } = useLang();
  const viewer = useViewer();
  return (
    <div className="rq2-signin-line">
      <p className="rq2-small text-rq-muted">{text}</p>
      <button type="button" className="rq-btn rq-btn-secondary" onClick={() => viewer.openLogin('track')}>
        {t('hub.nav.signIn')}
      </button>
    </div>
  );
}

export function FollowingSection() {
  const { t } = useLang();
  const one = useOneDomain();
  const viewer = useViewer();
  const [items, setItems] = useState<FollowItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch('/api/follow', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const d: { items: FollowItem[] } = await r.json();
      setItems(d.items ?? []);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    if (viewer.status === 'in') load();
  }, [viewer.status, load]);

  async function stop(it: FollowItem) {
    const key = `${it.mediaType}:${it.tmdbId}`;
    setBusy(key);
    setFailed(null);
    try {
      const r = await fetch('/api/follow', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tmdbId: it.tmdbId, mediaType: it.mediaType }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setItems((prev) => prev.filter((p) => `${p.mediaType}:${p.tmdbId}` !== key));
    } catch {
      setFailed(key);
    } finally {
      setBusy(null);
    }
  }

  const shown = all ? items : items.slice(0, FIRST);

  return (
    <MeSection id="following" title={t(one ? 'hub.me.section.following3' : 'hub.me.section.following')} caption={viewer.status === 'in' ? t('hub.me.following.caption') : undefined}>
      {viewer.status === 'out' && <SignInLine text={t('hub.me.following.signIn')} />}
      {viewer.status === 'in' && state === 'loading' && <div className="rq2-skel h-24" aria-hidden="true" />}
      {viewer.status === 'in' && state === 'error' && (
        <div role="alert">
          <p className="rq2-empty-sentence">{t('hub.me.errorTitle')}</p>
          <button type="button" className="rq-btn rq-btn-secondary mt-4" onClick={load}>{t('hub.me.retry')}</button>
        </div>
      )}
      {viewer.status === 'in' && state === 'ready' && items.length === 0 && (
        <p className="rq2-small max-w-[560px] text-rq-muted">{t('hub.me.following.empty')}</p>
      )}
      {viewer.status === 'in' && state === 'ready' && items.length > 0 && (
        <>
          <ul className="rq2-mini-grid">
            {shown.map((it) => {
              const key = `${it.mediaType}:${it.tmdbId}`;
              const poster = tmdbImage(it.posterPath, 'w185');
              return (
                <li key={key} className="rq2-mini">
                  <span className="rq2-mini-thumb">
                    {poster ? <Image src={poster} alt="" fill sizes="64px" className="object-cover" /> : <span className="rq2-rcard-missing" aria-hidden="true" />}
                  </span>
                  <span className="rq2-mini-main">
                    <span className="rq2-rcard-title">{it.title}</span>
                    <StatusChip status={CHIP[it.state]} className="mt-2" />
                    <button
                      type="button"
                      className="rq2-textbtn rq2-textbtn--edge mt-2"
                      onClick={() => stop(it)}
                      disabled={busy === key}
                      aria-label={`${t('hub.follow.unfollow')}: ${it.title}`}
                    >
                      {busy === key ? t('hub.follow.busy') : t('hub.follow.unfollow')}
                    </button>
                    {failed === key && <span className="rq2-small rq2-problem-text" role="alert">{t('hub.follow.error')}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {items.length > shown.length && (
            <button type="button" className="rq2-textbtn rq2-textbtn--edge mt-4" onClick={() => setAll(true)}>
              {t('hub.me.showMore', { n: items.length - shown.length })}
            </button>
          )}
        </>
      )}
    </MeSection>
  );
}
