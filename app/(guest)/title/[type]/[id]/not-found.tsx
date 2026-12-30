/**
 * 404 for the title page (copy §16.4): an unknown id, a wrong type, a bad id, or the one-domain flag off.
 * Search the catalog (Primary) + Back to the start (Text). Next adds <meta name="robots" content="noindex"> to a
 * 404 itself, so this metadata sets `robots: null` (drops the root layout's tag): one robots meta, not two (QA L5).
 * The X-Robots-Tag header (next.config.js) still says noindex, nofollow, noarchive. Title: "Title not found · Surflix".
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { translate } from '@/lib/i18n';
import { getServerLang } from '@/lib/lang-server';
import { tpBtn } from '@/components/title/tp-btn';
import '@/components/title/status-tile.css';
import '@/components/title/title-page.css';

/** "Title not found · Surflix" in the visitor's language (copy §16.3) */
export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  return { title: translate(lang, 'hub.title.meta.notfound'), robots: null };
}

export default async function TitleNotFound() {
  const lang = await getServerLang();
  const t = (k: string) => translate(lang, k);
  return (
    <div className="tp-page tp-page--error">
      <section className="tp-error" aria-labelledby="tp-error-h">
        <h1 id="tp-error-h" className="tp-error-h">
          {t('hub.title.nf.title')}
        </h1>
        <p className="tp-error-body">{t('hub.title.nf.body')}</p>
        <div className="tp-actions">
          <Link href="/catalog" className={tpBtn('primary')}>
            {t('hub.title.nf.cta')}
          </Link>
          <Link href="/" className={tpBtn('text')}>
            {t('err.home')}
          </Link>
        </div>
      </section>
    </div>
  );
}
