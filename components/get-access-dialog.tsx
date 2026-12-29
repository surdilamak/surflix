/**
 * Get access (IA stage 2, review Q-K1, Figma 120:4338 at 1440 / 120:4572 at 390): a small level-1 dialog
 * instead of a page jump or a bare mailto (which fails silently on phones with no mail app set up).
 * It shows the admin's address with a Copy button, one line on what to write, and a close button.
 *
 * `GetAccessButton` is the trigger plus its dialog, so the bar (all three hosts), My Surflix and Home
 * each mount their own without a shared provider. Native <dialog> + showModal(): focus trap, Escape and
 * the inert page come from the browser; focus returns to the trigger on close.
 * Styles: components/get-access-dialog.css (ga-*), self-contained so it looks the same on Reference
 * and the landing, which do not load request.css.
 */
'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { ADMIN_EMAIL } from '@/components/connections/get-access';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { useOneDomain } from '@/components/one-domain-context';
import './get-access-dialog.css';

export function GetAccessButton({
  className,
  children,
  signIn,
}: {
  className?: string;
  children?: React.ReactNode;
  /**
   * IA v3: what the dialog's "Sign in" link does (F1). Default: open the sign-in dialog. Inside the
   * sign-in dialog itself pass a no-op: closing this dialog shows the sign-in form again.
   */
  signIn?: () => void;
}) {
  const { t } = useLang();
  const viewer = useViewerOptional();
  const one = useOneDomain();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const addrRef = useRef<HTMLAnchorElement>(null);
  const titleId = useId();
  const mailto = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(t('access.subject'))}`;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(id);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(ADMIN_EMAIL);
      setCopied(true);
    } catch {
      // no clipboard permission (old browser, http): select the address so a long-press / ⌘C works
      const el = addrRef.current;
      if (!el) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }

  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children ?? t('access.link')}
      </button>
      <dialog
        ref={ref}
        className="ga-dlg"
        aria-labelledby={titleId}
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          setOpen(false);
        }}
        onClose={(e) => {
          if (e.target !== e.currentTarget) return;
          setOpen(false);
          setCopied(false);
        }}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
      >
        <div className="ga-in">
          <div className="ga-head">
            <h2 id={titleId} className="ga-title">{t('access.title')}</h2>
            <button type="button" className="ga-close" aria-label={t('access.close')} onClick={() => setOpen(false)}>
              <X aria-hidden="true" />
            </button>
          </div>
          <p className="ga-body">{t('access.body')}</p>
          <div className="ga-addr">
            <a ref={addrRef} href={mailto} className="ga-addr-text">
              {ADMIN_EMAIL}
            </a>
            <button type="button" className="ga-copy" onClick={copy}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? t('access.copied') : t('access.copy')}
            </button>
          </div>
          <p className="ga-line">{t('access.sayWho')}</p>
          {one && viewer?.status !== 'in' && (
            <p className="ga-line ga-already">
              {t('access.already')}{' '}
              <button
                type="button"
                className="ga-already-btn"
                onClick={() => {
                  setOpen(false);
                  if (signIn) signIn();
                  else viewer?.openLogin();
                }}
              >
                {t('access.alreadySignIn')}
              </button>
            </p>
          )}
          <p className="ga-sr" aria-live="polite">{copied ? t('access.copiedLong') : ''}</p>
        </div>
      </dialog>
    </>
  );
}
