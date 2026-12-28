/**
 * Guest layout — PortalBar (local + site links) + content + Footer
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import localFont from 'next/font/local';
import './request.css';
import { TopNav, PhoneNav } from '@/components/ui/top-nav';
import { Footer } from '@/components/ui/footer';
import { LangProvider } from '@/components/connections/lang-provider';
import { ViewerProvider, useViewer } from '@/components/connections/viewer-provider';
import { AccountMenu } from '@/components/connections/account-menu';
import { PortalBar } from '@/components/portal-bar';
import { REQUESTED_EVENT } from '@/lib/hooks/use-requested';

// Fonts are vendored in the repo so the build does not need to fetch them from Google.
// Fetching at build time broke CI three times in one day.
// Both are variable fonts under the OFL license; one file covers the whole weight range.
const font = localFont({
  src: '../../public/fonts/bricolage-var-latin.woff2',
  weight: '400 600',
  display: 'swap',
});

/** request statuses that are still on their way (everything except the end states) */
const IN_PROGRESS = new Set(['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING']);

/**
 * Number of the visitor's requests still in progress, for the My requests badge. Reads the account's
 * guestId (or this browser's, signed out) and asks again on every page change and right after a request is
 * sent (REQUESTED_EVENT). Uses the count-only call `GET /api/requests/by-guest?id=…&count=open` ->
 * `{ open: number }` (no list download, no write). An unknown guest id gets the old shape
 * (`{ requests: [], guest: null }`, no `open`), which counts as 0. Only a non-OK answer falls back to the
 * plain list call, counted here.
 */
function usePendingCount(): number {
  const viewer = useViewer();
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [tick, setTick] = useState(0);

  const bump = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener(REQUESTED_EVENT, bump);
    return () => window.removeEventListener(REQUESTED_EVENT, bump);
  }, [bump]);

  useEffect(() => {
    if (viewer.status === 'loading') return;
    let guestId = viewer.status === 'in' ? viewer.guestId : null;
    if (!guestId) {
      try {
        guestId = JSON.parse(localStorage.getItem('surflix_guest_info') || '{}').guestId ?? null;
      } catch {}
    }
    if (!guestId) {
      setCount(0);
      return;
    }
    const ctrl = new AbortController();
    const base = `/api/requests/by-guest?id=${encodeURIComponent(guestId)}`;
    const opts = { cache: 'no-store' as const, signal: ctrl.signal };
    fetch(`${base}&count=open`, opts)
      .then(async (r) => {
        if (r.ok) {
          const d: { open?: unknown } = await r.json();
          return typeof d.open === 'number' ? d.open : 0;
        }
        const list = await fetch(base, opts);
        if (!list.ok) return 0;
        const d: { requests?: Array<{ status: string }> } = await list.json();
        return (d.requests ?? []).filter((x) => IN_PROGRESS.has(x.status)).length;
      })
      .then((n) => setCount(n))
      .catch(() => {});
    return () => ctrl.abort();
  }, [viewer.status, viewer.guestId, pathname, tick]);

  return count;
}

function HubBar() {
  const pendingCount = usePendingCount();
  return (
    <PortalBar
      current="hub"
      nav={<TopNav pendingCount={pendingCount} />}
      phoneNav={<PhoneNav pendingCount={pendingCount} />}
      account={<AccountMenu />}
      accountPanel={<AccountMenu inline />}
    />
  );
}

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rq-root flex min-h-svh flex-col"
      style={{ ['--rq-font' as string]: font.style.fontFamily }}
    >
      <LangProvider>
        <ViewerProvider>
          <HubBar />
          <main className="flex-1">{children}</main>
          <Footer />
        </ViewerProvider>
      </LangProvider>
    </div>
  );
}
