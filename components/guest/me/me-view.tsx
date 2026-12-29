/**
 * My Surflix (IA stage 2, S2-07): everything that belongs to the visitor on one page.
 * Sections: Requests · Asked about (following) · Watch later · Settings & help, with a local nav
 * (a scrolling segmented row on phones, the same row on desktop). `/me/<section>` renders this same
 * page, scrolled to and marking that section. Signed out, Requests still works for a cookie guest
 * (localStorage guestId); Following and Watch later show one line and Sign in.
 * Long lists end in "Show {n} more" inline; nothing here has a "See all" (review S2).
 */
'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useLang } from '@/components/connections/lang-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { RequestsSection } from './requests-section';
import { FollowingSection } from './following-section';
import { LaterSection } from './later-section';
import { SettingsSection } from './settings-section';
import { ME_SECTIONS, type MeSectionKey } from './sections';

export function MeView({ section }: { section?: MeSectionKey }) {
  const { t } = useLang();
  // IA v3 (ONE_DOMAIN): the page is "Your account" and Following is "Notified about" (copy deck §15)
  const one = useOneDomain();
  const scrolled = useRef(false);

  // land on the section from the URL once (hash #help is handled by the browser after render)
  useEffect(() => {
    if (!section || scrolled.current) return;
    scrolled.current = true;
    const target = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
    (target ?? document.getElementById(section))?.scrollIntoView({ block: 'start' });
  }, [section]);

  return (
    <div className="rq-wrap rq2-me pb-16 pt-6 md:pt-10">
      <h1 className="rq2-title">{t(one ? 'hub.me.title3' : 'hub.me.title')}</h1>

      <nav className="rq2-me-nav mt-4 md:mt-6" aria-label={t('hub.me.nav')}>
        {ME_SECTIONS.map((s) => (
          <Link
            key={s.key}
            href={`/me/${s.key}`}
            scroll={false}
            replace
            aria-current={section === s.key ? 'location' : undefined}
            className="rq2-me-tab"
            onClick={() => document.getElementById(s.key)?.scrollIntoView({ block: 'start' })}
          >
            {t(one && s.key === 'following' ? 'hub.me.section.following3' : s.label)}
          </Link>
        ))}
      </nav>

      <div className="rq2-me-body">
        <RequestsSection />
        <FollowingSection />
        <LaterSection />
        <SettingsSection />
      </div>
    </div>
  );
}
