/**
 * EN / ID switch for the legal pages (UX audit 2027-01 M1). Plain links (?lang=) so it works without JS and the URL can
 * be shared; a click also stores the choice in the shared `surflix_lang` cookie, as the rest of the site does.
 */
'use client';

import { writeLangPref } from '@/lib/lang-pref';
import type { Lang } from '@/lib/i18n';

export function LegalLangSwitch({ lang, label, path }: { lang: Lang; label: string; path: string }) {
  return (
    <nav className="lg-lang" aria-label={label}>
      {(['en', 'id'] as const).map((l) => (
        <a
          key={l}
          href={`${path}?lang=${l}`}
          lang={l}
          hrefLang={l}
          aria-current={l === lang ? 'true' : undefined}
          onClick={() => writeLangPref(l)}
        >
          {l === 'en' ? 'English' : 'Bahasa Indonesia'}
        </a>
      ))}
    </nav>
  );
}
