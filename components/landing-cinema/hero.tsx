/**
 * Cinematic landing · hero (landing-cinematic PLAN §3 M3; frames LC-01 to LC-04, LC-13, LC-14; INDEX v1.3 §1-2).
 *
 *  - Height: `--hero-h` (hero.css), also the parallax scroll range.
 *  - Backdrop: TMDB w1280 through next/image (`priority` = preload + fetchpriority high; the optimizer serves
 *    WebP/AVIF, sizes 100vw), over the title's dominant-colour field. It is never hidden before hydration (A1 F4:
 *    hiding it tied the LCP to the JS, 4.1s cold on a 4x CPU): an image that decodes first simply appears; one still
 *    loading when the page hydrates fades in once decoded; a cached one shows at once. A failed image leaves the
 *    colour field (the LC-04 look).
 *  - Scrim: the measured step per width from `data-step-d` (>=1280), `data-step-t` (768-1279), `data-step-p` (<768).
 *  - Text: H1, sub, Open catalog (accent), Sign in (secondary), and "Have an invitation? Get access" (opens the
 *    Get access dialog). Load sequence (MOTION §6) in CSS, so it never waits for hydration or the image.
 *  - Credit "On Surflix · Title (year)" -> /title/{type}/{id}: bottom-right from 768; on phones under the invite
 *    line, in the darkest part of the bottom scrim (A1 F1: above the H1 it sat on the bright image, 1.6-3.1:1).
 *  - `hero === null` (no pool title in the library, or the DB is down): the plain room (LC-03), text only.
 * The root carries `data-lp-hero`: the float bar's Get access CTA appears once it has left the view.
 */
'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import { tmdbImage } from '@/lib/utils';
import type { CinemaHero } from '@/lib/landing-cinema';
import './hero.css';

type Style = React.CSSProperties & Record<`--${string}`, string | number>;

/**
 * next/image over its parent's colour field. Server render = 'ssr' (visible: paints as soon as it decodes, before
 * any JS). At hydration: already decoded -> 'cached' (no fade); still loading -> 'wait' (hidden), then 'in' fades it.
 */
function Backdrop({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'ssr' | 'wait' | 'in' | 'cached' | 'error'>('ssr');
  useEffect(() => {
    const img = ref.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) setState('cached');
    else setState((s) => (s === 'ssr' ? 'wait' : s));
  }, []);
  return (
    <Image
      ref={ref}
      src={src}
      alt=""
      width={1280}
      height={720}
      priority
      fetchPriority="high"
      sizes="100vw"
      className="lc-hero-img"
      data-img={state}
      onLoad={() => setState((s) => (s === 'cached' ? s : 'in'))}
      onError={() => setState('error')}
    />
  );
}

export function CinemaHeroSection({ hero }: { hero: CinemaHero | null }) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const backdrop = hero ? tmdbImage(hero.backdropPath, 'w1280') : null;
  const credit = hero
    ? hero.year != null
      ? t('hub.landing.hero.credit', { title: hero.title, year: hero.year })
      : t('hub.landing.hero.credit', { title: hero.title, year: '' }).replace(/\s*\(\)\s*$/, '')
    : null;
  const style: Style | undefined = hero ? { '--hero-field': hero.color } : undefined;
  const signIn = () => viewer?.openLogin();

  return (
    <section
      className="lc-hero"
      data-lp-hero=""
      data-plain={hero ? undefined : ''}
      data-step-d={hero?.steps.d}
      data-step-t={hero?.steps.t}
      data-step-p={hero?.steps.p}
      style={style}
      aria-labelledby="lc-h1"
    >
      {backdrop && (
        <div className="lc-hero-media" aria-hidden="true">
          <Backdrop src={backdrop} />
        </div>
      )}
      <div className="lc-scrim" aria-hidden="true" />
      <div className="lc-hero-copy">
        <div className="lc-hero-inner">
          <h1 id="lc-h1" className="lc-display lc-load" style={{ '--i': 0 } as Style}>
            {t('hub.home3.h1')}
          </h1>
          <p className="lc-lead lc-hero-sub lc-load" style={{ '--i': 1 } as Style}>
            {t('hub.landing.hero.sub')}
          </p>
          <div className="lc-load" style={{ '--i': 2 } as Style}>
            <div className="lc-ctas">
              <Link href="/catalog" className="lc-btn lc-btn--primary">
                {t('hub.home3.cta.catalog')}
              </Link>
              <button type="button" className="lc-btn lc-btn--secondary" onClick={signIn}>
                {t('hub.nav.signIn')}
              </button>
            </div>
            {/* one control, the whole line (LC-01 pin 4): "Have an invitation?" + "Get access" side by side */}
            <GetAccessButton className="lc-invite">
              {t('hub.landing.hero.invite')} {t('access.link')}
            </GetAccessButton>
            {hero && credit && (
              <Link href={hero.href} className="lc-credit lc-credit--phone">
                {credit}
              </Link>
            )}
          </div>
        </div>
      </div>
      {hero && credit && (
        <Link href={hero.href} className="lc-credit lc-credit--wide">
          {credit}
        </Link>
      )}
    </section>
  );
}
