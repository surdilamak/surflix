/**
 * Admin Settings (/admin/settings)
 *
 * Status of all integrations on one screen (database, Jellyfin, Jellyseerr and its key type, Telegram,
 * Web Push, webhook secret, email), the library snapshot and its sync, plus Telegram webhook controls.
 * ADMIN-DIRECTION rank 12: every status is a word plus a dot (Working / Not set / Needs attention / Down), with a
 * legend; a disabled Sync says why next to it; a failed health call shows an error with Try again.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icons } from '@/components/ui/icons';
import { useAdmin } from '@/components/admin/context';
import { Badge, LoadError, PageHead, Skeletons, type LoadFail } from '@/components/admin/ui';
import { ago } from '@/lib/admin-format';

interface Health {
  database: { ok: boolean; ms: number };
  jellyfin: { configured: boolean; hasKey: boolean; ok: boolean; name?: string; version?: string; error?: string; ms?: number };
  jellyseerr: { configured: boolean; ok: boolean; adminKey: boolean; error?: string; ms?: number };
  telegram: { configured: boolean };
  push: { configured: boolean };
  webhookSecret: boolean;
  email: { configured: boolean };
  library: { titles: number; lastSync: string | null };
}

interface TelegramStatus {
  configured: boolean;
  webhookInfo?: { url: string; pending_update_count?: number; last_error_message?: string };
}

type Tone = 'green' | 'yellow' | 'red' | 'muted';

const WORD: Record<Tone, string> = { green: 'Working', muted: 'Not set', yellow: 'Needs attention', red: 'Down' };

function Row({ tone, title, detail, children, first }: { tone: Tone; title: string; detail: React.ReactNode; children?: React.ReactNode; first?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" style={{ padding: '14px 16px', borderTop: first ? 0 : '1px solid var(--ad-line)' }}>
      <div className="min-w-0 flex-1" style={{ minWidth: '12rem' }}>
        <p className="ad-text" style={{ fontWeight: 600 }}>{title}</p>
        <p className="ad-small ad-muted">{detail}</p>
      </div>
      <Badge tone={tone === 'muted' ? 'neutral' : tone}>{WORD[tone]}</Badge>
      {children}
    </div>
  );
}

export default function AdminSettingsPage() {
  const { api, toast, refreshCounts } = useAdmin();
  const [health, setHealth] = useState<Health | null>(null);
  const [fail, setFail] = useState<LoadFail | null>(null);
  const [tg, setTg] = useState<TelegramStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);

  const load = useCallback(async () => {
    setChecking(true);
    const [h, t] = await Promise.all([api('/api/admin/health'), api('/api/telegram/setup')]);
    if (h.res.ok) {
      setHealth(h.data);
      setFail(null);
    } else if (h.res.status !== 401) setFail({ status: h.res.status });
    if (t.res.ok) setTg(t.data);
    setChecking(false);
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  async function sync() {
    setSyncing(true);
    const { res, data } = await api('/api/admin/library/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    setSyncing(false);
    if (!res.ok) return toast(data.error ? `Couldn't sync the library: ${data.error}` : "Couldn't sync the library. Try again.", 'error', { retry: sync });
    toast(`Library synced: ${data.created} new, ${data.updated} updated`);
    load();
    refreshCounts();
  }

  async function registerWebhook() {
    setWebhookBusy(true);
    const { data } = await api('/api/telegram/setup', { method: 'POST' });
    setWebhookBusy(false);
    if (data.success) {
      toast('Telegram webhook registered');
      load();
    } else {
      toast(data.error ? `Couldn't register the webhook: ${data.error}` : "Couldn't register the webhook. Try again.", 'error', { retry: registerWebhook });
    }
  }

  if (!health) {
    return (
      <>
        <PageHead title="Settings" sub="Integration status and library tools." />
        {fail ? <LoadError things="the integration status" fail={fail} onRetry={load} /> : <Skeletons n={3} h={120} label="Loading settings" />}
      </>
    );
  }

  const jf = health.jellyfin;
  const js = health.jellyseerr;

  return (
    <>
      <PageHead title="Settings" sub="Integration status and library tools.">
        <button type="button" className="btn btn--secondary btn--sm" onClick={load} disabled={checking}>
          <Icons.RefreshCw className={checking ? 'animate-spin' : ''} aria-hidden="true" /> {checking ? 'Checking…' : 'Check again'}
        </button>
      </PageHead>

      <h2 className="ad-h2" style={{ marginBottom: 8 }}>Integrations</h2>
      <p className="ad-micro ad-muted" style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
        {(['green', 'muted', 'yellow', 'red'] as const).map((t) => (
          <span key={t} className="inline-flex items-center gap-2">
            <span className="ad-dot" data-tone={t === 'muted' ? undefined : t} aria-hidden="true" /> {WORD[t]}
          </span>
        ))}
      </p>
      <div className="ad-tile ad-tile--flush">
        <Row
          first
          tone={health.database.ok ? 'green' : 'red'}
          title="Database"
          detail={health.database.ok ? `Responding in ${health.database.ms} ms` : 'Not responding'}
        />
        <Row
          tone={!jf.configured ? 'muted' : jf.ok && jf.hasKey ? 'green' : jf.ok ? 'yellow' : 'red'}
          title="Jellyfin"
          detail={
            !jf.configured
              ? 'JELLYFIN_URL is not set'
              : jf.ok
                ? `${jf.name ?? 'Server'} ${jf.version ? `v${jf.version}` : ''} · ${jf.ms} ms${jf.hasKey ? '' : ' · JELLYFIN_API_KEY missing, library sync will not work'}`
                : `Unreachable${jf.error ? `: ${jf.error}` : ''}`
          }
        />
        <Row
          tone={!js.configured ? 'muted' : js.ok && js.adminKey ? 'green' : js.ok ? 'yellow' : 'red'}
          title="Jellyseerr"
          detail={
            !js.configured
              ? 'JELLYSEERR_URL or JELLYSEERR_API_KEY is not set'
              : !js.ok
                ? `Unreachable${js.error ? `: ${js.error}` : ''}`
                : js.adminKey
                  ? `Connected with an admin key · ${js.ms} ms`
                  : 'Connected, but the key is not an admin key. Use the key under Jellyseerr Settings → General.'
          }
        />
        <Row
          tone={health.push.configured ? 'green' : 'muted'}
          title="Web Push"
          detail={health.push.configured ? 'VAPID keys are set. Guests can turn on notifications.' : 'VAPID keys are not set'}
        />
        <Row
          tone={health.webhookSecret ? 'green' : 'yellow'}
          title="Webhook secret"
          detail={health.webhookSecret ? 'Jellyseerr and Telegram webhooks are protected.' : 'WEBHOOK_SECRET is not set. Webhooks are rejected until it is.'}
        />
        <Row
          tone={health.email.configured ? 'green' : 'muted'}
          title="Email (Resend)"
          detail={health.email.configured ? 'Guests can get email notifications.' : 'RESEND_API_KEY is not set. Email notifications are off.'}
        />
      </div>

      <h2 className="ad-h2 ad-section-title" id="library">Library</h2>
      <div className="ad-tile">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1" style={{ minWidth: '12rem' }}>
            <p className="ad-text" style={{ fontWeight: 600 }}>{health.library.titles.toLocaleString('en-US')} titles in the snapshot</p>
            <p className="ad-small ad-muted">
              {health.library.lastSync ? `Last updated ${ago(health.library.lastSync)}` : 'Never synced'}. New Jellyfin titles show up on Reference and in search after a sync; it also runs by itself when Jellyseerr reports a title as available.
            </p>
          </div>
          <div style={{ display: 'grid', justifyItems: 'end', gap: 6 }}>
            <button type="button" className="btn btn--secondary" onClick={sync} disabled={syncing || !jf.configured || !jf.hasKey} aria-describedby={!jf.configured || !jf.hasKey ? 'sync-why' : undefined}>
              <Icons.RefreshCw className={syncing ? 'animate-spin' : ''} aria-hidden="true" /> {syncing ? 'Syncing…' : 'Sync library'}
            </button>
            {(!jf.configured || !jf.hasKey) && (
              <p id="sync-why" className="ad-micro ad-muted" style={{ margin: 0 }}>
                {!jf.configured ? 'Set JELLYFIN_URL to sync the library.' : 'Set JELLYFIN_API_KEY to sync the library.'}
              </p>
            )}
          </div>
        </div>
      </div>

      <h2 className="ad-h2 ad-section-title">Telegram</h2>
      <div className="ad-tile">
        {!tg?.configured ? (
          <>
            <p className="ad-text" style={{ fontWeight: 600 }}>Not configured</p>
            <p className="ad-small ad-muted" style={{ marginTop: 4 }}>
              Set TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID in the server environment to get new requests in Telegram and approve them from there.{' '}
              <a className="ad-inline-hit" href="https://core.telegram.org/bots/tutorial" target="_blank" rel="noopener" style={{ color: 'var(--ad-ink)', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                How to create a bot ↗
              </a>
            </p>
          </>
        ) : (
          <>
            <div className="ad-kv"><span>Bot token</span><span>Set</span></div>
            <div className="ad-kv"><span>Admin chat</span><span>Set</span></div>
            <div className="ad-kv"><span>Webhook</span><span>{tg.webhookInfo?.url ? 'Registered' : 'Not registered'}</span></div>
            {(tg.webhookInfo?.pending_update_count ?? 0) > 0 && (
              <div className="ad-kv"><span>Pending updates</span><span>{tg.webhookInfo?.pending_update_count}</span></div>
            )}
            {tg.webhookInfo?.last_error_message && (
              <div className="ad-kv"><span>Last error</span><span style={{ color: 'var(--ad-red)' }}>{tg.webhookInfo.last_error_message}</span></div>
            )}
            <button type="button" className="btn btn--secondary" style={{ marginTop: 8 }} onClick={registerWebhook} disabled={webhookBusy}>
              {webhookBusy ? 'Working…' : tg.webhookInfo?.url ? 'Re-register webhook' : 'Register webhook'}
            </button>
          </>
        )}
      </div>
    </>
  );
}
