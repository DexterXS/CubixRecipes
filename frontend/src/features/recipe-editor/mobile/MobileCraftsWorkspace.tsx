import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { collectMobileWorkspaceDiagnostics } from '../../icon-lab/mobileWorkspaceDiagnostics';
import { MobileCraftsNavigation, type MobileCraftsTab } from './MobileCraftsNavigation';
import { MobileCraftsSheet, getInitialMobileCraftsSheetSize, type MobileCraftsSheetSize } from './MobileCraftsSheet';
import { useMobileViewport } from './useMobileViewport';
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
  itemPickRevision?: number;
  english?: boolean;
}

type SheetTab = Exclude<MobileCraftsTab, 'craft'>;
const MOBILE_CRAFTS_HEADER_HEIGHT = 52;

type MobileDiagnosticsWindow = Window & {
  __cubixLastMobileWorkspaceDiagnostics?: Record<string, unknown> | null;
};

const SHEET_TITLES_RU: Record<SheetTab, string> = {
  nei: 'NEI',
  favorites: 'Избранное',
  drafts: 'Черновики',
  more: 'Дополнительные действия'
};

const SHEET_TITLES_EN: Record<SheetTab, string> = {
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
  itemPickRevision = 0,
  english = false
}: MobileCraftsWorkspaceProps) {
  const { height } = useMobileViewport();
  const [activeTab, setActiveTab] = useState<MobileCraftsTab>('craft');
  const [pinnedTabs, setPinnedTabs] = useState<Record<SheetTab, boolean>>({
    nei: false,
    favorites: false,
    drafts: false,
    more: false
  });
  const [sheetSizes, setSheetSizes] = useState<Record<SheetTab, MobileCraftsSheetSize>>(() => ({
    nei: getInitialMobileCraftsSheetSize('nei'),
    favorites: getInitialMobileCraftsSheetSize('favorites'),
    drafts: getInitialMobileCraftsSheetSize('drafts'),
    more: getInitialMobileCraftsSheetSize('more')
  }));
  const previousPickRevisionRef = useRef(itemPickRevision);
  const previousActiveTabRef = useRef<MobileCraftsTab>(activeTab);
  const showFavorites = favoritesPanel !== null && favoritesPanel !== undefined;
  const showDrafts = Boolean(draftItemsPanel || draftTemplatesPanel);
  const showDraftTemplates = Boolean(selectedDraftItemRaw && draftTemplatesPanel);
  const sheetTitles = english ? SHEET_TITLES_EN : SHEET_TITLES_RU;
  const expandedSheetOpen = activeTab !== 'craft' && sheetSizes[activeTab] === 'expanded';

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
  }, [activeTab, activeTab === 'craft' ? null : sheetSizes[activeTab]]);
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

  useEffect(() => {
    if (activeTab === 'favorites' && !showFavorites) setActiveTab('craft');
    if (activeTab === 'drafts' && !showDrafts) setActiveTab('craft');
  }, [activeTab, showDrafts, showFavorites]);

  useEffect(() => {
    const previous = previousPickRevisionRef.current;
    previousPickRevisionRef.current = itemPickRevision;
    if (itemPickRevision !== previous && activeTab !== 'craft' && !pinnedTabs[activeTab as SheetTab]) {
      setActiveTab('craft');
    }
  }, [activeTab, itemPickRevision, pinnedTabs]);

  useEffect(() => {
    const previous = previousActiveTabRef.current;
    previousActiveTabRef.current = activeTab;
    if (previous !== activeTab) {
      document.querySelectorAll<HTMLDetailsElement>('details[data-close-on-select][open]').forEach((details) => {
        details.removeAttribute('open');
      });
      window.dispatchEvent(new Event('cubixrecipes:mobile-surface-change'));
    }
    if (activeTab === 'craft' && previous !== 'craft') {
      window.requestAnimationFrame(() => {
        document.querySelector<HTMLButtonElement>('[data-mobile-crafts-tab="craft"]')?.focus({ preventScroll: true });
      });
    }
  }, [activeTab]);

  const sheetContent: Record<SheetTab, ReactNode> = {
    nei: <div className="mobile-crafts-sheet-panel mobile-crafts-sheet-panel-nei">{neiPanel}</div>,
    favorites: <div className="mobile-crafts-sheet-panel mobile-crafts-sheet-panel-favorites">{favoritesPanel}</div>,
    drafts: (
      <div className="mobile-crafts-sheet-panel mobile-crafts-sheet-panel-drafts">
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
    more: <div className="mobile-crafts-sheet-panel mobile-crafts-sheet-panel-more">{recipeFiles}</div>
  };

  const availableSheets: SheetTab[] = [
    'nei',
    ...(showFavorites ? ['favorites' as const] : []),
    ...(showDrafts ? ['drafts' as const] : []),
    'more'
  ];

  function selectTab(tab: MobileCraftsTab) {
    if (tab === 'craft') {
      setActiveTab('craft');
      return;
    }
    if (activeTab === tab) {
      setActiveTab('craft');
      return;
    }
    setActiveTab(tab);
  }

  function setSheetSize(tab: SheetTab, size: MobileCraftsSheetSize) {
    setSheetSizes((current) => ({ ...current, [tab]: size }));
  }

  function setPinned(tab: SheetTab, pinned: boolean) {
    setPinnedTabs((current) => ({ ...current, [tab]: pinned }));
  }

  return (
    <section className={`mobile-crafts-workspace mobile-crafts-workspace-${mode}`} style={viewportStyle}>
      <div className="mobile-crafts-editor" aria-label="Редактор рецепта" aria-hidden={expandedSheetOpen}>
        {recipeBuilder}
      </div>

      <div className="mobile-crafts-sheet-stack" aria-live="polite">
        {availableSheets.map((tab) => {
          const open = activeTab === tab;
          return (
            <div key={tab} className={`mobile-crafts-sheet-layer ${open ? 'is-active' : ''}`.trim()} aria-hidden={!open}>
              <MobileCraftsSheet
                id={tab}
                open={open}
                title={sheetTitles[tab]}
                size={sheetSizes[tab]}
                onSizeChange={(size) => setSheetSize(tab, size)}
                pinned={pinnedTabs[tab]}
                onPinnedChange={(pinned) => setPinned(tab, pinned)}
                onClose={() => setActiveTab('craft')}
                english={english}
              >
                {sheetContent[tab]}
              </MobileCraftsSheet>
            </div>
          );
        })}
      </div>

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
