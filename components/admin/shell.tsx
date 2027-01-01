/**
 * AdminShell — admin frame (ADMIN-DIRECTION §3.4): sidebar from 1024 (two groups, Work and System), a top bar and a
 * top sheet below. One navigation for all pages, number badges from AdminProvider.
 *  - Active item: raised + ink, glyph in ink (never orange). Count badges stay orange: "waiting on you".
 *  - Announcements shows a green dot while one is live (no count: announcements never wait on you).
 *  - Phone top bar: "Admin" (not the page title), the page's one orange action (PhoneAction portals into it), and a
 *    square menu button with an orange dot when anything waits. The sheet traps focus (main is inert) and Esc closes.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import { Icons } from '@/components/ui/icons';
import { AdminProvider, useAdmin } from './context';

type CountKey = 'pendingRequests' | 'reviewQueue';
const GROUPS: Array<{ label: string; items: Array<{ href: string; label: string; icon: React.ComponentType<React.SVGProps<SVGSVGElement>>; count?: CountKey; live?: boolean }> }> = [
  {
    label: 'Work',
    items: [
      { href: '/admin', label: 'Overview', icon: Icons.LayoutDashboard },
      { href: '/admin/requests', label: 'Requests', icon: Icons.Inbox, count: 'pendingRequests' },
      { href: '/admin/connections', label: 'Reference', icon: Icons.Network, count: 'reviewQueue' },
      { href: '/admin/announcements', label: 'Announcements', icon: Megaphone, live: true },
    ],
  },
  { label: 'System', items: [{ href: '/admin/settings', label: 'Settings', icon: Icons.Settings }] },
];

function isActive(pathname: string, href: string) {
  return href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`);
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { counts } = useAdmin();
  return (
    <nav className="ad-nav" aria-label="Admin">
      {GROUPS.map((g) => (
        <div key={g.label} style={{ display: 'contents' }}>
          <p className="ad-nav-group">{g.label}</p>
          {g.items.map((it) => {
            const n = it.count ? counts[it.count] : 0;
            const live = it.live && counts.liveAnnouncements > 0;
            return (
              <Link key={it.href} href={it.href} aria-current={isActive(pathname, it.href) ? 'page' : undefined} onClick={onNavigate}>
                <it.icon aria-hidden="true" />
                {it.label}
                {n > 0 && (
                  <span className="ad-count">
                    {n}
                    <span className="ad-sr"> waiting</span>
                  </span>
                )}
                {live && (
                  <>
                    <span className="ad-live-dot" aria-hidden="true" />
                    <span className="ad-sr">, one is live</span>
                  </>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Foot({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();
  async function logout() {
    await fetch('/api/admin/login', { method: 'DELETE' }).catch(() => {});
    router.push('/admin/login');
  }
  return (
    <div className="ad-side-foot">
      {/* a new tab, so the admin tab survives */}
      <a href="/" target="_blank" rel="noopener" className="ad-sidelink" onClick={onNavigate}>
        <Icons.ArrowUpRight aria-hidden="true" /> View site
        <span className="ad-sr"> (opens in a new tab)</span>
      </a>
      <button type="button" className="ad-sidelink" onClick={logout}>
        <Icons.LogOut aria-hidden="true" /> Sign out
      </button>
    </div>
  );
}

/** The page's one orange action, repeated in the phone top bar (< 1024). Render it anywhere in the page. */
export function PhoneAction({ children }: { children: React.ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById('ad-top-action')), []);
  return el ? createPortal(children, el) : null;
}

function Frame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { counts } = useAdmin();
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const burger = useRef<HTMLButtonElement>(null);
  const waiting = counts.pendingRequests + counts.reviewQueue;

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const p = panel.current;
    p?.querySelector<HTMLElement>('a, button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        burger.current?.focus();
        return;
      }
      if (e.key !== 'Tab' || !p) return;
      const f = [...p.querySelectorAll<HTMLElement>('a[href], button')];
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        f[f.length - 1]?.focus();
      } else if (!e.shiftKey && i === f.length - 1) {
        e.preventDefault();
        f[0]?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="ad-shell">
      <aside className="ad-side">
        <div className="ad-brand">
          <Image src="/logo-mark.png" alt="" width={28} height={28} />
          <span>
            Surflix
            <small>Admin</small>
          </span>
        </div>
        <Nav />
        <Foot />
      </aside>

      <header className="ad-top" inert={open || undefined}>
        <Image src="/logo-mark.png" alt="" width={24} height={24} />
        <span className="ad-top-title">Admin</span>
        <span id="ad-top-action" className="ad-top-action" />
        <button
          ref={burger}
          type="button"
          className="btn btn--icon ad-burger"
          data-dot={waiting > 0 ? '' : undefined}
          aria-expanded={open}
          aria-label={waiting > 0 ? `Open menu, ${waiting} waiting` : 'Open menu'}
          onClick={() => setOpen(true)}
        >
          <Icons.Menu aria-hidden="true" />
        </button>
      </header>

      {open && (
        <div className="ad-sheet" onClick={() => setOpen(false)}>
          <div ref={panel} className="ad-sheet-panel" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
            <div className="ad-sheet-head">
              <Image src="/logo-mark.png" alt="" width={24} height={24} />
              <span className="ad-top-title">Admin</span>
              <button type="button" className="btn btn--icon" aria-label="Close menu" onClick={() => { setOpen(false); burger.current?.focus(); }}>
                <Icons.X aria-hidden="true" />
              </button>
            </div>
            <Nav onNavigate={() => setOpen(false)} />
            <Foot onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <main className="ad-main" inert={open || undefined}>
        {children}
      </main>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <AdminProvider>
      <Frame>{children}</Frame>
    </AdminProvider>
  );
}
