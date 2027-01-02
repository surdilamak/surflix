/**
 * Privacy Notice (UX audit 2027-01 M1): rewritten for the account model (Jellyfin sign-in, Watch later, Notify me) and
 * bilingual. Text lives in lib/i18n-hub.ts under `legal.privacy.*` (Nadia's deck, .geeky/content/UX-AUDIT-COPY.md,
 * with the owner's decisions: Cloudflare is described only as the connection path, deletion covers the Jellyfin
 * account, the Play handoff cookie is listed). Language: ?lang= wins, then the `surflix_lang` cookie, then the browser.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { getServerLang } from '@/lib/lang-server';
import { translate, type Lang } from '@/lib/i18n';
import { LegalLangSwitch } from '../lang-switch';

const MAIL = 'admin@surflix.my.id';

type Props = { searchParams: Promise<{ lang?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const lang = await getServerLang((await searchParams).lang);
  return {
    title: `${translate(lang, 'legal.privacy.title')} · Surflix`,
    description: translate(lang, 'legal.privacy.meta'),
    alternates: { canonical: 'https://surflix.my.id/privacy' },
  };
}

/** `**bold**` and `[admin@surflix.my.id]` in the dictionary text become <strong> and a mail link */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\[[^\]]+\])/g).map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith('[') && part.endsWith(']')) return <a key={i} href={`mailto:${part.slice(1, -1)}`}>{part.slice(1, -1)}</a>;
        return part;
      })}
    </>
  );
}

export default async function PrivacyPage({ searchParams }: Props) {
  const lang: Lang = await getServerLang((await searchParams).lang);
  const t = (k: string) => translate(lang, `legal.privacy.${k}`);
  const P = ({ k }: { k: string }) => (
    <p>
      <Rich text={t(k)} />
    </p>
  );
  const List = ({ keys }: { keys: string[] }) => (
    <ul>
      {keys.map((k) => (
        <li key={k}>
          <Rich text={t(k)} />
        </li>
      ))}
    </ul>
  );

  return (
    <main className="lg-wrap" lang={lang}>
      <div className="lg-top">
        <Link href="/" className="lg-back">← Surflix</Link>
        <LegalLangSwitch lang={lang} label={t('lang')} path="/privacy" />
      </div>
      <h1>{t('title')}</h1>
      <p className="lg-lede">{t('lede')}</p>
      <p className="lg-updated">{t('updated')}</p>

      <div className="lg-note">
        <P k="note" />
      </div>

      <h2>{t('h.signin')}</h2>
      <P k="signin.1" />
      <List keys={['signin.2', 'signin.3', 'signin.4', 'signin.5']} />

      <h2>{t('h.use')}</h2>
      <List keys={['use.req', 'use.remark', 'use.later', 'use.notify', 'use.bell', 'use.admin']} />

      <h2>{t('h.push')}</h2>
      <P k="push" />

      <h2>{t('h.device')}</h2>
      <List keys={['device.lang', 'device.ann', 'device.notif', 'device.hero', 'device.name']} />
      <P k="device.foot" />

      <h2>{t('h.server')}</h2>
      <List keys={['server.ip', 'server.log']} />

      <h2>{t('h.others')}</h2>
      <List keys={['others.owner', 'others.cf', 'others.jf', 'others.tg', 'others.tmdb']} />
      <P k="others.foot" />

      <h2>{t('h.keep')}</h2>
      <P k="keep" />

      <h2>{t('h.delete')}</h2>
      <P k="delete" />

      <h2>{t('h.kids')}</h2>
      <P k="kids" />

      <h2>{t('h.changes')}</h2>
      <P k="changes" />

      <h2>{t('h.contact')}</h2>
      <p>
        <a href={`mailto:${MAIL}`}>{MAIL}</a>
      </p>

      <nav className="lg-foot">
        <Link href="/">Surflix</Link>
        <Link href="/terms">{translate(lang, 'legal.terms')}</Link>
        <a href={`mailto:${MAIL}`}>{MAIL}</a>
      </nav>
    </main>
  );
}
