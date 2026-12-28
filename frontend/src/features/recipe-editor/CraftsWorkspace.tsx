import {useEffect,useRef,type ReactNode} from 'react';
import { MobileCraftsWorkspace } from './mobile/MobileCraftsWorkspace';
import { useMobileViewport } from './mobile/useMobileViewport';
import type { MobilePlacementSignal } from './mobile/useMobileItemPlacement';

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
  mobilePlacementSignal?: MobilePlacementSignal | null;
  mobilePlacementSignals?: readonly MobilePlacementSignal[];
  onReleaseHeldItem?: (reason: 'background') => void;
  placementScopeKey?: string;
  mobileEnglish?: boolean;
  editorFocusRevision?: number;
  draftFocusRequest?:number;
  onDraftFocusHandled?:(request:number)=>void;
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
  mobilePlacementSignal,
  mobilePlacementSignals,
  onReleaseHeldItem,
  placementScopeKey,
  mobileEnglish = false,
  editorFocusRevision,
  draftFocusRequest=0,onDraftFocusHandled
}: CraftsWorkspaceProps) {
  const { isMobile } = useMobileViewport();
  const draftsRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(isMobile||!draftFocusRequest||!draftItemsPanel)return;
    const timer=window.setTimeout(()=>{
      const region=draftsRef.current;
      const search=region?.querySelector<HTMLInputElement>('[aria-label="draft-item-search"]');
      if(search){search.focus({preventScroll:true});region?.scrollIntoView?.({block:'nearest',behavior:'smooth'});onDraftFocusHandled?.(draftFocusRequest);}
    },0);
    return ()=>window.clearTimeout(timer);
  },[isMobile,draftFocusRequest,!!draftItemsPanel,onDraftFocusHandled]);

  if (isMobile) {
    return (
      <MobileCraftsWorkspace
        mode={mode}
        editorFocusRevision={editorFocusRevision}
        draftFocusRequest={draftFocusRequest} onDraftFocusHandled={onDraftFocusHandled}
        favoritesPanel={favoritesPanel}
        recipeBuilder={recipeBuilder}
        recipeFiles={recipeFiles}
        neiPanel={neiPanel}
        draftItemsPanel={draftItemsPanel}
        draftTemplatesPanel={draftTemplatesPanel}
        selectedDraftItemRaw={selectedDraftItemRaw}
        onClearDraftSelection={onClearDraftSelection}
        heldItemRaw={heldItemRaw}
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
        {draftItemsPanel ? <div ref={draftsRef} className="crafts-region crafts-drafts-region">{draftItemsPanel}</div> : null}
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
