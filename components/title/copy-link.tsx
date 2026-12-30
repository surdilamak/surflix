/**
 * Copy link (TITLE-PAGE.md, Uli m3/m4, Dimas C1/C2): a Text button that copies the page's canonical URL
 * (`{origin}/title/{type}/{id}`, no query) and shows the "Link copied" toast. The toast's wrapper is an
 * always-mounted polite live region (components/ui/toast.tsx), so screen readers hear it once.
 * The hero renders this LAST in the DOM and tab order; CSS places it top right of the details column from 768.
 */
'use client';

import { useCallback, useState } from 'react';
import { Link2 } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { Toast } from '@/components/ui/toast';
import type { TitleType } from '@/lib/title-page-types';
import { tpBtn } from './tp-btn';
import './status-tile.css';

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the old way (Safari without permission, http)
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function CopyLink({ type, id, className }: { type: TitleType; id: number; className?: string }) {
  const { t } = useLang();
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const close = useCallback(() => setToast(null), []);

  return (
    <>
      <button
        type="button"
        className={tpBtn('text', className)}
        onClick={async () => {
          const ok = await copyText(`${window.location.origin}/title/${type}/${id}`);
          setToast({ msg: ok ? t('hub.title.copyLink.done') : t('hub.follow.error'), ok });
        }}
      >
        <Link2 aria-hidden="true" />
        {t('hub.title.copyLink')}
      </button>
      <Toast open={!!toast} message={toast?.msg ?? ''} variant={toast?.ok === false ? 'error' : 'success'} onClose={close} duration={2500} />
    </>
  );
}
