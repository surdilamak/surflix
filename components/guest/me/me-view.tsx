/**
 * My Surflix (IA stage 2, S2-07): everything that belongs to the visitor on one page.
 * Sections: Requests · Asked about (following) · Watch later · Settings & help, with a local nav
 * (a scrolling segmented row on phones, the same row on desktop). `/me/<section>` renders this same
 * page, scrolled to and marking that section. Signed out, Requests still works for a cookie guest
 * (localStorage guestId); Following and Watch later show one line and Sign in.
 * Long lists end in "Show {n} more" inline; nothing here has a "See all" (review S2).
 *
 * ONE_DOMAIN (SITEWIDE-DIRECTION §6.3, MeViewOne below):
 *  - signed out: one panel on the room (a 5-poster mosaic, one heading as the h1, one sentence, Sign in + Get
 *    access; mosaic and words side by side from 1024), then Settings & help (no Account group: the panel holds
 *    the sign-in), with Help & contact out of its tile;
 *  - signed in: PageHeader, then from 1024 two columns: a sticky vertical section nav (3/12, the active link in
 *    ink) and the sections (max 720px). Below 1024 the pill row stays.
 */
'use client';

import { useEffect, useRef } from 'react';
import type { MosaicPoster } from '@/lib/me-mosaic';
import { useViewer } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { posterUrl } from '@/lib/jellyfin';
import { PageHeader } from '@/components/guest/page-header';
import './me-v3.css';
import Link from 'next/link';
import { useLang } from '@/components/connections/lang-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { RequestsSection } from './requests-section';
import { FollowingSection } from './following-section';
import { LaterSection } from './later-section';
import { SettingsSection } from './settings-section';
import { ME_SECTIONS, type MeSectionKey } from './sections';

/** land on the section from the URL once (hash #help is handled by the browser after render) */
function useLandOnSection(section: MeSectionKey | undefined, ready = true) {
  const scrolled = useRef(false);
  useEffect(() => {
    if (!section || !ready || scrolled.current) return;
    scrolled.current = true;
    const target = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
    (target ?? document.getElementById(section))?.scrollIntoView({ block: 'start' });
  }, [section, ready]);
}

function SectionNav({ section, className }: { section?: MeSectionKey; className: string }) {
  const { t } = useLang();
  return (
    <nav className={className} aria-label={t('hub.me.nav')}>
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
          {t(s.key === 'following' ? 'hub.me.section.following3' : s.label)}
        </Link>
      ))}
    </nav>
  );
}

/** the signed-out panel: posters, one heading (the page's h1), one sentence, Sign in + Get access */
function SignedOutPanel({ mosaic }: { mosaic: MosaicPoster[] }) {
  const { t } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();
  const base = config?.jellyfinUrl ?? '';
  return (
    <section className="me3-out" aria-labelledby="me3-out-h">
      {mosaic.length > 0 && (
        <ul className="me3-mosaic" role="list" aria-label={t('hub.me.out.mosaic')}>
          {mosaic.map((p) => (
            <li key={`${p.mediaType}:${p.tmdbId}`} className="me3-mosaic-cell" style={{ background: p.color }}>
              {base && (
                // Jellyfin poster from a runtime URL (as on Home); the cell's aspect-ratio reserves the box
                // eslint-disable-next-line @next/next/no-img-element
                <img src={posterUrl(p.jellyfinId, base, 160)} alt="" width={80} height={120} decoding="async" />
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="me3-out-text">
        <h1 id="me3-out-h" className="t-title">{t('hub.me.out.h')}</h1>
        <p className="t-lead me3-out-lead">{t('hub.me.out.lead')}</p>
        <div className="me3-out-actions">
          <button type="button" className="btn btn--primary btn--lg" onClick={() => viewer.openLogin()}>
            {t('hub.nav.signIn')}
          </button>
          <GetAccessButton className="btn btn--secondary btn--lg" />
        </div>
      </div>
    </section>
  );
}

function MeViewOne({ section, mosaic }: { section?: MeSectionKey; mosaic: MosaicPoster[] }) {
  const { t } = useLang();
  const viewer = useViewer();
  const status = viewer.status;
  useLandOnSection(section, status !== 'loading');

  if (status === 'out') {
    return (
      <div className="rq-wrap me3 me3--out">
        <SignedOutPanel mosaic={mosaic} />
        <div className="me3-out-settings">
          <SettingsSection v3 />
        </div>
      </div>
    );
  }
  return (
    <div className="rq-wrap me3">
      <PageHeader title={t('hub.me.title3')} />
      <div className="me3-cols">
        <SectionNav section={section} className="me3-side" />
        <div className="me3-main">
          <SectionNav section={section} className="rq2-me-nav me3-pills" />
          {status === 'in' && (
            <div className="rq2-me-body me3-body">
              <RequestsSection />
              <FollowingSection />
              <LaterSection />
              <SettingsSection v3 />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MeView({ section, mosaic }: { section?: MeSectionKey; mosaic?: MosaicPoster[] }) {
  const { t } = useLang();
  // IA v3 (ONE_DOMAIN): the page is "Your account" and Following is "Notified about" (copy deck §15)
  const one = useOneDomain();
  useLandOnSection(one ? undefined : section);
  if (one) return <MeViewOne section={section} mosaic={mosaic ?? []} />;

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
