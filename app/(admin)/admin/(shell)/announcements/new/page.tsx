/** /admin/announcements/new: the editor with nothing saved yet (the first Save draft or Publish creates it). */
'use client';

import { Suspense } from 'react';
import { AnnouncementEditor } from '@/components/admin/announcements/editor';

export default function NewAnnouncementPage() {
  return (
    <Suspense fallback={null}>
      <AnnouncementEditor id={null} />
    </Suspense>
  );
}
