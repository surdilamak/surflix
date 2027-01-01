/**
 * Home v3 (IA v3, ONE_DOMAIN only): ONE page at `/` for both states (IA-V3 §3, §7 rule 4).
 *
 * Signed out (Figma 127:5367 / 128:5037): the landing content re-pointed. Hero with "Open catalog"
 * (Secondary) and Get access (text), the admin line, a 3×2 poster board; three doors in the order
 * Catalog, Explore (with its three links, F2), Watch ("Account needed", opens Get access); New on
 * Surflix; the figures; the band (Get access Secondary + Sign in text). The bar's Sign in is the page's
 * one accent (126:9). No spotlight here (Dimas M6: the Explore door is the spotlight).
 *
 * Signed in (129:588 / 129:2370 / 129:598): the greeting line; Ready to watch (1 = the hero, 2+ = the hero
 * for the newest plus a short rail with See all → /me/requests?status=ready, F9); Your requests in
 * progress; Watch later (only with items); the empty-state line when there are no requests and nothing
 * saved (F19); Watch on your devices (DevicesCard, 179:9667); New on Surflix, Trending; the connection
 * spotlight. No Coming soon row (IA-V3 §10.9 item 2): it lives on as a Catalog sort.
 *
 * Which state: the viewer session (client). While it loads, the server's cookie hint picks the layout, so
 * the first paint is the right page in the common case. Personal rows are fetched on the client, so the
 * signed-out page needs nothing personal from the server.
 *
 * Both `/` routes render this (app/(guest)/page.tsx and app/landing/page.tsx under the flag), so it does
 * not matter which one the middleware picks. Every title tile is a real link to `/title/{type}/{id}`; a
 * plain left-click opens the quick-look instead. `/?open=` is redirected to the title page by the
 * middleware (site-paths), so OpenParamV3 here only catches a client-side `?open=` that skipped it.
 * Styles: landing-v2.css (lp2-*, signed-out content inside .lp-root), request.css (rq2-*), home-v3.css (rq3-*).
 */
'use client';

import dynamic from 'next/dynamic';
import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Lock, X } from 'lucide-react';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';
import type { LandingFilm, LandingV2Data } from '@/lib/landing-data';
import { posterUrl } from '@/lib/jellyfin';
import { getYear } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { ADMIN_EMAIL } from '@/components/connections/get-access';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { markReadySeen } from '@/lib/hooks/use-account-summary';
import { IN_FLIGHT_STATUSES, progressOf, useMyRequests, watchHrefFor, type MyRequest } from '@/lib/hooks/use-my-requests';
import { PosterCard } from '@/components/ui/poster-card';
import { DetailModal } from '@/components/ui/detail-modal';
import { RequestFormModal } from '@/components/ui/request-form-modal';
import { RemarkFormModal } from '@/components/ui/remark-form-modal';
import { Toast } from '@/components/ui/toast';
import { GetAccessButton } from '@/components/get-access-dialog';
import { RequestCard } from '@/components/guest/me/request-card';
import { toMediaItem, type BrowseItem } from '@/components/guest/browse-view';
import { DevicesCard } from './devices-card';
import { FeatureCard } from './feature-card';
import { SectionHeader } from './section-header';
import { InlineError, RailSkeleton, useLate, useRail, type Rail } from './home-view';
import { OpenParamV3, fetchTitleItem } from './open-param';
// loaded only when rendered (flag on): flag off ships no new JS and its page markup stays as it was. SSR stays on.
const LandingCinema = dynamic(() => import('@/components/landing-cinema/landing-cinema').then((m) => m.LandingCinema));
import type { CinemaData } from '@/lib/landing-cinema';
import '@/app/landing/landing.css';
import '@/app/landing/landing-v2.css';
import './home-v3.css';

/** The day ONE_DOMAIN is switched on for everyone (YYYY-MM-DD); empty = not yet, so the note shows. */
export const ONE_DOMAIN_SWITCH_DATE = '2026-12-30';
const MOVED_DAYS = 14;
const MOVED_KEY = 'surflix_moved_note_v3';
const READY_DAYS = 14;
const DAY = 86_400_000;

const REL_KEY: Record<string, string> = {
  homage: 'lp.rel.homage',
  inspired: 'lp.rel.inspired',
  visual: 'lp.rel.visual',
  remake: 'lp.rel.remake',
};

type Opener = (item: JellyseerrMediaItem) => void;

/** The title page (stage 3). Tiles link here; a plain click still opens the quick-look (TITLE-PAGE-PLAN §1.5). */
const titleHref = (type: 'movie' | 'tv', id: number) => `/title/${type}/${id}`;
const OpenCtx = createContext<Opener>(() => {});

interface FollowItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string | null;
  notifiedAt: string | null;
  state: string;
  jellyfinId?: string | null;
}

interface ReadyTitle {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: string;
  posterPath: string | null;
  backdropPath: string | null;
  jellyfinId: string | null;
  at: number;
  requestId?: string;
}

interface LaterItem {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: number | null;
  jellyfinId: string | null;
}

/* ─────────────────────────────────────────────────────────────────────────────────────────────── */

/**
 * `cine`: the cinematic landing's data (landing-cinematic M6). `undefined` = the flag is off and the signed-out Home
 * is today's SignedOut, unchanged; `null` = the flag is on but the data failed (plain-room hero, no posters).
 */
export function HomeV3({
  data,
  posterBase,
  hint,
  cine,
}: {
  data: LandingV2Data | null;
  posterBase: string;
  hint: 'in' | 'out';
  cine?: CinemaData | null;
}) {
  const { t } = useLang();
  const viewer = useViewer();
  const mine = useMyRequests();
  const show = viewer.status === 'loading' ? hint : viewer.status;
  const cinematic = cine !== undefined && show !== 'in';

  const [selected, setSelected] = useState<JellyseerrMediaItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [remarkOpen, setRemarkOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null);

  const openItem = useCallback<Opener>((item) => {
    setSelected(item);
    setDetailOpen(true);
  }, []);

  const openFromLink = useCallback(
    async (type: 'movie' | 'tv', id: number, request: boolean) => {
      const got = await fetchTitleItem(type, id);
      if (!got) return setToast({ message: t('hub.open.error'), variant: 'error' });
      setSelected(got.item);
      // back from "Sign in to request" (F3): straight to the form, unless the title cannot be requested
      if (request && !got.houseRuleBlocked) setRequestOpen(true);
      else setDetailOpen(true);
    },
    [t]
  );

  return (
    <OpenCtx.Provider value={openItem}>
      <div className="rq3-home">
        {show === 'in' && <h1 className="sr-only">{t('pb.nav.home')}</h1>}
        {/* same child positions as before the cinematic landing, so flag off renders (and numbers useId) as it did */}
        {cinematic ? null : <MovedNote signedIn={show === 'in'} />}
        {show === 'in' ? (
          <SignedIn data={data} posterBase={posterBase} />
        ) : cinematic ? (
          // no "Menus moved" note here (Kirana, A1 F6): the cinematic landing is for new visitors and the flip lands
          // inside the note's window; it also shifted the value band once it mounted (CLS, A1 F5)
          <LandingCinema data={cine ?? null} posterBase={posterBase} />
        ) : (
          <SignedOut data={data} posterBase={posterBase} />
        )}
      </div>

      <Suspense fallback={null}>
        <OpenParamV3 onOpen={openFromLink} signedIn={viewer.status === 'in'} known={viewer.status !== 'loading'} />
      </Suspense>
      <DetailModal
        item={selected}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        onRequest={(item) => {
          setSelected(item);
          setDetailOpen(false);
          setRequestOpen(true);
        }}
        onRequestImprovement={(item) => {
          setSelected(item);
          setDetailOpen(false);
          setRemarkOpen(true);
        }}
      />
      <RequestFormModal item={selected} open={requestOpen} onClose={() => setRequestOpen(false)} successMode="inline" onSuccess={() => mine.refresh()} />
      <RemarkFormModal
        item={selected}
        open={remarkOpen}
        onClose={() => setRemarkOpen(false)}
        onSuccess={() => {
          setRemarkOpen(false);
          setToast({ message: t('hub.toast.noteSent'), variant: 'success' });
        }}
      />
      <Toast message={toast?.message || ''} variant={toast?.variant} open={!!toast} onClose={() => setToast(null)} />
    </OpenCtx.Provider>
  );
}

/** "Menus moved" for 14 days after the switch (IA-V3 §4, copy deck §12); dismissible, per browser. */
function MovedNote({ signedIn }: { signedIn: boolean }) {
  const { t } = useLang();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const start = ONE_DOMAIN_SWITCH_DATE ? Date.parse(ONE_DOMAIN_SWITCH_DATE) : NaN;
    const inWindow = Number.isNaN(start) || Date.now() < start + MOVED_DAYS * DAY;
    let hidden = false;
    try {
      hidden = localStorage.getItem(MOVED_KEY) === '1';
    } catch {}
    setShow(inWindow && !hidden);
  }, []);
  if (!show) return null;
  return (
    <div className="rq-wrap rq3-moved-wrap">
      <div className="rq2-moved">
        <p className="rq2-small">
          {signedIn ? (
            <>
              <span className="rq3-wide-only">{t('hub.home3.moved.in.desktop')}</span>
              <span className="rq3-narrow-only">{t('hub.home3.moved.in.phone')}</span>
            </>
          ) : (
            t('hub.home3.moved.out')
          )}
        </p>
        <button
          type="button"
          className="rq2-moved-x"
          aria-label={t('hub.home2.movedHide')}
          onClick={() => {
            setShow(false);
            try {
              localStorage.setItem(MOVED_KEY, '1');
            } catch {}
          }}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* ── Shared pieces ──────────────────────────────────────────────────────────────────────────── */

function usePoster(posterBase: string) {
  const config = useAppConfig();
  const base = posterBase || config?.jellyfinUrl || '';
  return (jellyfinId: string | null | undefined, w = 342) => (jellyfinId && base ? posterUrl(jellyfinId, base, w) : '');
}

/** One poster rail item (PosterCard v2), with your own request marker. */
function RailPoster({ it, posterBase }: { it: BrowseItem; posterBase: string }) {
  const { t } = useLang();
  const open = useContext(OpenCtx);
  const mine = useMyRequests();
  const src = usePoster(posterBase);
  const own = mine.inFlight(it.mediaType, it.tmdbId);
  return (
    <div className="rq2-rail-item">
      <PosterCard
        variant="v2"
        item={toMediaItem(it)}
        posterSrc={it.jellyfinId ? src(it.jellyfinId) || null : undefined}
        marker={own ? 'progress' : 'none'}
        progress={own ? progressOf(own.status) : undefined}
        markerLabel={own ? t('hub.poster.yours', { status: t(`hub.status.${own.status}`) }) : undefined}
        requestHint={false}
        href={titleHref(it.mediaType, it.tmdbId)}
        onClick={() => open(toMediaItem(it))}
      />
    </div>
  );
}

function RailBody({ rail, empty, posterBase }: { rail: Rail & { retry: () => void }; empty: string | null; posterBase: string }) {
  const late = useLate(rail.status === 'loading');
  if (rail.status === 'loading') return late ? <RailSkeleton /> : <div className="rq2-rail-hold" />;
  if (rail.status === 'error') return <InlineError onRetry={rail.retry} />;
  if (!rail.items.length) return empty ? <p className="rq2-small text-rq-muted">{empty}</p> : null;
  return (
    <div className="rq-posters rq-posters--row rq2-rail rq3-rail">
      {rail.items.map((it) => (
        <RailPoster key={`${it.mediaType}:${it.tmdbId}`} it={it} posterBase={posterBase} />
      ))}
    </div>
  );
}

function NewRail({ posterBase, greet }: { posterBase: string; greet?: string | null }) {
  const { t } = useLang();
  const rail = useRail('/api/browse?scope=on&sort=added&limit=14');
  return (
    <section aria-labelledby="rq3-h-new">
      <SectionHeader id="rq3-h-new" title={t('hub.home2.new')} greeting={greet} seeAll={{ href: '/catalog?sort=added', label: t('hub.sec.seeAll') }} />
      <RailBody rail={rail} empty={t('hub.home2.newEmpty')} posterBase={posterBase} />
    </section>
  );
}

/* ── Signed out ─────────────────────────────────────────────────────────────────────────────── */

function LpPoster({ f, src, eager, decorative }: { f: LandingFilm; src: string; eager?: boolean; decorative?: boolean }) {
  const { t } = useLang();
  return (
    <span className="lp2-poster" aria-hidden={decorative || undefined}>
      {src ? (
        // Jellyfin images come from the media host (not configured for next/image on this page, as on the
        // landing); width/height + CSS aspect-ratio reserve the box, so nothing shifts.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={300} height={450} alt={decorative ? '' : t('lp.poster', { title: f.title })} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      ) : (
        <span className="lp2-poster-missing">{f.title}</span>
      )}
    </span>
  );
}

function SignedOut({ data, posterBase }: { data: LandingV2Data | null; posterBase: string }) {
  const { t, lang } = useLang();
  const viewer = useViewer();
  const src = usePoster(posterBase);
  const fmt = (n: number) => n.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US');
  const stats = data?.stats;
  const numbers: Array<{ n: string; label: string }> = stats
    ? [
        { n: fmt(stats.movies), label: t('lp.stats.films') },
        { n: fmt(stats.series), label: t('lp.stats.series') },
        ...(stats.mapped != null ? [{ n: fmt(stats.mapped), label: t('lp.stats.mapped') }] : []),
      ]
    : [];
  const pair = data?.pair ?? null;

  return (
    <div className="lp-root rq3-out">
      <div className="lp2">
        {/* ── Hero: the bar's Sign in is the one accent, so both actions here are quiet (126:9) ── */}
        <section className="lp2-wrap lp2-hero" aria-labelledby="rq3-h1">
          <div className="lp2-hero-copy">
            <h1 id="rq3-h1" className="lp2-h1">{t('hub.home3.h1')}</h1>
            <p className="lp2-lead">{t('hub.home3.lead')}</p>
            <div className="lp2-actions">
              <Link className="lp2-btn lp2-btn--secondary" href="/catalog">
                {t('hub.home3.cta.catalog')}
              </Link>
              <GetAccessButton className="lp2-btn lp2-btn--text" />
            </div>
            <p className="lp2-note">{t('lp2.note', { email: ADMIN_EMAIL })}</p>
          </div>
          {data && data.hero.length >= 3 && (
            <ul className="lp2-board" aria-label={t('lp2.board')}>
              {data.hero.slice(0, 6).map((f) => (
                <li key={`${f.mediaType}${f.tmdbId}`}>
                  <LpPoster f={f} src={src(f.jellyfinId, 400)} eager />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ── Three doors: Catalog, Explore (+ its three parts, F2), Watch (Account needed) ── */}
        <section className="lp2-wrap lp2-section rq3-doors-sec" aria-labelledby="rq3-doors-h">
          <h2 id="rq3-doors-h" className="lp2-h2">{t('lp2.doors.h')}</h2>
          <p className="lp2-sub">{t('hub.home3.doors.sub')}</p>
          <ul className="lp2-doors">
            <li className="lp2-doorcard">
              <div className="lp2-door-art lp2-door-art--row" aria-hidden="true">
                {(data?.browse ?? []).slice(0, 4).map((f) => (
                  <LpPoster key={`${f.mediaType}${f.tmdbId}`} f={f} src={src(f.jellyfinId, 240)} decorative />
                ))}
              </div>
              <h3 className="lp2-h3">
                <Link className="lp2-stretch" href="/catalog">
                  {t('hub.home3.door.catalog.name')}
                </Link>
              </h3>
              <p className="lp2-body lp2-muted">{t('hub.home3.door.catalog.line')}</p>
            </li>
            <li className="lp2-doorcard">
              {pair && (
                <figure className="lp2-door-art lp2-window">
                  <LpPoster f={pair.from} src={src(pair.from.jellyfinId, 240)} decorative />
                  <figcaption className="lp2-window-rel" data-rel={pair.relationship}>
                    <span className="lp2-window-line" aria-hidden="true" />
                    <span className="lp2-window-word">
                      <span className="lp2-dot" aria-hidden="true" />
                      {t(REL_KEY[pair.relationship] ?? 'lp.rel.visual')}
                    </span>
                    <span className="lp2-sr">{`${pair.from.title} → ${pair.to.title}`}</span>
                  </figcaption>
                  <LpPoster f={pair.to} src={src(pair.to.jellyfinId, 240)} decorative />
                </figure>
              )}
              <h3 className="lp2-h3">
                <Link className="lp2-stretch" href="/explore">
                  {t('hub.home3.door.explore.name')}
                </Link>
              </h3>
              <p className="lp2-body lp2-muted">{t('hub.home3.door.explore.line')}</p>
              <nav className="rq3-door-links" aria-label={t('hub.home3.door.explore.name')}>
                <Link href="/explore/connections">{t('hub.explore.connections.name')}</Link>
                <Link href="/explore/order">{t('hub.explore.order.name')}</Link>
                <Link href="/explore/galaxy">{t('hub.explore.galaxy.name')}</Link>
              </nav>
            </li>
            <li className="lp2-doorcard">
              <div className="lp2-door-art lp2-door-art--row" aria-hidden="true">
                {(data?.watch ?? []).slice(0, 4).map((f) => (
                  <LpPoster key={`${f.mediaType}${f.tmdbId}`} f={f} src={src(f.jellyfinId, 240)} decorative />
                ))}
              </div>
              <h3 className="lp2-h3 rq3-door-h">
                {/* signed out, the Watch door explains the lock instead of leading to a sign-in wall */}
                <GetAccessButton className="lp2-stretch rq3-door-btn">{t('hub.home3.door.watch.name')}</GetAccessButton>
                <span className="rq3-chip">
                  <Lock aria-hidden="true" />
                  {t('hub.home3.door.watch.chip')}
                </span>
              </h3>
              <p className="lp2-body lp2-muted">{t('hub.home3.door.watch.line')}</p>
            </li>
          </ul>
        </section>

        {/* ── New on Surflix ── */}
        <div className="lp2-wrap lp2-section rq3-out-rail">
          <NewRail posterBase={posterBase} />
        </div>

        {/* ── Figures ── */}
        {numbers.length > 0 && (
          <section className="lp2-wrap rq3-figures" aria-label={t('lp2.numbers')}>
            <ul className="lp2-numbers">
              {numbers.map((x) => (
                <li key={x.label} className="lp2-num">
                  <span className="lp2-fig">{x.n}</span>
                  <span className="lp2-small lp2-muted">{x.label}</span>
                </li>
              ))}
              <li className="lp2-num lp2-num--text">
                <span className="lp2-num-h">{t('lp2.noAds')}</span>
                <span className="lp2-small lp2-muted lp2-wide-only">{t('lp2.noAdsSub')}</span>
              </li>
            </ul>
          </section>
        )}

        {/* ── Band: Get access Secondary, Sign in text (the bar keeps the accent) ── */}
        <div className="lp2-wrap lp2-section">
          <section className="lp2-band" aria-labelledby="rq3-band-h">
            <div className="lp2-band-copy">
              <h2 id="rq3-band-h" className="lp2-h3">{t('hub.home3.band.title')}</h2>
              <p className="lp2-body lp2-muted">{t('hub.home3.band.line')}</p>
            </div>
            <div className="lp2-band-actions">
              <GetAccessButton className="lp2-btn lp2-btn--secondary lp2-btn--wide" />
              <button type="button" className="lp2-btn lp2-btn--text" onClick={() => viewer.openLogin()}>
                {t('hub.nav.signIn')}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ── Signed in ──────────────────────────────────────────────────────────────────────────────── */

function SignedIn({ data, posterBase }: { data: LandingV2Data | null; posterBase: string }) {
  const { t, lang } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();
  const mine = useMyRequests();
  const open = useContext(OpenCtx);
  const src = usePoster(posterBase);
  const signedIn = viewer.status === 'in';

  const [hour, setHour] = useState<number | null>(null);
  useEffect(() => setHour(new Date().getHours()), []);
  const first = viewer.name?.split(' ')[0] || null;
  const greeting =
    first && hour !== null
      ? t(hour < 12 ? 'hub.home2.greet.morning' : hour < 18 ? 'hub.home2.greet.afternoon' : 'hub.home2.greet.evening', { name: first })
      : null;

  // follows that pinged "ready" also count as Ready to watch
  const [follows, setFollows] = useState<{ status: 'loading' | 'ready'; items: FollowItem[] }>({ status: 'loading', items: [] });
  useEffect(() => {
    if (!signedIn) return;
    fetch('/api/follow', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d: { items?: FollowItem[] } = await r.json();
        setFollows({ status: 'ready', items: d.items ?? [] });
      })
      .catch(() => setFollows({ status: 'ready', items: [] }));
  }, [signedIn]);

  // Watch later (Jellyfin playlist); a failure only hides the row
  const [later, setLater] = useState<{ status: 'loading' | 'ready'; items: LaterItem[] }>({ status: 'loading', items: [] });
  useEffect(() => {
    if (!signedIn) return;
    fetch('/api/viewer/later', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d: { items?: LaterItem[] } = await r.json();
        setLater({ status: 'ready', items: d.items ?? [] });
      })
      .catch(() => setLater({ status: 'ready', items: [] }));
  }, [signedIn]);

  const ready = useMemo<ReadyTitle[]>(() => {
    const since = Date.now() - READY_DAYS * DAY;
    const list: ReadyTitle[] = [];
    for (const r of mine.requests) {
      const at = r.availableAt ? Date.parse(r.availableAt) : NaN;
      if (r.status !== 'AVAILABLE' || !r.tmdbId || Number.isNaN(at) || at < since) continue;
      list.push({
        tmdbId: r.tmdbId,
        mediaType: r.mediaType,
        title: r.title,
        year: getYear(r.releaseDate ?? undefined),
        posterPath: r.posterPath ?? null,
        backdropPath: r.backdropPath ?? null,
        jellyfinId: r.jellyfinId ?? null,
        at,
        requestId: r.id,
      });
    }
    for (const f of follows.items) {
      const at = f.notifiedAt ? Date.parse(f.notifiedAt) : NaN;
      if (f.state !== 'ready' || Number.isNaN(at) || at < since) continue;
      if (list.some((x) => x.tmdbId === f.tmdbId && x.mediaType === f.mediaType)) continue;
      list.push({ tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title, year: '', posterPath: f.posterPath, backdropPath: null, jellyfinId: f.jellyfinId ?? null, at });
    }
    return list.sort((a, b) => b.at - a.at);
  }, [mine.requests, follows.items]);
  const hero = ready[0] ?? null;

  // the hero needs a backdrop and a year: ask /api/detail once when the row has none
  const [extra, setExtra] = useState<{ key: string; backdropPath: string | null; year: string } | null>(null);
  const heroKey = hero ? `${hero.mediaType}:${hero.tmdbId}` : '';
  useEffect(() => {
    if (!hero || (hero.backdropPath && hero.year) || extra?.key === heroKey) return;
    let live = true;
    fetch(`/api/detail?type=${hero.mediaType}&id=${hero.tmdbId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && setExtra({ key: heroKey, backdropPath: d?.backdropPath ?? null, year: getYear(d?.releaseDate) }))
      .catch(() => live && setExtra({ key: heroKey, backdropPath: null, year: '' }));
    return () => {
      live = false;
    };
  }, [heroKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const fx = extra?.key === heroKey ? extra : null;

  const readyIds = new Set(ready.map((r) => r.requestId).filter(Boolean));
  const yours = mine.requests.filter((r) => IN_FLIGHT_STATUSES.has(r.status) && !readyIds.has(r.id));
  const topLoading = !signedIn || mine.state === 'idle' || mine.state === 'loading' || follows.status === 'loading';
  const topLate = useLate(topLoading);
  const nothingPersonal = !topLoading && mine.state !== 'error' && ready.length === 0 && yours.length === 0 && later.status === 'ready' && later.items.length === 0;

  const trending = useRail('/api/browse?scope=all&sort=trending&limit=14');

  const typeWord = (mt: string) => (mt === 'tv' ? t('hub.poster.series') : t('hub.poster.movie'));
  const asItem = (r: { tmdbId: number; mediaType: 'movie' | 'tv'; title: string; year?: string | number | null; posterPath?: string | null; jellyfinId?: string | null }) =>
    toMediaItem({
      tmdbId: r.tmdbId,
      mediaType: r.mediaType,
      title: r.title,
      year: r.year ? Number(r.year) : null,
      posterPath: r.posterPath ?? null,
      jellyfinId: r.jellyfinId ?? null,
      onSurflix: true,
      partly: false,
    });

  const sections: Array<{ key: string; node: (greet: string | null) => React.ReactNode }> = [];

  if (topLoading) {
    if (topLate) sections.push({ key: 'wait', node: () => <div className="rq2-skel rq2-feature-skel" aria-hidden="true" /> });
  } else {
    if (hero) {
      const year = hero.year || fx?.year || '';
      sections.push({
        key: 'ready',
        node: (greet) => (
          <section aria-labelledby="rq3-h-ready">
            <SectionHeader
              id="rq3-h-ready"
              title={t('hub.home3.ready')}
              greeting={greet}
              seeAll={ready.length > 1 ? { href: '/me/requests?status=ready', label: t('hub.sec.seeAll') } : undefined}
            />
            <FeatureCard
              title={hero.title}
              meta={[year, typeWord(hero.mediaType)].filter(Boolean).join(' · ')}
              backdropPath={hero.backdropPath ?? fx?.backdropPath ?? null}
              posterPath={hero.posterPath}
              watchHref={watchHrefFor(hero.jellyfinId, config)}
              watchLabel={t('hub.home3.play')}
              watchAria={t('hub.home3.play.aria', { title: hero.title })}
              onWatch={() => markReadySeen({ tmdbId: hero.tmdbId, mediaType: hero.mediaType })}
              onDetails={() => open(asItem({ ...hero, year }))}
            />
            {ready.length > 1 && (
              <div className="rq-posters rq-posters--row rq2-rail rq3-rail rq3-ready-rail">
                {ready.slice(1, 7).map((r) => (
                  <div key={`${r.mediaType}:${r.tmdbId}`} className="rq2-rail-item">
                    <PosterCard
                      variant="v2"
                      item={asItem(r)}
                      posterSrc={r.jellyfinId ? src(r.jellyfinId) || null : undefined}
                      marker="none"
                      href={titleHref(r.mediaType, r.tmdbId)}
                      onClick={() => open(asItem(r))}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        ),
      });
    }
    if (mine.state === 'error') {
      sections.push({
        key: 'yours-error',
        node: (greet) => (
          <section aria-labelledby="rq3-h-yours">
            <SectionHeader id="rq3-h-yours" title={t('hub.home3.yours')} greeting={greet} />
            <InlineError onRetry={() => mine.refresh()} />
          </section>
        ),
      });
    } else if (yours.length > 0) {
      sections.push({
        key: 'yours',
        node: (greet) => (
          <section aria-labelledby="rq3-h-yours">
            <SectionHeader id="rq3-h-yours" title={t('hub.home3.yours')} greeting={greet} seeAll={{ href: '/me/requests', label: t('hub.sec.seeAll') }} />
            <div className="rq2-rstrip">
              {yours.map((r: MyRequest) => (
                <RequestCard key={r.id} request={r} watchHref={watchHrefFor(r.jellyfinId, config)} />
              ))}
            </div>
          </section>
        ),
      });
    }
    if (later.items.length > 0) {
      sections.push({
        key: 'later',
        node: (greet) => (
          <section aria-labelledby="rq3-h-later">
            <SectionHeader id="rq3-h-later" title={t('hub.me.section.later')} greeting={greet} seeAll={{ href: '/me/watch-later', label: t('hub.sec.seeAll') }} />
            <div className="rq-posters rq-posters--row rq2-rail rq3-rail">
              {later.items.map((it) => (
                <RailPoster
                  key={`${it.mediaType}:${it.tmdbId}`}
                  posterBase={posterBase}
                  it={{ tmdbId: it.tmdbId, mediaType: it.mediaType, title: it.title, year: it.year, posterPath: null, jellyfinId: it.jellyfinId, onSurflix: true, partly: false }}
                />
              ))}
            </div>
          </section>
        ),
      });
    }
    if (nothingPersonal) {
      sections.push({
        key: 'empty',
        node: (greet) => (
          <div className="rq3-empty">
            {greet && <p className="rq2-greet">{greet}</p>}
            <p className="rq2-small text-rq-muted">
              {t('hub.home3.empty.line')}{' '}
              <button type="button" className="rq2-textbtn" onClick={openBarSearch}>
                {t('hub.home3.empty.cta')}
              </button>
            </p>
          </div>
        ),
      });
    }
  }

  // the how-to sits under the personal rows and above browse (README v2 § Home changes); every signed-in
  // person sees it, since the code cannot tell a new account from a second TV
  sections.push({ key: 'devices', node: (greet) => <DevicesCard greeting={greet} /> });
  sections.push({ key: 'new', node: (greet) => <NewRail posterBase={posterBase} greet={greet} /> });
  if (!(trending.status === 'ready' && trending.items.length === 0)) {
    sections.push({
      key: 'trending',
      node: (greet) => (
        <section aria-labelledby="rq3-h-trending">
          <SectionHeader id="rq3-h-trending" title={t('hub.home3.trending')} greeting={greet} seeAll={{ href: '/catalog?scope=all&sort=trending', label: t('hub.sec.seeAll') }} />
          <RailBody rail={trending} empty={null} posterBase={posterBase} />
        </section>
      ),
    });
  }
  const pair = data?.pair ?? null;
  if (pair) {
    // QA M2: the heading is one short line built from the relationship type; the curated reason (often a
    // long, sourced sentence) is the body, clamped to two lines
    const reason = (lang === 'id' ? pair.reasonId || pair.reason : pair.reason || pair.reasonId) || null;
    const headline = t(`hub.home3.spot.h.${REL_KEY[pair.relationship] ? pair.relationship : 'visual'}`, { a: pair.from.title, b: pair.to.title });
    sections.push({
      key: 'spot',
      node: () => (
        <section className="rq3-spot" aria-labelledby="rq3-h-spot">
          <div className="rq3-spot-copy">
            <p className="rq2-small text-rq-muted">{t('hub.home3.spot.kicker')}</p>
            <h2 id="rq3-h-spot" className="rq2-heading">{headline}</h2>
            <p className={reason ? 'rq3-spot-body rq3-spot-body--clamp' : 'rq3-spot-body'}>{reason ?? t('hub.home3.spot.body', { title: pair.from.title })}</p>
            <Link className="rq-btn rq-btn-secondary rq3-spot-cta" href={`/explore/connections/${pair.from.mediaType}/${pair.from.tmdbId}`}>
              {t('hub.home3.spot.cta')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <figure className="rq3-spot-pair" aria-hidden="true">
            <SpotPoster f={pair.from} src={src(pair.from.jellyfinId, 300)} />
            <figcaption className="rq3-spot-rel" data-rel={pair.relationship}>
              <span className="rq3-spot-line" />
              <span className="rq3-spot-word">
                <span className="rq3-spot-dot" />
                {t(REL_KEY[pair.relationship] ?? 'lp.rel.visual')}
              </span>
            </figcaption>
            <SpotPoster f={pair.to} src={src(pair.to.jellyfinId, 300)} />
          </figure>
        </section>
      ),
    });
  }

  return (
    <div className="rq-wrap rq2-home rq3-in pb-16 pt-6 md:pt-10">
      <div className="rq2-home-body">
        {sections.map((s, i) => (
          <div key={s.key}>{s.node(i === 0 ? greeting : null)}</div>
        ))}
      </div>
    </div>
  );
}

function SpotPoster({ f, src }: { f: LandingFilm; src: string }) {
  return (
    <span className="rq3-spot-poster">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} width={200} height={300} alt="" loading="lazy" decoding="async" /> : <span>{f.title}</span>}
    </span>
  );
}

/** "Search titles" (F19): open the bar's search (the icon below 1024px, the field above). */
function openBarSearch() {
  const icon = document.querySelector<HTMLButtonElement>('.sb-bar .sb-search-icon');
  if (icon && icon.offsetParent !== null) {
    icon.click();
    setTimeout(() => document.querySelector<HTMLInputElement>('.sb-bar .sb-search input')?.focus(), 50);
    return;
  }
  document.querySelector<HTMLInputElement>('.sb-bar .sb-search input')?.focus();
}

