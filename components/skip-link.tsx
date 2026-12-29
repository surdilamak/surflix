/** Skip link (QA m10): the first focusable element on every page. Styles: site-bar.css (.sb-skip). */
'use client';

import { useLang } from '@/components/connections/lang-provider';

/** The first focusable element on the page: jumps past the bar to the page content. */
export function SkipLink({ to }: { to: string }) {
  const { t } = useLang();
  return (
    <a
      className="sb-skip"
      href={`#${to}`}
      onClick={(e) => {
        const el = document.getElementById(to);
        if (!el) return;
        e.preventDefault();
        // the target is a landmark, not a control: make it focusable for this jump only
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'start' });
      }}
    >
      {t('pb.skip')}
    </a>
  );
}

