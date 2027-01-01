/**
 * My Surflix › Settings & help (S2-07): rows at the 560px form width (review S3).
 *  - Notifications: this browser's push ("Ping me about every update", the NotificationToggle logic via
 *    usePushStatus) and the sound mute shared with the bell (parent-domain cookie, lib/notif-pref.ts).
 *  - Language: EN / ID (the same shared choice as the bar).
 *  - Account: signed in as / Sign out (a Jellyfin sign-in signs out in Watch ↗, with a muted note saying so),
 *    or Sign in + Get access (the Get access dialog).
 *  - Help & contact (#help): house rule, how requests work, how to get access, the admin's address.
 * A switch that is on uses ink, not accent (review H1).
 * `v3` (ONE_DOMAIN, SITEWIDE-DIRECTION §6.3): signed out there is no Account group (the page's panel holds Sign in
 * and Get access), and Help & contact leaves its tile: a heading and 16px prose on the room, max 60ch, with
 * "Write the email" as a secondary button. The control groups keep their tiles.
 */
'use client';

import { clearLocalGuestData } from '@/lib/guest-local';
import { useEffect, useState } from 'react';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { ADMIN_EMAIL } from '@/components/connections/get-access';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import { useMyRequests } from '@/lib/hooks/use-my-requests';
import { iosWithoutInstall, usePushStatus } from '@/lib/hooks/use-push-status';
import { NOTIF_MUTE, readNotifPref, writeNotifPref } from '@/lib/notif-pref';
import { ArrowUpRight } from 'lucide-react';
import { GetAccessButton } from '@/components/get-access-dialog';
import { MeSection } from './me-section';

function Switch({ label, on, onChange, disabled, describedBy }: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean; describedBy?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-describedby={describedBy}
      disabled={disabled}
      className="rq2-row rq2-row--switch"
      onClick={() => onChange(!on)}
    >
      <span className="rq2-label">{label}</span>
      <span className="rq2-switch" aria-hidden="true"><span /></span>
    </button>
  );
}

export function SettingsSection({ v3 = false }: { v3?: boolean } = {}) {
  const { t, lang, setLang } = useLang();
  const viewer = useViewer();
  const config = useAppConfig();
  const mine = useMyRequests();
  const push = usePushStatus();
  const [muted, setMuted] = useState(false);
  const [ios, setIos] = useState(false);
  const streaming = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  const guestId = viewer.status === 'in' ? viewer.guestId ?? mine.guestId : mine.guestId;
  const mailto = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(t('access.subject'))}`;

  useEffect(() => {
    setMuted(readNotifPref(NOTIF_MUTE) === '1');
    setIos(iosWithoutInstall());
  }, []);

  const pushOn = push.status === 'subscribed';
  let pushNote: string | null = null;
  if (push.status === 'denied') pushNote = t('hub.prompt.denied');
  else if (push.status === 'unsupported' && ios) pushNote = t('hub.prompt.ios');
  else if (push.status === 'unsupported') pushNote = t('hub.notif.inPage');
  else if (!guestId) pushNote = t('hub.me.settings.pingNeedsRequest');

  return (
    <MeSection id="settings" title={t('hub.me.section.settings')}>
      <div className="rq2-settings">
        <div className="rq2-group" role="group" aria-labelledby="rq2-set-notif">
          <h3 id="rq2-set-notif" className="rq2-group-h">{t('hub.me.settings.notifications')}</h3>
          {push.status !== 'unsupported' && (
            <Switch
              label={t('hub.me.settings.pingAll')}
              on={pushOn}
              disabled={push.status === 'loading' || push.status === 'denied' || (!pushOn && !guestId)}
              describedBy={pushNote ? 'rq2-set-pushnote' : undefined}
              onChange={(v) => (v ? guestId && push.enable(guestId) : push.disable())}
            />
          )}
          {pushNote && <p id="rq2-set-pushnote" className="rq2-small px-4 pb-3 text-rq-muted">{pushNote}</p>}
          <Switch
            label={t('hub.me.settings.sound')}
            on={!muted}
            onChange={(v) => {
              setMuted(!v);
              writeNotifPref(NOTIF_MUTE, v ? '0' : '1');
            }}
          />
        </div>

        <div className="rq2-group" role="group" aria-labelledby="rq2-set-lang">
          <h3 id="rq2-set-lang" className="rq2-group-h">{t('hub.me.settings.language')}</h3>
          <div className="rq2-row">
            <span className="rq2-seg" role="group" aria-labelledby="rq2-set-lang">
              {(['en', 'id'] as const).map((l) => (
                <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
                  {l === 'en' ? 'English' : 'Bahasa Indonesia'}
                </button>
              ))}
            </span>
          </div>
        </div>

        {!(v3 && viewer.status !== 'in') && (
        <div className="rq2-group" role="group" aria-labelledby="rq2-set-account">
          <h3 id="rq2-set-account" className="rq2-group-h">{t('hub.me.settings.account')}</h3>
          {viewer.status === 'in' ? (
            <>
              <div className="rq2-row rq2-row--split">
                <span className="rq2-label">{t('hub.me.settings.signedInAs', { name: viewer.name ?? '' })}</span>
                {viewer.via === 'jellyfin' ? (
                  // a Jellyfin sign-in ends in Jellyfin; leaving Surflix, so ↗ and a new tab
                  <a className="rq-btn rq-btn-secondary" href={streaming} target="_blank" rel="noopener" aria-describedby="rq2-set-signout-note" onClick={clearLocalGuestData}>
                    {t('viewer.signout')}
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    <span className="sr-only">{t('pb.newTab')}</span>
                  </a>
                ) : (
                  <button type="button" className="rq-btn rq-btn-secondary" onClick={viewer.logout}>{t('viewer.signout')}</button>
                )}
              </div>
              {viewer.via === 'jellyfin' && (
                <p id="rq2-set-signout-note" className="rq2-small px-4 pb-3 text-rq-muted">{t('hub.me.settings.signOutWatch')}</p>
              )}
            </>
          ) : (
            <div className="rq2-row rq2-row--split">
              <button type="button" className="rq-btn rq-btn-secondary" onClick={() => viewer.openLogin()} disabled={viewer.status === 'loading'}>
                {t('hub.nav.signIn')}
              </button>
              {/* Secondary: the bar already holds the accent Get access (one accent per screen, QA m6) */}
              <GetAccessButton className="rq-btn rq-btn-secondary" />
            </div>
          )}
        </div>

        )}

        {v3 ? (
          <div id="help" className="rq2-help me3-help" role="group" aria-labelledby="rq2-set-help">
            <h3 id="rq2-set-help" className="t-heading">{t('hub.me.help.title')}</h3>
            <div className="me3-help-body">
              <p>{t('hub.me.help.rule')}</p>
              <p>{t('hub.me.help.how')}</p>
              {viewer.status === 'in' ? (
                <p>{t('hub.me.help.contact')}</p>
              ) : (
                <div>
                  <p className="me3-help-strong">{t('access.title')}</p>
                  <p>{t('access.body')} {t('access.how')}</p>
                </div>
              )}
              <a className="btn btn--secondary" href={viewer.status === 'in' ? `mailto:${ADMIN_EMAIL}` : mailto}>{t('hub.me.help.write')}</a>
            </div>
          </div>
        ) : (
        <div id="help" className="rq2-group rq2-help" role="group" aria-labelledby="rq2-set-help">
          <h3 id="rq2-set-help" className="rq2-group-h">{t('hub.me.help.title')}</h3>
          <div className="rq2-help-body">
            <p>{t('hub.me.help.rule')}</p>
            <p>{t('hub.me.help.how')}</p>
            {/* one contact line (QA m2): signed out, the Get access text names the address and the link
                writes to it; signed in, only the plain contact line */}
            {viewer.status === 'in' ? (
              <a className="rq2-textbtn rq2-textbtn--edge" href={`mailto:${ADMIN_EMAIL}`}>{t('hub.me.help.contact')}</a>
            ) : (
              <div>
                <p className="rq2-label text-white">{t('access.title')}</p>
                <p className="mt-1">{t('access.body')}</p>
                <p className="mt-1">{t('access.how')}</p>
                <a className="rq2-textbtn rq2-textbtn--edge mt-1" href={mailto}>{t('hub.me.help.write')}</a>
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </MeSection>
  );
}
