import type { ReactNode } from 'react';
import type { MobileCraftsTab } from './MobileCraftsNavigation';

interface MobileCraftsPageProps {
  id: Exclude<MobileCraftsTab, 'craft'>;
  active: boolean;
  title: string;
  children: ReactNode;
}

/** One destination in the workspace grid, never an overlapping dialog.
 * Keep content mounted on tab switches so local filters/selection survive. */
export function MobileCraftsPage({ id, active, title, children }: MobileCraftsPageProps) {
  return (
    <section
      className="mobile-crafts-page mobile-crafts-page-aux"
      id={`mobile-crafts-page-${id}`}
      data-crafts-page={id}
      role="region"
      aria-label={title}
      hidden={!active}
    >
      <header className="mobile-crafts-page-header"><strong>{title}</strong></header>
      <div className="mobile-crafts-page-content">{children}</div>
    </section>
  );
}
