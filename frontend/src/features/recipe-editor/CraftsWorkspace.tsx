import type { ReactNode } from 'react';
import { MobileCraftsWorkspace } from './mobile/MobileCraftsWorkspace';
import { useMobileViewport } from './mobile/useMobileViewport';

interface CraftsWorkspaceProps {
  mode?: 'editor' | 'fastEditor';
  favoritesPanel?: ReactNode;
  recipeBuilder: ReactNode;
  recipeFiles: ReactNode;
  neiPanel: ReactNode;
  draftItemsPanel?: ReactNode;
  draftTemplatesPanel?: ReactNode;
  heldItemRaw?: string | null;
  itemPickRevision?: number;
}

/**
 * Desktop crafts workspace. The two draft regions are placed into their
 * respective side columns while DraftsWorkspace keeps their state shared.
 */
export function CraftsWorkspace({
  mode = 'editor',
  favoritesPanel,
  recipeBuilder,
  recipeFiles,
  neiPanel,
  draftItemsPanel,
  draftTemplatesPanel,
  heldItemRaw,
  itemPickRevision
}: CraftsWorkspaceProps) {
  const { isMobile } = useMobileViewport();

  if (isMobile) {
    return (
      <MobileCraftsWorkspace
        mode={mode}
        favoritesPanel={favoritesPanel}
        recipeBuilder={recipeBuilder}
        recipeFiles={recipeFiles}
        neiPanel={neiPanel}
        draftItemsPanel={draftItemsPanel}
        draftTemplatesPanel={draftTemplatesPanel}
        heldItemRaw={heldItemRaw}
        itemPickRevision={itemPickRevision}
      />
    );
  }

  return (
    <div className="workspace-layout workspace-layout-crafts">
      <div className="crafts-side-column crafts-left-column">
        <div className="crafts-region crafts-favorites-region">{favoritesPanel}</div>
        {draftItemsPanel ? <div className="crafts-region crafts-drafts-region">{draftItemsPanel}</div> : null}
      </div>
      <div className="crafts-region crafts-center-region">
        {recipeBuilder}
        <div className="desktop-recipe-files">{recipeFiles}</div>
      </div>
      <div className="crafts-side-column crafts-right-column">
        <div className="crafts-region crafts-nei-region">{neiPanel}</div>
        {draftTemplatesPanel ? <div className="crafts-region crafts-templates-region">{draftTemplatesPanel}</div> : null}
      </div>
    </div>
  );
}
