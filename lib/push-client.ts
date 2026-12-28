/**
 * Browser side of Web Push, shared by NotificationToggle (My requests) and the "Notify me" follow
 * button. Nothing here asks for permission by itself: `subscribePush` must be called from a click.
 */
'use client';

export type PushStatus = 'unsupported' | 'denied' | 'default' | 'granted-no-push' | 'subscribed';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function notificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** Current state without prompting. */
export async function getPushStatus(): Promise<PushStatus> {
  if (!notificationSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'default') return 'default';
  if (!pushSupported()) return 'granted-no-push';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!reg) return 'granted-no-push';
    const sub = await reg.pushManager.getSubscription();
    return sub ? 'subscribed' : 'granted-no-push';
  } catch {
    return 'granted-no-push';
  }
}

let vapidKey: string | null = null;
async function fetchVapidKey(): Promise<string | null> {
  if (vapidKey) return vapidKey;
  try {
    const res = await fetch('/api/push/vapid-key');
    if (!res.ok) return null;
    const data = await res.json();
    if (data.publicKey) vapidKey = data.publicKey as string;
  } catch {}
  return vapidKey;
}

/**
 * Ask for permission (call only from a click) and subscribe this browser for the guest.
 * Resolves to the resulting status: 'subscribed' on success, 'granted-no-push' when the server has no
 * VAPID key or the subscription failed, 'denied' / 'default' when the visitor said no.
 */
export async function subscribePush(guestId: string): Promise<PushStatus> {
  if (!notificationSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'default';
  if (!pushSupported()) return 'granted-no-push';
  try {
    const key = await fetchVapidKey();
    if (!key) return 'granted-no-push';
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
    });
    const json = sub.toJSON();
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guestId, endpoint: json.endpoint, keys: json.keys, userAgent: navigator.userAgent }),
    });
    return res.ok ? 'subscribed' : 'granted-no-push';
  } catch (err) {
    console.warn('[Push subscribe failed]', err);
    return 'granted-no-push';
  }
}

export async function unsubscribePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      await sub.unsubscribe();
    }
  } catch (err) {
    console.warn('[Push unsubscribe failed]', err);
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}
