/**
 * Admin Reference (/admin/connections)
 *
 * Three tabs:
 *  - Coverage: the whole library, marking which titles already have a map. Open a title to view, edit,
 *    delete, or add connections.
 *  - Review queue: connections not yet approved (approve one by one or in bulk, filterable by type).
 *  - Rejected: connections that were rejected, which can be restored.
 * ADMIN-DIRECTION ranks 1-4, 7, 10: Coverage is an .ad-table (one grey Manage per row, the row expands the
 * editor); the queue keeps cards with a grey Approve, the orange one in the bulk bar or on the keyboard-focused
 * card, and j / k / a / r / e / ?; every fetch has an error state; the add form has visible labels.
 */
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icons } from '@/components/ui/icons';
import { useAdmin } from '@/components/admin/context';
import { ArmHint, Badge, Empty, Field, LoadError, PageHead, Poster, ShortcutsDialog, Skeletons, TableSkeleton, Tag, focusCard, useArm, useKeepPlace, useListKeys, type Armed, type LoadFail } from '@/components/admin/ui';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { usePortal } from '@/lib/hooks/use-portal';
import { posterUrl } from '@/lib/jellyfin';
import { relLabel, REL_KINDS, REL_ORDER } from '@/lib/i18n';
import { CONNECTION_STATUS } from '@/lib/admin-format';

interface CoverageTitle {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
  jellyfinId: string;
  genres: string | null;
  directors: string | null;
  approved: number;
  pending: number;
}

interface Summary {
  total: number;
  mapped: number;
  pendingOnly: number;
  unmapped: number;
}

interface Conn {
  id: string;
  sourceTmdbId: number;
  sourceMediaType: string;
  sourceTitle: string;
  sourceYear: number | null;
  sourceJellyfinId?: string | null;
  targetTmdbId: number;
  targetMediaType: string;
  targetTitle: string;
  targetYear: number | null;
  targetJellyfinId?: string | null;
  relationship: string;
  reason: string;
  reasonEn: string | null;
  kind?: string | null;
  confidence: string;
  status: string;
  source: string;
}

interface SearchHit {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
}

type Tab = 'coverage' | 'queue' | 'rejected';
type Filter = 'all' | 'mapped' | 'pending' | 'unmapped';

function ConnectionsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const config = useAppConfig();
  const { referenceHref } = usePortal();
  const { api, toast, confirm, refreshCounts, counts } = useAdmin();

  const tab: Tab = sp.get('tab') === 'queue' ? 'queue' : sp.get('tab') === 'rejected' ? 'rejected' : 'coverage';
  const setTab = (t: Tab) => {
    const params = new URLSearchParams(sp.toString());
    if (t === 'coverage') params.delete('tab');
    else params.set('tab', t);
    router.replace(`${pathname}${params.toString() ? `?${params}` : ''}`, { scroll: false });
  };

  const [titles, setTitles] = useState<CoverageTitle[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [kind, setKind] = useState<'all' | 'movie' | 'tv'>('all');
  const [q, setQ] = useState('');
  const [visible, setVisible] = useState(60);
  const [open, setOpen] = useState<string | null>(null);

  const [queue, setQueue] = useState<Conn[] | null>(null);
  const [rejected, setRejected] = useState<Conn[] | null>(null);
  const [relFilter, setRelFilter] = useState<string>('all');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [fails, setFails] = useState<{ coverage?: LoadFail; queue?: LoadFail; rejected?: LoadFail }>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [help, setHelp] = useState(false);

  const jf = (id?: string | null, w = 120) => (id && config?.jellyfinUrl ? posterUrl(id, config.jellyfinUrl, w) : null);

  const loadCoverage = useCallback(async () => {
    const { res, data } = await api('/api/admin/library');
    if (res.ok) {
      setTitles(data.titles);
      setSummary(data.summary);
      setFails((f) => ({ ...f, coverage: undefined }));
    } else if (res.status !== 401) setFails((f) => ({ ...f, coverage: { status: res.status } }));
    setLoading(false);
  }, [api]);

  const loadQueue = useCallback(async () => {
    const { res, data } = await api('/api/admin/connections?status=PENDING_REVIEW&limit=1000');
    if (res.ok) {
      setQueue(data.connections);
      setFails((f) => ({ ...f, queue: undefined }));
    } else if (res.status !== 401) setFails((f) => ({ ...f, queue: { status: res.status } }));
  }, [api]);

  const loadRejected = useCallback(async () => {
    const { res, data } = await api('/api/admin/connections?status=REJECTED&limit=1000');
    if (res.ok) {
      setRejected(data.connections);
      setFails((f) => ({ ...f, rejected: undefined }));
    } else if (res.status !== 401) setFails((f) => ({ ...f, rejected: { status: res.status } }));
  }, [api]);

  useEffect(() => {
    loadCoverage();
    loadQueue();
    loadRejected();
  }, [loadCoverage, loadQueue, loadRejected]);

  const refreshAll = () => Promise.all([loadCoverage(), loadQueue(), loadRejected(), refreshCounts()]);

  async function act(id: string, action: 'approve' | 'reject') {
    setActioningId(id);
    const { res, data } = await api('/api/admin/connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    setActioningId(null);
    if (!res.ok) return toast(`Couldn't ${action} the connection${data.error ? `: ${data.error}` : ''}. Try again.`, 'error', { retry: () => void act(id, action) });
    toast(action === 'approve' ? 'Connection approved. It is live on Reference.' : 'Connection rejected.');
    refreshAll();
  }

  async function bulkApprove(list: Conn[]) {
    const ok = await confirm({
      title: `Approve ${list.length} connection${list.length === 1 ? '' : 's'}?`,
      body: 'They go live on Reference right away.',
      confirmLabel: `Approve ${list.length}`,
    });
    if (!ok) return;
    setBulkBusy(true);
    let done = 0;
    for (const c of list) {
      const { res } = await api('/api/admin/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, action: 'approve' }),
      });
      if (res.ok) done++;
    }
    setBulkBusy(false);
    toast(`${done} of ${list.length} approved`, done === list.length ? 'success' : 'error');
    refreshAll();
  }

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return titles.filter((t) => {
      if (kind !== 'all' && t.mediaType !== kind) return false;
      if (filter === 'mapped' && t.approved === 0) return false;
      if (filter === 'pending' && !(t.approved === 0 && t.pending > 0)) return false;
      if (filter === 'unmapped' && !(t.approved === 0 && t.pending === 0)) return false;
      if (!term) return true;
      return t.title.toLowerCase().includes(term) || (t.directors ?? '').toLowerCase().includes(term) || String(t.year ?? '').includes(term);
    });
  }, [titles, filter, kind, q]);

  const queueShown = useMemo(() => (queue ?? []).filter((c) => relFilter === 'all' || c.relationship === relFilter), [queue, relFilter]);
  // keyboard for the review queue (§3.5): j / k move, a approve, r reject, e edit (opens the title in Coverage), ?
  // a and r arm first; the same key again or Enter confirms, Esc or 3 s cancels (Raka M1)
  const [armed, setArmed] = useArm();
  const queueIds = useMemo(() => queueShown.map((c) => c.id), [queueShown]);
  useKeepPlace(queueIds, current, setCurrent, (id) => `conn-${id}`);
  useEffect(() => {
    if (armed && (armed.id !== current || !queueIds.includes(armed.id) || tab !== 'queue')) setArmed(null);
  }, [armed, current, queueIds, tab, setArmed]);
  useListKeys(tab === 'queue' && queueShown.length > 0, (key, e) => {
    const i = current ? queueShown.findIndex((c) => c.id === current) : -1;
    const go = (n: number) => {
      const c = queueShown[Math.min(queueShown.length - 1, Math.max(0, n))];
      if (!c) return;
      setArmed(null);
      setCurrent(c.id);
      focusCard(`conn-${c.id}`);
    };
    const cur = queueShown[i];
    if (key === 'j') go(i + 1);
    else if (key === 'k') go(i - 1);
    else if ((key === 'a' || key === 'r') && cur) {
      const kind = key === 'a' ? 'approve' : 'reject';
      if (armed && armed.id === cur.id && armed.kind === kind) {
        setArmed(null);
        if (actioningId !== cur.id) void act(cur.id, kind);
      } else setArmed({ id: cur.id, kind });
    } else if (key === 'Enter' && armed && cur && armed.id === cur.id) {
      setArmed(null);
      if (actioningId !== cur.id) void act(cur.id, armed.kind);
    } else if (key === 'Escape' && armed) setArmed(null);
    else if (key === 'e' && cur) {
      setTab('coverage');
      setQ(cur.sourceTitle);
      setOpen(`${cur.sourceMediaType}:${cur.sourceTmdbId}`);
    } else if (key === '?') setHelp(true);
    else return;
    e.preventDefault();
  });
  useListKeys(tab === 'coverage', (key, e) => {
    if (key !== '/') return;
    e.preventDefault();
    document.getElementById('coverage-search')?.focus();
  });

  const queueRelCounts = useMemo(() => {
    const m: Record<string, number> = {};
    (queue ?? []).forEach((c) => (m[c.relationship] = (m[c.relationship] ?? 0) + 1));
    return m;
  }, [queue]);

  const shownTitles = filtered.slice(0, visible);

  return (
    <>
      <PageHead title="Reference maps" sub="Every title in the library, and the connections between them.">
        <a href={referenceHref('/')} target="_blank" rel="noopener" className="btn btn--secondary btn--sm">
          Open portal <Icons.ArrowUpRight aria-hidden="true" />
        </a>
        <Link href="/admin/settings#library" className="btn btn--quiet ad-tool btn--sm">
          <Icons.RefreshCw aria-hidden="true" /> Library sync
        </Link>
      </PageHead>

      <div className="seg" role="group" aria-label="View" style={{ marginBottom: 16 }}>
        <button type="button" className="seg-item" aria-pressed={tab === 'coverage'} onClick={() => setTab('coverage')}>
          Coverage {summary && <b>{summary.total}</b>}
        </button>
        <button type="button" className="seg-item" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')}>
          Review queue {queue && <b>{counts.reviewQueue}</b>}
        </button>
        <button type="button" className="seg-item" aria-pressed={tab === 'rejected'} onClick={() => setTab('rejected')}>
          Rejected {rejected && <b>{rejected.length}</b>}
        </button>
      </div>

      {/* ───────── Coverage ───────── */}
      {tab === 'coverage' && (
        <>
          <div className="ad-toolbar">
            <div className="field-search">
              <Icons.Search aria-hidden="true" />
              <input
                id="coverage-search"
                type="search"
                value={q}
                onChange={(e) => { setQ(e.target.value); setVisible(60); }}
                placeholder="Search by title, director or year"
                aria-label="Search the library"
              />
              {q && (
                <button type="button" className="field-search-clear" aria-label="Clear search" onClick={() => setQ('')}>
                  <Icons.X aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="seg" role="group" aria-label="Type">
              {(['all', 'movie', 'tv'] as const).map((k) => (
                <button key={k} type="button" className="seg-item" aria-pressed={kind === k} onClick={() => { setKind(k); setVisible(60); }}>
                  {k === 'all' ? 'All' : k === 'movie' ? 'Films' : 'Series'}
                </button>
              ))}
            </div>
          </div>
          {summary && (
            <div className="chips" role="group" aria-label="Coverage" style={{ marginBottom: 16, ['--chips-bleed' as string]: '16px' }}>
              {(
                [
                  ['all', 'All titles', summary.total],
                  ['mapped', 'Mapped', summary.mapped],
                  ['pending', 'Drafts only', summary.pendingOnly],
                  ['unmapped', 'Not mapped yet', summary.unmapped],
                ] as const
              ).map(([k, label, n]) => (
                <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setVisible(60); }}>
                  {label} <b>{n.toLocaleString('en-US')}</b>
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="ad-table-wrap"><TableSkeleton label="Loading titles" /></div>
          ) : fails.coverage && titles.length === 0 ? (
            <LoadError things="titles" fail={fails.coverage} onRetry={loadCoverage} />
          ) : filtered.length === 0 ? (
            titles.length === 0 ? (
              <Empty icon="Library" title="The library snapshot is empty" body="Run Library sync in Settings to pull the titles from Jellyfin.">
                <Link href="/admin/settings#library" className="btn btn--secondary">Open Settings</Link>
              </Empty>
            ) : (
              <div className="ad-tile ad-state">
                <p className="ad-state-line">No titles match these filters.</p>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setQ(''); setFilter('all'); setKind('all'); }}>
                  Clear filters
                </button>
              </div>
            )
          ) : (
            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    <th scope="col">Director</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="ad-num-cell">Live</th>
                    <th scope="col" className="ad-num-cell">Waiting</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="ad-sr">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shownTitles.map((t) => {
                    const key = `${t.mediaType}:${t.tmdbId}`;
                    const isOpen = open === key;
                    const src = jf(t.jellyfinId, 64);
                    const status =
                      t.approved > 0 ? { tone: 'green' as const, label: 'Mapped' } : t.pending > 0 ? { tone: 'yellow' as const, label: 'Drafts only' } : { tone: 'neutral' as const, label: 'Not mapped' };
                    const type = t.mediaType === 'tv' ? 'Series' : 'Film';
                    return (
                      <FragmentRows key={key}>
                        <tr aria-selected={isOpen || undefined}>
                          <td className="ad-main-cell">
                            <div className="ad-cell-title">
                              {src && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img className="ad-thumb" src={src} alt="" loading="lazy" width={32} height={48} />
                              )}
                              <div>
                                <div className="ad-m-line">
                                  <strong>
                                    <button
                                      type="button"
                                      className="ad-row-link"
                                      style={{ all: 'unset', cursor: 'pointer' }}
                                      aria-expanded={isOpen}
                                      onClick={() => setOpen(isOpen ? null : key)}
                                    >
                                      {t.title}
                                    </button>
                                    {t.year && <span className="ad-muted" style={{ fontWeight: 400 }}> {t.year}</span>}
                                  </strong>
                                  <span className="ad-m-only"><Badge tone={status.tone}>{status.label}</Badge></span>
                                </div>
                                <span className="ad-sub ad-m-only">
                                  {[type, t.directors, t.approved ? `${t.approved} live` : null, t.pending ? `${t.pending} waiting` : null].filter(Boolean).join(' · ')}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="ad-d ad-muted" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.directors || '—'}</td>
                          <td className="ad-d">{type}</td>
                          <td className="ad-d ad-num-cell">{t.approved}</td>
                          <td className="ad-d ad-num-cell">{t.pending}</td>
                          <td className="ad-d"><Badge tone={status.tone}>{status.label}</Badge></td>
                          <td className="ad-act ad-d">
                            <span className="ad-act-row">
                              <button type="button" className="btn btn--secondary btn--sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                                {isOpen ? 'Close' : 'Manage'}
                              </button>
                              <a href={referenceHref(`/${t.mediaType}/${t.tmdbId}`)} target="_blank" rel="noopener" className="btn btn--icon btn--sm" aria-label={`View ${t.title} on Reference (opens in a new tab)`}>
                                <Icons.ArrowUpRight aria-hidden="true" />
                              </a>
                            </span>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="ad-expand">
                            <td colSpan={7}>
                              <FilmManager title={t} onChanged={refreshAll} />
                            </td>
                          </tr>
                        )}
                      </FragmentRows>
                    );
                  })}
                </tbody>
              </table>
              <div className="ad-table-foot">
                <span className="ad-micro">Showing {shownTitles.length.toLocaleString('en-US')} of {filtered.length.toLocaleString('en-US')}</span>
                {filtered.length > visible && (
                  <button type="button" className="btn btn--secondary btn--block" onClick={() => setVisible((v) => v + 60)}>
                    Show 60 more
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ───────── Review queue ───────── */}
      {tab === 'queue' && (
        queue === null ? (
          fails.queue ? <LoadError things="the review queue" fail={fails.queue} onRetry={loadQueue} /> : <Skeletons n={3} h={110} label="Loading the review queue" />
        ) : queue.length === 0 ? (
          <Empty title="The queue is empty" body="Everything waiting has been reviewed." />
        ) : (
          <div className="ad-has-bulk">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2" style={{ marginBottom: 12 }}>
              <p className="ad-small ad-muted" style={{ maxWidth: '40rem' }}>
                These connections are less certain. Read the reason, check it if you can, then approve or reject.
              </p>
              <a href="/referensi/galaxy" target="_blank" rel="noopener" className="btn btn--quiet ad-tool btn--sm">
                Preview in Galaxy <Icons.ArrowUpRight aria-hidden="true" />
              </a>
            </div>
            <div className="chips" role="group" aria-label="Relationship" style={{ marginBottom: 12, ['--chips-bleed' as string]: '16px' }}>
              <button type="button" className="chip" aria-pressed={relFilter === 'all'} onClick={() => setRelFilter('all')}>
                All <b>{queue.length}</b>
              </button>
              {REL_ORDER.filter((r) => queueRelCounts[r]).map((r) => (
                <button key={r} type="button" className="chip" aria-pressed={relFilter === r} onClick={() => setRelFilter(r)}>
                  {relLabel('en', r)} <b>{queueRelCounts[r]}</b>
                </button>
              ))}
            </div>
            <div className="grid gap-2">
              {queueShown.map((c) => (
                <ConnCard
                  key={c.id}
                  c={c}
                  jf={jf}
                  busy={actioningId === c.id}
                  current={current === c.id}
                  armed={armed?.id === c.id ? armed : null}
                  onFocusCard={() => setCurrent(c.id)}
                  actions={
                    <>
                      <button type="button" className={`btn btn--sm ${current === c.id ? 'btn--primary' : 'btn--secondary'}`} disabled={actioningId === c.id} onClick={() => act(c.id, 'approve')}>
                        <Icons.Check aria-hidden="true" /> Approve
                      </button>
                      <button type="button" className="btn btn--danger btn--sm" disabled={actioningId === c.id} onClick={() => act(c.id, 'reject')}>
                        <Icons.X aria-hidden="true" /> Reject
                      </button>
                    </>
                  }
                />
              ))}
            </div>
            <p className="ad-kbd-hint">Shortcuts: j k move · a a approve · r r reject · e edit · ?</p>
            <div className="ad-bulk">
              <span className="ad-small ad-muted">
                {relFilter === 'all' ? `${queue.length} waiting` : `${queueShown.length} ${relLabel('en', relFilter).toLowerCase()} waiting`}
              </span>
              <span style={{ flex: 1 }} />
              <button type="button" className="btn btn--primary btn--sm" disabled={bulkBusy} onClick={() => bulkApprove(queueShown)}>
                {bulkBusy ? 'Approving…' : `Approve ${queueShown.length === queue.length ? 'all' : 'these'} ${queueShown.length}`}
              </button>
            </div>
            {help && <ShortcutsDialog keys={['j', 'a', 'r', 'e', '?']} onClose={() => setHelp(false)} />}
          </div>
        )
      )}

      {/* ───────── Rejected ───────── */}
      {tab === 'rejected' && (
        rejected === null ? (
          fails.rejected ? <LoadError things="rejected connections" fail={fails.rejected} onRetry={loadRejected} /> : <Skeletons n={3} h={110} label="Loading rejected connections" />
        ) : rejected.length === 0 ? (
          <Empty title="Nothing rejected" body="Connections you reject land here, so you can bring them back." />
        ) : (
          <>
            <p className="ad-small ad-muted" style={{ marginBottom: 12 }}>
              Rejected connections stay hidden from the portal. Restore one to put it back live.
            </p>
            <div className="grid gap-2">
              {rejected.map((c) => (
                <ConnCard
                  key={c.id}
                  c={c}
                  jf={jf}
                  busy={actioningId === c.id}
                  actions={
                    <button type="button" className="btn btn--secondary btn--sm" disabled={actioningId === c.id} onClick={() => act(c.id, 'approve')}>
                      <Icons.RotateCcw aria-hidden="true" /> Restore
                    </button>
                  }
                />
              ))}
            </div>
          </>
        )
      )}
    </>
  );
}

/** Two table rows (the title and its open editor) under one key. */
function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function ConnCard({
  c, jf, busy, actions, current, armed, onFocusCard,
}: {
  c: Conn;
  jf: (id?: string | null, w?: number) => string | null;
  busy: boolean;
  actions: React.ReactNode;
  current?: boolean;
  armed?: Armed;
  onFocusCard?: () => void;
}) {
  return (
    <article id={`conn-${c.id}`} tabIndex={onFocusCard ? -1 : undefined} className="ad-tile ad-card" aria-busy={busy} data-current={current ? '' : undefined} onFocusCapture={onFocusCard}>
      <div className="ad-row">
        <div className="flex shrink-0 gap-1.5">
          <Poster src={jf(c.sourceJellyfinId)} />
          <Poster src={jf(c.targetJellyfinId)} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="ad-text" style={{ fontWeight: 600 }}>
            {c.sourceTitle}
            {c.sourceYear && <span className="ad-muted" style={{ fontWeight: 400 }}> {c.sourceYear}</span>}
            <span className="ad-muted" style={{ margin: '0 8px' }}>→</span>
            {c.targetTitle}
            {c.targetYear && <span className="ad-muted" style={{ fontWeight: 400 }}> {c.targetYear}</span>}
          </p>
          <p className="flex flex-wrap items-center gap-2" style={{ margin: '6px 0' }}>
            <Tag>{relLabel('en', c.relationship, 'out', c.kind)}</Tag>
            {c.confidence === 'medium' && <Badge tone="yellow">Less certain</Badge>}
            {c.source === 'admin' && <span className="ad-small ad-muted">added by you</span>}
          </p>
          <p className="ad-small" style={{ color: 'rgba(255,255,255,0.82)' }}>{c.reasonEn || c.reason}</p>
          <div className="flex flex-wrap gap-2" style={{ marginTop: 12 }}>{actions}</div>
          {onFocusCard && <ArmHint armed={armed ?? null} />}
        </div>
      </div>
    </article>
  );
}

function FilmManager({ title, onChanged }: { title: CoverageTitle; onChanged: () => void }) {
  const { api, toast, confirm } = useAdmin();
  const me = `${title.mediaType}:${title.tmdbId}`;
  const [conns, setConns] = useState<Conn[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editRel, setEditRel] = useState('');
  const [editText, setEditText] = useState('');
  const [editKind, setEditKind] = useState('');

  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [rel, setRel] = useState<string>('homage');
  const [kind, setKind] = useState('');
  const [tq, setTq] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [target, setTarget] = useState<SearchHit | null>(null);
  const [reasonEn, setReasonEn] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [saving, setSaving] = useState(false);

  const [fail, setFail] = useState<LoadFail | null>(null);
  const load = useCallback(async () => {
    const { res, data } = await api(`/api/admin/connections?film=${me}&status=ALL&limit=500`);
    if (res.ok) {
      setConns(data.connections);
      setFail(null);
    } else if (res.status !== 401) setFail({ status: res.status });
  }, [api, me]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const term = tq.trim();
    if (term.length < 2 || target) {
      setHits([]);
      return;
    }
    const id = setTimeout(async () => {
      const res = await fetch(`/api/library/search?q=${encodeURIComponent(term)}`);
      const data = await res.json().catch(() => ({}));
      setHits((data.results ?? []).filter((h: SearchHit) => `${h.mediaType}:${h.tmdbId}` !== me).slice(0, 6));
    }, 180);
    return () => clearTimeout(id);
  }, [tq, target, me]);

  async function act(id: string, action: 'approve' | 'reject' | 'delete') {
    if (action === 'delete') {
      const ok = await confirm({ title: 'Delete this connection?', body: 'It is removed for good. Reject it instead if you may want it back.', confirmLabel: 'Delete', danger: true });
      if (!ok) return;
    }
    setBusy(id);
    const { res, data } = await api('/api/admin/connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    setBusy(null);
    if (!res.ok) return toast(`Couldn't ${action} the connection${data.error ? `: ${data.error}` : ''}. Try again.`, 'error', { retry: () => void act(id, action) });
    await load();
    onChanged();
  }

  async function saveEdit(id: string) {
    setBusy(id);
    const { res, data } = await api('/api/admin/connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action: 'update', relationship: editRel, reasonEn: editText, kind: editKind || null }),
    });
    setBusy(null);
    if (!res.ok) return toast(`Couldn't save the connection${data.error ? `: ${data.error}` : ''}. Try again.`, 'error', { retry: () => void saveEdit(id) });
    setEditing(null);
    toast('Connection saved.');
    await load();
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return toast('Pick the other title from the search results first.', 'error');
    setSaving(true);
    const self = { tmdbId: title.tmdbId, mediaType: title.mediaType };
    const other = { tmdbId: target.tmdbId, mediaType: target.mediaType };
    const { res, data } = await api('/api/admin/connections/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: dir === 'out' ? self : other,
        target: dir === 'out' ? other : self,
        relationship: rel,
        kind: kind || null,
        reasonEn,
        reason: reasonId || undefined,
      }),
    });
    setSaving(false);
    if (!res.ok) return toast(`Couldn't add the connection${data.error ? `: ${data.error}` : ''}. Try again.`, 'error');
    toast('Connection added. It is live.');
    setTarget(null);
    setTq('');
    setReasonEn('');
    setReasonId('');
    setKind('');
    await load();
    onChanged();
  }

  return (
    <div style={{ padding: '12px 16px 20px', maxWidth: 900 }}>
      <h3 className="ad-h2" style={{ margin: '4px 0 12px', fontSize: 16 }}>Connections of {title.title}</h3>
      {conns === null ? (
        fail ? <LoadError things="connections" fail={fail} onRetry={load} /> : <div className="ad-skel" style={{ height: 48 }} role="status" aria-label="Loading connections" />
      ) : conns.length === 0 ? (
        <p className="ad-small ad-muted" style={{ marginBottom: 16 }}>Nothing yet. Add the first connection below.</p>
      ) : (
        <div className="grid gap-2" style={{ marginBottom: 20 }}>
          {conns.map((c) => {
            const out = `${c.sourceMediaType}:${c.sourceTmdbId}` === me;
            const other = out ? c.targetTitle : c.sourceTitle;
            const otherYear = out ? c.targetYear : c.sourceYear;
            const st = CONNECTION_STATUS[c.status] ?? { label: c.status, tone: 'neutral' as const };
            const isEditing = editing === c.id;
            return (
              <div key={c.id} className="ad-note" style={{ padding: 12 }}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span style={{ fontWeight: 600 }}>
                    {other}
                    {otherYear && <span className="ad-muted" style={{ fontWeight: 400 }}> {otherYear}</span>}
                  </span>
                  <span className="ad-muted">{relLabel('en', c.relationship, out ? 'out' : 'in', c.kind)}</span>
                  <Badge tone={st.tone}>{st.label}</Badge>
                  {c.source === 'admin' && <span className="ad-muted">added by you</span>}
                </div>

                {isEditing ? (
                  <div style={{ marginTop: 12 }}>
                    <div className="grid gap-x-3 sm:grid-cols-2">
                      <Field label="Relationship">
                        {(p) => (
                          <select
                            {...p}
                            value={editRel}
                            onChange={(e) => {
                              setEditRel(e.target.value);
                              if (!(REL_KINDS[e.target.value] ?? []).includes(editKind)) setEditKind('');
                            }}
                            className="ad-field"
                          >
                            {REL_ORDER.map((r) => (
                              <option key={r} value={r}>{relLabel('en', r)}</option>
                            ))}
                          </select>
                        )}
                      </Field>
                      {(REL_KINDS[editRel] ?? []).length > 0 && (
                        <Field label="Label" optional>
                          {(p) => (
                            <select {...p} value={editKind} onChange={(e) => setEditKind(e.target.value)} className="ad-field">
                              <option value="">{`Default: ${relLabel('en', editRel, 'out')}`}</option>
                              {(REL_KINDS[editRel] ?? []).map((k) => (
                                <option key={k} value={k}>{relLabel('en', editRel, 'out', k)}</option>
                              ))}
                            </select>
                          )}
                        </Field>
                      )}
                    </div>
                    <Field label="Reason in English" count={editText.length} max={220}>
                      {(p) => <textarea {...p} value={editText} onChange={(e) => setEditText(e.target.value)} rows={3} className="ad-field" />}
                    </Field>
                    <div className="flex gap-2">
                      <button type="button" className="btn btn--primary btn--sm" onClick={() => saveEdit(c.id)} disabled={busy === c.id}>Save</button>
                      <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p style={{ margin: '8px 0', color: 'rgba(255,255,255,0.82)' }}>{c.reasonEn || c.reason}</p>
                    <div className="flex flex-wrap gap-2">
                      {c.status !== 'APPROVED' && (
                        <button type="button" className="btn btn--secondary btn--sm" onClick={() => act(c.id, 'approve')} disabled={busy === c.id}>
                          {c.status === 'REJECTED' ? 'Restore' : 'Approve'}
                        </button>
                      )}
                      {c.status !== 'REJECTED' && (
                        <button type="button" className="btn btn--danger btn--sm" onClick={() => act(c.id, 'reject')} disabled={busy === c.id}>Reject</button>
                      )}
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => { setEditing(c.id); setEditRel(c.relationship); setEditText(c.reasonEn || c.reason); setEditKind(c.kind ?? ''); }}
                      >
                        Edit
                      </button>
                      <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => act(c.id, 'delete')} disabled={busy === c.id}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      <h3 className="ad-h2" style={{ margin: '8px 0 12px', fontSize: 16 }}>Add a connection</h3>
      <form onSubmit={add}>
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Field label="Direction">
            {(p) => (
              <select {...p} value={dir} onChange={(e) => setDir(e.target.value as 'out' | 'in')} className="ad-field">
                <option value="out">{title.title} references the other title</option>
                <option value="in">The other title references {title.title}</option>
              </select>
            )}
          </Field>
          <Field label="Relationship">
            {(p) => (
              <select
                {...p}
                value={rel}
                onChange={(e) => {
                  setRel(e.target.value);
                  if (!(REL_KINDS[e.target.value] ?? []).includes(kind)) setKind('');
                }}
                className="ad-field"
              >
                {REL_ORDER.map((r) => (
                  <option key={r} value={r}>{relLabel('en', r)}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {(REL_KINDS[rel] ?? []).length > 0 && (
          <Field label="Label" optional help="A finer label, such as Prequel to or Spin-off of. Empty keeps the general one.">
            {(p) => (
              <select {...p} value={kind} onChange={(e) => setKind(e.target.value)} className="ad-field">
                <option value="">{`Default: ${relLabel('en', rel, 'out')}`}</option>
                {(REL_KINDS[rel] ?? []).map((k) => (
                  <option key={k} value={k}>{relLabel('en', rel, 'out', k)}</option>
                ))}
              </select>
            )}
          </Field>
        )}

        <Field label="Other title" help={target ? undefined : 'Type two letters or more, then pick from the list.'}>
          {(p) => (
            <div className="relative">
              {target ? (
                <div className="ad-field flex items-center justify-between" style={{ background: 'var(--ad-raised)' }}>
                  <span>
                    <b>{target.title}</b>
                    {target.year && <span className="ad-muted"> {target.year}</span>}
                  </span>
                  <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => setTarget(null)}>Change</button>
                </div>
              ) : (
                <>
                  <input {...p} value={tq} onChange={(e) => setTq(e.target.value)} placeholder="Search the library" className="ad-field" autoComplete="off" />
                  {hits.length > 0 && (
                    <ul className="absolute left-0 right-0 top-full z-20" style={{ marginTop: 4, padding: 4, listStyle: 'none', background: 'var(--ad-hover)', borderRadius: 8 }}>
                      {hits.map((h) => (
                        <li key={`${h.mediaType}-${h.tmdbId}`}>
                          <button
                            type="button"
                            className="btn btn--quiet ad-tool btn--block"
                            style={{ justifyContent: 'flex-start', color: 'var(--ad-ink)' }}
                            onClick={() => { setTarget(h); setHits([]); }}
                          >
                            {h.title}
                            {h.year && <span className="ad-muted">{h.year}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
        </Field>

        <Field label="Why they connect, in English" count={reasonEn.length} max={220} help="One or two plain sentences, only what you can back up.">
          {(p) => (
            <textarea {...p} value={reasonEn} onChange={(e) => setReasonEn(e.target.value)} rows={3} className="ad-field" required minLength={5} maxLength={220} />
          )}
        </Field>
        <Field label="Alasan dalam Bahasa Indonesia" optional count={reasonId.length} max={220}>
          {(p) => <input {...p} value={reasonId} onChange={(e) => setReasonId(e.target.value)} className="ad-field" maxLength={220} />}
        </Field>
        <div style={{ marginTop: 16 }}>
          <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Add connection'}</button>
        </div>
      </form>
    </div>
  );
}

export default function AdminConnectionsPage() {
  return (
    <Suspense fallback={<Skeletons n={4} h={96} label="Loading Reference" />}>
      <ConnectionsInner />
    </Suspense>
  );
}
