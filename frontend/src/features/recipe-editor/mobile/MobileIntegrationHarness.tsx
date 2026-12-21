import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import { Panel } from '../../../components/Panel';
import { ItemTooltipLayer } from '../../../components/ItemTooltipLayer';
import { ItemSprite } from '../../icons/ItemSprite';
import { IconSurfaceSettingsHost, IconSurfaceSettingsTrigger } from '../../icon-settings/IconSurfaceSettingsHost';
import { IconSurfaceSettingsProvider } from '../../icon-settings/IconSurfaceSettingsContext';
import { defaultIconSurfaceSettings, defaultMobileIconSurfaceSettings, buildIconSurfaceCssVars } from '../../icon-settings/iconSurfaces';
import { collectMobileWorkspaceDiagnostics } from '../../icon-lab/mobileWorkspaceDiagnostics';
import { DraftsWorkspace, DraftsWorkspaceStateProvider, type DraftGroupSummary, type DraftItemSummary } from '../../drafts/DraftsWorkspace';
import { NeiIconItem } from '../../nei/NeiIconItem';
import { NeiModFilter } from '../../nei/NeiModFilter';
import { NeiModGroups } from '../../nei/NeiModGroups';
import { useNeiModFilter } from '../../nei/useNeiModFilter';
import type { NeiModEntryLike } from '../../nei/neiModUtils';
import { normalizeSpriteSourceRect, spriteStyle } from '../../../services/atlas/spriteGeometry';
import { MobileCraftsWorkspace } from './MobileCraftsWorkspace';
import type { MobilePanelBehavior, MobilePlacementEventType, MobilePlacementSignal } from './useMobileItemPlacement';
import type { NeiFavoritesProfile, RecipeDraftTemplate, UiPreferences } from '../../../types';
import { AppSettingsModal } from '../../settings/AppSettingsModal';
import './MobileCraftsWorkspace.css';

type HarnessEntry = NeiModEntryLike & { id: number; iconIndex: number };

type HarnessWindow = Window & {
  __cubixIntegrationDiagnose?: () => unknown;
  __cubixIntegrationSelectDraft?: (raw: string) => void;
  __cubixIntegrationSelectNei?: (raw?: string) => void;
  __cubixIntegrationSelectFavorite?: (raw?: string) => void;
  __cubixIntegrationPlaceAt?: (index: number) => void;
  __cubixIntegrationRelease?: () => void;
  __cubixIntegrationSetBehavior?: (behavior: MobilePanelBehavior) => void;
  __cubixIntegrationReadPlacement?: () => unknown;
};

function makeAtlas(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const colors = ['#9a4f20', '#c4b432', '#31a85b', '#396fd6', '#ad3a9c', '#d98231', '#53b5b1', '#d34a4a'];
  for (let index = 0; index < 100; index += 1) {
    const x = (index % 10) * 32;
    const y = Math.floor(index / 10) * 32;
    context.fillStyle = colors[index % colors.length];
    const inset = index % 3 === 0 ? 2 : index % 3 === 1 ? 6 : 9;
    context.fillRect(x + inset, y + (index % 4), 32 - inset - (index % 5), 28 - (index % 4));
    context.fillStyle = '#111827';
    context.fillRect(x + 1, y + 1, 1, 1);
  }
  return canvas.toDataURL('image/png');
}

function makeEntries(): HarnessEntry[] {
  return Array.from({ length: 100 }, (_, index) => {
    const modId = index === 0 ? 'minecraft' : index === 1 ? 'energyadditions' : index === 2 ? 'betternether' : `testmod${index}`;
    return {
      id: index,
      key: `<${modId}:sample_${index}>`,
      displayRu: `${modId} item ${index}`,
      displayEn: `${modId} item ${index}`,
      iconIndex: index
    };
  });
}

function makeDraftEntries(): { entries: DraftItemSummary[]; groups: DraftGroupSummary[] } {
  const entries = Array.from({ length: 300 }, (_, index) => ({
    raw: `<minecraft:draft_${index}>`,
    draftCount: (index % 4) + 1,
    hasNbt: index % 7 === 0
  }));
  const groups = Array.from({ length: 30 }, (_, groupIndex) => ({
    name: `22.09.2026 · группа ${groupIndex + 1}`,
    key: `date-${groupIndex}`,
    items: entries.slice(groupIndex * 10, groupIndex * 10 + 10)
  }));
  return { entries, groups };
}

function iconForEntry(entry: HarnessEntry, atlasUrl: string, className = 'nei-mod-atlas') {
  if (entry.id % 17 === 0) {
    return <ItemSprite imageUrl={atlasUrl} imageClassName="harness-static-mod-icon" alt="" />;
  }
  const normalized = normalizeSpriteSourceRect({
    x: (entry.iconIndex % 10) * 32,
    y: Math.floor(entry.iconIndex / 10) * 32,
    w: 32,
    h: 32,
    atlasWidth: 320,
    atlasHeight: 320,
    imageUrl: atlasUrl
  });
  return <ItemSprite atlasStyle={spriteStyle(normalized!, 32)} atlasClassName={className} alt="" />;
}

function HarnessNeiPanel({ atlasUrl, onPick }: { atlasUrl: string; onPick: (raw: string) => void }) {
  const entries = useMemo(makeEntries, []);
  const filter = useNeiModFilter(entries, { serverId: 'visual-harness', userKey: 'visual-harness' });
  const [itemQuery, setItemQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [groupPages, setGroupPages] = useState<Record<string, number>>({});
  const pageSize = 24;
  const searchedEntries = useMemo(() => {
    const query = itemQuery.trim().toLowerCase();
    return query
      ? filter.modFilteredEntries.filter((entry) => `${entry.key} ${entry.displayRu ?? ''} ${entry.displayEn ?? ''}`.toLowerCase().includes(query))
      : filter.modFilteredEntries;
  }, [filter.modFilteredEntries, itemQuery]);
  const groups = useMemo(() => {
    const byId = new Map<string, HarnessEntry[]>();
    searchedEntries.forEach((entry) => {
      const id = entry.key.replace(/^<+/, '').split(':', 1)[0];
      const current = byId.get(id) ?? [];
      current.push(entry);
      byId.set(id, current);
    });
    return filter.availableMods
      .filter((mod) => filter.selectedIds.has(mod.id))
      .map((mod) => {
        const items = byId.get(mod.id) ?? [];
        const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
        const page = Math.min(groupPages[mod.id] ?? 0, pageCount - 1);
        return {
          id: mod.id,
          first: items[0] ?? mod.first,
          count: items.length,
          expanded: Boolean(expandedGroups[mod.id]),
          page,
          pageCount,
          items: items.slice(page * pageSize, (page + 1) * pageSize)
        };
      });
  }, [expandedGroups, filter.availableMods, filter.modFilteredEntries, filter.selectedIds, groupPages, pageSize, searchedEntries]);

  const renderIcon = (entry: HarnessEntry): ReactNode => iconForEntry(entry, atlasUrl);
  const renderItem = (entry: HarnessEntry) => (
    <NeiIconItem
      key={entry.id}
      raw={entry.key}
      ariaLabelPrefix="nei-item"
      className="nei-item recipe-available"
      icon={<span className="nei-icon" aria-hidden="true">{iconForEntry(entry, atlasUrl, 'nei-atlas-icon')}</span>}
      tooltip={null}
      draggable={false}
      onPick={(raw) => onPick(raw)}
      onOutputPick={() => undefined}
      onOpenActions={() => undefined}
      onInspect={() => undefined}
      onHover={() => undefined}
    />
  );

  return (
    <div className="workspace-panel-shell panel-nei">
      <Panel title="NEI предметы" subtitle="Реальные NeiModGroups + ItemSprite" className="nei-panel">
        <IconSurfaceSettingsHost surfaceId="nei" trigger="none">
          <div className="nei-search-row">
            <input aria-label="nei-search" type="search" value={itemQuery} onChange={(event) => setItemQuery(event.target.value)} placeholder="Поиск предмета" />
            <NeiModFilter
              availableMods={filter.availableMods}
              filteredMods={filter.filteredMods}
              modFilterQuery={filter.modFilterQuery}
              setModFilterQuery={filter.setModFilterQuery}
              selection={filter.selection}
              selectedIds={filter.selectedIds}
              selectedCount={filter.selectedCount}
              isFilterActive={filter.isFilterActive}
              toggleMod={filter.toggleMod}
              selectOnly={filter.selectOnly}
              selectAll={filter.selectAll}
              clearAll={filter.clearAll}
              invertSelection={filter.invertSelection}
              resetFilter={filter.resetFilter}
              renderIcon={renderIcon}
            />
            <IconSurfaceSettingsTrigger surfaceId="nei" title="Настройки отображения NEI" size="compact" />
          </div>
          <button type="button" className="nei-collapse" hidden={!groups.some((group) => group.expanded)} onClick={() => setExpandedGroups({})}>Свернуть всё</button>
          <div className="nei-list" aria-label="nei-items">
            <NeiModGroups
              groups={groups}
              toggle={(id) => setExpandedGroups((current) => ({ ...current, [id]: !current[id] }))}
              changePage={(id, delta) => setGroupPages((current) => ({ ...current, [id]: Math.max(0, (current[id] ?? 0) + delta) }))}
              renderItem={renderItem}
              renderIcon={renderIcon}
              english={false}
            />
          </div>
        </IconSurfaceSettingsHost>
      </Panel>
    </div>
  );
}

function HarnessFavoritesPanel({ atlasUrl, onPick }: { atlasUrl: string; onPick: (raw: string) => void }) {
  const [category, setCategory] = useState('default');
  const raw = '<minecraft:favourite_sample>';
  const entry: HarnessEntry = { id: 8, key: raw, displayRu: 'favourite sample', displayEn: 'favourite sample', iconIndex: 8 };
  return (
    <div className="workspace-panel-shell panel-nei-favorites">
      <Panel title="Избранное" className="nei-panel-favorites">
        <div className="harness-favorite-categories" aria-label="favorite-categories">
          <button type="button" className={category === 'default' ? 'active' : ''} onClick={() => setCategory('default')}>Основное</button>
          <button type="button" className={category === 'blocks' ? 'active' : ''} onClick={() => setCategory('blocks')}>Блоки</button>
        </div>
        <div className="favorite-items nei-list" aria-label="nei-favorites-items">
          <NeiIconItem
            raw={raw}
            ariaLabelPrefix="favorite-item"
            className="nei-item favorite-item recipe-available"
            icon={<span className="nei-icon favorite-icon" aria-hidden="true">{iconForEntry(entry, atlasUrl, 'nei-atlas-icon')}</span>}
            draggable={false}
            onPick={(nextRaw) => onPick(nextRaw)}
            onOutputPick={() => undefined}
            onOpenActions={() => undefined}
            onInspect={() => undefined}
            onHover={() => undefined}
          />
        </div>
        <span className="harness-favorite-state" data-testid="harness-favorite-category">{category}</span>
      </Panel>
    </div>
  );
}

function makeDraftProps(atlasUrl: string, selectedDraftItemRaw: string | null, onSelectDraftItem: (raw: string) => void) {
  const { entries, groups } = makeDraftEntries();
  const icon = (raw: string) => {
    const index = Number(raw.match(/(\d+)>?$/)?.[1] ?? 0) % 100;
    const normalized = normalizeSpriteSourceRect({ x: (index % 10) * 32, y: Math.floor(index / 10) * 32, w: 32, h: 32, atlasWidth: 320, atlasHeight: 320, imageUrl: atlasUrl });
    return <ItemSprite atlasStyle={spriteStyle(normalized!, 30)} atlasClassName="nei-atlas-icon" alt="" />;
  };
  return {
    email: 'visual-harness@example.invalid',
    selectedDraftItemRaw,
    draftItemEntries: entries,
    groupedDraftItems: groups,
    draftItemSearchQuery: '',
    draftItemSortMode: 'date-desc',
    draftItemGroupMode: 'date',
    draftPreferencesStatus: undefined,
    collapsedDraftGroups: {},
    draftItemPage: 0,
    draftItemPageCount: 1,
    selectedDraftTemplates: [] as RecipeDraftTemplate[],
    itemPanelAtlas: null,
    draftPreviewAtlasUrl: '',
    heldItemRaw: null,
    displayMode: 'icons' as const,
    animationsEnabled: true,
    canManageCloudFiles: false,
    resolveCellTitle: (raw: string) => raw,
    renderDraftCatalogIcon: icon,
    renderCraftItemIcon: () => null,
    renderItemTooltip: () => null,
    resolveRecipeGridIconStyle: () => undefined,
    getRecipeAvailability: () => 'available' as const,
    onSelectDraftItem,
    onChangeDraftSearch: () => undefined,
    onChangeDraftSort: () => undefined,
    onChangeDraftGroup: () => undefined,
    onChangeDraftPage: () => undefined,
    onToggleDraftGroup: () => undefined,
    onOpenDraft: () => undefined,
    onOpenDraftContextMenu: () => undefined,
    onExportDrafts: () => undefined,
    onItemHover: () => undefined,
    region: 'items' as const
  };
}

function HarnessRecipeBuilder({ heldItemRaw, placedItems, onPlace, onRelease }: {
  heldItemRaw: string | null;
  placedItems: Array<string | null>;
  onPlace: (index: number) => void;
  onRelease: () => void;
}) {
  return (
    <div className="harness-real-recipe panel-recipe-builder" data-testid="harness-recipe-builder">
      {heldItemRaw ? (
        <div className="touch-held-item-bar" data-testid="harness-held-item" aria-label="touch-held-item">
          <span className="touch-held-item-icon" aria-hidden="true">✦</span>
          <span className="touch-held-item-text"><strong>{heldItemRaw}</strong><code>{placedItems.filter(Boolean).length} placed</code></span>
          <button type="button" className="touch-held-item-clear" aria-label="clear-held-item" onClick={onRelease}>✕</button>
        </div>
      ) : null}
      <div className="harness-recipe-background" data-testid="harness-recipe-background">
        <div className="harness-grid-wrap grid-wrap" data-grid-size="9" aria-label="harness-craft-grid-9x9">
          {placedItems.map((raw, index) => (
            <button
              type="button"
              key={index}
              className={`grid-cell ${raw ? 'is-filled' : 'is-empty'}`}
              data-craft-cell="true"
              data-harness-cell={index}
              data-item-raw={raw ?? undefined}
              aria-label={`harness-cell-${index}`}
              onClick={() => onPlace(index)}
            >
              {raw ? '■' : ''}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MobileIntegrationHarness() {
  const [selectedDraftItemRaw, setSelectedDraftItemRaw] = useState<string | null>(null);
  const [atlasUrl] = useState(makeAtlas);
  const [heldItemRaw, setHeldItemRaw] = useState<string | null>(null);
  const heldItemRef = useRef<string | null>(null);
  const [placedItems, setPlacedItems] = useState<Array<string | null>>(() => Array.from({ length: 81 }, () => null));
  const [mobilePanelBehavior, setMobilePanelBehavior] = useState<MobilePanelBehavior>('auto');
  const [placementSignals, setPlacementSignals] = useState<MobilePlacementSignal[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const placementRevisionRef = useRef(0);
  const draftProps = useMemo(() => makeDraftProps(atlasUrl, selectedDraftItemRaw, setSelectedDraftItemRaw), [atlasUrl, selectedDraftItemRaw]);
  const harnessUiPreferences = useMemo(() => ({
    display_mode: 'icons',
    animations_enabled: true,
    density_mode: 'normal',
    editor_mode: 'edit',
    theme_mode: 'dark',
    ui_scale: 1,
    nei_page_size: 32,
    language: 'ru',
    active_view_tab: 'editor',
    reset_layout_version: 4,
    panel_layout: [],
    workspace_layout: { columns: 3, compact_header: true },
    icon_surfaces: defaultIconSurfaceSettings,
    mobile_icon_surfaces: defaultMobileIconSurfaceSettings
  } as UiPreferences), []);
  const harnessFavorites = useMemo(() => ({
    activeTabId: 'default',
    favoriteHotkey: 'A',
    hiddenPatterns: [],
    tabs: [{ id: 'default', name: 'Основное', iconRaw: null, items: [] }]
  } as NeiFavoritesProfile), []);

  function emit(type: MobilePlacementEventType, source?: 'nei' | 'favorites' | 'craft' | 'other', raw?: string | null) {
    placementRevisionRef.current += 1;
    const nextSignal: MobilePlacementSignal = { id: placementRevisionRef.current, type, source, raw: raw ?? null, scopeKey: 'integration-scope' };
    setPlacementSignals((current) => [...current.slice(-63), nextSignal]);
  }

  function pick(raw: string, source: 'nei' | 'favorites') {
    if (heldItemRef.current === raw) {
      heldItemRef.current = null;
      setHeldItemRaw(null);
      emit('CANCEL_SESSION', source, raw);
      return;
    }
    heldItemRef.current = raw;
    setHeldItemRaw(raw);
    emit(source === 'nei' ? 'PICK_FROM_NEI' : 'PICK_FROM_FAVORITES', source, raw);
  }

  function place(index: number) {
    const selectedRaw = heldItemRef.current;
    if (!selectedRaw) return;
    setPlacedItems((current) => current.map((raw, currentIndex) => currentIndex === index ? selectedRaw : raw));
    emit('PLACE_ITEM', 'craft', selectedRaw);
  }

  function release() {
    if (!heldItemRef.current) return;
    heldItemRef.current = null;
    setHeldItemRaw(null);
    emit('RELEASE_ON_BACKGROUND');
  }

  useEffect(() => {
    heldItemRef.current = heldItemRaw;
  }, [heldItemRaw]);

  useEffect(() => {
    const target = window as HarnessWindow;
    target.__cubixIntegrationDiagnose = collectMobileWorkspaceDiagnostics;
    target.__cubixIntegrationSelectDraft = setSelectedDraftItemRaw;
    target.__cubixIntegrationSelectNei = (raw = '<minecraft:sample_0>') => pick(raw, 'nei');
    target.__cubixIntegrationSelectFavorite = (raw = '<minecraft:favourite_sample>') => pick(raw, 'favorites');
    target.__cubixIntegrationPlaceAt = place;
    target.__cubixIntegrationRelease = release;
    target.__cubixIntegrationSetBehavior = (behavior) => {
      setMobilePanelBehavior(behavior);
      emit('CANCEL_SESSION', undefined, null);
    };
    target.__cubixIntegrationReadPlacement = () => ({
      heldItemRaw,
      placedCount: placedItems.filter(Boolean).length,
      placedItems,
      activeSheet: document.querySelector<HTMLElement>('.mobile-crafts-sheet[data-open="true"]')?.dataset.sheetId ?? 'craft'
    });
    return () => {
      delete target.__cubixIntegrationDiagnose;
      delete target.__cubixIntegrationSelectDraft;
      delete target.__cubixIntegrationSelectNei;
      delete target.__cubixIntegrationSelectFavorite;
      delete target.__cubixIntegrationPlaceAt;
      delete target.__cubixIntegrationRelease;
      delete target.__cubixIntegrationSetBehavior;
      delete target.__cubixIntegrationReadPlacement;
    };
  }, [heldItemRaw, placedItems]);

  return (
    <IconSurfaceSettingsProvider
      desktopSettings={defaultIconSurfaceSettings}
      mobileSettings={defaultMobileIconSurfaceSettings}
      onLiveChange={() => undefined}
      onSave={async () => undefined}
      canEdit
    >
      <main
        className="app-shell theme-dark is-crafts-workspace"
        style={buildIconSurfaceCssVars(
          window.innerWidth <= 760 ? defaultMobileIconSurfaceSettings : defaultIconSurfaceSettings,
          { width: window.innerWidth, height: window.innerHeight },
          defaultMobileIconSurfaceSettings
        )}
      >
        <DraftsWorkspaceStateProvider email="visual-harness@example.invalid" selectedDraftItemRaw={selectedDraftItemRaw} selectedDraftTemplates={[]}>
          <MobileCraftsWorkspace
            mode="editor"
            recipeBuilder={<HarnessRecipeBuilder heldItemRaw={heldItemRaw} placedItems={placedItems} onPlace={place} onRelease={release} />}
            recipeFiles={<div className="harness-real-files"><button type="button" aria-label="harness-open-settings" onClick={() => setSettingsOpen(true)}>Настройки поведения панели</button></div>}
            neiPanel={<HarnessNeiPanel atlasUrl={atlasUrl} onPick={(raw) => pick(raw, 'nei')} />}
            favoritesPanel={<HarnessFavoritesPanel atlasUrl={atlasUrl} onPick={(raw) => pick(raw, 'favorites')} />}
            draftItemsPanel={<DraftsWorkspace {...draftProps} />}
            draftTemplatesPanel={<div className="workspace-panel-shell"><Panel title="Рецепты выбранного предмета"><div>Template level fixture: {selectedDraftItemRaw ?? 'none'}</div></Panel></div>}
            selectedDraftItemRaw={selectedDraftItemRaw}
            onClearDraftSelection={() => setSelectedDraftItemRaw(null)}
            heldItemRaw={heldItemRaw}
            mobilePanelBehavior={mobilePanelBehavior}
            mobilePlacementSignals={placementSignals}
            onReleaseHeldItem={release}
            placementScopeKey="integration-scope"
          />
        </DraftsWorkspaceStateProvider>
        <ItemTooltipLayer renderTooltip={(raw) => <span className="item-tooltip-inline" data-testid="harness-item-tooltip">{raw}</span>} />
        <AppSettingsModal
          open={settingsOpen}
          uiPreferences={harnessUiPreferences}
          canManageSettings
          canUseNeiFavorites={false}
          sharedCraftDraftEnabled={false}
          iconSettingsEnabled
          isHotkeyDebugEnabled={false}
          debugFilters={{}}
          debugLevelFilters={{}}
          debugCategoryLabels={{}}
          debugLevelLabels={{}}
          neiFavorites={harnessFavorites}
          neiHiddenPatternsDraft=""
          mobilePanelBehavior={mobilePanelBehavior}
          onClose={() => setSettingsOpen(false)}
          onUiScaleChange={() => undefined}
          onNeiPageSizeChange={() => undefined}
          onSharedCraftDraftChange={() => undefined}
          onIconSettingsEnabledChange={() => undefined}
          onHotkeyDebugEnabledChange={() => undefined}
          onDebugFilterChange={() => undefined}
          onDebugLevelChange={() => undefined}
          onFavoriteHotkeyChange={() => undefined}
          onHiddenPatternsChange={() => undefined}
          onMobilePanelBehaviorChange={(behavior) => {
            setMobilePanelBehavior(behavior);
            emit('CANCEL_SESSION');
          }}
        />
      </main>
    </IconSurfaceSettingsProvider>
  );
}

const rootElement = document.querySelector('#root');
if (rootElement) createRoot(rootElement).render(<MobileIntegrationHarness />);
