/**
 * NotificationToggle — opt-in UI for browser notifications of request status.
 *
 * Two modes:
 *  - If the browser supports Web Push (service worker + PushManager) → subscribe to the server
 *    so notifications work even when the tab is closed.
 *  - Else fall back to `Notification` API mode — notifications only work while the /requests
 *    page is open in a tab (handled by the polling hook).
 *
 * The server will trigger push from the Jellyseerr webhook + admin approve/reject.
 */
'use client';

import { useEffect, useState } from 'react';
import { Icons } from './icons';
import { useLang } from '@/components/connections/lang-provider';
import { getPushStatus, pushSupported, subscribePush, unsubscribePush, type PushStatus } from '@/lib/push-client';

interface NotificationToggleProps {
  guestId: string;
}

type Status = PushStatus | 'loading';

export function NotificationToggle({ guestId }: NotificationToggleProps) {
  const { t } = useLang();
  const [status, setStatus] = useState<Status>('loading');
  const [dismissed, setDismissed] = useState(false);

  // Detect initial state
  useEffect(() => {
    if (sessionStorage.getItem('surflix_notif_dismissed') === '1') setDismissed(true);
    getPushStatus().then(setStatus);
  }, []);

  async function handleEnable() {
    setStatus(await subscribePush(guestId));
  }

  async function handleDisable() {
    setStatus('loading');
    await unsubscribePush();
    setStatus('granted-no-push');
  }

  function handleDismiss() {
    setDismissed(true);
    sessionStorage.setItem('surflix_notif_dismissed', '1');
  }

  // === RENDER ===
  if (status === 'unsupported' || status === 'loading') return null;
  if (dismissed && (status === 'default' || status === 'granted-no-push')) return null;

  // Banner: ask for permission
  if (status === 'default') {
    return (
      <div className="mb-4 flex items-start gap-3 rounded-rq bg-rq-surface p-3">
        <Icons.Bell className="mt-0.5 h-4 w-4 shrink-0 text-rq-accent" />
        <div className="min-w-0 flex-1">
          <p className="rq-text font-medium">{t('hub.notif.ask')}</p>
          <p className="rq-small mt-0.5 text-rq-muted">
            {t('hub.notif.askSub')}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={handleEnable}
              className="rq-btn rq-btn-primary min-h-11!"
            >
              {t('hub.notif.enable')}
            </button>
            <button
              onClick={handleDismiss}
              className="rq-small inline-flex min-h-11 items-center px-2 text-rq-muted hover:text-white"
            >
              {t('hub.notif.later')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'denied') {
    return (
      <div className="mb-4 flex items-start gap-3 rounded-rq bg-rq-surface p-3">
        <Icons.BellOff className="mt-0.5 h-4 w-4 shrink-0 text-rq-muted" />
        <div className="min-w-0 flex-1">
          <p className="rq-small text-rq-muted">
            {t('hub.notif.denied')}
          </p>
        </div>
      </div>
    );
  }

  if (status === 'granted-no-push') {
    // Notif on (in-page mode) — show subtle indicator + offer enable push
    return (
      <div className="mb-4 flex items-center justify-between gap-3 rounded-rq bg-rq-surface px-3 py-1">
        <div className="flex items-center gap-2 text-xs text-rq-muted">
          <Icons.Bell className="h-4 w-4 text-rq-accent" />
          <span>{t('hub.notif.inPage')}</span>
        </div>
        {pushSupported() && (
          <button
            onClick={handleEnable}
            className="rq-small inline-flex min-h-11 items-center px-2 text-rq-accent hover:text-white"
          >
            {t('hub.notif.background')}
          </button>
        )}
      </div>
    );
  }

  if (status === 'subscribed') {
    return (
      <div className="mb-4 flex items-center justify-between gap-3 rounded-rq bg-rq-surface px-3 py-1">
        <div className="flex items-center gap-2 text-xs text-rq-muted">
          <Icons.BellRing className="h-4 w-4 text-rq-accent" />
          <span>{t('hub.notif.subscribed')}</span>
        </div>
        <button
          onClick={handleDisable}
          className="rq-small inline-flex min-h-11 items-center px-2 text-rq-muted hover:text-white"
        >
          {t('hub.notif.off')}
        </button>
      </div>
    );
  }

  return null;
}
