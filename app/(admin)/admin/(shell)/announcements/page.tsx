/**
 * Admin Announcements list (/admin/announcements), ADMIN-DIRECTION §4.3 + Nadia's copy §2.
 * One orange button (New announcement). Tabs filter on `state` client-side. The .ad-table rows open the editor;
 * the ⋯ menu carries Edit, Preview, Publish / Unpublish, Duplicate and Delete (danger, confirmed).
 * Order: live, then scheduled by start, then drafts by last edit, then ended.
 */
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { Megaphone, PanelTop, SquareStack } from 'lucide-react';
import { Icons } from '@/components/ui/icons';
import { useAdmin } from '@/components/admin/context';
import { PhoneAction } from '@/components/admin/shell';
import { Badge, LoadError, PageHead, RowMenu, TableSkeleton, type LoadFail } from '@/components/admin/ui';
import { ago, wibTitle } from '@/lib/admin-format';
import { AUDIENCE_WORD, FORMAT_WORD, STATE_TONE, STATE_WORD, showsCell, type Ann, type State } from '@/components/admin/announcements/model';

const TABS: Array<{ key: 'all' | State; label: string; empty: string }> = [
  { key: 'all', label: 'All', empty: '' },
  { key: 'live', label: 'Live', empty: 'No live announcements.' },
  { key: 'scheduled', label: 'Scheduled', empty: 'No scheduled announcements.' },
  { key: 'draft', label: 'Drafts', empty: 'No draft announcements.' },
  { key: 'ended', label: 'Ended', empty: 'No ended announcements.' },
];
const RANK: Record<State, number> = { live: 0, scheduled: 1, draft: 2, ended: 3 };

function sortList(list: Ann[]): Ann[] {
  return [...list].sort((a, b) => {
    if (RANK[a.state] !== RANK[b.state]) return RANK[a.state] - RANK[b.state];
    if (a.state === 'scheduled') return Date.parse(a.startsAt ?? '') - Date.parse(b.startsAt ?? '');
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

function metaLine(list: Ann[]): string | null {
  const n = (s: State) => list.filter((a) => a.state === s).length;
  const parts = [
    n('live') && `${n('live')} live`,
    n('scheduled') && `${n('scheduled')} scheduled`,
    n('draft') && `${n('draft')} draft${n('draft') === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

function ListInner() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const { api, toast, confirm, refreshCounts } = useAdmin();
  const [list, setList] = useState<Ann[] | null>(null);
  const [fail, setFail] = useState<LoadFail | null>(null);
  const tab = (TABS.find((t) => t.key === sp.get('tab'))?.key ?? 'all') as 'all' | State;

  const setTab = (t: 'all' | State) => {
    const p = new URLSearchParams(sp.toString());
    if (t === 'all') p.delete('tab');
    else p.set('tab', t);
    router.replace(`${pathname}${p.toString() ? `?${p}` : ''}`, { scroll: false });
  };

  const load = useCallback(async () => {
    setFail(null);
    const all: Ann[] = [];
    let cursor: string | null = null;
    // the list is short by design; walk the pages (50 each) up to 500
    for (let i = 0; i < 10; i++) {
      const { res, data } = await api(`/api/admin/announcements?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      if (!res.ok) {
        if (res.status !== 401) setFail({ status: res.status });
        return;
      }
      all.push(...(data.items as Ann[]));
      cursor = data.nextCursor;
      if (!cursor) break;
    }
    setList(sortList(all));
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: list?.length ?? 0 };
    (list ?? []).forEach((a) => (c[a.state] = (c[a.state] ?? 0) + 1));
    return c;
  }, [list]);
  const shown = useMemo(() => (list ?? []).filter((a) => tab === 'all' || a.state === tab), [list, tab]);
  const liveBanners = (list ?? []).filter((a) => a.state === 'live' && a.format === 'banner').length;

  async function post(a: Ann, action: 'publish' | 'unpublish' | 'duplicate') {
    const { res, data } = await api(`/api/admin/announcements/${a.id}/${action}`, { method: 'POST' });
    if (!res.ok) {
      const what = action === 'duplicate' ? 'duplicate' : action;
      toast(action === 'publish' ? "Couldn't publish. Nothing changed. Try again." : `Couldn't ${what}. Try again.`, 'error', { retry: () => void post(a, action) });
      if (res.status === 400 && action === 'publish') router.push(`/admin/announcements/${a.id}`);
      return;
    }
    if (action === 'duplicate') {
      toast('Duplicated as a draft.', 'success', { action: { label: 'Open', run: () => router.push(`/admin/announcements/${data.id}`) } });
    } else if (action === 'unpublish') {
      toast("Unpublished. It's back in drafts.");
    } else {
      toast(data.state === 'scheduled' ? 'Scheduled.' : 'Published. Visitors can see it now.');
    }
    refreshCounts();
    load();
  }

  async function ask(a: Ann, action: 'publish' | 'unpublish' | 'delete') {
    const title = a.titleEn || 'Untitled announcement';
    if (action === 'publish') {
      // the editor owns the full confirmation (audience, window, missing Indonesian): publishing from the list opens it
      router.push(`/admin/announcements/${a.id}?publish=1`);
      return;
    }
    if (action === 'unpublish') {
      const ok = await confirm({
        title: `Unpublish "${title}"?`,
        body: 'It disappears for visitors right away and goes back to drafts. You can publish it again.',
        confirmLabel: 'Unpublish',
        danger: true,
      });
      if (ok) void post(a, 'unpublish');
      return;
    }
    const live = a.state === 'live';
    const ok = await confirm({
      title: `Delete "${title}"?`,
      body: live
        ? "It's live now. Visitors stop seeing it right away, and it can't be restored."
        : `This deletes it${a.imageUrl ? ' and its picture' : ''} for good. It can't be undone.`,
      confirmLabel: 'Delete announcement',
      danger: true,
    });
    if (!ok) return;
    const { res } = await api(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
    if (!res.ok) return toast("Couldn't delete. Try again.", 'error', { retry: () => void ask(a, 'delete') });
    toast('Announcement deleted.');
    refreshCounts();
    load();
  }

  const meta = list ? metaLine(list) : null;
  const emptyAll = list && list.length === 0;

  return (
    <>
      <PageHead title="Announcements" sub={meta ?? undefined}>
        <Link href="/admin/announcements/new" className="btn btn--primary ad-wide-only">
          <Icons.Plus aria-hidden="true" /> New announcement
        </Link>
      </PageHead>
      <PhoneAction>
        <Link href="/admin/announcements/new" className="btn btn--primary btn--sm">New</Link>
      </PhoneAction>

      {!emptyAll && (
        <div className="seg" role="group" aria-label="Show" style={{ marginBottom: 16 }}>
          {TABS.map((t) => (
            <button key={t.key} type="button" className="seg-item" aria-pressed={tab === t.key} onClick={() => setTab(t.key)}>
              {t.label} {list && <b>{counts[t.key] ?? 0}</b>}
            </button>
          ))}
        </div>
      )}

      {liveBanners > 1 && (
        <p className="ad-notice" style={{ marginBottom: 16 }}>
          <Icons.Info aria-hidden="true" />
          Two banners are live at once. Visitors see the one you edited last; the other shows after they dismiss it.
        </p>
      )}

      {list === null ? (
        fail ? (
          <LoadError things="announcements" fail={fail} onRetry={load} />
        ) : (
          <div className="ad-table-wrap"><TableSkeleton rows={6} label="Loading announcements" /></div>
        )
      ) : emptyAll ? (
        <div className="ad-tile ad-empty">
          <Megaphone width={28} height={28} style={{ margin: '0 auto 12px' }} aria-hidden="true" />
          <p className="ad-text" style={{ maxWidth: '30rem', margin: '0 auto' }}>
            No announcements yet. A banner is a quiet strip under the bar; a pop-up is a centred window with a picture.
          </p>
          <div style={{ marginTop: 16 }}>
            <Link href="/admin/announcements/new" className="btn btn--primary">New announcement</Link>
          </div>
        </div>
      ) : shown.length === 0 ? (
        <div className="ad-tile ad-state">
          <p className="ad-state-line">{TABS.find((t) => t.key === tab)?.empty}</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setTab('all')}>Show all</button>
        </div>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Audience</th>
                <th scope="col">Shows (WIB)</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
                <th scope="col"><span className="ad-sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const Glyph = a.format === 'modal' ? SquareStack : PanelTop;
                const title = a.titleEn || 'Untitled announcement';
                const live = a.state === 'live' || a.state === 'scheduled';
                return (
                  <tr key={a.id}>
                    <td className="ad-main-cell">
                      <div className="ad-cell-title">
                        <Glyph width={16} height={16} aria-label={FORMAT_WORD[a.format]} role="img" style={{ flex: 'none', color: 'var(--ad-muted)' }} />
                        <div>
                          <div className="ad-m-line">
                            <strong>
                              <Link href={`/admin/announcements/${a.id}`} className="ad-row-link">{title}</Link>
                            </strong>
                            <span className="ad-m-only"><Badge tone={STATE_TONE[a.state]}>{STATE_WORD[a.state]}</Badge></span>
                          </div>
                          <span className="ad-sub ad-d-only">{a.bodyEn ? (a.bodyEn.length > 60 ? `${a.bodyEn.slice(0, 60).trimEnd()}…` : a.bodyEn) : ' '}</span>
                          <span className="ad-sub ad-m-only">
                            {FORMAT_WORD[a.format]} · {AUDIENCE_WORD[a.audience]} · {showsCell(a, false)}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="ad-d">{AUDIENCE_WORD[a.audience]}</td>
                    <td className="ad-d" style={{ whiteSpace: 'nowrap' }}>
                      <span title={`${a.startsAt ? wibTitle(a.startsAt) : 'When published'} → ${a.endsAt ? wibTitle(a.endsAt) : 'no end'}`}>{showsCell(a)}</span>
                    </td>
                    <td className="ad-d"><Badge tone={STATE_TONE[a.state]}>{STATE_WORD[a.state]}</Badge></td>
                    <td className="ad-d ad-micro ad-muted" style={{ whiteSpace: 'nowrap' }}>
                      <time dateTime={a.updatedAt} title={wibTitle(a.updatedAt)}>{ago(a.updatedAt)}</time> · {a.createdBy}
                    </td>
                    <td className="ad-act">
                      <RowMenu
                        label={`More actions for ${title}`}
                        items={[
                          { label: 'Edit', onSelect: () => router.push(`/admin/announcements/${a.id}`) },
                          { label: 'Preview', onSelect: () => router.push(`/admin/announcements/${a.id}?view=preview`) },
                          a.state === 'draft' && { label: 'Publish', onSelect: () => void ask(a, 'publish') },
                          live && { label: 'Unpublish', onSelect: () => void ask(a, 'unpublish'), danger: true },
                          { label: 'Duplicate', onSelect: () => void post(a, 'duplicate') },
                          { label: 'Delete announcement', onSelect: () => void ask(a, 'delete'), danger: true },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="ad-table-foot">
            <span className="ad-micro">Showing {shown.length} of {list.length}</span>
          </div>
        </div>
      )}
    </>
  );
}

export default function AnnouncementsPage() {
  return (
    <Suspense fallback={null}>
      <ListInner />
    </Suspense>
  );
}
