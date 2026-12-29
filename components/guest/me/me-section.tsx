'use client';

import type { MeSectionKey } from './sections';

/** The frame every My Surflix section shares: anchor, heading, optional caption under the heading. */
export function MeSection({
  id,
  title,
  caption,
  children,
}: {
  id: MeSectionKey;
  title: string;
  caption?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="rq2-me-section">
      <h2 id={`${id}-h`} className="rq2-heading">{title}</h2>
      {caption && <p className="rq2-small mt-2 text-rq-muted">{caption}</p>}
      <div className="mt-4 md:mt-6">{children}</div>
    </section>
  );
}

