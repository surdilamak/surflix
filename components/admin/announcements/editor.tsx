/**
 * Announcement editor (/admin/announcements/new and /admin/announcements/[id]), ADMIN-DIRECTION §4.3, copy from
 * ADMIN-ANNOUNCEMENTS-COPY §3-6.
 *  - Form in field sets: Format, Message (EN), Message (ID), Link, Picture (pop-up only), Who sees it, When (WIB).
 *  - Actions by state: draft = Save draft + Publish (Schedule when the start is later); scheduled / live = Unpublish
 *    + Save changes; ended = Duplicate as draft, nothing orange. Delete and Duplicate live in the ⋯ menu.
 *  - Publish never silently disables: it scrolls to the first problem and says how many there are.
 *  - Live preview column (>= 1024) or an Edit / Preview switch with a sticky action bar (< 1024).
 *  - Unsaved changes: beforeunload, and an in-app "Leave without saving?" on links inside the admin. A 401 (session
 *    ran out) keeps the form in sessionStorage and puts it back after signing in again.
 * Time is WIB everywhere; the API gets ISO strings with +07:00.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ImagePlus, Lightbulb } from 'lucide-react';
import { Icons } from '@/components/ui/icons';
import { AUTH_LOST_EVENT, loginHref, useAdmin } from '@/components/admin/context';
import { Badge, Field, LoadError, RowMenu, Skeletons, type LoadFail } from '@/components/admin/ui';
import { toWibInput, wibLong, wibParts } from '@/lib/admin-format';
import {
  AUDIENCE_WORD, EMPTY, FORMAT_WORD, LIMITS, STATE_TONE, STATE_WORD,
  bodyOf, dirtyOf, formOf, imageError, mapServerError, problems, publishConfirm, startsLater, summary, visibleDirty,
  type Ann, type Audience, type FieldKey, type Form, type Format,
} from './model';
import { AnnouncementPreview } from './preview';
import './editor.css';

const AUDIENCE_HELP: Record<Audience, string> = {
  everyone: 'Every visitor, signed in or not.',
  signed_in: 'People signed in with their Surflix account.',
  signed_out: "People who aren't signed in, for example new visitors.",
};
const FORMAT_HELP: Record<Format, string> = {
  banner: 'A thin strip under the bar. Visitors can close it.',
  modal: 'A centred window with an optional picture. Shows once per visitor.',
};
const FIELD_ORDER: FieldKey[] = ['titleEn', 'bodyEn', 'titleId', 'bodyId', 'ctaUrl', 'ctaLabelEn', 'ctaLabelId', 'image', 'imageAltEn', 'imageAltId', 'startsAt', 'endsAt'];

/** WIB wall-clock "YYYY-MM-DDTHH:MM" for an instant, and small builders for the quick picks. */
function wibAt(daysFromToday: number, h: number, m = 0): string {
  const p = wibParts(new Date());
  // build the WIB date then read it back, so month ends roll over correctly
  const utc = Date.UTC(p.y, p.mo, p.d + daysFromToday, h - 7, m);
  return toWibInput(new Date(utc));
}
const nowWib = () => toWibInput(new Date(Math.ceil(Date.now() / 60000) * 60000));
function plus(base: string, days: number): string {
  const ms = base ? Date.parse(`${base}:00+07:00`) : Date.now();
  return toWibInput(new Date(ms + days * 86400_000));
}

/** The form kept across a sign-in (session ran out mid-edit). One slot; only for the same announcement, for 2 h. */
const STASH_KEY = 'surflix_admin_ann_stash';
const STASH_MS = 2 * 3600_000;
function stashForm(forId: string, form: Form) {
  try {
    sessionStorage.setItem(STASH_KEY, JSON.stringify({ forId, form, at: Date.now() }));
  } catch {}
}
function takeStash(forId: string): Form | null {
  try {
    const raw = sessionStorage.getItem(STASH_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { forId?: string; form?: Form; at?: number };
    if (v.forId !== forId) return null;
    sessionStorage.removeItem(STASH_KEY);
    if (!v.form || typeof v.at !== 'number' || Date.now() - v.at > STASH_MS) return null;
    return { ...EMPTY, ...v.form };
  } catch {
    return null;
  }
}
const RESTORED = 'Your unsaved changes are back after signing in. Save to keep them.';

const TIPS = (
  <>
    <p>
      <b>Lead with what it is, then what to do.</b> Title: &ldquo;Maintenance tonight&rdquo;. Message: &ldquo;Short break at 22:00 WIB. Back in about 20 minutes.&rdquo;
    </p>
    <p>Plain words, one idea, no exclamation marks and no capitals for emphasis. Write the Indonesian yourself; don&rsquo;t paste the English.</p>
    <p>A banner fits about 110 characters with the title. Use a pop-up only for something worth a moment, because visitors see it once.</p>
  </>
);

export function AnnouncementEditor({ id }: { id: string | null }) {
  const router = useRouter();
  const sp = useSearchParams();
  const { api, toast, confirm, refreshCounts } = useAdmin();

  const [saved, setSaved] = useState<Ann | null>(null);
  const [base, setBase] = useState<Form>(EMPTY);
  const [form, setForm] = useState<Form>(EMPTY);
  const [loadFail, setLoadFail] = useState<LoadFail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(!!id);
  const [serverErr, setServerErr] = useState<Partial<Record<FieldKey, string>>>({});
  const [line, setLine] = useState<string | null>(null);
  const [showPub, setShowPub] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<'edit' | 'preview'>(sp.get('view') === 'preview' ? 'preview' : 'edit');
  const [upload, setUpload] = useState<{ progress: number; error: string | null } | null>(null);
  const [restored, setRestored] = useState(false);
  // the preview's hidden 390-wide banner is cut at four lines (UX audit 2027-01 M3)
  const [phoneClamp, setPhoneClamp] = useState(false);
  const leaving = useRef(false);
  const autoPublish = useRef(sp.get('publish') === '1');

  const state = saved?.state ?? 'draft';
  const isLive = state === 'live' || state === 'scheduled';
  const imageUrl = saved?.imageUrl ?? null;
  const dirty = dirtyOf(form, base);

  // ── load ──
  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadFail(null);
    const { res, data } = await api(`/api/admin/announcements/${id}`);
    setLoading(false);
    if (res.status === 404) return setNotFound(true);
    if (!res.ok) {
      if (res.status !== 401) setLoadFail({ status: res.status });
      return;
    }
    setSaved(data);
    const f = formOf(data);
    setBase(f);
    const kept = takeStash(id);
    setForm(kept ?? f);
    if (kept && dirtyOf(kept, f)) {
      setRestored(true);
      toast(RESTORED);
    }
  }, [api, id, toast]);
  useEffect(() => {
    load();
  }, [load]);
  // a new announcement: put back what was typed before the session ran out
  useEffect(() => {
    if (id) return;
    const kept = takeStash('new');
    if (kept && dirtyOf(kept, EMPTY)) {
      setForm(kept);
      setRestored(true);
      toast(RESTORED);
    }
  }, [id, toast]);

  // ── session ran out (a 401 anywhere in the admin): keep the form for after signing in ──
  const formRef = useRef(form);
  formRef.current = form;
  const baseRef = useRef(base);
  baseRef.current = base;
  const keepForLogin = useCallback(() => {
    if (dirtyOf(formRef.current, baseRef.current)) stashForm(saved?.id ?? id ?? 'new', formRef.current);
  }, [saved?.id, id]);
  useEffect(() => {
    window.addEventListener(AUTH_LOST_EVENT, keepForLogin);
    return () => window.removeEventListener(AUTH_LOST_EVENT, keepForLogin);
  }, [keepForLogin]);

  // ── unsaved changes guard ──
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = async (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || leaving.current || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      const go = await confirm({
        title: 'Leave without saving?',
        body: 'Your changes to this announcement will be lost.',
        confirmLabel: 'Leave',
        cancelLabel: 'Keep editing',
        danger: true,
      });
      if (go) {
        leaving.current = true;
        router.push(url.pathname + url.search);
      }
    };
    window.addEventListener('beforeunload', onBefore);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBefore);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, confirm, router]);

  // ── problems ──
  const liveProblems = useMemo(() => problems(form, { publishing: false, live: isLive }), [form, isLive]);
  const pubProblems = useMemo(() => problems(form, { publishing: true, live: isLive }), [form, isLive]);
  const errs: Partial<Record<FieldKey, string>> = { ...liveProblems, ...(showPub ? pubProblems : {}), ...serverErr };
  if (upload?.error) errs.image = upload.error;

  function set<K extends keyof Form>(k: K, v: Form[K]) {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErr((e) => {
      if (!(k in e)) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
    setLine(null);
  }

  function focusFirst(keys: FieldKey[]) {
    const first = FIELD_ORDER.find((k) => keys.includes(k));
    if (!first) return;
    setView('edit');
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-field="${first}"]`);
      el?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el?.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true });
    }, 30);
  }

  function showServer(res: { status: number }, data: { error?: string; code?: string }) {
    const m = mapServerError(res.status, data, form);
    setServerErr(m.fields);
    setLine(m.line ?? (Object.keys(m.fields).length ? `Fix ${Object.keys(m.fields).length} thing${Object.keys(m.fields).length === 1 ? '' : 's'} before saving.` : null));
    if (Object.keys(m.fields).length) focusFirst(Object.keys(m.fields) as FieldKey[]);
    if (res.status === 0 || res.status >= 500) return "Couldn't save. Check your connection and try again.";
    return null;
  }

  /** Create or PATCH. Returns the saved row, or null (errors are already on screen). */
  async function persist(): Promise<Ann | null> {
    const body = bodyOf(form);
    if (!saved) {
      const { res, data } = await api('/api/admin/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) {
        const net = showServer(res, data);
        if (net) toast(net, 'error', { retry: () => void saveDraft() });
        return null;
      }
      return data as Ann;
    }
    if (!dirty) return saved;
    const { res, data } = await api(`/api/admin/announcements/${saved.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) {
      const net = showServer(res, data);
      if (net) toast(net, 'error');
      return null;
    }
    return data as Ann;
  }

  function adopt(row: Ann, keepForm = false) {
    setSaved(row);
    const f = formOf(row);
    setBase(f);
    if (!keepForm) setForm(f);
    setServerErr({});
    setLine(null);
    setRestored(false);
    if (!id) {
      leaving.current = true;
      router.replace(`/admin/announcements/${row.id}`);
    }
  }

  async function saveDraft() {
    const p = { ...liveProblems, ...(form.titleEn.trim() ? {} : { titleEn: 'Add a title.' }) };
    if (Object.keys(p).length) {
      setServerErr(p);
      setLine(`Fix ${Object.keys(p).length} thing${Object.keys(p).length === 1 ? '' : 's'} before saving.`);
      return focusFirst(Object.keys(p) as FieldKey[]);
    }
    setBusy('save');
    const row = await persist();
    setBusy(null);
    if (!row) return;
    adopt(row);
    toast('Draft saved.');
  }

  async function publish() {
    setShowPub(true);
    const keys = Object.keys(pubProblems) as FieldKey[];
    if (keys.length) {
      setLine(`Fix ${keys.length} thing${keys.length === 1 ? '' : 's'} before publishing.`);
      return focusFirst(keys);
    }
    const c = publishConfirm(form);
    const ok = await confirm({ title: c.title, body: c.body, confirmLabel: c.label });
    if (!ok) return;
    setBusy('publish');
    const row = await persist();
    if (!row) return setBusy(null);
    const { res, data } = await api(`/api/admin/announcements/${row.id}/publish`, { method: 'POST' });
    setBusy(null);
    if (!res.ok) {
      adopt(row);
      if (res.status === 400) showServer(res, data);
      else toast("Couldn't publish. Nothing changed. Try again.", 'error', { retry: () => void publish() });
      return;
    }
    adopt(data as Ann);
    refreshCounts();
    toast((data as Ann).state === 'scheduled' ? `Scheduled for ${wibLong((data as Ann).startsAt)} WIB.` : 'Published. Visitors can see it now.');
  }

  async function saveChanges() {
    const keys = Object.keys(liveProblems) as FieldKey[];
    if (keys.length) {
      setLine(`Fix ${keys.length} thing${keys.length === 1 ? '' : 's'} before saving.`);
      return focusFirst(keys);
    }
    if (visibleDirty(form, base)) {
      const ok = await confirm({
        title: `Save changes to this ${form.format === 'modal' ? 'pop-up' : 'banner'}?`,
        body: `${state === 'live' ? "It's live now. " : ''}Changing the text shows this again to visitors who already closed it.`,
        confirmLabel: 'Save changes',
      });
      if (!ok) return;
    }
    setBusy('save');
    const row = await persist();
    setBusy(null);
    if (!row) return;
    adopt(row);
    toast(row.state === 'live' ? 'Changes saved. Visitors see them now.' : 'Changes saved.');
  }

  async function unpublish() {
    if (!saved) return;
    const ok = await confirm({
      title: `Unpublish "${saved.titleEn || 'Untitled announcement'}"?`,
      body: 'It disappears for visitors right away and goes back to drafts. You can publish it again.',
      confirmLabel: 'Unpublish',
      danger: true,
    });
    if (!ok) return;
    setBusy('unpublish');
    const { res, data } = await api(`/api/admin/announcements/${saved.id}/unpublish`, { method: 'POST' });
    setBusy(null);
    if (!res.ok) return toast("Couldn't unpublish. Try again.", 'error', { retry: () => void unpublish() });
    setSaved(data);
    refreshCounts();
    toast("Unpublished. It's back in drafts.");
  }

  async function remove() {
    if (!saved) return;
    const title = saved.titleEn || 'Untitled announcement';
    const ok = await confirm({
      title: `Delete "${title}"?`,
      body:
        saved.state === 'live'
          ? "It's live now. Visitors stop seeing it right away, and it can't be restored."
          : `This deletes it${saved.imageUrl ? ' and its picture' : ''} for good. It can't be undone.`,
      confirmLabel: 'Delete announcement',
      danger: true,
    });
    if (!ok) return;
    const { res } = await api(`/api/admin/announcements/${saved.id}`, { method: 'DELETE' });
    if (!res.ok) return toast("Couldn't delete. Try again.", 'error', { retry: () => void remove() });
    leaving.current = true;
    refreshCounts();
    toast('Announcement deleted.');
    router.push('/admin/announcements');
  }

  async function duplicate() {
    if (!saved) return;
    const { res, data } = await api(`/api/admin/announcements/${saved.id}/duplicate`, { method: 'POST' });
    if (!res.ok) return toast("Couldn't duplicate. Try again.", 'error', { retry: () => void duplicate() });
    toast('Duplicated as a draft.', 'success', { action: { label: 'Open', run: () => router.push(`/admin/announcements/${data.id}`) } });
  }

  // ?publish=1 from the list's menu: open the publish confirmation once the row is here
  useEffect(() => {
    if (autoPublish.current && saved && saved.state === 'draft') {
      autoPublish.current = false;
      void publish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  // ── picture ──
  async function uploadFile(file: File) {
    let row = saved;
    if (!row) {
      if (!form.titleEn.trim()) {
        setServerErr((e) => ({ ...e, titleEn: 'Add a title.' }));
        setUpload({ progress: 0, error: 'Add a title first. The picture is saved with the draft.' });
        return;
      }
      row = await persist();
      if (!row) return;
      adopt(row, true);
    }
    const had = !!row.imageUrl;
    const target = row;
    setUpload({ progress: 0, error: null });
    const fd = new FormData();
    fd.append('file', file);
    const result = await new Promise<{ status: number; data: any }>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/admin/announcements/${target.id}/image`);
      xhr.upload.onprogress = (e) => e.lengthComputable && setUpload({ progress: e.loaded / e.total, error: null });
      xhr.onload = () => {
        let data: any = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch {}
        resolve({ status: xhr.status, data });
      };
      xhr.onerror = () => resolve({ status: 0, data: {} });
      xhr.send(fd);
    });
    if (result.status === 401) {
      keepForLogin();
      return router.push(loginHref());
    }
    if (result.status < 200 || result.status >= 300) {
      const msg = imageError(result.status, result.data, file);
      setUpload({ progress: 0, error: msg });
      toast("Couldn't upload the picture. Try again.", 'error');
      return;
    }
    setUpload(null);
    setSaved((s) => (s ? { ...s, imageUrl: result.data.imageUrl, contentVersion: result.data.contentVersion, updatedAt: result.data.updatedAt, state: result.data.state } : result.data));
    toast(had ? 'Picture replaced.' : 'Picture uploaded.');
  }

  async function removeImage() {
    if (!saved) return;
    const { res, data } = await api(`/api/admin/announcements/${saved.id}/image`, { method: 'DELETE' });
    if (!res.ok) return toast("Couldn't remove the picture. Try again.", 'error', { retry: () => void removeImage() });
    setSaved((s) => (s ? { ...s, imageUrl: null, contentVersion: data.contentVersion, updatedAt: data.updatedAt } : s));
    toast('Picture removed.');
  }

  // ── render ──
  if (notFound) {
    return (
      <div className="ad-tile ad-state">
        <p className="ad-state-line">This announcement no longer exists. It may have been deleted.</p>
        <Link href="/admin/announcements" className="btn btn--secondary btn--sm">Back to announcements</Link>
      </div>
    );
  }
  if (id && !saved) {
    return (
      <>
        <Link href="/admin/announcements" className="link-back"><Icons.ArrowLeft aria-hidden="true" /> Announcements</Link>
        {loadFail && !loading ? <LoadError things="this announcement" fail={loadFail} onRetry={load} /> : <Skeletons n={3} h={120} label="Loading announcement" />}
      </>
    );
  }

  const title = id ? form.titleEn.trim() || base.titleEn || 'Untitled announcement' : 'New announcement';
  const later = startsLater(form);
  const soft = form.titleEn.length + form.bodyEn.length;
  const pubLabel = later ? 'Schedule' : 'Publish';
  const bannerWithPicture = form.format === 'banner' && !!imageUrl;
  const altMissing = form.format === 'modal' && !!imageUrl && !form.imageAltEn.trim();

  const actions = (where: 'head' | 'bar') =>
    state === 'ended' ? (
      <button type="button" className="btn btn--secondary" onClick={duplicate}>Duplicate as draft</button>
    ) : isLive ? (
      <>
        <button type="button" className="btn btn--danger" onClick={unpublish} disabled={!!busy}>Unpublish</button>
        <button type="button" className="btn btn--primary" onClick={saveChanges} disabled={!!busy} data-where={where}>
          {busy === 'save' ? 'Saving…' : 'Save changes'}
        </button>
      </>
    ) : (
      <>
        <button type="button" className="btn btn--secondary" onClick={saveDraft} disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save draft'}</button>
        <button type="button" className="btn btn--primary" onClick={publish} disabled={!!busy}>
          {busy === 'publish' ? (later ? 'Scheduling…' : 'Publishing…') : pubLabel}
        </button>
      </>
    );

  const menu = saved ? (
    <RowMenu
      small={false}
      label="More actions"
      items={[
        state !== 'ended' && { label: 'Duplicate', onSelect: () => void duplicate() },
        { label: 'Delete announcement', onSelect: () => void remove(), danger: true },
      ]}
    />
  ) : null;

  const note = isLive && visibleDirty(form, base) ? (
    <p className="ad-notice"><Icons.Info aria-hidden="true" /> Changing the text shows this again to visitors who already closed it.</p>
  ) : null;

  return (
    <div className="ae">
      <Link href="/admin/announcements" className="link-back"><Icons.ArrowLeft aria-hidden="true" /> Announcements</Link>
      <div className="ad-page-head ae-head">
        <div className="ad-page-head-text">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="ad-h1" style={{ overflowWrap: 'anywhere' }}>{title}</h1>
            <Badge tone={STATE_TONE[state]}>{STATE_WORD[state]}</Badge>
          </div>
          {saved && (
            <p className="ad-small ad-muted">
              {FORMAT_WORD[saved.format]} · {AUDIENCE_WORD[saved.audience]}
            </p>
          )}
        </div>
        <div className="ad-page-head-actions">
          <span className="ae-only-wide">{actions('head')}</span>
          {menu}
        </div>
      </div>
      {/* below 1024 the actions live in the sticky bottom bar (thumb reach), so the top bar carries no second orange */}

      <div className="seg ae-switch" role="group" aria-label="Edit or preview">
        {(['edit', 'preview'] as const).map((v) => (
          <button key={v} type="button" className="seg-item" aria-pressed={view === v} onClick={() => setView(v)}>
            {v === 'edit' ? 'Edit' : 'Preview'}
          </button>
        ))}
      </div>

      <div className="ae-grid" data-view={view}>
        <form className="ae-form" noValidate onSubmit={(e) => e.preventDefault()}>
          {/* A new announcement shows the tips open at >= 1024 (room beside the preview); phones and existing
              announcements get them folded. CSS picks one of the two, so nothing opens after load (no layout shift). */}
          {!id && (
            <aside className="ae-tips ae-tips--open" aria-label="Tips for writing">
              <p className="ae-tips-head"><Lightbulb aria-hidden="true" width={16} height={16} /> Tips for writing</p>
              {TIPS}
            </aside>
          )}
          <details className={id ? 'ae-tips' : 'ae-tips ae-tips--fold'}>
            <summary><Lightbulb aria-hidden="true" width={16} height={16} /> Tips for writing</summary>
            {TIPS}
          </details>

          <fieldset className="ad-fieldset">
            <legend>Format</legend>
            <div className="seg" role="group" aria-label="Format">
              {(['banner', 'modal'] as const).map((f) => (
                <button key={f} type="button" className="seg-item" aria-pressed={form.format === f} onClick={() => set('format', f)}>
                  {FORMAT_WORD[f]}
                </button>
              ))}
            </div>
            <p className="ad-fld-help" style={{ marginTop: 8 }}>{FORMAT_HELP[form.format]}</p>
            {bannerWithPicture && (
              <p className="ad-fld-warn" style={{ marginTop: 8 }}>
                <Icons.Info aria-hidden="true" /> Banners don&rsquo;t show pictures. The picture stays saved in case you switch back.
              </p>
            )}
          </fieldset>

          <fieldset className="ad-fieldset">
            <legend>Message in English</legend>
            <div data-field="titleEn">
              <Field label="Title" help="Say what it is." count={form.titleEn.length} max={LIMITS.title} error={errs.titleEn}>
                {(p) => <input {...p} className="ad-field" value={form.titleEn} placeholder="Maintenance tonight" onChange={(e) => set('titleEn', e.target.value)} />}
              </Field>
            </div>
            <div data-field="bodyEn">
              <Field
                label="Message"
                optional={form.format === 'banner'}
                help="Say what to do or what to expect."
                count={form.bodyEn.length}
                max={LIMITS.body}
                error={errs.bodyEn}
                warn={
                  // UX audit 2027-01 M3 (Nadia's deck): the measured phone clamp first, then the laptop length
                  form.format === 'banner'
                    ? phoneClamp
                      ? `${soft} characters with the title. Too long for a phone: the banner cuts the text after 4 lines. Shorten it, or use a pop-up.`
                      : soft > LIMITS.bannerSoft
                        ? `${soft} characters with the title. On a laptop it is cut at about ${LIMITS.bannerSoft}. On a phone it shows up to 4 lines.`
                        : undefined
                    : undefined
                }
              >
                {(p) => (
                  <textarea
                    {...p}
                    className="ad-field"
                    rows={4}
                    value={form.bodyEn}
                    placeholder="Short break at 22:00 WIB. Streaming will pause for about 20 minutes."
                    onChange={(e) => set('bodyEn', e.target.value)}
                  />
                )}
              </Field>
              {form.format === 'banner' && soft <= LIMITS.bannerSoft && !phoneClamp && (
                <p className="ad-fld-help" style={{ marginTop: -8, marginBottom: 16 }}>{soft} characters with the title. Laptop: one line up to about {LIMITS.bannerSoft}. Phone: up to 4 lines, about {LIMITS.bannerPhone}.</p>
              )}
            </div>
          </fieldset>

          <fieldset className="ad-fieldset">
            <legend>
              Message in Bahasa Indonesia
              <Badge tone={form.titleId.trim() ? 'green' : 'neutral'}>{form.titleId.trim() ? 'Translated' : 'Uses English'}</Badge>
            </legend>
            <p className="ad-fieldset-help">Optional. Empty fields show the English text.</p>
            <div data-field="titleId">
              <Field label="Judul" count={form.titleId.length} max={LIMITS.title} error={errs.titleId}>
                {(p) => <input {...p} lang="id" className="ad-field" value={form.titleId} onChange={(e) => set('titleId', e.target.value)} />}
              </Field>
            </div>
            <div data-field="bodyId">
              <Field label="Pesan" count={form.bodyId.length} max={LIMITS.body} error={errs.bodyId}>
                {(p) => <textarea {...p} lang="id" className="ad-field" rows={4} value={form.bodyId} onChange={(e) => set('bodyId', e.target.value)} />}
              </Field>
            </div>
          </fieldset>

          <fieldset className="ad-fieldset">
            <legend>Link <span className="ad-fld-opt" style={{ marginLeft: 0 }}>Optional</span></legend>
            <div data-field="ctaUrl">
              <Field
                label="Address"
                help="A page on Surflix (/explore) or a full https:// address."
                error={errs.ctaUrl}
                warn={/^https:\/\//i.test(form.ctaUrl.trim()) && !errs.ctaUrl ? 'Opens in a new tab.' : undefined}
              >
                {(p) => (
                  <input {...p} className="ad-field" inputMode="url" autoCapitalize="off" spellCheck={false} value={form.ctaUrl} placeholder="/explore" onChange={(e) => set('ctaUrl', e.target.value)} />
                )}
              </Field>
            </div>
            <div className="ae-two">
              <div data-field="ctaLabelEn">
                <Field label="Button text in English" help={`Say where it goes: "See what's new", not "Click here".`} count={form.ctaLabelEn.length} max={LIMITS.cta} error={errs.ctaLabelEn}>
                  {(p) => <input {...p} className="ad-field" value={form.ctaLabelEn} onChange={(e) => set('ctaLabelEn', e.target.value)} />}
                </Field>
              </div>
              <div data-field="ctaLabelId">
                <Field label="Tombol dalam Bahasa Indonesia" optional help="Empty shows the English text." count={form.ctaLabelId.length} max={LIMITS.cta} error={errs.ctaLabelId}>
                  {(p) => <input {...p} lang="id" className="ad-field" value={form.ctaLabelId} onChange={(e) => set('ctaLabelId', e.target.value)} />}
                </Field>
              </div>
            </div>
          </fieldset>

          {form.format === 'modal' && (
            <fieldset className="ad-fieldset">
              <legend>Picture <span className="ad-fld-opt" style={{ marginLeft: 0 }}>Optional</span></legend>
              <div data-field="image">
                <Dropzone imageUrl={imageUrl} upload={upload} error={errs.image ?? null} onFile={uploadFile} onRemove={removeImage} />
              </div>
              <p className="ad-fld-help" style={{ margin: '8px 0 16px' }}>Visitors on Save-Data or a slow connection see the pop-up without the picture.</p>
              <div className="ae-two">
                <div data-field="imageAltEn">
                  <Field label="Picture description in English" count={form.imageAltEn.length} max={LIMITS.alt} error={errs.imageAltEn} help="Describe the picture for people who can't see it. Leave empty if it's decoration.">
                    {(p) => <input {...p} className="ad-field" value={form.imageAltEn} onChange={(e) => set('imageAltEn', e.target.value)} />}
                  </Field>
                </div>
                <div data-field="imageAltId">
                  <Field label="Deskripsi gambar dalam Bahasa Indonesia" optional count={form.imageAltId.length} max={LIMITS.alt} error={errs.imageAltId}>
                    {(p) => <input {...p} lang="id" className="ad-field" value={form.imageAltId} onChange={(e) => set('imageAltId', e.target.value)} />}
                  </Field>
                </div>
              </div>
            </fieldset>
          )}

          <fieldset className="ad-fieldset">
            <legend>Who sees it</legend>
            <div className="seg" role="group" aria-label="Who sees it">
              {(['everyone', 'signed_in', 'signed_out'] as const).map((a) => (
                <button key={a} type="button" className="seg-item" aria-pressed={form.audience === a} onClick={() => set('audience', a)}>
                  {AUDIENCE_WORD[a]}
                </button>
              ))}
            </div>
            <p className="ad-fld-help" style={{ marginTop: 8 }}>{AUDIENCE_HELP[form.audience]}</p>
          </fieldset>

          <fieldset className="ad-fieldset">
            <legend>When</legend>
            <div className="ae-two">
              <div data-field="startsAt">
                <Field label="Starts" help="Empty starts when you publish." error={errs.startsAt}>
                  {(p) => (
                    <div className="ad-datetime">
                      <input {...p} type="datetime-local" className="ad-field" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
                      <span className="ad-datetime-zone" aria-hidden="true">WIB</span>
                    </div>
                  )}
                </Field>
                <div className="ad-picks" role="group" aria-label="Quick picks for the start">
                  <button type="button" className="chip" onClick={() => set('startsAt', nowWib())}>Now</button>
                  <button type="button" className="chip" onClick={() => set('startsAt', wibAt(wibParts(new Date()).h >= 19 ? 1 : 0, 19))}>Tonight 19:00</button>
                  <button type="button" className="chip" onClick={() => set('startsAt', wibAt(1, 9))}>Tomorrow 09:00</button>
                </div>
              </div>
              <div data-field="endsAt">
                <Field label="Ends" help="Empty stays until you unpublish it." error={errs.endsAt}>
                  {(p) => (
                    <div className="ad-datetime">
                      <input {...p} type="datetime-local" className="ad-field" value={form.endsAt} onChange={(e) => set('endsAt', e.target.value)} />
                      <span className="ad-datetime-zone" aria-hidden="true">WIB</span>
                    </div>
                  )}
                </Field>
                <div className="ad-picks" role="group" aria-label="Quick picks for the end">
                  <button type="button" className="chip" onClick={() => set('endsAt', plus(form.startsAt, 1))}>+1 day</button>
                  <button type="button" className="chip" onClick={() => set('endsAt', plus(form.startsAt, 7))}>+1 week</button>
                  <button type="button" className="chip" onClick={() => set('endsAt', '')}>No end</button>
                </div>
              </div>
            </div>
            <p className="ae-summary" aria-live="polite">
              {summary(form)}
              {altMissing && <span className="ad-fld-warn" style={{ marginTop: 8 }}><Icons.Info aria-hidden="true" /> No picture description. That&rsquo;s fine for decoration; otherwise add one.</span>}
            </p>
          </fieldset>

          <div className="ae-end">
            {note}
            {restored && !line && (
              <p className="ad-note" role="status" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Icons.Info aria-hidden="true" style={{ width: 16, height: 16, flex: 'none' }} /> {RESTORED}
              </p>
            )}
            {line && (
              <p className="ad-fld-error" role="alert" style={{ fontSize: 14 }}>
                <Icons.AlertCircle aria-hidden="true" /> {line}
              </p>
            )}
          </div>
        </form>

        <aside className="ae-preview" aria-label="Preview">
          <AnnouncementPreview form={form} imageUrl={form.format === 'modal' ? imageUrl : null} onPhoneClamp={setPhoneClamp} />
        </aside>
      </div>

      <div className="ae-bar">{actions('bar')}</div>
    </div>
  );
}

function Dropzone({
  imageUrl, upload, error, onFile, onRemove,
}: {
  imageUrl: string | null;
  upload: { progress: number; error: string | null } | null;
  error: string | null;
  onFile: (f: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const uploading = !!upload && !upload.error;
  const pick = (files: FileList | null) => {
    const f = files?.[0];
    if (f) onFile(f);
  };
  return (
    <div className="ae-drop-wrap">
      {imageUrl && !uploading ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ae-drop-img" src={imageUrl} alt="" width={1600} height={900} />
          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => input.current?.click()}>Replace</button>
            <button type="button" className="btn btn--danger btn--sm" onClick={onRemove}>Remove</button>
          </div>
        </>
      ) : (
        <label
          className="ae-drop"
          data-over={over ? '' : undefined}
          aria-invalid={error ? true : undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            pick(e.dataTransfer.files);
          }}
        >
          <ImagePlus width={20} height={20} aria-hidden="true" />
          <span>{uploading ? 'Uploading…' : 'Drop a picture or choose a file'}</span>
          <span className="ad-micro ad-muted">JPG, PNG or WebP · up to 2 MB · 1600 × 900 works best</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="ad-sr" onChange={(e) => { pick(e.target.files); e.target.value = ''; }} disabled={uploading} />
          {uploading && <i className="ae-progress" style={{ width: `${Math.round((upload?.progress ?? 0) * 100)}%` }} aria-hidden="true" />}
        </label>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} />
      <p className="ad-sr" aria-live="polite">{uploading ? 'Uploading…' : ''}</p>
      {error && (
        <p className="ad-fld-error" style={{ marginTop: 8 }}>
          <Icons.AlertCircle aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}
