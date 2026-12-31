/**
 * Footer — logo, library stats, house rule
 * Uses runtime config from /api/config (works in Next.js standalone)
 */
'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { homeWatchHref } from '@/lib/play-link';
import { useLang } from '@/components/connections/lang-provider';
import { usePortal } from '@/lib/hooks/use-portal';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';
import { Icons } from './icons';

/**
 * `v2` (IA stage 2 bar only): adds a Help & contact link and hides the Jellyfin link unless the
 * viewer is signed in (same rule as the bar's Watch). v1 renders exactly as before.
 * One domain + signed out, from 1024: the Language switch sits at the end of the links (IA-V3 §10.9
 * item 4, Figma 127:5217 / 128:5668), since the v3 bar has no EN/ID and there is no account menu yet.
 * Below 1024 the Account sheet carries it, signed in or out.
 */
export function Footer({ v2 = false }: { v2?: boolean } = {}) {
  const config = useAppConfig();
  const viewer = useViewerOptional();
  const { t, lang, setLang } = useLang();
  const { homeHref } = usePortal();
  const one = useOneDomain();
  const [stats, setStats] = useState<{ moviesCount: number; seriesCount: number } | null>(null);

  useEffect(() => {
    fetch('/api/library-stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStats({ moviesCount: data.moviesCount, seriesCount: data.seriesCount });
      })
      .catch(() => {});
  }, []);

  const jellyfinUrl = config?.jellyfinUrl;
  const showWatch = !!jellyfinUrl && (!v2 || viewer?.status === 'in');
  const showLang = one && v2 && viewer?.status === 'out';

  return (
    <footer className="rq-footer">
      <div className="rq-wrap">
        <div className="rq-tile flex flex-col gap-6 p-5 md:flex-row md:items-end md:justify-between md:p-6">
          <div className="flex flex-col items-start gap-2">
            <Image src="/logo-wordmark.png" alt="Surflix" width={1354} height={372} className="h-8 w-auto" />
            <p className="rq-small text-rq-muted">
              {/* One domain: the frame's brand line, no portal name and no counts (the Home figures carry them). */}
              {one ? t('hub.footer.name3') : t('hub.name')}
              {!one && stats && (stats.moviesCount > 0 || stats.seriesCount > 0) &&
                ` · ${t('hub.footer.stats', { m: stats.moviesCount.toLocaleString(), s: stats.seriesCount.toLocaleString() })}`}
            </p>
          </div>

          <div className="flex flex-col gap-2 md:items-end">
            <p className="rq-small flex items-center gap-2 text-rq-muted">
              <Icons.Info className="h-4 w-4 shrink-0 text-rq-accent" />
              <span>
                <span className="text-white">{t('hub.footer.rule')}</span> {t('hub.footer.ruleText')}
              </span>
            </p>
            {showWatch && (
              <a href={homeWatchHref(config, jellyfinUrl)} target="_blank" rel="noopener" className="rq-small inline-flex min-h-11 items-center gap-1.5 text-white hover:text-white">
                {t('hub.footer.open')}
                <Icons.ArrowUpRight className="h-4 w-4" />
              </a>
            )}
            {/* Legal pages are owned by the apex: homeHref() points to surflix.my.id from
                any subdomain, so there is no redirect. */}
            <nav className="rq-small flex flex-wrap gap-x-4 text-rq-muted md:justify-end">
              <a href={homeHref('/terms')} className="-mx-1 inline-flex min-h-11 items-center px-1 hover:text-white">{t('hub.footer.terms')}</a>
              <a href={homeHref('/privacy')} className="-mx-1 inline-flex min-h-11 items-center px-1 hover:text-white">{t('hub.footer.privacy')}</a>
              {v2 ? (
                <a href="/me/settings#help" className="-mx-1 inline-flex min-h-11 items-center px-1 hover:text-white">{t('hub.me.help.title')}</a>
              ) : (
                <a href="mailto:admin@surflix.my.id" className="-mx-1 inline-flex min-h-11 items-center px-1 hover:text-white">{t('hub.footer.contact')}</a>
              )}
              {showLang && (
                <span className="hidden items-center gap-3 lg:inline-flex">
                  <span aria-hidden="true">{t('hub.footer.lang')}</span>
                  <span className="inline-flex rounded-rq bg-rq-raised" role="group" aria-label={t('pb.lang')}>
                    {(['en', 'id'] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        aria-pressed={lang === l}
                        onClick={() => setLang(l)}
                        className={`min-h-11 min-w-11 rounded-rq px-2 font-medium ${lang === l ? 'bg-rq-raised-hover text-white' : 'text-rq-muted hover:text-white'}`}
                      >
                        {l.toUpperCase()}
                      </button>
                    ))}
                  </span>
                </span>
              )}
            </nav>
          </div>
        </div>
      </div>
    </footer>
  );
}
