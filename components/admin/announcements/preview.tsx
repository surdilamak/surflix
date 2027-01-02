/**
 * The editor's preview (ADMIN-DIRECTION §4.3): a mock guest page (a static bar, a title line and two rows of poster
 * skeletons) with the announcement drawn by the real guest components (AnnouncementBanner, AnnouncementModalInline).
 * Laptop = a 1440-wide page scaled to the column; Phone = a 390-wide frame at 1:1 (scaled down when narrower).
 * Fed by POST /api/admin/announcements/preview (debounced 400 ms), so it shows what passed the server's validation
 * and language fallback. While waiting, and on a validation error, it keeps the last good render.
 */
'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PublicAnnouncement } from '@/lib/announcements';
import { AnnouncementBanner } from '@/components/announcements/announcement-banner';
import { AnnouncementModalInline } from '@/components/announcements/announcement-modal';
import { bodyOf, type Form } from './model';
import './preview.css';

const FRAMES = { laptop: { w: 1440, h: 900, bar: 72 }, phone: { w: 390, h: 780, bar: 56 } } as const;

export function AnnouncementPreview({
  form,
  imageUrl,
  onProblem,
  onPhoneClamp,
}: {
  form: Form;
  imageUrl: string | null;
  onProblem?: (msg: string | null) => void;
  /** a banner whose text is cut at the phone clamp (4 lines) in the previewed language; false when it fits */
  onPhoneClamp?: (clamped: boolean) => void;
}) {
  const [device, setDevice] = useState<'laptop' | 'phone'>('laptop');
  const [lang, setLang] = useState<'en' | 'id'>('en');
  const [item, setItem] = useState<PublicAnnouncement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [replay, setReplay] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const frame = FRAMES[device];

  // fetch the preview 400 ms after the last change; keep the last good one on error
  useEffect(() => {
    if (!form.titleEn.trim()) {
      setItem(null);
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    let slowTimer = 0;
    const t = window.setTimeout(async () => {
      slowTimer = window.setTimeout(() => setSlow(true), 600);
      try {
        const res = await fetch(`/api/admin/announcements/preview?lang=${lang}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...bodyOf(form), ...(imageUrl ? { imageUrl } : {}) }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.item) {
          setItem(data.item);
          setError(null);
        } else {
          setError(res.status === 400 ? 'a field needs fixing (see the form)' : `error ${res.status}`);
        }
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError('no connection');
      } finally {
        window.clearTimeout(slowTimer);
        setSlow(false);
      }
    }, 400);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(slowTimer);
      ctrl.abort();
    };
  }, [form, imageUrl, lang]);

  useEffect(() => onProblem?.(error), [error, onProblem]);

  // phone clamp (UX audit 2027-01 M3): a hidden 390-wide copy of the banner is measured whatever device is shown,
  // so the editor can warn before the admin ever switches to Phone
  const probeRef = useRef<HTMLDivElement>(null);
  const [clamped, setClamped] = useState(false);
  useLayoutEffect(() => {
    const report = (v: boolean) => {
      setClamped(v);
      onPhoneClamp?.(v);
    };
    const text = probeRef.current?.querySelector<HTMLElement>('.ann-bar-text');
    if (!item || item.format !== 'banner' || !text) return report(false);
    const check = () => report(text.scrollHeight > text.clientHeight + 1);
    check();
    // the webfont can land after the first measure and change the wrap
    document.fonts?.ready.then(check).catch(() => {});
  }, [item, onPhoneClamp]);
  // a new item or a new device shows it again
  useEffect(() => setHidden(false), [item?.key, item?.format, device]);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / frame.w));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [frame.w]);

  return (
    <div className="ap">
      <div className="ap-tools">
        <div className="seg" role="group" aria-label="Device">
          {(['laptop', 'phone'] as const).map((d) => (
            <button key={d} type="button" className="seg-item" aria-pressed={device === d} onClick={() => setDevice(d)}>
              {d === 'laptop' ? 'Laptop' : 'Phone'}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Language">
          {(['en', 'id'] as const).map((l) => (
            <button key={l} type="button" className="seg-item" aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <span style={{ flex: 1 }} />
        {item && item.format === 'modal' && !hidden && (
          <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => setReplay((n) => n + 1)}>
            Replay
          </button>
        )}
        {item && hidden && (
          <button type="button" className="btn btn--quiet ad-tool btn--sm" onClick={() => setHidden(false)}>
            Show again
          </button>
        )}
      </div>

      <p className="ad-micro ad-muted" aria-live="polite" style={{ minHeight: 18, margin: '0 0 8px' }}>
        {error && item ? `The preview can't update: ${error}. Showing the last good version.` : slow ? 'Updating preview…' : ''}
      </p>

      <div ref={boxRef} className="ap-box" style={{ height: frame.h * scale }}>
        <div
          className="ap-frame"
          data-device={device}
          style={{
            width: frame.w,
            height: frame.h,
            transform: `scale(${scale})`,
            ['--bar-h' as string]: `${frame.bar}px`,
            ['--rq-margin' as string]: device === 'laptop' ? '32px' : '16px',
          }}
        >
          <MockPage
            device={device}
            slot={
              item && !hidden && item.format === 'banner' ? (
                <AnnouncementBanner key={`${item.key}-${lang}-${device}`} item={item} lang={lang} preview onGone={() => setHidden(true)} />
              ) : null
            }
          />
          {item && !hidden && item.format === 'modal' ? (
            <AnnouncementModalInline key={`${item.key}-${lang}-${device}-${replay}`} item={item} lang={lang} onClose={() => setHidden(true)} />
          ) : null}
        </div>
        {!item && (
          <div className="ap-empty">
            <p>Add a title to see the preview.</p>
          </div>
        )}
      </div>
      {/* next to what the admin is looking at: the Phone frame, when its banner is cut (M3) */}
      {device === 'phone' && clamped && item?.format === 'banner' && !hidden && (
        <p className="ad-fld-warn" style={{ marginTop: 8 }}>The phone banner cuts this text after 4 lines.</p>
      )}
      {item && item.format === 'banner' && (
        <div ref={probeRef} className="ap-probe" aria-hidden="true" inert style={{ ['--rq-margin' as string]: '16px' }}>
          <AnnouncementBanner key={`probe-${item.key}-${lang}`} item={item} lang={lang} preview />
        </div>
      )}
      <p className="ad-micro ad-muted" style={{ marginTop: 8 }}>
        This is how visitors see it. Banners show on every page except sign-in; pop-ups show once per visitor, a moment after the page loads.
      </p>
    </div>
  );
}

/** The guest page under the announcement: nothing in it is read aloud. */
function MockPage({ device, slot }: { device: 'laptop' | 'phone'; slot: React.ReactNode }) {
  const posters = device === 'laptop' ? 7 : 3;
  return (
    <div className="ap-page">
      <div className="ap-chrome" aria-hidden="true">
      <div className="ap-bar">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={device === 'laptop' ? '/logo-wordmark.png' : '/logo-mark.png'} alt="" height={24} width={device === 'laptop' ? 87 : 24} />
        {device === 'laptop' ? (
          <span className="ap-caps">
            <i style={{ width: 240 }} />
            <i style={{ width: 200 }} />
          </span>
        ) : (
          <span className="ap-caps ap-caps--phone">
            <i style={{ width: 44 }} />
          </span>
        )}
        <i className="ap-cap-r" />
      </div>
      </div>
      <div className="ap-spacer" aria-hidden="true" />
      {slot}
      <div className="ap-content" aria-hidden="true">
        <i className="ap-title" />
        <i className="ap-lead" />
        {[0, 1].map((r) => (
          <div key={r} className="ap-row">
            <i className="ap-h" />
            <div className="ap-posters">
              {Array.from({ length: posters }).map((_, i) => (
                <i key={i} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
