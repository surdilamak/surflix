/**
 * /requests: server switch on the IA stage 2 nav flag. v1 renders the old page body unchanged;
 * v2 sends the guest to My Surflix (307) and keeps the query string (stored notification links).
 */
import { redirect } from 'next/navigation';
import { navV2 } from '@/lib/nav-flag';
import RequestsLegacy from '@/components/guest/legacy/requests-legacy';

export const dynamic = 'force-dynamic';

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await navV2()) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(await searchParams)) {
      for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) qs.append(k, one);
    }
    const s = qs.toString();
    redirect(s ? `/me/requests?${s}` : '/me/requests');
  }
  return <RequestsLegacy />;
}
