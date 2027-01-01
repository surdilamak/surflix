/** /admin/announcements/[id]: the editor for a saved announcement. */
'use client';

import { Suspense, use } from 'react';
import { AnnouncementEditor } from '@/components/admin/announcements/editor';

export default function EditAnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={null}>
      <AnnouncementEditor key={id} id={id} />
    </Suspense>
  );
}
