/**
 * Admin Login (/admin/login; the old /login is an alias, see app/(admin)/login)
 *
 * Route group (admin), separate from the guest layout. Server side: an admin who is already signed in
 * goes straight to /admin instead of seeing the form again (QA m7).
 */
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import AdminLoginForm from './login-form';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  const session = await getSession();
  if (session.isLoggedIn) redirect('/admin');
  return <AdminLoginForm />;
}
