import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';

import { Panel } from '../../components/Panel';
import { WorkbenchGrid } from '../../components/WorkbenchGrid';
import { IconSurfaceSettingsHost, IconSurfaceSettingsTrigger } from '../icon-settings/IconSurfaceSettingsHost';
import type { DisplayMode, ItemPanelAtlas, RecipeDraftTemplate } from '../../types';
import { DRAFT_ORIGINS,draftOrigin,draftOriginLabel,type DraftOrigin,type DraftOriginFilter,type DraftOriginCounts } from './draftOrigins';
import './DraftOrigins.css';
import './DraftCubePreview.css';
import { pickDraftBatch } from './draftBatch';
import { DraftOrganizationFilters, DraftOrganizationActions } from './DraftOrganizationControls';
import type { DraftOrganization } from './draftOrganization';
import { DraftAlternativesPanel } from './DraftAlternativesPanel';
import { DraftRecipeCost,type DraftPricing } from './DraftRecipeCost';
import { cloneDraftPreviewMatrix, updateDraftPreviewCell, type DraftPreviewMatrix } from './draftPreview';
import {
  DraftsWorkspaceStateProvider,
  useDraftsWorkspaceStateContext,
  useOptionalDraftsWorkspaceState,
  type DraftCloudSelection,
  type DraftCloudSelectionMode,
  type DraftsWorkspaceState
} from './useDraftsWorkspaceState';

export {
  DraftsWorkspaceStateProvider,
  useDraftsWorkspaceState
} from './useDraftsWorkspaceState';
export type {
  DraftCloudSelection,
  DraftCloudSelectionMode,
  DraftsWorkspaceState
} from './useDraftsWorkspaceState';

export type DraftItemAvailability = 'available' | 'missing' | 'unknown';

export interface DraftItemSummary {
  raw: string;
  draftCount: number;
  hasNbt: boolean;
  originCounts?: DraftOriginCounts;
}

export interface DraftGroupSummary {
  name: string;
  key: string;
  origin?: DraftOrigin;
  folder?: string;
  recipeType?:string;
  author?:string;
  items: DraftItemSummary[];
}

export type DraftsWorkspaceRegion = 'all' | 'items' | 'recipes';

export interface DraftsWorkspaceProps {
  layout?: 'standalone' | 'regions';
  email: string;
  preferenceScope?: string;
  selectedDraftItemRaw: string | null;
  draftItemEntries: DraftItemSummary[];
  groupedDraftItems: DraftGroupSummary[];
  draftItemSearchQuery: string;
  draftItemSortMode: string;
  draftItemGroupMode: string;
  organization?: DraftOrganization;
  draftOriginFilter?: DraftOriginFilter;
  draftOriginCounts?: DraftOriginCounts;
  onChangeDraftOrigin?: (filter: DraftOriginFilter) => void;
  draftSourceTemplates?: readonly RecipeDraftTemplate[];
  draftSourceSelectionScope?: {itemRaws: ReadonlySet<string>;templateIds: ReadonlySet<string>};
  draftPreferencesStatus?: string;
  draftSyncError?: string;
  alternativeScope?: string;
  onDraftAlternativeUpdated?: (draft: RecipeDraftTemplate, scope: string) => void;
  onDraftAlternativePending?: (id: string, scope: string, pending: boolean) => void;
  onRetryDraftSync?: () => void;
  collapsedDraftGroups: Record<string, boolean>;
  draftItemPage: number;
  draftItemPageCount: number;
  selectedDraftTemplates: RecipeDraftTemplate[];
  draftPricing?: DraftPricing;
  itemPanelAtlas?: ItemPanelAtlas | null;
  draftPreviewAtlasUrl: string;
  heldItemRaw?: string | null;
  displayMode: DisplayMode;
  animationsEnabled: boolean;
  canManageCloudFiles: boolean;
  resolveCellTitle: (raw: string) => string;
  renderDraftCatalogIcon: (raw: string) => ReactNode;
  renderCraftItemIcon: (raw: string, iconUrl?: string | null, animated?: boolean, frameTime?: number, title?: string) => ReactNode;
  renderItemTooltip: (raw: string) => ReactNode;
  resolveRecipeGridIconStyle: (raw: string) => CSSProperties | undefined;
  getRecipeAvailability: (raw: string) => DraftItemAvailability;
  onSelectDraftItem: (raw: string) => void;
  onChangeDraftSearch: (value: string) => void;
  onChangeDraftSort: (value: string) => void;
  onChangeDraftGroup: (value: string) => void;
  onChangeDraftPage: (delta: number) => void;
  onToggleDraftGroup: (key: string,collapsed?:boolean) => void;
  onOpenDraft: (draft: RecipeDraftTemplate, previewMatrix?: DraftPreviewMatrix) => void;
  onOpenDraftContextMenu: (draftId: string, x: number, y: number) => void;
  onExportDrafts: (selection: DraftCloudSelection) => void;
  onDownloadDrafts?: (selection: DraftCloudSelection) => void;
  onItemHover?: (raw: string | null) => void;
  /** Render one grid-ready region instead of the legacy two-column wrapper. */
  region?: DraftsWorkspaceRegion;
  /** Supply a shared state when multiple region instances are rendered separately. */
  controller?: DraftsWorkspaceState;
  /** Zero-based recipe page. When omitted, the right panel manages its own page. */
  draftTemplatePage?: number;
  /** Total number of recipe pages. Defaults to the local page calculation. */
  draftTemplatePageCount?: number;
  /** Controlled recipe pagination callback receiving the next zero-based page. */
  onChangeDraftTemplatePage?: (page: number) => void;
  draftItemsTitle?: string;
  draftTemplatesTitle?: string;
}

type DraftsWorkspaceRenderProps = Omit<DraftsWorkspaceProps, 'layout' | 'region' | 'controller'> & {
  controller: DraftsWorkspaceState;
  draftItemsTitle: string;
  draftTemplatesTitle: string;
};

const DRAFT_TEMPLATE_PAGE_SIZE = 6;

function draftTemplateDisplayName(draft: RecipeDraftTemplate, resolveCellTitle: (raw: string) => string): string {
  const exactTitle = resolveCellTitle(draft.outputRaw).trim();
  const generatedSuffix = draft.name.match(/(\s+#\d+)\s*$/)?.[1];
  if (!generatedSuffix || !exactTitle || exactTitle === draft.outputRaw) {
    return draft.name;
  }
  return `${exactTitle}${generatedSuffix}`;
}

function clampPage(page: number, pageCount: number): number {
  return Math.max(0, Math.min(Math.floor(page), Math.max(1, pageCount) - 1));
}

export function DraftsWorkspaceItemsPanel({
  controller,
  selectedDraftItemRaw,
  draftItemEntries,
  groupedDraftItems,
  draftItemSearchQuery,
  draftSourceTemplates,
  draftItemSortMode,
  draftItemGroupMode,
  organization,
  draftOriginFilter='all',
  draftOriginCounts,
  onChangeDraftOrigin,
  draftPreferencesStatus,
  draftSyncError,
  onRetryDraftSync,
  collapsedDraftGroups,
  draftItemPage,
  draftItemPageCount,
  draftItemsTitle,
  canManageCloudFiles,
  renderDraftCatalogIcon,
  renderItemTooltip,
  getRecipeAvailability,
  onSelectDraftItem,
  onChangeDraftSearch,
  onChangeDraftSort,
  onChangeDraftGroup,
  onChangeDraftPage,
  onToggleDraftGroup,
  onExportDrafts,
  onDownloadDrafts,
  onItemHover
}: DraftsWorkspaceRenderProps) {
  const {
    selectedItemRaws,
    multiSelectMode,
    setMultiSelectMode,
    selectAllItems,
    cloudSelectionMode,
    handleItemClick,
    setCloudSelectionMode,
    clearItemSelection
  } = controller;

  function batchSelection(mode: DraftCloudSelectionMode): DraftCloudSelection {
    return {
      itemRaws: selectedItemRaws,
      selectedTemplateIds: Object.entries(controller.selectedTemplateIds)
        .filter(([, selected]) => selected)
        .map(([id]) => id),
      primaryTemplateIds: controller.primaryTemplateIds,
      mode
    };
  }
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const searchRaws = new Set(draftItemEntries.map(entry=>entry.raw));
  const selectedOutsideSearch = selectedItemRaws.filter(raw=>!searchRaws.has(raw)).length;
  const archiveView=organization?.filters.view==='archive';
  const organizationSelection = draftSourceTemplates ? pickDraftBatch(draftSourceTemplates,batchSelection(cloudSelectionMode)) : [];
  const recipeCount = draftSourceTemplates ? organizationSelection.length : null;
  const canExportSelection = !archiveView && selectedItemRaws.length>0 && (recipeCount === null ? cloudSelectionMode!=='selected'||Object.values(controller.selectedTemplateIds).some(Boolean) : recipeCount>0);

  return (
    <div className="workspace-panel-shell panel-draft-items">
      <Panel title={draftItemsTitle} subtitle="Только предметы с сохранёнными шаблонами" className="draft-items-panel">
        {organization&&<DraftOrganizationFilters organization={organization} onViewChange={clearItemSelection}/>}
        <div className="draft-filter-grid" data-filters-open={mobileFiltersOpen}>
          <input aria-label="draft-item-search" type="search" value={draftItemSearchQuery} onChange={(event) => onChangeDraftSearch(event.target.value)} placeholder="Поиск, mod:item или ID" />
          <select aria-label="draft-item-sort" value={draftItemSortMode} onChange={(event) => onChangeDraftSort(event.target.value)}>
            <option value="date-desc">Сначала новые</option>
            <option value="date-asc">Сначала старые</option>
            <option value="drafts-desc">Сначала больше черновиков</option>
            <option value="drafts-asc">Сначала меньше черновиков</option>
            <option value="name">По названию</option>
          </select>
          <select aria-label="draft-item-group" value={draftItemGroupMode} onChange={(event) => onChangeDraftGroup(event.target.value)}>
            <option value="none">Без группировки</option>
            <option value="folder">По папкам</option>
            <option value="recipe-type">По типу крафта</option>
            <option value="mod">По моду</option>
            <option value="author">По персоналу / источнику</option>
            <option value="origin">По источнику</option>
            <option value="date">По дате</option>
            <option value="grid-size">По типу сетки</option>
          </select>
          <IconSurfaceSettingsTrigger surfaceId="draftItems" title="Настройки отображения черновиков" size="compact" />
          <button type="button" className="ghost-button draft-mobile-filter-toggle" aria-label="Фильтры и сортировка черновиков" aria-expanded={mobileFiltersOpen} onClick={()=>setMobileFiltersOpen(open=>!open)} title="Фильтры и сортировка">
            <span aria-hidden="true">Фильтры</span>
          </button>
          {draftItemPageCount>1 && <div className="nei-pager draft-item-pager" aria-label="draft-item-pagination">
            <button type="button" className="ghost-button icon-button" aria-label="draft-items-prev-page" disabled={draftItemPage <= 0} onClick={() => onChangeDraftPage(-1)}>‹</button>
            <strong>{draftItemPage + 1}/{draftItemPageCount}</strong>
            <button type="button" className="ghost-button icon-button" aria-label="draft-items-next-page" disabled={draftItemPage >= draftItemPageCount - 1} onClick={() => onChangeDraftPage(1)}>›</button>
          </div>}
        </div>
        {onChangeDraftOrigin&&<div className="draft-origin-filter" role="group" aria-label="Источник черновиков">
          {(['all',...DRAFT_ORIGINS] as DraftOriginFilter[]).map(origin=>{
            const count=origin==='all'?(draftOriginCounts?Object.values(draftOriginCounts).reduce((a,b)=>a+b,0):undefined):draftOriginCounts?.[origin];
            return <button type="button" className={`draft-origin-filter-button origin-${origin}`} key={origin}
              aria-pressed={draftOriginFilter===origin} aria-label={origin==='all'?'Все источники':draftOriginLabel[origin]}
              onClick={()=>onChangeDraftOrigin(origin)}><span>{origin==='all'?'Все':origin==='unknown'?'❔ Неизв.':draftOriginLabel[origin]}</span>{count!==undefined&&<b>{count}</b>}</button>;
          })}
        </div>}
        <div className="draft-bulk-toolbar" aria-label="draft-bulk-toolbar">
          <button type="button" className={multiSelectMode ? 'secondary-button is-bulk-active' : 'ghost-button'} aria-pressed={multiSelectMode} aria-label="draft-multiselect-toggle" onClick={()=>{setMultiSelectMode(!multiSelectMode); if(!multiSelectMode)setMobileFiltersOpen(false);}}>
            <span className="draft-bulk-desktop-label">{multiSelectMode ? '✓ Выбор включён' : '☑ Выбрать несколько'}</span><span className="draft-bulk-mobile-label" aria-live="polite">{multiSelectMode ? `✓ Выбор: ${selectedItemRaws.length}` : '☑ Выбрать'}</span>
          </button>
          {multiSelectMode && <>
            <button type="button" className="ghost-button" aria-label="draft-select-all-filtered" disabled={!draftItemEntries.length} onClick={()=>selectAllItems(draftItemEntries.map(entry=>entry.raw))}><span className="draft-bulk-desktop-label">Все найденные ({draftItemEntries.length})</span><span className="draft-bulk-mobile-label">Все ({draftItemEntries.length})</span></button>
            <button type="button" className="ghost-button" aria-label="clear-draft-selection-toolbar" disabled={!selectedItemRaws.length} onClick={clearItemSelection}><span className="draft-bulk-desktop-label">Сброс</span><span className="draft-bulk-mobile-label" aria-hidden="true">×</span></button>
          </>}
        </div>
        {draftSyncError ? <div className="inline-status inline-status-warning draft-preferences-status" role="status">{draftSyncError} {onRetryDraftSync && <button type="button" className="ghost-button" onClick={onRetryDraftSync}>Повторить загрузку</button>}</div> : null}
        {draftPreferencesStatus ? <div className="inline-status inline-status-default draft-preferences-status">{draftPreferencesStatus}</div> : null}
        <IconSurfaceSettingsHost surfaceId="draftItems" title="Настроить иконки черновиков" trigger="none">
          <div className="draft-item-list" aria-label="draft-item-list">
            {draftItemEntries.length === 0 ? (
              <div className="draft-empty-state">{draftOriginFilter==='all'?(draftSyncError?'Шаблоны не загрузились. Повторите запрос.':'Нет сохранённых шаблонов.'):'Нет черновиков с выбранным источником.'}</div>
            ) : groupedDraftItems.map((group) => {
              const isCollapsed = collapsedDraftGroups[group.key] ?? Boolean(group.folder && organization?.filters.folder===null && groupedDraftItems.length>1);
              return (
                <div key={group.key} className="draft-item-group" role="group" aria-label={group.name}>
                  {draftItemGroupMode !== 'none' ? (
                    <button type="button" className={`draft-group-header${isCollapsed ? ' is-collapsed' : ''}`} onClick={() => onToggleDraftGroup(group.key,isCollapsed)} aria-expanded={!isCollapsed}>
                      <span className="draft-group-chevron" aria-hidden="true">▼</span>
                      {group.name}<span className="draft-group-count">{group.items.length}</span>
                    </button>
                  ) : null}
                  {!isCollapsed ? (
                    <div className={`draft-group-items${draftItemGroupMode !== 'none' ? ' has-header' : ''}`}>
                      {group.items.map((entry) => {
                        const selected = selectedItemRaws.includes(entry.raw);
                        const availability = getRecipeAvailability(entry.raw);
                        const icon = renderDraftCatalogIcon(entry.raw);
                        return (
                          <button
                            key={entry.raw}
                            type="button"
                            className={`draft-item-button recipe-${availability} ${entry.hasNbt ? 'has-nbt' : 'no-nbt'} ${entry.draftCount > 0 ? 'has-drafts' : ''} ${selected ? 'active' : ''} ${selected && (multiSelectMode || selectedItemRaws.length > 1) ? 'multi-selected' : ''}`.trim()}
                            aria-label={`draft-item-${entry.raw}`}
                            aria-pressed={selected}
                            data-item-raw={entry.raw}
                            onMouseEnter={() => onItemHover?.(entry.raw)}
                            onFocus={() => onItemHover?.(entry.raw)}
                            onMouseLeave={() => onItemHover?.(null)}
                            onBlur={() => onItemHover?.(null)}
                            title={multiSelectMode ? 'Отметить предмет в выбранном источнике' : group.origin && draftOriginFilter==='all' ? `Открыть только ${draftOriginLabel[group.origin]}. Фильтр источника будет переключён.` : undefined}
                            onClick={(event) => {
                              if(group.folder!==undefined && organization?.filters.folder===null){organization.setFilter('folder',group.folder);clearItemSelection();}
                              if(group.recipeType && organization && !organization.filters.type){organization.setFilter('type',group.recipeType);clearItemSelection();}
                              if(group.author && organization && !organization.filters.author){organization.setFilter('author',group.author);clearItemSelection();}
                              if (multiSelectMode) {
                                handleItemClick(entry.raw, true);
                                return;
                              }
                              if (event.ctrlKey || event.metaKey) {
                                const alreadySelected = selectedItemRaws.includes(entry.raw);
                                handleItemClick(entry.raw, true);
                                // Desktop modifier clicks still preview newly added items;
                                // deselecting never reselects an item through preview sync.
                                if (!alreadySelected) onSelectDraftItem(entry.raw);
                                return;
                              }
                              if(group.origin && draftOriginFilter==='all') onChangeDraftOrigin?.(group.origin);
                              handleItemClick(entry.raw, false);
                              onSelectDraftItem(entry.raw);
                            }}
                          >
                            <span className={`nei-icon ${icon ? 'has-icon' : 'is-loading'}`}>
                              {icon}
                            </span>
                            {multiSelectMode ? <span className={`draft-bulk-check${selected ? " is-checked" : ""}`} aria-hidden="true">{selected ? "✓" : ""}</span> : null}
                            {entry.draftCount > 0 ? <span className="draft-count-badge">{entry.draftCount}</span> : null}
                            {entry.originCounts && <span className={`draft-origin-tile origin-${entry.originCounts.mcp?'mcp':entry.originCounts.manual?'manual':'unknown'}`}
                              title={DRAFT_ORIGINS.filter(origin=>entry.originCounts![origin]>0).map(origin=>`${draftOriginLabel[origin]}: ${entry.originCounts![origin]}`).join(' · ')}>
                              {entry.originCounts.mcp?'🤖':entry.originCounts.manual?'✍️':'?'}
                            </span>}
                            {renderItemTooltip(entry.raw)}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </IconSurfaceSettingsHost>
        {(selectedItemRaws.length > 0 || multiSelectMode) ? (
          <div className="draft-selection-bar" data-selection-empty={!selectedItemRaws.length} aria-label="draft-cloud-selection-bar">
            <strong aria-live="polite" aria-label="draft-selected-count">Выбрано: {selectedItemRaws.length}{recipeCount!==null ? ` · рецептов: ${recipeCount}` : ''}</strong>
            <span>{multiSelectMode ? 'Нажимай для отметки' : 'Ctrl+клик — мультивыбор'}{selectedOutsideSearch ? ` · вне поиска: ${selectedOutsideSearch}` : ''}{draftOriginFilter!=='all'?` · Только ${draftOriginLabel[draftOriginFilter]}`:''}</span>
            <select aria-label="draft-cloud-selection-mode" title="Выберите: все рецепты, главный ★ (или первый), либо отмеченные" value={cloudSelectionMode} onChange={(event) => setCloudSelectionMode(event.target.value as DraftCloudSelectionMode)}>
              <option value="all">Все{cloudSelectionMode==='all' && recipeCount!==null ? ` (${recipeCount})` : ' рецепты'}</option>
              <option value="primary-or-single">★ Главный{cloudSelectionMode==='primary-or-single' && recipeCount!==null ? ` (${recipeCount})` : ''}</option>
              <option value="selected">Отмеченные{cloudSelectionMode==='selected' && recipeCount!==null ? ` (${recipeCount})` : ''}</option>
            </select>
            {organization&&<DraftOrganizationActions organization={organization} drafts={organizationSelection} label="Массовая организация"/>}
            {!archiveView&&<div className="draft-batch-actions">
              {onDownloadDrafts && <button type="button" className="secondary-button" aria-label="draft-batch-download" disabled={!canExportSelection} onClick={() => onDownloadDrafts(batchSelection(cloudSelectionMode))}><span className="draft-bulk-desktop-label">⬇ Скачать .zs</span><span className="draft-bulk-mobile-label">⬇ .zs</span></button>}
              <button type="button" aria-label="Добавить рецепты в облако" disabled={!canManageCloudFiles || !canExportSelection} onClick={() => onExportDrafts(batchSelection(cloudSelectionMode))}><span className="draft-bulk-desktop-label">☁ Сохранить в облако</span><span className="draft-bulk-mobile-label">☁ Облако</span></button>
            </div>}
            <button type="button" className="ghost-button icon-button" aria-label="clear-draft-selection" onClick={clearItemSelection}>×</button>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

export function DraftsWorkspaceRecipesPanel({
  controller,
  selectedDraftItemRaw,
  selectedDraftTemplates,
  itemPanelAtlas,
  draftPreviewAtlasUrl,
  heldItemRaw = null,
  displayMode,
  animationsEnabled,
  resolveCellTitle,
  renderCraftItemIcon,
  resolveRecipeGridIconStyle,
  onOpenDraft,
  onOpenDraftContextMenu,
  onExportDrafts,
  onDownloadDrafts,
  canManageCloudFiles,
  onItemHover,
  draftTemplatePage,
  draftTemplatePageCount,
  onChangeDraftTemplatePage,
  draftTemplatesTitle,
  alternativeScope, onDraftAlternativeUpdated, onDraftAlternativePending, onRetryDraftSync, draftPricing, organization
}: DraftsWorkspaceRenderProps) {
  const {
    activeDraftPreview,
    activeGridMode,
    selectedTemplateCount,
    selectedTemplateIds,
    templatesExpanded,
    setPreviewDraftTemplateId,
    setTemplateSelected,
    setPrimaryTemplate,
    isPrimaryTemplate,
    toggleTemplatesExpanded
  } = controller;
  const [previewParameter, setPreviewParameter] = useState(20);
  const [previewMatrix, setPreviewMatrix] = useState<RecipeDraftTemplate['recipe']['matrix'] | null>(null);
  const [internalTemplatePage, setInternalTemplatePage] = useState(0);

  const calculatedPageCount = Math.max(1, Math.ceil(selectedDraftTemplates.length / DRAFT_TEMPLATE_PAGE_SIZE));
  const templatePageCount = Math.max(1, draftTemplatePageCount ?? calculatedPageCount);
  const templatePage = clampPage(draftTemplatePage ?? internalTemplatePage, templatePageCount);
  const visibleDraftTemplates = selectedDraftTemplates.slice(
    templatePage * DRAFT_TEMPLATE_PAGE_SIZE,
    templatePage * DRAFT_TEMPLATE_PAGE_SIZE + DRAFT_TEMPLATE_PAGE_SIZE
  ).sort((a,b)=>DRAFT_ORIGINS.indexOf(draftOrigin(a))-DRAFT_ORIGINS.indexOf(draftOrigin(b)));
  const isCubePreview = activeDraftPreview?.recipe.recipe_type === 'hypercube';
  const previewSurface = !isCubePreview && activeGridMode === '9' ? 'draftPreview9' : 'draftPreview';
  const archiveView=organization?.filters.view==='archive';
  const primaryDraft = selectedDraftTemplates.find(draft=>draft.outputRaw===selectedDraftItemRaw && isPrimaryTemplate(draft));
  function exactSelection(drafts: RecipeDraftTemplate[]): DraftCloudSelection {
    return {itemRaws: [...new Set(drafts.map(draft=>draft.outputRaw))], selectedTemplateIds: drafts.map(draft=>draft.id), primaryTemplateIds: controller.primaryTemplateIds, mode: 'selected'};
  }
  const explicitlyMarked = selectedDraftTemplates.filter(draft=>selectedTemplateIds[draft.id]);
  const detailExportDrafts = primaryDraft ? [primaryDraft] : [];
  const selectedTitle = selectedDraftItemRaw ? resolveCellTitle(selectedDraftItemRaw) : 'Предмет не выбран';

  useEffect(() => {
    setPreviewParameter(activeDraftPreview?.recipe.cube_parameter ?? 20);
    setPreviewMatrix(activeDraftPreview?.recipe.matrix ?? null);
  }, [activeDraftPreview?.id, activeDraftPreview?.recipe.matrix]);

  useEffect(() => {
    if (draftTemplatePage !== undefined) return;
    setInternalTemplatePage((current) => clampPage(current, templatePageCount));
  }, [draftTemplatePage, templatePageCount]);

  useEffect(() => {
    if (draftTemplatePage === undefined) setInternalTemplatePage(0);
  }, [draftTemplatePage, selectedDraftItemRaw]);

  function updatePreviewCell(row: number, col: number, raw: string) {
    setPreviewMatrix((current) => updateDraftPreviewCell(current, row, col, raw));
  }

  function openDraftFromPreview(draft: RecipeDraftTemplate) {
    if(draft.archivedAt)return;
    const matrix = draft.id === activeDraftPreview?.id
      ? cloneDraftPreviewMatrix(draft.recipe.recipe_type === 'hypercube' ? draft.recipe.matrix : previewMatrix ?? draft.recipe.matrix)
      : undefined;
    onOpenDraft(draft, matrix);
  }

  function openDraftContextMenu(event: React.MouseEvent, draft: RecipeDraftTemplate) {
    event.preventDefault();
    if(!draft.archivedAt)onOpenDraftContextMenu(draft.id, event.clientX, event.clientY);
  }

  function changeTemplatePage(nextPage: number) {
    const next = clampPage(nextPage, templatePageCount);
    if (onChangeDraftTemplatePage) {
      onChangeDraftTemplatePage(next);
      return;
    }
    setInternalTemplatePage(next);
  }

  return (
    <div className="workspace-panel-shell panel-draft-templates">
      <Panel title={draftTemplatesTitle} subtitle={selectedDraftItemRaw ?? 'Выберите предмет'} className="draft-templates-panel">
        {selectedDraftItemRaw ? (
          <div className="draft-selected-item">
            <IconSurfaceSettingsHost surfaceId="draftSelected" title="Настроить выбранный предмет" trigger="none">
              <span className="output-icon-slot draft-selected-icon">{renderCraftItemIcon(selectedDraftItemRaw, undefined, false, 1, selectedTitle)}</span>
            </IconSurfaceSettingsHost>
            <div>
              <strong>{selectedTitle}</strong>
              <span>{selectedDraftItemRaw}</span>
            </div>
            <IconSurfaceSettingsTrigger surfaceId="draftSelected" title="Настройки выбранного предмета" size="compact" />
          </div>
        ) : null}
        {selectedDraftTemplates.length ? (
          <>
            {activeDraftPreview ? (
              <div className="draft-template-preview" aria-label="draft-template-preview">
                <div className="draft-preview-header">
                  <div className="draft-preview-meta">
                    <strong>{draftTemplateDisplayName(activeDraftPreview, resolveCellTitle)}</strong>
                    <span>{activeDraftPreview.outputRaw}</span>
                    {organization&&<small className="draft-folder-badge">📁 {activeDraftPreview.folder||'Без папки'}{activeDraftPreview.archivedAt?' · Архив':''}</small>}
                    <small>Создал: {activeDraftPreview.createdByEmail}</small>
                    <span className={`draft-origin-badge origin-${draftOrigin(activeDraftPreview)}`}>{draftOriginLabel[draftOrigin(activeDraftPreview)]}</span>
                    <small>Обновлён: {new Date(activeDraftPreview.updatedAt).toLocaleString()}</small>
                  </div>
                  <div className="draft-preview-tools">
                    <div className="draft-grid-mode" aria-label="draft-grid-mode">
                      <span aria-label="draft-grid-mode-current">{isCubePreview ? 'Гиперкуб · 3D' : `${activeGridMode}×${activeGridMode}`}</span>
                    </div>
                    <button type="button" className="secondary-button draft-apply-primary" aria-label="apply-primary-draft" disabled={archiveView||!primaryDraft} title={primaryDraft ? primaryDraft.name : "Главный рецепт не выбран"} onClick={()=>primaryDraft && onOpenDraft(primaryDraft)}><span className="draft-bulk-desktop-label">★ Применить главный</span><span className="draft-bulk-mobile-label">★ Применить</span></button>
                    <button type="button" className="secondary-button draft-template-edit" aria-label="edit-selected-draft-template" disabled={archiveView} onClick={() => openDraftFromPreview(activeDraftPreview)}><span className="draft-bulk-desktop-label">Редактировать рецепт</span><span className="draft-bulk-mobile-label">Изменить</span></button>
                    <IconSurfaceSettingsTrigger surfaceId={previewSurface} title="Настройки отображения превью" size="compact" />
                  </div>
                </div>
                {organization&&<DraftOrganizationActions organization={organization} drafts={[activeDraftPreview]} label="Организация выбранного рецепта"/>}
                {organization&&explicitlyMarked.length>1&&<DraftOrganizationActions organization={organization} drafts={explicitlyMarked} label="Организация отмеченных рецептов"/>}
                {!archiveView&&<div className="draft-detail-export-actions" aria-label="draft-detail-export-actions">
                  <span>★ Главный рецепт</span>
                  {onDownloadDrafts && <button type="button" className="secondary-button" aria-label="draft-detail-download" disabled={!detailExportDrafts.length} onClick={()=>onDownloadDrafts(exactSelection(detailExportDrafts))}>⬇ Скачать .zs</button>}
                  <button type="button" aria-label="draft-detail-cloud" disabled={!canManageCloudFiles || !detailExportDrafts.length} onClick={()=>onExportDrafts(exactSelection(detailExportDrafts))}>☁ В облако</button>
                </div>}
                {!archiveView&&(explicitlyMarked.length>1 || explicitlyMarked.some(draft=>draft.id!==primaryDraft?.id)) && <div className="draft-detail-export-actions" aria-label="draft-detail-marked-export-actions">
                  <span>Отмеченные: {explicitlyMarked.length}</span>
                  {onDownloadDrafts && <button type="button" className="secondary-button" onClick={()=>onDownloadDrafts(exactSelection(explicitlyMarked))}>⬇ Скачать отмеченные</button>}
                  <button type="button" disabled={!canManageCloudFiles} onClick={()=>onExportDrafts(exactSelection(explicitlyMarked))}>☁ Отмеченные в облако</button>
                </div>}
                {!archiveView && alternativeScope && onDraftAlternativeUpdated && <DraftAlternativesPanel
                  key={`${alternativeScope}:${activeDraftPreview.id}`}
                  draft={activeDraftPreview} scope={alternativeScope}
                  renderIcon={raw=>renderCraftItemIcon(raw,undefined,false,1,resolveCellTitle(raw))} resolveTitle={resolveCellTitle}
                  onUpdated={onDraftAlternativeUpdated} onPending={onDraftAlternativePending} onReload={onRetryDraftSync}/>}
                <IconSurfaceSettingsHost surfaceId={previewSurface} title="Настроить превью черновика" placement="bottom-right" trigger="none">
                  <div className={`draft-preview-grid${isCubePreview ? ' draft-preview-hypercube' : ''}`}>
                    <WorkbenchGrid key={isCubePreview ? activeDraftPreview.id : undefined} cubePreview={isCubePreview} rotatable={activeDraftPreview.recipe.cube_rotatable} parameter={isCubePreview ? activeDraftPreview.recipe.cube_parameter ?? 0 : previewParameter} changeParameter={setPreviewParameter} matrix={isCubePreview ? activeDraftPreview.recipe.matrix : previewMatrix ?? activeDraftPreview.recipe.matrix} atlas={itemPanelAtlas} atlasImageUrl={draftPreviewAtlasUrl} displayMode={isCubePreview ? "icons" : displayMode} animationsEnabled={animationsEnabled} editorMode={isCubePreview||archiveView ? "view" : "edit"} tooltipsDisabled={!isCubePreview} extremeGroupGap={3} heldItemRaw={isCubePreview||archiveView ? null : heldItemRaw} resolveCellTitle={resolveCellTitle} resolveIconStyle={resolveRecipeGridIconStyle} onItemHover={onItemHover} onCellClick={(row, col) => { if (!archiveView&&heldItemRaw) updatePreviewCell(row, col, heldItemRaw); }} onCellContextMenu={(row, col) => {if(!archiveView)updatePreviewCell(row, col, '')}} onCellChange={(r,c,v)=>{if(!archiveView)updatePreviewCell(r,c,v)}} onCellDrop={(row, col, value) => {if(!archiveView)updatePreviewCell(row, col, value)}} />
                  </div>
                </IconSurfaceSettingsHost>
              </div>
            ) : null}
            <div className="draft-template-list-shell">
              <div className="draft-template-list-toolbar">
                {selectedDraftTemplates.length > 1 ? (
                  <button type="button" className="draft-template-disclosure" aria-label="draft-template-disclosure" aria-expanded={templatesExpanded} onClick={toggleTemplatesExpanded}>
                    <span aria-hidden="true">{templatesExpanded ? '⌄' : '›'}</span>
                    <strong>Рецепты ({selectedDraftTemplates.length})</strong>
                  </button>
                ) : <strong>Рецепт</strong>}
                <span>Отмечено: {selectedTemplateCount}</span>
                <div className="nei-pager" aria-label="draft-template-pagination">
                  <button type="button" className="ghost-button icon-button" aria-label="draft-templates-prev-page" disabled={templatePage <= 0} onClick={() => changeTemplatePage(templatePage - 1)}>‹</button>
                  <strong>{templatePage + 1}/{templatePageCount}</strong>
                  <button type="button" className="ghost-button icon-button" aria-label="draft-templates-next-page" disabled={templatePage >= templatePageCount - 1} onClick={() => changeTemplatePage(templatePage + 1)}>›</button>
                </div>
                <IconSurfaceSettingsTrigger surfaceId="draftTemplateIcon" title="Настройки иконок шаблонов" size="compact" />
              </div>
              {templatesExpanded ? (
                <div className="draft-template-list" aria-label="draft-template-list">
                  {visibleDraftTemplates.map((draft) => {
                    const active = draft.id === activeDraftPreview?.id;
                    const primary = isPrimaryTemplate(draft);
                    const displayName = draftTemplateDisplayName(draft, resolveCellTitle);
                    return (
                      <div
                        key={draft.id}
                        className={`draft-template-card ${active ? 'active' : ''} ${selectedTemplateIds[draft.id] ? 'is-selected' : ''}`.trim()}
                        tabIndex={0}
                        aria-label={`draft-template-${draft.outputRaw}-${draft.id}`}
                        aria-selected={active}
                        onMouseEnter={() => setPreviewDraftTemplateId(draft.id)}
                        onFocus={() => setPreviewDraftTemplateId(draft.id)}
                        onClick={() => setPreviewDraftTemplateId(draft.id)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setPreviewDraftTemplateId(draft.id);
                          }
                        }}
                        onContextMenu={(event) => openDraftContextMenu(event, draft)}
                      >
                        <div className="draft-template-card-row">
                          <input type="checkbox" aria-label={`draft-template-select-${draft.id}`} checked={Boolean(selectedTemplateIds[draft.id])} onChange={(event) => setTemplateSelected(draft.id, event.target.checked)} onClick={(event) => event.stopPropagation()} />
                          <IconSurfaceSettingsHost surfaceId="draftTemplateIcon" title="Настроить иконку этого рецепта" placement="bottom-right" size="compact" trigger="none">
                            <span className="draft-template-icon">{renderCraftItemIcon(draft.outputRaw, draft.recipe.output_resolution?.icon_url, draft.recipe.output_resolution?.animated, draft.recipe.output_resolution?.animation_meta?.frametime, resolveCellTitle(draft.outputRaw))}</span>
                          </IconSurfaceSettingsHost>
                          <div className="draft-template-main">
                            <div className="draft-origin-card-heading"><strong>{displayName}</strong><span className={`draft-origin-badge origin-${draftOrigin(draft)}`}>{draftOriginLabel[draftOrigin(draft)]}</span></div>
                            <span>{draft.outputRaw}</span>
                            <small><span>Создал: </span><span>{draft.createdByEmail}</span><span> · {new Date(draft.updatedAt).toLocaleString()}</span></small>
                          </div>
                          <div className="draft-template-actions">
                            <IconSurfaceSettingsTrigger surfaceId="draftTemplateIcon" title="Настроить иконку этого рецепта" size="compact" />
                            {primary ? (
                              <button type="button" className="draft-primary-button is-primary" aria-label={`draft-template-primary-${draft.id}`} title="Главный рецепт">★ Главный</button>
                            ) : (
                              <button type="button" className="draft-primary-button" aria-label={`draft-template-primary-${draft.id}`} title="Сделать главным" onClick={(event) => { event.stopPropagation(); setPrimaryTemplate(draft); }}>☆</button>
                            )}
                            <button type="button" className="secondary-button draft-template-edit" aria-label={`edit-draft-template-${draft.id}`} disabled={archiveView} onClick={(event) => { event.stopPropagation(); openDraftFromPreview(draft); }}>Редактировать</button>
                            {draftPricing&&<DraftRecipeCost draft={draft} pricing={draftPricing}/>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </>
        ) : <div className="inline-hint inline-hint-warning">Нет шаблонов для выбранного предмета.</div>}
      </Panel>
    </div>
  );
}

function renderDraftsWorkspace(props: DraftsWorkspaceProps, controller: DraftsWorkspaceState): ReactNode {
  const regionMode = props.layout === 'regions' || props.region !== undefined;
  const renderProps: DraftsWorkspaceRenderProps = {
    ...props,
    controller,
    draftItemsTitle: props.draftItemsTitle ?? (regionMode ? 'Все черновики' : 'Черновики'),
    draftTemplatesTitle: props.draftTemplatesTitle ?? (regionMode ? 'Крафты выбранного черновика' : 'Шаблоны')
  };

  if (props.region === 'items') {
    return <div className="crafts-region crafts-drafts-region"><DraftsWorkspaceItemsPanel {...renderProps} /></div>;
  }
  if (props.region === 'recipes') {
    return <div className="crafts-region crafts-templates-region"><DraftsWorkspaceRecipesPanel {...renderProps} /></div>;
  }
  if (props.layout === 'regions') {
    return (
      <>
        <div className="crafts-region crafts-drafts-region"><DraftsWorkspaceItemsPanel {...renderProps} /></div>
        <div className="crafts-region crafts-templates-region"><DraftsWorkspaceRecipesPanel {...renderProps} /></div>
      </>
    );
  }

  return (
    <div className="workspace-layout workspace-layout-drafts">
      <div className="workspace-column workspace-left"><DraftsWorkspaceItemsPanel {...renderProps} /></div>
      <div className="workspace-column workspace-right"><DraftsWorkspaceRecipesPanel {...renderProps} /></div>
    </div>
  );
}

function DraftsWorkspaceBound({ props }: { props: DraftsWorkspaceProps }) {
  return renderDraftsWorkspace(props, useDraftsWorkspaceStateContext());
}

export function DraftsWorkspace(props: DraftsWorkspaceProps) {
  const inheritedController = useOptionalDraftsWorkspaceState();
  if (props.controller || inheritedController) {
    return renderDraftsWorkspace(props, props.controller ?? inheritedController!);
  }

  return (
    <DraftsWorkspaceStateProvider key={`${props.email}:${props.preferenceScope ?? ""}`} email={props.email} preferenceScope={props.preferenceScope} selectedDraftItemRaw={props.selectedDraftItemRaw} selectedDraftTemplates={props.selectedDraftTemplates} sourceSelectionScope={props.draftSourceSelectionScope}>
      <DraftsWorkspaceBound props={props} />
    </DraftsWorkspaceStateProvider>
  );
}
