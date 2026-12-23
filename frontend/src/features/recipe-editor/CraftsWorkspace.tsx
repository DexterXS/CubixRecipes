import type { ReactNode } from 'react';
import { MobileCraftsWorkspace } from './mobile/MobileCraftsWorkspace';
import { useMobileViewport } from './mobile/useMobileViewport';
import type { MobilePanelBehavior, MobilePlacementSignal } from './mobile/useMobileItemPlacement';

interface CraftsWorkspaceProps {
  mode?: 'editor' | 'fastEditor';
  favoritesPanel?: ReactNode;
  recipeBuilder: ReactNode;
  recipeFiles: ReactNode;
  neiPanel: ReactNode;
  draftItemsPanel?: ReactNode;
  draftTemplatesPanel?: ReactNode;
  selectedDraftItemRaw?: string | null;
  onClearDraftSelection?: () => void;
  heldItemRaw?: string | null;
  mobilePanelBehavior?: MobilePanelBehavior;
  mobilePlacementSignal?: MobilePlacementSignal | null;
  mobilePlacementSignals?: readonly MobilePlacementSignal[];
  onReleaseHeldItem?: (reason: 'background') => void;
  placementScopeKey?: string;
  mobileEnglish?: boolean;
  editorFocusRevision?: number;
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
  selectedDraftItemRaw,
  onClearDraftSelection,
  heldItemRaw,
  mobilePanelBehavior,
  mobilePlacementSignal,
  mobilePlacementSignals,
  onReleaseHeldItem,
  placementScopeKey,
  mobileEnglish = false,
  editorFocusRevision
}: CraftsWorkspaceProps) {
  const { isMobile } = useMobileViewport();

  if (isMobile) {
    return (
      <MobileCraftsWorkspace
        mode={mode}
        editorFocusRevision={editorFocusRevision}
        favoritesPanel={favoritesPanel}
        recipeBuilder={recipeBuilder}
        recipeFiles={recipeFiles}
        neiPanel={neiPanel}
        draftItemsPanel={draftItemsPanel}
        draftTemplatesPanel={draftTemplatesPanel}
        selectedDraftItemRaw={selectedDraftItemRaw}
        onClearDraftSelection={onClearDraftSelection}
        heldItemRaw={heldItemRaw}
        mobilePanelBehavior={mobilePanelBehavior}
        mobilePlacementSignal={mobilePlacementSignal}
        mobilePlacementSignals={mobilePlacementSignals}
        onReleaseHeldItem={onReleaseHeldItem}
        placementScopeKey={placementScopeKey}
        english={mobileEnglish}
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
