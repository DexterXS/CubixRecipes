import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

import { collectMobileWorkspaceDiagnostics } from '../../icon-lab/mobileWorkspaceDiagnostics';
import { MobileCraftsNavigation, type MobileCraftsTab } from './MobileCraftsNavigation';
import { MobileCraftsPage } from './MobileCraftsPage';
import { useMobileItemPlacement, type MobilePlacementSignal } from './useMobileItemPlacement';
import { useMobileViewport } from './useMobileViewport';
import { useMobilePageScroll } from './useMobilePageScroll';
import './MobileCraftsWorkspace.css';

interface MobileCraftsWorkspaceProps {
  mode: 'editor' | 'fastEditor';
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
  english?: boolean;
  editorFocusRevision?: number;
  draftFocusRequest?:number;
  onDraftFocusHandled?:(request:number)=>void;
}

type AuxiliaryTab = Exclude<MobileCraftsTab, 'craft'>;
const MOBILE_CRAFTS_HEADER_HEIGHT = 52;

type MobileDiagnosticsWindow = Window & {
  __cubixLastMobileWorkspaceDiagnostics?: Record<string, unknown> | null;
};

const PAGE_TITLES_RU: Record<AuxiliaryTab, string> = {
  nei: 'NEI',
  favorites: 'Избранное',
  drafts: 'Черновики',
  more: 'Дополнительные действия'
};

const PAGE_TITLES_EN: Record<AuxiliaryTab, string> = {
  nei: 'NEI',
  favorites: 'Favorites',
  drafts: 'Drafts',
  more: 'More actions'
};

export function MobileCraftsWorkspace({
  mode,
  favoritesPanel,
  recipeBuilder,
  recipeFiles,
  neiPanel,
  draftItemsPanel,
  draftTemplatesPanel,
  selectedDraftItemRaw = null,
  onClearDraftSelection,
  heldItemRaw,
  mobilePlacementSignal = null,
  mobilePlacementSignals,
  onReleaseHeldItem,
  placementScopeKey = 'default',
  english = false,
  editorFocusRevision = 0,
  draftFocusRequest=0,onDraftFocusHandled
}: MobileCraftsWorkspaceProps) {
  const { height } = useMobileViewport();
  const [activeTab, setActiveTab] = useState<MobileCraftsTab>('craft');
  const previousActiveTabRef = useRef<MobileCraftsTab>(activeTab);
  const releasePointerRef = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const activePointerIdsRef = useRef<Set<number>>(new Set());
  const showFavorites = favoritesPanel !== null && favoritesPanel !== undefined;
  const showDrafts = Boolean(draftItemsPanel || draftTemplatesPanel);
  const showDraftTemplates = Boolean(selectedDraftItemRaw && draftTemplatesPanel);
  const rememberScroll = useMobilePageScroll(activeTab, showDraftTemplates);
  const pageTitles = english ? PAGE_TITLES_EN : PAGE_TITLES_RU;
  const { cancelSession } = useMobileItemPlacement({
    signal: mobilePlacementSignal,
    signals: mobilePlacementSignals,
    scopeKey: placementScopeKey,
    activeTab,
    setActiveTab
  });

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const diagnosticsWindow = window as MobileDiagnosticsWindow;
    const capture = () => {
      const report = collectMobileWorkspaceDiagnostics();
      if (report) {
        diagnosticsWindow.__cubixLastMobileWorkspaceDiagnostics = {
          ...report,
          live: true,
          source: 'mounted-mobile-workspace',
          capturedAt: new Date().toISOString()
        };
      }
      return report;
    };
    capture();
    return () => {
      const report = collectMobileWorkspaceDiagnostics();
      if (report) {
        diagnosticsWindow.__cubixLastMobileWorkspaceDiagnostics = {
          ...report,
          live: false,
          source: 'last-mounted-mobile-workspace',
          capturedAt: new Date().toISOString()
        };
      }
    };
  }, [activeTab]);
  const viewportStyle = useMemo<CSSProperties>(() => (
    height
      ? {
        '--mobile-visual-viewport-height': `${height}px`,
        '--mobile-crafts-available-height': `${Math.max(0, height - MOBILE_CRAFTS_HEADER_HEIGHT)}px`
      } as CSSProperties
      : {}
  ), [height]);

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const rootWasLocked = root.classList.contains('mobile-crafts-scroll-locked');
    const bodyWasLocked = body.classList.contains('mobile-crafts-scroll-locked');
    root.classList.add('mobile-crafts-scroll-locked');
    body.classList.add('mobile-crafts-scroll-locked');
    return () => {
      if (!rootWasLocked) root.classList.remove('mobile-crafts-scroll-locked');
      if (!bodyWasLocked) body.classList.remove('mobile-crafts-scroll-locked');
    };
  }, []);

  const seenEditorFocus = useRef(editorFocusRevision);
  useEffect(() => {
    if (seenEditorFocus.current === editorFocusRevision) return;
    seenEditorFocus.current = editorFocusRevision;
    cancelSession();
    setActiveTab('craft');
  }, [editorFocusRevision, cancelSession]);

  useEffect(()=>{
    if(!draftFocusRequest||!showDrafts)return;
    cancelSession();setActiveTab('drafts');onDraftFocusHandled?.(draftFocusRequest);
  },[draftFocusRequest,showDrafts,cancelSession,onDraftFocusHandled]);

  useEffect(() => {
    if (activeTab === 'favorites' && !showFavorites) setActiveTab('craft');
    if (activeTab === 'drafts' && !showDrafts) setActiveTab('craft');
  }, [activeTab, showDrafts, showFavorites]);

  useEffect(() => {
    const previous = previousActiveTabRef.current;
    previousActiveTabRef.current = activeTab;
    if (previous !== activeTab) {
      document.querySelectorAll<HTMLDetailsElement>('details[data-close-on-select][open]').forEach((details) => {
        details.removeAttribute('open');
      });
      window.dispatchEvent(new Event('cubixrecipes:mobile-surface-change'));
    }
    // Focus stays in the navigation across deliberate and automatic changes.
    // Avoid stealing focus from a real modal opened by the selected action.
    if (activeTab !== previous && !document.querySelector('[aria-modal="true"]')) {
      document.querySelector<HTMLButtonElement>(`[data-mobile-crafts-tab="${activeTab}"]`)?.focus({ preventScroll: true });
    }
  }, [activeTab]);

  const pageContent: Record<AuxiliaryTab, ReactNode> = {
    nei: <div className="mobile-crafts-page-panel mobile-crafts-page-panel-nei">{neiPanel}</div>,
    favorites: <div className="mobile-crafts-page-panel mobile-crafts-page-panel-favorites">{favoritesPanel}</div>,
    drafts: (
      <div className="mobile-crafts-page-panel mobile-crafts-page-panel-drafts">
        <div className="mobile-crafts-drafts-view" data-drafts-view="items" hidden={showDraftTemplates} aria-hidden={showDraftTemplates}>
          {draftItemsPanel}
        </div>
        <div className="mobile-crafts-drafts-view" data-drafts-view="templates" hidden={!showDraftTemplates} aria-hidden={!showDraftTemplates}>
          <button type="button" className="mobile-crafts-drafts-back" onClick={onClearDraftSelection}>
            {english ? '← Back to items' : '← Назад к предметам'}
          </button>
          {draftTemplatesPanel}
        </div>
      </div>
    ),
    more: <div className="mobile-crafts-page-panel mobile-crafts-page-panel-more">{recipeFiles}</div>
  };

  const availablePages: AuxiliaryTab[] = [
    'nei',
    ...(showFavorites ? ['favorites' as const] : []),
    ...(showDrafts ? ['drafts' as const] : []),
    'more'
  ];

  function selectTab(tab: MobileCraftsTab) {
    if (activeTab === tab) return;
    cancelSession();
    setActiveTab(tab);
  }

  function isSafeReleaseTarget(event: ReactPointerEvent<HTMLDivElement>): boolean {
    const path = typeof event.nativeEvent.composedPath === 'function'
      ? event.nativeEvent.composedPath()
      : [event.target];
    let editorReached = false;
    const unsafeSelector = [
      '.grid-wrap', '.grid-cell', '.cell-visual', '.cell-icon-slot', '.cell-raw-input', '.cell-preview',
      '.craft-output-slot', '.mobile-crafts-page-aux', '.mobile-crafts-navigation', '.touch-held-item-bar',
      'button', 'a', 'input', 'select', 'textarea', 'summary', '[role="button"]', '[role="menuitem"]',
      '[data-craft-control]', '[data-close-on-select]', '[data-tooltip]', '[role="tooltip"]',
      '.nei-context-menu', '.mobile-item-inspection', '.draft-template-context-menu', '.cloud-file-context-menu'
    ].join(',');
    for (const entry of path) {
      if (!(entry instanceof Element)) continue;
      if (entry.classList.contains('mobile-crafts-editor')) editorReached = true;
      if (entry.matches(unsafeSelector)) {
        return false;
      }
    }
    return editorReached;
  }

  function handleEditorPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!heldItemRaw) return;
    activePointerIdsRef.current.add(event.pointerId);
    if (event.isPrimary === false || activePointerIdsRef.current.size > 1) {
      if (releasePointerRef.current) releasePointerRef.current.moved = true;
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      activePointerIdsRef.current.delete(event.pointerId);
      return;
    }
    releasePointerRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function handleEditorPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointer = releasePointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) pointer.moved = true;
  }

  function clearEditorPointer(event: ReactPointerEvent<HTMLDivElement>) {
    activePointerIdsRef.current.delete(event.pointerId);
    if (releasePointerRef.current?.pointerId === event.pointerId) releasePointerRef.current = null;
  }

  function handleEditorPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const pointer = releasePointerRef.current;
    const shouldRelease = Boolean(pointer
      && pointer.pointerId === event.pointerId
      && !pointer.moved
      && activePointerIdsRef.current.size === 1
      && isSafeReleaseTarget(event));
    clearEditorPointer(event);
    if (shouldRelease && heldItemRaw) {
      onReleaseHeldItem?.('background');
    }
  }

  function handleEditorPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    clearEditorPointer(event);
  }

  function handleEditorScroll() {
    if (releasePointerRef.current) releasePointerRef.current.moved = true;
  }

  return (
    <section className={`mobile-crafts-workspace mobile-crafts-workspace-${mode}`} style={viewportStyle} onScrollCapture={rememberScroll}>
      <div
        className="mobile-crafts-page mobile-crafts-editor"
        id="mobile-crafts-page-craft"
        data-crafts-page="craft"
        role="region"
        aria-label={english ? 'Recipe editor' : 'Редактор рецепта'}
        hidden={activeTab !== 'craft'}
        onPointerDownCapture={handleEditorPointerDown}
        onPointerMoveCapture={handleEditorPointerMove}
        onPointerUpCapture={handleEditorPointerUp}
        onPointerCancelCapture={handleEditorPointerCancel}
        onScrollCapture={handleEditorScroll}
      >
        {recipeBuilder}
      </div>

      {availablePages.map((tab) => (
        <MobileCraftsPage key={tab} id={tab} active={activeTab === tab} title={pageTitles[tab]}>
          {pageContent[tab]}
        </MobileCraftsPage>
      ))}

      <MobileCraftsNavigation
        activeTab={activeTab}
        onSelect={selectTab}
        showFavorites={showFavorites}
        showDrafts={showDrafts}
        english={english}
      />
    </section>
  );
}
