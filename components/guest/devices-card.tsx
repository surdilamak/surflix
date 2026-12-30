/**
 * "Watch on your devices" (IA-V3 §10.9 items 3, 5, 6; Figma component set 179:9667, v2 "pick your device
 * first"; copy IA-V3-COPY §18; app facts .geeky/research/DEVICE-APPS.md). Signed-in Home only.
 *
 * One shelf tile: heading + Hide, the lead, a pill row [Android · Android TV · iPhone/iPad · Apple TV]
 * (an ARIA tablist with automatic activation: arrows, Home and End move and select), then the three
 * steps for the chosen device: install (app, Free chip, line, OS note on Apple, store buttons), add the
 * server (the address + Copy), sign in. Streamyfin fallback on the Apple pills, the help line on all.
 * Quick Connect is OFF on the server (§10.9 item 5): the Tip=Off variants, no `hub.devices.qc.*`.
 *
 * The first pill is guessed from the user agent after mount (fallback Android). "Hide" is kept in
 * localStorage, so it is remembered per device; the collapsed row's "Show" brings the card back.
 * Styles: home-v3.css (rq3-dv-*). No accent in the section: the Home keeps one orange (Play).
 */
'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Check, Copy, Info } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';

type Device = 'android' | 'androidtv' | 'ios' | 'appletv';
const DEVICES: Device[] = ['android', 'androidtv', 'ios', 'appletv'];
/** two groups of two: one pill row on desktop, a 2 by 2 on phones (README v2, 390 layout) */
const ROWS: Device[][] = [
  ['android', 'androidtv'],
  ['ios', 'appletv'],
];

const HIDE_KEY = 'surflix_devices_hidden';
const ADDRESS = 'https://streaming.surflix.my.id';

// Store pages: DEVICE-APPS.md, and jellyfin.org/downloads/clients for the Android TV Play and Amazon links.
const PLAY_ANDROID = 'https://play.google.com/store/apps/details?id=org.jellyfin.mobile';
const PLAY_ANDROIDTV = 'https://play.google.com/store/apps/details?id=org.jellyfin.androidtv';
const AMAZON_ANDROIDTV = 'https://www.amazon.com/gp/aw/d/B07TX7Z725';
const APPSTORE_SWIFTFIN = 'https://apps.apple.com/us/app/swiftfin/id1604098728';
const APPSTORE_STREAMYFIN = 'https://apps.apple.com/us/app/streamyfin-app/id6593660679';

const STORES: Record<Device, Array<{ key: string; href: string }>> = {
  android: [{ key: 'hub.devices.android.store', href: PLAY_ANDROID }],
  androidtv: [
    { key: 'hub.devices.androidtv.store', href: PLAY_ANDROIDTV },
    { key: 'hub.devices.firetv.store', href: AMAZON_ANDROIDTV },
  ],
  ios: [{ key: 'hub.devices.ios.store', href: APPSTORE_SWIFTFIN }],
  appletv: [{ key: 'hub.devices.appletv.store', href: APPSTORE_SWIFTFIN }],
};

/** The device this browser most likely is. Desktop browsers get a guess: a Mac points to iPhone/iPad. */
export function guessDevice(ua: string, touchPoints = 0): Device {
  if (/AppleTV|tvOS/i.test(ua)) return 'appletv';
  if (/Android/i.test(ua) && /\bTV\b|AFT|BRAVIA|GoogleTV|SmartTV|Fire TV/i.test(ua)) return 'androidtv';
  if (/AFT[A-Z]|Fire TV/i.test(ua)) return 'androidtv';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  // iPadOS asks for the desktop site: a "Macintosh" with touch is an iPad
  if (/Macintosh/i.test(ua)) return 'ios';
  if (touchPoints > 1 && /Mac OS X/i.test(ua)) return 'ios';
  return 'android';
}

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHidden(on: boolean) {
  try {
    if (on) window.localStorage.setItem(HIDE_KEY, '1');
    else window.localStorage.removeItem(HIDE_KEY);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
}

export function DevicesCard({ greeting }: { greeting?: string | null }) {
  const { t } = useLang();
  const uid = useId();
  const headId = `${uid}-h`;
  const [device, setDevice] = useState<Device>('android');
  const [hidden, setHidden] = useState(false);
  const tabRefs = useRef<Record<Device, HTMLButtonElement | null>>({ android: null, androidtv: null, ios: null, appletv: null });
  const hideRef = useRef<HTMLButtonElement>(null);
  const showRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<'hide' | 'show' | null>(null);

  useEffect(() => {
    setDevice(guessDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0));
    setHidden(readHidden());
  }, []);

  // after Hide or Show the button that took its place gets the focus, so the keyboard never drops to <body>
  useEffect(() => {
    if (moveFocus.current === 'show') showRef.current?.focus();
    if (moveFocus.current === 'hide') hideRef.current?.focus();
    moveFocus.current = null;
  }, [hidden]);

  const toggle = (on: boolean) => {
    writeHidden(on);
    moveFocus.current = on ? 'show' : 'hide';
    setHidden(on);
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = DEVICES.indexOf(device);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % DEVICES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + DEVICES.length) % DEVICES.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = DEVICES.length - 1;
    if (next === null) return;
    e.preventDefault();
    const d = DEVICES[next];
    setDevice(d);
    tabRefs.current[d]?.focus();
  };

  if (hidden) {
    return (
      <section className="rq3-dv rq3-dv--hidden" aria-label={t('hub.devices.h')}>
        {greeting && <p className="rq2-greet rq3-dv-greet">{greeting}</p>}
        <div className="rq3-dv-row">
          <p className="rq3-dv-row-label">{t('hub.devices.collapsed')}</p>
          <button ref={showRef} type="button" className="rq2-textbtn rq3-dv-edge" aria-expanded={false} onClick={() => toggle(false)}>
            {t('hub.devices.show')}
          </button>
        </div>
      </section>
    );
  }

  const app = t(`hub.devices.${device}.app`);
  const apple = device === 'ios' || device === 'appletv';
  const panelId = `${uid}-panel`;
  const tabId = (d: Device) => `${uid}-tab-${d}`;

  return (
    <section className="rq3-dv" aria-labelledby={headId}>
      {greeting && <p className="rq2-greet rq3-dv-greet">{greeting}</p>}
      <div className="rq3-dv-tile">
        <div className="rq3-dv-head">
          <h2 id={headId} className="rq2-heading">{t('hub.devices.h')}</h2>
          <button ref={hideRef} type="button" className="rq2-textbtn rq3-dv-edge" aria-expanded={true} onClick={() => toggle(true)}>
            {t('hub.devices.hide')}
          </button>
        </div>
        <p className="rq3-dv-lead">{t('hub.devices.lead')}</p>

        <div className="rq3-dv-pills" role="tablist" aria-label={t('hub.devices.pick')}>
          {ROWS.map((row, r) => (
            <div key={r} className="rq3-dv-group" role="presentation">
              {row.map((d) => (
                <button
                  key={d}
                  ref={(el) => {
                    tabRefs.current[d] = el;
                  }}
                  id={tabId(d)}
                  type="button"
                  role="tab"
                  className="rq3-dv-pill"
                  aria-selected={device === d}
                  aria-controls={panelId}
                  tabIndex={device === d ? 0 : -1}
                  onClick={() => setDevice(d)}
                  onKeyDown={onTabKey}
                >
                  {t(`hub.devices.pill.${d}`)}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div id={panelId} role="tabpanel" aria-labelledby={tabId(device)} className="rq3-dv-panel">
          <ol className="rq3-dv-steps">
            <li className="rq3-dv-step">
              <span className="rq3-dv-num" aria-hidden="true">1</span>
              <div className="rq3-dv-body">
                <h3 className="rq3-dv-h">{t('hub.devices.step1.app', { app })}</h3>
                <p className="rq3-dv-line">
                  <span className="rq3-dv-free">{t('hub.devices.free')}</span> {t(`hub.devices.${device}.line`)}
                </p>
                {apple && (
                  <p className="rq3-dv-os">
                    <Info aria-hidden="true" />
                    {t(`hub.devices.${device}.os`)}
                  </p>
                )}
                <div className="rq3-dv-stores">
                  {STORES[device].map((s) => (
                    <a key={s.href} className="rq-btn rq-btn-secondary rq3-dv-store" href={s.href} target="_blank" rel="noopener noreferrer">
                      {t(s.key)}
                      <ArrowUpRight aria-hidden="true" />
                      <span className="sr-only"> {t('pb.newTab')}</span>
                    </a>
                  ))}
                </div>
              </div>
            </li>
            <li className="rq3-dv-step rq3-dv-step--addr">
              <span className="rq3-dv-num" aria-hidden="true">2</span>
              <div className="rq3-dv-body">
                <h3 className="rq3-dv-h">{t('hub.devices.step2.h')}</h3>
                <p className="rq3-dv-line">{t('hub.devices.step2.line')}</p>
                <Address />
              </div>
            </li>
            <li className="rq3-dv-step">
              <span className="rq3-dv-num" aria-hidden="true">3</span>
              <div className="rq3-dv-body">
                <h3 className="rq3-dv-h">{t('hub.devices.step3.h')}</h3>
                <p className="rq3-dv-line">{t('hub.devices.step3.line')}</p>
              </div>
            </li>
          </ol>

          {apple && (
            <div className="rq3-dv-old">
              <p className="rq3-dv-line">{t('hub.devices.old.line')}</p>
              <a className="rq2-textbtn rq3-dv-edge" href={APPSTORE_STREAMYFIN} target="_blank" rel="noopener noreferrer">
                {t('hub.devices.old.store')}
                <ArrowUpRight aria-hidden="true" />
                <span className="sr-only"> {t('pb.newTab')}</span>
              </a>
            </div>
          )}
        </div>

        <HelpLine />
      </div>
    </section>
  );
}

/** The address, selectable as text, plus Copy address → Copied (about 2 s, announced politely). */
function Address() {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  const textRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const selectText = () => {
    const el = textRef.current;
    const sel = window.getSelection();
    if (!el || !sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(ADDRESS);
    } catch {
      // clipboard blocked: leave the address selected so a long-press or ⌘C still works (copy deck 18.2)
      selectText();
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }, []);

  return (
    <div className="rq3-dv-addr">
      <span ref={textRef} className="rq3-dv-url" translate="no">
        {t('hub.devices.address')}
      </span>
      {/* the visible words are the name (label in name); "Copied" is announced by the live region below */}
      <button type="button" className="rq-btn rq-btn-secondary rq3-dv-copy" onClick={copy}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? t('hub.devices.copied') : t('hub.devices.copy')}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? t('hub.devices.copied') : ''}
      </span>
    </div>
  );
}

/** "Not working? See Help & contact." with the Help & contact part as the link (44px hit area). */
function HelpLine() {
  const { t } = useLang();
  const line = t('hub.devices.help');
  const link = t('hub.me.help.title');
  const at = line.indexOf(link);
  if (at === -1) {
    return (
      <p className="rq3-dv-help">
        <Link href="/me/settings#help" className="rq3-dv-help-link">{line}</Link>
      </p>
    );
  }
  return (
    <p className="rq3-dv-help">
      {line.slice(0, at)}
      <Link href="/me/settings#help" className="rq3-dv-help-link">{link}</Link>
      {line.slice(at + link.length)}
    </p>
  );
}
