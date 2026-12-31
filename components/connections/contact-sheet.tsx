/**
 * ContactSheet — one row per film: its title, then the film itself and the films that
 * connect to it, small and in sequence like a shelf.
 * Point at one frame: the others dim and the reason shows in the fixed row above.
 * Touch (coarse pointer, no hover): the first tap on a frame selects it and shows the reason in a line
 * right under that row (the head caption is often off-screen there); a second tap on the same frame
 * opens it. The head caption says so ("Tap a poster…" instead of "Point at a poster…").
 * Only a real finger tap is held back (pointerType 'touch'). Enter on a hardware keyboard and
 * VoiceOver/TalkBack activation (click with detail 0) open the link at once, and keyboard focus shows the
 * reason in the head caption, as on desktop (Raka S5).
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { usePortal } from '@/lib/hooks/use-portal';
import { watchUrl } from '@/lib/jellyfin';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { isSameTabPlay, titlePlayHref } from '@/lib/play-link';
import { filmKey, posterOf, REL_VAR, type PortalFilm, type PortalRef } from '@/lib/portal-data';
import { useLang } from './lang-provider';
import { useViewer } from './viewer-provider';

interface Active {
  run: string;
  ref: string | null; // reference key, or null when the hovered one is the source film
}

const SHOWN_PER_RUN = 9;
const PRIORITY = ['homage', 'inspired', 'visual', 'remake', 'talent', 'director', 'universe'];

export function ContactSheet({
  films,
  allKeys,
  jellyfinUrl,
  serverId,
}: {
  films: PortalFilm[];
  /** all films that have a map (to decide which frames link to the map, which to Jellyfin) */
  allKeys: Set<string>;
  jellyfinUrl?: string;
  serverId?: string;
}) {
  const { portalPath } = usePortal();
  const { t, rel, reason } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();
  const [active, setActive] = useState<Active | null>(null);
  // touch only: the frame tapped once ("run|ref"); a second tap on it follows the link
  const [tapped, setTapped] = useState<string | null>(null);
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none) and (pointer: coarse)');
    const on = () => setCoarse(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // when the last finger touched the screen: a click or focus right after it came from that tap
  const lastTouch = useRef(0);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') lastTouch.current = Date.now();
    };
    window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    return () => window.removeEventListener('pointerdown', onDown, { capture: true });
  }, []);
  const fromTouch = () => Date.now() - lastTouch.current < 1000;

  /** touch: first tap selects (and shows why), second tap opens. Returns true when the tap was used to select. */
  const tapSelect = (e: React.MouseEvent, run: string, ref: string | null) => {
    // keyboard and assistive-technology clicks have detail 0; they follow the link straight away
    if (!coarse || e.detail === 0 || !fromTouch()) return false;
    const id = `${run}|${ref ?? ''}`;
    if (tapped === id) return false;
    e.preventDefault();
    setTapped(id);
    setActive({ run, ref });
    return true;
  };
  // on touch, mouse events fire around a tap too; the tapped frame wins over them
  const hover = (a: Active | null) => {
    if (!coarse) setActive(a);
  };
  // focus: on touch screens only focus that did not come from a tap (keyboard, switch access) shows the reason
  const focusOn = (a: Active | null) => {
    if (!coarse) return setActive(a);
    if (a) {
      if (fromTouch()) return;
      setTapped(null);
      setActive(a);
    } else if (tapped === null) {
      setActive(null); // a tapped frame stays selected when focus leaves it, as before
    }
  };
  // the head caption keeps the touch instruction unless a keyboard has put focus on a frame
  const captionTouch = coarse && (!active || tapped !== null);

  const activeFilm = active ? films.find((f) => filmKey(f.mediaType, f.tmdbId) === active.run) : null;
  const activeRef: PortalRef | undefined =
    activeFilm && active?.ref ? activeFilm.refs.find((r) => filmKey(r.mediaType, r.tmdbId) === active.ref) : undefined;

  return (
    <section id="peta" className="ref-sheet" data-hover={active ? '' : undefined}>
      <div className="ref-sheet-head">
        <h2 className="ref-reveal">{t('sheet.heading')}</h2>
        {/* on touch the reason shows under the tapped row instead, so the caption keeps the instruction */}
        <p className="ref-caption" aria-live="polite">
          {captionTouch ? (
            t('sheet.captionTouch')
          ) : activeRef ? (
            <>
              <span className="ref-mark" style={{ '--c': REL_VAR[activeRef.relationship] } as React.CSSProperties} />
              <b>{activeRef.title}</b>
              {activeRef.year ? ` (${activeRef.year})` : ''}: {rel(activeRef.relationship, activeRef.direction, activeRef.kind)}. {reason(activeRef)}
            </>
          ) : activeFilm ? (
            t('sheet.film', {
              title: activeFilm.title,
              year: activeFilm.year ? ` (${activeFilm.year})` : '',
              n: activeFilm.count,
            })
          ) : (
            t('sheet.caption')
          )}
        </p>
      </div>

      {films.map((f, idx) => {
        const key = filmKey(f.mediaType, f.tmdbId);
        const srcPoster = posterOf(f, jellyfinUrl, 240);
        const refs = [...f.refs]
          .sort((a, b) => PRIORITY.indexOf(a.relationship) - PRIORITY.indexOf(b.relationship))
          .slice(0, SHOWN_PER_RUN);
        const href = portalPath(`/${f.mediaType}/${f.tmdbId}`) || '/';
        return (
          <div
            key={key}
            className="ref-run ref-reveal"
            style={{ '--d': `${Math.min(idx, 6) * 40}ms` } as React.CSSProperties}
            data-on={active?.run === key ? '' : undefined}
          >
            <div className="ref-run-title">
              <a href={href}>{f.title}</a>
              <span>
                {f.year ? `${f.year} · ` : ''}
                {t('sheet.meta', { n: f.count })}
              </span>
            </div>
            <div className="ref-frames">
              <a
                className="ref-frame ref-frame--src"
                href={href}
                onClick={(e) => tapSelect(e, key, null)}
                onMouseEnter={() => hover({ run: key, ref: null })}
                onMouseLeave={() => hover(null)}
                onFocus={() => focusOn({ run: key, ref: null })}
                onBlur={() => focusOn(null)}
                data-on={coarse && tapped === `${key}|` ? '' : undefined}
                aria-label={t('sheet.alt', { title: f.title })}
              >
                {srcPoster && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={srcPoster} alt={f.title} loading="lazy" draggable={false} />
                )}
              </a>
              {refs.map((r) => {
                const rk = filmKey(r.mediaType, r.tmdbId);
                const src = posterOf(r, jellyfinUrl, 240);
                const toMap = allKeys.has(rk);
                // an unmapped title's poster opens it in Jellyfin: only for a signed-in viewer, otherwise sign-in
                const gated = !toMap && !!r.jellyfinId && !!jellyfinUrl && viewer.status !== 'in';
                const link = toMap
                  ? portalPath(`/${r.mediaType}/${r.tmdbId}`) || '/'
                  : r.jellyfinId && jellyfinUrl && !gated
                    ? titlePlayHref(viewer.status === 'in' ? r.jellyfinId : null, config, watchUrl(r.jellyfinId, jellyfinUrl, serverId))
                    : '#';
                // handoff Play (lib/play-link.ts): same tab, named "Play {title}" (the relation stays after it)
                const play = isSameTabPlay(link);
                return (
                  <a
                    key={rk}
                    className="ref-frame"
                    href={link}
                    target={toMap || gated || play ? undefined : '_blank'}
                    rel={toMap || gated || play ? undefined : 'noopener'}
                    onClick={(e) => {
                      if (tapSelect(e, key, rk)) return;
                      if (gated) {
                        e.preventDefault();
                        viewer.openLogin('watch');
                      }
                    }}
                    data-on={active?.run === key && active.ref === rk ? '' : undefined}
                    onMouseEnter={() => hover({ run: key, ref: rk })}
                    onMouseLeave={() => hover(null)}
                    onFocus={() => focusOn({ run: key, ref: rk })}
                    onBlur={() => focusOn(null)}
                    aria-label={`${play ? t('hub.title.play.aria', { title: r.title }) : r.title}: ${rel(r.relationship, r.direction, r.kind)}`}
                  >
                    {src && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={src} alt={r.title} loading="lazy" draggable={false} />
                    )}
                  </a>
                );
              })}
            </div>
            {coarse && tapped?.startsWith(`${key}|`) && (
              <p className="ref-run-why" aria-live="polite">
                {(() => {
                  const r = tapped === `${key}|` ? undefined : f.refs.find((x) => `${key}|${filmKey(x.mediaType, x.tmdbId)}` === tapped);
                  if (!r) return t('sheet.film', { title: f.title, year: f.year ? ` (${f.year})` : '', n: f.count });
                  return (
                    <>
                      <span className="ref-mark" style={{ '--c': REL_VAR[r.relationship] } as React.CSSProperties} />
                      <b>{r.title}</b>
                      {r.year ? ` (${r.year})` : ''}: {rel(r.relationship, r.direction, r.kind)}. {reason(r)}
                    </>
                  );
                })()}{' '}
                <span className="ref-run-why-hint">{t('sheet.tapAgain')}</span>
              </p>
            )}
            <a className="ref-run-open" href={href} tabIndex={-1} aria-hidden="true">
              {t('sheet.open')}
            </a>
          </div>
        );
      })}
    </section>
  );
}
