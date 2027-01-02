/**
 * Preview image (1200x630) for a title page or film map: poster on the left, title, connection count, and the three
 * strongest connections on the right. Used by the /api/og/[type]/[id] and /api/og/default routes.
 * The Bricolage Grotesque font is read from public/fonts (included in the standalone image).
 */
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { relLabel, translate, type Lang } from '@/lib/i18n';
import { REL_COLOR } from '@/lib/portal-data';

/** Footer text on the cards: the one site. */
const cardHost = () => 'surflix.my.id';

const W = 1200;
const H = 630;
const BG = '#05070a';
const INK = '#ffffff';
const MUTED = '#a9aebd';
const ACCENT = '#ff5200';

let fonts: Array<{ name: string; data: Buffer; weight: 400 | 600; style: 'normal' }> | null = null;
function loadFonts() {
  if (fonts) return fonts;
  const dir = path.join(process.cwd(), 'public', 'fonts');
  try {
    fonts = ([400, 600] as const).map((weight) => ({
      name: 'Bricolage',
      data: fs.readFileSync(path.join(dir, `bricolage-${weight}.woff`)),
      weight,
      style: 'normal' as const,
    }));
  } catch {
    fonts = [];
  }
  return fonts;
}

async function fetchPoster(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? 'image/jpeg';
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch {
    return null;
  }
}

export interface OgFilm {
  title: string;
  year: number | null;
  connections: number;
  posterUrl: string | null;
  related: Array<{ relationship: string; direction: 'out' | 'in'; title: string; year: number | null }>;
  /** for a title without a map: a one-line score summary and the start of the synopsis */
  scores?: string;
  synopsis?: string;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A PNG from Satori can be 400 KB+ when there is a photo; WhatsApp skips large previews. JPEG at quality 82 is only about 80 KB. */
async function asJpeg(res: ImageResponse): Promise<Response> {
  const png = Buffer.from(await res.arrayBuffer());
  const jpg = await sharp(png).flatten({ background: BG }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpg), { headers: { ...headers, 'content-type': 'image/jpeg' } });
}

const headers = { 'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' };

export async function filmCard(f: OgFilm): Promise<Response> {
  const poster = await fetchPoster(f.posterUrl);
  const f2 = loadFonts();
  const titleSize = f.title.length > 38 ? 54 : f.title.length > 22 ? 64 : 76;
  return asJpeg(new ImageResponse(
    (
      <div style={{ width: W, height: H, display: 'flex', background: BG, color: INK, fontFamily: 'Bricolage', padding: 56 }}>
        <div
          style={{
            width: 342, height: 518, display: 'flex', borderRadius: 8, overflow: 'hidden', flexShrink: 0,
            background: '#17171a', alignItems: 'center', justifyContent: 'center',
          }}
        >
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} width={342} height={518} style={{ objectFit: 'cover' }} alt="" />
          ) : (
            <div style={{ display: 'flex', fontSize: 28, color: MUTED, padding: 24, textAlign: 'center' }}>{clip(f.title, 40)}</div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 56, flex: 1, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: ACCENT, letterSpacing: -0.5 }}>Surflix</div>
            <div style={{ display: 'flex', fontSize: titleSize, fontWeight: 600, lineHeight: 1.02, letterSpacing: -2.4, marginTop: 22 }}>
              {clip(f.title, 56)}
            </div>
            <div style={{ display: 'flex', fontSize: 30, color: MUTED, marginTop: 18 }}>
              {f.year ? <span style={{ display: 'flex', marginRight: 14 }}>{f.year}</span> : null}
              {/* title pages use this card too, so a title with no map and no scores shows the year alone, never the
                  Reference-era "map in progress" (code review F3) */}
              {f.year && (f.connections > 0 || f.scores) ? <span style={{ display: 'flex', marginRight: 14 }}>·</span> : null}
              {f.connections > 0 ? (
                <span style={{ display: 'flex', color: INK }}>
                  {f.connections} {f.connections === 1 ? 'connection' : 'connections'}
                </span>
              ) : f.scores ? (
                <span style={{ display: 'flex' }}>{clip(f.scores, 52)}</span>
              ) : null}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {f.related.length === 0 && f.synopsis ? (
              <div style={{ display: 'flex', fontSize: 30, lineHeight: 1.35, color: INK }}>{clip(f.synopsis, 210)}</div>
            ) : null}
            {f.related.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', fontSize: 28, marginTop: i ? 14 : 0 }}>
                <div style={{ display: 'flex', width: 14, height: 14, borderRadius: 14, background: REL_COLOR[r.relationship] ?? MUTED, marginRight: 16, flexShrink: 0 }} />
                <div style={{ display: 'flex', color: MUTED, marginRight: 12, flexShrink: 0, whiteSpace: 'nowrap' }}>{relLabel('en', r.relationship, r.direction)}</div>
                <div style={{ display: 'flex', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {clip(r.title, 24)}
                  {r.year ? ` (${r.year})` : ''}
                </div>
              </div>
            ))}
            <div style={{ display: 'flex', fontSize: 22, color: MUTED, marginTop: 28 }}>{cardHost()}</div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: f2, headers }
  ));
}

export async function defaultCard(): Promise<Response> {
  const f2 = loadFonts();
  return asJpeg(new ImageResponse(
    (
      <div
        style={{
          width: W, height: H, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: BG, color: INK,
          fontFamily: 'Bricolage', padding: 72,
        }}
      >
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, color: ACCENT }}>Surflix</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 132, fontWeight: 600, lineHeight: 0.95, letterSpacing: -6 }}>Every film</div>
          <div style={{ display: 'flex', fontSize: 132, fontWeight: 600, lineHeight: 0.95, letterSpacing: -6 }}>leaves a trail.</div>
          <div style={{ display: 'flex', fontSize: 30, color: MUTED, marginTop: 28 }}>
            Homages, borrowed looks, shared directors and shared universes.
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 22, color: MUTED }}>{cardHost()}</div>
      </div>
    ),
    { width: W, height: H, fonts: f2, headers }
  ));
}

/**
 * Site card for link previews of surflix.my.id (WhatsApp, Telegram, X): a film still behind a dark scrim, the
 * wordmark and the landing hero copy. Replaces the transparent logo PNG, which chat apps drew on white.
 * One fixed still (not the per-session hero pick) so the preview a chat app caches stays the same. The rendered
 * JPEG is kept in memory per language; a failed backdrop fetch renders the card on the plain dark field instead.
 */
const SITE_STILL = 'https://image.tmdb.org/t/p/w1280/DZ5KkiZmBbnzHnCRouh2P0s9b3.jpg'; // Dune: Part Two, from HERO_POOL
const siteCache = new Map<Lang, Buffer>();

function wordmark(): string | null {
  try {
    const png = fs.readFileSync(path.join(process.cwd(), 'public', 'logo-wordmark.png'));
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return null;
  }
}

export async function siteCard(lang: Lang): Promise<Response> {
  const jpegHeaders = { ...headers, 'content-type': 'image/jpeg' };
  const hit = siteCache.get(lang);
  if (hit) return new Response(new Uint8Array(hit), { headers: jpegHeaders });

  const [still, logo] = [await fetchPoster(SITE_STILL), wordmark()];
  // "Lights down. Pick something good." -> two lines at the first sentence break
  const h1 = translate(lang, 'hub.landing.hero.h1');
  const cut = h1.search(/[.,] /);
  const lines = cut > 0 ? [h1.slice(0, cut + 1), h1.slice(cut + 2)] : [h1];
  const sub = lang === 'id' ? 'Film dan serial pilihan buat teman dan keluarga. Tanpa iklan.' : 'Hand-picked films and series for friends and family. No ads.';
  const tags = lang === 'id' ? 'Tonton · Request · Jelajahi' : 'Watch · Request · Explore';

  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: '#0d0d0f', color: INK, fontFamily: 'Bricolage' }}>
        {still ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={still} width={W} height={H} style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, objectFit: 'cover' }} alt="" />
        ) : null}
        <div
          style={{
            position: 'absolute', left: 0, top: 0, width: W, height: H, display: 'flex',
            backgroundImage: 'linear-gradient(90deg, rgba(13,13,15,0.97) 0%, rgba(13,13,15,0.9) 38%, rgba(13,13,15,0.45) 70%, rgba(13,13,15,0.15) 100%)',
          }}
        />
        <div
          style={{
            position: 'absolute', left: 0, top: 0, width: W, height: H, display: 'flex',
            backgroundImage: 'linear-gradient(0deg, rgba(13,13,15,0.85) 0%, rgba(13,13,15,0) 40%)',
          }}
        />
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: W, height: H, padding: '64px 72px' }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={262} height={72} alt="" />
          ) : (
            <div style={{ display: 'flex', fontSize: 40, fontWeight: 600, color: ACCENT }}>Surflix</div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 900 }}>
            {lines.map((l, i) => (
              <div key={i} style={{ display: 'flex', fontSize: 80, fontWeight: 600, lineHeight: 1.0, letterSpacing: -3 }}>{l}</div>
            ))}
            <div style={{ display: 'flex', fontSize: 30, color: '#c9c9cf', marginTop: 26, lineHeight: 1.3, maxWidth: 720 }}>{sub}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 24 }}>
            <div style={{ display: 'flex', fontWeight: 600 }}>surflix.my.id</div>
            <div style={{ display: 'flex', width: 6, height: 6, borderRadius: 6, background: ACCENT, margin: '0 16px' }} />
            <div style={{ display: 'flex', color: '#c9c9cf' }}>{tags}</div>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: loadFonts() }
  );
  const png = Buffer.from(await res.arrayBuffer());
  const jpg = await sharp(png).flatten({ background: '#0d0d0f' }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
  if (still) siteCache.set(lang, jpg); // retry the backdrop next time if it failed
  return new Response(new Uint8Array(jpg), { headers: jpegHeaders });
}
