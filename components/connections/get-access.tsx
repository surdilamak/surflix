/**
 * "No account yet? Get access": accounts are made by hand, so there is no sign-up form. A native
 * <details> keeps it keyboard reachable without state; the action is a mailto link, not a form.
 * Used in the sign-in dialog and in the Request Hub sign-in gate.
 */
'use client';

import { useLang } from './lang-provider';

/** Contact for visitors who have no Surflix account yet. */
export const ADMIN_EMAIL = 'admin@surflix.my.id';

export function GetAccess({ className = '' }: { className?: string }) {
  const { t } = useLang();
  const mailto = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(t('access.subject'))}`;
  return (
    <details className={`gs-access ${className}`.trim()}>
      <summary>
        {t('hub.noAccount')} <span className="gs-access-link">{t('access.link')}</span>
      </summary>
      <div className="gs-access-body">
        <p className="gs-access-title">{t('access.title')}</p>
        <p>{t('access.body')}</p>
        <p>{t('access.how')}</p>
        <a className="gs-access-cta" href={mailto}>{t('access.cta')}</a>
      </div>
    </details>
  );
}
