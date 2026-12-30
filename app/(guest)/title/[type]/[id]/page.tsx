/**
 * The title page `/title/{movie|tv}/{id}` (TITLE-PAGE-PLAN.md §1 and wave 3 M5; TITLE-PAGE.md v3.1).
 * Server component under the guest layout: bar, tabs and footer come from the shell.
 *
 *  - Data: `getTitlePage(type, id, lang)` (lib/title-page.ts), one server call, nothing fetched for first paint.
 *    Only the per-viewer status block (TitleStatus) asks the existing routes from the browser.
 *  - ok       -> hero (backdrop, poster, display title, facts, status, synopsis, Copy link) + sections
 *  - partial  -> the same hero from our own data, `hub.title.partial` + Try again in place of the synopsis
 *  - down     -> "This title isn't loading right now" + Try again (TitleDown)
 *  - notFound -> notFound(): the segment's not-found.tsx (Search the catalog, Back to the start)
 *  - `?retry=1` ("Try again"): this render runs the loader with `{ retry: true }`, so a cached Jellyseerr failure
 *    is skipped; the client then drops the parameter (DropRetryParam). It is done in the page render itself, not
 *    in a server action, so the page reads the result it just fetched.
 *
 * One-domain only (plan §1.3). With the ONE_DOMAIN flag off, /title/... is a 404: every link the page holds
 * (/catalog, /me/requests, /explore/...) is a one-domain path, and the split-host mode is being removed.
 * Dark deploy: nothing links here yet (wave 4).
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { headers } from 'next/headers';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { translate, type Lang } from '@/lib/i18n';
import { getServerLang } from '@/lib/lang-server';
import { oneDomain } from '@/lib/nav-flag';
import { ogUrl } from '@/lib/og-url';
import { getTitlePage } from '@/lib/title-page';
import type { TitleDetails, TitlePageData, TitleType } from '@/lib/title-page-types';
import { TitleHero } from '@/components/title/title-hero';
import { TitleSections } from '@/components/title/title-sections';
import { DropRetryParam, TitleDown } from '@/components/title/title-errors';
import '@/components/title/title-page.css';

export const dynamic = 'force-dynamic';

type Params = { type: string; id: string };
type Search = { retry?: string | string[] };
type Props = { params: Promise<Params>; searchParams: Promise<Search> };

/** a valid type and a positive integer id, or null (-> 404) */
function parse(p: Params): { type: TitleType; id: number } | null {
  if (p.type !== 'movie' && p.type !== 'tv') return null;
  if (!/^[1-9]\d{0,9}$/.test(p.id)) return null;
  return { type: p.type, id: Number(p.id) };
}

const MINUTE = 60 * 1000;
/**
 * Per-IP limit on page renders (S1). Memoised per request so generateMetadata and the page count once.
 * Over the limit the page renders the `down` state: never a 404, and Jellyseerr is not called.
 * `?retry=1` has its own, stricter budget. A rate-limit table error lets the request through.
 */
const overLimit = cache(async (retry: boolean): Promise<boolean> => {
  try {
    const ip = getClientIp(await headers());
    const page = await checkRateLimit({ ipAddress: ip, endpoint: 'title-page', max: 60, windowMs: MINUTE });
    if (!page.allowed) return true;
    if (!retry) return false;
    return !(await checkRateLimit({ ipAddress: ip, endpoint: 'title-retry', max: 10, windowMs: MINUTE })).allowed;
  } catch {
    return false;
  }
});

async function load({ params, searchParams }: Props): Promise<{ lang: Lang; data: TitlePageData; type: TitleType; id: number; retry: boolean } | null> {
  const parsed = parse(await params);
  if (!parsed || !(await oneDomain())) return null;
  const retry = (await searchParams).retry === '1';
  const lang = await getServerLang();
  const data: TitlePageData = (await overLimit(retry)) ? { kind: 'down' } : await getTitlePage(parsed.type, parsed.id, lang, { retry });
  return { lang, data, retry, ...parsed };
}

/** copy §16.3: "{title} ({year}) · Surflix", series "{title} (series, {year}) · Surflix"; no year drops it */
function pageTitle(lang: Lang, type: TitleType, title: string, year: number | null): string {
  const key = type === 'tv' ? 'hub.title.meta.series' : 'hub.title.meta.film';
  if (year) return translate(lang, key, { title, year });
  const tpl = translate(lang, key).replace(type === 'tv' ? ', {year}' : ' ({year})', '');
  return tpl.replace('{title}', () => title);
}

/** cut at a word to `max` characters, ending with "…" */
function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}

function description(lang: Lang, d: Pick<TitleDetails, 'type' | 'title' | 'year'> & { overview?: string | null }): string {
  const label = pageTitle(lang, d.type, d.title, d.year).replace(/ · Surflix$/, '');
  if (d.overview) return clip(`${label}: ${d.overview.replace(/\s+/g, ' ').trim()}`, 155);
  const key = d.type === 'tv' ? 'hub.title.meta.fallback.series' : 'hub.title.meta.fallback.film';
  if (d.year) return translate(lang, key, { title: d.title, year: d.year });
  return translate(lang, key).replace(' ({year})', '').replace('{title}', () => d.title);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const r = await load(props);
  // 404: throw here too, so the response is the segment's not-found page (a page-only notFound() with blocking
  // metadata returned Next's empty error shell). Next adds <meta name="robots" content="noindex"> to it.
  if (!r || r.data.kind === 'notFound') notFound();
  if (r.data.kind === 'down') {
    return { title: translate(r.lang, 'hub.title.meta.notfound'), robots: { index: false, follow: false } };
  }
  const { lang } = r;
  const d = r.data.details;
  const title = pageTitle(lang, d.type, d.title, d.year);
  const desc = description(lang, { ...d, overview: r.data.kind === 'ok' ? r.data.details.overview : null });
  const image = d.connections.total > 0 ? `/api/og/${d.type}/${d.tmdbId}` : '/api/og/default';
  const url = await ogUrl();
  return {
    title,
    description: desc,
    openGraph: {
      title,
      description: desc,
      type: 'website',
      siteName: 'Surflix',
      ...(url ? { url } : {}),
      images: [{ url: image, width: 1200, height: 630, alt: d.title }],
    },
    twitter: { card: 'summary_large_image', title, description: desc, images: [image] },
  };
}

export default async function TitlePage(props: Props) {
  const r = await load(props);
  if (!r || r.data.kind === 'notFound') notFound();
  const { lang, data } = r;
  const drop = r.retry ? <DropRetryParam /> : null;

  if (data.kind === 'down')
    return (
      <>
        {drop}
        <TitleDown type={r.type} id={r.id} />
      </>
    );

  return (
    <div className="tp-page">
      {drop}
      <TitleHero data={data} lang={lang} />
      {data.kind === 'ok' ? (
        <TitleSections details={data.details} lang={lang} />
      ) : (
        // partial: the sections that come from our own data (connections, watch order) still show
        <TitleSections
          details={{
            ...data.details,
            seasons: null,
            seasonsCount: null,
            episodesCount: null,
            director: null,
            creators: null,
            cast: [],
            studio: [],
            network: [],
          }}
          lang={lang}
        />
      )}
    </div>
  );
}
