/**
 * Admin Requests (/admin/requests)
 *
 * One place for all guest requests: the Pending tab (approve/reject, pick seasons, bulk actions)
 * and History (filter by status, search by title or guest). Replaces the separate Pending and History pages.
 * ADMIN-DIRECTION ranks 1, 3, 4, 6, 7: pending stays cards (a decision needs the poster, the note, the seasons) with a
 * grey Approve per card and the orange one in the bulk bar or on the keyboard-focused card; j / k / x / a / r / ?;
 * `a` arms first and approves on a second `a` or Enter (Esc cancels, 3 s timeout); `r` opens the reject form;
 * after a decision the card now at the same place takes focus (never the first);
 * History is an .ad-table (two-line rows on phones) with one scrolling chip row; a failed load shows Try again.
 */
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Icons } from '@/components/ui/icons';
import { useAdmin } from '@/components/admin/context';
import { ArmHint, Badge, Empty, LoadError, PageHead, Poster, ShortcutsDialog, Skeletons, TableSkeleton, focusCard, useArm, useKeepPlace, useListKeys, type Armed, type LoadFail } from '@/components/admin/ui';
import { ago, REJECT_REASONS, REQUEST_STATUS, wibShort, wibTitle } from '@/lib/admin-format';

interface Req {
  id: string;
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath?: string | null;
  overview?: string | null;
  releaseDate?: string | null;
  rating?: number | null;
  status: string;
  guestNote?: string | null;
  adminNote?: string | null;
  requestedAt: string;
  approvedAt?: string | null;
  availableAt?: string | null;
  rejectedAt?: string | null;
  guest: { name: string; email: string };
}

const HISTORY_FILTERS = ['all', 'AVAILABLE', 'PROCESSING', 'ON_SCHEDULE', 'APPROVED', 'REJECTED', 'FAILED'] as const;
type HistoryFilter = (typeof HISTORY_FILTERS)[number];

const poster = (p?: string | null, w = 185) => (p ? `https://image.tmdb.org/t/p/w${w}${p}` : null);

function RequestsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { api, toast, confirm, refreshCounts } = useAdmin();

  const view: 'pending' | 'history' = sp.get('view') === 'history' ? 'history' : 'pending';
  const [all, setAll] = useState<Req[] | null>(null);
  const [fail, setFail] = useState<LoadFail | null>(null);
  const [totals, setTotals] = useState<{ pending: number; handled: number } | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    const { res, data } = await api('/api/admin/requests?status=ALL&limit=400');
    if (res.ok) {
      setAll(data.requests ?? []);
      setFail(null);
      if (data.counts) setTotals(data.counts);
    } else if (res.status !== 401) {
      setFail({ status: res.status });
    }
  }, [api]);

  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 30000);
    return () => clearInterval(id);
  }, [load]);

  const pending = useMemo(() => (all ?? []).filter((r) => r.status === 'PENDING_ADMIN').sort((a, b) => +new Date(a.requestedAt) - +new Date(b.requestedAt)), [all]);
  const history = useMemo(() => (all ?? []).filter((r) => r.status !== 'PENDING_ADMIN'), [all]);

  function setView(v: 'pending' | 'history') {
    const params = new URLSearchParams(sp.toString());
    if (v === 'pending') params.delete('view');
    else params.set('view', v);
    router.replace(`${pathname}${params.toString() ? `?${params}` : ''}`, { scroll: false });
  }

  function markBusy(id: string, on: boolean) {
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function approve(r: Req, seasons?: number[] | 'all'): Promise<boolean> {
    markBusy(r.id, true);
    const { res, data } = await api('/api/admin/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: r.id, ...(seasons && r.mediaType === 'tv' ? { seasons } : {}) }),
    });
    markBusy(r.id, false);
    if (!res.ok) {
      // name the cause (UX audit 2027-01 m6): Retry only where a second try can work
      const settings = { label: 'Open Settings', run: () => router.push('/admin/settings') };
      const retry = () => void approve(r, seasons);
      const reason = typeof data.error === 'string' ? data.error.trim().replace(/\.+$/, '') : '';
      if (data.code === 'jellyseerr_not_configured') {
        toast(`Couldn't approve ${r.title}. Jellyseerr isn't connected.`, 'error', { action: settings });
      } else if (data.code === 'jellyseerr_unreachable') {
        toast(`Couldn't approve ${r.title}. Jellyseerr isn't answering.`, 'error', { retry, action: settings });
      } else if (data.code === 'already') {
        const name = REQUEST_STATUS[data.status]?.label.toLowerCase() ?? String(data.status ?? '').toLowerCase();
        toast(`This request is already ${name}, so it can't be approved again.`, 'error');
      } else if (data.code === 'jellyseerr_rejected' && typeof data.upstream === 'number' && data.upstream >= 400 && data.upstream < 500) {
        // a 4xx from Jellyseerr will fail the same way again: no Retry (code review F4)
        toast(`Couldn't approve ${r.title}.${reason ? ` ${reason}.` : ''} Check the request in Jellyseerr or Settings.`, 'error', { action: settings });
      } else {
        toast(`Couldn't approve ${r.title}.${reason ? ` ${reason}.` : ''} Try again. If it fails twice, check Settings.`, 'error', { retry, action: settings });
      }
      return false;
    }
    setAll((prev) => (prev ?? []).map((x) => (x.id === r.id ? { ...x, status: 'ON_SCHEDULE', approvedAt: new Date().toISOString() } : x)));
    setSelected((prev) => {
      const n = new Set(prev);
      n.delete(r.id);
      return n;
    });
    setTotals((t) => (t ? { pending: Math.max(0, t.pending - 1), handled: t.handled + 1 } : t));
    refreshCounts();
    return true;
  }

  async function reject(r: Req, reason?: string): Promise<boolean> {
    markBusy(r.id, true);
    const { res, data } = await api('/api/admin/reject', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId: r.id, reason: reason || undefined }),
    });
    markBusy(r.id, false);
    if (!res.ok) {
      toast(`Couldn't reject ${r.title}${data.error ? `: ${data.error}` : ''}. Try again.`, 'error', { retry: () => void reject(r, reason) });
      return false;
    }
    setAll((prev) => (prev ?? []).map((x) => (x.id === r.id ? { ...x, status: 'REJECTED', adminNote: reason ?? null, rejectedAt: new Date().toISOString() } : x)));
    setSelected((prev) => {
      const n = new Set(prev);
      n.delete(r.id);
      return n;
    });
    setTotals((t) => (t ? { pending: Math.max(0, t.pending - 1), handled: t.handled + 1 } : t));
    refreshCounts();
    return true;
  }

  async function bulk(kind: 'approve' | 'reject') {
    const list = pending.filter((r) => selected.has(r.id));
    if (list.length === 0) return;
    // approving a selection asks only above 5 (§3.5); rejecting always asks (it is destructive)
    if (kind === 'reject' || list.length > 5) {
      const ok = await confirm({
        title: `${kind === 'approve' ? 'Approve' : 'Reject'} ${list.length} request${list.length === 1 ? '' : 's'}?`,
        body:
          kind === 'approve'
            ? 'They go to Jellyseerr right away, and the guests are notified. TV series are requested with all seasons.'
            : 'The guests are notified. You can leave a reason on single requests instead.',
        confirmLabel: kind === 'approve' ? `Approve ${list.length}` : `Reject ${list.length}`,
        danger: kind === 'reject',
      });
      if (!ok) return;
    }
    setBulkBusy(true);
    let done = 0;
    for (const r of list) {
      const good = kind === 'approve' ? await approve(r) : await reject(r);
      if (good) done++;
    }
    setBulkBusy(false);
    toast(`${done} of ${list.length} ${kind === 'approve' ? 'approved' : 'rejected'}`, done === list.length ? 'success' : 'error');
  }

  return (
    <>
      <PageHead
        title="Requests"
        sub={all ? `${totals?.pending ?? pending.length} waiting · ${totals?.handled ?? history.length} handled` : 'Loading…'}
      >
        <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={load}>
          <Icons.RefreshCw aria-hidden="true" /> Refresh
        </button>
      </PageHead>

      <div className="seg" role="group" aria-label="View" style={{ marginBottom: 16 }}>
        <button type="button" className="seg-item" aria-pressed={view === 'pending'} onClick={() => setView('pending')}>
          Pending {all && <b>{totals?.pending ?? pending.length}</b>}
        </button>
        <button type="button" className="seg-item" aria-pressed={view === 'history'} onClick={() => setView('history')}>
          History {all && <b>{totals?.handled ?? history.length}</b>}
        </button>
      </div>

      {all === null ? (
        fail ? (
          <LoadError things="requests" fail={fail} onRetry={load} />
        ) : view === 'pending' ? (
          <Skeletons n={3} h={140} label="Loading requests" />
        ) : (
          <div className="ad-table-wrap"><TableSkeleton label="Loading requests" /></div>
        )
      ) : view === 'pending' ? (
        <PendingView
          list={pending}
          busy={busy}
          selected={selected}
          setSelected={setSelected}
          bulkBusy={bulkBusy}
          onApprove={approve}
          onReject={reject}
          onBulk={bulk}
          onToast={toast}
          onSeeHistory={() => setView('history')}
        />
      ) : (
        <HistoryView list={history} />
      )}
    </>
  );
}

/* ───────────────────────── Pending ───────────────────────── */

function PendingView({
  list, busy, selected, setSelected, bulkBusy, onApprove, onReject, onBulk, onToast, onSeeHistory,
}: {
  list: Req[];
  busy: Set<string>;
  selected: Set<string>;
  setSelected: React.Dispatch<React.SetStateAction<Set<string>>>;
  bulkBusy: boolean;
  onApprove: (r: Req, seasons?: number[] | 'all') => Promise<boolean>;
  onReject: (r: Req, reason?: string) => Promise<boolean>;
  onBulk: (k: 'approve' | 'reject') => void;
  onToast: (m: string, t?: 'success' | 'error') => void;
  onSeeHistory: () => void;
}) {
  // keyboard (§3.5): the focused card gets the accent ring and the orange Approve
  const [current, setCurrent] = useState<string | null>(null);
  const [rejectFor, setRejectFor] = useState<{ id: string; n: number } | null>(null);
  const [approveFor, setApproveFor] = useState<{ id: string; n: number } | null>(null);
  const [armed, setArmed] = useArm();
  const [help, setHelp] = useState(false);
  const ids = useMemo(() => list.map((r) => r.id), [list]);

  // a decision removes the card: the one now at the same index takes over, with focus (never a jump to the first)
  useKeepPlace(ids, current, setCurrent, (id) => `req-${id}`);
  // focusing another card, or the armed card leaving, cancels the arming
  useEffect(() => {
    if (armed && armed.id !== 'bulk' && (armed.id !== current || !ids.includes(armed.id))) setArmed(null);
    if (armed?.id === 'bulk' && selected.size === 0) setArmed(null);
  }, [armed, current, ids, selected.size, setArmed]);

  function move(step: number) {
    if (list.length === 0) return;
    const i = current ? list.findIndex((r) => r.id === current) : -1;
    const next = list[Math.min(list.length - 1, Math.max(0, i + step))] ?? list[0];
    setArmed(null);
    setCurrent(next.id);
    focusCard(`req-${next.id}`);
  }

  useListKeys(list.length > 0, (key, e) => {
    if (key === 'j') move(1);
    else if (key === 'k') move(-1);
    else if (key === 'x' && current) {
      setSelected((prev) => {
        const n = new Set(prev);
        if (n.has(current)) n.delete(current);
        else n.add(current);
        return n;
      });
    } else if (key === 'a' || (key === 'Enter' && armed)) {
      // two steps, never one (Raka M1): the first `a` arms, `a` again or Enter approves
      const target = selected.size > 0 ? 'bulk' : current;
      if (!target) return;
      if (armed && armed.kind === 'approve' && armed.id === target) {
        setArmed(null);
        if (target === 'bulk') onBulk('approve');
        else setApproveFor({ id: target, n: Date.now() });
      } else if (key === 'a') setArmed({ id: target, kind: 'approve' });
      else return;
    } else if (key === 'Escape' && armed) setArmed(null);
    else if (key === 'r' && current) {
      // `r` only opens the reject form (reason, then Reject request): it is already two steps
      setArmed(null);
      setRejectFor({ id: current, n: Date.now() });
    } else if (key === '?') setHelp(true);
    else return;
    e.preventDefault();
  });

  if (list.length === 0) {
    return (
      <Empty title="Nothing waiting" body="Every request has been handled. New ones show up here and in the Requests badge.">
        <button type="button" className="btn btn--secondary" onClick={onSeeHistory}>See history</button>
      </Empty>
    );
  }
  const allSelected = list.every((r) => selected.has(r.id));
  return (
    <div className={selected.size > 0 ? 'ad-has-bulk' : undefined}>
      {list.length > 1 && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="chip"
            aria-pressed={allSelected}
            onClick={() => setSelected(allSelected ? new Set() : new Set(list.map((r) => r.id)))}
          >
            {allSelected ? 'Clear selection' : `Select all ${list.length}`}
          </button>
        </div>
      )}

      <div className="grid gap-2">
        {list.map((r) => (
          <PendingCard
            key={r.id}
            r={r}
            busy={busy.has(r.id)}
            current={current === r.id}
            rejectSignal={rejectFor?.id === r.id ? rejectFor.n : 0}
            approveSignal={approveFor?.id === r.id ? approveFor.n : 0}
            armed={armed?.id === r.id ? armed : null}
            onFocusCard={() => setCurrent(r.id)}
            checked={selected.has(r.id)}
            onCheck={(on) =>
              setSelected((prev) => {
                const n = new Set(prev);
                if (on) n.add(r.id);
                else n.delete(r.id);
                return n;
              })
            }
            onApprove={onApprove}
            onReject={onReject}
            onToast={onToast}
          />
        ))}
      </div>
      <p className="ad-kbd-hint">Shortcuts: j k move · a a approve · r reject · ?</p>

      {selected.size > 0 && (
        <div className="ad-bulk" role="region" aria-label="Bulk actions">
          <span className="ad-text" style={{ fontWeight: 600 }}>{selected.size} selected</span>
          <ArmHint armed={armed?.id === 'bulk' ? armed : null} what={`${selected.size} request${selected.size === 1 ? '' : 's'}`} />
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => setSelected(new Set())} disabled={bulkBusy}>
            Clear
          </button>
          <button type="button" className="btn btn--danger btn--sm" onClick={() => onBulk('reject')} disabled={bulkBusy}>
            Reject
          </button>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => onBulk('approve')} disabled={bulkBusy}>
            {bulkBusy ? 'Working…' : `Approve ${selected.size}`}
          </button>
        </div>
      )}
      {help && <ShortcutsDialog keys={['j', 'x', 'a', 'r', '?']} onClose={() => setHelp(false)} />}
    </div>
  );
}

function PendingCard({
  r, busy, current, rejectSignal, approveSignal, armed, onFocusCard, checked, onCheck, onApprove, onReject, onToast,
}: {
  r: Req;
  busy: boolean;
  current: boolean;
  rejectSignal: number;
  approveSignal: number;
  armed: Armed;
  onFocusCard: () => void;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onApprove: (r: Req, seasons?: number[] | 'all') => Promise<boolean>;
  onReject: (r: Req, reason?: string) => Promise<boolean>;
  onToast: (m: string, t?: 'success' | 'error') => void;
}) {
  const year = r.releaseDate?.split('-')[0];
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [seasonCount, setSeasonCount] = useState<number | null>(null);
  const [pickSeasons, setPickSeasons] = useState(false);
  const [seasons, setSeasons] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (rejectSignal) setRejecting(true);
  }, [rejectSignal]);
  useEffect(() => {
    if (approveSignal && !busy) void doApprove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approveSignal]);

  // Season counts are only fetched when the admin opens the season picker (saves Jellyseerr calls)
  async function openSeasons() {
    setPickSeasons(true);
    if (seasonCount !== null) return;
    try {
      const res = await fetch(`/api/detail?type=tv&id=${r.tmdbId}`);
      const d = res.ok ? await res.json() : null;
      setSeasonCount(d?.numberOfSeasons ?? 0);
    } catch {
      setSeasonCount(0);
    }
  }

  async function doApprove() {
    const chosen = pickSeasons && seasons.size > 0 ? [...seasons].sort((a, b) => a - b) : 'all';
    const ok = await onApprove(r, r.mediaType === 'tv' ? chosen : undefined);
    if (ok) onToast(`${r.title} approved and sent to Jellyseerr.`);
  }

  async function doReject() {
    const ok = await onReject(r, reason.trim() || undefined);
    if (ok) onToast(`${r.title} rejected.`);
  }

  return (
    <article id={`req-${r.id}`} tabIndex={-1} className="ad-tile ad-card" data-current={current ? '' : undefined} onFocusCapture={onFocusCard} aria-label={r.title}>
      <div className="ad-row">
        {/* the label is the 44px hit area on touch (m7); the box itself stays 22px */}
        <label className="ad-check-hit">
          <input
            type="checkbox"
            className="ad-check"
            checked={checked}
            onChange={(e) => onCheck(e.target.checked)}
            aria-label={`Select ${r.title}`}
          />
        </label>
        <Poster src={poster(r.posterPath)} size="lg" alt="" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="ad-h2">{r.title}</h2>
              <p className="ad-meta" style={{ marginTop: 4 }}>
                <span>{year ? `${year} · ` : ''}{r.mediaType === 'movie' ? 'Movie' : 'TV series'}</span>
                {r.rating ? (
                  <span className="inline-flex items-center gap-1">
                    <Icons.Star className="fill-current" aria-hidden="true" /> {r.rating.toFixed(1)}
                  </span>
                ) : null}
              </p>
            </div>
            <Badge tone="yellow">Pending</Badge>
          </div>

          <p className="ad-meta" style={{ margin: '8px 0' }}>
            <span className="inline-flex items-center gap-1.5"><Icons.User aria-hidden="true" /> {r.guest.name}</span>
            <span className="inline-flex items-center gap-1.5"><Icons.Clock aria-hidden="true" /> <time dateTime={r.requestedAt} title={wibTitle(r.requestedAt)}>{ago(r.requestedAt)}</time></span>
          </p>

          {r.overview && <p className="ad-small ad-muted ad-clamp" style={{ marginBottom: 10 }}>{r.overview}</p>}

          {r.guestNote && (
            <p className="ad-note" style={{ marginBottom: 12 }}>
              <b>Guest note: </b>
              {r.guestNote}
            </p>
          )}

          {r.mediaType === 'tv' && !rejecting && (
            <div style={{ marginBottom: 12 }}>
              {!pickSeasons ? (
                <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={openSeasons}>
                  Seasons: all · change
                </button>
              ) : seasonCount === null ? (
                <span className="ad-small ad-muted">Loading seasons…</span>
              ) : seasonCount === 0 ? (
                <span className="ad-small ad-muted">Season list unavailable; all seasons will be requested.</span>
              ) : (
                <div className="chips" role="group" aria-label="Seasons to request">
                  <button type="button" className="chip" aria-pressed={seasons.size === 0} onClick={() => setSeasons(new Set())}>
                    All seasons
                  </button>
                  {Array.from({ length: seasonCount }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="chip"
                      aria-pressed={seasons.has(n)}
                      onClick={() =>
                        setSeasons((prev) => {
                          const next = new Set(prev);
                          if (next.has(n)) next.delete(n);
                          else next.add(n);
                          return next;
                        })
                      }
                    >
                      S{n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {rejecting ? (
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void doReject();
              }}
            >
              <div className="chips" role="group" aria-label="Quick reasons">
                {REJECT_REASONS.map((q) => (
                  <button key={q} type="button" className="chip" aria-pressed={reason === q} onClick={() => setReason(reason === q ? '' : q)}>
                    {q}
                  </button>
                ))}
              </div>
              <label className="ad-fld-label" htmlFor={`reason-${r.id}`} style={{ marginTop: 4 }}>
                Reason for the guest <span className="ad-fld-opt">Optional</span>
              </label>
              <input
                id={`reason-${r.id}`}
                className="ad-field"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setRejecting(false);
                    setReason('');
                  }
                }}
                maxLength={500}
                autoFocus
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn btn--danger" disabled={busy}>
                  {busy ? 'Rejecting…' : 'Reject request'}
                </button>
                <button type="button" className="btn btn--quiet ad-tool" onClick={() => { setRejecting(false); setReason(''); }} disabled={busy}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {/* grey in the list; orange on the keyboard-focused card (the open item) */}
              <button type="button" className={`btn ${current ? 'btn--primary' : 'btn--secondary'}`} onClick={doApprove} disabled={busy}>
                {busy ? (
                  <>
                    <Icons.Loader2 className="animate-spin" aria-hidden="true" /> Approving…
                  </>
                ) : (
                  <>
                    <Icons.Check aria-hidden="true" /> Approve
                  </>
                )}
              </button>
              <button type="button" className="btn btn--danger" onClick={() => setRejecting(true)} disabled={busy}>
                <Icons.X aria-hidden="true" /> Reject
              </button>
            </div>
          )}
          <ArmHint armed={armed} />
        </div>
      </div>
    </article>
  );
}

/* ───────────────────────── History ───────────────────────── */

function HistoryView({ list }: { list: Req[] }) {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [q, setQ] = useState('');
  const [visible, setVisible] = useState(40);

  useListKeys(true, (key, e) => {
    if (key !== '/') return;
    e.preventDefault();
    document.getElementById('history-search')?.focus();
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    list.forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [list]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return list.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!term) return true;
      return r.title.toLowerCase().includes(term) || r.guest.name.toLowerCase().includes(term);
    });
  }, [list, filter, q]);

  const shown = filtered.slice(0, visible);

  return (
    <>
      <div className="ad-toolbar">
        <div className="field-search">
          <Icons.Search aria-hidden="true" />
          <input
            id="history-search"
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setVisible(40); }}
            placeholder="Search by title or guest"
            aria-label="Search history"
          />
          {q && (
            <button type="button" className="field-search-clear" aria-label="Clear search" onClick={() => setQ('')}>
              <Icons.X aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <div className="chips" role="group" aria-label="Status" style={{ marginBottom: 16, ['--chips-bleed' as string]: '16px' }}>
        {HISTORY_FILTERS.map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => { setFilter(f); setVisible(40); }}>
            {f === 'all' ? 'All' : REQUEST_STATUS[f].label} <b>{f === 'all' ? list.length : counts[f] ?? 0}</b>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="ad-tile ad-state">
          <p className="ad-state-line">{q ? `No requests match "${q}".` : 'No requests match these filters.'}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setQ(''); setFilter('all'); }}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Type</th>
                <th scope="col">Guest</th>
                <th scope="col">Requested (WIB)</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const s = REQUEST_STATUS[r.status] ?? { label: r.status, tone: 'neutral' as const };
                const year = r.releaseDate?.split('-')[0];
                const type = r.mediaType === 'movie' ? 'Movie' : 'TV series';
                const src = poster(r.posterPath, 92);
                return (
                  <tr key={r.id}>
                    <td className="ad-main-cell">
                      <div className="ad-cell-title">
                        {src && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className="ad-thumb" src={src} alt="" loading="lazy" width={32} height={48} />
                        )}
                        <div>
                          <div className="ad-m-line">
                            <strong>
                              {r.title}
                              {year && <span className="ad-muted" style={{ fontWeight: 400 }}> {year}</span>}
                            </strong>
                            <span className="ad-m-only"><Badge tone={s.tone}>{s.label}</Badge></span>
                          </div>
                          <span className="ad-sub ad-m-only">
                            {type} · {r.guest.name} · {wibShort(r.requestedAt, false)}
                          </span>
                          {r.adminNote && <span className="ad-sub" title={r.adminNote}>Note: {r.adminNote}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="ad-d">{type}</td>
                    <td className="ad-d">{r.guest.name}</td>
                    <td className="ad-d" style={{ whiteSpace: 'nowrap' }}>
                      <time dateTime={r.requestedAt} title={wibTitle(r.requestedAt)}>{wibShort(r.requestedAt)}</time>
                    </td>
                    <td className="ad-d"><Badge tone={s.tone}>{s.label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="ad-table-foot">
            <span className="ad-micro">Showing {shown.length.toLocaleString('en-US')} of {filtered.length.toLocaleString('en-US')}</span>
            {filtered.length > visible && (
              <button type="button" className="btn btn--secondary btn--block" onClick={() => setVisible((v) => v + 40)}>
                Show 40 more
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function AdminRequestsPage() {
  return (
    <Suspense fallback={<Skeletons n={3} h={140} label="Loading requests" />}>
      <RequestsInner />
    </Suspense>
  );
}
