/**
 * The Catalog. Public URL /catalog (the middleware rewrites it to this route and redirects /browse to /catalog):
 * components/guest/browse-view.tsx.
 */
import { BrowseView } from '@/components/guest/browse-view';

export const dynamic = 'force-dynamic';

export default async function BrowsePage() {
  return <BrowseView />;
}
