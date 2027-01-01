/**
 * Admin Overview (/admin)
 *
 * What needs attention first (pending requests, connections awaiting review, downloads in progress), then
 * compact numbers, Reference map coverage, recent human-readable activity, and the most active guests.
 * ADMIN-DIRECTION §3.2 / rank 9: "needs you" tiles carry an orange dot and an ink action line, never an orange fill;
 * every number says what it counts; a failed /api/admin/stats shows an error with Try again, not an endless skeleton.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Icons } from '@/components/ui/icons';
import { useAdmin } from '@/components/admin/context';
import { LoadError, PageHead, Skeletons, type LoadFail } from '@/components/admin/ui';
import { ago } from '@/lib/admin-format';

interface Stats {
  summary: {
    totalRequests: number;
    pendingCount: number;
    availableCount: number;
    rejectedCount: number;
    totalGuests: number;
  };
  topRequesters: Array<{ name: string; email: string; requestCount: number }>;
  recentEvents: Array<{
    type: string;
    createdAt: string;
    title: string | null;
    guestName: string | null;
  }>;
}

interface LibStats {
  moviesCount: number;
  seriesCount: number;
  mappedCount: number;
}

const fmt = (n: number) => n.toLocaleString('en-US');

function humanise(type: string): string {
  const [area, ...rest] = type.split('.');
  const words = rest.join(' ').replace(/[_-]+/g, ' ').toLowerCase().trim();
  const head = area.charAt(0).toUpperCase() + area.slice(1);
  return words ? `${head}: ${words}` : head;
}

function describe(e: Stats['recentEvents'][number]): { text: string; icon: keyof typeof Icons; tone: string } {
  const who = e.guestName ?? 'A guest';
  const what = e.title ?? 'a title';
  switch (e.type) {
    case 'request.created':
      return { text: `${who} requested ${what}`, icon: 'Plus', tone: 'ink' };
    case 'request.approved':
      return { text: `${what} approved`, icon: 'Check', tone: 'green' };
    case 'request.rejected':
      return { text: `${what} rejected`, icon: 'X', tone: 'red' };
    case 'remark.created':
      return { text: `${who} left a note on ${what}`, icon: 'MessageSquare', tone: 'ink' };
    case 'admin.login':
      return { text: `${e.guestName ?? 'Admin'} signed in`, icon: 'User', tone: 'muted' };
    case 'jellyseerr.MEDIA_AVAILABLE':
      return { text: `${what} is now available`, icon: 'CheckCircle2', tone: 'green' };
    case 'jellyseerr.MEDIA_APPROVED':
    case 'jellyseerr.MEDIA_AUTO_APPROVED':
      return { text: `${what} approved in Jellyseerr`, icon: 'Check', tone: 'green' };
    case 'jellyseerr.MEDIA_DECLINED':
      return { text: `${what} declined in Jellyseerr`, icon: 'X', tone: 'red' };
    case 'jellyseerr.MEDIA_FAILED':
      return { text: `${what} failed in Jellyseerr`, icon: 'XCircle', tone: 'red' };
    case 'library.reconcile':
      return { text: 'Library check updated some requests', icon: 'RefreshCw', tone: 'muted' };
    case 'announcement.created':
      return { text: 'An announcement was drafted', icon: 'Info', tone: 'muted' };
    case 'announcement.published':
      return { text: 'An announcement was published', icon: 'Check', tone: 'green' };
    case 'announcement.unpublished':
      return { text: 'An announcement was unpublished', icon: 'X', tone: 'muted' };
    case 'announcement.updated':
      return { text: 'An announcement was edited', icon: 'Info', tone: 'muted' };
    case 'announcement.deleted':
      return { text: 'An announcement was deleted', icon: 'X', tone: 'muted' };
    case 'announcement.image':
      return { text: "An announcement's picture changed", icon: 'Info', tone: 'muted' };
    case 'connections.generated':
      return { text: 'New Reference connections were drafted', icon: 'Network', tone: 'muted' };
    default:
      // Never show a raw event key: "jellyseerr.MEDIA_PENDING" becomes "Jellyseerr: media pending"
      return { text: humanise(e.type), icon: 'Info', tone: 'muted' };
  }
}

export default function AdminOverviewPage() {
  const { api, counts } = useAdmin();
  const [stats, setStats] = useState<Stats | null>(null);
  const [fail, setFail] = useState<LoadFail | null>(null);
  const [lib, setLib] = useState<LibStats | null>(null);

  const load = useCallback(async () => {
    const [{ res, data }, libRes] = await Promise.all([
      api('/api/admin/stats'),
      fetch('/api/library-stats').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (res.ok) {
      setStats(data);
      setFail(null);
    } else if (res.status !== 401) {
      setFail({ status: res.status });
    }
    if (libRes) setLib(libRes);
  }, [api]);

  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 30000);
    return () => clearInterval(id);
  }, [load]);

  const head = (
    <PageHead title="Overview" sub="What needs you, and how the library is doing.">
      <Link href="/admin/settings#library" className="btn btn--secondary btn--sm">
        <Icons.RefreshCw aria-hidden="true" /> Library sync
      </Link>
    </PageHead>
  );

  const needs: Array<{ href: string; icon: keyof typeof Icons; label: string; n: number; waiting: string; clear: string }> = [
    { href: '/admin/requests', icon: 'Inbox', label: 'Requests waiting', n: counts.pendingRequests, waiting: 'Review', clear: 'All clear' },
    { href: '/admin/connections?tab=queue', icon: 'Network', label: 'Connections to review', n: counts.reviewQueue, waiting: 'Review', clear: 'Nothing in the queue' },
  ];

  return (
    <>
      {head}

      {/* Needs you: the counts come from the shell's 30 s poll, so they show even when the stats call fails */}
      <h2 className="ad-sr">Needs you</h2>
      <div className="ad-grid md:grid-cols-3">
        {needs.map((t) => {
          const Icon = Icons[t.icon];
          return (
            <Link key={t.href} href={t.href} className="ad-stat" data-needs={t.n > 0 ? '' : undefined}>
              <p className="ad-stat-label">
                {t.n > 0 && <span className="ad-needs-dot" aria-hidden="true" />}
                <Icon aria-hidden="true" /> {t.label}
              </p>
              <Icons.ArrowRight className="ad-stat-go" aria-hidden="true" />
              <p className="ad-num">{fmt(t.n)}</p>
              <p className="ad-stat-ctx">{t.n > 0 ? `${fmt(t.n)} waiting · ${t.waiting} →` : t.clear}</p>
            </Link>
          );
        })}
        <Link href="/admin/requests?view=history" className="ad-stat">
          <p className="ad-stat-label"><Icons.Download aria-hidden="true" /> In the download pipeline</p>
          <Icons.ArrowRight className="ad-stat-go" aria-hidden="true" />
          <p className="ad-num">{fmt(counts.downloading)}</p>
          <p className="ad-stat-ctx">Approved, queued or downloading now</p>
        </Link>
      </div>

      {fail && !stats ? (
        <div className="ad-section">
          <LoadError things="the overview" fail={fail} onRetry={load} />
        </div>
      ) : !stats ? (
        <div className="ad-section">
          <Skeletons n={2} h={112} label="Loading the overview" />
        </div>
      ) : (
        <OverviewBody stats={stats} lib={lib} />
      )}
    </>
  );
}

function OverviewBody({ stats, lib }: { stats: Stats; lib: LibStats | null }) {
  const { summary, topRequesters, recentEvents } = stats;
  const titles = lib ? lib.moviesCount + lib.seriesCount : 0;
  const mappedPct = lib && titles > 0 ? Math.round((100 * lib.mappedCount) / titles) : 0;

  return (
    <>
      {/* Numbers: all-time totals (the API counts no weeks yet), so each one says so */}
      <h2 className="ad-h2 ad-section-title">Requests, all time</h2>
      <div className="ad-grid grid-cols-2 md:grid-cols-4">
        {(
          [
            ['Requests', summary.totalRequests, 'since the start'],
            ['Available', summary.availableCount, `of ${fmt(summary.totalRequests)} requests`],
            ['Rejected', summary.rejectedCount, `of ${fmt(summary.totalRequests)} requests`],
            ['Guests', summary.totalGuests, 'who ever requested'],
          ] as const
        ).map(([label, n, ctx]) => (
          <div key={label} className="ad-stat">
            <p className="ad-stat-label">{label}</p>
            <p className="ad-num">{fmt(n)}</p>
            <p className="ad-stat-ctx">{ctx}</p>
          </div>
        ))}
      </div>

      {lib && (
        <>
          <h2 className="ad-h2 ad-section-title">Library</h2>
          <div className="ad-grid md:grid-cols-3">
            <div className="ad-stat">
              <p className="ad-stat-label"><Icons.Film aria-hidden="true" /> Films</p>
              <p className="ad-num">{fmt(lib.moviesCount)}</p>
              <p className="ad-stat-ctx">in Jellyfin now</p>
            </div>
            <div className="ad-stat">
              <p className="ad-stat-label"><Icons.Tv aria-hidden="true" /> Series</p>
              <p className="ad-num">{fmt(lib.seriesCount)}</p>
              <p className="ad-stat-ctx">in Jellyfin now</p>
            </div>
            <Link href="/admin/connections" className="ad-stat">
              <p className="ad-stat-label"><Icons.Network aria-hidden="true" /> Reference coverage</p>
              <Icons.ArrowRight className="ad-stat-go" aria-hidden="true" />
              <p className="ad-num">{fmt(lib.mappedCount)}</p>
              <div className="ad-bar" style={{ marginTop: 12 }} role="img" aria-label={`${mappedPct}% of titles have a map`}>
                <i style={{ width: `${mappedPct}%` }} />
              </div>
              <p className="ad-stat-ctx">of {fmt(titles)} titles have a map ({mappedPct}%)</p>
            </Link>
          </div>
        </>
      )}

      <div className="ad-grid lg:grid-cols-5" style={{ marginTop: 32, gap: 16 }}>
        <section className="lg:col-span-3">
          <h2 className="ad-h2" style={{ marginBottom: 12 }}>Recent activity</h2>
          {recentEvents.length === 0 ? (
            <p className="ad-tile ad-small ad-muted">Nothing yet. New requests and decisions show up here.</p>
          ) : (
            <ul className="ad-tile ad-tile--flush" style={{ listStyle: 'none', margin: 0 }}>
              {recentEvents.map((e, i) => {
                const d = describe(e);
                const Icon = Icons[d.icon];
                return (
                  <li key={i} className="flex items-center gap-3" style={{ minHeight: 52, padding: '8px 16px', borderTop: i ? '1px solid var(--ad-line)' : 0 }}>
                    <span
                      className="flex items-center justify-center"
                      aria-hidden="true"
                      style={{
                        width: 28, height: 28, borderRadius: 8, background: 'var(--ad-raised)', flex: '0 0 auto',
                        color: d.tone === 'green' ? 'var(--ad-green)' : d.tone === 'red' ? 'var(--ad-red)' : d.tone === 'ink' ? 'var(--ad-ink)' : 'var(--ad-muted)',
                      }}
                    >
                      <Icon width={15} height={15} />
                    </span>
                    <span className="ad-small min-w-0 flex-1 truncate">{d.text}</span>
                    <time className="ad-micro ad-muted shrink-0" dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString('en-GB', { timeZone: 'Asia/Jakarta' }) + ' WIB'}>
                      {ago(e.createdAt)}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="lg:col-span-2">
          <h2 className="ad-h2" style={{ marginBottom: 12 }}>Top requesters</h2>
          {topRequesters.length === 0 ? (
            <p className="ad-tile ad-small ad-muted">Nothing yet.</p>
          ) : (
            <ol className="ad-tile ad-tile--flush" style={{ listStyle: 'none', margin: 0 }}>
              {topRequesters.map((r, i) => (
                <li key={r.email} className="flex items-center gap-3" style={{ minHeight: 52, padding: '8px 16px', borderTop: i ? '1px solid var(--ad-line)' : 0 }}>
                  <span
                    className="flex items-center justify-center ad-small"
                    aria-hidden="true"
                    style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--ad-raised)', color: 'var(--ad-ink)', fontWeight: 600, flex: '0 0 auto' }}
                  >
                    {r.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="ad-text min-w-0 flex-1 truncate">{r.name}</span>
                  <span className="ad-small ad-muted shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {r.requestCount} request{r.requestCount === 1 ? '' : 's'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}
