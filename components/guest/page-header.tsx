/**
 * PageHeader (SITEWIDE-DIRECTION §4.2): the one page head for Catalog, Explore, Me, Connections and Watch in order.
 * No tile, no eyebrow. Slots: `title` (h1, .t-title 40 / 34 / 28), `lead` (.t-lead, muted, max 48ch), `meta`
 * (.t-small, muted: counts), `aside` (right of the text from 1024, below it on smaller screens: the lens switch,
 * sort). `before` holds a back link ("← All sagas"), which stays a link, not an eyebrow.
 * Spacing: 48 / 40 / 24 from the bar, 12 title -> lead, 8 lead -> meta, 40 / 32 / 24 to the content.
 * Server-safe (no hooks), so server and client pages can both use it. Used under ONE_DOMAIN only.
 */
import './page-header.css';

export function PageHeader({
  title,
  lead,
  meta,
  aside,
  before,
  id,
  lens = false,
  className = '',
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  before?: React.ReactNode;
  /** id of the h1, for an aria-labelledby */
  id?: string;
  /** the aside is the Explore lens (round 2, C4): from 1024 it sits on the header's first line, so it keeps one
   *  position on every Explore page whether or not there is a back link or a two-line lead */
  lens?: boolean;
  className?: string;
}) {
  return (
    <header className={`ph${lens ? ' ph--lens' : ''} ${className}`}>
      <div className="ph-row">
        <div className="ph-text">
          {before && <div className="ph-before">{before}</div>}
          <h1 id={id} className="t-title ph-title">
            {title}
          </h1>
          {lead && <p className="t-lead ph-lead">{lead}</p>}
          {meta && <p className="t-small ph-meta">{meta}</p>}
        </div>
        {aside && <div className="ph-aside">{aside}</div>}
      </div>
    </header>
  );
}
