/**
 * Section header (IA stage 2, Home): heading + optional "See all" link whose glyphs sit on the content
 * edge (review H3), and an optional greeting 8px above the heading (review H2: the greeting belongs to
 * the first section, it never floats on its own).
 * `size` (SITEWIDE-DIRECTION §4.3): 'heading' (default, 24 / 22 / 20) for app pages, as before; 'title'
 * (40 / 34 / 28) for editorial sections such as the Explore doors.
 */
'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export function SectionHeader({
  id,
  title,
  greeting,
  seeAll,
  size = 'heading',
}: {
  /** id of the heading, for the section's aria-labelledby */
  id: string;
  title: string;
  greeting?: string | null;
  seeAll?: { href: string; label: string };
  size?: 'heading' | 'title';
}) {
  return (
    <div className="rq2-shead">
      <div className="min-w-0">
        {greeting && <p className="rq2-greet">{greeting}</p>}
        <h2 id={id} className={size === 'title' ? 't-title' : 'rq2-heading'}>{title}</h2>
      </div>
      {seeAll && (
        <Link href={seeAll.href} className="rq2-textbtn rq2-textbtn--edge-r rq2-shead-all">
          {seeAll.label}
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
