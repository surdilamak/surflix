/**
 * NotifyPrompt (IA stage 2, S2-08): the raised card under "Request sent." that offers a ping.
 * Five variants, decided by this browser's push state (usePushStatus):
 *  - default / granted without push → "Get a ping when it's ready?" [Notify me] [Not now]; the click
 *    fires the browser permission (subscribePush, never on load);
 *  - iOS Safari outside a home-screen install → one line on how to add it, no buttons;
 *  - blocked in the browser → one line saying so;
 *  - already subscribed → no card (the sentence above already says you'll get a ping);
 *  - no Notification API at all (and not iOS) → no card.
 * No review-time promise anywhere (owner answer 4). Styles: `.rq2-prompt*` in request.css.
 */
'use client';

import { useEffect, useState } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import { iosWithoutInstall, usePushStatus } from '@/lib/hooks/use-push-status';

export function NotifyPrompt({ guestId }: { guestId: string | null }) {
  const { t } = useLang();
  const push = usePushStatus();
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setIos(iosWithoutInstall()), []);

  if (push.status === 'loading' || dismissed) return null;
  // the person said yes in this card: confirm in place, once
  if (push.status === 'subscribed') {
    return asked ? <p className="rq2-prompt rq2-prompt--done" role="status">{t('hub.prompt.done')}</p> : null;
  }
  if (ios && (push.status === 'unsupported' || push.status === 'default')) {
    return <p className="rq2-prompt">{t('hub.prompt.ios')}</p>;
  }
  if (push.status === 'unsupported') return null;
  if (push.status === 'denied') return <p className="rq2-prompt" role={asked ? 'alert' : undefined}>{t('hub.prompt.denied')}</p>;
  if (!guestId) return null;

  return (
    <div className="rq2-prompt" role="group" aria-labelledby="rq2-prompt-title">
      <p id="rq2-prompt-title" className="rq2-prompt-title">{t('hub.prompt.title')}</p>
      <div className="rq2-prompt-actions">
        <button
          type="button"
          className="rq-btn rq-btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setAsked(true);
            await push.enable(guestId);
            setBusy(false);
          }}
        >
          {t('hub.prompt.yes')}
        </button>
        <button type="button" className="rq-btn rq-btn-secondary" onClick={() => setDismissed(true)}>
          {t('hub.prompt.no')}
        </button>
      </div>
    </div>
  );
}
