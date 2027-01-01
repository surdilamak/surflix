/**
 * Admin Login (/admin/login; the old /login is an alias, see app/(admin)/login)
 *
 * Route group (admin), separate from the guest layout. Server side: an admin who is already signed in
 * goes straight to /admin instead of seeing the form again (QA m7).
 */
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { safeAdminNext } from '@/lib/admin-next';
import AdminLoginForm from './login-form';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const sp = await searchParams;
  // ?next=: where a 401 sent the admin from (components/admin/context.tsx); admin paths only
  const next = safeAdminNext(typeof sp.next === 'string' ? sp.next : null);
  const session = await getSession();
  if (session.isLoggedIn) redirect(next ?? '/admin');
  return <AdminLoginForm next={next} />;
}
