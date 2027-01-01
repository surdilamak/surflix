/**
 * Cinematic landing · the text sections (landing-cinematic PLAN §3 M4; LC-07 sections 2.2, 2.3, 2.6, 2.8; LC-09).
 *
 *  - ValueBand: the H2 + six items, no tiles and no icons; 3 x 2 from 1280, 2 x 3 from 768, one column on phones.
 *    The heading and the list reveal once (components/reveal.tsx); the items rise with the shared stagger.
 *  - Devices: text 5/12, a 2 x 2 grid of flat tiles 7/12 (stacked below 1280). The tiles are not links: no hover,
 *    no cursor, no focus stop. The grid reveals as one unit.
 *  - Faq: native <details> on surface tiles, all closed, chevron turns 180°, the open/close animates through
 *    ::details-content where supported (text-sections.css). Answers never reveal on scroll (MOTION §7).
 *  - FooterLine: the line, the house rule, Terms · Privacy · Help & contact, and EN / ID.
 * Copy: hub.landing.* (Nadia, lib/i18n-hub.ts) plus the existing footer keys.
 */
'use client';

import { ChevronDown, MonitorSmartphone, Smartphone, TabletSmartphone, Tv } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { LangToggle } from '@/components/site-bar-v3';
import { usePortal } from '@/lib/hooks/use-portal';
import './text-sections.css';

type Style = React.CSSProperties & Record<`--${string}`, string | number>;

const VALUES: Array<[string, string]> = [
  ['hub.landing.v1.t', 'hub.landing.v1.l'],
  ['hub.landing.v2.t.b', 'hub.landing.v2.l.b'],
  ['hub.landing.v3.t', 'hub.landing.v3.l'],
  ['hub.landing.v4.t', 'hub.landing.v4.l'],
  ['hub.landing.v5.t', 'hub.landing.v5.l'],
  ['hub.landing.v6.t', 'hub.landing.v6.l'],
];

export function ValueBand() {
  const { t } = useLang();
  return (
    <section className="lc-sec lc-values" aria-labelledby="lc-why">
      {/* no reveal: on laptops this heading is the hero's peek, part of the first screen (MOTION §7: the load
          sequence owns it); hidden by the reveal it would show as nothing in the bottom 10% of the viewport */}
      <h2 id="lc-why" className="lc-h2">
        {t('hub.landing.why.h')}
      </h2>
      <ul className="lc-value-grid" role="list" data-rv>
        {VALUES.map(([title, line], i) => (
          <li key={title} data-rv-item style={{ '--i': Math.min(i, 5) } as Style}>
            <h3 className="lc-value-t">{t(title)}</h3>
            <p className="lc-body">{t(line)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const DEVICES = [
  { key: 'hub.landing.dev.appletv', Icon: Tv },
  { key: 'hub.landing.dev.ios', Icon: Smartphone },
  { key: 'hub.landing.dev.android', Icon: TabletSmartphone },
  { key: 'hub.landing.dev.androidtv', Icon: MonitorSmartphone },
] as const;

export function Devices() {
  const { t } = useLang();
  return (
    <section className="lc-sec lc-devices" aria-labelledby="lc-dev">
      <div className="lc-dev-text" data-rv>
        <h2 id="lc-dev" className="lc-h2">
          {t('hub.landing.dev.h')}
        </h2>
        <p className="lc-body lc-dev-lead">{t('hub.landing.dev.lead')}</p>
        <p className="lc-small lc-dev-note">{t('hub.landing.dev.infuse')}</p>
        <p className="lc-small lc-dev-note">{t('hub.landing.dev.after')}</p>
      </div>
      {/* flat tiles, not links: the grid reveals as one unit */}
      <ul className="lc-dev-grid" role="list" data-rv>
        {DEVICES.map(({ key, Icon }) => (
          <li key={key} className="lc-dev-tile">
            <Icon aria-hidden="true" />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FAQ: Array<[string, string]> = [
  ['hub.landing.faq.1.q', 'hub.landing.faq.1.a'],
  ['hub.landing.faq.2.q', 'hub.landing.faq.2.a'],
  ['hub.landing.faq.3.q', 'hub.landing.faq.3.a'],
  ['hub.landing.faq.4.q', 'hub.landing.faq.4.a.b'],
  ['hub.landing.faq.5.q', 'hub.landing.faq.5.a'],
  ['hub.landing.faq.6.q', 'hub.landing.faq.6.a'],
];

export function Faq() {
  const { t } = useLang();
  return (
    <section className="lc-sec lc-faq" aria-labelledby="lc-faq-h">
      <h2 id="lc-faq-h" className="lc-h2" data-rv>
        {t('hub.landing.faq.h')}
      </h2>
      <div className="lc-faq-list">
        {FAQ.map(([q, a]) => (
          <details key={q} className="lc-faq-item">
            <summary className="lc-faq-q">
              <span>{t(q)}</span>
              <ChevronDown className="lc-faq-chev" aria-hidden="true" />
            </summary>
            <p className="lc-body lc-faq-a">{t(a)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function FooterLine() {
  const { t } = useLang();
  const { homeHref } = usePortal();
  return (
    <footer className="lc-sec lc-foot">
      <p className="lc-foot-line">{t('hub.landing.footer.line')}</p>
      <p className="lc-small">
        {t('hub.footer.rule')} {t('hub.footer.ruleText')}
      </p>
      <div className="lc-foot-links">
        <a href={homeHref('/terms')}>{t('hub.footer.terms')}</a>
        <a href={homeHref('/privacy')}>{t('hub.footer.privacy')}</a>
        <a href={homeHref('/help')}>{t('hub.me.help.title')}</a>
        <LangToggle className="lc-foot-lang" />
      </div>
    </footer>
  );
}
