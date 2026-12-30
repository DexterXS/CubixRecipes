import {ranks} from '../auth/ranks';
import { AccountAccessPanel } from '../auth/AccountAccessPanel';
import {reviewNickname} from '../services/api/auth';
import { type CSSProperties, type DragEvent, type MouseEvent, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { RECOVERY_FLUSH_EVENT } from '../app/recovery';
import { AppWorkspaceNav } from '../app/AppWorkspaceNav';
import { setSpecialWorkspace } from '../app/specialWorkspace';
import { ServerContextChip } from '../app/ServerContextChip';
import { hasIntegratedDraftDuplicate,visibleWorkspaceNavigation,displayedWorkspaceTab,readLegacyDraftRoute,buildWorkspaceNavigation, type WorkspaceTab } from '../app/workspaceNavigation';
import { Panel } from '../components/Panel';
import { WorkbenchGrid } from '../components/WorkbenchGrid';
import { isValidCubeIngredient } from '../components/CubeIngredientEditor';
import { StatusBar } from '../components/StatusBar';
import { ItemSprite } from '../features/icons/ItemSprite';
import { ItemTooltipLayer } from '../components/ItemTooltipLayer';
import { NbtTreeEditor, nbtScalarTypes, type NbtCompoundNode, type NbtNode, type NbtScalarNode, type NbtScalarType } from '../components/NbtTreeEditor';
import { MobileAppMenu } from '../features/mobile-shell/MobileAppMenu';
import { NeiFavoritesPanel } from '../features/nei-favorites/NeiFavoritesPanel';
import { NeiModFilter } from '../features/nei/NeiModFilter';
import { NeiModGroups } from '../features/nei/NeiModGroups';
import { useNeiGroups } from '../features/nei/useNeiGroups';
import { useNeiModFilter } from '../features/nei/useNeiModFilter';
import { NeiIconItem } from '../features/nei/NeiIconItem';
import { cubeRemoveStatement, parseItemRaw, serializeEditorRecipe } from '../features/recipe-editor/serializeEditorRecipe';
import { normalizeRecipeIngredientRaw } from '../features/recipe-editor/recipeIngredientRaw';
import { AuctionBuilder } from '../features/auctions/AuctionBuilder';
import { buildMachineIdentityEvidence,exactMachineStack,exactMachineIdentityAtlasCandidate } from '../features/machines/identityAtlas';
import { literalBestiaryItem,exactBestiaryAtlasIcon,exactBestiaryItemName } from '../features/bestiary/authoringContext';
import { readBestiaryRoute, removeBestiaryRoute } from '../features/bestiary/routes';
import { EntitiesPage } from '../features/entity-catalog/EntitiesPage';
import type { AuctionItemOption } from '../features/auctions/auctionTypes';
import { AppSettingsModal } from '../features/settings/AppSettingsModal';
import {IconEditVisibilityControl} from '../features/settings/TechnicalPreferenceControls';
import { IconSettingsPanel } from '../features/icon-settings/IconSettingsPanel';
import { IconSurfaceSettingsHost, IconSurfaceSettingsTrigger } from '../features/icon-settings/IconSurfaceSettingsHost';
import { IconSurfaceSettingsProvider } from '../features/icon-settings/IconSurfaceSettingsContext';
import { defaultIconSurfaceSettings, defaultMobileIconSurfaceSettings, normalizeIconSurfaceSettings, patchIconSurfaceSettings, type IconSurfaceId, type IconSurfaceSettings } from '../features/icon-settings/iconSurfaces';
import { useIconSurfaceCssVars } from '../features/icon-settings/useIconViewport';
import { ItemTextureToolsPanel, type ItemPanelModSummary } from '../features/item-catalog/ItemTextureToolsPanel';
import { DraftsWorkspace, DraftsWorkspaceStateProvider, type DraftCloudSelection } from '../features/drafts/DraftsWorkspace';
import { resolveDraftBatch } from '../features/drafts/draftBatch';
import { planDraftExport, cloudDraftExportMode, sameDraftExportPlan } from '../features/drafts/draftExport';
import { DraftBatchCloudDialog } from '../features/drafts/DraftBatchCloudDialog';
import type { DraftExportPlan } from '../services/api/draftAlternatives';
import { useDraftOrganization, draftFolder, recipeTypeLabel } from '../features/drafts/draftOrganization';
import { DRAFT_ORIGINS, countDraftOrigins, draftOrigin, draftOriginCounts, draftOriginLabel, draftMatchesOrigin, type DraftOrigin, type DraftOriginFilter, type DraftOriginCounts } from '../features/drafts/draftOrigins';
import { ModReplacementPanel } from '../features/diagnostics/ModReplacementPanel';
import { RecipeTasksBoard, type RecipeTaskItemOption, type RecipeTaskPrefillItem } from '../features/tasks/RecipeTasksBoard';
import { applyTaskTextTemplate, loadTaskDefaultTemplate, taskTemplateDateInputValue, taskTemplateEmails } from '../features/tasks/taskDefaults';
import { CraftsWorkspace } from '../features/recipe-editor/CraftsWorkspace';
import { RecipeCatalog } from '../features/recipe-editor/RecipeCatalog';
import { type MobileItemSource, type MobilePlacementEventType, type MobilePlacementSignal } from '../features/recipe-editor/mobile/useMobileItemPlacement';
import { MobileHintButton } from '../features/recipe-editor/mobile/MobileHintButton';
import { UnifiedCubixVariants } from '../features/cubixcraft/UnifiedCubixVariants';
import {readServerRecipeEditorPreview,type ServerRecipeEditorPreview,type ServerRecipeListItem} from '../services/api/serverRecipes';
import '../features/recipe-editor/ServerRecipeEditor.css';
import { cloneMatrix, craftModeFromRecipeType, isCubixCraftRecipeType, maxGridWidth, normalizeGridSize, ordinaryDisplaySize, padOrdinaryDisplay, writeDisplayedCell, recipeTypeFromCraftMode, resizeMatrix, toCellMatrix, type RecipeBindingMode, type RecipeCraftMode, type RecipeType } from '../features/recipe-editor/recipeMatrix';
import { TechnicalPanelShell, type DiagnosticsSectionId, type TechnicalPanelSection } from '../features/diagnostics/TechnicalPanelShell';
import NeiContextMenu, { type NeiMenuAction } from '../features/nei/NeiContextMenu';
import { useRecipePriceEstimates } from '../features/item-prices/useRecipePriceEstimates';
import { calculateRecipeCost } from '../features/item-prices/recipeCost';
import type {DraftPricing} from '../features/drafts/DraftRecipeCost';
import { derivedKey, lookupDerivedPrice } from '../features/item-prices/derivedPrices';
import { manualPriceIdentity } from '../services/api/manualItemPrices';
import { ManualItemPriceDialog, parseManualPriceTarget } from '../features/item-prices/ManualItemPriceDialog';
import { RecipeSaveMenu } from '../features/recipe-save/RecipeSaveMenu';
import { CloudRecipeSaveDialog, SavePresetManager } from '../features/recipe-save/RecipeSaveDialogs';
import { useSavePresets } from '../features/recipe-save/useSavePresets';
import { defaultPresetFilename, modRecipeFilename, validateCloudRecipeFilename } from '../features/recipe-save/savePresets';
import { RecipeCostStrip } from '../features/item-prices/RecipeCostStrip';
import { McpPanel } from '../features/mcp/McpPanel';
import { ItemPricesPanel } from '../features/item-prices/ItemPricesPanel';
import { matchIndexedItemPrice } from '../features/item-prices/itemPrices';
import { DiagnosticsAccessPanel } from '../features/diagnostics/DiagnosticsAccessPanel';
import { ItemCaseAliasPanel } from '../features/diagnostics/ItemCaseAliasPanel';
import { DiagnosticsLogsPanel } from '../features/diagnostics/DiagnosticsLogsPanel';
import { DiagnosticsModIconsPanel } from '../features/diagnostics/DiagnosticsModIconsPanel';
import { DiagnosticsOverviewPanel } from '../features/diagnostics/DiagnosticsOverviewPanel';
import { DiagnosticsConsolePanel } from '../features/diagnostics/DiagnosticsConsolePanel';
import { CatalogMaintenancePanel } from '../features/diagnostics/CatalogMaintenancePanel';
import { type DebugEventCategory, type DebugEventDetails, type DebugEventItem, type DebugEventLevel } from '../features/diagnostics/DebugEventsList';
import { apiPath, getBackendTargetHint, getItemPanelFallbackToFirstMetaEnabled } from '../config/runtime';
import { createTranslator, getPanelLabel, getTabLabel } from '../i18n';
import { ApiAuthenticationError, ApiConflictError, cleanModIconArchive, createRecipeTask, createRecipeTemplate, deleteCustomItem, deleteModIconArchive, deleteRecipeDraftTemplate, deleteZsCloudFile, downloadZsCloudBackup, downloadZsCloudFile, generateItemCaseAliasReport, generateModIconAtlases, getAccessControlSettings, getAtlasV2Index, getItemCaseAliasReport, getItemCatalog, getItemCatalogVersion, getItemPanelAtlas, getItemPanelMergedCsvUrl, getModIconAdminStatus, getModIconArchiveDownloadUrl, getModIconAtlasManifest, getNeiFavorites, getProjectSettings, getOreDictGroups, getRecipeDraftPreferences, getRecipeByUid, listCustomItems, listMinimumItemPrices, listRecipeDraftTemplates, listRecipeTasks, listUsers, listZsCloudBackups, listZsCloudFiles, mergeItemPanelFiles, parseText, renameZsCloudFile, resolveItemRaw, saveCustomItem, saveManualItemCaseAlias, saveNeiFavorites, saveRecipeAs, saveRecipeDraftPreferences, saveRecipeDraftTemplate, searchRecipesByOutput, searchRecipesByOutputs, searchRecipesUsingItem, updateAccessControlSettings, updateProjectSettings, updateProjectUiPreferences, updateRecipe, uploadItemCaseAliasFmlLog, uploadItemPanelCsv, uploadItemPanelJson, uploadModIconArchive, uploadOreDictFile, uploadZsCloudFile, scanModReplacement, replaceModItems, listServers, type RecipeTaskPayload, type RecipeDraftPreferences, type ItemPricesResponse, type ItemPricesDiff } from '../services/api';
import { buildItemAssetCacheScope, readCachedItemPanelAtlas, releaseCachedItemPanelAtlas, writeCachedItemPanelAtlas } from '../services/itemAssetCache';
import { buildBootstrapCacheScope, hydrateCachedItemPanelCatalog, hydrateCachedNeiFavorites, readCachedNeiFavorites, writeCachedItemPanelCatalog, writeCachedNeiFavorites } from '../services/bootstrapCache';
import { clearCachedModIconAtlas, getModIconAtlasRevision, readCachedModIconAtlas, releaseCachedModIconAtlas, writeCachedModIconAtlas } from '../services/modIconAssetCache';
import { logFrontendEvent } from '../services/debugLog';
import { createAtlasLookup, hasBackendZipRegistry } from '../services/atlas/atlasLookup';
import { useNei3DSource } from '../services/atlas/Nei3DSourceProvider';
import { resolveAtlasPageUrl } from '../services/atlas/atlasPageUrlResolver';
import { buildModIconCandidates } from '../services/atlas/modIconMatching';
import { can, canManageNickSettings } from '../auth/permissions';
import {buildNavigationSearch,type NavigationDestination} from '../features/navigation/catalog';
import { AccessControlSettings, AppTab, AuthUser, CellValue, CustomItem, DensityMode, DisplayMode, EditorMode, ItemCaseAliasReport, ItemCatalogEntry, ItemPanelAtlas, ModIconAdminStatus, ModIconAtlasManifest, NeiFavoritesProfile, OreDictGroupsResponse, PanelId, PanelLayoutItem, ProjectSettings, RecipeDraftTemplate, RecipeView, ThemeMode, UiLanguage, UiPreferences, UiScale, UserRole, WorkspaceLayout, ZsCloudBackup, ZsCloudFile } from '../types';
import type { AtlasV2Index } from '../services/atlas/types';
import { formatFileSize } from '../utils/formatFileSize';

const defaultMatrix: CellValue[][] = [
  [null, null, null],
  [null, null, null],
  [null, null, null]
];

const defaultWorkspaceLayout: WorkspaceLayout = {
  columns: 3,
  compact_header: true,
  extreme_grid_gap: 8
};

const defaultPanelLayout: PanelLayoutItem[] = [
  { id: 'hero', zone: 'topLeft', order: 0, visible: true, height: 120, width_units: 3 },
  { id: 'toolbar', zone: 'topLeft', order: 1, visible: true, height: 96, width_units: 3 },
  { id: 'input', zone: 'topLeft', order: 2, visible: true, height: 320, width_units: 2 },
  { id: 'output', zone: 'topRight', order: 3, visible: true, height: 320, width_units: 1 },
  { id: 'grid', zone: 'bottom', order: 4, visible: true, height: 380, width_units: 3 },
  { id: 'statusBar', zone: 'topRight', order: 5, visible: false, height: 72, width_units: 3 },
  { id: 'settings', zone: 'bottom', order: 6, visible: false, height: 260, width_units: 1 },
  { id: 'info', zone: 'sidebar', order: 7, visible: false, height: 260, width_units: 1 },
  { id: 'debug', zone: 'sidebar', order: 8, visible: false, height: 260, width_units: 1 },
  { id: 'diagnostics', zone: 'sidebar', order: 9, visible: false, height: 260, width_units: 1 },
  { id: 'preview', zone: 'sidebar', order: 10, visible: false, height: 220, width_units: 1 },
  { id: 'raw', zone: 'sidebar', order: 11, visible: false, height: 260, width_units: 1 }
];

const EMPTY_ITEM_CASE_ALIASES: Record<string, string> = {};
const PERSISTENT_SCRIPTS_DIR = '/data/scripts';

type ModalScaleKey = 'help' | 'layout' | 'craft' | 'nbtTree';
type CraftBodyTemplate = {
  cubeParameter?: number;
  cubeRotatable?: boolean;
  recipeGroup?: string | null;
  preferred?: boolean;
  outputAmount?: number;
  schemaVersion: 1;
  recipeType: string;
  bindingMode: RecipeBindingMode;
  matrix: CellValue[][];
  copiedAt: number;
};

const CRAFT_BODY_TEMPLATE_STORAGE_KEY = 'cubixrecipes:craft-body-template:v1';
const CRAFT_QUANTITY_EDITORS_STORAGE_KEY = 'cubixrecipes:craft-quantity-editors:v1';

function loadCraftQuantityEditorsPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const stored = window.localStorage.getItem(CRAFT_QUANTITY_EDITORS_STORAGE_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // The preference is optional; fall back to the compact mobile default.
  }
  return !window.matchMedia?.('(hover: none), (pointer: coarse), (max-width: 1024px)').matches;
}

const defaultUiPreferences: UiPreferences = {
  display_mode: 'text',
  animations_enabled: true,
  density_mode: 'normal',
  editor_mode: 'edit',
  theme_mode: 'dark',
  ui_scale: 1.15,
  nei_page_size: 32,
  language: 'ru',
  active_view_tab: 'editor',
  reset_layout_version: 4,
  panel_layout: defaultPanelLayout,
  workspace_layout: defaultWorkspaceLayout,
  icon_surfaces: defaultIconSurfaceSettings,
  mobile_icon_surfaces: defaultMobileIconSurfaceSettings
};

const defaultNeiFavoritesProfile: NeiFavoritesProfile = {
  activeTabId: 'default',
  favoriteHotkey: 'A',
  hiddenPatterns: [],
  tabs: [{ id: 'default', name: 'Основное', iconRaw: null, items: [] }]
};

const defaultRecipe: RecipeView = {
  recipe_uid: 'new-recipe',
  recipe_type: 'ct_shaped',
  binding_mode: 'soft',
  name: null,
  output: { raw: '<minecraft:stone>' },
  output_amount: 1,
  output_resolution: null,
  grid_w: 3,
  grid_h: 3,
  matrix: defaultMatrix.map((row) => row.map((cell) => ({ raw: cell }))),
  source: { kind: 'generated', path: null }
};

type ItemPanelEntry = {
  key: string;
  legacyId: number | null;
  meta: number;
  hasNbt: boolean;
  displayRu: string;
  displayEn: string;
  nbtRaw?: string | null;
  hasIcon?: boolean;
  iconUrl?: string | null;
  sources?: string[];
  raw?: string;
  customItemId?: number;
  customScope?: 'global' | 'user';
  customOwnerEmail?: string | null;
  customStorage?: 'local' | 'backend';
  customComment?: string;
};

type UploadedDraft = {
  id: string;
  name: string;
  size: number;
  text: string;
  lastModified: number;
};

type RecipeBlockMatch = {
  block: string;
  start: number;
  end: number;
};

type UploadedDraftRecipeMatch = {
  sourceId: string;
  sourceName: string;
  block: string;
  matchedRaw: string;
  createdByEmail?: string;
  templateId?: string;
};

type DraftItemSortMode = 'name' | 'drafts-desc' | 'drafts-asc' | 'date-desc' | 'date-asc';

type DraftItemGroupMode = 'none' | 'mod' | 'author' | 'date' | 'grid-size' | 'origin' | 'folder' | 'recipe-type';

type DraftItemEntry = {
  raw: string;
  draftCount: number;
  title: string;
  hasNbt: boolean;
  searchText: string;
  modid: string;
  maxUpdatedAt: number;
  authors: Set<string>;
  originCounts: DraftOriginCounts;
  authorOriginCounts: Map<string, DraftOriginCounts>;
  gridSizes: Set<string>;
  folders: Map<string,number>;
  types: Map<string,number>;
};

type DraftGroup = {
  /** Human-readable label shown in the group header */
  name: string;
  /** Stable unique key used for collapsing state, never empty */
  key: string;
  origin?: DraftOrigin;
  folder?: string;
  recipeType?: string;
  author?:string;
  items: DraftItemEntry[];
};

type DraftTemplateContextMenuState = {
  draftId: string;
  x: number;
  y: number;
};

type NeiContextMenuState = {
  raw: string;
  x: number;
  y: number;
  customPickerOpen?: boolean;
};

function isCachedItemPanelEntry(value: unknown): value is ItemPanelEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<ItemPanelEntry>;
  return typeof entry.key === 'string'
    && (entry.legacyId === null || typeof entry.legacyId === 'number')
    && typeof entry.meta === 'number'
    && typeof entry.hasNbt === 'boolean'
    && typeof entry.displayRu === 'string'
    && typeof entry.displayEn === 'string';
}

type TouchItemInspectionState = {
  raw: string;
  x: number;
  y: number;
  entry?: ItemPanelEntry | null;
};

type CloudFileContextMenuState = {
  path: string;
  x: number;
  y: number;
};

type RemoveTemplateOption = {
  id: string;
  label: string;
  template: string;
  builtin?: boolean;
};

type LocalSaveMode = 'download' | 'append-uploaded' | 'replace-uploaded';

type CustomItemFormState = {
  mode: 'craft' | 'nei';
  target: CraftEditorTarget | null;
  id: number | null;
  scope: 'global' | 'user';
  storage: 'local' | 'backend';
  sourceRaw: string;
  itemRaw: string;
  displayName: string;
  nbtRaw: string;
  comment: string;
};

type ItemPanelTranslations = {
  byKey: Map<string, string>;
  byKeyMeta: Map<string, Map<number, ItemPanelEntry>>;
  byDisplayRu: Map<string, ItemPanelEntry[]>;
  byDisplayEn: Map<string, ItemPanelEntry[]>;
  entries: ItemPanelEntry[];
  fallbackToFirstMeta: boolean;
};
const ITEMPANEL_CACHE_KEY = 'cubixrecipes:itempanel-cache-v2';
const ITEM_SEARCH_ICON_CACHE_KEY = 'cubixrecipes:item-search-icon-cache-v1';
const SHARED_CRAFT_DRAFT_STORAGE_KEY = 'cubixrecipes:shared-craft-draft:v1';
const NEI_VISIBLE_ROWS = 16;
const NEI_FALLBACK_COLUMNS = 8;
const LOCAL_DRAFT_SCHEMA_VERSION = 1;
const LOCAL_DRAFT_STORAGE_PREFIX = 'cubixrecipes:local-draft:v1';
const LOCAL_DRAFT_SAVE_DELAY_MS = 250;
const LOCAL_DRAFT_MAX_HISTORY = 20;
const LOCAL_DRAFT_MAX_UPLOADED_DRAFTS = 8;
const LOCAL_DRAFT_MAX_UPLOADED_TEXT = 180_000;
const NEI_FAVORITES_SAVE_DELAY_MS = 250;
const HOTKEY_DEBUG_EVENTS_STORAGE_KEY = 'cubixrecipes_hotkey_debug_events';
const HOTKEY_DEBUG_ENABLED_STORAGE_KEY = 'cubixrecipes_hotkey_debug_enabled';
const ICON_SETTINGS_ENABLED_STORAGE_KEY = 'cubixrecipes_icon_settings_enabled';
const OREDICT_OVERRIDES_STORAGE_KEY = 'cubixrecipes_oredict_overrides';
const OREDICT_ICON_PRIORITY_STORAGE_KEY = 'cubixrecipes_oredict_icon_priority';
const DEBUG_FILTERS_STORAGE_KEY = 'cubixrecipes:debug-filters:v1';
const DEBUG_LEVEL_FILTERS_STORAGE_KEY = 'cubixrecipes:debug-level-filters:v1';
const RECIPE_DRAFT_STORAGE_PREFIX = 'cubixrecipes:recipe-drafts:v1';
const RECIPE_DRAFT_PREFERENCES_STORAGE_PREFIX = 'cubixrecipes:recipe-draft-preferences:v1';
const CUSTOM_ITEMS_STORAGE_PREFIX = 'cubixrecipes:custom-items:v1';
const REMOVE_TEMPLATE_STORAGE_KEY = 'cubixrecipes:remove-templates:v1';
const REMOVE_TEMPLATE_SELECTION_STORAGE_KEY = 'cubixrecipes:remove-template-selection:v1';
const RECIPE_DRAFT_MAX_TEMPLATES = 1200; // 1000 server records plus local recovery slots
const DRAFT_ITEM_PAGE_SIZE = 240;
const BUILTIN_REMOVE_TEMPLATES: RemoveTemplateOption[] = [
  { id: 'output-wildcard', label: 'recipes.remove(<item:*>)', template: 'recipes.remove({output_wildcard});', builtin: true },
  { id: 'output-exact', label: 'recipes.remove(<item>)', template: 'recipes.remove({output});', builtin: true },
  { id: 'output-meta0', label: 'recipes.remove(<item:0>)', template: 'recipes.remove({output_meta0});', builtin: true },
  { id: 'shaped-current', label: 'recipes.removeShaped(output, matrix)', template: 'recipes.removeShaped({output}, {matrix});', builtin: true },
  { id: 'shapeless-current', label: 'recipes.removeShapeless(output, items)', template: 'recipes.removeShapeless({output}, {ingredients});', builtin: true }
];
const defaultDebugFilters: DebugFilters = { hotkeys: true, ui: true, recipe: true, api: true, storage: true };
const defaultDebugLevelFilters: DebugLevelFilters = { info: true, success: true, warning: true, error: true };
const debugCategoryLabels: Record<DebugCategory, string> = {
  hotkeys: 'R/U и клавиши',
  ui: 'UI состояния',
  recipe: 'Рецепт',
  api: 'API',
  storage: 'Загрузки/хранилище'
};
const debugLevelLabels: Record<HotkeyDebugLevel, string> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error'
};

type CraftEditorTarget =
  | { kind: 'output' }
  | { kind: 'cell'; row: number; col: number };

type RecipeHistoryEntry = {
  recipe: RecipeView;
  input: string;
};

type RecipeUsesModalState = {
  raw: string;
  matches: RecipeView[];
  page: number;
  status: 'loading' | 'ready' | 'error';
  error?: string;
};

type SimilarRecipeState = {
  raw: string;
  matches: RecipeView[];
  index: number;
};

type CloudUploadConflictMode = 'overwrite' | 'append' | 'cancel';
type CloudUploadConflictState = {
  filename: string;
  resolve: (mode: CloudUploadConflictMode) => void;
};

type HotkeyDebugLevel = DebugEventLevel;
type HotkeyDebugDetails = DebugEventDetails;
type DebugCategory = DebugEventCategory;
type HotkeyDebugEvent = DebugEventItem;
type DebugFilters = Record<DebugCategory, boolean>;
type DebugLevelFilters = Record<HotkeyDebugLevel, boolean>;
type DebugSection = DiagnosticsSectionId;
type IconSettingsProfile = 'desktop' | 'mobile';

function initialIconSettingsProfile(): IconSettingsProfile {
  if (typeof window !== 'undefined' && window.innerWidth <= 760) {
    return 'mobile';
  }
  return 'desktop';
}

type ActiveItemInspection = {
  raw: string | null;
  source: 'hover-ref' | 'hover-state' | 'dom' | 'held' | 'none';
  hoveredRef: string | null;
  hoveredState: string | null;
  domRaw: string | null;
  heldRaw: string | null;
  pointElement: string;
  itemElement: string;
  cursor: string;
};

type LocalDraftState = {
  input: string;
  matrix: CellValue[][];
  recipe: RecipeView;
  outputRaw: string;
  strictBinding: boolean;
  metaMode: string;
  workspaceTab: WorkspaceTab;
  itemSearchQuery: string;
  neiSearchQuery: string;
  neiPage: number;
  selectedTextureMods: Record<string, boolean>;
  craftEditorTarget: CraftEditorTarget;
  craftSourceDraft: string;
  itemModDraft: string;
  itemNameDraft: string;
  itemMetaDraft: string;
  nbtRootDraft: NbtCompoundNode;
  collapsedNbtPaths: Record<string, boolean>;
  uploadedDrafts: UploadedDraft[];
  selectedDraftId: string | null;
  recipeBackHistory: RecipeHistoryEntry[];
  recipeForwardHistory: RecipeHistoryEntry[];
  modalScales: Record<ModalScaleKey, number>;
};

type LocalDraftPayload = {
  schemaVersion: typeof LOCAL_DRAFT_SCHEMA_VERSION;
  userHash: string;
  craftHash: string;
  savedAt: number;
  state: LocalDraftState;
};

interface AppProps {
  authUser?: AuthUser;
  onLogout?: () => Promise<void>;
  onResetServer?: () => void;
  activeServerId?: string;
}

const fallbackAuthUser: AuthUser = {
  id: 0,
  email: 'root.user76@gmail.com',
  name: 'Local Admin',
  avatar_url: null,
  role: 'admin',
  is_root_admin: true
};

function itemPanelEntryIdentity(entry: ItemPanelEntry): string {
  if (entry.customItemId !== undefined) {
    return `custom:${entry.customItemId}:${entry.raw ?? ''}`;
  }
  if (entry.raw && entry.nbtRaw) {
    return `raw:${entry.raw}`;
  }
  return `${entry.key}:${entry.meta}`;
}

function dedupeItemPanelEntries(entries: ItemPanelEntry[]): ItemPanelEntry[] {
  const unique = new Map<string, ItemPanelEntry>();
  entries.forEach((entry) => {
    const identity = itemPanelEntryIdentity(entry);
    if (!unique.has(identity)) {
      unique.set(identity, entry);
    }
  });
  return [...unique.values()];
}

function buildItemPanelTranslationsFromEntries(entries: ItemPanelEntry[], fallbackToFirstMeta: boolean): ItemPanelTranslations {
  const uniqueEntries = dedupeItemPanelEntries(entries);
  const byKey = new Map<string, string>();
  const byKeyMeta = new Map<string, Map<number, ItemPanelEntry>>();
  const byDisplayRu = new Map<string, ItemPanelEntry[]>();
  const byDisplayEn = new Map<string, ItemPanelEntry[]>();
  const pushDisplayIndex = (index: Map<string, ItemPanelEntry[]>, label: string, entry: ItemPanelEntry) => {
    const normalized = label.trim().toLowerCase();
    if (!normalized) return;
    const list = index.get(normalized) ?? [];
    list.push(entry);
    index.set(normalized, list);
  };
  uniqueEntries.forEach((entry) => {
    pushDisplayIndex(byDisplayRu, entry.displayRu, entry);
    pushDisplayIndex(byDisplayEn, entry.displayEn, entry);
    let metaMap = byKeyMeta.get(entry.key);
    if (!metaMap) {
      metaMap = new Map<number, ItemPanelEntry>();
      byKeyMeta.set(entry.key, metaMap);
    }
    if (!metaMap.has(entry.meta)) {
      metaMap.set(entry.meta, entry);
    }
    if (!byKey.has(entry.key) || entry.meta === 0) {
      byKey.set(entry.key, entry.displayRu);
    }
  });
  return {
    byKey,
    byKeyMeta,
    byDisplayRu,
    byDisplayEn,
    entries: uniqueEntries,
    fallbackToFirstMeta
  };
}

function buildStructuredItemRaw(modidDraft: string, itemDraft: string, metaDraft: string, nbtRoot: NbtCompoundNode): string {
  const modid = modidDraft.trim();
  const item = itemDraft.trim();
  if (!modid || !item) return '';
  const parsedMeta = Number.parseInt(metaDraft.trim() || '0', 10);
  const safeMeta = Number.isNaN(parsedMeta) ? 0 : Math.max(0, parsedMeta);
  const nbtRaw = buildNbtRawFromRoot(nbtRoot);
  return buildItemRawValue(`${modid}:${item}`, safeMeta, nbtRaw);
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function localDraftUserHash(email: string): string {
  return stableHash(email.trim().toLowerCase() || 'local-user');
}

function localDraftStorageKey(email: string): string {
  return `${LOCAL_DRAFT_STORAGE_PREFIX}:${localDraftUserHash(email)}`;
}

const NickDirectory=lazy(()=>import('../features/nicks/NickDirectory'));
const NickSettings=lazy(()=>import('../features/nicks/NickSettings'));
const StaffPage=lazy(()=>import('../features/staff/StaffPage').then(module=>({default:module.StaffPage})));
const StaffIntegrationTools=lazy(()=>import('../features/staff/StaffIntegrationTools'));
const CommandReferencePage=lazy(()=>import('../features/command-reference/CommandReferencePage').then(module=>({default:module.CommandReferencePage})));
const MachineWorkspace=lazy(()=>import('../features/machines/MachineWorkspace').then(module=>({default:module.MachineWorkspace})));
const BestiaryPage=lazy(()=>import('../features/bestiary/BestiaryPage').then(module=>({default:module.BestiaryPage})));

function serverLocalDraftStorageKey(email: string, serverId: string | undefined, sharedCraftDraft: boolean): string {
  const baseKey = localDraftStorageKey(email);
  return sharedCraftDraft || !serverId ? baseKey : `${baseKey}:server:${serverId}`;
}

function serverScopedStorageKey(baseKey: string, serverId: string | undefined): string {
  return serverId ? `${baseKey}:server:${serverId}` : baseKey;
}

function loadSharedCraftDraftEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SHARED_CRAFT_DRAFT_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function persistSharedCraftDraftEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SHARED_CRAFT_DRAFT_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Local craft draft storage mode is best-effort.
  }
}

function recipeDraftStorageKey(user: AuthUser, serverId: string | undefined): string {
  // Draft stores are per server and admins have a wider visibility than moderators.
  return `${RECIPE_DRAFT_STORAGE_PREFIX}:scope-v2:${JSON.stringify([localDraftUserHash(user.email),user.id,user.role,user.is_root_admin,serverId ?? 'hitech'])}`;
}

function recipeDraftPreferencesStorageKey(email: string): string {
  return `${RECIPE_DRAFT_PREFERENCES_STORAGE_PREFIX}:${localDraftUserHash(email)}`;
}

function loadLocalRecipeDraftPreferences(email: string): RecipeDraftPreferences {
  const defaults: RecipeDraftPreferences = { sortMode: 'date-desc', groupMode: 'none' };
  try {
    const raw = window.localStorage.getItem(recipeDraftPreferencesStorageKey(email));
    const value = raw ? JSON.parse(raw) as Partial<RecipeDraftPreferences> : {};
    const sortModes: RecipeDraftPreferences['sortMode'][] = ['date-desc', 'date-asc', 'drafts-desc', 'drafts-asc', 'name'];
    const groupModes: RecipeDraftPreferences['groupMode'][] = ['none', 'mod', 'author', 'date', 'grid-size', 'origin', 'folder', 'recipe-type'];
    return {
      sortMode: sortModes.includes(value.sortMode as RecipeDraftPreferences['sortMode']) ? value.sortMode as RecipeDraftPreferences['sortMode'] : defaults.sortMode,
      groupMode: groupModes.includes(value.groupMode as RecipeDraftPreferences['groupMode']) ? value.groupMode as RecipeDraftPreferences['groupMode'] : defaults.groupMode
    };
  } catch {
    return defaults;
  }
}

function persistLocalRecipeDraftPreferences(email: string, preferences: RecipeDraftPreferences): void {
  try {
    window.localStorage.setItem(recipeDraftPreferencesStorageKey(email), JSON.stringify(preferences));
  } catch {
    // Local preferences remain best-effort when storage is unavailable.
  }
}

function customItemsStorageKey(email: string): string {
  return `${CUSTOM_ITEMS_STORAGE_PREFIX}:${localDraftUserHash(email)}`;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isCellMatrix(value: unknown): value is CellValue[][] {
  return Array.isArray(value) && value.every((row) => (
    Array.isArray(row) && row.every((cell) => cell === null || typeof cell === 'string')
  ));
}

function normalizeCraftBodyTemplate(value: unknown): CraftBodyTemplate | null {
  if (!isObjectRecord(value) || value.schemaVersion !== 1 || !isCellMatrix(value.matrix)) {
    return null;
  }
  const size = normalizeGridSize(Math.max(value.matrix.length, maxGridWidth(value.matrix), 3));
  const recipeType = typeof value.recipeType === 'string' ? value.recipeType : 'ct_shaped';
  const bindingMode: RecipeBindingMode = value.bindingMode === 'strict' ? 'strict' : 'soft';
  return {
    schemaVersion: 1,
    recipeType,
    bindingMode,
    cubeParameter: Math.max(0, Math.min(32767, Number(value.cubeParameter ?? 0))),
    cubeRotatable: value.cubeRotatable === true,
    recipeGroup: typeof value.recipeGroup === 'string' ? value.recipeGroup : null,
    preferred: value.preferred === true,
    outputAmount: Math.max(1, Math.min(1_000_000_000, Number(value.outputAmount ?? 1) || 1)),
    matrix: resizeMatrix(value.matrix, size),
    copiedAt: Number(value.copiedAt) || Date.now()
  };
}

function loadCraftBodyTemplate(): CraftBodyTemplate | null {
  try {
    return normalizeCraftBodyTemplate(JSON.parse(window.localStorage.getItem(CRAFT_BODY_TEMPLATE_STORAGE_KEY) ?? 'null'));
  } catch {
    return null;
  }
}

function saveCraftBodyTemplate(template: CraftBodyTemplate): CraftBodyTemplate {
  const normalized = normalizeCraftBodyTemplate(template) ?? template;
  window.localStorage.setItem(CRAFT_BODY_TEMPLATE_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

function isRecipeView(value: unknown): value is RecipeView {
  if (!isObjectRecord(value)) return false;
  const output = value.output;
  return (
    typeof value.recipe_uid === 'string'
    && typeof value.recipe_type === 'string'
    && isObjectRecord(output)
    && typeof output.raw === 'string'
    && Array.isArray(value.matrix)
    && isObjectRecord(value.source)
  );
}

function isCraftEditorTarget(value: unknown): value is CraftEditorTarget {
  if (!isObjectRecord(value)) return false;
  if (value.kind === 'output') return true;
  return value.kind === 'cell' && Number.isFinite(value.row) && Number.isFinite(value.col);
}

function isNbtCompoundNode(value: unknown): value is NbtCompoundNode {
  return isObjectRecord(value) && value.kind === 'compound' && Array.isArray(value.entries);
}

function normalizeRecipeHistory(value: unknown): RecipeHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is RecipeHistoryEntry => (
      isObjectRecord(entry)
      && isRecipeView(entry.recipe)
      && typeof entry.input === 'string'
    ))
    .slice(-LOCAL_DRAFT_MAX_HISTORY);
}

function normalizeUploadedDrafts(value: unknown): UploadedDraft[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((draft): draft is UploadedDraft => (
      isObjectRecord(draft)
      && typeof draft.id === 'string'
      && typeof draft.name === 'string'
      && typeof draft.size === 'number'
      && typeof draft.text === 'string'
      && typeof draft.lastModified === 'number'
    ))
    .slice(0, LOCAL_DRAFT_MAX_UPLOADED_DRAFTS)
    .map((draft) => ({
      ...draft,
      text: draft.text.slice(0, LOCAL_DRAFT_MAX_UPLOADED_TEXT)
    }));
}

function normalizeRecipeDraftTemplates(value: unknown): RecipeDraftTemplate[] {
  const rawTemplates = isObjectRecord(value) && Array.isArray(value.templates)
    ? value.templates
    : value;
  if (!Array.isArray(rawTemplates)) return [];
  return rawTemplates
    .filter((draft): draft is RecipeDraftTemplate => (
      isObjectRecord(draft)
      && typeof draft.id === 'string'
      && typeof draft.outputRaw === 'string'
      && isRecipeView(draft.recipe)
      && typeof draft.sourceText === 'string'
      && typeof draft.createdByEmail === 'string'
      && typeof draft.createdAt === 'number'
      && typeof draft.updatedAt === 'number'
      && typeof draft.name === 'string'
    ))
    .slice(0, RECIPE_DRAFT_MAX_TEMPLATES);
}

function loadRecipeDraftTemplates(user: AuthUser, serverId: string | undefined): RecipeDraftTemplate[] {
  try {
    const raw = window.localStorage.getItem(recipeDraftStorageKey(user, serverId));
    if (!raw) return [];
    const cached = JSON.parse(raw) as unknown;
    if (!isObjectRecord(cached) || cached.userHash !== localDraftUserHash(user.email)) return [];
    const templates = normalizeRecipeDraftTemplates(cached);
    return can(user, 'templates:edit') ? templates : templates.filter(draft => draft.createdByEmail.trim().toLowerCase() === user.email.trim().toLowerCase());
  } catch {
    return [];
  }
}

function persistRecipeDraftTemplates(user: AuthUser, serverId:string | undefined, templates: RecipeDraftTemplate[]) {
  try {
    window.localStorage.setItem(recipeDraftStorageKey(user, serverId), JSON.stringify({
      schemaVersion: 2,
      userHash: localDraftUserHash(user.email),
      savedAt: Date.now(),
      templates: normalizeRecipeDraftTemplates(templates).filter(d=>!d.archivedAt).slice(0,200)
    }));
  } catch {
    // Local recipe draft persistence is best-effort.
  }
}

function localCustomItemId(email: string, itemRaw: string): number {
  return -(Number.parseInt(stableHash(`${email.trim().toLowerCase()}:${itemRaw}`).slice(0, 7), 16) + 1);
}

function normalizeStoredCustomItems(value: unknown, email: string): CustomItem[] {
  const rawItems = isObjectRecord(value) && Array.isArray(value.items) ? value.items : value;
  if (!Array.isArray(rawItems)) return [];
  const normalizedEmail = email.trim().toLowerCase();
  return rawItems
    .filter((item): item is Record<string, unknown> => (
      isObjectRecord(item)
      && typeof item.item_raw === 'string'
      && typeof item.source_raw === 'string'
      && typeof item.display_name === 'string'
    ))
    .map((item) => {
      const itemRaw = String(item.item_raw);
      return {
        id: typeof item.id === 'number' ? item.id : localCustomItemId(normalizedEmail, itemRaw),
        scope: 'user',
        storage: 'local',
        owner_email: normalizedEmail,
        created_by_email: normalizedEmail,
        source_raw: String(item.source_raw),
        item_raw: itemRaw,
        display_name: String(item.display_name),
        nbt_raw: typeof item.nbt_raw === 'string' ? item.nbt_raw : null,
        comment: typeof item.comment === 'string' ? item.comment : '',
        created_at: typeof item.created_at === 'string' ? item.created_at : null,
        updated_at: typeof item.updated_at === 'string' ? item.updated_at : null
      } satisfies CustomItem;
    })
    .slice(0, 200);
}

function loadLocalCustomItems(email: string): CustomItem[] {
  try {
    const raw = window.localStorage.getItem(customItemsStorageKey(email));
    return raw ? normalizeStoredCustomItems(JSON.parse(raw) as unknown, email) : [];
  } catch {
    return [];
  }
}

function persistLocalCustomItems(email: string, items: CustomItem[]) {
  try {
    const localItems = items
      .filter((item) => item.storage === 'local')
      .map((item) => ({
        id: item.id,
        source_raw: item.source_raw,
        item_raw: item.item_raw,
        display_name: item.display_name,
        nbt_raw: item.nbt_raw ?? null,
        comment: item.comment ?? '',
        created_at: item.created_at ?? null,
        updated_at: item.updated_at ?? null
      }));
    window.localStorage.setItem(customItemsStorageKey(email), JSON.stringify({
      schemaVersion: 1,
      userHash: localDraftUserHash(email),
      savedAt: Date.now(),
      items: localItems
    }));
  } catch {
    // Local custom items are best-effort and can disappear with browser storage.
  }
}

function loadBooleanRecord<T extends string>(key: string, defaults: Record<T, boolean>): Record<T, boolean> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as unknown;
    if (!isObjectRecord(parsed)) return { ...defaults };
    return Object.fromEntries(
      Object.entries(defaults).map(([name, value]) => [name, typeof parsed[name] === 'boolean' ? parsed[name] : value])
    ) as Record<T, boolean>;
  } catch {
    return { ...defaults };
  }
}

function persistBooleanRecord<T extends string>(key: string, value: Record<T, boolean>) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local debug preferences are best-effort only.
  }
}

function normalizeCustomRemoveTemplates(value: unknown): RemoveTemplateOption[] {
  const rawTemplates = isObjectRecord(value) && Array.isArray(value.templates) ? value.templates : value;
  if (!Array.isArray(rawTemplates)) return [];
  return rawTemplates
    .filter((item): item is RemoveTemplateOption => (
      isObjectRecord(item)
      && typeof item.id === 'string'
      && typeof item.label === 'string'
      && typeof item.template === 'string'
      && item.template.trim().startsWith('recipes.remove')
    ))
    .slice(0, 40)
    .map((item) => ({ id: item.id, label: item.label, template: item.template, builtin: false }));
}

function loadCustomRemoveTemplates(): RemoveTemplateOption[] {
  try {
    const raw = window.localStorage.getItem(REMOVE_TEMPLATE_STORAGE_KEY);
    return raw ? normalizeCustomRemoveTemplates(JSON.parse(raw) as unknown) : [];
  } catch {
    return [];
  }
}

function persistCustomRemoveTemplates(templates: RemoveTemplateOption[]) {
  try {
    window.localStorage.setItem(REMOVE_TEMPLATE_STORAGE_KEY, JSON.stringify({ templates: normalizeCustomRemoveTemplates(templates) }));
  } catch {
    // Local remove template persistence is best-effort.
  }
}

function loadRemoveTemplateSelection(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(REMOVE_TEMPLATE_SELECTION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) as unknown : {};
    return isObjectRecord(parsed)
      ? Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
      : {};
  } catch {
    return {};
  }
}

function persistRemoveTemplateSelection(value: Record<string, string>) {
  try {
    window.localStorage.setItem(REMOVE_TEMPLATE_SELECTION_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Local remove template selection is best-effort.
  }
}

function normalizeLocalDraftState(value: unknown): LocalDraftState | null {
  if (!isObjectRecord(value) || !isRecipeView(value.recipe) || !isCellMatrix(value.matrix)) {
    return null;
  }

  const workspaceTab: WorkspaceTab = value.workspaceTab === 'entities' || value.workspaceTab === 'cubixrpg' || value.workspaceTab === 'cubix-rpg'
      ? 'entities'
      : value.workspaceTab === 'bestiary' ? 'bestiary'
      : value.workspaceTab === 'commands' ? 'commands'
      : value.workspaceTab === 'staff' ? 'staff'
      : value.workspaceTab === 'nicks' ? 'nicks'
      : value.workspaceTab === 'machines' ? 'machines'
      : value.workspaceTab === 'recipe'
      ? 'recipe'
      : value.workspaceTab === 'tasks'
        ? 'tasks'
        : value.workspaceTab === 'cloud'
          ? 'cloud'
          : value.workspaceTab === 'auctions'
            ? 'auctions'
            : value.workspaceTab === 'technical' || value.workspaceTab === 'modIcons' || value.workspaceTab === 'debug'
              ? 'technical'
              : 'editor';
  const craftEditorTarget = isCraftEditorTarget(value.craftEditorTarget) ? value.craftEditorTarget : { kind: 'output' };
  const modalScales = isObjectRecord(value.modalScales) ? value.modalScales : {};
  const uploadedDrafts = normalizeUploadedDrafts(value.uploadedDrafts);
  // Older local drafts stored the output stack (for example `* 16`) only in
  // the raw expression. Normalize it once on restore so the quantity editor
  // does not silently turn a HyperCube output back into one item.
  const persistedOutputRaw = typeof value.outputRaw === 'string' ? value.outputRaw : value.recipe.output.raw;
  const legacyOutput = persistedOutputRaw.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
  const cleanOutputRaw = legacyOutput?.[1]?.trim() ?? persistedOutputRaw;
  const existingOutputAmount = Math.trunc(Number(value.recipe.output_amount) || 1);
  const restoredOutputAmount = Math.max(1, Math.min(isCubixCraftRecipeType(value.recipe.recipe_type) ? 1_000_000_000 : 64,
    legacyOutput && existingOutputAmount <= 1 ? Number(legacyOutput[2]) || 1 : existingOutputAmount));
  const restoredRecipe: RecipeView = {
    ...value.recipe,
    output: { ...value.recipe.output, raw: cleanOutputRaw },
    output_amount: restoredOutputAmount
  };
  const selectedDraftId = typeof value.selectedDraftId === 'string' && uploadedDrafts.some((draft) => draft.id === value.selectedDraftId)
    ? value.selectedDraftId
    : null;

  return {
    input: typeof value.input === 'string' ? value.input : '',
    matrix: value.matrix,
    recipe: restoredRecipe,
    outputRaw: cleanOutputRaw,
    strictBinding: value.strictBinding === true && value.recipe.binding_mode === 'strict',
    metaMode: typeof value.metaMode === 'string' ? value.metaMode : 'strict',
    workspaceTab,
    itemSearchQuery: typeof value.itemSearchQuery === 'string' ? value.itemSearchQuery : '',
    neiSearchQuery: typeof value.neiSearchQuery === 'string' ? value.neiSearchQuery : '',
    neiPage: Math.max(0, Math.floor(Number(value.neiPage) || 0)),
    selectedTextureMods: isObjectRecord(value.selectedTextureMods) ? value.selectedTextureMods as Record<string, boolean> : {},
    craftEditorTarget,
    craftSourceDraft: typeof value.craftSourceDraft === 'string' ? value.craftSourceDraft : '',
    itemModDraft: typeof value.itemModDraft === 'string' ? value.itemModDraft : 'minecraft',
    itemNameDraft: typeof value.itemNameDraft === 'string' ? value.itemNameDraft : 'stone',
    itemMetaDraft: typeof value.itemMetaDraft === 'string' ? value.itemMetaDraft : '0',
    nbtRootDraft: isNbtCompoundNode(value.nbtRootDraft) ? value.nbtRootDraft : { kind: 'compound', entries: [] },
    collapsedNbtPaths: isObjectRecord(value.collapsedNbtPaths) ? value.collapsedNbtPaths as Record<string, boolean> : {},
    uploadedDrafts,
    selectedDraftId,
    recipeBackHistory: normalizeRecipeHistory(value.recipeBackHistory),
    recipeForwardHistory: normalizeRecipeHistory(value.recipeForwardHistory),
    modalScales: {
      help: clamp(Number(modalScales.help ?? 1), 0.8, 1.5),
      layout: clamp(Number(modalScales.layout ?? 1), 0.8, 1.5),
      craft: clamp(Number(modalScales.craft ?? 1), 0.8, 1.5),
      nbtTree: clamp(Number(modalScales.nbtTree ?? 1.1), 0.8, 1.5)
    }
  };
}

function hashLocalDraftState(state: LocalDraftState): string {
  return stableHash(JSON.stringify(state));
}

function loadLocalDraftPayload(email: string, storageKey = localDraftStorageKey(email)): LocalDraftPayload | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isObjectRecord(parsed) || parsed.schemaVersion !== LOCAL_DRAFT_SCHEMA_VERSION || typeof parsed.craftHash !== 'string') {
      return null;
    }
    const state = normalizeLocalDraftState(parsed.state);
    if (!state) return null;
    const craftHash = hashLocalDraftState(state);
    // Verify the exact stored payload before applying a backwards-compatible
    // migration (e.g. legacy output * N or a retired workspace name).
    if (parsed.craftHash !== craftHash && parsed.craftHash !== stableHash(JSON.stringify(parsed.state))) {
      return null;
    }
    return {
      schemaVersion: LOCAL_DRAFT_SCHEMA_VERSION,
      userHash: typeof parsed.userHash === 'string' ? parsed.userHash : localDraftUserHash(email),
      craftHash,
      savedAt: Number(parsed.savedAt) || 0,
      state
    };
  } catch {
    return null;
  }
}

function buildItemRawValue(key: string, meta: number, nbtRaw?: string): string {
  const normalizedNbt = (nbtRaw ?? '').trim();
  const base = `<${key}${meta > 0 ? `:${meta}` : ''}>`;
  if (!normalizedNbt) {
    return base;
  }
  return `${base}.withTag(${normalizedNbt})`;
}

function itemPanelRaw(entry: ItemPanelEntry): string {
  return entry.raw ?? buildItemRawValue(entry.key, entry.meta);
}

function machineIdentityEntriesFromItemPanel(entries:ItemPanelEntry[]){
  return entries.map(entry=>({raw:itemPanelRaw(entry),displayRu:entry.displayRu,displayEn:entry.displayEn,nbtRaw:entry.nbtRaw}));
}

function rawHasNbtTag(raw: string): boolean {
  return /\.withTag\(\s*[\s\S]+?\s*\)\s*$/.test(raw.trim());
}

function itemRawLookupIdentity(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?$/);
  if (!match) return trimmed;
  const key = match[1].toLowerCase();
  const metaToken = (match[2] ?? '').toLowerCase();
  const meta = metaToken && metaToken !== '0' ? `:${metaToken}` : '';
  const base = `<${key}${meta}>`;
  if (match[3] === undefined) return base;
  return `${base}.withTag(${match[3].trim()})`;
}

function itemPanelEntryHasNbtTag(entry: ItemPanelEntry): boolean {
  return Boolean(entry.nbtRaw?.trim()) || rawHasNbtTag(itemPanelRaw(entry));
}

function itemCatalogEntryToPanelEntry(entry: ItemCatalogEntry): ItemPanelEntry {
  return {
    key: entry.key,
    legacyId: entry.legacy_id,
    meta: entry.meta,
    hasNbt: entry.has_nbt,
    displayRu: entry.display_ru,
    displayEn: entry.display_en,
    raw: entry.raw,
    nbtRaw: entry.nbt_raw ?? null,
    hasIcon: entry.has_icon,
    iconUrl: entry.icon_url ?? null,
    sources: entry.sources
  };
}

function applyItemCaseAliasesToRaw(raw: string, aliases: Record<string, string>): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>([\s\S]*)$/);
  if (!match) return trimmed;
  const alias = aliases[match[1].toLowerCase()];
  if (!alias) return trimmed;
  const meta = match[2] ? `:${match[2]}` : '';
  const suffix = match[3] ?? '';
  return `<${alias}${meta}>${suffix}`;
}

function isVolatileScriptsDir(path: string): boolean {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  return normalized === 'scripts' || normalized === './scripts' || normalized.startsWith('/app/');
}

function recipeLookupKeysForRaw(raw: string): string[] {
  const parsed = parseItemRaw(raw);
  if (!parsed) return [raw];
  const keys = new Set<string>([raw]);
  keys.add(`<${parsed.key}>`);
  if (parsed.meta !== null) {
    keys.add(`<${parsed.key}:${parsed.meta}>`);
  }
  return [...keys];
}

function collectRecipeOutputRaws(source: string): string[] {
  const outputRaws = new Set<string>();
  const outputPattern = /(?:addShaped|addShapeless|addRecipe)\s*\(\s*(?:"[^"]+"\s*,\s*)?(<[^>]+>(?:\.withTag\([\s\S]*?\))?)/g;
  let match: RegExpExecArray | null;
  while ((match = outputPattern.exec(source)) !== null) {
    outputRaws.add(match[1].trim());
  }
  return [...outputRaws];
}

function collectRecipeIngredientRaws(block: string): string[] {
  const ingredientRaws = new Set<string>();
  const outputRaws = new Set(collectRecipeOutputRaws(block));
  const skippedOutputs = new Set<string>();
  const itemPattern = /<[^>]+>(?:\.withTag\([\s\S]*?\))?/g;
  let match: RegExpExecArray | null;
  while ((match = itemPattern.exec(block)) !== null) {
    const raw = match[0].trim();
    if (outputRaws.has(raw) && !skippedOutputs.has(raw)) {
      skippedOutputs.add(raw);
      continue;
    }
    ingredientRaws.add(raw);
  }
  return [...ingredientRaws];
}

function collectRecipeBlockMatches(source: string): RecipeBlockMatch[] {
  const blocks: RecipeBlockMatch[] = [];
  const blockPattern = /(?:(?:recipes\.remove|mods\.cubixhypercube\.CubeWorkbench\.remove)\([\s\S]*?\);\s*)?(?:recipes\.addShaped|recipes\.addShapeless|mods\.avaritia\.ExtremeCrafting\.addShaped|mods\.cubixhypercube\.CubeWorkbench\.addRecipe)\([\s\S]*?\);/g;
  let match: RegExpExecArray | null;
  while ((match = blockPattern.exec(source)) !== null) {
    blocks.push({ block: match[0], start: match.index, end: match.index + match[0].length });
  }
  return blocks;
}

function collectRecipeBlocks(source: string): string[] {
  return collectRecipeBlockMatches(source).map((match) => match.block);
}

function elapsedMs(startedAt: number): number {
  return Math.round((performance.now() - startedAt) * 10) / 10;
}

function mergeRecipeMatches(...groups: RecipeView[][]): RecipeView[] {
  const merged: RecipeView[] = [];
  const seen = new Set<string>();
  groups.flat().forEach((recipe) => {
    const matrixKey = recipe.matrix.map((row) => row.map((cell) => cell.raw ?? '').join(',')).join(';');
    const key = `${recipe.output.raw}:${matrixKey}`;
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(recipe);
  });
  return merged;
}

function customItemToEntry(item: CustomItem): ItemPanelEntry {
  const parsed = parseItemRaw(item.item_raw);
  return {
    key: parsed?.key ?? item.item_raw.replace(/[<>]/g, '').toLowerCase(),
    legacyId: null,
    meta: parsed?.meta ?? 0,
    hasNbt: Boolean(item.nbt_raw),
    displayRu: item.display_name,
    displayEn: item.display_name,
    raw: item.item_raw,
    customItemId: item.id,
    customScope: item.scope,
    customOwnerEmail: item.owner_email ?? null,
    customStorage: item.storage ?? 'backend',
    customComment: item.comment ?? ''
  };
}

function normalizeAtlasImageUrl(imageUrl: string): string {
  return resolveAtlasPageUrl(imageUrl);
}

function describeElement(element: Element | null): string {
  if (!element) return 'none';
  const className = element instanceof HTMLElement && typeof element.className === 'string'
    ? element.className.split(/\s+/).filter(Boolean).slice(0, 4).map((item) => `.${item}`).join('')
    : '';
  const ariaLabel = element.getAttribute('aria-label')?.trim();
  const title = element.getAttribute('title')?.trim();
  const label = ariaLabel || title;
  return `${element.tagName.toLowerCase()}${className}${label ? `[${label.slice(0, 64)}]` : ''}`;
}

function recipeHotkeyAction(event: KeyboardEvent): 'recipe' | 'uses' | null {
  const key = event.key.toLowerCase();
  if (event.code === 'KeyR' || key === 'r' || key === 'к') {
    return 'recipe';
  }
  if (event.code === 'KeyU' || key === 'u' || key === 'г') {
    return 'uses';
  }
  return null;
}

function formatHotkeyDebugValue(value: string | number | boolean | null | undefined): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  return String(value);
}

function preloadImage(imageUrl: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve();
    image.onerror = () => reject(new Error(`Failed to load ${imageUrl}`));
    image.src = imageUrl;
  });
}

function splitTopLevel(source: string, delimiter: string): string[] {
  const parts: string[] = [];
  let depthCurly = 0;
  let depthSquare = 0;
  let inString = false;
  let escape = false;
  let start = 0;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) {
      continue;
    }
    if (char === '{') depthCurly += 1;
    else if (char === '}') depthCurly -= 1;
    else if (char === '[') depthSquare += 1;
    else if (char === ']') depthSquare -= 1;
    if (char === delimiter && depthCurly === 0 && depthSquare === 0) {
      parts.push(source.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(source.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

function splitTopLevelKeyValue(source: string): { key: string; value: string } | null {
  let depthCurly = 0;
  let depthSquare = 0;
  let inString = false;
  let escape = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === '{') depthCurly += 1;
    else if (char === '}') depthCurly -= 1;
    else if (char === '[') depthSquare += 1;
    else if (char === ']') depthSquare -= 1;
    if (char === ':' && depthCurly === 0 && depthSquare === 0) {
      return { key: source.slice(0, index).trim(), value: source.slice(index + 1).trim() };
    }
  }
  return null;
}

function parseNbtScalar(value: string): NbtScalarNode {
  const trimmed = value.trim();
  const typedMatch = trimmed.match(/^(.*?)(?:\s+as\s+([a-z_]+))$/i);
  if (typedMatch) {
    const scalarType = typedMatch[2].toLowerCase() as NbtScalarType;
    if (nbtScalarTypes.includes(scalarType)) {
      return { kind: 'scalar', value: typedMatch[1].trim(), scalarType };
    }
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return { kind: 'scalar', value: trimmed.slice(1, -1), scalarType: 'string' };
  }
  return { kind: 'scalar', value: trimmed, scalarType: 'int' };
}

function parseNbtNode(raw: string): NbtNode {
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const body = trimmed.slice(1, -1).trim();
    if (!body) return { kind: 'compound', entries: [] };
    const entries = splitTopLevel(body, ',').map((chunk) => splitTopLevelKeyValue(chunk)).filter((entry): entry is { key: string; value: string } => Boolean(entry))
      .map((entry) => ({ key: entry.key.replace(/^"(.*)"$/, '$1').trim(), value: parseNbtNode(entry.value) }));
    return { kind: 'compound', entries };
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    const body = trimmed.slice(1, -1).trim();
    if (!body) return { kind: 'list', items: [] };
    return { kind: 'list', items: splitTopLevel(body, ',').map((chunk) => parseNbtNode(chunk)) };
  }
  return parseNbtScalar(trimmed);
}

function renderNbtNode(node: NbtNode): string {
  if (node.kind === 'compound') {
    return `{${node.entries.map((entry) => `${entry.key}: ${renderNbtNode(entry.value)}`).join(', ')}}`;
  }
  if (node.kind === 'list') {
    return `[${node.items.map((item) => renderNbtNode(item)).join(', ')}]`;
  }
  const scalarValue = node.scalarType === 'string' ? `"${node.value}"` : node.value.trim();
  return node.scalarType === 'int' ? scalarValue : `${scalarValue} as ${node.scalarType}`;
}

function parseRawForEditor(raw: string): { modid: string; item: string; meta: number; nbtRoot: NbtCompoundNode } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^<([a-zA-Z0-9_|.-]+):([a-zA-Z0-9_./-]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?$/);
  if (!match) {
    return { modid: 'minecraft', item: 'stone', meta: 0, nbtRoot: { kind: 'compound', entries: [] } };
  }
  const modid = match[1].toLowerCase();
  const item = match[2].toLowerCase();
  const meta = match[3] ? Number.parseInt(match[3], 10) || 0 : 0;
  const nbtRaw = (match[4] ?? '').trim();
  if (!nbtRaw || nbtRaw === '{}' || nbtRaw === '{ }') {
    return { modid, item, meta, nbtRoot: { kind: 'compound', entries: [] } };
  }
  const parsedNode = parseNbtNode(nbtRaw);
  if (parsedNode.kind !== 'compound') {
    return { modid, item, meta, nbtRoot: { kind: 'compound', entries: [{ key: 'value', value: parsedNode }] } };
  }
  return { modid, item, meta, nbtRoot: parsedNode };
}

function buildNbtRawFromRoot(root: NbtCompoundNode): string {
  const compacted: NbtCompoundNode = {
    kind: 'compound',
    entries: root.entries
      .map((entry) => ({ key: entry.key.trim(), value: entry.value }))
      .filter((entry) => entry.key.length > 0)
  };
  if (!compacted.entries.length) return '';
  return renderNbtNode(compacted);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function normalizePanelLayout(raw?: PanelLayoutItem[] | null): PanelLayoutItem[] {
  const existingById = new Map((raw ?? []).map((item) => [item.id, item]));
  return defaultPanelLayout.map((panel) => {
    const existing = existingById.get(panel.id);
    return {
      ...panel,
      visible: existing?.visible ?? panel.visible
    };
  });
}

function getVisiblePanels(layout: PanelLayoutItem[], panelIds: PanelId[]): PanelLayoutItem[] {
  const normalized = normalizePanelLayout(layout);
  return panelIds
    .map((panelId) => normalized.find((panel) => panel.id === panelId))
    .filter((panel): panel is PanelLayoutItem => Boolean(panel?.visible));
}

function normalizeWorkspaceLayout(raw?: WorkspaceLayout | null): WorkspaceLayout {
  return {
    columns: clamp(Number(raw?.columns ?? 3), 1, 3) as 1 | 2 | 3,
    compact_header: Boolean(raw?.compact_header ?? true),
    extreme_grid_gap: clamp(Number(raw?.extreme_grid_gap ?? defaultWorkspaceLayout.extreme_grid_gap ?? 8), 0, 24)
  };
}

function normalizeUiPreferences(settings?: ProjectSettings | null): UiPreferences {
  const source = settings?.ui_preferences;
  const normalizedScale = clamp(Number(source?.ui_scale ?? 1.15), 1, 1.5);
  return {
    display_mode: (source?.display_mode ?? 'text') as DisplayMode,
    animations_enabled: source?.animations_enabled !== false,
    density_mode: (source?.density_mode ?? 'normal') as DensityMode,
    editor_mode: (source?.editor_mode ?? 'edit') as EditorMode,
    theme_mode: (source?.theme_mode ?? 'dark') as ThemeMode,
    ui_scale: ([1, 1.15, 1.3, 1.5].includes(normalizedScale) ? normalizedScale : 1.15) as UiScale,
    nei_page_size: clamp(Math.floor(Number(source?.nei_page_size ?? 32) || 32), 16, 512),
    language: (source?.language ?? 'ru') as UiLanguage,
    active_view_tab: (source?.active_view_tab ?? 'editor') as AppTab,
    reset_layout_version: source?.reset_layout_version ?? 4,
    panel_layout: normalizePanelLayout(source?.panel_layout),
    workspace_layout: normalizeWorkspaceLayout(source?.workspace_layout),
    icon_surfaces: normalizeIconSurfaceSettings(source?.icon_surfaces),
    mobile_icon_surfaces: normalizeIconSurfaceSettings(source?.mobile_icon_surfaces, defaultMobileIconSurfaceSettings)
  };
}

function normalizeNeiFavoritesProfile(profile?: Partial<NeiFavoritesProfile> | null): NeiFavoritesProfile {
  const tabs = Array.isArray(profile?.tabs) ? profile.tabs : [];
  const normalizedTabs = tabs
    .map((tab, index) => ({
      id: String(tab?.id || `tab-${index + 1}`).trim() || `tab-${index + 1}`,
      name: String(tab?.name || `Вкладка ${index + 1}`).trim().slice(0, 64) || `Вкладка ${index + 1}`,
      iconRaw: typeof tab?.iconRaw === 'string' ? tab.iconRaw.trim().slice(0, 4096) || null : null,
      items: Array.isArray(tab?.items)
        ? tab.items
          .map((item) => ({
            raw: String(item?.raw || '').trim(),
            addedAt: Number(item?.addedAt) || 0
          }))
          .filter((item, itemIndex, allItems) => item.raw && allItems.findIndex((candidate) => candidate.raw === item.raw) === itemIndex)
          .slice(0, 512)
        : []
    }))
    .filter((tab, index, allTabs) => tab.id && allTabs.findIndex((candidate) => candidate.id === tab.id) === index)
    .slice(0, 32);
  const safeTabs = normalizedTabs.length ? normalizedTabs : defaultNeiFavoritesProfile.tabs;
  const activeTabId = safeTabs.some((tab) => tab.id === profile?.activeTabId) ? String(profile?.activeTabId) : safeTabs[0].id;
  return {
    activeTabId,
    favoriteHotkey: String(profile?.favoriteHotkey || defaultNeiFavoritesProfile.favoriteHotkey).trim().slice(0, 32) || defaultNeiFavoritesProfile.favoriteHotkey,
    hiddenPatterns: normalizeNeiHiddenPatterns(profile?.hiddenPatterns ?? []),
    tabs: safeTabs
  };
}

function normalizeNeiHiddenPatterns(value: string[] | string): string[] {
  const rawValues = Array.isArray(value) ? value : value.replace(/,/g, '\n').split(/\r?\n/);
  const seen = new Set<string>();
  const patterns: string[] = [];
  rawValues.forEach((raw) => {
    const pattern = String(raw || '').trim().slice(0, 256);
    if (!pattern || seen.has(pattern)) return;
    seen.add(pattern);
    patterns.push(pattern);
  });
  return patterns.slice(0, 200);
}

function rawBaseWithoutNbt(raw: string): string {
  return raw.replace(/\.withTag\([\s\S]*\)\s*$/, '').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wildcardPatternMatches(pattern: string, value: string): boolean {
  const normalizedPattern = pattern.trim().toLowerCase();
  if (!normalizedPattern) return false;
  const normalizedValue = value.trim().toLowerCase();
  const expression = `^${normalizedPattern.split('*').map(escapeRegExp).join('[\\s\\S]*')}$`;
  return new RegExp(expression).test(normalizedValue);
}

function entryMatchesHiddenPattern(entry: ItemPanelEntry, pattern: string): boolean {
  const raw = itemPanelRaw(entry);
  const rawBase = rawBaseWithoutNbt(raw);
  return wildcardPatternMatches(pattern, raw)
    || wildcardPatternMatches(pattern, rawBase)
    || wildcardPatternMatches(pattern, `<${entry.key}${entry.meta > 0 ? `:${entry.meta}` : ''}>`)
    || wildcardPatternMatches(pattern, entry.key)
    || wildcardPatternMatches(pattern, entry.displayRu)
    || wildcardPatternMatches(pattern, entry.displayEn);
}

type FavoriteHotkeySpec = {
  code: string;
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
};

function parseFavoriteHotkey(value: string): FavoriteHotkeySpec {
  const tokens = String(value || defaultNeiFavoritesProfile.favoriteHotkey)
    .split('+')
    .map((token) => token.trim())
    .filter(Boolean);
  const keyToken = tokens[tokens.length - 1] || defaultNeiFavoritesProfile.favoriteHotkey;
  const modifiers = new Set(tokens.slice(0, -1).map((token) => token.toLowerCase()));
  const upperKey = keyToken.length === 1 ? keyToken.toUpperCase() : keyToken;
  const code = /^Key[A-Z]$/.test(upperKey)
    ? upperKey
    : /^[A-Z]$/.test(upperKey)
      ? `Key${upperKey}`
      : /^Digit[0-9]$/.test(upperKey)
        ? upperKey
        : /^[0-9]$/.test(upperKey)
          ? `Digit${upperKey}`
          : upperKey;
  return {
    code,
    key: keyToken.toLowerCase(),
    ctrlKey: modifiers.has('ctrl') || modifiers.has('control'),
    altKey: modifiers.has('alt'),
    shiftKey: modifiers.has('shift'),
    metaKey: modifiers.has('meta') || modifiers.has('cmd') || modifiers.has('win')
  };
}

function favoriteHotkeyMatches(event: KeyboardEvent, hotkey: string): boolean {
  const spec = parseFavoriteHotkey(hotkey);
  if (event.ctrlKey !== spec.ctrlKey || event.altKey !== spec.altKey || event.shiftKey !== spec.shiftKey || event.metaKey !== spec.metaKey) {
    return false;
  }
  return event.code === spec.code || event.key.toLowerCase() === spec.key;
}

function nextFavoriteTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function App({ authUser = fallbackAuthUser, onLogout = async () => undefined, onResetServer, activeServerId }: AppProps) {
  const nei3dSource=useNei3DSource();
  const nei3dLookup=nei3dSource.lookup?.serverId===activeServerId?nei3dSource.lookup:null;
  const [sharedCraftDraftEnabled, setSharedCraftDraftEnabled] = useState(() => loadSharedCraftDraftEnabled());
  const localDraftStorageKeyCurrent = serverLocalDraftStorageKey(authUser.email, activeServerId, sharedCraftDraftEnabled);
  const itemPanelCacheKey = serverScopedStorageKey(ITEMPANEL_CACHE_KEY, activeServerId);
  const itemAssetCacheScope = buildItemAssetCacheScope(activeServerId, authUser.email);
  const bootstrapCacheScope = buildBootstrapCacheScope(activeServerId, authUser.email);
  const itemSearchIconCacheKey = serverScopedStorageKey(ITEM_SEARCH_ICON_CACHE_KEY, activeServerId);
  const localDraftRef = useRef<LocalDraftPayload | null | undefined>(undefined);
  if (localDraftRef.current === undefined) {
    localDraftRef.current = loadLocalDraftPayload(authUser.email, localDraftStorageKeyCurrent);
  }
  const restoredDraft = localDraftRef.current?.state ?? null;
  const initialNeiFavoritesRef = useRef<NeiFavoritesProfile | null | undefined>(undefined);
  if (initialNeiFavoritesRef.current === undefined) {
    initialNeiFavoritesRef.current = readCachedNeiFavorites(bootstrapCacheScope);
  }
  const initialNeiFavorites = initialNeiFavoritesRef.current ?? defaultNeiFavoritesProfile;

  const [input, setInput] = useState(restoredDraft?.input ?? '');
  const [matrix, setMatrix] = useState<CellValue[][]>(() => restoredDraft ? cloneMatrix(restoredDraft.matrix) : cloneMatrix(defaultMatrix));
  const [serversList, setServersList] = useState<Array<{ id: string; name: string }>>([]);
  
  useEffect(() => {
    listServers().then(res => setServersList(res.servers)).catch(() => {});
  }, []);
  const [status, setStatus] = useState('Готово');
  const [strictBinding, setStrictBinding] = useState(restoredDraft?.strictBinding ?? defaultRecipe.binding_mode === 'strict');
  const [metaMode, setMetaMode] = useState(restoredDraft?.metaMode ?? 'strict');
  const [recipe, setRecipe] = useState<RecipeView>(restoredDraft?.recipe ?? defaultRecipe);
  const [outputRaw, setOutputRaw] = useState(restoredDraft?.outputRaw ?? defaultRecipe.output.raw);
  const [craftBodyTemplate, setCraftBodyTemplate] = useState<CraftBodyTemplate | null>(() => loadCraftBodyTemplate());
  const [isLayoutSettingsOpen, setIsLayoutSettingsOpen] = useState(false);
  const [settingsFocus,setSettingsFocus]=useState<string|undefined>();
  const [isCraftEditorOpen, setIsCraftEditorOpen] = useState(false);
  const [isNbtEditorOpen, setIsNbtEditorOpen] = useState(false);
  const [isLocalSaveModalOpen, setIsLocalSaveModalOpen] = useState(false);
  const [isCloudSaveModalOpen, setIsCloudSaveModalOpen] = useState(false);
  const [isSaveConflictModalOpen, setIsSaveConflictModalOpen] = useState(false);
  const [saveConflictMatches, setSaveConflictMatches] = useState<RecipeView[]>([]);
  const [cloudUploadConflict, setCloudUploadConflict] = useState<CloudUploadConflictState | null>(null);
  const [cloudSaveNameDraft, setCloudSaveNameDraft] = useState('');
  const [cloudSaveError, setCloudSaveError] = useState('');
  const [cloudSaving, setCloudSaving] = useState(false);
  const cloudSavingRef = useRef(false);
  const [savePresetsOpen, setSavePresetsOpen] = useState(false);
  const canAddRecipeFiles = can(authUser, 'files:add');
  const savePresets = useSavePresets(activeServerId ?? 'hitech', String(authUser.id), canAddRecipeFiles);
  const cloudSaveScope = `${activeServerId ?? 'hitech'}:${authUser.id}`;
  useEffect(() => { setIsCloudSaveModalOpen(false); setSavePresetsOpen(false); }, [cloudSaveScope]);
  const [craftEditorTarget, setCraftEditorTarget] = useState<CraftEditorTarget>(restoredDraft?.craftEditorTarget ?? { kind: 'output' });
  const [craftSourceDraft, setCraftSourceDraft] = useState(restoredDraft?.craftSourceDraft ?? '');
  const [craftSourceMode, setCraftSourceMode] = useState<'structured' | 'raw'>('structured');
  const [itemModDraft, setItemModDraft] = useState(restoredDraft?.itemModDraft ?? 'minecraft');
  const [itemNameDraft, setItemNameDraft] = useState(restoredDraft?.itemNameDraft ?? 'stone');
  const [itemMetaDraft, setItemMetaDraft] = useState(restoredDraft?.itemMetaDraft ?? '0');
  const [nbtRootDraft, setNbtRootDraft] = useState<NbtCompoundNode>(restoredDraft?.nbtRootDraft ?? { kind: 'compound', entries: [] });
  const [collapsedNbtPaths, setCollapsedNbtPaths] = useState<Record<string, boolean>>(restoredDraft?.collapsedNbtPaths ?? {});
  const [saveStatus, setSaveStatus] = useState('Не сохранено');
  const editorNavigationRef=useRef({recipe,input,saveStatus});
  editorNavigationRef.current={recipe,input,saveStatus};
  const serverRecipeRequestRef=useRef(0);
  const [serverAlternatives,setServerAlternatives]=useState<{raw:string;serverId:string;total:number;items:Array<Pick<ServerRecipeListItem,'run_id'|'id'|'has_detail'|'detailsAvailable'|'layout'|'source'>>}|null>(null);
  const [serverAlternativeError,setServerAlternativeError]=useState('');
  const [serverLookupNotice,setServerLookupNotice]=useState('');
  const [openingServerAlternative,setOpeningServerAlternative]=useState<string|null>(null);
  const [lastApiStatus, setLastApiStatus] = useState('idle');
  const [lastParseResult, setLastParseResult] = useState('Ещё не выполнялся');
  const [settings, setSettings] = useState<ProjectSettings | null>(null);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [uiPreferences, setUiPreferences] = useState<UiPreferences>(defaultUiPreferences);
  const [showCraftQuantityEditors, setShowCraftQuantityEditors] = useState(loadCraftQuantityEditorsPreference);
  const iconSurfaceStyle = useIconSurfaceCssVars(uiPreferences.icon_surfaces, uiPreferences.mobile_icon_surfaces);
  const [iconSettingsProfile, setIconSettingsProfile] = useState<IconSettingsProfile>(() => initialIconSettingsProfile());
  const [bestiaryRoute, setBestiaryRoute] = useState(()=>readBestiaryRoute(window.location.search));
  const initialWorkspaceTab:WorkspaceTab=bestiaryRoute&&can(authUser,'templates:create')?'bestiary':readLegacyDraftRoute(window.location.search)&&can(authUser,'tab:recipe')?'recipe':restoredDraft?.workspaceTab??'editor';
  const initialDraftRedirect=initialWorkspaceTab==='recipe'&&can(authUser,'tab:editor')&&can(authUser,'tab:recipe')&&can(authUser,'templates:create');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>(()=>initialDraftRedirect?'editor':initialWorkspaceTab);
  const [draftFocusRequest,setDraftFocusRequest]=useState(()=>initialDraftRedirect?1:0);
  const finishBestiaryLink=()=>{removeBestiaryRoute();setBestiaryRoute(null);};
  const [itemPanelTranslations, setItemPanelTranslations] = useState<ItemPanelTranslations>({
    byKey: new Map(),
    byKeyMeta: new Map(),
    byDisplayRu: new Map(),
    byDisplayEn: new Map(),
    entries: [],
    fallbackToFirstMeta: getItemPanelFallbackToFirstMetaEnabled()
  });
  // Machine identity may only use the catalog and atlas loaded for this account/server.
  const [machineCatalogScope, setMachineCatalogScope] = useState<string|null>(null);
  const [machineCatalogEntries,setMachineCatalogEntries]=useState<ReturnType<typeof machineIdentityEntriesFromItemPanel>>([]);
  const [machinePrimaryAtlasScope, setMachinePrimaryAtlasScope] = useState<string|null>(null);
  const [machineAtlasV2Scope, setMachineAtlasV2Scope] = useState<string|null>(null);
  const [machineModIconScope,setMachineModIconScope]=useState<string|null>(null);
  const [isTextureModsOpen, setIsTextureModsOpen] = useState(false);
  const [selectedTextureMods, setSelectedTextureMods] = useState<Record<string, boolean>>(restoredDraft?.selectedTextureMods ?? {});
  const [textureLoadState, setTextureLoadState] = useState<'idle' | 'running' | 'paused'>('idle');
  const [textureLoadStatus, setTextureLoadStatus] = useState('');
  const [itemSearchQuery, setItemSearchQuery] = useState(restoredDraft?.itemSearchQuery ?? '');
  const [neiSearchQuery, setNeiSearchQuery] = useState(restoredDraft?.neiSearchQuery ?? '');
  const [neiPage, setNeiPage] = useState(restoredDraft?.neiPage ?? 0);
  const [neiColumnCount, setNeiColumnCount] = useState(NEI_FALLBACK_COLUMNS);
  const [itemPanelAtlas, setItemPanelAtlas] = useState<ItemPanelAtlas | null | undefined>(undefined);
  const [atlasV2Index, setAtlasV2Index] = useState<AtlasV2Index | null>(null);
  const [modIconManifest, setModIconManifest] = useState<ModIconAtlasManifest | null>(null);
  const [heldItemRaw, setHeldItemRaw] = useState<string | null>(null);
  const [mobilePlacementSignals, setMobilePlacementSignals] = useState<MobilePlacementSignal[]>([]);
  const mobilePlacementRevisionRef = useRef(0);
  const [hoveredItemRaw, setHoveredItemRaw] = useState<string | null>(null);

  const [uploadedDrafts, setUploadedDrafts] = useState<UploadedDraft[]>(restoredDraft?.uploadedDrafts ?? []);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(restoredDraft?.selectedDraftId ?? null);
  const [selectedUploadedDraftIds, setSelectedUploadedDraftIds] = useState<Record<string, boolean>>({});
  const [storedRecipeDraftTemplates, setRecipeDraftTemplates] = useState<RecipeDraftTemplate[]>(() => loadRecipeDraftTemplates(authUser, activeServerId));
  const recipeDraftTemplates = useMemo(()=>storedRecipeDraftTemplates.filter(d=>!d.archivedAt),[storedRecipeDraftTemplates]);
  const [customRemoveTemplates, setCustomRemoveTemplates] = useState<RemoveTemplateOption[]>(() => loadCustomRemoveTemplates());
  const [removeTemplateSelection, setRemoveTemplateSelection] = useState<Record<string, string>>(() => loadRemoveTemplateSelection());
  const [removeTemplateDraft, setRemoveTemplateDraft] = useState('recipes.remove({output_wildcard});');
  const [selectedDraftItemRaw, setSelectedDraftItemRaw] = useState<string | null>(null);
  const [editorFocusRevision, setEditorFocusRevision] = useState(0);
  const [draftItemSearchQuery, setDraftItemSearchQuery] = useState('');
  const [draftItemSortMode, setDraftItemSortMode] = useState<DraftItemSortMode>(() => loadLocalRecipeDraftPreferences(authUser.email).sortMode);
  const [draftItemGroupMode, setDraftItemGroupMode] = useState<DraftItemGroupMode>(() => loadLocalRecipeDraftPreferences(authUser.email).groupMode);
  const [draftOriginFilter, setDraftOriginFilter] = useState<DraftOriginFilter>('all');
  const [draftPreferencesStatus, setDraftPreferencesStatus] = useState('');
  const [draftSyncError, setDraftSyncError] = useState('');
  const [draftSyncAttempt, setDraftSyncAttempt] = useState(0);
  const draftMutationRef = useRef(0);
  const [collapsedDraftGroups, setCollapsedDraftGroups] = useState<Record<string, boolean>>({});
  const [draftItemPage, setDraftItemPage] = useState(0);
  const [draftTemplateContextMenu, setDraftTemplateContextMenu] = useState<DraftTemplateContextMenuState | null>(null);
  const [draftBatchCloudTemplates, setDraftBatchCloudTemplates] = useState<RecipeDraftTemplate[] | null>(null);
  const [draftBatchCloudPlan, setDraftBatchCloudPlan] = useState<DraftExportPlan | null>(null);
  const [draftBatchCloudScope, setDraftBatchCloudScope] = useState('');
  const draftAlternativeScope = `${authUser.email}:${activeServerId ?? 'none'}`;
  const draftAlternativeScopeRef = useRef(draftAlternativeScope);
  draftAlternativeScopeRef.current = draftAlternativeScope;
  const draftAlternativePending = useRef(new Set<string>());
  const [draftBatchCloudNameDraft, setDraftBatchCloudNameDraft] = useState('drafts_export.zs');
  const draftUploadLock = useRef(false);
  const [draftUploading, setDraftUploading] = useState(false);
  const [draftBatchCloudError, setDraftBatchCloudError] = useState('');
  const [recipeAvailability, setRecipeAvailability] = useState<Record<string, boolean>>({});
  const [serverRecipeAvailability,setServerRecipeAvailability]=useState<Record<string,number|null>>({});
  useEffect(()=>{setRecipeAvailability({});setServerRecipeAvailability({});serverRecipeRequestRef.current+=1;},[activeServerId]);
  const [recipeUsesModal, setRecipeUsesModal] = useState<RecipeUsesModalState | null>(null);
  const [similarRecipes, setSimilarRecipes] = useState<SimilarRecipeState | null>(null);
  const [recipeBackHistory, setRecipeBackHistory] = useState<RecipeHistoryEntry[]>(restoredDraft?.recipeBackHistory ?? []);
  const [recipeForwardHistory, setRecipeForwardHistory] = useState<RecipeHistoryEntry[]>(restoredDraft?.recipeForwardHistory ?? []);
  const [isHotkeyDebugEnabled, setIsHotkeyDebugEnabled] = useState(() => {
    try {
      return window.localStorage.getItem(HOTKEY_DEBUG_ENABLED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [iconSettingsEnabled, setIconSettingsEnabled] = useState(() => {
    try {
      return window.localStorage.getItem(ICON_SETTINGS_ENABLED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hotkeyDebugEvents, setHotkeyDebugEvents] = useState<HotkeyDebugEvent[]>([]);
  const [debugFilters, setDebugFilters] = useState<DebugFilters>(() => loadBooleanRecord(DEBUG_FILTERS_STORAGE_KEY, defaultDebugFilters));
  const [debugLevelFilters, setDebugLevelFilters] = useState<DebugLevelFilters>(() => loadBooleanRecord(DEBUG_LEVEL_FILTERS_STORAGE_KEY, defaultDebugLevelFilters));
  const [debugSection, setDebugSection] = useState<DebugSection>('overview');
  const [navTechnicalRequest,setNavTechnicalRequest]=useState<{section:DebugSection;view?:string;revision:number}>();
  const [itemPrices, setItemPrices] = useState<ItemPricesResponse>({ revision: 0, updated_at: null, prices: [] });
  const [itemPricesStatus, setItemPricesStatus] = useState('');
  const [itemPricesLoadedServer, setItemPricesLoadedServer] = useState<string | null>(null);
  const itemPricesRequestRef = useRef(0);
  const itemPricesServerRef = useRef(activeServerId);
  itemPricesServerRef.current = activeServerId;
  const priceServerId=activeServerId ?? 'hitech';
  const importedPricesReady=itemPricesLoadedServer === (activeServerId ?? null);
  const {manualSnapshot,manualReady,manualSettled,acceptManual,effectiveIndex:itemPriceIndex,derivedIndex,manualIds,refreshManual}=useRecipePriceEstimates(priceServerId,itemPrices,importedPricesReady);
  const draftPricing=useMemo<DraftPricing>(()=>({priceIndex:itemPriceIndex,derivedIndex,
    state:!importedPricesReady||!manualSettled||itemPricesStatus.startsWith('Загружаю')?'loading':itemPriceIndex.rules.length||derivedIndex.size?'ready':'unavailable',
    partialSources:!manualReady||!itemPricesStatus.startsWith('Загружено правил:')
  }),[itemPriceIndex,derivedIndex,importedPricesReady,manualSettled,itemPricesStatus,manualReady]);
  const liveRecipeCost=useMemo(()=>calculateRecipeCost(matrix,recipe.recipe_type,itemPriceIndex,getValidOutputRaw(),recipe.output_amount??1,derivedIndex),[matrix,recipe.recipe_type,recipe.output_amount,outputRaw,itemPriceIndex,derivedIndex]);
  const [manualPriceRaw,setManualPriceRaw]=useState<string|null>(null);
  useEffect(()=>{setManualPriceRaw(null);},[priceServerId]);
  const replacementScanId = useRef(0);
  const [selectedReplacementMod, setSelectedReplacementMod] = useState<string>('');
  const [scannedReplacementItems, setScannedReplacementItems] = useState<Array<{ raw: string; display_name: string | null; icon_url: string | null; animated: boolean }>>([]);
  const [replacementMappings, setReplacementMappings] = useState<Record<string, string>>({});
  const [replacementLoading, setReplacementLoading] = useState<boolean>(false);
  const [replacementStatus, setReplacementStatus] = useState<string>('');
  const [customItems, setCustomItems] = useState<CustomItem[]>(() => loadLocalCustomItems(authUser.email));
  const [customItemsStatus, setCustomItemsStatus] = useState('');
  const [neiContextMenu, setNeiContextMenu] = useState<NeiContextMenuState | null>(null);
  const [touchItemInspection, setTouchItemInspection] = useState<TouchItemInspectionState | null>(null);
  const [oreDictGroups, setOreDictGroups] = useState<Record<string, string[]>>({});
  const [oreDictOverrides, setOreDictOverrides] = useState<Record<string, string | null>>(() => {
    try {
      const data = window.localStorage.getItem(OREDICT_OVERRIDES_STORAGE_KEY);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  });
  const [oreDictIconPriority, setOreDictIconPriority] = useState<Record<string, string>>(() => {
    try {
      const data = window.localStorage.getItem(OREDICT_ICON_PRIORITY_STORAGE_KEY);
      return data ? JSON.parse(data) : {};
    } catch {
      return {};
    }
  });
  const [neiFavorites, setNeiFavorites] = useState<NeiFavoritesProfile>(initialNeiFavorites);
  const [neiFavoritesStatus, setNeiFavoritesStatus] = useState(initialNeiFavoritesRef.current ? 'Обновляю избранное...' : '');
  const [newFavoriteTabName, setNewFavoriteTabName] = useState('');
  const [neiHiddenPatternsDraft, setNeiHiddenPatternsDraft] = useState('');
  const [taskRawLookup, setTaskRawLookup] = useState<Set<string>>(() => new Set());
  const [taskLookupStatus, setTaskLookupStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [taskPrefillItem, setTaskPrefillItem] = useState<RecipeTaskPrefillItem | null>(null);
  const [customItemForm, setCustomItemForm] = useState<CustomItemFormState | null>(null);
  const [customItemNbtRoot, setCustomItemNbtRoot] = useState<NbtCompoundNode>({ kind: 'compound', entries: [] });
  const [wildcardCycleTick, setWildcardCycleTick] = useState(0);
  const [adminUsers, setAdminUsers] = useState<AuthUser[]>([]);
  const [adminUsersStatus, setAdminUsersStatus] = useState('');
  const [accessControl, setAccessControl] = useState<AccessControlSettings>({ whitelist_enabled: false, whitelist_emails: [] });
  const [accessWhitelistDraft, setAccessWhitelistDraft] = useState('');
  const [accessStatus, setAccessStatus] = useState('');
  const [modIconStatus, setModIconStatus] = useState<ModIconAdminStatus | null>(null);
  const [modIconMessage, setModIconMessage] = useState('');
  const [itemPanelCsvMessage, setItemPanelCsvMessage] = useState('');
  const [itemPanelJsonMessage, setItemPanelJsonMessage] = useState('');
  const [itemCatalogSummary, setItemCatalogSummary] = useState<Record<string, unknown> | null>(null);
  const [oreDictUploading, setOreDictUploading] = useState(false);
  const [oreDictMessage, setOreDictMessage] = useState('');
  const [itemPanelCsvUploading, setItemPanelCsvUploading] = useState(false);
  const [itemPanelJsonUploading, setItemPanelJsonUploading] = useState(false);
  const [itemPanelMerging, setItemPanelMerging] = useState(false);
  const [modIconUploading, setModIconUploading] = useState(false);
  const [modIconGenerating, setModIconGenerating] = useState(false);
  const [modIconArchiveAction, setModIconArchiveAction] = useState('');
  const [isWipeUpdateOpen, setIsWipeUpdateOpen] = useState(false);
  const [itemCaseAliasReport, setItemCaseAliasReport] = useState<ItemCaseAliasReport | null>(null);
  const [itemCaseAliasStatus, setItemCaseAliasStatus] = useState('');
  const [itemCaseAliasGenerating, setItemCaseAliasGenerating] = useState(false);
  const [itemCaseAliasLogUploading, setItemCaseAliasLogUploading] = useState(false);
  const [manualAliasKey, setManualAliasKey] = useState('');
  const [manualAliasValue, setManualAliasValue] = useState('');
  const [manualAliasSaving, setManualAliasSaving] = useState(false);
  const [cloudFiles, setCloudFiles] = useState<ZsCloudFile[]>([]);
  const [cloudStatus, setCloudStatus] = useState('');
  const [cloudStorageUpdating, setCloudStorageUpdating] = useState(false);
  const [cloudContextMenu, setCloudContextMenu] = useState<CloudFileContextMenuState | null>(null);
  const [isRootBackupOpen, setIsRootBackupOpen] = useState(false);
  const [cloudBackups, setCloudBackups] = useState<ZsCloudBackup[]>([]);
  const [cloudBackupStatus, setCloudBackupStatus] = useState('');
  const [itemSearchIcons, setItemSearchIcons] = useState<Record<string, string | null>>(() => {
    try {
      const raw = window.localStorage.getItem(itemSearchIconCacheKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, string | null>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [modalScales, setModalScales] = useState<Record<ModalScaleKey, number>>(restoredDraft?.modalScales ?? { help: 1, layout: 1, craft: 1, nbtTree: 1.1 });
  const [activeScaleControl, setActiveScaleControl] = useState<ModalScaleKey | null>(null);

  const persistTimerRef = useRef<number | null>(null);
  const localDraftPersistTimerRef = useRef<number | null>(null);
  const lastLocalDraftHashRef = useRef(localDraftRef.current?.craftHash ?? '');
  const lastLocalDraftStorageKeyRef = useRef(localDraftStorageKeyCurrent);
  const autoParseTimerRef = useRef<number | null>(null);
  const settingsRetryTimerRef = useRef<number | null>(null);
  const neiFavoritesSaveTimerRef = useRef<number | null>(null);
  const neiFavoritesRef = useRef<NeiFavoritesProfile>(initialNeiFavorites);
  const latestUiPreferencesRef = useRef<UiPreferences>(defaultUiPreferences);
  const hasLocalUiChangesRef = useRef(false);
  const lastRequestedParseRef = useRef('');
  const texturePauseRef = useRef(false);
  const textureCancelRef = useRef(false);
  const iconRequestRef = useRef<Set<string>>(new Set());
  const itemSearchIconCacheKeyRef = useRef(itemSearchIconCacheKey);
  const neiListRef = useRef<HTMLDivElement | null>(null);
  const cursorPointRef = useRef({ x: 0, y: 0 });
  const heldCursorRef = useRef<HTMLDivElement | null>(null);
  const cursorFrameRef = useRef<number | null>(null);
  const hoveredItemRawRef = useRef<string | null>(null);
  const hotkeyDebugActiveRef = useRef(false);
  const hotkeyDebugCounterRef = useRef(0);

  const t = createTranslator(uiPreferences.language);
  const areAnimationsEnabled = uiPreferences.animations_enabled;
  const canEditRecipes = can(authUser, 'recipes:edit');
  const canCreateTemplates = can(authUser, 'templates:create');
  const canManageSettings = can(authUser, 'settings:manage');
  const canManageRoles = can(authUser, 'roles:manage');
  const canUseDebug = can(authUser, 'debug:manage');
  const canManageModIcons = can(authUser, 'mod-icons:manage');
  const canManagePrices = can(authUser, 'prices:manage');
  const canUseNeiFavorites = can(authUser, 'nei-favorites:manage');
  const canManageCloudFiles = can(authUser, 'files:manage');
  const canManageTasks = can(authUser, 'tasks:manage');
  const canUseAuctions = can(authUser,'auctions:edit');
  const canUseTechnicalPanel = can(authUser,'tab:technical');
  const canUseNicks=can(authUser,'tab:nicks');
  const canConfigureNicks=canManageNickSettings(authUser);
  useEffect(() => {
    if (!canManagePrices) return;
    const openPrices = () => { changeWorkspaceTab('technical'); setDebugSection('itemPrices'); };
    window.addEventListener('cubixrecipes:open-item-prices', openPrices);
    return () => window.removeEventListener('cubixrecipes:open-item-prices', openPrices);
  }, [canManagePrices, workspaceTab]);
  const canUseItemCaseAliases = canCreateTemplates || canEditRecipes || canManageModIcons;
  const canOpenSettings = canManageSettings || canUseNeiFavorites;
  const itemCaseAliases = itemCaseAliasReport?.itemAliases ?? EMPTY_ITEM_CASE_ALIASES;
  const isHotkeyDebugActive = canManageSettings && isHotkeyDebugEnabled;
  hotkeyDebugActiveRef.current = isHotkeyDebugActive;

  async function refreshItemPrices() {
    const requestId = ++itemPricesRequestRef.current;
    const serverAtRequest = activeServerId ?? null;
    setItemPricesStatus('Загружаю минимальные цены…');
    try {
      const next = await listMinimumItemPrices();
      if (requestId !== itemPricesRequestRef.current || (activeServerId ?? null) !== serverAtRequest) return;
      setItemPrices(next);
      setItemPricesLoadedServer(serverAtRequest);
      setItemPricesStatus(`Загружено правил: ${next.prices.length}`);
    } catch (error) {
      if (requestId !== itemPricesRequestRef.current || (activeServerId ?? null) !== serverAtRequest) return;
      setItemPrices({ revision: 0, updated_at: null, prices: [] });
      setItemPricesLoadedServer(serverAtRequest);
      setItemPricesStatus(error instanceof Error ? error.message : String(error));
    }
  }

  useEffect(() => {
    itemPricesRequestRef.current += 1;
    setItemPrices({ revision: 0, updated_at: null, prices: [] });
    setItemPricesLoadedServer(null);
    void refreshItemPrices();
    return () => { itemPricesRequestRef.current += 1; };
  }, [activeServerId]);
  const workspaceTabs = buildWorkspaceNavigation(uiPreferences.language, {
    canCreateTemplates,
    canEditRecipes,
    canManageCloudFiles,
    canManageTasks,
    canUseTechnicalPanel,
    canUseStaff: true,
    canUseNicks,
    canUseMachines: can(authUser,'tab:machines'),
    allowedTabs: authUser.permissions ? [...authUser.permissions.filter(p=>p.startsWith('tab:')).map(p=>p.slice(4)), ...(authUser.is_root_admin?['nicks']:[])] : undefined
  });

  // Keep the authorized workspace list for access, export and old saved routes.
  // Only the duplicate menu entry is hidden when the editor already has full drafts.
  const hideStandaloneDrafts=hasIntegratedDraftDuplicate(workspaceTabs,canCreateTemplates);
  const displayWorkspaceTabs=visibleWorkspaceNavigation(workspaceTabs,uiPreferences.language);
  const hasEditorTab=workspaceTabs.some(t=>t.id==='editor'),hasDraftTab=workspaceTabs.some(t=>t.id==='recipe');
  const canDownloadDrafts=hasDraftTab&&can(authUser,'files:download');
  const showCraftSubnav=hasEditorTab&&hasDraftTab&&!hideStandaloneDrafts&&(workspaceTab==='editor'||workspaceTab==='recipe');
  const displayedTab=displayedWorkspaceTab(workspaceTabs,workspaceTab);
  const technicalSections: TechnicalPanelSection[] = [
      {id:'access',label:'Доступ',description:'Пользователи и права',visible:canManageRoles},
      {id:'nickSettings',label:'Ники · подключение',description:'Источник и доступ к статистике',visible:canConfigureNicks},
      {id:'itemPrices',label:'Минимальные цены',description:'Импорт и изменения',visible:canManagePrices},
      {id:'mcp',label:'MCP для ИИ',description:'Ключи и подключение',visible:can(authUser,'mcp:use')&&canCreateTemplates},
      {id:'modIcons',label:'Каталог',description:'Импорт, атласы и модели, ID',visible:canManageModIcons},
      {id:'iconSettings',label:'Иконки',description:'Профили ПК и телефона',visible:canManageSettings},
      {id:'modReplacement',label:'Замена мода',description:'Массовая замена в файлах',visible:canEditRecipes},
      {id:'overview',label:'Диагностика',description:'Состояние и журнал',visible:true}
    ];
  const navigationEntries=buildNavigationSearch(displayWorkspaceTabs,technicalSections,{canOpenSettings,canManageSettings,canUseNeiFavorites,canUseDebug,isRoot:!!authUser.is_root_admin,integratedDrafts:hideStandaloneDrafts,standaloneDrafts:hasDraftTab&&!hideStandaloneDrafts},uiPreferences.language);
  function navigateGlobal(destination:NavigationDestination){
    // Re-check the current catalog: stale/search-selected destinations may
    // have lost permission between query render and click. This changes UI only.
    if(!navigationEntries.some(entry=>JSON.stringify(entry.destination)===JSON.stringify(destination)))return;
    if('settings'in destination){
      openLayoutSettings();setSettingsFocus(destination.control);return;
    }
    if(!workspaceTabs.some(t=>t.id===destination.tab))return;
    if(destination.tab==='editor'&&destination.view==='drafts'&&hideStandaloneDrafts){changeWorkspaceTab('recipe');return;}
    changeWorkspaceTab(destination.tab);
    if(destination.section&&technicalSections.some(s=>s.id===destination.section&&s.visible)){
      const section=destination.section;
      setDebugSection(section);
      if(section==='iconSettings'&&(destination.view==='desktop'||destination.view==='mobile'))setIconSettingsProfile(destination.view);
      setNavTechnicalRequest(previous=>({section,view:destination.view,revision:(previous?.revision||0)+1}));
      if(destination.action==='wipe'&&section==='modIcons'&&canManageModIcons)setIsWipeUpdateOpen(true);
    }
  }

  function logAppDebug(category: DebugCategory, message: string, details?: HotkeyDebugDetails, level: HotkeyDebugLevel = 'info') {
    if (!hotkeyDebugActiveRef.current) {
      return;
    }
    if (!debugFilters[category] || !debugLevelFilters[level]) {
      return;
    }
    const entry: HotkeyDebugEvent = {
      id: hotkeyDebugCounterRef.current + 1,
      timestamp: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      level,
      category,
      message,
      details
    };
    hotkeyDebugCounterRef.current = entry.id;
    setHotkeyDebugEvents((current) => [entry, ...current].slice(0, 80));
    console.info(`[CubixRecipes debug:${category}]`, message, details ?? {});
  }

  function logHotkeyDebug(message: string, details?: HotkeyDebugDetails, level: HotkeyDebugLevel = 'info') {
    logAppDebug('hotkeys', message, details, level);
  }

  function setHotkeyDebugEnabledForAdmin(enabled: boolean) {
    if (!canManageSettings) {
      return;
    }
    hotkeyDebugActiveRef.current = enabled;
    setIsHotkeyDebugEnabled(enabled);
    if (!enabled) {
      setHotkeyDebugEvents([]);
    }
    try {
      window.localStorage.setItem(HOTKEY_DEBUG_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Local debug preferences are best-effort only.
    }
  }

  function setIconSettingsEnabledForAdmin(enabled: boolean) {
    if (!canManageSettings) {
      return;
    }
    setIconSettingsEnabled(enabled);
    try {
      window.localStorage.setItem(ICON_SETTINGS_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // Local icon-settings preferences are best-effort only.
    }
  }

  function setSharedCraftDraftMode(enabled: boolean) {
    persistSharedCraftDraftEnabled(enabled);
    lastLocalDraftHashRef.current = '';
    setSharedCraftDraftEnabled(enabled);
    setSaveStatus(enabled ? 'Крафтовый стол общий для всех серверов' : 'Крафтовый стол сохраняется отдельно для сервера');
  }

  function toggleDebugFilter(category: DebugCategory, enabled: boolean) {
    if (!canManageSettings) return;
    setDebugFilters((current) => {
      const next = { ...current, [category]: enabled };
      persistBooleanRecord(DEBUG_FILTERS_STORAGE_KEY, next);
      return next;
    });
  }

  function toggleDebugLevel(level: HotkeyDebugLevel, enabled: boolean) {
    if (!canManageSettings) return;
    setDebugLevelFilters((current) => {
      const next = { ...current, [level]: enabled };
      persistBooleanRecord(DEBUG_LEVEL_FILTERS_STORAGE_KEY, next);
      return next;
    });
  }

  function updateHoveredItemRaw(next: string | null | ((current: string | null) => string | null)) {
    const previous = hoveredItemRawRef.current;
    const value = typeof next === 'function' ? next(hoveredItemRawRef.current) : next;
    if (value === previous) {
      return;
    }
    hoveredItemRawRef.current = value;
    setHoveredItemRaw(value);
    if (value) {
      logHotkeyDebug('hover set', { raw: value }, 'info');
    } else if (previous) {
      logHotkeyDebug('hover cleared', { previous }, 'info');
    }
  }

  function updateHoveredItemRawFast(next: string | null | ((current: string | null) => string | null)) {
    hoveredItemRawRef.current = typeof next === 'function' ? next(hoveredItemRawRef.current) : next;
  }

  function moveHeldCursor() {
    const cursor = heldCursorRef.current;
    if (!cursor) return;
    const point = cursorPointRef.current;
    cursor.style.transform = `translate3d(${point.x + 14}px, ${point.y + 14}px, 0)`;
  }

  async function refreshAdminUsers() {
    if (!canManageRoles) return;
    setAdminUsersStatus('Loading users...');
    try {
      const payload = await listUsers();
      setAdminUsers(payload.users);
      setAdminUsersStatus(`Users: ${payload.users.length}`);
    } catch (error) {
      setAdminUsersStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshAccessControl() {
    if (!authUser.is_root_admin) return;
    setAccessStatus('Загружаю whitelist...');
    try {
      const payload = await getAccessControlSettings();
      setAccessControl(payload);
      setAccessWhitelistDraft(payload.whitelist_emails.join('\n'));
      setAccessStatus(payload.whitelist_enabled ? 'Whitelist включен' : 'Whitelist выключен');
    } catch (error) {
      setAccessStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function saveAccessControl(nextEnabled = accessControl.whitelist_enabled) {
    if (!authUser.is_root_admin) return;
    const emails = accessWhitelistDraft.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
    setAccessStatus('Сохраняю whitelist...');
    try {
      const payload = await updateAccessControlSettings({ whitelist_enabled: nextEnabled, whitelist_emails: emails });
      setAccessControl(payload);
      setAccessWhitelistDraft(payload.whitelist_emails.join('\n'));
      setAccessStatus(payload.whitelist_enabled ? 'Whitelist включен' : 'Whitelist выключен');
    } catch (error) {
      setAccessStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshTaskRawLookup() {
    if (!canManageTasks) return new Set<string>();
    setTaskLookupStatus('loading');
    try {
      const board = await listRecipeTasks();
      const next = new Set<string>();
      board.tasks.forEach((task) => {
        if (task.itemRaw) next.add(task.itemRaw);
      });
      setTaskRawLookup(next);
      setTaskLookupStatus('ready');
      return next;
    } catch (error) {
      setTaskLookupStatus('error');
      return taskRawLookup;
    }
  }

  function rawHasTask(raw: string): boolean {
    if (taskRawLookup.has(raw)) return true;
    const targetKeys = new Set(recipeLookupKeysForRaw(raw));
    for (const taskRaw of taskRawLookup) {
      if (recipeLookupKeysForRaw(taskRaw).some((key) => targetKeys.has(key))) {
        return true;
      }
    }
    return false;
  }

  function buildTaskPayloadFromDefaultTemplate(raw: string): RecipeTaskPayload | null {
    const template = loadTaskDefaultTemplate();
    if (!template.enabled) return null;
    const itemRaw = applyItemCaseAlias(raw);
    const itemTitle = resolveCellTitle(itemRaw) || resolveCellTitle(raw) || itemRaw;
    return {
      itemRaw,
      itemTitle,
      title: applyTaskTextTemplate(template.titleTemplate, itemTitle, itemRaw) || itemTitle || itemRaw,
      description: applyTaskTextTemplate(template.descriptionTemplate, itemTitle, itemRaw),
      status: template.status,
      priority: template.priority,
      estimatedDays: template.deadlineDays,
      deadlineDate: taskTemplateDateInputValue(template.deadlineDays),
      assigneeEmail: template.assigneeEmail || authUser.email,
      helperEmails: taskTemplateEmails(template.helperEmailsText)
    };
  }

  async function handleNeiItemTemplateTask(raw: string) {
    const payload = buildTaskPayloadFromDefaultTemplate(raw);
    if (!payload) {
      setStatus('Включите шаблон задач в настройках вкладки "Задачи".');
      return;
    }
    try {
      const result = await createRecipeTask(payload);
      setTaskRawLookup((current) => new Set([...current, result.task.itemRaw]));
      setTaskLookupStatus('ready');
      setNeiContextMenu(null);
      setStatus(`Задача по шаблону создана: ${result.task.title}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    }
  }

  function applyItemPanelEntries(entries: ItemPanelEntry[], summary?: Record<string, unknown>, trustedMachineCatalog = false) {
    const fallbackToFirstMeta = getItemPanelFallbackToFirstMetaEnabled();
    const uniqueEntries = dedupeItemPanelEntries(entries);
    setItemPanelTranslations(buildItemPanelTranslationsFromEntries(uniqueEntries, fallbackToFirstMeta));
    setMachineCatalogScope(trustedMachineCatalog ? bootstrapCacheScope : null);
    if(trustedMachineCatalog)setMachineCatalogEntries(machineIdentityEntriesFromItemPanel(entries));
    const iconUpdates: Record<string, string> = {};
    uniqueEntries.forEach((entry) => {
      if (!entry.iconUrl) return;
      const raw = itemPanelRaw(entry);
      iconUpdates[raw] = entry.iconUrl;
      iconUpdates[buildItemRawValue(entry.key, entry.meta)] = entry.iconUrl;
    });
    if (Object.keys(iconUpdates).length > 0) {
      setItemSearchIcons((current) => ({ ...current, ...iconUpdates }));
    }
    if (summary) {
      setItemCatalogSummary(summary);
    }
    // Preserve all exact registry/NBT variants in the existing selected-server cache.
    // Generic item-panel views still deduplicate independently when hydrating.
    const cacheEntries=trustedMachineCatalog?entries:uniqueEntries;
    const cacheSummary=trustedMachineCatalog?{...summary,machine_identity_complete:true}:summary??null;
    try {
      window.localStorage.setItem(itemPanelCacheKey, JSON.stringify({ entries: cacheEntries, summary: cacheSummary }));
    } catch {
      // Cache persistence is best-effort.
    }
    if (summary?.catalog_fingerprint || uniqueEntries.length >= 100) {
      writeCachedItemPanelCatalog(bootstrapCacheScope, cacheEntries, cacheSummary);
    }
  }

  async function refreshItemCatalogTranslations(): Promise<Record<string, unknown>> {
    const payload = await getItemCatalog(activeServerId);
    const entries = payload.entries.map(itemCatalogEntryToPanelEntry);
    applyItemPanelEntries(entries, payload.summary, true);
    return payload.summary;
  }

  async function refreshModIconStatus() {
    if (!canManageModIcons) return;
    setModIconMessage('Загружаю статус иконок...');
    try {
      const payload = await getModIconAdminStatus();
      setModIconStatus(payload);
      setModIconManifest(payload.manifest);
      setMachineModIconScope(payload.manifest?itemAssetCacheScope:null);
      setModIconMessage(`Архивов: ${payload.archives.length}. Атласов: ${payload.manifest?.atlases.length ?? 0}.`);
    } catch (error) {
      setModIconMessage(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleModIconArchiveFiles(files: FileList | File[]) {
    if (!canManageModIcons) return;
    const file = Array.from(files)[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setModIconMessage('Можно загрузить только .zip архив.');
      return;
    }
    setModIconUploading(true);
    setModIconMessage(`Загружаю ${file.name}...`);
    try {
      const payload = await uploadModIconArchive(file, false);
      setModIconStatus(payload);
      setModIconManifest(payload.manifest);
      setMachineModIconScope(payload.manifest?itemAssetCacheScope:null);
      setModIconMessage(`Архив загружен: ${file.name}`);
    } catch (error) {
      if (error instanceof ApiConflictError) {
        const replace = window.confirm(`Архив ${file.name} уже есть. Заменить его?`);
        if (replace) {
          try {
            const payload = await uploadModIconArchive(file, true);
            setModIconStatus(payload);
            setModIconManifest(payload.manifest);
            setMachineModIconScope(payload.manifest?itemAssetCacheScope:null);
            setModIconMessage(`Архив заменён: ${file.name}`);
          } catch (replaceError) {
            setModIconMessage(replaceError instanceof Error ? replaceError.message : String(replaceError));
          }
        } else {
          setModIconMessage('Загрузка отменена: архив уже существует.');
        }
      } else {
        setModIconMessage(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setModIconUploading(false);
    }
  }

  function handleDownloadModIconArchive(filename: string) {
    if (!canManageModIcons) return;
    window.open(getModIconArchiveDownloadUrl(filename), '_blank', 'noopener,noreferrer');
  }

  async function handleCleanModIconArchive(filename: string) {
    if (!canManageModIcons || modIconArchiveAction) return;
    setModIconArchiveAction(`clean:${filename}`);
    setModIconMessage(`Очищаю ${filename}...`);
    try {
      const payload = await cleanModIconArchive(filename);
      setModIconStatus(payload.status);
      setModIconManifest(payload.status.manifest);
      setMachineModIconScope(payload.status.manifest?itemAssetCacheScope:null);
      setModIconMessage(payload.cleanup.removed
        ? `Из ${filename} удалено лишних файлов: ${payload.cleanup.removed}. Пересоберите атласы.`
        : `${filename}: лишних файлов не найдено.`);
    } catch (error) {
      setModIconMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setModIconArchiveAction('');
    }
  }

  async function handleDeleteModIconArchive(filename: string) {
    if (!canManageModIcons || modIconArchiveAction) return;
    const confirmed = window.confirm(`Удалить архив ${filename}?`);
    if (!confirmed) return;
    setModIconArchiveAction(`delete:${filename}`);
    setModIconMessage(`Удаляю ${filename}...`);
    try {
      const payload = await deleteModIconArchive(filename);
      setModIconStatus(payload);
      setModIconManifest(payload.manifest);
      setMachineModIconScope(payload.manifest?itemAssetCacheScope:null);
      setModIconMessage(`Архив удалён: ${filename}. Пересоберите атласы.`);
    } catch (error) {
      setModIconMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setModIconArchiveAction('');
    }
  }

  async function handleItemPanelCsvFiles(files: FileList | File[]) {
    if (!canManageModIcons) return;
    const file = Array.from(files)[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setItemPanelCsvMessage('Можно загрузить только itempanel.csv.');
      return;
    }
    setItemPanelCsvUploading(true);
    setItemPanelCsvMessage(`Загружаю ${file.name}...`);
    try {
      const payload = await uploadItemPanelCsv(file);
      setItemPanelAtlas(payload.atlas);
      setMachinePrimaryAtlasScope(itemAssetCacheScope);
      const summary = await refreshItemCatalogTranslations();
      setItemPanelCsvMessage(`CSV загружен. Строк: ${String(payload.scan.rows ?? 0)}, найдено иконок: ${String(payload.scan.matched ?? 0)}, каталог: ${String(summary.entries ?? 0)}.`);
    } catch (error) {
      setItemPanelCsvMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setItemPanelCsvUploading(false);
    }
  }

  async function handleItemPanelJsonFiles(files: FileList | File[]) {
    if (!canManageModIcons) return;
    const file = Array.from(files)[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setItemPanelJsonMessage('Можно загрузить только itempanel.json.');
      return;
    }
    setItemPanelJsonUploading(true);
    setItemPanelJsonMessage(`Загружаю ${file.name}...`);
    try {
      const payload = await uploadItemPanelJson(file);
      const summary = await refreshItemCatalogTranslations();
      setItemPanelJsonMessage(`JSON загружен. SNBT строк: ${String(payload.summary.uploaded_snbt_rows ?? summary.snbt_rows ?? 0)}. Для применения нажмите "Объединить файлы".`);
    } catch (error) {
      setItemPanelJsonMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setItemPanelJsonUploading(false);
    }
  }

  async function handleOreDictFile(files: FileList | File[]) {
    const file = Array.from(files)[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.txt')) {
      setOreDictMessage('Только oredict.txt поддерживается.');
      return;
    }
    setOreDictUploading(true);
    setOreDictMessage(`Загружаю ${file.name}...`);
    try {
      const text = await file.text();
      const payload = await uploadOreDictFile(text);
      setOreDictMessage(`Успех: ${payload.groups} групп, ${payload.reverse_keys} предметов.`);
      void getOreDictGroups().then(resp => {
        if (resp.available) setOreDictGroups(resp.groups);
      });
    } catch (error) {
      setOreDictMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOreDictUploading(false);
    }
  }

  async function handleMergeItemPanelFiles() {
    if (!canManageModIcons) return;
    setItemPanelMerging(true);
    setItemPanelJsonMessage('Объединяю itempanel.csv и itempanel.json...');
    try {
      const payload = await mergeItemPanelFiles();
      const catalogSummary = await refreshItemCatalogTranslations();
      const summary = payload.summary;
      const catalog = (summary.catalog && typeof summary.catalog === 'object') ? summary.catalog as Record<string, unknown> : catalogSummary;
      setItemPanelJsonMessage(`Файлы объединены. Строк: ${String(summary.merged_rows ?? 0)}, с NBT: ${String(summary.merged_nbt_rows ?? 0)}, каталог: ${String(catalog.entries ?? catalogSummary.entries ?? 0)}.`);
    } catch (error) {
      setItemPanelJsonMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setItemPanelMerging(false);
    }
  }

  async function handleGenerateModIconAtlases() {
    if (!canManageModIcons) return;
    setModIconGenerating(true);
    setModIconMessage('Генерирую атласы...');
    try {
      const manifest = await generateModIconAtlases();
      setModIconManifest(manifest);
      setMachineModIconScope(itemAssetCacheScope);
      void writeCachedModIconAtlas(itemAssetCacheScope, manifest, activeServerId);
      setModIconStatus((current) => ({
        archives: manifest.archives,
        manifest,
        rules: current?.rules ?? { acceptedArchive: '.zip', acceptedFiles: ['modid_x32.png', 'modid_x256.png'], maxAtlasSize: 4096 }
      }));
      setModIconMessage(`Готово: модов ${manifest.totalMods}, атласов ${manifest.atlases.length}.`);
    } catch (error) {
      setModIconMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setModIconGenerating(false);
    }
  }

  async function refreshItemCaseAliasReport(options?: { silent?: boolean }) {
    if (!canUseItemCaseAliases) return;
    if (!options?.silent) {
      setItemCaseAliasStatus('Загружаю отчет словаря...');
    }
    try {
      const report = await getItemCaseAliasReport();
      setItemCaseAliasReport(report);
      if (!options?.silent) {
        setItemCaseAliasStatus(report ? `Отчет: ${report.summary.uniqueItemKeys} ключей, не найдено ${report.summary.missingItemKeys}.` : 'Отчет еще не создан.');
      }
    } catch (error) {
      if (!options?.silent) {
        setItemCaseAliasStatus(error instanceof Error ? error.message : String(error));
      }
    }
  }

  async function handleGenerateItemCaseAliasReport() {
    if (!canManageModIcons) return;
    setItemCaseAliasGenerating(true);
    setItemCaseAliasStatus('Строю словарь регистра из файлов Облака...');
    try {
      const report = await generateItemCaseAliasReport();
      setItemCaseAliasReport(report);
      setItemCaseAliasStatus(`Готово: совпало ${report.summary.matchedItemKeys}, не найдено ${report.summary.missingItemKeys}, mixed-case ${report.summary.mixedCaseItemAliases}.`);
    } catch (error) {
      setItemCaseAliasStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setItemCaseAliasGenerating(false);
    }
  }

  async function handleItemCaseAliasLogFiles(files: FileList | File[]) {
    if (!canManageModIcons) return;
    const file = Array.from(files)[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.log')) {
      setItemCaseAliasStatus('Можно загрузить только fml-client-latest.log или другой .log файл.');
      return;
    }
    setItemCaseAliasLogUploading(true);
    setItemCaseAliasStatus(`Читаю FML log: ${file.name}...`);
    try {
      const report = await uploadItemCaseAliasFmlLog(file);
      setItemCaseAliasReport(report);
      const logSummary = report.fmlLogSummary;
      setItemCaseAliasStatus(logSummary
        ? `FML log разобран: строк ${logSummary.totalMatches}, block ${logSummary.blockMatches}, item ${logSummary.itemMatches}, alias ${logSummary.aliases}.`
        : 'FML log загружен, словарь обновлен.');
    } catch (error) {
      setItemCaseAliasStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setItemCaseAliasLogUploading(false);
    }
  }

  async function handleSaveManualItemCaseAlias() {
    if (!canManageModIcons) return;
    const lowerKey = manualAliasKey.trim();
    const original = manualAliasValue.trim();
    if (!lowerKey || !original) {
      setItemCaseAliasStatus('Заполни ключ и значение ручного алиаса.');
      return;
    }
    setManualAliasSaving(true);
    setItemCaseAliasStatus('Сохраняю ручной алиас...');
    try {
      const report = await saveManualItemCaseAlias(lowerKey, original);
      setItemCaseAliasReport(report);
      setManualAliasKey('');
      setManualAliasValue('');
      setItemCaseAliasStatus(`Ручной алиас сохранен. Всего в словаре: ${Object.keys(report.itemAliases).length}.`);
    } catch (error) {
      setItemCaseAliasStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setManualAliasSaving(false);
    }
  }

  async function refreshCloudFiles() {
    if (!canManageCloudFiles) return;
    setCloudStatus('Загружаю список .zs...');
    try {
      const payload = await listZsCloudFiles();
      setCloudFiles(payload.files);
      setCloudStatus(`Файлов: ${payload.files.length}`);
    } catch (error) {
      setCloudStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function switchCloudStorageToPersistentPath() {
    if (!canManageSettings || !settings) return;
    setCloudStorageUpdating(true);
    setCloudStatus(`Переключаю scripts_dir на ${PERSISTENT_SCRIPTS_DIR}...`);
    try {
      const updated = await updateProjectSettings({ ...settings, scripts_dir: PERSISTENT_SCRIPTS_DIR });
      setSettings(updated);
      setCloudStatus(`scripts_dir сохранен: ${updated.scripts_dir}`);
      await refreshCloudFiles();
    } catch (error) {
      setCloudStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setCloudStorageUpdating(false);
    }
  }

  function downloadBlobFile(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function downloadCloudFile(path: string) {
    setCloudContextMenu(null);
    try {
      const payload = await downloadZsCloudFile(path);
      const expectedFilename = path.split(/[\\/]/).pop()?.trim() || 'recipe.zs';
      const finalFilename = (payload.filename && payload.filename !== 'download.zs' ? payload.filename.trim() : expectedFilename) || 'recipe.zs';
      downloadBlobFile(finalFilename, payload.blob);
      setCloudStatus(`Файл скачан: ${finalFilename}`);
    } catch (error) {
      setCloudStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function renameCloudFile(path: string) {
    setCloudContextMenu(null);
    const currentName = path.split(/[\\/]/).pop() ?? 'recipe.zs';
    const newName = window.prompt('Новое имя .zs файла', currentName);
    if (!newName) return;
    setCloudStatus('Переименовываю файл...');
    try {
      const payload = await renameZsCloudFile(path, newName);
      setCloudFiles(payload.files);
      setCloudStatus(`Файл переименован: ${newName.toLowerCase().endsWith('.zs') ? newName : `${newName}.zs`}`);
      setCloudContextMenu(null);
    } catch (error) {
      setCloudStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function deleteCloudFile(path: string) {
    setCloudContextMenu(null);
    const name = path.split(/[\\/]/).pop() ?? path;
    if (!window.confirm(`Удалить ${name}? Секретный backup, если он есть, останется только у ROOT.`)) return;
    setCloudStatus('Удаляю файл...');
    try {
      const payload = await deleteZsCloudFile(path);
      setCloudFiles(payload.files);
      setCloudStatus(`Файл удалён: ${name}`);
      setCloudContextMenu(null);
    } catch (error) {
      setCloudStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshRootBackups() {
    if (!authUser.is_root_admin) return;
    setCloudBackupStatus('Открываю секретный backup...');
    try {
      const payload = await listZsCloudBackups();
      setCloudBackups(payload.backups);
      setCloudBackupStatus(`Backup файлов: ${payload.backups.length}`);
    } catch (error) {
      setCloudBackupStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function downloadRootBackup(backup: ZsCloudBackup) {
    try {
      const payload = await downloadZsCloudBackup(backup.id);
      downloadBlobFile(payload.filename, payload.blob);
      setCloudBackupStatus(`Backup скачан: ${payload.filename}`);
    } catch (error) {
      setCloudBackupStatus(error instanceof Error ? error.message : String(error));
    }
  }

  useEffect(() => {
    document.documentElement.dataset.theme = uiPreferences.theme_mode;
  }, [uiPreferences.theme_mode]);

  useEffect(() => {
    if (!isHotkeyDebugActive && hotkeyDebugEvents.length) {
      setHotkeyDebugEvents([]);
    }
  }, [isHotkeyDebugActive, hotkeyDebugEvents.length]);

  useEffect(() => {
    if (canManageRoles) void refreshAdminUsers();
    else {
      setAdminUsers([]);
      setAdminUsersStatus('');
    }
    if (authUser.is_root_admin) void refreshAccessControl();
    else {
      setAccessControl({ whitelist_enabled: false, whitelist_emails: [] });
      setAccessWhitelistDraft('');
      setAccessStatus('');
    }
  }, [canManageRoles, authUser.is_root_admin]);

  useEffect(() => {
    if (workspaceTab === 'technical' && canManageModIcons) {
      void refreshModIconStatus();
      void refreshItemCaseAliasReport();
    }
  }, [workspaceTab, canManageModIcons]);

  useEffect(() => {
    if (canUseItemCaseAliases) {
      void refreshItemCaseAliasReport({ silent: true });
    }
  }, [canUseItemCaseAliases]);

  useEffect(() => {
    if (workspaceTab === 'technical' && !canUseTechnicalPanel) {
      changeWorkspaceTab('editor');
    }
  }, [workspaceTab, canUseTechnicalPanel]);

  useEffect(() => {
    if (workspaceTab === 'auctions' && !can(authUser,'tab:auctions')) {
      changeWorkspaceTab('editor');
    }
  }, [workspaceTab, canUseAuctions]);

  useEffect(() => {
    if (workspaceTab === 'cloud' && canManageCloudFiles) {
      void refreshCloudFiles();
    } else {
      setCloudContextMenu(null);
      setIsRootBackupOpen(false);
    }
  }, [workspaceTab, canManageCloudFiles]);

  useEffect(() => {
    function handleRootBackupHotkey(event: KeyboardEvent) {
      if (!authUser.is_root_admin || workspaceTab !== 'cloud' || !event.ctrlKey || event.code !== 'KeyB') {
        return;
      }
      event.preventDefault();
      setIsRootBackupOpen((current) => {
        const next = !current;
        if (next) {
          void refreshRootBackups();
        }
        return next;
      });
    }
    window.addEventListener('keydown', handleRootBackupHotkey);
    return () => window.removeEventListener('keydown', handleRootBackupHotkey);
  }, [authUser.is_root_admin, workspaceTab]);

  useEffect(() => {
    if (!canCreateTemplates && !canEditRecipes) return;
    let cancelled = false;
    const generation = draftMutationRef.current;
    async function loadSharedRecipeDraftTemplates() {
      try {
        const payload = await listRecipeDraftTemplates(true);
        if (!cancelled) {
          if (!Array.isArray(payload.templates)) throw new Error('Invalid template list');
          if (draftMutationRef.current === generation) {
            const serverTemplates = normalizeRecipeDraftTemplates(payload.templates);
            // Do not discard unsynced local creations when cloud access returns.
            setRecipeDraftTemplates(current => {
              const local = current.filter(draft => draft.localOnly && draft.createdByEmail.trim().toLowerCase() === authUser.email.trim().toLowerCase());
              return [...local.filter(draft => !serverTemplates.some(remote => remote.id === draft.id)), ...serverTemplates].slice(0, RECIPE_DRAFT_MAX_TEMPLATES);
            });
          }
          setDraftSyncError('');
        }
      } catch (error) {
        logFrontendEvent({
          level: 'WARN',
          category: 'RECIPE_DRAFTS',
          message: 'Shared recipe draft templates unavailable; keeping current drafts',
          details: { error: error instanceof Error ? error.message : String(error) }
        });
        if (!cancelled) setDraftSyncError(error instanceof ApiAuthenticationError
          ? 'Сессия не подтверждена. Уже загруженные шаблоны остались на месте.'
          : 'Не удалось обновить шаблоны. Уже загруженные шаблоны остались на месте.');
      }
    }
    void loadSharedRecipeDraftTemplates();
    return () => { cancelled = true; };
  }, [authUser.email, activeServerId, canCreateTemplates, canEditRecipes, draftSyncAttempt]);

  useEffect(() => {
    if (canCreateTemplates || canEditRecipes) persistRecipeDraftTemplates(authUser, activeServerId, storedRecipeDraftTemplates);
  }, [authUser.email, authUser.id, authUser.role, authUser.is_root_admin, activeServerId, canCreateTemplates, canEditRecipes, storedRecipeDraftTemplates]);

  useEffect(() => {
    if (!canCreateTemplates && !canEditRecipes) {
      return undefined;
    }
    let cancelled = false;
    async function loadRecipeDraftPreferences() {
      try {
        const preferences = await getRecipeDraftPreferences();
        if (!cancelled) {
          setDraftItemSortMode(preferences.sortMode);
          setDraftItemGroupMode(preferences.groupMode);
          persistLocalRecipeDraftPreferences(authUser.email, preferences);
        }
      } catch (error) {
        logFrontendEvent({
          level: 'WARN',
          category: 'RECIPE_DRAFTS',
          message: 'Recipe draft preferences unavailable; using local preference',
          details: { error: error instanceof Error ? error.message : String(error) }
        });
      }
    }
    void loadRecipeDraftPreferences();
    return () => {
      cancelled = true;
    };
  }, [authUser.email, canCreateTemplates, canEditRecipes]);

  function updateRecipeDraftPreferences(next: Partial<RecipeDraftPreferences>) {
    const preferences: RecipeDraftPreferences = {
      sortMode: next.sortMode ?? draftItemSortMode,
      groupMode: next.groupMode ?? draftItemGroupMode
    };
    setDraftItemSortMode(preferences.sortMode);
    setDraftItemGroupMode(preferences.groupMode);
    persistLocalRecipeDraftPreferences(authUser.email, preferences);
    setDraftPreferencesStatus('Сохраняю настройки…');
    void saveRecipeDraftPreferences(preferences)
      .then(() => setDraftPreferencesStatus(''))
      .catch(() => setDraftPreferencesStatus('Сохранено локально'));
  }

  useEffect(() => {
    let cancelled = false;
    async function loadCustomItems() {
      try {
        const payload = await listCustomItems();
        if (!cancelled) {
          const backendItems = payload.items.map((item) => ({ ...item, storage: 'backend' as const }));
          setCustomItems((current) => {
            const localItems = current.filter((item) => item.storage === 'local');
            return [...localItems, ...backendItems];
          });
          setCustomItemsStatus(`Предметов: ${loadLocalCustomItems(authUser.email).length + backendItems.length}`);
        }
      } catch (error) {
        if (!cancelled) {
          setCustomItemsStatus(error instanceof Error ? error.message : String(error));
        }
      }
    }
    void loadCustomItems();
    return () => {
      cancelled = true;
    };
  }, [authUser.email]);

  useEffect(() => {
    if (canManageTasks) {
      void refreshTaskRawLookup();
    }
  }, [canManageTasks]);

  useEffect(() => {
    if (canManageTasks && neiContextMenu?.raw) {
      void refreshTaskRawLookup();
    }
  }, [canManageTasks, neiContextMenu?.raw]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setWildcardCycleTick((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if(workspaceTab==='recipe'&&hideStandaloneDrafts){changeWorkspaceTab('recipe');return;}
    if (!workspaceTabs.some((tab) => tab.id === workspaceTab)) {
      if(workspaceTabs.length)changeWorkspaceTab(workspaceTabs[0].id);
    }
  }, [workspaceTab, workspaceTabs.map(t=>t.id).join(','),hideStandaloneDrafts]);

  // Compatibility for explicitly saved old ?workspace=recipe / drafts links.
  // Initial route selection was handled above; popstate handles revisiting an
  // older URL. Never create access to a tab that the account doesn't have.
  useEffect(()=>{
    const handleLegacyDraftRoute=(activate:boolean)=>{
      if(!readLegacyDraftRoute(window.location.search))return;
      if(activate&&workspaceTabs.some(t=>t.id==='recipe')&&!bestiaryRoute)changeWorkspaceTab('recipe');
      const url=new URL(window.location.href);url.searchParams.delete('workspace');
      window.history.replaceState(window.history.state,'',url.toString());
    };
    handleLegacyDraftRoute(false);
    const onPop=()=>handleLegacyDraftRoute(true);window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[workspaceTabs.map(t=>t.id).join(','),hideStandaloneDrafts,workspaceTab,bestiaryRoute]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      cursorPointRef.current = { x: event.clientX, y: event.clientY };
      if (!heldCursorRef.current || cursorFrameRef.current !== null) {
        return;
      }
      cursorFrameRef.current = window.requestAnimationFrame(() => {
        cursorFrameRef.current = null;
        moveHeldCursor();
      });
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (cursorFrameRef.current !== null) {
        window.cancelAnimationFrame(cursorFrameRef.current);
        cursorFrameRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const list = neiListRef.current;
    if (!list) return;

    const findItemElement = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return null;
      return target.closest<HTMLElement>('[data-item-raw]');
    };
    const findItemRaw = (target: EventTarget | null) => {
      return findItemElement(target)?.dataset.itemRaw ?? null;
    };
    const setFromTarget = (target: EventTarget | null) => {
      updateHoveredItemRawFast(findItemRaw(target));
    };
    const clearFromTarget = (target: EventTarget | null, relatedTarget: EventTarget | null) => {
      const item = findItemElement(target);
      const raw = item?.dataset.itemRaw ?? null;
      if (!raw) return;
      if (relatedTarget instanceof Element && item?.contains(relatedTarget)) {
        return;
      }
      updateHoveredItemRawFast((current) => (current === raw ? null : current));
    };
    const handlePointerOver = (event: PointerEvent) => setFromTarget(event.target);
    const handlePointerOut = (event: PointerEvent) => clearFromTarget(event.target, event.relatedTarget);
    const handleMouseOver = (event: MouseEvent) => setFromTarget(event.target);
    const handleMouseOut = (event: MouseEvent) => clearFromTarget(event.target, event.relatedTarget);
    const handleFocusIn = (event: FocusEvent) => setFromTarget(event.target);
    const handleFocusOut = (event: FocusEvent) => clearFromTarget(event.target, event.relatedTarget);

    list.addEventListener('pointerover', handlePointerOver, { passive: true });
    list.addEventListener('pointerout', handlePointerOut, { passive: true });
    list.addEventListener('mouseover', handleMouseOver, { passive: true });
    list.addEventListener('mouseout', handleMouseOut, { passive: true });
    list.addEventListener('focusin', handleFocusIn);
    list.addEventListener('focusout', handleFocusOut);
    return () => {
      list.removeEventListener('pointerover', handlePointerOver);
      list.removeEventListener('pointerout', handlePointerOut);
      list.removeEventListener('mouseover', handleMouseOver);
      list.removeEventListener('mouseout', handleMouseOut);
      list.removeEventListener('focusin', handleFocusIn);
      list.removeEventListener('focusout', handleFocusOut);
    };
  }, [workspaceTab, debugSection]);

  useEffect(() => {
    const element = neiListRef.current;
    if (!element) return undefined;

    const updateColumnCount = () => {
      const columns = window.getComputedStyle(element).gridTemplateColumns
        .split(' ')
        .filter((part) => part && part !== 'none').length;
      setNeiColumnCount((current) => {
        const next = Math.max(1, columns || NEI_FALLBACK_COLUMNS);
        return current === next ? current : next;
      });
    };

    updateColumnCount();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateColumnCount);
      observer.observe(element);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateColumnCount);
    return () => window.removeEventListener('resize', updateColumnCount);
  }, [workspaceTab, debugSection]);

  useEffect(() => {
    if (heldItemRaw) {
      moveHeldCursor();
    }
  }, [heldItemRaw]);

  useEffect(() => {
    const closeDetailsOnOutsidePointer = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      document.querySelectorAll<HTMLDetailsElement>('details[data-close-on-select][open]').forEach((details) => {
        if (!target || !details.contains(target)) {
          details.open = false;
        }
      });
    };
    const closeDetailsAfterAction = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;
      const action = target?.closest('button, a, [role="menuitem"]');
      if (!action || action.closest('[data-keep-menu-open]')) {
        return;
      }
      const details = action.closest<HTMLDetailsElement>('details[data-close-on-select]');
      if (!details) {
        return;
      }
      window.setTimeout(() => {
        details.open = false;
      }, 0);
    };

    document.addEventListener('pointerdown', closeDetailsOnOutsidePointer);
    document.addEventListener('click', closeDetailsAfterAction);
    return () => {
      document.removeEventListener('pointerdown', closeDetailsOnOutsidePointer);
      document.removeEventListener('click', closeDetailsAfterAction);
    };
  }, []);

  useEffect(() => {
    const closeMobileWorkspacePortals = () => {
      setNeiContextMenu(null);
      setTouchItemInspection(null);
      setDraftTemplateContextMenu(null);
      setCloudContextMenu(null);
      updateHoveredItemRaw(null);
    };
    window.addEventListener('cubixrecipes:mobile-surface-change', closeMobileWorkspacePortals);
    return () => window.removeEventListener('cubixrecipes:mobile-surface-change', closeMobileWorkspacePortals);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (savePresetsOpen || isLayoutSettingsOpen || isCraftEditorOpen || isNbtEditorOpen || isLocalSaveModalOpen || isCloudSaveModalOpen || isSaveConflictModalOpen || Boolean(cloudUploadConflict) || Boolean(recipeUsesModal) || Boolean(similarRecipes)) {
          return;
        }
        cancelHeldItem('escape');
        setTouchItemInspection(null);
        setNeiContextMenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cloudUploadConflict, savePresetsOpen, isCloudSaveModalOpen, isCraftEditorOpen, isLayoutSettingsOpen, isLocalSaveModalOpen, isNbtEditorOpen, isSaveConflictModalOpen, recipeUsesModal, similarRecipes]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const action = canUseNeiFavorites && favoriteHotkeyMatches(event, neiFavoritesRef.current.favoriteHotkey)
        ? 'favorite'
        : recipeHotkeyAction(event);
      if (!action) {
        return;
      }
      if (event.repeat) {
        logHotkeyDebug('keydown ignored: repeat', { key: event.key, code: event.code }, 'warning');
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const inspection = inspectActiveItemRaw();
      const raw = action === 'favorite' && inspection.source === 'held' ? null : inspection.raw;
      logHotkeyDebug('keydown captured', {
        action,
        key: event.key,
        code: event.code,
        raw,
        source: inspection.source,
        activeElement: describeElement(target),
        pointElement: inspection.pointElement,
        itemElement: inspection.itemElement,
        hoveredRef: inspection.hoveredRef,
        hoveredState: inspection.hoveredState,
        domRaw: inspection.domRaw,
        heldRaw: inspection.heldRaw,
        cursor: inspection.cursor
      });
      if (!raw) {
        logHotkeyDebug('keydown stopped: no active item raw', {
          action,
          key: event.key,
          code: event.code,
          activeElement: describeElement(target),
          pointElement: inspection.pointElement,
          cursor: inspection.cursor
        }, 'warning');
        return;
      }
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
        const pointTarget = typeof document.elementFromPoint === 'function'
          ? document.elementFromPoint(cursorPointRef.current.x, cursorPointRef.current.y)
          : null;
        if (!pointTarget?.closest('[data-item-raw]') && !hoveredItemRawRef.current) {
          logHotkeyDebug('keydown stopped: focus is editable and cursor is not over item', {
            action,
            key: event.key,
            code: event.code,
            raw,
            activeElement: describeElement(target),
            pointElement: describeElement(pointTarget)
          }, 'warning');
          return;
        }
        logHotkeyDebug('editable focus allowed because item is hovered', {
          action,
          raw,
          pointElement: describeElement(pointTarget),
          hoveredRef: hoveredItemRawRef.current
        });
      }
      event.preventDefault();
      logHotkeyDebug('hotkey accepted', { action, raw, source: inspection.source }, 'success');
      if (action === 'favorite') {
        toggleNeiFavorite(raw);
      } else if (action === 'recipe') {
        void openRecipeForItem(raw);
      } else {
        void openRecipeUsesForItem(raw);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hoveredItemRaw, heldItemRaw, recipeAvailability, serverRecipeAvailability, recipeDraftTemplates, uploadedDrafts, canUseNeiFavorites]);

  const ordinaryGridSize = ordinaryDisplaySize(matrix, recipe.recipe_type);
  const visibleGridSize = ordinaryGridSize ?? matrix.length;
  const summary = matrix.length === 18 ? '6 × 3×3' : ordinaryGridSize ? `${ordinaryGridSize}x${ordinaryGridSize}` : `${matrix.length}x${matrix[0]?.length ?? 0}`;
  const recipeCraftMode = craftModeFromRecipeType(recipe.recipe_type);
  const recipeBindingMode: RecipeBindingMode = recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type) || strictBinding ? 'strict' : 'soft';
  const structuredCraftRaw = useMemo(
    () => applyItemCaseAliasesToRaw(buildStructuredItemRaw(itemModDraft, itemNameDraft, itemMetaDraft, nbtRootDraft), itemCaseAliases),
    [itemModDraft, itemNameDraft, itemMetaDraft, nbtRootDraft, itemCaseAliases]
  );
  const outputDisplayNameFromResolver = recipe.output_resolution?.display_name;
  const customItemEntries = useMemo(() => customItems.map(customItemToEntry), [customItems]);
  const neiCatalogEntries = useMemo(() => [...itemPanelTranslations.entries, ...customItemEntries], [customItemEntries, itemPanelTranslations.entries]);
  const itemPanelEntryByRaw = useMemo(() => {
    const byRaw = new Map<string, ItemPanelEntry>();
    neiCatalogEntries.forEach((entry) => {
      const raw = itemPanelRaw(entry);
      byRaw.set(raw, entry);
      byRaw.set(itemRawLookupIdentity(raw), entry);
    });
    return byRaw;
  }, [neiCatalogEntries]);
  const filledCells = useMemo(() => matrix.flat().filter((cell) => cell && cell !== 'null').length, [matrix]);
  const nullCells = ordinaryGridSize ? ordinaryGridSize * ordinaryGridSize - filledCells : matrix.flat().filter((cell) => !cell || cell === 'null').length;
  const unresolvedCells = useMemo(() => matrix.flat().filter((cell) => cell && !String(cell).startsWith('<')).length, [matrix]);
  const iconsResolved = recipe.output_resolution?.icon_url ? 1 : 0;
  const iconTotal = filledCells + (outputRaw ? 1 : 0);
  const inputStatusTone = !backendAvailable || lastApiStatus === t('values.error') || status.includes('Ошибка') || status.includes('Backend unavailable') ? 'warning' : status === t('status.loaded') ? 'success' : 'default';

  useEffect(() => {
    if (isHotkeyDebugActive) {
      logAppDebug('ui', 'debug enabled', {
        categories: Object.entries(debugFilters).filter(([, enabled]) => enabled).map(([category]) => category).join(','),
        levels: Object.entries(debugLevelFilters).filter(([, enabled]) => enabled).map(([level]) => level).join(',')
      }, 'success');
    }
  }, [isHotkeyDebugActive]);

  useEffect(() => {
    logAppDebug('ui', 'workspace changed', { tab: workspaceTab }, 'info');
  }, [workspaceTab]);

  useEffect(() => {
    logAppDebug('ui', 'held item changed', { raw: heldItemRaw ?? 'none' }, heldItemRaw ? 'info' : 'success');
  }, [heldItemRaw]);

  useEffect(() => {
    logAppDebug('recipe', 'recipe state changed', {
      output: outputRaw,
      type: recipe.recipe_type,
      size: summary,
      filled: filledCells,
      empty: nullCells
    }, unresolvedCells ? 'warning' : 'info');
  }, [filledCells, nullCells, outputRaw, recipe.recipe_type, summary, unresolvedCells]);

  useEffect(() => {
    logAppDebug('api', 'api status changed', { status: lastApiStatus, parse: lastParseResult, backend: backendAvailable }, backendAvailable ? 'info' : 'warning');
  }, [backendAvailable, lastApiStatus, lastParseResult]);

  useEffect(() => {
    logAppDebug('storage', 'texture loader changed', { state: textureLoadState, status: textureLoadStatus || 'idle' }, textureLoadState === 'running' ? 'info' : 'success');
  }, [textureLoadState, textureLoadStatus]);

  useEffect(() => {
    if (cloudStatus) {
      logAppDebug('storage', 'cloud status changed', { status: cloudStatus }, cloudStatus.includes('Ошибка') || cloudStatus.toLowerCase().includes('error') ? 'error' : 'info');
    }
  }, [cloudStatus]);

  const matrixWithResolution = useMemo(() => {
    const resolutionByRaw = new Map<string, RecipeView['matrix'][number][number]['resolution']>();
    recipe.matrix.forEach((row) => row.forEach((cell) => {
      const raw = cell.raw;
      if (!raw || resolutionByRaw.has(raw)) return;
      if (cell.resolution?.icon_url) {
        resolutionByRaw.set(raw, cell.resolution);
      }
    }));

    return matrix.map((row, rowIndex) => row.map((cell, colIndex) => {
      const parsedCell = recipe.matrix[rowIndex]?.[colIndex];
      const directResolution = parsedCell?.raw === cell ? (parsedCell?.resolution ?? null) : null;
      const cachedIconUrl = typeof cell === 'string' ? getCachedItemIconUrl(cell) : null;
      const fallbackResolution = typeof cell === 'string' ? (resolutionByRaw.get(cell) ?? (cachedIconUrl ? { item_raw: cell, icon_url: cachedIconUrl, display_name: resolveCellTitle(cell), strategy: 'itempanel_cache' } : null)) : null;
      return {
        raw: cell,
        resolution: directResolution ?? fallbackResolution
      };
    }));
  }, [matrix, recipe.matrix, itemSearchIcons, itemPanelTranslations, customItems]);
  const displayMatrixWithResolution = useMemo(() => padOrdinaryDisplay(matrixWithResolution,recipe.recipe_type,()=>({raw:null,resolution:null})), [matrixWithResolution, recipe.recipe_type]);

  useEffect(() => {
    if (!isCraftEditorOpen || craftSourceMode !== 'structured') {
      return;
    }
    setCraftSourceDraft(structuredCraftRaw);
  }, [isCraftEditorOpen, craftSourceMode, structuredCraftRaw]);

  function patchModalScale(key: ModalScaleKey, nextScale: number) {
    setModalScales((current) => ({ ...current, [key]: clamp(nextScale, 0.8, 1.5) }));
  }

  function getModalScaleStyle(key: ModalScaleKey): CSSProperties {
    return { '--modal-scale': modalScales[key] } as CSSProperties;
  }

  function getAppShellStyle(): CSSProperties {
    return {
      '--ui-scale': uiPreferences.ui_scale,
      ...iconSurfaceStyle
    } as CSSProperties;
  }

  useEffect(() => {
    let cancelled = false;

    async function loadProjectSettings() {
      try {
        const nextSettings = await getProjectSettings();
        if (cancelled) {
          return;
        }
        setSettings(nextSettings);
        setBackendAvailable(true);
        const normalized = normalizeUiPreferences(nextSettings);
        if (!hasLocalUiChangesRef.current) {
          latestUiPreferencesRef.current = normalized;
          setUiPreferences(normalized);
        }
        setStatus((current) => current === 'Не удалось загрузить UI-настройки, используются значения по умолчанию.' ? 'Подключение к backend восстановлено, UI-настройки загружены.' : current);
        if (settingsRetryTimerRef.current !== null) {
          window.clearTimeout(settingsRetryTimerRef.current);
          settingsRetryTimerRef.current = null;
        }
      } catch {
        if (cancelled) {
          return;
        }
        setBackendAvailable(false);
        setStatus('Не удалось загрузить UI-настройки, используются значения по умолчанию.');
        if (settingsRetryTimerRef.current === null) {
          settingsRetryTimerRef.current = window.setTimeout(() => {
            settingsRetryTimerRef.current = null;
            void loadProjectSettings();
          }, 2000);
        }
      }
    }

    void loadProjectSettings();

    return () => {
      cancelled = true;
      if (settingsRetryTimerRef.current !== null) {
        window.clearTimeout(settingsRetryTimerRef.current);
        settingsRetryTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!canUseNeiFavorites) {
      neiFavoritesRef.current = defaultNeiFavoritesProfile;
      setNeiFavorites(defaultNeiFavoritesProfile);
      setNeiHiddenPatternsDraft('');
      setNeiFavoritesStatus('');
      return () => {
        cancelled = true;
      };
    }

    async function loadFavorites() {
      let remoteApplied = false;
      let expectedProfile = neiFavoritesRef.current;
      const hasLocalCachedProfile = Boolean(initialNeiFavoritesRef.current);
      setNeiFavoritesStatus(hasLocalCachedProfile ? 'Обновляю избранное...' : 'Загружаю избранное...');
      void hydrateCachedNeiFavorites(bootstrapCacheScope).then((cachedProfile) => {
        if (cancelled || remoteApplied || !cachedProfile || neiFavoritesRef.current !== expectedProfile) return;
        const normalizedCached = normalizeNeiFavoritesProfile(cachedProfile);
        expectedProfile = normalizedCached;
        neiFavoritesRef.current = normalizedCached;
        setNeiFavorites(normalizedCached);
        setNeiHiddenPatternsDraft(normalizedCached.hiddenPatterns.join('\n'));
        setNeiFavoritesStatus('Обновляю избранное...');
      });
      try {
        const profile = normalizeNeiFavoritesProfile(await getNeiFavorites());
        remoteApplied = true;
        if (cancelled || neiFavoritesRef.current !== expectedProfile) return;
        neiFavoritesRef.current = profile;
        setNeiFavorites(profile);
        setNeiHiddenPatternsDraft(profile.hiddenPatterns.join('\n'));
        writeCachedNeiFavorites(bootstrapCacheScope, profile);
        // A successful background refresh should not occupy a permanent row
        // in the compact mobile favorites panel.
        setNeiFavoritesStatus('');
      } catch (error) {
        if (cancelled) return;
        setNeiFavoritesStatus(hasLocalCachedProfile ? 'Не удалось обновить: используется кеш' : error instanceof Error ? error.message : String(error));
      }
    }

    void loadFavorites();
    return () => {
      cancelled = true;
    };
  }, [authUser.email, bootstrapCacheScope, canUseNeiFavorites]);

  useEffect(() => () => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    if (localDraftPersistTimerRef.current !== null) {
      window.clearTimeout(localDraftPersistTimerRef.current);
    }
    if (autoParseTimerRef.current !== null) {
      window.clearTimeout(autoParseTimerRef.current);
    }
    if (settingsRetryTimerRef.current !== null) {
      window.clearTimeout(settingsRetryTimerRef.current);
    }
    if (neiFavoritesSaveTimerRef.current !== null) {
      window.clearTimeout(neiFavoritesSaveTimerRef.current);
    }
  }, []);

  useEffect(() => {
    const draftState: LocalDraftState = {
      input,
      matrix,
      recipe,
      outputRaw,
      strictBinding,
      metaMode,
      workspaceTab,
      itemSearchQuery,
      neiSearchQuery,
      neiPage,
      selectedTextureMods,
      craftEditorTarget,
      craftSourceDraft,
      itemModDraft,
      itemNameDraft,
      itemMetaDraft,
      nbtRootDraft,
      collapsedNbtPaths,
      uploadedDrafts: normalizeUploadedDrafts(uploadedDrafts),
      selectedDraftId,
      recipeBackHistory: recipeBackHistory.slice(-LOCAL_DRAFT_MAX_HISTORY),
      recipeForwardHistory: recipeForwardHistory.slice(0, LOCAL_DRAFT_MAX_HISTORY),
      modalScales
    };
    const craftHash = hashLocalDraftState(draftState);
    if (craftHash === lastLocalDraftHashRef.current && localDraftStorageKeyCurrent === lastLocalDraftStorageKeyRef.current) {
      return undefined;
    }

    if (localDraftPersistTimerRef.current !== null) {
      window.clearTimeout(localDraftPersistTimerRef.current);
    }
    const persistNow = (): boolean => {
      if(localDraftPersistTimerRef.current!==null){window.clearTimeout(localDraftPersistTimerRef.current);localDraftPersistTimerRef.current=null;}
      if(lastLocalDraftHashRef.current===craftHash&&lastLocalDraftStorageKeyRef.current===localDraftStorageKeyCurrent)return true;
      const userHash = localDraftUserHash(authUser.email);
      const payload: LocalDraftPayload = {
        schemaVersion: LOCAL_DRAFT_SCHEMA_VERSION,
        userHash,
        craftHash,
        savedAt: Date.now(),
        state: draftState
      };
      try {
        window.localStorage.setItem(localDraftStorageKeyCurrent, JSON.stringify(payload));
        lastLocalDraftHashRef.current = craftHash;
        lastLocalDraftStorageKeyRef.current = localDraftStorageKeyCurrent;
        return true;
      } catch (error) {
        logFrontendEvent({
          level: 'WARN',
          category: 'LOCAL_DRAFT',
          message: 'Local draft autosave failed',
          details: { error: error instanceof Error ? error.message : String(error) }
        });
        return false;
      }
    };
    localDraftPersistTimerRef.current = window.setTimeout(persistNow,LOCAL_DRAFT_SAVE_DELAY_MS);
    const flush=(event:Event)=>{if(!persistNow())event.preventDefault();};
    const pageHide=()=>{persistNow();};
    window.addEventListener(RECOVERY_FLUSH_EVENT,flush);
    window.addEventListener('pagehide',pageHide);
    window.addEventListener('beforeunload',pageHide);
    return () => {
      if (localDraftPersistTimerRef.current !== null) {
        window.clearTimeout(localDraftPersistTimerRef.current);
        localDraftPersistTimerRef.current=null;
      }
      window.removeEventListener(RECOVERY_FLUSH_EVENT,flush);
      window.removeEventListener('pagehide',pageHide);
      window.removeEventListener('beforeunload',pageHide);
    };
  }, [
    authUser.email,
    localDraftStorageKeyCurrent,
    input,
    matrix,
    recipe,
    outputRaw,
    strictBinding,
    metaMode,
    workspaceTab,
    itemSearchQuery,
    neiSearchQuery,
    neiPage,
    selectedTextureMods,
    craftEditorTarget,
    craftSourceDraft,
    itemModDraft,
    itemNameDraft,
    itemMetaDraft,
    nbtRootDraft,
    collapsedNbtPaths,
    uploadedDrafts,
    selectedDraftId,
    recipeBackHistory,
    recipeForwardHistory,
    modalScales
  ]);

  useEffect(() => {
    lastLocalDraftHashRef.current = '';
  }, [localDraftStorageKeyCurrent]);

  useEffect(() => {
    persistCustomRemoveTemplates(customRemoveTemplates);
  }, [customRemoveTemplates]);

  useEffect(() => {
    persistRemoveTemplateSelection(removeTemplateSelection);
  }, [removeTemplateSelection]);

  useEffect(() => {
    try {
      window.localStorage.setItem(OREDICT_OVERRIDES_STORAGE_KEY, JSON.stringify(oreDictOverrides));
    } catch {
      // Ignored
    }
  }, [oreDictOverrides]);

  useEffect(() => {
    try {
      window.localStorage.setItem(OREDICT_ICON_PRIORITY_STORAGE_KEY, JSON.stringify(oreDictIconPriority));
    } catch {
      // Ignored
    }
  }, [oreDictIconPriority]);

  useEffect(() => {
    let cancelled = false;
    const loadAtlasV2Index = async () => {
      try {
        const index = await getAtlasV2Index(activeServerId);
        if (!cancelled) {setAtlasV2Index(index?.revision ? index : null);setMachineAtlasV2Scope(index?.revision ? itemAssetCacheScope : null);}
      } catch {
        if (!cancelled) {setAtlasV2Index(null);setMachineAtlasV2Scope(null);}
      }
    };
    setAtlasV2Index(null);
    setMachineAtlasV2Scope(null);
    void loadAtlasV2Index();
    const retryTimer = window.setTimeout(loadAtlasV2Index, 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [activeServerId]);

  useEffect(() => {
    let cancelled = false;
    async function loadItemPanelTranslations() {
      const fallbackToFirstMeta = getItemPanelFallbackToFirstMetaEnabled();
      let cachedEntriesLoaded = false;
      let cachedEntryCount = 0;
      let remoteCatalogApplied = false;
      let cachedCatalogFingerprint: string | null = null;
      let cachedIdentityComplete=false;
      let cachedExactEntries:ItemPanelEntry[]=[];
      try {
        const cached = window.localStorage.getItem(itemPanelCacheKey);
        if (cached) {
          const parsed = JSON.parse(cached) as { entries?: ItemPanelEntry[]; summary?: Record<string, unknown> | null };
          cachedCatalogFingerprint = typeof parsed.summary?.catalog_fingerprint === 'string'
            ? parsed.summary.catalog_fingerprint
            : null;
          if (!cancelled && Array.isArray(parsed.entries) && parsed.entries.length) {
            cachedEntriesLoaded = true;
            cachedEntryCount = parsed.entries.length;
            cachedIdentityComplete=parsed.summary?.machine_identity_complete===true;
            cachedExactEntries=cachedIdentityComplete?parsed.entries:[];
            setItemPanelTranslations(buildItemPanelTranslationsFromEntries(parsed.entries, fallbackToFirstMeta));
            setMachineCatalogScope(null);
            setItemCatalogSummary(parsed.summary ?? null);
          }
        }
      } catch {
        // ignore corrupted cache
      }

      try {
        const cachedCatalog = await hydrateCachedItemPanelCatalog(bootstrapCacheScope);
        const cachedEntries = cachedCatalog?.entries.filter(isCachedItemPanelEntry) ?? [];
        const cachedCatalogFingerprintFromIndexedDb = typeof cachedCatalog?.summary?.catalog_fingerprint === 'string'
          ? cachedCatalog.summary.catalog_fingerprint
          : null;
        const shouldUseIndexedDbCatalog = !cachedEntriesLoaded
          || cachedEntries.length > cachedEntryCount
          || (!cachedCatalogFingerprint && Boolean(cachedCatalogFingerprintFromIndexedDb))
          || (!cachedIdentityComplete&&cachedCatalog?.summary?.machine_identity_complete===true);
        if (!cancelled && cachedEntries.length && shouldUseIndexedDbCatalog) {
          cachedEntriesLoaded = true;
          cachedEntryCount = cachedEntries.length;
          cachedCatalogFingerprint = cachedCatalogFingerprintFromIndexedDb;
          cachedIdentityComplete=cachedCatalog?.summary?.machine_identity_complete===true;
          cachedExactEntries=cachedIdentityComplete?cachedEntries:[];
          setItemPanelTranslations(buildItemPanelTranslationsFromEntries(cachedEntries, fallbackToFirstMeta));
          setMachineCatalogScope(null);
          setItemCatalogSummary(cachedCatalog?.summary ?? null);
        }
      } catch {
        // IndexedDB is an optional acceleration layer; continue with the API and bundled fallback.
      }

      if (cachedEntriesLoaded && cachedCatalogFingerprint) {
        try {
          const version = await getItemCatalogVersion(activeServerId);
          if (!cancelled && version.fingerprint === cachedCatalogFingerprint && cachedIdentityComplete) {
            setMachineCatalogEntries(machineIdentityEntriesFromItemPanel(cachedExactEntries));
            setMachineCatalogScope(bootstrapCacheScope);
            return;
          }
        } catch {
          // Keep the stale local catalog if the lightweight version check is unavailable.
          return;
        }
      }

      async function loadBundledItemPanelEntries(): Promise<ItemPanelEntry[]> {
        const response = await fetch('/itempanel.csv');
        if (!response.ok) return [];
        const bytes = await response.arrayBuffer();
        let text = '';
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          text = new TextDecoder('windows-1251').decode(bytes);
        }
        const lines = text.split(/\r?\n/).slice(1);
        const entries: ItemPanelEntry[] = [];
        lines.forEach((line) => {
          if (!line.trim()) return;
          const parts = line.split(',');
          if (parts.length < 5) return;
          const canonicalKey = parts[0]?.trim();
          const key = canonicalKey?.toLowerCase();
          const legacyIdRaw = parts[1]?.trim();
          const metaRaw = parts[2]?.trim();
          const hasNbtRaw = parts[3]?.trim().toLowerCase();
          const displayRu = (parts[4] ?? '').replace(/\r/g, '').replace(/\\n/g, '').trim();
          const displayEn = (parts[5] ?? '').replace(/\r/g, '').replace(/\\n/g, '').trim();
          const primaryDisplay = displayRu || displayEn;
          if (!canonicalKey || !key || !primaryDisplay || primaryDisplay === '-' || primaryDisplay === '- ') return;
          const meta = Number.parseInt(metaRaw || '0', 10);
          if (Number.isNaN(meta)) return;
          const legacyId = legacyIdRaw ? Number.parseInt(legacyIdRaw, 10) : null;
          const hasNbt = hasNbtRaw === 'true' || hasNbtRaw === '1' || hasNbtRaw === 'yes';
          entries.push({
            key,
            legacyId: Number.isNaN(legacyId ?? Number.NaN) ? null : legacyId,
            meta,
            hasNbt,
            displayRu: displayRu || primaryDisplay,
            displayEn,
            raw: buildItemRawValue(canonicalKey, meta)
          });
        });
        return entries;
      }

      if (!cachedEntriesLoaded) {
        void loadBundledItemPanelEntries().then((entries) => {
          if (!cancelled && !remoteCatalogApplied && entries.length) {
            applyItemPanelEntries(entries);
          }
        }).catch(() => {
          // The bundled catalog is optional when the backend catalog is available.
        });
      }

      try {
        const payload = await getItemCatalog(activeServerId);
        if (!cancelled && payload.entries.length) {
          remoteCatalogApplied = true;
          applyItemPanelEntries(payload.entries.map(itemCatalogEntryToPanelEntry), payload.summary, true);
        }
      } catch {
        // The bundled catalog continues loading independently.
      }
    }
    void loadItemPanelTranslations();
    return () => {
      cancelled = true;
    };
  }, [activeServerId, itemPanelCacheKey]);

  useEffect(() => {
    let cancelled = false;
    let freshAtlasApplied = false;
    let cachedAtlas: ItemPanelAtlas | null = null;
    const cachedAtlasPromise = readCachedItemPanelAtlas(itemAssetCacheScope);
    const freshAtlasPromise = getItemPanelAtlas(activeServerId);

    void (async () => {
      const cached = await cachedAtlasPromise;
      if (cancelled || freshAtlasApplied || !cached?.entries) {
        releaseCachedItemPanelAtlas(cached);
        return;
      }
      cachedAtlas = cached;
      if (Object.keys(cached.entries).length > 0) {
        await preloadImage(normalizeAtlasImageUrl(cached.image_url));
      }
      if (!cancelled && !freshAtlasApplied) {
        setItemPanelAtlas(cached);
        // Cache records cannot distinguish historical bundled primary from actual uploaded primary.
        setMachinePrimaryAtlasScope(null);
      }
    })();

    void (async () => {
      try {
        const atlas = await freshAtlasPromise;
        freshAtlasApplied = true;
        if (!cancelled && atlas.entries) {
          if (Object.keys(atlas.entries).length > 0) {
            await preloadImage(normalizeAtlasImageUrl(atlas.image_url));
          }
          if (!cancelled) {
            setItemPanelAtlas(atlas);
            setMachinePrimaryAtlasScope(atlas.image_url.startsWith('/itempanel-atlas.png') ? null : itemAssetCacheScope);
          }
          if (!cancelled && cachedAtlas) {
            releaseCachedItemPanelAtlas(cachedAtlas);
            cachedAtlas = null;
          }
          void writeCachedItemPanelAtlas(itemAssetCacheScope, atlas, activeServerId);
        }
      } catch {
        if (!cancelled && !cachedAtlas) {
          setItemPanelAtlas(null);
          setMachinePrimaryAtlasScope(null);
        }
      }
    })();
    return () => {
      cancelled = true;
      releaseCachedItemPanelAtlas(cachedAtlas);
    };
  }, [activeServerId, itemAssetCacheScope]);

  useEffect(() => {
    let cancelled = false;
    let cachedAtlas: Awaited<ReturnType<typeof readCachedModIconAtlas>> = null;
    let freshAtlas: ModIconAtlasManifest | null = null;
    let freshApplied = false;
    const cachedPromise = readCachedModIconAtlas(itemAssetCacheScope);
    const freshPromise = getModIconAtlasManifest(activeServerId);

    void (async () => {
      const cached = await cachedPromise;
      if (!cached) return;
      if (cancelled || freshApplied) {
        releaseCachedModIconAtlas(cached.manifest);
        return;
      }
      cachedAtlas = cached;
      setModIconManifest(cached.manifest);
      setMachineModIconScope(itemAssetCacheScope);
    })();

    void (async () => {
      try {
        const manifest = await freshPromise;
        if (!manifest) {
          freshApplied = true;
          if (cachedAtlas) {
            releaseCachedModIconAtlas(cachedAtlas.manifest);
            cachedAtlas = null;
          }
          await clearCachedModIconAtlas(itemAssetCacheScope);
          if (!cancelled) {setModIconManifest(null);setMachineModIconScope(null);}
          return;
        }
        const revision = getModIconAtlasRevision(manifest);
        if (cachedAtlas && revision && revision === cachedAtlas.revision) {
          freshApplied = true;
          return;
        }
        const hydrated = await writeCachedModIconAtlas(itemAssetCacheScope, manifest, activeServerId);
        freshApplied = true;
        if (cancelled) {
          if (hydrated) releaseCachedModIconAtlas(hydrated.manifest);
          return;
        }
        freshAtlas = hydrated?.manifest ?? null;
        setModIconManifest(freshAtlas ?? manifest);
        setMachineModIconScope(itemAssetCacheScope);
        if (cachedAtlas) {
          releaseCachedModIconAtlas(cachedAtlas.manifest);
          cachedAtlas = null;
        }
      } catch {
        if (!cachedAtlas && !cancelled) {setModIconManifest(null);setMachineModIconScope(null);}
      }
    })();
    return () => {
      cancelled = true;
      if (cachedAtlas) releaseCachedModIconAtlas(cachedAtlas.manifest);
      if (freshAtlas) releaseCachedModIconAtlas(freshAtlas);
    };
  }, [activeServerId, itemAssetCacheScope]);

  function persistUiPreferences(next: UiPreferences) {
    hasLocalUiChangesRef.current = true;
    latestUiPreferencesRef.current = next;
    setUiPreferences(next);
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = window.setTimeout(() => {
      if (!backendAvailable) {
        return;
      }
      void (async () => {
        try {
          const response = await updateProjectUiPreferences(latestUiPreferencesRef.current);
          setBackendAvailable(true);
          setSettings((current) => ({ ...(current ?? response), ...response }));
          setSaveStatus(createTranslator(latestUiPreferencesRef.current.language)('fields.layoutSaved'));
          logFrontendEvent({ level: 'INFO', category: 'LAYOUT', message: 'Workspace persisted', details: { columns: latestUiPreferencesRef.current.workspace_layout.columns, compact_header: latestUiPreferencesRef.current.workspace_layout.compact_header } });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown error';
          if (message.includes('Backend unavailable')) {
            setBackendAvailable(false);
            setStatus(message);
            return;
          }
          setStatus(`${createTranslator(latestUiPreferencesRef.current.language)('status.saveError')}: ${message}`);
        }
      })();
    }, 180);
  }

  function patchUiPreferences(patch: Partial<UiPreferences>) {
    persistUiPreferences({ ...latestUiPreferencesRef.current, ...patch });
  }

  function setCraftQuantityEditorsPreference(value: boolean) {
    setShowCraftQuantityEditors(value);
    try {
      window.localStorage.setItem(CRAFT_QUANTITY_EDITORS_STORAGE_KEY, String(value));
    } catch {
      // Keep the live preference even when local storage is unavailable.
    }
  }

  function applyIconSurfaceLive(profile: IconSettingsProfile, surfaces: Record<string, IconSurfaceSettings>) {
    const next: UiPreferences = profile === 'mobile'
      ? { ...latestUiPreferencesRef.current, mobile_icon_surfaces: surfaces }
      : { ...latestUiPreferencesRef.current, icon_surfaces: surfaces };
    latestUiPreferencesRef.current = next;
    setUiPreferences(next);
  }

  async function saveIconSurfaceProfile(profile: IconSettingsProfile, surfaces: Record<string, IconSurfaceSettings>) {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const next: UiPreferences = profile === 'mobile'
      ? { ...latestUiPreferencesRef.current, mobile_icon_surfaces: surfaces }
      : { ...latestUiPreferencesRef.current, icon_surfaces: surfaces };
    latestUiPreferencesRef.current = next;
    setUiPreferences(next);
    const response = await updateProjectUiPreferences(next);
    const normalized = normalizeUiPreferences(response);
    latestUiPreferencesRef.current = normalized;
    setUiPreferences(normalized);
    setSettings((current) => ({ ...(current ?? response), ...response }));
    setBackendAvailable(true);
    setSaveStatus('Настройки иконок сохранены');
    setStatus('Настройки иконок сохранены глобально');
  }

  function patchIconSurface(surfaceId: IconSurfaceId, next: IconSurfaceSettings) {
    if (iconSettingsProfile === 'mobile') {
      patchUiPreferences({
        mobile_icon_surfaces: patchIconSurfaceSettings(latestUiPreferencesRef.current.mobile_icon_surfaces, surfaceId, next, defaultMobileIconSurfaceSettings)
      });
      return;
    }
    patchUiPreferences({
      icon_surfaces: patchIconSurfaceSettings(latestUiPreferencesRef.current.icon_surfaces, surfaceId, next)
    });
  }

  function resetIconSurfaces() {
    patchUiPreferences(iconSettingsProfile === 'mobile'
      ? { mobile_icon_surfaces: defaultMobileIconSurfaceSettings }
      : { icon_surfaces: defaultIconSurfaceSettings });
  }

  function patchPanelLayout(nextLayout: PanelLayoutItem[]) {
    persistUiPreferences({ ...latestUiPreferencesRef.current, panel_layout: normalizePanelLayout(nextLayout) });
  }

  function persistNeiFavoritesProfile(nextProfile: NeiFavoritesProfile) {
    const normalized = normalizeNeiFavoritesProfile(nextProfile);
    neiFavoritesRef.current = normalized;
    setNeiFavorites(normalized);
    if (!canUseNeiFavorites) {
      return;
    }
    writeCachedNeiFavorites(bootstrapCacheScope, normalized);
    if (neiFavoritesSaveTimerRef.current !== null) {
      window.clearTimeout(neiFavoritesSaveTimerRef.current);
    }
    neiFavoritesSaveTimerRef.current = window.setTimeout(() => {
      neiFavoritesSaveTimerRef.current = null;
      void saveNeiFavorites(normalized)
        .then((saved) => {
          if (neiFavoritesRef.current !== normalized) return;
          const normalizedSaved = normalizeNeiFavoritesProfile(saved);
          neiFavoritesRef.current = normalizedSaved;
          setNeiFavorites(normalizedSaved);
          setNeiHiddenPatternsDraft(normalizedSaved.hiddenPatterns.join('\n'));
          writeCachedNeiFavorites(bootstrapCacheScope, normalizedSaved);
          setNeiFavoritesStatus('');
        })
        .catch((error) => {
          setNeiFavoritesStatus(error instanceof Error ? error.message : String(error));
        });
    }, NEI_FAVORITES_SAVE_DELAY_MS);
  }

  function updateNeiFavoritesProfile(updater: (current: NeiFavoritesProfile) => NeiFavoritesProfile) {
    persistNeiFavoritesProfile(updater(neiFavoritesRef.current));
  }

  function activeNeiFavoriteTab(profile = neiFavorites): NeiFavoritesProfile['tabs'][number] {
    return profile.tabs.find((tab) => tab.id === profile.activeTabId) ?? profile.tabs[0] ?? defaultNeiFavoritesProfile.tabs[0];
  }

  function setActiveFavoriteTab(tabId: string) {
    persistNeiFavoritesProfile({ ...neiFavoritesRef.current, activeTabId: tabId });
  }

  function assignFavoriteTabIcon(tabId: string, raw: string | null) {
    const normalizedRaw = raw?.trim() || null;
    updateNeiFavoritesProfile((current) => ({
      ...current,
      tabs: current.tabs.map((tab) => tab.id === tabId ? { ...tab, iconRaw: normalizedRaw } : tab)
    }));
  }

  function renameActiveFavoriteTab(name: string) {
    renameFavoriteTab(neiFavoritesRef.current.activeTabId, name);
  }

  function renameFavoriteTab(tabId: string, name: string) {
    updateNeiFavoritesProfile((current) => ({
      ...current,
      tabs: current.tabs.map((tab) => tab.id === tabId ? { ...tab, name: name.slice(0, 64) } : tab)
    }));
  }

  function addFavoriteTab() {
    if (neiFavoritesRef.current.tabs.length >= 32) {
      setNeiFavoritesStatus(uiPreferences.language === 'ru' ? 'Максимум 32 вкладки' : 'Maximum of 32 tabs');
      return;
    }
    const name = newFavoriteTabName.trim().slice(0, 64) || `Вкладка ${neiFavoritesRef.current.tabs.length + 1}`;
    const tab = { id: nextFavoriteTabId(), name, iconRaw: null, items: [] };
    setNewFavoriteTabName('');
    updateNeiFavoritesProfile((current) => ({
      ...current,
      activeTabId: tab.id,
      tabs: [...current.tabs, tab].slice(0, 32)
    }));
  }

  function deleteActiveFavoriteTab() {
    updateNeiFavoritesProfile((current) => {
      if (current.tabs.length <= 1) {
        return current;
      }
      const tabs = current.tabs.filter((tab) => tab.id !== current.activeTabId);
      return {
        ...current,
        activeTabId: tabs[0]?.id ?? defaultNeiFavoritesProfile.activeTabId,
        tabs: tabs.length ? tabs : defaultNeiFavoritesProfile.tabs
      };
    });
  }

  function toggleNeiFavorite(raw: string) {
    const favoriteRaw = applyItemCaseAlias(raw);
    updateNeiFavoritesProfile((current) => {
      const activeTab = activeNeiFavoriteTab(current);
      const hasItem = activeTab.items.some((item) => item.raw === favoriteRaw);
      return {
        ...current,
        tabs: current.tabs.map((tab) => {
          if (tab.id !== activeTab.id) return tab;
          return {
            ...tab,
            items: hasItem
              ? tab.items.filter((item) => item.raw !== favoriteRaw)
              : [{ raw: favoriteRaw, addedAt: Date.now() }, ...tab.items].slice(0, 512)
          };
        })
      };
    });
    setStatus(`Избранное: ${resolveCellTitle(favoriteRaw) || favoriteRaw}`);
  }

  function updateFavoriteHotkey(value: string) {
    updateNeiFavoritesProfile((current) => ({ ...current, favoriteHotkey: value.slice(0, 32) }));
  }

  function updateNeiHiddenPatterns(value: string) {
    setNeiHiddenPatternsDraft(value);
    updateNeiFavoritesProfile((current) => ({ ...current, hiddenPatterns: normalizeNeiHiddenPatterns(value) }));
  }

  async function saveCurrentWindowLayout() {
    const nextPreferences: UiPreferences = {
      ...latestUiPreferencesRef.current,
      panel_layout: normalizePanelLayout(latestUiPreferencesRef.current.panel_layout),
      workspace_layout: normalizeWorkspaceLayout(latestUiPreferencesRef.current.workspace_layout)
    };

    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }

    try {
      latestUiPreferencesRef.current = nextPreferences;
      setUiPreferences(nextPreferences);
      const response = await updateProjectUiPreferences(nextPreferences);
      const normalized = normalizeUiPreferences(response);
      latestUiPreferencesRef.current = normalized;
      setUiPreferences(normalized);
      setSettings((current) => ({ ...(current ?? response), ...response }));
      setSaveStatus(t('layoutSettings.saved'));
      setStatus(t('layoutSettings.saved'));
      setIsLayoutSettingsOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`${t('status.saveError')}: ${message}`);
    }
  }

  function createRecipeHistoryEntry(): RecipeHistoryEntry {
    return { recipe, input };
  }

  function rememberRecipeBeforeNavigation(nextRecipe: RecipeView) {
    if (recipe.recipe_uid === nextRecipe.recipe_uid && recipe.source.path === nextRecipe.source.path && recipe.source.kind===nextRecipe.source.kind && recipe.source.run_id===nextRecipe.source.run_id && recipe.source.recipe_id===nextRecipe.source.recipe_id) {
      return;
    }
    setRecipeBackHistory((current) => [...current, createRecipeHistoryEntry()].slice(-40));
    setRecipeForwardHistory([]);
  }

  function applyRecipe(nextRecipe: RecipeView, nextInput?: string, options?: { rememberCurrent?: boolean }) {
    serverRecipeRequestRef.current+=1;setServerAlternatives(null);setServerAlternativeError('');setServerLookupNotice('');
    if (options?.rememberCurrent) {
      rememberRecipeBeforeNavigation(nextRecipe);
    }
    if (nextRecipe.remove_template) {
      const known = removeTemplateOptions().find((option) => option.template === nextRecipe.remove_template);
      const key = removeTemplateKeyForRaw(nextRecipe.output.raw);
      if (known) {
        setRemoveTemplateSelection((current) => ({ ...current, [key]: known.id }));
      } else {
        const id = `custom-${stableHash(nextRecipe.remove_template)}`;
        setCustomRemoveTemplates((current) => current.some((item) => item.id === id)
          ? current
          : [{ id, label: nextRecipe.remove_template ?? id, template: nextRecipe.remove_template ?? '', builtin: false }, ...current].slice(0, 40));
        setRemoveTemplateSelection((current) => ({ ...current, [key]: id }));
      }
    }
    // Older parser responses may leave the output stack quantity in raw. Keep
    // the base item in the editor and expose the quantity in the dedicated
    // output field for every recipe type.
    const outputStack = nextRecipe.output.raw.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
    const cleanOutput = outputStack?.[1]?.trim() || nextRecipe.output.raw;
    const nextWithCleanOutput = outputStack
      ? { ...nextRecipe, output: { ...nextRecipe.output, raw: cleanOutput }, output_amount: nextRecipe.output_amount ?? Number(outputStack[2]) }
      : nextRecipe;
    setRecipe(nextWithCleanOutput);
    setOutputRaw(cleanOutput);
    setMatrix(toCellMatrix(nextRecipe));
    setStrictBinding(nextRecipe.binding_mode === 'strict');
    setSaveStatus(nextRecipe.source.kind === 'generated' || nextRecipe.source.kind==='server_snapshot' ? t('values.draft') : t('values.synchronized'));
    if (nextInput !== undefined) {
      setInput(nextInput);
    }
  }

  function clearEditor() {
    if (recipe.recipe_type === 'hypercube') enterHypercubeWorkspace();
    else applyRecipe(defaultRecipe, '');
    setRecipeBackHistory([]);
    setRecipeForwardHistory([]);
    setSimilarRecipes(null);
    setStatus(t('status.cleared'));
    setSaveStatus(t('values.reset'));
    setLastApiStatus(t('values.idle'));
    setLastParseResult(t('values.reset'));
  }

  function resolveCellTitle(raw: string): string {
    const custom = customItems.find((item) => item.item_raw === raw);
    if (custom) {
      return custom.display_name;
    }
    if (rawHasNbtTag(raw)) {
      const exactEntry = itemPanelEntryByRaw.get(raw) ?? itemPanelEntryByRaw.get(itemRawLookupIdentity(raw));
      const exactTitle = exactEntry?.displayRu || exactEntry?.displayEn;
      if (exactTitle) {
        return exactTitle;
      }
    }
    const parsed = parseItemRaw(raw);
    if (!parsed) {
      return raw;
    }
    const metaMap = itemPanelTranslations.byKeyMeta.get(parsed.key);
    if (parsed.meta !== null && metaMap?.has(parsed.meta)) {
      const exact = metaMap.get(parsed.meta);
      if (exact?.displayRu) {
        return exact.displayRu;
      }
    }
    if (parsed.meta !== null && itemPanelTranslations.fallbackToFirstMeta && metaMap && metaMap.size > 0) {
      const firstMeta = [...metaMap.keys()].sort((a, b) => a - b)[0];
      const firstEntry = metaMap.get(firstMeta);
      if (firstEntry?.displayRu) {
        return firstEntry.displayRu;
      }
    }
    if (parsed.meta !== null && !itemPanelTranslations.fallbackToFirstMeta) {
      return raw;
    }
    const display = itemPanelTranslations.byKey.get(parsed.key);
    if (!display) {
      return raw;
    }
    return parsed.wildcardMeta ? `${display}*` : display;
  }

  function getCachedItemIconUrl(raw: string): string | null | undefined {
    const direct = itemSearchIcons[raw];
    if (direct !== undefined) {
      return direct;
    }
    const parsed = parseItemRaw(raw);
    if (!parsed) {
      return undefined;
    }
    const metaSuffix = parsed.wildcardMeta ? ':*' : parsed.meta && parsed.meta > 0 ? `:${parsed.meta}` : '';
    return itemSearchIcons[`<${parsed.key}${metaSuffix}>`];
  }

  const outputDisplayName = useMemo(() => {
    const localized = resolveCellTitle(outputRaw);
    if (localized && localized !== outputRaw) {
      return localized;
    }
    if (outputDisplayNameFromResolver && !outputDisplayNameFromResolver.startsWith('<')) {
      return outputDisplayNameFromResolver;
    }
    return localized;
  }, [outputRaw, outputDisplayNameFromResolver, itemPanelTranslations]);
  const itemPanelModSummaries = useMemo<ItemPanelModSummary[]>(() => {
    const counters = new Map<string, { total: number; loaded: number }>();
    itemPanelTranslations.entries.forEach((entry) => {
      const [modid] = entry.key.split(':');
      if (!modid) return;
      const raw = buildItemRawValue(entry.key, entry.meta);
      const stats = counters.get(modid) ?? { total: 0, loaded: 0 };
      stats.total += 1;
      if (itemSearchIcons[raw]) {
        stats.loaded += 1;
      }
      counters.set(modid, stats);
    });
    return Array.from(counters.entries())
      .map(([modid, stats]) => {
        const percent = stats.total > 0 ? Math.round((stats.loaded / stats.total) * 100) : 0;
        return {
          modid,
          itemCount: stats.total,
          loadedCount: stats.loaded,
          completionText: `${percent}% (${stats.loaded}/${stats.total})`
        };
      })
      .sort((a, b) => b.itemCount - a.itemCount || a.modid.localeCompare(b.modid));
  }, [itemPanelTranslations.entries, itemSearchIcons]);
  const auctionItemOptions = useMemo<AuctionItemOption[]>(() => itemPanelTranslations.entries.map((entry) => {
    const raw = itemPanelRaw(entry);
    return {
      raw,
      title: entry.displayRu || entry.displayEn || raw,
      legacyId: entry.legacyId,
      meta: entry.meta,
      hasNbt: itemPanelEntryHasNbtTag(entry)
    };
  }), [itemPanelTranslations.entries]);

  useEffect(() => {
    setSelectedTextureMods((current) => {
      const next: Record<string, boolean> = {};
      itemPanelModSummaries.forEach((summary) => {
        next[summary.modid] = current[summary.modid] ?? true;
      });
      const currentModids = Object.keys(current);
      const nextModids = Object.keys(next);
      if (
        currentModids.length === nextModids.length
        && nextModids.every((modid) => current[modid] === next[modid])
      ) {
        return current;
      }
      return next;
    });
  }, [itemPanelModSummaries]);

  const taskItemOptions = useMemo<RecipeTaskItemOption[]>(() => {
    const unique = new Map<string, RecipeTaskItemOption>();
    neiCatalogEntries.forEach((entry) => {
      const raw = itemPanelRaw(entry);
      if (!raw || unique.has(raw)) return;
      const title = entry.displayRu || entry.displayEn || entry.key || raw;
      unique.set(raw, {
        raw,
        title,
        searchText: `${raw} ${entry.key} ${entry.displayRu} ${entry.displayEn} ${entry.legacyId ?? ''}`.toLowerCase()
      });
    });
    return [...unique.values()];
  }, [neiCatalogEntries]);
  const modIconByRaw = useMemo(() => buildModIconCandidates(modIconManifest, itemPanelTranslations.entries), [modIconManifest, itemPanelTranslations.entries]);
  const atlasLookup = useMemo(() => {
    const backendZipRegistryReady = hasBackendZipRegistry(atlasV2Index);
    return createAtlasLookup({
      nei3d:nei3dLookup,nei3dScope:itemAssetCacheScope,
      primaryAtlas: itemPanelAtlas,
      atlasV2Index,
      modIconManifest: backendZipRegistryReady ? null : modIconManifest,
      modIconCandidatesByRaw: backendZipRegistryReady ? undefined : modIconByRaw,
      fallbackIconsByRaw: new Map(Object.entries(itemSearchIcons)),
      scopes:{primary:machinePrimaryAtlasScope,v2:machineAtlasV2Scope,modIcons:machineModIconScope}
    });
  }, [atlasV2Index, itemPanelAtlas, itemSearchIcons, modIconByRaw, modIconManifest,machinePrimaryAtlasScope,machineAtlasV2Scope,machineModIconScope,nei3dLookup,itemAssetCacheScope]);

  const machineIdentityCatalog = useMemo<RecipeTaskItemOption[]>(() => {
    if (!activeServerId || machineCatalogScope !== bootstrapCacheScope) return [];
    return machineCatalogEntries.flatMap(entry => {
      const raw=entry.raw;
      const item=exactMachineStack(raw);
      if(!item||(entry.nbtRaw?.trim()??item.nbt)!==item.nbt)return [];
      const title=(uiPreferences.language==='ru'?(entry.displayRu||entry.displayEn):(entry.displayEn||entry.displayRu)).trim();
      return title?[{raw,title,searchText:`${raw} ${entry.displayRu} ${entry.displayEn}`.toLowerCase()}]:[];
    });
  }, [activeServerId, machineCatalogScope, bootstrapCacheScope, machineCatalogEntries, uiPreferences.language]);
  const machineIdentityEvidence = useMemo(()=>buildMachineIdentityEvidence(machineCatalogScope===bootstrapCacheScope?machineCatalogEntries:[]),[machineCatalogScope,bootstrapCacheScope,machineCatalogEntries]);
  const machineIdentityRawSet = useMemo(() => new Set(machineIdentityCatalog.map(entry=>entry.raw)), [machineIdentityCatalog]);

  const itemSearchSuggestions = useMemo(() => {
    const query = itemSearchQuery.trim().toLowerCase();
    if (!query) {
      return [] as ItemPanelEntry[];
    }

    const unique = new Map<string, ItemPanelEntry>();
    const push = (entry: ItemPanelEntry) => {
      const uniqueKey = itemPanelEntryIdentity(entry);
      if (!unique.has(uniqueKey)) unique.set(uniqueKey, entry);
    };

    if (/^\d+(:\d+)?$/.test(query)) {
      const [idPart, metaPart] = query.split(':');
      const legacyId = Number.parseInt(idPart, 10);
      const meta = metaPart !== undefined ? Number.parseInt(metaPart, 10) : null;
      neiCatalogEntries.forEach((entry) => {
        if (entry.legacyId !== legacyId) return;
        if (meta !== null && entry.meta !== meta) return;
        push(entry);
      });
      return [...unique.values()].slice(0, 20);
    }

    const keyMetaMatch = query.match(/^([a-z0-9_.-]+:[a-z0-9_./-]+)(?::([0-9*]+))?$/);
    if (keyMetaMatch) {
      const parsedKey = keyMetaMatch[1];
      const parsedMeta = keyMetaMatch[2] ? Number.parseInt(keyMetaMatch[2], 10) : null;
      if (parsedMeta !== null && !Number.isNaN(parsedMeta)) {
        const exact = itemPanelTranslations.byKeyMeta.get(parsedKey)?.get(parsedMeta);
        if (exact) push(exact);
      } else {
        const metaMap = itemPanelTranslations.byKeyMeta.get(parsedKey);
        metaMap?.forEach((entry) => push(entry));
      }
      return [...unique.values()].slice(0, 20);
    }

    neiCatalogEntries.forEach((entry) => {
      if (
        entry.key.includes(query)
        || entry.displayRu.toLowerCase().includes(query)
        || entry.displayEn.toLowerCase().includes(query)
        || entry.key.startsWith(`${query}:`)
      ) {
        push(entry);
      }
    });

    return [...unique.values()].slice(0, 20);
  }, [itemSearchQuery, itemPanelTranslations, neiCatalogEntries]);

  const hiddenNeiPatterns = canUseNeiFavorites ? neiFavorites.hiddenPatterns : [];
  const visibleNeiCatalogEntries = useMemo(() => {
    if (!hiddenNeiPatterns.length) {
      return neiCatalogEntries;
    }
    return neiCatalogEntries.filter((entry) => !hiddenNeiPatterns.some((pattern) => entryMatchesHiddenPattern(entry, pattern)));
  }, [neiCatalogEntries, hiddenNeiPatterns]);

  const neiModFilter = useNeiModFilter(visibleNeiCatalogEntries, {
    serverId: activeServerId,
    userKey: `${authUser.id}:${authUser.email}`
  });

  const filteredNeiItems = useMemo(() => {
    const query = neiSearchQuery.trim().toLowerCase();
    return query
      ? neiModFilter.modFilteredEntries.filter((entry) => (
        entry.key.toLowerCase().includes(query)
        || (query.includes(':') && (itemPanelRaw(entry).toLowerCase().includes(query)
          || `${entry.key.toLowerCase()}:${entry.meta}`.includes(query)))
        || entry.displayRu.toLowerCase().includes(query)
        || entry.displayEn.toLowerCase().includes(query)
        || String(entry.legacyId ?? '').includes(query)
      ))
      : neiModFilter.modFilteredEntries;
  }, [neiModFilter.modFilteredEntries, neiSearchQuery]);

  const neiPageSize = clamp(Math.floor(Number(uiPreferences.nei_page_size) || neiColumnCount * NEI_VISIBLE_ROWS), 16, 512);
  const neiSearching = Boolean(neiSearchQuery.trim());
  const modBrowser = useNeiGroups(neiModFilter.modFilteredEntries, neiSearchQuery, neiPageSize, activeServerId);
  const neiPageCount = !neiSearching ? 1 : Math.max(1, Math.ceil(filteredNeiItems.length / neiPageSize));
  const neiItems = useMemo(() => {
    if (!neiSearching) return modBrowser.groups.flatMap(group => group.items);
    const safePage = clamp(neiPage, 0, neiPageCount - 1);
    const start = safePage * neiPageSize;
    return filteredNeiItems.slice(start, start + neiPageSize);
  }, [filteredNeiItems, neiPage, neiPageCount, neiPageSize, neiSearching, modBrowser.groups]);

  const visibleNeiRawItems = useMemo(() => neiItems.map((entry) => itemPanelRaw(entry)), [neiItems]);
  // The favorites icon picker still needs choices when the catalog starts collapsed.
  const favoriteIconChoices = useMemo(() => {
    if (neiSearching || visibleNeiRawItems.length) return visibleNeiRawItems;
    return visibleNeiCatalogEntries.slice(0, neiPageSize).map(itemPanelRaw);
  }, [neiSearching, visibleNeiRawItems, visibleNeiCatalogEntries, neiPageSize]);
  const activeFavoriteRawSet = useMemo(() => {
    const tab = activeNeiFavoriteTab(neiFavoritesRef.current);
    return new Set(tab.items.map((item) => item.raw));
  }, [neiFavorites, neiFavoritesRef.current.activeTabId]);
  const uploadedDraftRecipeIndexes = useMemo(() => {
    const byOutput = new Map<string, UploadedDraftRecipeMatch>();
    const byIngredient = new Map<string, UploadedDraftRecipeMatch[]>();
    recipeDraftTemplates.forEach((template) => {
      collectRecipeOutputRaws(template.sourceText).forEach((outputRaw) => {
        recipeLookupKeysForRaw(outputRaw).forEach((key) => {
          if (!byOutput.has(key)) {
            byOutput.set(key, {
              sourceId: template.id,
              sourceName: template.name,
              block: template.sourceText,
              matchedRaw: outputRaw,
              createdByEmail: template.createdByEmail,
              templateId: template.id
            });
          }
        });
      });
      collectRecipeIngredientRaws(template.sourceText).forEach((ingredientRaw) => {
        recipeLookupKeysForRaw(ingredientRaw).forEach((key) => {
          const matches = byIngredient.get(key) ?? [];
          if (!matches.some((match) => match.templateId === template.id)) {
            matches.push({
              sourceId: template.id,
              sourceName: template.name,
              block: template.sourceText,
              matchedRaw: ingredientRaw,
              createdByEmail: template.createdByEmail,
              templateId: template.id
            });
            byIngredient.set(key, matches);
          }
        });
      });
    });
    uploadedDrafts.forEach((draft) => {
      collectRecipeBlocks(draft.text).forEach((block) => {
        collectRecipeOutputRaws(block).forEach((outputRaw) => {
          recipeLookupKeysForRaw(outputRaw).forEach((key) => {
            if (!byOutput.has(key)) {
              byOutput.set(key, { sourceId: draft.id, sourceName: draft.name, block, matchedRaw: outputRaw });
            }
          });
        });
        collectRecipeIngredientRaws(block).forEach((ingredientRaw) => {
          recipeLookupKeysForRaw(ingredientRaw).forEach((key) => {
            const matches = byIngredient.get(key) ?? [];
            if (!matches.some((match) => match.sourceId === draft.id && match.block === block)) {
              matches.push({ sourceId: draft.id, sourceName: draft.name, block, matchedRaw: ingredientRaw });
              byIngredient.set(key, matches);
            }
          });
        });
      });
    });
    return { byOutput, byIngredient };
  }, [uploadedDrafts, recipeDraftTemplates]);
  const uploadedDraftRecipeIndex = uploadedDraftRecipeIndexes.byOutput;
  const uploadedDraftIngredientIndex = uploadedDraftRecipeIndexes.byIngredient;
  const uploadedDraftOutputKeys = useMemo(() => new Set(uploadedDraftRecipeIndex.keys()), [uploadedDraftRecipeIndex]);
  const recipeDraftTemplatesByOutputKey = useMemo(() => {
    const byOutput = new Map<string, RecipeDraftTemplate[]>();
    recipeDraftTemplates.forEach((template) => {
      recipeLookupKeysForRaw(template.outputRaw).forEach((key) => {
        const templates = byOutput.get(key) ?? [];
        if (!templates.some((current) => current.id === template.id)) {
          templates.push(template);
          byOutput.set(key, templates);
        }
      });
    });
    return byOutput;
  }, [recipeDraftTemplates]);
  function getRecipeDraftTemplatesForRaw(raw: string): RecipeDraftTemplate[] {
    const templates = new Map<string, RecipeDraftTemplate>();
    const lookupKeys = rawHasNbtTag(raw) ? [raw] : recipeLookupKeysForRaw(raw);
    lookupKeys.forEach((key) => {
      (recipeDraftTemplatesByOutputKey.get(key) ?? []).forEach((template) => templates.set(template.id, template));
    });
    return [...templates.values()];
  }

  const draftOrganization = useDraftOrganization(storedRecipeDraftTemplates, {scope:draftAlternativeScope,serverId:activeServerId??undefined,email:authUser.email,canEditAll:can(authUser,'templates:edit'),canCreate:canCreateTemplates,
    onUpdated:(rows,scope)=>{if(scope!==draftAlternativeScopeRef.current)return;draftMutationRef.current+=1;const changed=new Map(rows.map(d=>[d.id,d]));setRecipeDraftTemplates(current=>current.map(d=>{const next=changed.get(d.id);return next&&next.updatedAt>=d.updatedAt?next:d}));},
    onConflict:()=>setDraftSyncAttempt(attempt=>attempt+1)});
  const draftFilteredTemplates = useMemo(() => draftOrganization.filtered.filter(template => draftMatchesOrigin(template, draftOriginFilter)), [draftOrganization.filtered, draftOriginFilter]);
  const allDraftOriginCounts = useMemo(() => countDraftOrigins(draftOrganization.filtered), [draftOrganization.filtered]);
  const draftItemEntries = useMemo<DraftItemEntry[]>(() => {
    const grouped = new Map<string, { raw: string; draftIds: Set<string>; maxUpdatedAt: number; authors: Set<string>; originCounts: DraftOriginCounts; authorOriginCounts: Map<string,DraftOriginCounts>; gridSizes: Set<string>; folders: Map<string,number>; types:Map<string,number> }>();
    draftFilteredTemplates.forEach((template) => {
      const raw = template.outputRaw;
      const group = grouped.get(raw) ?? { raw, draftIds: new Set<string>(), maxUpdatedAt: 0, authors: new Set<string>(), originCounts: draftOriginCounts(), authorOriginCounts: new Map<string,DraftOriginCounts>(), gridSizes: new Set<string>(), folders: new Map<string,number>(), types:new Map<string,number>() };
      group.draftIds.add(template.id);
      const folder=draftFolder(template); group.folders.set(folder,(group.folders.get(folder)??0)+1);
      const recipeType=template.recipe.recipe_type;group.types.set(recipeType,(group.types.get(recipeType)??0)+1);
      group.maxUpdatedAt = Math.max(group.maxUpdatedAt, template.updatedAt);
      const source = draftOrigin(template);
      group.originCounts[source]++;
      const author = template.createdByEmail.trim() || 'Неизвестно';
      group.authors.add(author);
      const authorCounts = group.authorOriginCounts.get(author) ?? draftOriginCounts();
      authorCounts[source]++; group.authorOriginCounts.set(author,authorCounts);
      if (template.recipe) {
        group.gridSizes.add(template.recipe.recipe_type === 'hypercube' ? 'Гиперкуб' : `${template.recipe.grid_w}x${template.recipe.grid_h}`);
      }
      grouped.set(raw, group);
    });

    const query = draftItemSearchQuery.trim().toLowerCase();
    const entries = [...grouped.values()]
      .map((entry) => {
        const title = resolveCellTitle(entry.raw);
        const parsed = parseItemRaw(entry.raw);
        const panelEntry = parsed
          ? itemPanelTranslations.byKeyMeta.get(parsed.key)?.get(parsed.meta ?? 0)
            ?? itemPanelTranslations.entries.find((item) => item.key === parsed.key)
          : null;
        return {
          raw: entry.raw,
          draftCount: entry.draftIds.size,
          title,
          hasNbt: rawHasNbtTag(entry.raw),
          searchText: `${entry.raw} ${title} ${panelEntry?.displayEn ?? ''} ${panelEntry?.legacyId ?? ''}`.toLowerCase(),
          modid: parsed?.key.split(':')[0] || 'unknown',
          maxUpdatedAt: entry.maxUpdatedAt,
          authors: entry.authors,
          originCounts: entry.originCounts,
          authorOriginCounts: entry.authorOriginCounts,
          gridSizes: entry.gridSizes,
          folders: entry.folders,
          types:entry.types
        };
      })
      .filter((entry) => !query || entry.searchText.includes(query));

    return entries.sort((left, right) => {
      if (draftItemSortMode === 'drafts-desc') {
        return right.draftCount - left.draftCount || left.title.localeCompare(right.title);
      }
      if (draftItemSortMode === 'drafts-asc') {
        return left.draftCount - right.draftCount || left.title.localeCompare(right.title);
      }
      if (draftItemSortMode === 'date-desc') {
        return right.maxUpdatedAt - left.maxUpdatedAt || left.title.localeCompare(right.title);
      }
      if (draftItemSortMode === 'date-asc') {
        return left.maxUpdatedAt - right.maxUpdatedAt || left.title.localeCompare(right.title);
      }
      return left.title.localeCompare(right.title);
    });
  }, [customItems, draftItemSearchQuery, draftItemSortMode, itemPanelTranslations, draftFilteredTemplates]);
  const draftSourceTemplates = useMemo(()=>{const visible=new Set(draftItemEntries.map(d=>d.raw));return draftFilteredTemplates.filter(d=>visible.has(d.outputRaw))},[draftFilteredTemplates,draftItemEntries]);
  const draftSourceSelectionScope = useMemo(() => ({ itemRaws: new Set(draftSourceTemplates.map(template=>template.outputRaw)), templateIds: new Set(draftSourceTemplates.map(template=>template.id)) }), [draftSourceTemplates]);
  const draftItemPageCount = Math.max(1, Math.ceil(draftItemEntries.length / DRAFT_ITEM_PAGE_SIZE));
  const draftItemsPage = useMemo(() => {
    const safePage = clamp(draftItemPage, 0, draftItemPageCount - 1);
    return draftItemEntries.slice(safePage * DRAFT_ITEM_PAGE_SIZE, safePage * DRAFT_ITEM_PAGE_SIZE + DRAFT_ITEM_PAGE_SIZE);
  }, [draftItemEntries, draftItemPage, draftItemPageCount]);

  /** Compute stable, non-empty group keys for a DraftItemEntry given the current group mode. */
  function getDraftEntryGroupKeys(entry: DraftItemEntry, mode: DraftItemGroupMode): { name: string; key: string; origin?: DraftOrigin; folder?:string; recipeType?:string;author?:string;count?: number }[] {
    if (mode === 'none') return [{ name: 'Все предметы', key: 'all' }];
    if (mode === 'folder') return Array.from(entry.folders,([folder,count])=>({name:folder||'Без папки',key:`folder:${folder}`,folder,count}));
    if (mode === 'recipe-type') return Array.from(entry.types,([recipeType,count])=>({name:recipeTypeLabel(recipeType),key:`recipe-type:${recipeType}`,recipeType,count}));
    if (mode === 'mod') {
      const value = entry.modid.trim() || 'unknown';
      return [{ name: value, key: `mod:${value}` }];
    }
    if (mode === 'origin') {
      return DRAFT_ORIGINS.filter(origin=>entry.originCounts[origin]>0).map(origin=>({name:draftOriginLabel[origin],key:`origin:${origin}`,origin,count:entry.originCounts[origin]}));
    }
    if (mode === 'author') {
      return Array.from(entry.authorOriginCounts).flatMap(([author,counts])=>DRAFT_ORIGINS
        .filter(origin=>counts[origin]>0).map(origin=>({name:`${author} · ${draftOriginLabel[origin]}`,
          key:`author:${author}:origin:${origin}`,origin,author,count:counts[origin]})));
    }
    if (mode === 'grid-size') {
      if (entry.gridSizes.size === 0) {
        return [{ name: 'Неизвестно', key: 'grid:unknown' }];
      }
      return Array.from(entry.gridSizes).map((gridSize) => {
        const value = gridSize.trim() || 'Неизвестно';
        return { name: value, key: `grid:${value}` };
      });
    }
    if (mode === 'date') {
      const value = new Date(entry.maxUpdatedAt).toLocaleDateString();
      return [{ name: value, key: `date:${value || 'unknown'}` }];
    }
    return [{ name: 'Все предметы', key: 'all' }];
  }

  const groupedDraftItems = useMemo<DraftGroup[]>(() => {
    if (draftItemGroupMode === 'none') {
      return [{
        name: 'Все предметы',
        key: 'all',
        items: draftItemsPage
      }];
    }

    const groupsMap = new Map<string, DraftGroup>();

    for (const entry of draftItemsPage) {
      const keys = getDraftEntryGroupKeys(entry, draftItemGroupMode);
      for (const { name, key, origin, folder, recipeType, author, count } of keys) {
        let group = groupsMap.get(key);
        if (!group) {
          group = { name, key, origin, folder, recipeType, author, items: [] };
          groupsMap.set(key, group);
        }
        if (!group.items.some((item) => item.raw === entry.raw)) {
          group.items.push(origin && count !== undefined ? { ...entry, draftCount: count, originCounts: { ...draftOriginCounts(), [origin]: count } } : (folder!==undefined||recipeType!==undefined)&&count!==undefined?{...entry,draftCount:count}:entry);
        }
      }
    }

    const groups = Array.from(groupsMap.values());

    // Sort the groups consistently
    groups.sort((a, b) => {
      if (draftItemGroupMode === 'origin') return DRAFT_ORIGINS.indexOf(a.key.slice(7) as DraftOrigin) - DRAFT_ORIGINS.indexOf(b.key.slice(7) as DraftOrigin);
      if (draftItemGroupMode === 'date') {
        const maxA = Math.max(...a.items.map((item) => item.maxUpdatedAt));
        const maxB = Math.max(...b.items.map((item) => item.maxUpdatedAt));
        if (draftItemSortMode === 'date-asc') {
          return maxA - maxB;
        } else {
          return maxB - maxA;
        }
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    return groups;
  }, [draftItemsPage, draftItemGroupMode, draftItemSortMode]);

  const visibleDraftRawItems = useMemo(() => draftItemsPage.map((entry) => entry.raw), [draftItemsPage]);
  const availabilityLookupRaws = useMemo(() => (
    [...new Set([...visibleNeiRawItems, ...visibleDraftRawItems].flatMap(recipeLookupKeysForRaw))].slice(0, 300)
  ), [visibleDraftRawItems, visibleNeiRawItems]);
  const selectedDraftTemplates = useMemo(() => {
    if (!selectedDraftItemRaw) return [];
    return draftSourceTemplates.filter(template=>template.outputRaw===selectedDraftItemRaw).sort((left,right)=>right.updatedAt-left.updatedAt);
  }, [draftSourceTemplates, selectedDraftItemRaw]);

  useEffect(() => {
    setNeiPage(0);
    if (neiListRef.current) neiListRef.current.scrollTop = 0;
  }, [activeServerId, neiModFilter.selection, neiSearchQuery]);

  useEffect(() => {
    setDraftItemPage(0);
  }, [draftItemSearchQuery, draftItemSortMode, draftItemGroupMode, draftOriginFilter, draftOrganization.filters]);

  useEffect(() => {
    setDraftItemPage((current) => clamp(current, 0, draftItemPageCount - 1));
  }, [draftItemPageCount]);

  useEffect(() => {
    const visibleRaws = draftItemEntries.map((entry) => entry.raw);
    if (!selectedDraftItemRaw || visibleRaws.includes(selectedDraftItemRaw)) {
      return;
    }
    setSelectedDraftItemRaw(null);
  }, [draftItemEntries, selectedDraftItemRaw]);

  useEffect(() => {
    const lookupRaws = availabilityLookupRaws;
    if (!lookupRaws.length) return undefined;
    let cancelled = false;
    async function loadAvailability() {
      try {
        const response = await searchRecipesByOutputs(lookupRaws);
        if (cancelled) return;
        setRecipeAvailability((current) => {
          const next = { ...current };
          lookupRaws.forEach((raw) => {
            next[raw] = (response.matches[raw] ?? 0) > 0;
          });
          return next;
        });
        setServerRecipeAvailability(current=>{
          const next={...current};
          lookupRaws.forEach(raw=>{
            if(response.server_matches&&Object.prototype.hasOwnProperty.call(response.server_matches,raw)) next[raw]=response.server_matches[raw];
            else delete next[raw];
          });
          return next;
        });
      } catch {
        // Availability is a visual hint only; editing must stay usable offline.
      }
    }
    void loadAvailability();
    return () => {
      cancelled = true;
    };
  }, [availabilityLookupRaws.join('|'),activeServerId]);

  useEffect(() => {
    setNeiPage((current) => clamp(current, 0, neiPageCount - 1));
  }, [neiPageCount]);

  useEffect(() => {
    const element = neiListRef.current;
    if (!element) {
      return undefined;
    }
    const handleWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 20 || neiPageCount <= 1) {
        return;
      }
      event.preventDefault();
      setNeiPage((current) => clamp(current + (event.deltaY > 0 ? 1 : -1), 0, neiPageCount - 1));
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [neiPageCount, workspaceTab, debugSection]);

  useEffect(() => {
    const suggestions = itemSearchSuggestions.slice(0, 8);
    suggestions.forEach((entry) => {
      const raw = `<${entry.key}${entry.meta > 0 ? `:${entry.meta}` : ''}>`;
      if (modIconByRaw.has(raw) || itemSearchIcons[raw] || iconRequestRef.current.has(raw)) {
        return;
      }
      iconRequestRef.current.add(raw);
      void (async () => {
        try {
          const resolved = await resolveItemRaw(raw);
          setItemSearchIcons((current) => ({ ...current, [raw]: resolved.icon_url ?? null }));
        } catch {
          setItemSearchIcons((current) => ({ ...current, [raw]: null }));
        }
      })();
    });
  }, [itemSearchSuggestions, itemSearchIcons, modIconByRaw]);

  useEffect(() => {
    let cancelled = false;
    const missing = visibleNeiRawItems.filter((raw) => !modIconByRaw.has(raw) && !itemPanelAtlas?.entries[raw] && !itemSearchIcons[raw] && !iconRequestRef.current.has(raw));
    if (itemPanelAtlas === undefined) {
      return;
    }
    missing.forEach((raw) => iconRequestRef.current.add(raw));

    async function loadVisibleIcons() {
      const queue = [...missing];
      const workerCount = Math.min(12, queue.length);
      await Promise.all(Array.from({ length: workerCount }, async () => {
        while (!cancelled && queue.length > 0) {
          const raw = queue.shift();
          if (!raw) return;
          try {
            const resolved = await resolveItemRaw(raw);
            if (!cancelled) {
              setItemSearchIcons((current) => ({ ...current, [raw]: resolved.icon_url ?? null }));
            }
          } catch {
            if (!cancelled) {
              setItemSearchIcons((current) => ({ ...current, [raw]: null }));
            }
          }
        }
      }));
    }

    void loadVisibleIcons();
    return () => {
      cancelled = true;
    };
  }, [visibleNeiRawItems, itemSearchIcons, itemPanelAtlas, modIconByRaw]);

  useEffect(() => {
    if (itemSearchIconCacheKeyRef.current !== itemSearchIconCacheKey) {
      return;
    }
    try {
      window.localStorage.setItem(itemSearchIconCacheKey, JSON.stringify(itemSearchIcons));
    } catch {
      // ignore cache persistence errors
    }
  }, [itemSearchIcons, itemSearchIconCacheKey]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(itemSearchIconCacheKey);
      if (!raw) {
        setItemSearchIcons({});
        itemSearchIconCacheKeyRef.current = itemSearchIconCacheKey;
        return;
      }
      const parsed = JSON.parse(raw) as Record<string, string | null>;
      setItemSearchIcons(parsed && typeof parsed === 'object' ? parsed : {});
    } catch {
      setItemSearchIcons({});
    }
    itemSearchIconCacheKeyRef.current = itemSearchIconCacheKey;
    iconRequestRef.current.clear();
  }, [itemSearchIconCacheKey]);

  async function waitWhileTextureLoadingPaused() {
    while (texturePauseRef.current && !textureCancelRef.current) {
      await new Promise((resolve) => window.setTimeout(resolve, 120));
    }
  }

  async function loadSelectedTextures() {
    if (textureLoadState === 'running') {
      return;
    }
    textureCancelRef.current = false;
    texturePauseRef.current = false;
    setTextureLoadState('running');
    setIsTextureModsOpen(true);

    const selectedMods = new Set(Object.entries(selectedTextureMods).filter(([, checked]) => checked).map(([modid]) => modid));
    const selectedEntries = itemPanelTranslations.entries.filter((entry) => {
      const [modid] = entry.key.split(':');
      return Boolean(modid) && selectedMods.has(modid);
    });
    if (!selectedEntries.length) {
      setTextureLoadStatus(t('textures.noModsSelected'));
      setTextureLoadState('idle');
      return;
    }

    const pending: Array<{ modid: string; raw: string }> = [];
    const seen = new Set<string>();
    selectedEntries.forEach((entry) => {
      const [modid] = entry.key.split(':');
      if (!modid) return;
      const raw = buildItemRawValue(entry.key, entry.meta);
      if (seen.has(raw)) return;
      seen.add(raw);
      if (Object.prototype.hasOwnProperty.call(itemSearchIcons, raw)) return;
      pending.push({ modid, raw });
    });

    if (!pending.length) {
      setTextureLoadStatus(t('textures.alreadyLoaded'));
      setTextureLoadState('idle');
      return;
    }

    for (let index = 0; index < pending.length; index += 1) {
      if (textureCancelRef.current) {
        setTextureLoadStatus(t('textures.cancelled'));
        setTextureLoadState('idle');
        return;
      }
      await waitWhileTextureLoadingPaused();
      if (textureCancelRef.current) {
        setTextureLoadStatus(t('textures.cancelled'));
        setTextureLoadState('idle');
        return;
      }

      const current = pending[index];
      setTextureLoadStatus(`${t('textures.loadingMod')} ${current.modid} (${index + 1}/${pending.length})`);
      try {
        const resolved = await resolveItemRaw(current.raw);
        setItemSearchIcons((icons) => ({ ...icons, [current.raw]: resolved.icon_url ?? null }));
      } catch {
        setItemSearchIcons((icons) => ({ ...icons, [current.raw]: null }));
      }
    }
    setTextureLoadStatus(t('textures.finished'));
    setTextureLoadState('idle');
  }

  function handlePauseTextureLoading() {
    texturePauseRef.current = true;
    setTextureLoadState('paused');
    setTextureLoadStatus(t('textures.paused'));
  }

  function handleResumeTextureLoading() {
    texturePauseRef.current = false;
    setTextureLoadState('running');
    setTextureLoadStatus(t('textures.resumed'));
  }

  function handleCancelTextureLoading() {
    textureCancelRef.current = true;
    texturePauseRef.current = false;
  }

  function toggleTextureModSelection(modid: string, checked: boolean) {
    setSelectedTextureMods((current) => ({ ...current, [modid]: checked }));
  }

  function setAllTextureModSelections(checked: boolean) {
    const next: Record<string, boolean> = {};
    itemPanelModSummaries.forEach((summary) => {
      next[summary.modid] = checked;
    });
    setSelectedTextureMods(next);
  }

  function applyItemSearchSuggestion(entry: ItemPanelEntry) {
    const nextRaw = applyItemCaseAlias(itemPanelRaw(entry));
    const parsed = parseRawForEditor(nextRaw);
    setItemModDraft(parsed.modid);
    setItemNameDraft(parsed.item);
    setItemMetaDraft(String(parsed.meta));
    setNbtRootDraft(parsed.nbtRoot);
    setCollapsedNbtPaths({});
    setCraftSourceDraft(nextRaw);
    setCraftSourceMode('structured');
    setItemSearchQuery(itemPanelRaw(entry));
  }

  function renderModalScaleControl(key: ModalScaleKey): JSX.Element {
    const isOpen = activeScaleControl === key;
    return (
      <div className="modal-scale-wrap">
        <button type="button" className="ghost-button modal-scale-button" aria-label={`modal-scale-${key}`} onClick={() => setActiveScaleControl((current) => current === key ? null : key)}>Масштаб</button>
        {isOpen ? (
          <div className="modal-scale-popover">
            <button type="button" className="ghost-button" aria-label={`modal-scale-${key}-down`} onClick={() => patchModalScale(key, modalScales[key] - 0.1)}>Меньше</button>
            <input aria-label={`modal-scale-${key}-range`} type="range" min="0.8" max="1.5" step="0.1" value={modalScales[key]} onChange={(event) => patchModalScale(key, Number(event.target.value))} />
            <button type="button" className="ghost-button" aria-label={`modal-scale-${key}-up`} onClick={() => patchModalScale(key, modalScales[key] + 0.1)}>Больше</button>
            <span>{Math.round(modalScales[key] * 100)}%</span>
          </div>
        ) : null}
      </div>
    );
  }

  function getCellRaw(target: CraftEditorTarget): string {
    if (target.kind === 'output') {
      return outputRaw;
    }
    return matrix[target.row]?.[target.col] ?? '';
  }

  function applyItemCaseAlias(raw: string): string {
    return applyItemCaseAliasesToRaw(raw, itemCaseAliases);
  }

  function setCellRaw(target: CraftEditorTarget, raw: string) {
    const nextValue = applyItemCaseAlias(raw);
    if (target.kind === 'output') {
      const stack = nextValue.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
      const cleanValue = stack?.[1]?.trim() || nextValue;
      const amount = stack
        ? Math.max(1, Math.min(isCubixCraftRecipeType(recipe.recipe_type) ? 1_000_000_000 : 64, Number(stack[2]) || 1))
        : recipe.output_amount ?? 1;
      const cachedIconUrl = getCachedItemIconUrl(cleanValue) ?? getCachedItemIconUrl(raw);
      setOutputRaw(cleanValue);
      setRecipe((current) => ({
        ...current,
        output: { ...current.output, raw: cleanValue },
        output_amount: amount,
        output_resolution: cachedIconUrl
          ? { item_raw: cleanValue, icon_url: cachedIconUrl, display_name: resolveCellTitle(cleanValue), strategy: 'itempanel_cache' }
          : current.output_resolution
      }));
      setSaveStatus(t('values.unsavedChanges'));
      return;
    }
    setMatrixCell(target.row, target.col, nextValue);
  }

  function setOutputAmount(value: number, recipeType = recipe.recipe_type) {
    const max = isCubixCraftRecipeType(recipeType) ? 1_000_000_000 : 64;
    const amount = Math.max(1, Math.min(max, Math.trunc(Number(value) || 1)));
    setRecipe((current) => ({ ...current, output_amount: amount }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function outputAmountWhenChangingType(nextType: string): number | null {
    const currentAmount = Math.max(1, Math.trunc(Number(recipe.output_amount) || 1));
    if (!isCubixCraftRecipeType(nextType) && currentAmount > 64) {
      if (!window.confirm(`Текущее количество результата: ${currentAmount}. Для этого типа максимум 64. Уменьшить до 64?`)) return null;
      return 64;
    }
    return currentAmount;
  }

  function changeCubeParameter(value: number) {
    setRecipe(current => ({ ...current, cube_parameter: Math.max(0, Math.min(32767, Math.round(value))) }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function changeCubeRotatable(value: boolean) {
    setRecipe(current => ({ ...current, cube_rotatable: value }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function setGridSize(size: number, forcedMode?: RecipeCraftMode) {
    if ((matrix.length === 18 || size === 18) && size !== matrix.length) {
      const lost = matrix.some((row, r) => row.some((cell, c) =>
        cell && cell !== 'null' && (r >= Math.min(size, 3) || c >= Math.min(size, 3))));
      if (lost && !window.confirm('Сохранится только общая часть передней грани и верстака. Продолжить?')) return;
    }
    const nextSize = normalizeGridSize(Number(size));
    const nextMatrix = resizeMatrix(matrix.length === 18 || nextSize === 18 ? matrix.slice(0, 3) : matrix, nextSize);
    const nextRecipeType = recipeTypeFromCraftMode(forcedMode ?? recipeCraftMode, nextSize);
    const nextOutputAmount = outputAmountWhenChangingType(nextRecipeType);
    if (nextOutputAmount === null) return;
    if (nextSize === 18) setStrictBinding(true);
    const nextBindingMode = nextSize === 18 || nextRecipeType === 'cubixcraft_shaped' ? 'strict' : nextRecipeType === 'ct_shapeless' ? 'soft' : recipeBindingMode;
    setMatrix(nextMatrix);
    if (nextRecipeType === 'ct_shapeless') {
      setStrictBinding(false);
    }
    setRecipe((current) => ({
      ...current,
      recipe_type: nextRecipeType,
      binding_mode: nextBindingMode,
      grid_w: nextSize === 18 ? 3 : nextSize,
      grid_h: nextSize,
      output_amount: nextOutputAmount,
      matrix: nextMatrix.map((row) => row.map((raw) => ({ raw })))
    }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function setRecipeCraftMode(mode: RecipeCraftMode) {
    if (matrix.length === 18) return;
    const currentSize = normalizeGridSize(visibleGridSize);
    const nextSize = mode === 'shapeless' && currentSize === 9 ? 3 : currentSize;
    const nextRecipeType = recipeTypeFromCraftMode(mode, nextSize);
    const nextOutputAmount = outputAmountWhenChangingType(nextRecipeType);
    if (nextOutputAmount === null) return;
    const nextMatrix = nextSize === matrix.length ? matrix : resizeMatrix(matrix, nextSize);
    const nextBindingMode = nextSize === 18 || nextRecipeType === 'cubixcraft_shaped' ? 'strict' : nextRecipeType === 'ct_shapeless' ? 'soft' : recipeBindingMode;
    setMatrix(nextMatrix);
    if (nextRecipeType === 'ct_shapeless') {
      setStrictBinding(false);
    }
    setRecipe((current) => ({
      ...current,
      recipe_type: nextRecipeType,
      binding_mode: nextBindingMode,
      grid_w: nextSize === 18 ? 3 : nextSize,
      grid_h: nextSize,
      output_amount: nextOutputAmount,
      matrix: nextMatrix.map((row) => row.map((raw) => ({ raw })))
    }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function setRecipeBindingMode(nextBindingMode: RecipeBindingMode) {
    if (matrix.length === 18 || isCubixCraftRecipeType(recipe.recipe_type)) return;
    setStrictBinding(nextBindingMode === 'strict');
    setRecipe((current) => ({
      ...current,
      binding_mode: nextBindingMode
    }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function copyCurrentCraftBody() {
    const template = saveCraftBodyTemplate({
      schemaVersion: 1,
      recipeType: recipe.recipe_type, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable,
      recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount,
      bindingMode: recipeBindingMode,
      matrix: cloneMatrix(matrix),
      copiedAt: Date.now()
    });
    setCraftBodyTemplate(template);
    setStatus(`Тело крафта скопировано: ${template.matrix.length}x${maxGridWidth(template.matrix)}.`);
  }

  function pasteCraftBody() {
    const template = craftBodyTemplate ?? loadCraftBodyTemplate();
    if (!template) {
      setStatus('Сначала скопируйте тело крафта.');
      return;
    }
    const size = normalizeGridSize(Math.max(template.matrix.length, maxGridWidth(template.matrix), 3));
    const nextMatrix = resizeMatrix(template.matrix, size);
    const nextRecipeType = template.recipeType === 'ct_shapeless' && size === 9 ? 'ct_shaped' : template.recipeType;
    const nextBindingMode: RecipeBindingMode = nextRecipeType === 'ct_shapeless' ? 'soft' : template.bindingMode;
    setCraftBodyTemplate(template);
    setMatrix(nextMatrix);
    setStrictBinding(nextBindingMode === 'strict');
    setRecipe((current) => ({
      ...current,
      recipe_type: nextRecipeType,
      binding_mode: nextBindingMode,
      grid_w: size === 18 ? 3 : size,
      cube_parameter: template.cubeParameter,
      cube_rotatable: template.cubeRotatable,
      recipe_group: template.recipeGroup,
      preferred: template.preferred,
      output_amount: template.outputAmount,
      grid_h: size,
      matrix: nextMatrix.map((row) => row.map((raw) => ({ raw })))
    }));
    setSaveStatus(t('values.unsavedChanges'));
    setStatus(`Тело крафта вставлено, output оставлен: ${outputRaw}.`);
  }

  function handleRecipeItemDrop(target: CraftEditorTarget, raw: string) {
    const normalized = normalizeRecipeIngredientRaw(raw, recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
    if (!normalized) return;
    setCellRaw(target, normalized);
  }

  function emitMobilePlacementEvent(type: MobilePlacementEventType, source?: MobileItemSource, raw?: string | null, reason?: string) {
    mobilePlacementRevisionRef.current += 1;
    const nextSignal: MobilePlacementSignal = {
      id: mobilePlacementRevisionRef.current,
      type,
      source,
      raw: raw ?? null,
      reason,
      scopeKey: `${authUser.email}:${activeServerId ?? 'none'}:${workspaceTab}`
    };
    setMobilePlacementSignals((current) => [...current.slice(-63), nextSignal]);
  }

  function pickHeldItem(raw: string, source: MobileItemSource) {
    const nextRaw = normalizeRecipeIngredientRaw(applyItemCaseAlias(raw), recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
    if (!nextRaw) return;
    setHeldItemRaw(nextRaw);
    const type: MobilePlacementEventType = source === 'nei'
      ? 'PICK_FROM_NEI'
      : source === 'favorites'
        ? 'PICK_FROM_FAVORITES'
        : source === 'craft'
          ? 'PICK_FROM_GRID'
          : 'PICK_FROM_OTHER';
    emitMobilePlacementEvent(type, source, nextRaw);
  }

  function cancelMobilePlacementSession(reason: string) {
    emitMobilePlacementEvent('CANCEL_SESSION', undefined, null, reason);
  }

  function cancelHeldItem(reason: string) {
    setHeldItemRaw(null);
    emitMobilePlacementEvent('CANCEL_SESSION', undefined, null, reason);
  }

  function releaseHeldItem(reason: 'background' | 'button') {
    if (!heldItemRaw) return;
    setHeldItemRaw(null);
    emitMobilePlacementEvent(reason === 'background' ? 'RELEASE_ON_BACKGROUND' : 'RELEASE_BY_BUTTON', undefined, null, reason);
  }

  function setHeldItemFromExternal(raw: string | null, reason = 'external') {
    if (!raw) {
      cancelHeldItem(reason);
      return;
    }
    pickHeldItem(raw, 'other');
  }

  function openLayoutSettings() {
    cancelMobilePlacementSession('settings-opened');
    setSettingsFocus(undefined);
    setIsLayoutSettingsOpen(true);
  }

  function enterHypercubeWorkspace() {
    const nextMatrix = resizeMatrix([], 18);
    applyRecipe({ ...defaultRecipe, recipe_type: 'hypercube', binding_mode: 'strict', grid_w: 3, grid_h: 18,
      cube_parameter: 0, cube_rotatable: false, output: { raw: '' }, matrix: nextMatrix.map(row => row.map(raw => ({ raw }))) }, '');
    setRecipeBackHistory([]);
    setRecipeForwardHistory([]);
    setSimilarRecipes(null);
    setSaveStatus(t('values.draft'));
  }

  function changeWorkspaceTab(nextTab: WorkspaceTab) {
    if(!workspaceTabs.some(t=>t.id===nextTab))return;
    if(nextTab==='recipe'&&hideStandaloneDrafts){nextTab='editor';setDraftFocusRequest(current=>current+1);}
    if(nextTab==='itemdb')setSpecialWorkspace('itemdb');
    if (nextTab !== 'bestiary' && bestiaryRoute) finishBestiaryLink();
    if (nextTab !== workspaceTab) cancelMobilePlacementSession('workspace-tab-changed');
    setWorkspaceTab(nextTab);
  }

  function setMatrixCell(row: number, col: number, raw: string | null) {
    const nextRaw = raw === null || raw === '' || raw === 'null' ? null : applyItemCaseAlias(raw);
    if (!nextRaw && (row >= matrix.length || col >= (matrix[row]?.length ?? 0))) return;
    setMatrix(current => writeDisplayedCell(current, recipe.recipe_type,row,col,Boolean(nextRaw),()=>null,()=>nextRaw));
    setRecipe(current => {
      const next = writeDisplayedCell(current.matrix,current.recipe_type,row,col,Boolean(nextRaw),()=>({raw:null}),cell=>({raw:nextRaw,resolution:cell.raw===nextRaw?cell.resolution:null}));
      return {...current,matrix:next,grid_h:next.length,grid_w:Math.max(0,...next.map(line=>line.length))};
    });
    setSaveStatus(t('values.unsavedChanges'));
  }

  function setCubixCellQuantity(row: number, col: number, amount: number) {
    const raw = matrix[row]?.[col];
    if (!raw) return;
    const base = raw.replace(/\s*\*\s*\d+\s*$/s, '').trim();
    const next = amount <= 1 ? base : `${base} * ${Math.max(1, Math.min(1_000_000_000, Math.trunc(amount)))}`;
    setMatrixCell(row, col, next);
  }

  function handleCraftCellClick(row: number, col: number) {
    const currentRaw = matrix[row]?.[col] ?? null;
    if (heldItemRaw) {
      setCellRaw({ kind: 'cell', row, col }, heldItemRaw);
      emitMobilePlacementEvent('PLACE_ITEM', 'craft', heldItemRaw);
      return;
    }
    if (currentRaw) {
      pickHeldItem(String(currentRaw), 'craft');
      setMatrixCell(row, col, null);
    }
  }

  function handleCraftCellContextMenu(row: number, col: number, event?: MouseEvent) {
    const currentRaw = matrix[row]?.[col] ?? null;
    if (event?.ctrlKey && currentRaw) {
      openCustomItemEditor(String(currentRaw), 'user', 'local', { kind: 'cell', row, col });
      return;
    }
    setMatrixCell(row, col, null);
  }

  function handleCraftOutputClick() {
    if (!heldItemRaw) {
      return;
    }
    handleRecipeItemDrop({ kind: 'output' }, heldItemRaw);
  }

  function handleNeiItemPick(raw: string, source: MobileItemSource = 'nei') {
    const nextRaw = normalizeRecipeIngredientRaw(applyItemCaseAlias(raw), recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
    setTouchItemInspection(null);
    if (heldItemRaw === nextRaw) {
      cancelHeldItem('same-item-toggle');
      return;
    }
    pickHeldItem(nextRaw, source);
  }

  function openNeiItemActions(raw: string, x: number, y: number) {
    setTouchItemInspection(null);
    setNeiContextMenu({ raw, x, y });
  }

  function inspectNeiItem(raw: string, x: number, y: number, entry?: ItemPanelEntry | null) {
    setNeiContextMenu(null);
    updateHoveredItemRaw(raw);
    setTouchItemInspection({ raw, x, y, entry });
  }

  function handleNeiItemTaskPrefill(raw: string) {
    const nextRaw = applyItemCaseAlias(raw);
    const title = resolveCellTitle(nextRaw) || resolveCellTitle(raw) || nextRaw;
    setTaskPrefillItem({ raw: nextRaw, title, nonce: Date.now() });
    cancelMobilePlacementSession('open-task-panel');
    changeWorkspaceTab('tasks');
    setNeiContextMenu(null);
    setStatus(`Предмет добавлен в новую задачу: ${title}`);
  }

  function createBlankRecipeForOutput(raw: string): RecipeView {
    const nextRaw = applyItemCaseAlias(raw);
    const iconUrl = getCachedItemIconUrl(nextRaw) ?? getCachedItemIconUrl(raw);
    return {
      ...defaultRecipe,
      output: { raw: nextRaw },
      output_resolution: iconUrl
        ? { item_raw: nextRaw, icon_url: iconUrl, display_name: resolveCellTitle(nextRaw), strategy: 'itempanel_cache' }
        : null,
      matrix: defaultMatrix.map((row) => row.map((cell) => ({ raw: cell }))),
      source: { kind: 'generated', path: null }
    };
  }

  function openBlankRecipeForItem(raw: string) {
    const nextRecipe = createBlankRecipeForOutput(raw);
    applyRecipe(nextRecipe, '', { rememberCurrent: true });
    setSimilarRecipes(null);
    cancelHeldItem('open-blank-recipe');
    changeWorkspaceTab('editor');
    setStatus(`Рецепт для ${nextRecipe.output.raw} не найден. Открыт пустой крафт с этим output.`);
    setLastParseResult(nextRecipe.recipe_type);
    setLastApiStatus(t('values.ok'));
  }

  function findUploadedDraftRecipeBlock(raw: string): UploadedDraftRecipeMatch | null {
    for (const key of recipeLookupKeysForRaw(raw)) {
      const match = uploadedDraftRecipeIndex.get(key);
      if (match) return match;
    }
    return collectLoadedDraftRecipeMatches(raw, 'output')[0] ?? null;
  }

  function findUploadedDraftRecipeUses(raw: string): UploadedDraftRecipeMatch[] {
    const matches: UploadedDraftRecipeMatch[] = [];
    const seen = new Set<string>();
    for (const key of recipeLookupKeysForRaw(raw)) {
      const keyMatches = uploadedDraftIngredientIndex.get(key) ?? [];
      keyMatches.forEach((match) => {
        const matchKey = `${match.sourceId}:${match.block}`;
        if (seen.has(matchKey)) return;
        seen.add(matchKey);
        matches.push(match);
      });
    }
    collectLoadedDraftRecipeMatches(raw, 'ingredient').forEach((match) => {
      const matchKey = `${match.sourceId}:${match.block}`;
      if (seen.has(matchKey)) return;
      seen.add(matchKey);
      matches.push(match);
    });
    return matches;
  }

  function collectLoadedDraftRecipeMatches(raw: string, kind: 'output' | 'ingredient'): UploadedDraftRecipeMatch[] {
    const activeKeys = new Set(recipeLookupKeysForRaw(raw));
    const matches: UploadedDraftRecipeMatch[] = [];
    const seen = new Set<string>();
    const pushMatches = (
      sourceId: string,
      sourceName: string,
      block: string,
      candidateRaws: string[],
      extras?: Pick<UploadedDraftRecipeMatch, 'createdByEmail' | 'templateId'>
    ) => {
      candidateRaws.forEach((candidateRaw) => {
        const isMatch = recipeLookupKeysForRaw(candidateRaw).some((key) => activeKeys.has(key));
        if (!isMatch) return;
        const matchKey = `${sourceId}:${kind}:${block}:${candidateRaw}`;
        if (seen.has(matchKey)) return;
        seen.add(matchKey);
        matches.push({ sourceId, sourceName, block, matchedRaw: candidateRaw, ...extras });
      });
    };

    recipeDraftTemplates.forEach((template) => {
      pushMatches(
        template.id,
        template.name,
        template.sourceText,
        kind === 'output'
          ? collectRecipeOutputRaws(template.sourceText)
          : collectRecipeIngredientRaws(template.sourceText),
        { createdByEmail: template.createdByEmail, templateId: template.id }
      );
    });
    uploadedDrafts.forEach((draft) => {
      collectRecipeBlocks(draft.text).forEach((block) => {
        pushMatches(
          draft.id,
          draft.name,
          block,
          kind === 'output'
            ? collectRecipeOutputRaws(block)
            : collectRecipeIngredientRaws(block)
        );
      });
    });
    return matches;
  }

  async function parseUploadedDraftRecipeMatches(raw: string, matches: UploadedDraftRecipeMatch[]): Promise<RecipeView[]> {
    if (!matches.length) return [];
    const startedAt = performance.now();
    const parsedMatches = await Promise.all(matches.map(async (match) => {
      try {
        const result = await parseText(match.block);
        if (!result.recipe) {
          logHotkeyDebug('uploaded draft uses parse returned no recipe', { raw, draft: match.sourceName, matchedRaw: match.matchedRaw }, 'warning');
          return null;
        }
        return {
          ...result.recipe,
          source: { ...result.recipe.source, path: match.sourceName }
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        logHotkeyDebug('uploaded draft uses parse failed', { raw, draft: match.sourceName, matchedRaw: match.matchedRaw, error: message }, 'error');
        return null;
      }
    }));
    const recipes = parsedMatches.filter((recipe): recipe is RecipeView => Boolean(recipe));
    logHotkeyDebug('uploaded draft uses parsed', { raw, candidates: matches.length, matches: recipes.length, durationMs: elapsedMs(startedAt) }, recipes.length ? 'success' : 'warning');
    return recipes;
  }

  async function openRecipeFromUploadedDraft(raw: string, knownMatch?: UploadedDraftRecipeMatch): Promise<boolean> {
    const match = knownMatch ?? findUploadedDraftRecipeBlock(raw);
    if (!match) {
      logHotkeyDebug('uploaded draft lookup response', { raw, matches: 0 }, 'warning');
      return false;
    }
    logHotkeyDebug('uploaded draft match found', { raw, draft: match.sourceName, matchedRaw: match.matchedRaw }, 'success');
    setSelectedDraftId(match.sourceId);
    const parseStartedAt = performance.now();
    const result = await parseText(match.block);
    logHotkeyDebug('uploaded draft parse completed', { raw, draft: match.sourceName, durationMs: elapsedMs(parseStartedAt) }, 'success');
    if (!result.recipe) {
      logHotkeyDebug('uploaded draft parse returned no recipe', { raw, draft: match.sourceName }, 'warning');
      return false;
    }
    const recipeFromDraft: RecipeView = {
      ...result.recipe,
      source: { ...result.recipe.source, path: match.sourceName }
    };
    applyRecipe(recipeFromDraft, match.block, { rememberCurrent: true });
    setSimilarRecipes(null);
    cancelHeldItem('open-uploaded-draft');
    changeWorkspaceTab('editor');
    setStatus(`Открыт локальный черновик ${recipeFromDraft.output.raw} из ${match.sourceName}.`);
    setLastParseResult(recipeFromDraft.recipe_type);
    setLastApiStatus(t('values.ok'));
    logHotkeyDebug('uploaded draft recipe applied', { raw, outputRaw: recipeFromDraft.output.raw, draft: match.sourceName }, 'success');
    return true;
  }

  function inspectActiveItemRaw(): ActiveItemInspection {
    const hoveredRef = hoveredItemRawRef.current?.trim() || null;
    const hoveredStateValue = hoveredItemRaw?.trim() || null;
    const point = cursorPointRef.current;
    const target = typeof document.elementFromPoint === 'function'
      ? document.elementFromPoint(point.x, point.y)
      : null;
    const itemElement = target?.closest<HTMLElement>('[data-item-raw]') ?? null;
    const domRaw = itemElement?.dataset.itemRaw?.trim() || null;
    const heldRaw = heldItemRaw?.trim() || null;
    const raw = hoveredRef || hoveredStateValue || domRaw || heldRaw || null;
    const source = hoveredRef
      ? 'hover-ref'
      : hoveredStateValue
        ? 'hover-state'
        : domRaw
          ? 'dom'
          : heldRaw
            ? 'held'
            : 'none';
    return {
      raw,
      source,
      hoveredRef,
      hoveredState: hoveredStateValue,
      domRaw,
      heldRaw,
      pointElement: describeElement(target),
      itemElement: describeElement(itemElement),
      cursor: `${Math.round(point.x)},${Math.round(point.y)}`
    };
  }

  async function openRecipeForItem(raw: string) {
    const normalizedRaw = raw.trim();
    if (!normalizedRaw) {
      logHotkeyDebug('recipe lookup stopped: empty raw', { raw }, 'warning');
      return;
    }
    const requestId=++serverRecipeRequestRef.current;setServerLookupNotice('');
    const lookupServer=itemPricesServerRef.current??'hitech';
    logHotkeyDebug('recipe lookup started', { raw: normalizedRaw });
    setStatus(`Ищу рецепт для ${normalizedRaw}...`);
    setLastApiStatus(t('values.pending'));
    try {
      const lookupKeys = recipeLookupKeysForRaw(normalizedRaw);
      const draftMatch = findUploadedDraftRecipeBlock(normalizedRaw);
      const hasKnownBackendMatch = lookupKeys.some((lookupRaw) => recipeAvailability[lookupRaw] === true);
      if (draftMatch && !hasKnownBackendMatch) {
        logHotkeyDebug('uploaded draft cache hit', { raw: normalizedRaw, draft: draftMatch.sourceName, matchedRaw: draftMatch.matchedRaw }, 'success');
        if (await openRecipeFromUploadedDraft(normalizedRaw, draftMatch)) {
          return;
        }
      }

      const lookupResults = await Promise.all(lookupKeys.map(async (lookupRaw) => {
        const searchStartedAt = performance.now();
        const result = await searchRecipesByOutput(lookupRaw);
        logHotkeyDebug('recipe lookup response', { raw: lookupRaw, requestedRaw: normalizedRaw, matches: result.matches.length, durationMs: elapsedMs(searchStartedAt) }, result.matches.length ? 'success' : 'warning');
        return { lookupRaw, result };
      }));
      const backendMatches = mergeRecipeMatches(...lookupResults.map(({ result }) => result.matches));
      const match = backendMatches[0];
      const parsed=parseItemRaw(normalizedRaw);
      const exactServerLookup=Boolean(parsed&&!parsed.wildcardMeta&&!rawHasNbtTag(normalizedRaw));
      const serverRows=exactServerLookup?lookupResults.flatMap(({result})=>result.server_matches??[]):[];
      const distinctRows=[...new Map(serverRows.map(row=>[`${row.run_id}:${row.id}`,row])).values()];
      const foundServer=exactServerLookup&&(distinctRows.length>0||lookupResults.some(({result})=>(result.server_total??0)>0));
      if (!match) {
        logHotkeyDebug('backend lookup empty, checking uploaded drafts', { raw: normalizedRaw, keys: lookupKeys.join(', ') }, 'warning');
        if (await openRecipeFromUploadedDraft(normalizedRaw, draftMatch ?? undefined)) {
          return;
        }
        if(foundServer){
          let reason='Состав серверного рецепта пока не загружен или не раскрыт.';
          if(!canCreateTemplates&&!canEditRecipes){setServerLookupNotice('Рецепт есть на сервере. Просмотрите его в каталоге сервера.');setStatus('Рецепт есть на сервере. Просмотрите его в каталоге сервера.');setLastApiStatus(t('values.ok'));return;}
          for(const row of distinctRows.filter(row=>row.has_detail).slice(0,20)){
            if(serverRecipeRequestRef.current!==requestId||(itemPricesServerRef.current??'hitech')!==lookupServer)return;
            try{
              const preview=await readServerRecipeEditorPreview(lookupServer,row.run_id,row.id);
              if(serverRecipeRequestRef.current!==requestId||(itemPricesServerRef.current??'hitech')!==lookupServer)return;
              if(preview.supported&&preview.recipe){openServerRecipePreview(preview,requestId);return;}
              reason=preview.reason||reason;
            }catch(error){reason=error instanceof Error?error.message:String(error);}
          }
          if(serverRecipeRequestRef.current===requestId&&(itemPricesServerRef.current??'hitech')===lookupServer){
            setServerLookupNotice(`Рецепт есть на сервере. ${reason} Откройте каталог сервера для просмотра.`);
            setStatus(`Рецепт есть на сервере. ${reason} Откройте каталог сервера для просмотра.`);
            setLastApiStatus(t('values.ok'));
          }
          return;
        }
        openBlankRecipeForItem(normalizedRaw);
        return;
      }
      setSimilarRecipes(backendMatches.length > 1 ? { raw: normalizedRaw, matches: backendMatches, index: 0 } : null);
      applyRecipe(match, undefined, { rememberCurrent: true });
      if(foundServer)setServerAlternatives({raw:match.output.raw,serverId:lookupServer,total:Math.max(distinctRows.length,...lookupResults.map(({result})=>result.server_total??0)),items:distinctRows});
      logHotkeyDebug('recipe applied', { requestedRaw: normalizedRaw, outputRaw: match.output.raw, recipeUid: match.recipe_uid, sourcePath: match.source.path ?? 'Recipes', matches: backendMatches.length }, 'success');
      cancelHeldItem('open-recipe');
      changeWorkspaceTab('editor');
      setStatus(backendMatches.length > 1
        ? `Открыт рецепт 1/${backendMatches.length}: ${match.output.raw} из ${match.source.path ?? 'Recipes'}.`
        : `Открыт рецепт ${match.output.raw} из ${match.source.path ?? 'Recipes'}.`);
      setLastParseResult(match.recipe_type);
      setLastApiStatus(t('values.ok'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logHotkeyDebug('recipe lookup failed', { raw: normalizedRaw, error: message }, 'error');
      setStatus(`Не удалось открыть рецепт для ${normalizedRaw}: ${message}`);
      setLastApiStatus(t('values.error'));
    }
  }

  async function openRecipeUsesForItem(raw: string) {
    const normalizedRaw = raw.trim();
    if (!normalizedRaw) {
      logHotkeyDebug('uses lookup stopped: empty raw', { raw }, 'warning');
      return;
    }
    logHotkeyDebug('uses lookup started', { raw: normalizedRaw });
    setRecipeUsesModal({ raw: normalizedRaw, matches: [], page: 0, status: 'loading' });
    setStatus(`Ищу, где используется ${normalizedRaw}...`);
    setLastApiStatus(t('values.pending'));
    try {
      const localUseMatches = findUploadedDraftRecipeUses(normalizedRaw);
      logHotkeyDebug('uploaded draft uses candidates', { raw: normalizedRaw, matches: localUseMatches.length }, localUseMatches.length ? 'success' : 'warning');
      const backendStartedAt = performance.now();
      const backendLookup = searchRecipesUsingItem(normalizedRaw);
      const localRecipes = await parseUploadedDraftRecipeMatches(normalizedRaw, localUseMatches);
      if (localRecipes.length) {
        setRecipeUsesModal((current) => (
          current?.raw === normalizedRaw
            ? { raw: normalizedRaw, matches: localRecipes, page: 0, status: 'ready' }
            : current
        ));
      }
      const result = await backendLookup;
      logHotkeyDebug('uses lookup response', { raw: normalizedRaw, matches: result.matches.length, durationMs: elapsedMs(backendStartedAt) }, result.matches.length ? 'success' : 'warning');
      const matches = mergeRecipeMatches(result.matches, localRecipes);
      setRecipeUsesModal((current) => (
        current?.raw === normalizedRaw
          ? { raw: normalizedRaw, matches, page: 0, status: 'ready' }
          : current
      ));
      setStatus(matches.length
        ? `Найдено применений для ${normalizedRaw}: ${matches.length}.`
        : `${normalizedRaw} не найден в ингредиентах рецептов.`);
      setLastApiStatus(t('values.ok'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      logHotkeyDebug('uses lookup failed', { raw: normalizedRaw, error: message }, 'error');
      setRecipeUsesModal((current) => (
        current?.raw === normalizedRaw
          ? { raw: normalizedRaw, matches: [], page: 0, status: 'error', error: message }
          : current
      ));
      setStatus(`Не удалось найти применения для ${normalizedRaw}: ${message}`);
      setLastApiStatus(t('values.error'));
    }
  }

  function openNeiContextRecipe(raw: string) {
    setNeiContextMenu(null);
    setTouchItemInspection(null);
    void openRecipeForItem(raw);
  }

  function openNeiContextUses(raw: string) {
    setNeiContextMenu(null);
    setTouchItemInspection(null);
    void openRecipeUsesForItem(raw);
  }

  function openRecipeFromUses(recipeToOpen: RecipeView) {
    applyRecipe(recipeToOpen, undefined, { rememberCurrent: true });
    setSimilarRecipes(null);
    cancelHeldItem('open-recipe-uses');
    changeWorkspaceTab('editor');
    setRecipeUsesModal(null);
    setStatus(`Открыт рецепт ${recipeToOpen.output.raw} из ${recipeToOpen.source.path ?? 'Recipes'}.`);
    setLastParseResult(recipeToOpen.recipe_type);
  }

  function openServerRecipePreview(preview:ServerRecipeEditorPreview, requestId?:number):boolean {
    if(requestId!==undefined&&serverRecipeRequestRef.current!==requestId)return false;
    if(!canCreateTemplates&&!canEditRecipes)return false;
    if(preview.server_id!==(itemPricesServerRef.current??'hitech')||!preview.supported||!preview.recipe||preview.recipe.recipe_uid!=='new-recipe'||preview.recipe.source.kind!=='server_snapshot')return false;
    const current=editorNavigationRef.current;
    const dirty=current.recipe.source.kind==='generated'||current.recipe.source.kind==='server_snapshot'||/unsaved|не сохран|измен|чернов/i.test(String(current.saveStatus??''));
    if(dirty&&!window.confirm('В текущем рецепте есть несохранённые изменения. Открыть копию серверного рецепта и заменить их?')){setServerLookupNotice('Открытие серверного рецепта отменено.');setStatus('Открытие серверного рецепта отменено.');return false;}
    if(preview.server_id!==(itemPricesServerRef.current??'hitech'))return false;
    serverRecipeRequestRef.current+=1;
    const next:RecipeView={...preview.recipe,recipe_uid:'new-recipe',remove_template:null,
      source:{kind:'server_snapshot',path:null,server_id:preview.server_id,run_id:preview.run_id,recipe_id:preview.id}};
    const same=current.recipe.source.kind==='server_snapshot'&&current.recipe.source.run_id===preview.run_id&&current.recipe.source.recipe_id===preview.id&&current.recipe.source.server_id===preview.server_id;
    if(!same){setRecipeBackHistory(history=>[...history,{recipe:current.recipe,input:current.input}].slice(-40));setRecipeForwardHistory([]);}
    setRemoveTemplateSelection(current=>({...current,[removeTemplateKeyForRaw(next.output.raw)]:'none'}));
    setIsSaveConflictModalOpen(false);setSaveConflictMatches([]);setIsCloudSaveModalOpen(false);
    applyRecipe(next,'');setSimilarRecipes(null);
    cancelHeldItem('open-server-recipe-copy');setEditorFocusRevision(revision=>revision+1);changeWorkspaceTab('editor');
    setStatus(`Открыта копия серверного рецепта ${next.output.raw}. Сохранение создаст новый рецепт сайта.`);
    setLastParseResult(next.recipe_type);setLastApiStatus(t('values.ok'));
    return true;
  }

  async function openServerAlternative(runId:string,id:string){
    if(!serverAlternatives||openingServerAlternative)return;
    const server=serverAlternatives.serverId;
    const requestId=++serverRecipeRequestRef.current;
    setOpeningServerAlternative(id);setServerAlternativeError('');
    try{
      const preview=await readServerRecipeEditorPreview(server,runId,id);
      if(serverRecipeRequestRef.current!==requestId||(itemPricesServerRef.current??'hitech')!==server)return;
      if(preview.supported&&preview.recipe)openServerRecipePreview(preview,requestId);
      else setServerAlternativeError(preview.reason||'Перенос этого рецепта недоступен.');
    }catch(error){if(serverRecipeRequestRef.current===requestId)setServerAlternativeError(error instanceof Error?error.message:String(error));}
    finally{setOpeningServerAlternative(null);}
  }

  async function openRecipeFromCatalog(recipeUid: string, expectedServer?: string) {
    serverRecipeRequestRef.current+=1;
    const statusText = String(saveStatus ?? '');
    const hasUnsavedChanges = recipe.source.kind === 'generated'
      || /unsaved|не сохран|измен|чернов/i.test(statusText);
    if (hasUnsavedChanges && !window.confirm('В текущем рецепте есть несохранённые изменения. Открыть другой рецепт и заменить их?')) {
      return false;
    }
    if (expectedServer && (itemPricesServerRef.current ?? 'hitech') !== expectedServer) return false;
    const nextRecipe = await getRecipeByUid(recipeUid);
    if (expectedServer && (itemPricesServerRef.current ?? 'hitech') !== expectedServer) return false;
    applyRecipe(nextRecipe, '', { rememberCurrent: true });
    setSimilarRecipes(null);
    cancelHeldItem('open-recipe-catalog');
    changeWorkspaceTab('editor');
    setStatus(`Открыт рецепт ${nextRecipe.output.raw} из ${nextRecipe.source.path ?? 'каталога'}.`);
    setLastParseResult(nextRecipe.recipe_type);
    setLastApiStatus(t('values.ok'));
    return true;
  }

  useEffect(() => {
    const openResourceRecipe = (event: Event) => {
      const detail = (event as CustomEvent<{uid?: string; serverId?: string}>).detail;
      if (!detail?.uid || detail.serverId !== (activeServerId ?? 'hitech')) return;
      void openRecipeFromCatalog(detail.uid, detail.serverId).then(opened => {
        if (opened) setSpecialWorkspace(null);
      }).catch(error => setStatus(error instanceof Error ? error.message : 'Не удалось открыть рецепт'));
    };
    window.addEventListener('cubixrecipes:open-resource-recipe', openResourceRecipe);
    return () => window.removeEventListener('cubixrecipes:open-resource-recipe', openResourceRecipe);
  });

  function changeRecipeUsesPage(direction: -1 | 1) {
    setRecipeUsesModal((current) => {
      if (!current) return current;
      const pageCount = Math.max(1, current.matches.length);
      return { ...current, page: clamp(current.page + direction, 0, pageCount - 1) };
    });
  }

  function changeSimilarRecipe(direction: -1 | 1) {
    if (!similarRecipes) return;
    const nextIndex = clamp(similarRecipes.index + direction, 0, similarRecipes.matches.length - 1);
    if (nextIndex === similarRecipes.index) return;
    const nextRecipe = similarRecipes.matches[nextIndex];
    setSimilarRecipes({ ...similarRecipes, index: nextIndex });
    applyRecipe(nextRecipe);
    cancelHeldItem('change-similar-recipe');
    changeWorkspaceTab('editor');
    setStatus(`Открыт похожий рецепт ${nextIndex + 1}/${similarRecipes.matches.length}: ${nextRecipe.output.raw} из ${nextRecipe.source.path ?? 'Recipes'}.`);
    setLastParseResult(nextRecipe.recipe_type);
    setLastApiStatus(t('values.ok'));
  }

  function restoreRecipeFromHistory(direction: -1 | 1) {
    cancelMobilePlacementSession('history-navigation');
    if (direction === -1) {
      const previous = recipeBackHistory[recipeBackHistory.length - 1];
      if (!previous) return;
      setRecipeBackHistory((current) => current.slice(0, -1));
      setRecipeForwardHistory((current) => [createRecipeHistoryEntry(), ...current].slice(0, 40));
      applyRecipe(previous.recipe, previous.input);
      setSimilarRecipes(null);
      changeWorkspaceTab('editor');
      setStatus(`Открыт предыдущий рецепт ${previous.recipe.output.raw}.`);
      setLastParseResult(previous.recipe.recipe_type);
      return;
    }
    const next = recipeForwardHistory[0];
    if (!next) return;
    setRecipeForwardHistory((current) => current.slice(1));
    setRecipeBackHistory((current) => [...current, createRecipeHistoryEntry()].slice(-40));
    applyRecipe(next.recipe, next.input);
    setSimilarRecipes(null);
    changeWorkspaceTab('editor');
    setStatus(`Открыт следующий рецепт ${next.recipe.output.raw}.`);
    setLastParseResult(next.recipe.recipe_type);
  }

  function handleHeldItemOutsideMouseDown(event: MouseEvent<HTMLElement>) {
    if (neiContextMenu) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.nei-context-menu')) {
        setNeiContextMenu(null);
      }
    }
    if (touchItemInspection) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.mobile-item-inspection')) {
        setTouchItemInspection(null);
      }
    }
    if (draftTemplateContextMenu) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.draft-template-context-menu')) {
        setDraftTemplateContextMenu(null);
      }
    }
    if (cloudContextMenu) {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.cloud-file-context-menu')) {
        setCloudContextMenu(null);
      }
    }
    if (!heldItemRaw || event.button !== 0) {
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (!target) {
      return;
    }
    if (target.closest('.mobile-crafts-workspace')) {
      // MobileCraftsWorkspace owns the explicit safe-background gesture. The
      // app-level desktop fallback must not turn every mobile click into a
      // release or cause click-through after the sheet returns.
      return;
    }
    if (target.closest('.grid-cell, .nei-item, .draft-item-button, .craft-output-slot, .held-item-cursor')) {
      return;
    }
    cancelHeldItem('desktop-background');
  }

  function handleHeldItemContextMenu(event: MouseEvent<HTMLElement>) {
    if (!heldItemRaw) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    logAppDebug('ui', 'held item cleared by right click', { raw: heldItemRaw }, 'info');
    cancelHeldItem('context-menu');
  }

  function getContextMenuStyle(x: number, y: number, options?: { width?: number; height?: number }): CSSProperties {
    const width = options?.width ?? 230;
    const height = options?.height ?? 178;
    const padding = 8;
    const viewportWidth = typeof window === 'undefined' ? width + padding * 2 : window.innerWidth;
    const viewportHeight = typeof window === 'undefined' ? height + padding * 2 : window.innerHeight;
    return {
      left: clamp(x, padding, Math.max(padding, viewportWidth - width - padding)),
      top: clamp(y, padding, Math.max(padding, viewportHeight - height - padding))
    };
  }

  function changeNeiPage(direction: -1 | 1) {
    setNeiPage((current) => clamp(current + direction, 0, neiPageCount - 1));
  }

  function changeDraftItemPage(direction: -1 | 1) {
    setDraftItemPage((current) => clamp(current + direction, 0, draftItemPageCount - 1));
  }

  function isParseableInput(value: string) {
    const trimmed = value.trim();
    return trimmed.includes('CubeWorkbench.addRecipe') || trimmed.includes('.addShaped') || trimmed.includes('.addShapeless') || (trimmed.startsWith('<') && trimmed.endsWith('>'));
  }

  function handleInputChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setInput(event.target.value);
  }

  function handleInputPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = event.clipboardData.getData('text');
    setInput(pasted);
    event.preventDefault();
  }

  async function handleParse(value: string, options?: { syncInput?: boolean }) {
    const syncInput = options?.syncInput ?? true;
    const normalizedValue = value.trim();
    if (syncInput) {
      setInput(value);
    }
    lastRequestedParseRef.current = normalizedValue;
    setStatus(t('status.parsing'));
    setLastApiStatus(t('values.pending'));
    try {
      const result = await parseText(value);
      setBackendAvailable(true);
      setLastApiStatus(t('values.ok'));
      if (result.recipe) {
        applyRecipe(result.recipe, value);
        setSimilarRecipes(null);
        setStatus(t('status.loaded'));
        setLastParseResult(result.recipe.recipe_type);
        return;
      }
      if (result.item) {
        setStatus(`Item id: ${result.item.raw}`);
        setLastParseResult(result.item.raw);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
      if (message.includes('Backend unavailable')) {
        setBackendAvailable(false);
        setStatus(message);
      } else {
        setStatus(`${t('status.parseError')}: ${message}`);
      }
      setLastApiStatus(t('values.error'));
      setLastParseResult(message);
    }
  }

  function removeTemplateOptions(): RemoveTemplateOption[] {
    return [...BUILTIN_REMOVE_TEMPLATES, ...customRemoveTemplates];
  }

  function removeTemplateKeyForRaw(raw: string): string {
    const parsed = parseItemRaw(raw);
    return parsed?.key ?? raw.trim().toLowerCase();
  }

  function activeRemoveTemplateId(): string {
    if(recipe.source.kind==='server_snapshot')return 'none';
    return removeTemplateSelection[removeTemplateKeyForRaw(outputRaw)] ?? 'none';
  }

  function activeRemoveTemplate(): string | null {
    const id = activeRemoveTemplateId();
    if (id === 'none') return null;
    if (recipe.recipe_type === 'hypercube') {
      try { return cubeRemoveStatement(outputRaw); } catch { return null; }
    }
    return removeTemplateOptions().find((option) => option.id === id)?.template ?? BUILTIN_REMOVE_TEMPLATES[0].template;
  }

  function setActiveRemoveTemplateId(templateId: string) {
    if(recipe.source.kind==='server_snapshot')return;
    const key = removeTemplateKeyForRaw(outputRaw);
    setRemoveTemplateSelection((current) => ({ ...current, [key]: templateId }));
    setRecipe((current) => ({ ...current, remove_template: templateId === 'none' ? null : removeTemplateOptions().find((option) => option.id === templateId)?.template ?? BUILTIN_REMOVE_TEMPLATES[0].template }));
    setSaveStatus(t('values.unsavedChanges'));
  }

  function addCustomRemoveTemplate() {
    if(recipe.source.kind==='server_snapshot')return;
    const template = removeTemplateDraft.trim();
    if (!template.startsWith('recipes.remove')) {
      setStatus('Шаблон удаления должен начинаться с recipes.remove.');
      return;
    }
    const id = `custom-${stableHash(template)}-${Date.now().toString(36)}`;
    const label = template.length > 42 ? `${template.slice(0, 39)}...` : template;
    setCustomRemoveTemplates((current) => [{ id, label, template, builtin: false }, ...current].slice(0, 40));
    setActiveRemoveTemplateId(id);
    setRemoveTemplateDraft('recipes.remove({output_wildcard});');
  }

  function buildRecipeSource() {
    return serializeEditorRecipe(recipe, matrix, outputRaw, recipeBindingMode, activeRemoveTemplate());
  }

  function getValidOutputRaw(): string | null {
    const stack = outputRaw.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
    const normalized = normalizeRecipeIngredientRaw(stack?.[1]?.trim() || outputRaw);
    const parsed = normalized ? parseItemRaw(normalized) : null;
    if (recipe.recipe_type === 'hypercube' && (parsed?.wildcardMeta || parsed?.key.startsWith('ore:') || !isValidCubeIngredient(normalized))) return null;
    return parsed ? normalized : null;
  }

  function requireOutputForSave(): string | null {
    if (recipe.recipe_type === 'hypercube' && matrix.some(row => row.some(raw =>
      raw && raw !== 'null' && !isValidCubeIngredient(raw)))) {
      setStatus('Проверьте предметы гиперкуба. Допустимое количество в ячейке — от 1 до 64.');
      setSaveStatus(t('values.error'));
      return null;
    }
    const validOutput = getValidOutputRaw();
    if (validOutput) return validOutput;
    setStatus('Нельзя сохранить: у крафта нет корректного результата <mod:item>.');
    setSaveStatus(t('values.error'));
    return null;
  }

  function downloadTextFile(filename: string, text: string) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function currentRecipeFilename(): string {
    return modRecipeFilename(outputRaw);
  }

  function downloadCurrentRecipe() {
    if (!requireOutputForSave()) return;
    setIsLocalSaveModalOpen(true);
  }

  function findRecipeBlockInDraft(draft: UploadedDraft): RecipeBlockMatch | null {
    const activeKeys = new Set(recipeLookupKeysForRaw(outputRaw));
    return collectRecipeBlockMatches(draft.text).find((match) => collectRecipeOutputRaws(match.block).some((raw) => recipeLookupKeysForRaw(raw).some((key) => activeKeys.has(key)))) ?? null;
  }

  function updateUploadedDraftText(draftId: string, nextText: string) {
    setUploadedDrafts((current) => current.map((draft) => draft.id === draftId
      ? { ...draft, text: nextText.slice(0, LOCAL_DRAFT_MAX_UPLOADED_TEXT), size: nextText.length, lastModified: Date.now() }
      : draft));
  }

  function executeLocalSave(mode: LocalSaveMode) {
    if (!requireOutputForSave()) return;
    const source = buildRecipeSource();
    if (mode === 'download') {
      downloadTextFile(currentRecipeFilename(), source);
      setStatus('Рецепт скачан.');
      setIsLocalSaveModalOpen(false);
      return;
    }
    const draft = getActiveUploadedDraft();
    if (!draft) {
      setStatus('Нет загруженного локального .zs файла.');
      return;
    }
    if (mode === 'append-uploaded') {
      const separator = draft.text.trim() ? (draft.text.endsWith('\n') ? '\n' : '\n\n') : '';
      const nextText = `${draft.text}${separator}${source}`;
      updateUploadedDraftText(draft.id, nextText);
      setInput(source);
      setStatus(`Рецепт добавлен в ${draft.name}.`);
      setIsLocalSaveModalOpen(false);
      return;
    }
    const match = findRecipeBlockInDraft(draft);
    if (!match) {
      setStatus(`В ${draft.name} не найден блок для ${outputRaw}.`);
      return;
    }
    const nextText = `${draft.text.slice(0, match.start)}${source.trim()}${draft.text.slice(match.end)}`;
    updateUploadedDraftText(draft.id, nextText);
    setInput(source);
    setStatus(`Рецепт заменен в ${draft.name}.`);
    setIsLocalSaveModalOpen(false);
  }

  function openCloudSaveModal(filename = defaultPresetFilename(savePresets.value, outputRaw)) {
    if (!requireOutputForSave() || !canAddRecipeFiles) return;
    setCloudSaveNameDraft(filename);
    setCloudSaveError('');
    setIsCloudSaveModalOpen(true);
  }

  function setUploadedDraftSelection(draftId: string, selected: boolean) {
    setSelectedUploadedDraftIds((current) => {
      if (selected) {
        return { ...current, [draftId]: true };
      }
      if (!current[draftId]) return current;
      const next = { ...current };
      delete next[draftId];
      return next;
    });
  }

  function setAllUploadedDraftsSelected(selected: boolean) {
    if (!selected) {
      setSelectedUploadedDraftIds({});
      return;
    }
    setSelectedUploadedDraftIds(Object.fromEntries(uploadedDrafts.map((draft) => [draft.id, true])));
  }

  function downloadUploadedDrafts(drafts: UploadedDraft[]) {
    if (!drafts.length) return;
    drafts.forEach((draft) => downloadTextFile(draft.name, draft.text));
    setStatus(`Скачано файлов: ${drafts.length}`);
  }

  function chooseCloudUploadConflict(filename: string): Promise<CloudUploadConflictMode> {
    return new Promise((resolve) => {
      setCloudUploadConflict({ filename, resolve });
    });
  }

  function resolveCloudUploadConflict(mode: CloudUploadConflictMode) {
    const resolver = cloudUploadConflict?.resolve;
    setCloudUploadConflict(null);
    resolver?.(mode);
  }

  function getActiveUploadedDraft(): UploadedDraft | null {
    return uploadedDrafts.find((draft) => draft.id === selectedDraftId) ?? uploadedDrafts[0] ?? null;
  }

  function getDraftsForFileAction(): UploadedDraft[] {
    const selected = uploadedDrafts.filter((draft) => selectedUploadedDraftIds[draft.id]);
    if (selected.length) return selected;
    const active = getActiveUploadedDraft();
    return active ? [active] : [];
  }

  function downloadActiveUploadedDraft() {
    const draft = getActiveUploadedDraft();
    if (!draft) return;
    downloadUploadedDrafts([draft]);
  }

  async function uploadDraftsToCloud(drafts: UploadedDraft[]) {
    if (!drafts.length || !canManageCloudFiles) return;
    let uploadedCount = 0;
    let cancelledCount = 0;
    setStatus(`Выгружаю файлы в облако: ${drafts.length}`);
    for (const draft of drafts) {
      try {
        const payload = await uploadZsCloudFile(draft.name, draft.text, 'fail');
        setCloudFiles(payload.files);
        uploadedCount += 1;
      } catch (error) {
        if (!(error instanceof ApiConflictError)) {
          setStatus(error instanceof Error ? error.message : String(error));
          return;
        }
        const mode = await chooseCloudUploadConflict(draft.name);
        if (mode === 'cancel') {
          cancelledCount += 1;
          continue;
        }
        try {
          const payload = await uploadZsCloudFile(draft.name, draft.text, mode);
          setCloudFiles(payload.files);
          uploadedCount += 1;
        } catch (retryError) {
          setStatus(retryError instanceof Error ? retryError.message : String(retryError));
          return;
        }
      }
    }
    setStatus(`В облако выгружено: ${uploadedCount}${cancelledCount ? `. Отменено: ${cancelledCount}` : ''}`);
    if (canManageCloudFiles) {
      void refreshCloudFiles();
    }
  }

  function deleteUploadedDrafts(drafts: UploadedDraft[]) {
    if (!drafts.length) return;
    const draftIds = new Set(drafts.map((draft) => draft.id));
    setUploadedDrafts((current) => current.filter((draft) => !draftIds.has(draft.id)));
    setSelectedUploadedDraftIds((current) => {
      const next = { ...current };
      draftIds.forEach((draftId) => delete next[draftId]);
      return next;
    });
    setSelectedDraftId((current) => current && draftIds.has(current) ? null : current);
    setStatus(`Удалено файлов: ${drafts.length}`);
  }

  async function importRecipeFiles(files: FileList | File[]) {
    const fileArray = Array.from(files).filter((file) => file.name.toLowerCase().endsWith('.zs') || file.type.startsWith('text/') || !file.type);
    if (!fileArray.length) {
      setStatus('Выберите .zs или текстовые файлы рецептов.');
      return;
    }
    const drafts: UploadedDraft[] = [];
    for (const file of fileArray) {
      const text = await file.text();
      drafts.push({
        id: `${file.name}:${file.lastModified}:${file.size}`,
        name: file.name,
        size: file.size,
        text,
        lastModified: file.lastModified
      });
    }
    setUploadedDrafts((current) => {
      const nextById = new Map(current.map((draft) => [draft.id, draft]));
      drafts.forEach((draft) => nextById.set(draft.id, draft));
      return Array.from(nextById.values());
    });
    setSelectedDraftId(drafts[0].id);
    await handleParse(drafts[0].text);
    setStatus(`Загружено файлов: ${drafts.length}`);
  }

  useEffect(() => {
    const trimmed = input.trim();
    if (!trimmed) {
      lastRequestedParseRef.current = '';
      if (autoParseTimerRef.current !== null) {
        window.clearTimeout(autoParseTimerRef.current);
        autoParseTimerRef.current = null;
      }
      return;
    }
    if (!isParseableInput(trimmed) || trimmed === lastRequestedParseRef.current) {
      return;
    }
    if (autoParseTimerRef.current !== null) {
      window.clearTimeout(autoParseTimerRef.current);
    }
    autoParseTimerRef.current = window.setTimeout(() => {
      void handleParse(trimmed, { syncInput: false });
    }, 250);
    return () => {
      if (autoParseTimerRef.current !== null) {
        window.clearTimeout(autoParseTimerRef.current);
        autoParseTimerRef.current = null;
      }
    };
  }, [input]);

  async function handlePasteFromClipboard() {
    try {
      await handleParse(await navigator.clipboard.readText());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clipboard unavailable';
      if (message.includes('Backend unavailable')) {
        setBackendAvailable(false);
      }
      setStatus(message);
      setLastApiStatus(t('values.error'));
    }
  }

  function openCraftEditorModal(target: CraftEditorTarget) {
    setCraftEditorTarget(target);
    const raw = getCellRaw(target);
    const parsed = parseRawForEditor(raw);
    setItemModDraft(parsed.modid);
    setItemNameDraft(parsed.item);
    setItemMetaDraft(String(parsed.meta));
    setNbtRootDraft(parsed.nbtRoot);
    setCollapsedNbtPaths({});
    setCraftSourceDraft(raw);
    setCraftSourceMode('structured');
    setItemSearchQuery('');
    setIsCraftEditorOpen(true);
  }

  async function handleCraftModalPaste() {
    try {
      const pasted = await navigator.clipboard.readText();
      setCraftSourceDraft(pasted);
      setCraftSourceMode('raw');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clipboard unavailable';
      setStatus(message);
    }
  }

  async function handleCraftModalCopy() {
    const payload = craftSourceDraft || getCellRaw(craftEditorTarget);
    await navigator.clipboard.writeText(payload);
    setStatus('Скопировано значение предмета.');
  }

  async function handleCellCopy(row: number, col: number) {
    const value = matrix[row]?.[col];
    const payload = value ?? '';
    await navigator.clipboard.writeText(payload);
    setStatus(`Ячейка ${row + 1},${col + 1}: значение скопировано.`);
  }

  async function handleCellPaste(row: number, col: number) {
    try {
      const pasted = (await navigator.clipboard.readText()).trim();
      setMatrixCell(row, col, pasted || null);
      setStatus(`Ячейка ${row + 1},${col + 1}: значение вставлено.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Clipboard unavailable';
      setStatus(message);
    }
  }

  function handleCellClear(row: number, col: number) {
    setMatrixCell(row, col, null);
    setStatus(`Ячейка ${row + 1},${col + 1}: значение очищено.`);
  }

  async function handleSave() {
    if (!requireOutputForSave()) return;
    if (recipe.source.kind === 'generated' || recipe.source.kind==='server_snapshot' || recipe.recipe_uid === 'new-recipe') {
      setStatus('Сохранение недоступно: используйте «Сохранить как».');
      return;
    }
    setStatus('Сохраняем...');
    setSaveStatus(t('values.pending'));
    try {
      const updated = await updateRecipe({ recipeUid: recipe.recipe_uid, recipeType: recipe.recipe_type, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount, outputRaw, matrix, name: recipe.name, bindingMode: recipeBindingMode, removeTemplate: activeRemoveTemplate() });
      applyRecipe(updated.updatedRecipe, input);
      setStatus(t('status.saved'));
      setSaveStatus(t('values.saved'));
      setLastApiStatus(t('values.ok'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`${t('status.saveError')}: ${message}`);
      setSaveStatus(t('values.error'));
      setLastApiStatus(t('values.error'));
    }
  }

  async function handleSaveAs() {
    if (!requireOutputForSave()) return;
    openCloudSaveModal(modRecipeFilename(outputRaw));
  }

  async function submitCloudSave() {
    if (cloudSavingRef.current || !canAddRecipeFiles || !requireOutputForSave()) return;
    const validation = validateCloudRecipeFilename(cloudSaveNameDraft);
    if (validation.error || !validation.filename) {
      setCloudSaveError(validation.error ?? 'Введите корректное имя .zs файла.');
      return;
    }
    const targetPath = validation.filename;
    cloudSavingRef.current = true;
    setCloudSaving(true);
    setCloudSaveError('');
    setStatus('Сохраняем как...');
    setSaveStatus(t('values.pending'));
    try {
      if (recipe.recipe_uid === 'new-recipe') {
        const created = await createRecipeTemplate({ templateType: recipe.recipe_type, output: outputRaw, grid: matrix.length, bindingMode: recipeBindingMode, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount });
        const response = await saveRecipeAs({ recipeUid: created.recipe_uid, recipeType: created.recipe_type, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount, outputRaw, matrix, name: created.name, targetPath, bindingMode: recipeBindingMode, removeTemplate: activeRemoveTemplate() });
        applyRecipe(response.recipe, input);
      } else {
        const response = await saveRecipeAs({ recipeUid: recipe.recipe_uid, recipeType: recipe.recipe_type, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount, outputRaw, matrix, name: recipe.name, targetPath, bindingMode: recipeBindingMode, removeTemplate: activeRemoveTemplate() });
        applyRecipe(response.recipe, input);
      }
      setIsCloudSaveModalOpen(false);
      setStatus(`${t('status.saved')} → ${targetPath}`);
      setSaveStatus(t('values.saved'));
      if (canManageCloudFiles) {
        void refreshCloudFiles();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`${t('status.saveError')}: ${message}`);
      setSaveStatus(t('values.error'));
      setCloudSaveError(message);
      setIsCloudSaveModalOpen(true);
    } finally {
      cloudSavingRef.current = false;
      setCloudSaving(false);
    }
  }

  async function executeConflictSaveOverwrite(match: RecipeView) {
    if(recipe.source.kind==='server_snapshot'){setIsSaveConflictModalOpen(false);openCloudSaveModal();return;}
    if (!requireOutputForSave()) return;
    const filePath = match.source.path || 'Неизвестный файл';
    const fileName = filePath.split(/[\\/]/).pop() || filePath;
    setStatus(`Перезаписываем рецепт в ${fileName}...`);
    setSaveStatus(t('values.pending'));
    setIsSaveConflictModalOpen(false);
    try {
      const updated = await updateRecipe({
        recipeUid: match.recipe_uid,
        recipeType: recipe.recipe_type, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount,
        outputRaw,
        matrix,
        name: recipe.name,
        bindingMode: recipeBindingMode,
        removeTemplate: activeRemoveTemplate()
      });
      applyRecipe(updated.updatedRecipe, input);
      setStatus(`Рецепт успешно перезаписан в ${fileName}`);
      setSaveStatus(t('values.saved'));
      setLastApiStatus(t('values.ok'));
      if (canManageCloudFiles) {
        void refreshCloudFiles();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`Ошибка при перезаписи рецепта: ${message}`);
      setSaveStatus(t('values.error'));
      setLastApiStatus(t('values.error'));
      setIsSaveConflictModalOpen(true);
    }
  }

  async function executeConflictSaveAdditional(filePath: string) {
    if (!requireOutputForSave()) return;
    const fileName = filePath.split(/[\\/]/).pop() || filePath;
    setStatus(`Добавляем рецепт как дополнительный в ${fileName}...`);
    setSaveStatus(t('values.pending'));
    setIsSaveConflictModalOpen(false);
    try {
      let uidToUse = recipe.recipe_uid;
      let typeToUse = recipe.recipe_type;
      let nameToUse = recipe.name;
      if (recipe.recipe_uid === 'new-recipe') {
        const created = await createRecipeTemplate({
          templateType: recipe.recipe_type,
          output: outputRaw,
          grid: matrix.length,
          bindingMode: recipeBindingMode,
          cubeParameter: recipe.cube_parameter,
          cubeRotatable: recipe.cube_rotatable,
          recipeGroup: recipe.recipe_group,
          preferred: recipe.preferred,
          outputAmount: recipe.output_amount
        });
        uidToUse = created.recipe_uid;
        typeToUse = created.recipe_type;
        nameToUse = created.name;
      }
      const response = await saveRecipeAs({
        recipeUid: uidToUse,
        recipeType: typeToUse, cubeParameter: recipe.cube_parameter, cubeRotatable: recipe.cube_rotatable, recipeGroup: recipe.recipe_group, preferred: recipe.preferred, outputAmount: recipe.output_amount,
        outputRaw,
        matrix,
        name: nameToUse,
        targetPath: fileName,
        bindingMode: recipeBindingMode,
        removeTemplate: activeRemoveTemplate()
      });
      applyRecipe(response.recipe, input);
      setStatus(`Рецепт успешно добавлен в ${fileName}`);
      setSaveStatus(t('values.saved'));
      if (canManageCloudFiles) {
        void refreshCloudFiles();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`Ошибка при добавлении рецепта: ${message}`);
      setSaveStatus(t('values.error'));
      setIsSaveConflictModalOpen(true);
    }
  }

  async function handleSaveToCloud(filename = defaultPresetFilename(savePresets.value, outputRaw)) {
    const validOutput = requireOutputForSave();
    if (!validOutput || !canAddRecipeFiles) return;
    if(recipe.source.kind==='server_snapshot'){openCloudSaveModal(filename);return;}
    setCloudSaveNameDraft(filename);
    setStatus('Поиск существующих рецептов...');
    try {
      const { matches } = await searchRecipesByOutput(validOutput);
      const relevantMatches = matches.filter((match) => (
        match.recipe_type === recipe.recipe_type
        && (!isCubixCraftRecipeType(recipe.recipe_type) || (match.recipe_group ?? 'common') === (recipe.recipe_group ?? 'common'))
      ));
      if (relevantMatches.length > 0) {
        setSaveConflictMatches(relevantMatches);
        setIsSaveConflictModalOpen(true);
        setStatus('Найдены существующие рецепты.');
      } else {
        openCloudSaveModal(filename);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setStatus(`Не удалось выполнить поиск рецептов: ${message}`);
      openCloudSaveModal(filename);
      setCloudSaveError(`Не удалось проверить существующие рецепты: ${message}`);
    }
  }

  async function handleSaveDraftTemplate() {
    const validOutput = requireOutputForSave();
    if (!validOutput) return;
    const sourceText = buildRecipeSource();
    const now = Date.now();
    const draftRecipe: RecipeView = {
      ...recipe,
      recipe_uid: `local-draft-${stableHash(`${authUser.email}:${sourceText}:${now}`)}`,
      binding_mode: recipeBindingMode,
      output: { raw: validOutput },
      remove_template: activeRemoveTemplate(),
      source: { kind: 'local_draft', path: `draft:${validOutput}` },
      matrix: matrixWithResolution,
      grid_h: matrix.length,
      grid_w: maxGridWidth(matrix)
    };
    const name = `${resolveCellTitle(validOutput) || validOutput} #${recipeDraftTemplates.length + 1}`;
    try {
      const saved = await saveRecipeDraftTemplate({
        outputRaw: validOutput,
        recipe: draftRecipe,
        sourceText,
        name
      });
      draftMutationRef.current += 1;
      setRecipeDraftTemplates((current) => [saved.template, ...current.filter((item) => item.id !== saved.template.id)].slice(0, RECIPE_DRAFT_MAX_TEMPLATES));
      draftOrganization.resetForNew();
      setDraftOriginFilter(current=>draftMatchesOrigin(saved.template,current)?current:'all');
      setSelectedDraftItemRaw(validOutput);
      if(recipe.source.kind==='server_snapshot'&&editorNavigationRef.current.recipe.source.kind==='server_snapshot'
        && editorNavigationRef.current.recipe.source.run_id===recipe.source.run_id&&editorNavigationRef.current.recipe.source.recipe_id===recipe.source.recipe_id
        && serializeEditorRecipe(editorNavigationRef.current.recipe,toCellMatrix(editorNavigationRef.current.recipe),editorNavigationRef.current.recipe.output.raw,editorNavigationRef.current.recipe.binding_mode??'soft',null)===sourceText){
        applyRecipe({...saved.template.recipe,recipe_uid:'new-recipe',source:{kind:'local_draft',path:`draft:${saved.template.id}`},remove_template:null},sourceText);
      }
      setStatus(`Шаблон сохранён в черновики: ${validOutput}`);
      setSaveStatus(t('values.saved'));
    } catch (error) {
      const draft: RecipeDraftTemplate = {
        id: `${now.toString(36)}-${stableHash(`${authUser.email}:${validOutput}:${sourceText}`)}`,
        outputRaw: validOutput,
        recipe: draftRecipe,
        sourceText,
        origin: 'manual',
        localOnly: true,
        createdByEmail: authUser.email,
        createdAt: now,
        updatedAt: now,
        name
      };
      draftMutationRef.current += 1;
      setRecipeDraftTemplates((current) => [draft, ...current].slice(0, RECIPE_DRAFT_MAX_TEMPLATES));
      draftOrganization.resetForNew();
      setDraftOriginFilter(current=>draftMatchesOrigin(draft,current)?current:'all');
      setSelectedDraftItemRaw(validOutput);
      setStatus(`Шаблон сохранён локально: ${validOutput}${error instanceof ApiAuthenticationError ? '. Сессия не подтверждена.' : ''}`);
      logFrontendEvent({
        level: 'WARN',
        category: 'RECIPE_DRAFTS',
        message: 'Recipe draft template saved locally after backend failure',
        details: { error: error instanceof Error ? error.message : String(error) }
      });
    }
  }

  function handleDraftAlternativeUpdated(template: RecipeDraftTemplate, scope: string) {
    if (scope !== draftAlternativeScopeRef.current) return;
    draftMutationRef.current += 1;
    setRecipeDraftTemplates(current => current.map(item => item.id === template.id && item.updatedAt <= template.updatedAt ? template : item));
  }

  function handleDraftAlternativePending(id: string, scope: string, pending: boolean) {
    const key = `${scope}:${id}`;
    if (pending) draftAlternativePending.current.add(key);
    else draftAlternativePending.current.delete(key);
  }

  function hasPendingDraftAlternatives(templates: RecipeDraftTemplate[]) {
    return templates.some(draft => draftAlternativePending.current.has(`${draftAlternativeScope}:${draft.id}`));
  }

  async function handleDraftBatchExport(selection: DraftCloudSelection) {
    if (!canManageCloudFiles||!canDownloadDrafts) {
      setStatus('Нет прав для добавления рецептов в облако.');
      return;
    }
    const templates = resolveDraftBatch(draftSourceTemplates, selection);
    if (!templates.length) {
      setStatus('Нет рецептов для выгрузки.');
      return;
    }
    if (hasPendingDraftAlternatives(templates)) {
      setStatus('Дождитесь сохранения отметок альтернативных крафтов.');
      return;
    }
    if (draftUploadLock.current) return;
    draftUploadLock.current = true;
    const scope = draftAlternativeScope;
    setStatus('Проверяем план выгрузки…');
    try {
      const plan = await planDraftExport(templates);
      if (scope !== draftAlternativeScopeRef.current) return;
      setDraftBatchCloudTemplates(templates);
      setDraftBatchCloudPlan(plan);
      setDraftBatchCloudScope(scope);
      setDraftBatchCloudNameDraft(plan.filename);
      setDraftBatchCloudError('');
    } catch (error) {
      if (scope === draftAlternativeScopeRef.current) setStatus(error instanceof Error ? error.message : String(error));
    } finally { draftUploadLock.current = false; }
  }

  async function handleDraftBatchDownload(selection: DraftCloudSelection) {
    if(!canDownloadDrafts){setStatus('Нет прав на экспорт черновиков.');return;}
    const templates = resolveDraftBatch(draftSourceTemplates, selection);
    if (hasPendingDraftAlternatives(templates)) {
      setStatus('Дождитесь сохранения отметок альтернативных крафтов.');
      return;
    }
    if (draftUploadLock.current) return;
    draftUploadLock.current = true;
    const scope = draftAlternativeScope;
    try {
      const plan = await planDraftExport(templates);
      if (scope !== draftAlternativeScopeRef.current) return;
      // Binary MIME prevents Android adding .txt. Remote text is authoritative.
      downloadBlobFile(plan.filename, new Blob([plan.sourceText], { type: 'application/octet-stream' }));
      setStatus(`Скачано рецептов: ${plan.count} · команд удаления: ${plan.removal_count}`);
    } catch (error) {
      if (scope === draftAlternativeScopeRef.current) setStatus(error instanceof Error ? error.message : String(error));
    } finally { draftUploadLock.current = false; }
  }

  function closeDraftBatchCloudModal() {
    if (draftUploadLock.current) return;
    setDraftBatchCloudTemplates(null);
    setDraftBatchCloudPlan(null);
    setDraftBatchCloudError('');
  }

  async function submitDraftBatchCloud() {
    if (draftUploadLock.current || !draftBatchCloudTemplates?.length || !draftBatchCloudPlan ||
        draftBatchCloudScope !== draftAlternativeScope || hasPendingDraftAlternatives(draftBatchCloudTemplates)) return;
    const validation = validateCloudRecipeFilename(draftBatchCloudNameDraft);
    if (validation.error || !validation.filename) {
      setDraftBatchCloudError(validation.error ?? 'Введите корректное имя .zs файла.');
      return;
    }
    const scope = draftAlternativeScope;
    draftUploadLock.current = true;
    setDraftUploading(true);
    setStatus(`Проверяем и сохраняем рецепты в ${validation.filename}…`);
    try {
      // Revalidate the exact revision and script after the user's confirmation.
      const currentPlan = await planDraftExport(draftBatchCloudTemplates);
      if (scope !== draftAlternativeScopeRef.current) return;
      if (!sameDraftExportPlan(draftBatchCloudPlan, currentPlan)) {
        setDraftBatchCloudError('План изменился. Закройте окно и повторно проверьте выгрузку.');
        return;
      }
      const payload = await uploadZsCloudFile(validation.filename, currentPlan.sourceText, cloudDraftExportMode(currentPlan));
      if (scope !== draftAlternativeScopeRef.current) return;
      setCloudFiles(payload.files);
      setDraftBatchCloudTemplates(null);
      setDraftBatchCloudPlan(null);
      setDraftBatchCloudError('');
      setStatus(`В облако сохранено рецептов: ${currentPlan.count} → ${validation.filename}`);
      void refreshCloudFiles();
    } catch (error) {
      if (scope !== draftAlternativeScopeRef.current) return;
      setDraftBatchCloudError(error instanceof Error ? error.message : String(error));
      setStatus('Не удалось сохранить рецепты в облако.');
    } finally {
      draftUploadLock.current = false;
      setDraftUploading(false);
    }
  }

  function openRecipeDraftTemplate(draft: RecipeDraftTemplate, previewMatrix?: RecipeView['matrix']) {
    if(draft.archivedAt){setStatus('Сначала восстановите черновик из архива.');return;}
    const changed = previewMatrix?.some((row, r) => row.some((cell, c) => cell.raw !== draft.recipe.matrix[r]?.[c]?.raw));
    const next = changed && previewMatrix ? { ...draft.recipe, matrix: previewMatrix } : draft.recipe;
    const source = changed || !draft.sourceText
      ? serializeEditorRecipe(next, toCellMatrix(next), next.output.raw, next.binding_mode ?? 'soft', next.remove_template)
      : draft.sourceText;
    applyRecipe(next, source, { rememberCurrent: true });
    setEditorFocusRevision(revision=>revision+1);
    changeWorkspaceTab('editor');
    cancelHeldItem('open-draft-template');
    setDraftTemplateContextMenu(null);
    setStatus(`Открыт шаблон ${draft.outputRaw} из черновиков.`);
    setLastParseResult(draft.recipe.recipe_type);
  }

  async function removeRecipeDraftTemplate(draftId: string) {
    const draft = recipeDraftTemplates.find((item) => item.id === draftId);
    try {
      if (!draft?.localOnly) await deleteRecipeDraftTemplate(draftId);
      draftMutationRef.current += 1;
      setRecipeDraftTemplates((current) => current.filter((item) => item.id !== draftId));
      setDraftTemplateContextMenu(null);
      setStatus(draft ? `Шаблон удалён: ${draft.outputRaw}` : 'Шаблон удалён.');
    } catch (error) {
      setDraftTemplateContextMenu(null);
      setStatus(error instanceof Error ? `Ошибка удаления шаблона: ${error.message}` : 'Ошибка удаления шаблона.');
    }
  }

  function resetLayout() {
    persistUiPreferences({ ...defaultUiPreferences, language: uiPreferences.language, display_mode: uiPreferences.display_mode, animations_enabled: uiPreferences.animations_enabled, density_mode: uiPreferences.density_mode, editor_mode: uiPreferences.editor_mode, theme_mode: uiPreferences.theme_mode, ui_scale: uiPreferences.ui_scale });
  }

  function setPanelVisible(panelId: PanelId, visible: boolean) {
    patchPanelLayout(latestUiPreferencesRef.current.panel_layout.map((panel) => panel.id === panelId ? { ...panel, visible } : panel));
  }

  const statusItems = [
    { label: t('status.status'), value: status, tone: status.includes('Ошибка') || status.includes('error') ? 'warning' as const : 'success' as const },
    { label: t('status.type'), value: recipe.recipe_type },
    { label: t('status.size'), value: summary },
    { label: t('status.saveState'), value: saveStatus },
    { label: t('status.icons'), value: `${iconsResolved}/${iconTotal}` },
    { label: t('status.mode'), value: `${uiPreferences.display_mode} ? ${uiPreferences.language}` }
  ];

  function getPanelForTab(panelId: PanelId): PanelLayoutItem {
    return { ...(uiPreferences.panel_layout.find((panel) => panel.id === panelId) ?? defaultPanelLayout.find((panel) => panel.id === panelId)!), visible: true };
  }

  function renderColumn(panels: PanelLayoutItem[], className: string) {
    return (
      <div className={`workspace-column ${className}`.trim()}>
        {panels.map((panel) => renderPanel(panel))}
      </div>
    );
  }

  function renderBestiaryItemIcon(raw:string){
    const item=literalBestiaryItem(raw);if(!item)return null;
    const icon=exactBestiaryAtlasIcon(item,atlasLookup.resolve(item.raw,{surface:'preview',preferredSize:32}));
    return icon?.style?<ItemSprite atlasStyle={icon.style} atlasClassName="best-authored-item-icon" alt="" />:null;
  }
  function resolveBestiaryItemName(raw:string):string|null{
    const item=literalBestiaryItem(raw);if(!item)return null;
    const entry=itemPanelEntryByRaw.get(item.raw)??itemPanelEntryByRaw.get(itemRawLookupIdentity(item.raw));
    if(!entry)return null;
    return exactBestiaryItemName(item,{...entry,raw:itemPanelRaw(entry)},uiPreferences.language);
  }

  function renderMachineIdentityIcon(raw:string){
    if(!machineIdentityRawSet.has(raw)||window.localStorage.getItem('active_server_id')!==activeServerId)return null;
    const icon=atlasLookup.resolve(raw,{surface:'preview',preferredSize:32},candidate=>candidate.scope===itemAssetCacheScope&&exactMachineIdentityAtlasCandidate(raw,candidate,machineIdentityEvidence));
    return icon?.style?<ItemSprite atlasStyle={icon.style} atlasClassName="machine-identity-atlas-icon" alt="" />:null;
  }

  function renderCraftItemIcon(raw: string, iconUrl?: string | null, animated?: boolean, frameTime?: number, title?: string) {
    const resolved = atlasLookup.resolve(raw, { surface: 'preview', preferredSize: 32, wildcardTick: wildcardCycleTick });
    if (resolved?.style && resolved.candidate.source !== 'fallback') {
      return <ItemSprite atlasStyle={resolved.style} atlasClassName="cell-atlas-icon output-atlas-icon" alt={title ?? raw} />;
    }
    const resolvedIconUrl = resolved?.candidate.source === 'fallback' ? resolved.candidate.imageUrl : iconUrl;
    return <ItemSprite imageUrl={resolvedIconUrl} alt={title ?? raw} animated={Boolean(animated)} frameTime={frameTime ?? 1} animationsEnabled={areAnimationsEnabled} fallback={<span>?</span>} />;
  }

  function renderHeldItemIcon(raw: string) {
    const resolved = atlasLookup.resolve(raw, { surface: 'recipeGrid', preferredSize: 32, wildcardTick: wildcardCycleTick });
    if (resolved?.style && resolved.candidate.source !== 'fallback') {
      return <ItemSprite atlasStyle={resolved.style} atlasClassName="held-atlas-icon" alt="" />;
    }
    const iconUrl = resolved?.candidate.source === 'fallback' ? resolved.candidate.imageUrl : itemSearchIcons[raw];
    return <ItemSprite imageUrl={iconUrl} alt="" fallback={<span>?</span>} />;
  }

  function resolveRecipeGridIconStyle(raw: string): CSSProperties | undefined {
    return atlasLookup.getIconStyle(raw, { surface: 'recipeGrid', preferredSize: 32, wildcardTick: wildcardCycleTick });
  }

  function renderRecipeBuilderPanel() {
    const gridSize = visibleGridSize;
    const canSaveActions = Boolean(getValidOutputRaw()) && (canCreateTemplates || canEditRecipes);
    const heldItemTitle = heldItemRaw ? resolveCellTitle(heldItemRaw) : null;
    const craftGridOptions = [
      { value: 2, symbol: '2', label: 'Инвентарь 2×2' },
      { value: 3, symbol: '3', label: 'Верстак 3×3' },
      { value: 9, symbol: '9', label: 'Невероятный верстак 9×9' },
      { value: -9, symbol: '✦', label: 'CubixCraft 9×9' },
      { value: 18, symbol: '⬡', label: 'Гиперкуб' }
    ];
    const selectedGridValue = isCubixCraftRecipeType(recipe.recipe_type) ? -9 : gridSize;
    const selectCraftGridSize = (value: number) => {
      if (value === -9) {
        setGridSize(9, 'cubixcraft');
        return;
      }
      setGridSize(value, value === 9 && isCubixCraftRecipeType(recipe.recipe_type) ? 'shaped' : undefined);
    };
    const craftModeOptions: Array<{ value: RecipeCraftMode; symbol: string; label: string; disabled?: boolean }> = [
      { value: 'shaped', symbol: '■', label: 'Форменный' },
      { value: 'shapeless', symbol: '◇', label: 'Бесформенный', disabled: gridSize === 9 },
      { value: 'cubixcraft', symbol: '✦', label: 'CubixCraft 9×9', disabled: gridSize !== 9 }
    ];
    const craftBindingOptions: Array<{ value: RecipeBindingMode; symbol: string; label: string; disabled?: boolean }> = [
      { value: 'soft', symbol: '↔', label: 'Свободная', disabled: recipe.recipe_type === 'ct_shapeless' || isCubixCraftRecipeType(recipe.recipe_type) },
      { value: 'strict', symbol: '⊙', label: 'Точная', disabled: recipe.recipe_type === 'ct_shapeless' }
    ];
    const craftStatusSymbols = [
      { key: 'grid', symbol: gridSize === 18 ? '⬡' : String(gridSize), active: true },
      { key: 'mode', symbol: recipeCraftMode === 'cubixcraft' ? '✦' : recipeCraftMode === 'shaped' ? '■' : '◇', active: true },
      { key: 'binding', symbol: recipe.recipe_type === 'ct_shapeless' ? '×' : recipeBindingMode === 'strict' ? '⊙' : '↔', active: recipe.recipe_type !== 'ct_shapeless' }
    ];
    return (
      <div className="workspace-panel-shell panel-recipe-builder">
        <Panel
          title="Создать рецепт"
          subtitle="Сетка, входные предметы и результат"
          className="recipe-builder-panel"
          actions={(
            <div className="recipe-panel-actions">
              <select className="mobile-craft-grid-size" aria-label="Текущий вид крафта" value={selectedGridValue}
                onChange={event => selectCraftGridSize(Number(event.target.value))}>
                {craftGridOptions.map(option => <option key={option.value} value={option.value}>
                  {option.value === 18 ? 'Куб' : option.value === 9 ? 'Avaritia 9×9' : option.label}
                </option>)}
              </select>
              <div className="history-nav" aria-label="recipe-history-navigation">
                <button type="button" className="ghost-button history-button" aria-label="recipe-history-back" title="История назад" disabled={!recipeBackHistory.length} onClick={() => restoreRecipeFromHistory(-1)}>← История назад</button>
                <span className="history-status">История: назад {recipeBackHistory.length}, вперед {recipeForwardHistory.length}</span>
                <button type="button" className="ghost-button history-button" aria-label="recipe-history-forward" title="История вперед" disabled={!recipeForwardHistory.length} onClick={() => restoreRecipeFromHistory(1)}>История вперед →</button>
              </div>
              <RecipeSaveMenu canLocal={canSaveActions} canCloud={canSaveActions && canAddRecipeFiles} canDraft={canSaveActions && canCreateTemplates} canClear={canCreateTemplates || canEditRecipes} canManage={canAddRecipeFiles}
                presets={savePresets.value} modFilename={modRecipeFilename(outputRaw)}
                onLocal={downloadCurrentRecipe} onCloud={filename => void handleSaveToCloud(filename)} onSaveAs={() => void handleSaveAs()}
                onDraft={() => void handleSaveDraftTemplate()} onClear={clearEditor} onManage={() => setSavePresetsOpen(true)} />
              <IconSurfaceSettingsTrigger surfaceId={gridSize === 9 ? 'craftGrid9' : 'craftGrid'} title="Настройки отображения сетки" size="compact" />
            </div>
          )}
        >
          {serverLookupNotice&&<div className="server-recipe-editor-banner" role="status"><span>{serverLookupNotice}</span><button type="button" className="ghost-button" aria-label="Закрыть сообщение о серверном рецепте" onClick={()=>setServerLookupNotice('')}>×</button></div>}
          {recipe.source.kind==='server_snapshot'&&<div className="server-recipe-editor-banner" role="status" aria-label="Источник серверного рецепта">
            <strong>📡 Серверный рецепт</strong><span>Редактируется копия. Сохранение создаст новый рецепт сайта или черновик; оригинал сервера не изменится.</span>
          </div>}
          {serverAlternatives&&recipe.source.kind!=='server_snapshot'&&outputRaw===serverAlternatives.raw&&<details className="server-recipe-editor-alternatives">
            <summary>📡 Сервер: {serverAlternatives.total}</summary>
            <p>Рецепт сайта открыт первым. Доступные серверные варианты можно открыть отдельной копией.</p>
            {serverAlternatives.items.length?serverAlternatives.items.slice(0,20).map(item=><button type="button" className="ghost-button" key={item.run_id+item.id}
              disabled={!item.has_detail||Boolean(openingServerAlternative)||(!canCreateTemplates&&!canEditRecipes)}
              onClick={()=>void openServerAlternative(item.run_id,item.id)} title={item.id}>
              {openingServerAlternative===item.id?'Открываю…':`${item.layout==='shaped'?'Форменный':item.layout==='shapeless'?'Бесформенный':item.layout} · ${item.has_detail?'Открыть копию':'Состав недоступен'} · ${item.id.slice(0,8)}`}
            </button>):<span>Состав пока недоступен. Подробнее в каталоге сервера.</span>}
            {serverAlternativeError&&<p role="alert">{serverAlternativeError}</p>}
          </details>}
          <div className="recipe-builder-controls">
            <label className="field-block">
              <span>Вид крафта</span>
              <select aria-label="recipe-grid-size" value={selectedGridValue} onChange={(event) => selectCraftGridSize(Number(event.target.value))}>
                {craftGridOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="field-block">
              <span>Тип рецепта</span>
              <select aria-label="recipe-craft-mode" disabled={matrix.length === 18} value={recipeCraftMode} onChange={(event) => setRecipeCraftMode(event.target.value as RecipeCraftMode)}>
                <option value="shaped">Форменный</option>
                <option value="shapeless" disabled={gridSize === 9}>Бесформенный</option>
                <option value="cubixcraft" disabled={gridSize !== 9}>CubixCraft 9×9</option>
              </select>
            </label>
            <label className="field-block">
              <span>Позиция</span>
              <select aria-label="recipe-binding-mode" value={recipeBindingMode} disabled={matrix.length === 18 || recipe.recipe_type === 'ct_shapeless' || isCubixCraftRecipeType(recipe.recipe_type)} onChange={(event) => setRecipeBindingMode(event.target.value as RecipeBindingMode)}>
                <option value="soft">Свободная</option>
                <option value="strict">Точная</option>
              </select>
            </label>
          </div>

          {isCubixCraftRecipeType(recipe.recipe_type) ? (
            <div className="cubixcraft-parameters" aria-label="cubixcraft-parameters">
              <label className="field-block">
                <span>Количество результата</span>
                <input aria-label="cubixcraft-output-amount" type="number" min="1" max="1000000000" step="1"
                  value={recipe.output_amount ?? 1}
                  onChange={(event) => {
                    setOutputAmount(Number(event.target.value));
                  }} />
              </label>
              <label className="field-block">
                <span>Группа CubixCraft</span>
                <input aria-label="cubixcraft-recipe-group" value={recipe.recipe_group ?? ''}
                  onChange={(event) => { setRecipe((current) => ({ ...current, recipe_group: event.target.value })); setSaveStatus(t('values.unsavedChanges')); }}
                  placeholder="common" />
              </label>
              <label className="field-block field-block-inline">
                <span>Вариант</span>
                <input aria-label="cubixcraft-preferred" type="checkbox" checked={Boolean(recipe.preferred)}
                  onChange={(event) => { setRecipe((current) => ({ ...current, preferred: event.target.checked })); setSaveStatus(t('values.unsavedChanges')); }} /> Основной
              </label>
            </div>
          ) : null}
          {isCubixCraftRecipeType(recipe.recipe_type) && canEditRecipes ? (
            <UnifiedCubixVariants
              key={'cubix-variants:'+(activeServerId ?? 'none')}
              onLoad={async (variant) => {
                const source = variant.preferred && !variant.source.startsWith('// CubixRecipes:preferred')
                  ? `// CubixRecipes:preferred\n${variant.source}` : variant.source;
                const parsed = await parseText(source);
                if (!parsed.recipe || parsed.recipe.recipe_type !== 'cubixcraft_shaped') throw new Error('Вариант не является рецептом CubixCraft.');
                applyRecipe(parsed.recipe, source, { rememberCurrent: true });
              }}
              getDraft={() => {
                const output = requireOutputForSave();
                return output ? { output, source: buildRecipeSource() } : null;
              }}
            />
          ) : null}

          <div className="grid-meta"><span>{t('status.size')}</span><strong>{summary}</strong><span>{t('fields.parsedCells')}</span><strong>{filledCells}</strong><span>{t('fields.nullCells')}</span><strong>{nullCells}</strong></div>
          {heldItemRaw ? (
            <IconSurfaceSettingsHost surfaceId="touchHeld" title="Настроить предмет под пальцем">
            <div className="touch-held-item-bar" aria-label="touch-held-item">
              <span className="touch-held-item-icon" aria-hidden="true">
                {renderHeldItemIcon(heldItemRaw)}
              </span>
              <span className="touch-held-item-text">
                <strong>{heldItemTitle ?? heldItemRaw}</strong>
                <code>{heldItemRaw}</code>
              </span>
              <MobileHintButton
                type="button"
                className="ghost-button touch-held-item-clear"
                aria-label="clear-held-item"
                hint="Отпустить выбранный предмет"
                hintPlacement="above"
                onClick={() => releaseHeldItem('button')}
              >
                ✕
              </MobileHintButton>
            </div>
            </IconSurfaceSettingsHost>
          ) : null}
          <RecipeCostStrip key={'recipe-cost:'+(activeServerId ?? 'no-server')}
            matrix={matrix} recipeType={recipe.recipe_type} priceIndex={itemPriceIndex} derivedIndex={derivedIndex}
            outputRaw={getValidOutputRaw()} outputCount={recipe.output_amount ?? 1}
            available={itemPriceIndex.rules.length > 0}
            loading={itemPricesLoadedServer !== (activeServerId ?? null) || itemPricesStatus.startsWith('Загружаю')}
            resolveTitle={resolveCellTitle} />
          <IconSurfaceSettingsHost surfaceId={gridSize === 9 ? 'craftGrid9' : 'craftGrid'} title="Настроить сетку крафта" trigger="none">
          <div className="grid-scroll-zone recipe-builder-grid">
            <div className={gridSize === 18 ? 'recipe-craft-board cube-board' : ordinaryGridSize ? 'recipe-craft-board ordinary-board' : 'recipe-craft-board'}>
              <details className="craft-board-menu" data-close-on-select>
                <summary aria-label="craft-board-menu">
                  <span className="craft-board-menu-state" aria-hidden="true">
                    {craftStatusSymbols.map((item) => (
                      <span key={item.key} className={`craft-state-symbol ${item.active ? 'is-active' : 'is-inactive'}`}>{item.symbol}</span>
                    ))}
                    <span className="craft-state-symbol is-settings">⚙</span>
                  </span>
                </summary>
                <div className="craft-board-menu-popover">
                  <div className="craft-board-settings" aria-label="craft-board-settings">
                    <div className="craft-board-setting-group">
                      <span className="craft-board-setting-title">Вид крафта</span>
                      <div className="craft-board-setting-options">
                        {craftGridOptions.map((option) => {
                          const active = selectedGridValue === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={`craft-setting-option ${active ? 'is-active' : 'is-inactive'}`}
                              aria-label={`craft-grid-${option.value}`}
                              data-keep-menu-open
                              onClick={() => selectCraftGridSize(option.value)}
                            >
                              <span className="craft-setting-symbol">{option.symbol}</span>
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="craft-board-setting-group">
                      <span className="craft-board-setting-title">Тип рецепта</span>
                      <div className="craft-board-setting-options">
                        {craftModeOptions.map((option) => {
                          const active = recipeCraftMode === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={`craft-setting-option ${active ? 'is-active' : 'is-inactive'}`}
                              aria-label={`craft-mode-${option.value}`}
                              disabled={matrix.length === 18 || option.disabled}
                              data-keep-menu-open
                              onClick={() => setRecipeCraftMode(option.value)}
                            >
                              <span className="craft-setting-symbol">{option.symbol}</span>
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="craft-board-setting-group">
                      <span className="craft-board-setting-title">Позиция</span>
                      <div className="craft-board-setting-options">
                        {craftBindingOptions.map((option) => {
                          const active = recipeBindingMode === option.value && recipe.recipe_type !== 'ct_shapeless';
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={`craft-setting-option ${active ? 'is-active' : 'is-inactive'}`}
                              aria-label={`craft-binding-${option.value}`}
                              disabled={matrix.length === 18 || option.disabled}
                              data-keep-menu-open
                              onClick={() => setRecipeBindingMode(option.value)}
                            >
                              <span className="craft-setting-symbol">{option.symbol}</span>
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="craft-board-setting-group craft-quantity-setting-group">
                      <span className="craft-board-setting-title">Количество в ячейках</span>
                      <label className="craft-quantity-setting">
                        <input
                          type="checkbox"
                          aria-label="Показывать редакторы количества"
                          checked={showCraftQuantityEditors}
                          onChange={(event) => setCraftQuantityEditorsPreference(event.target.checked)}
                        />
                        <span>Показывать кнопки ×N</span>
                      </label>
                      <small>При выключении на телефоне остаются только значки стопок больше 1.</small>
                    </div>
                  </div>
                  <IconSurfaceSettingsTrigger surfaceId="craftOutput" title="Настройки отображения результата" variant="menu" />
                  <button type="button" className="secondary-button" onClick={() => openCraftEditorModal({ kind: 'output' })} disabled={!canCreateTemplates && !canEditRecipes}>Детальные настройки output</button>
                  <button type="button" className="secondary-button" aria-label="copy-craft-body" onClick={copyCurrentCraftBody}>Скопировать текущее тело крафта</button>
                  <button type="button" aria-label="paste-craft-body" disabled={!craftBodyTemplate || (!canCreateTemplates && !canEditRecipes)} onClick={pasteCraftBody}>Вставить тело крафта</button>
                </div>
              </details>
              <WorkbenchGrid parameter={recipe.cube_parameter} changeParameter={changeCubeParameter} rotatable={recipe.cube_rotatable} changeRotatable={changeCubeRotatable}
                matrix={displayMatrixWithResolution}
                quantityEditor={isCubixCraftRecipeType(recipe.recipe_type)}
                showQuantityEditors={showCraftQuantityEditors}
                onCellQuantityChange={setCubixCellQuantity}
                atlas={itemPanelAtlas}
                atlasImageUrl={itemPanelAtlas ? normalizeAtlasImageUrl(itemPanelAtlas.image_url) : ''}
                displayMode={uiPreferences.display_mode}
                animationsEnabled={areAnimationsEnabled}
                editorMode={(canCreateTemplates || canEditRecipes) ? uiPreferences.editor_mode : 'view'}
                extremeGroupGap={uiPreferences.workspace_layout.extreme_grid_gap ?? 8}
                heldItemRaw={heldItemRaw}
                tooltipsDisabled={isLayoutSettingsOpen || isCraftEditorOpen || isNbtEditorOpen || Boolean(customItemForm)}
                resolveCellTitle={resolveCellTitle}
                resolveIconStyle={resolveRecipeGridIconStyle}
                renderItemTooltip={renderItemTooltip}
                onItemHover={updateHoveredItemRaw}
                onCellClick={handleCraftCellClick}
                onCellContextMenu={handleCraftCellContextMenu}
                onCellDrop={(row, col, value) => handleRecipeItemDrop({ kind: 'cell', row, col }, value)}
                onCellChange={(row, col, value) => {
                  setMatrixCell(row, col, value);
                }}
              />
              <div className="craft-arrow" aria-hidden="true" />
              <div className="craft-output-column">
                {outputRaw && !isCubixCraftRecipeType(recipe.recipe_type) && (
                  <label className="cube-output-count">Результат
                    <input aria-label="craft-output-amount" type="number" min="1" max="64" step="1"
                      disabled={!canCreateTemplates && !canEditRecipes}
                      value={recipe.output_amount ?? 1}
                      onChange={event => setOutputAmount(Number(event.target.value))} />
                  </label>
                )}
                <IconSurfaceSettingsHost surfaceId="craftOutput" title="Настроить слот результата" trigger="none">
                <button
                  type="button"
                  className="output-icon-slot output-icon-button craft-output-slot"
                  data-item-raw={outputRaw || undefined}
                  aria-label="craft-output-slot"
                  aria-disabled={!canCreateTemplates && !canEditRecipes}
                  onMouseEnter={() => updateHoveredItemRaw(outputRaw || null)}
                  onMouseLeave={() => updateHoveredItemRaw((current) => (current === outputRaw ? null : current))}
                  onFocus={() => updateHoveredItemRaw(outputRaw || null)}
                  onBlur={() => updateHoveredItemRaw((current) => (current === outputRaw ? null : current))}
                  onClick={() => {
                    if (!canCreateTemplates && !canEditRecipes) return;
                    handleCraftOutputClick();
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    if (!canCreateTemplates && !canEditRecipes) return;
                    if (event.ctrlKey && outputRaw) {
                      openCustomItemEditor(outputRaw, 'user', 'local', { kind: 'output' });
                      return;
                    }
                    setCellRaw({ kind: 'output' }, '');
                  }}
                  onDragOver={(event) => {
                    if (canCreateTemplates || canEditRecipes) {
                      event.preventDefault();
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (!canCreateTemplates && !canEditRecipes) return;
                    handleRecipeItemDrop({ kind: 'output' }, event.dataTransfer.getData('text/plain'));
                  }}
                >
                  {renderCraftItemIcon(outputRaw, recipe.output_resolution?.icon_url, recipe.output_resolution?.animated, recipe.output_resolution?.animation_meta?.frametime, outputDisplayName ?? outputRaw)}
                  {outputRaw ? renderItemTooltip(outputRaw) : null}
                </button>
                </IconSurfaceSettingsHost>
              </div>
              <div className="craft-recipe-nav" aria-label="craft-recipe-navigation">
                <button
                  type="button"
                  className="craft-nav-arrow"
                  aria-label="similar-recipe-prev"
                  disabled={!similarRecipes || similarRecipes.matches.length <= 1 || similarRecipes.index <= 0}
                  onClick={() => changeSimilarRecipe(-1)}
                >{'<'}</button>
                <span className="craft-nav-counter">
                  {similarRecipes ? `${similarRecipes.index + 1}/${similarRecipes.matches.length}` : '1/1'}
                </span>
                <button
                  type="button"
                  className="craft-nav-arrow"
                  aria-label="similar-recipe-next"
                  disabled={!similarRecipes || similarRecipes.matches.length <= 1 || similarRecipes.index >= similarRecipes.matches.length - 1}
                  onClick={() => changeSimilarRecipe(1)}
                >{'>'}</button>
              </div>
            </div>
          </div>
          </IconSurfaceSettingsHost>
        </Panel>
      </div>
    );
  }

  function recipeAvailabilitySource(raw:string):'cloud'|'server'|'missing'|'unknown'{
    const keys=recipeLookupKeysForRaw(raw);
    if(keys.some(key=>uploadedDraftOutputKeys.has(key)||recipeAvailability[key]===true))return 'cloud';
    const parsed=parseItemRaw(raw);
    const serverValues=keys.map(key=>serverRecipeAvailability[key]);
    if(parsed&&!parsed.wildcardMeta&&!rawHasNbtTag(raw)&&serverValues.some(value=>typeof value==='number'&&value>0))return 'server';
    if(serverValues.some(value=>value===null))return 'unknown';
    return keys.some(key=>recipeAvailability[key]===false)?'missing':'unknown';
  }
  function getRecipeAvailability(raw: string): 'available' | 'missing' | 'unknown' {
    const source=recipeAvailabilitySource(raw);
    return source==='cloud'||source==='server'?'available':source;
  }

  function rawWithoutNbt(raw: string): string {
    return raw.replace(/\.withTag\([\s\S]*\)\s*$/, '').trim();
  }

  function getItemPanelModName(raw: string, fallbackKey: string): string {
    const parsed = parseItemRaw(rawWithoutNbt(raw));
    return (parsed?.key ?? fallbackKey).split(':')[0] || 'unknown';
  }

  function findItemPanelEntryForRaw(raw: string): ItemPanelEntry | null {
    const direct = itemPanelEntryByRaw.get(raw);
    if (direct) return direct;
    const parsed = parseItemRaw(rawWithoutNbt(raw));
    if (!parsed) return null;
    const metaMap = itemPanelTranslations.byKeyMeta.get(parsed.key);
    if (parsed.meta !== null) {
      const exact = metaMap?.get(parsed.meta);
      if (exact) return exact;
    }
    if (metaMap?.size) {
      const firstMeta = [...metaMap.keys()].sort((left, right) => left - right)[0];
      return metaMap.get(firstMeta) ?? null;
    }
    return itemPanelTranslations.entries.find((entry) => entry.key === parsed.key) ?? null;
  }

  function renderItemTooltip(raw: string, entryOverride?: ItemPanelEntry | null) {
    const entry = entryOverride ?? findItemPanelEntryForRaw(raw);
    const title = entry?.displayRu || entry?.displayEn || resolveCellTitle(raw).replace(/\*$/, '') || raw;
    const itemIdLabel = entry?.legacyId != null ? `${entry.legacyId}:${entry.meta}` : rawWithoutNbt(raw);
    const modName = getItemPanelModName(raw, entry?.key ?? rawWithoutNbt(raw));
    const availableSource=recipeAvailabilitySource(raw);
    const hasRecipe = availableSource==='cloud'||availableSource==='server';
    const hasNbtTag = entry ? itemPanelEntryHasNbtTag(entry) || rawHasNbtTag(raw) : rawHasNbtTag(raw);
    const priceMatch = matchIndexedItemPrice(raw, itemPriceIndex);
    let calculated=priceMatch.status==='none'?lookupDerivedPrice(raw,derivedIndex):undefined;
    let currentEstimate=false;
    const currentOutputKey=derivedKey(getValidOutputRaw()??'');
    if(priceMatch.status==='none'&&currentOutputKey&&currentOutputKey===derivedKey(raw)&&liveRecipeCost.filled>0){
      const livePrice=liveRecipeCost.knownMin/liveRecipeCost.resultCount;
      const incomplete=liveRecipeCost.unknown>0;
      if(!calculated || (calculated.incomplete&&!incomplete) || (calculated.incomplete===incomplete&&livePrice<calculated.price)){
        calculated={raw:currentOutputKey,price:livePrice,incomplete,unpriced_options:false,recipe_id:null,recipe_count:1};
        currentEstimate=true;
      }
    }
    const manual=priceMatch.status==='exact'&&manualIds.has(manualPriceIdentity(priceMatch.rule));
    const label=manual?'Мин. (на сайте)':'Мин';
    const priceLines = priceMatch.status === 'exact'
      ? [`${label}: ${formatMinimumPrice(priceMatch.price * 64)} куб за 64 шт`, `${label}: ${formatMinimumPrice(priceMatch.price)} куб за 1 шт`]
      : priceMatch.status === 'ambiguous'
        ? (() => {
          const prices = priceMatch.candidates.map((candidate) => Number(candidate.price)).filter((price) => Number.isFinite(price));
          const min = Math.min(...prices);
          const max = Math.max(...prices);
          return prices.length && min !== max
            ? [`Мин: несколько правил (${formatMinimumPrice(min)}–${formatMinimumPrice(max)} куб за 1 шт)`]
            : ['Мин: несколько правил'];
        })()
        : priceMatch.status === 'uncertain'
          ? ['Мин: уточняется']
          : calculated ? [`Расчётная мин.: ${calculated.incomplete&&calculated.price===0?'X куб':formatMinimumPrice(calculated.price)+' куб'+(calculated.incomplete?' + X':'')} за 1 шт${currentEstimate?' (текущий крафт)':!calculated.incomplete&&calculated.unpriced_options?' (другие варианты неполные)':''}`] : [];
    return (
      <span className="item-tooltip item-tooltip-inline nei-tooltip" aria-hidden="true">
        <span className="nei-tooltip-title">
          <span>{title}</span>
          <span className="nei-tooltip-id">{itemIdLabel}</span>
        </span>
        <span className="nei-tooltip-row">
          <span>Мод</span>
          <strong>{modName}</strong>
        </span>
        <span className="nei-tooltip-row">
          <span>Рецепт</span>
          <strong className={hasRecipe ? 'is-yes' : 'is-no'}>{availableSource==='server'?'сервер':hasRecipe?'да':availableSource==='unknown'?'неизвестно':'нет'}</strong>
        </span>
        <span className="nei-tooltip-row">
          <span>NBT</span>
          <strong className={hasNbtTag ? 'is-yes' : 'is-no'}>{hasNbtTag ? 'да' : 'нет'}</strong>
        </span>
        {priceLines.map((line) => <span className="nei-tooltip-price-line" key={line}>{line}</span>)}
      </span>
    );
  }

  function formatMinimumPrice(value: number): string {
    return Number.isFinite(value) ? new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 15 }).format(value) : 'слишком большая';
  }

  function openCustomItemEditor(raw: string, scope: 'global' | 'user', storage: 'local' | 'backend' = 'local', target: CraftEditorTarget | null = null) {
    const effectiveStorage = scope === 'global' ? 'backend' : storage;
    const existing = customItems.find((item) => item.item_raw === raw && item.scope === scope && (item.storage ?? 'backend') === effectiveStorage);
    const sourceRaw = existing?.source_raw ?? raw;
    const itemRaw = existing?.item_raw ?? raw;
    const parsed = parseRawForEditor(itemRaw);
    const nbtRaw = existing?.nbt_raw ?? '';
    setCustomItemNbtRoot(nbtRaw ? (parseNbtNode(nbtRaw).kind === 'compound' ? parseNbtNode(nbtRaw) as NbtCompoundNode : { kind: 'compound', entries: [{ key: 'value', value: parseNbtNode(nbtRaw) }] }) : parsed.nbtRoot);
    setCollapsedNbtPaths({});
    setCustomItemForm({
      mode: target ? 'craft' : 'nei',
      target,
      id: existing?.id ?? null,
      scope,
      storage: effectiveStorage,
      sourceRaw,
      itemRaw,
      displayName: existing?.display_name ?? resolveCellTitle(raw).replace(/\*$/, '') ?? raw,
      nbtRaw,
      comment: existing?.comment ?? ''
    });
    setNeiContextMenu(null);
    setIsCraftEditorOpen(false);
    setIsNbtEditorOpen(false);
  }

  async function saveCustomItemForm() {
    if (!customItemForm) return;
    const nbtRaw = buildNbtRawFromRoot(customItemNbtRoot);
    const itemRawBase = rawWithoutNbt(customItemForm.itemRaw);
    const itemRaw = nbtRaw ? `${itemRawBase}.withTag(${nbtRaw})` : itemRawBase;
    if (customItemForm.mode === 'craft' && customItemForm.target) {
      setCellRaw(customItemForm.target, itemRaw);
      setCustomItemsStatus('Предмет применен к рецепту');
      setCustomItemForm(null);
      return;
    }
    if (customItemForm.storage === 'local') {
      const now = new Date().toISOString();
      const saved: CustomItem = {
        id: customItemForm.id ?? localCustomItemId(authUser.email, itemRaw),
        scope: 'user',
        storage: 'local',
        owner_email: authUser.email.trim().toLowerCase(),
        created_by_email: authUser.email.trim().toLowerCase(),
        source_raw: customItemForm.sourceRaw,
        item_raw: itemRaw,
        display_name: customItemForm.displayName.trim() || itemRaw,
        nbt_raw: nbtRaw || null,
        comment: customItemForm.comment.trim(),
        created_at: customItemForm.id ? undefined : now,
        updated_at: now
      };
      setCustomItems((current) => {
        const withoutSaved = current.filter((item) => item.id !== saved.id && !(item.storage === 'local' && item.item_raw === saved.item_raw));
        const next = [saved, ...withoutSaved];
        persistLocalCustomItems(authUser.email, next);
        return next;
      });
      setCustomItemsStatus('Локальный предмет сохранен в кэше браузера');
      setCustomItemForm(null);
      return;
    }
    try {
      const payload = await saveCustomItem({
        id: customItemForm.id && customItemForm.id > 0 ? customItemForm.id : null,
        scope: customItemForm.scope,
        source_raw: customItemForm.sourceRaw,
        item_raw: itemRaw,
        display_name: customItemForm.displayName.trim() || itemRaw,
        nbt_raw: nbtRaw || null,
        comment: customItemForm.comment.trim()
      });
      setCustomItems((current) => {
        const saved = { ...payload.item, storage: 'backend' as const };
        const withoutSaved = current.filter((item) => item.id !== saved.id || (item.storage ?? 'backend') !== 'backend');
        return [saved, ...withoutSaved];
      });
      setCustomItemsStatus('Предмет сохранен в backend custom_items');
      setCustomItemForm(null);
    } catch (error) {
      setCustomItemsStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function removeCustomItem(item: CustomItem) {
    if (item.storage === 'local') {
      setCustomItems((current) => {
        const next = current.filter((currentItem) => currentItem.id !== item.id);
        persistLocalCustomItems(authUser.email, next);
        return next;
      });
      setCustomItemsStatus('Локальный предмет удален');
      setNeiContextMenu(null);
      return;
    }
    try {
      await deleteCustomItem(item.id);
      setCustomItems((current) => current.filter((currentItem) => currentItem.id !== item.id));
      setCustomItemsStatus('Предмет удален');
      setNeiContextMenu(null);
    } catch (error) {
      setCustomItemsStatus(error instanceof Error ? error.message : String(error));
    }
  }

  function renderNeiFavoriteItem(raw: string) {
    const title = resolveCellTitle(raw) || raw;
    const recipeRaw = normalizeRecipeIngredientRaw(raw, recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
    const availability = getRecipeAvailability(raw);
    return (
      <NeiIconItem
        key={raw}
        raw={raw}
        ariaLabelPrefix="favorite-item"
        className={`nei-item favorite-item recipe-${availability} ${rawHasNbtTag(raw) ? 'has-nbt' : 'no-nbt'} ${heldItemRaw === recipeRaw ? 'is-held' : ''}`.trim()}
        icon={(
          <span className="nei-icon favorite-icon" aria-hidden="true">
            {renderCraftItemIcon(raw, getCachedItemIconUrl(raw), false, undefined, title)}
          </span>
        )}
        tooltip={renderItemTooltip(raw)}
        onHover={(nextRaw) => updateHoveredItemRaw((current) => {
          if (nextRaw) {
            return nextRaw;
          }
          return current === raw ? null : current;
        })}
        onPick={(nextRaw) => handleNeiItemPick(nextRaw, 'favorites')}
        onOutputPick={(nextRaw) => handleRecipeItemDrop({ kind: 'output' }, nextRaw)}
        onOpenActions={openNeiItemActions}
        onInspect={(nextRaw, x, y) => inspectNeiItem(nextRaw, x, y)}
        onDragStart={(event, nextRaw) => {
          const normalized = normalizeRecipeIngredientRaw(nextRaw, recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
          event.dataTransfer.setData('text/plain', normalized);
          event.dataTransfer.effectAllowed = 'copy';
          setHeldItemFromExternal(normalized, 'favorite-drag-start');
        }}
        onDragEnd={(nextRaw) => {
          const normalized = normalizeRecipeIngredientRaw(nextRaw, recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
          if (heldItemRaw === normalized) cancelHeldItem('favorite-drag-end');
        }}
      />
    );
  }

  function renderNeiFavoritesPanel() {
    if (!canUseNeiFavorites) {
      return null;
    }
    const activeTab = activeNeiFavoriteTab();
    return (
      <IconSurfaceSettingsHost surfaceId="favorites" title="Настроить иконки избранного" trigger="none">
        <NeiFavoritesPanel
          profile={neiFavorites}
          activeTab={activeTab}
          status={neiFavoritesStatus}
          hiddenPatternsDraft={neiHiddenPatternsDraft}
          newTabName={newFavoriteTabName}
          renderFavoriteItem={renderNeiFavoriteItem}
          renderFavoriteTabIcon={(raw) => renderCraftItemIcon(raw, undefined, false, undefined, resolveCellTitle(raw))}
          availableFavoriteRaws={favoriteIconChoices}
          onSelectTab={setActiveFavoriteTab}
          onRenameActiveTab={renameActiveFavoriteTab}
          onRenameTab={renameFavoriteTab}
          onNewTabNameChange={setNewFavoriteTabName}
          onAddTab={addFavoriteTab}
          onDeleteActiveTab={deleteActiveFavoriteTab}
          onFavoriteHotkeyChange={updateFavoriteHotkey}
          onHiddenPatternsChange={updateNeiHiddenPatterns}
          onAssignTabIconRaw={assignFavoriteTabIcon}
          iconSettingsTrigger={<IconSurfaceSettingsTrigger surfaceId="favorites" title="Настройки отображения избранного" size="compact" />}
        />
      </IconSurfaceSettingsHost>
    );
  }

  function renderNeiEntry(entry: ItemPanelEntry) {
    const raw = itemPanelRaw(entry);
    let insertRaw = normalizeRecipeIngredientRaw(applyItemCaseAlias(raw), recipe.recipe_type === 'hypercube' || isCubixCraftRecipeType(recipe.recipe_type));
    const overrideGroup = oreDictOverrides[raw];
    if (overrideGroup) {
      insertRaw = `<${overrideGroup}>`;
    }
    const resolvedIcon = atlasLookup.resolve(raw, { surface: 'nei', preferredSize: 32, wildcardTick: wildcardCycleTick });
    const atlasStyle = resolvedIcon?.style && resolvedIcon.candidate.source !== 'fallback' ? resolvedIcon.style : undefined;
    const iconUrl = resolvedIcon?.candidate.source === 'fallback' ? resolvedIcon.candidate.imageUrl : itemSearchIcons[raw];
    const availability = getRecipeAvailability(raw);
    const nbtClass = itemPanelEntryHasNbtTag(entry) ? 'has-nbt' : 'no-nbt';
    const customForRaw = customItems.find((item) => item.item_raw === raw);
    const isFavorite = activeFavoriteRawSet.has(insertRaw) || activeFavoriteRawSet.has(raw);
    return (
      <NeiIconItem
        key={itemPanelEntryIdentity(entry)}
        raw={raw}
        pickRaw={insertRaw}
        ariaLabelPrefix="nei-item"
        className={`nei-item recipe-${availability} ${nbtClass} ${entry.customItemId ? 'is-custom' : ''} ${isFavorite ? 'is-favorite' : ''} ${heldItemRaw === insertRaw ? 'is-held' : ''}`.trim()}
        icon={(
          <span className={`nei-icon ${atlasStyle || iconUrl ? 'has-icon' : 'is-loading'}`}>
            <ItemSprite atlasStyle={atlasStyle} atlasClassName="nei-atlas-icon" imageUrl={iconUrl} alt="" fallback={null} onImageError={() => setItemSearchIcons((current) => ({ ...current, [raw]: null }))} />
          </span>
        )}
        tooltip={renderItemTooltip(raw, entry)}
        onHover={(nextRaw) => updateHoveredItemRaw((current) => {
          if (nextRaw) {
            return nextRaw;
          }
          return current === raw ? null : current;
        })}
        onPick={(nextRaw) => handleNeiItemPick(nextRaw, 'nei')}
        onOutputPick={(nextRaw) => handleRecipeItemDrop({ kind: 'output' }, nextRaw)}
        onOpenActions={(nextRaw, x, y, event) => {
          if (event?.ctrlKey) {
            openCustomItemEditor(raw, 'user', 'local');
            return;
          }
          openNeiItemActions(nextRaw, x, y);
        }}
        onInspect={(nextRaw, x, y) => inspectNeiItem(nextRaw, x, y, entry)}
        onDragStart={(event, nextRaw) => {
          event.dataTransfer.setData('text/plain', nextRaw);
          event.dataTransfer.effectAllowed = 'copy';
          setHeldItemFromExternal(nextRaw, 'nei-drag-start');
        }}
        onDragEnd={(nextRaw) => {
          if (heldItemRaw === nextRaw) cancelHeldItem('nei-drag-end');
        }}
      >
        <span className="nei-name" aria-hidden="true">{entry.displayRu || entry.displayEn || entry.key}</span>
        <span className="nei-raw" aria-hidden="true">{raw}</span>
        {customForRaw ? <span className="nei-custom-dot" aria-hidden="true" /> : null}
        {overrideGroup ? <span className="nei-oredict-dot" aria-hidden="true">⊕</span> : null}
        {isFavorite ? <span className="nei-favorite-dot" aria-hidden="true">A</span> : null}
      </NeiIconItem>
    );
  }

  function renderNeiPanel() {
    const english = uiPreferences.language === 'en';
    const noModsSelected = visibleNeiCatalogEntries.length > 0
      && neiModFilter.isFilterActive
      && neiModFilter.selectedCount === 0;
    const noItemsInSelectedMods = !noModsSelected
      && neiSearching
      && neiModFilter.isFilterActive
      && filteredNeiItems.length === 0;

    return (
      <div className="workspace-panel-shell panel-nei">
        <Panel title="NEI предметы" subtitle="Поиск и перетаскивание в рецепт" className="nei-panel">
          <IconSurfaceSettingsHost surfaceId="nei" title="Настроить сетку NEI" trigger="none">
            <div className="nei-search-row">
              <input aria-label="nei-search" type="search" value={neiSearchQuery} onChange={(event) => setNeiSearchQuery(event.target.value)} placeholder="Поиск предмета, mod:item или ID" />
              <NeiModFilter
                availableMods={neiModFilter.availableMods}
                filteredMods={neiModFilter.filteredMods}
                modFilterQuery={neiModFilter.modFilterQuery}
                setModFilterQuery={neiModFilter.setModFilterQuery}
                selection={neiModFilter.selection}
                selectedIds={neiModFilter.selectedIds}
                selectedCount={neiModFilter.selectedCount}
                isFilterActive={neiModFilter.isFilterActive}
                toggleMod={neiModFilter.toggleMod}
                selectOnly={neiModFilter.selectOnly}
                selectAll={neiModFilter.selectAll}
                clearAll={neiModFilter.clearAll}
                invertSelection={neiModFilter.invertSelection}
                resetFilter={neiModFilter.resetFilter}
                english={english}
                renderIcon={(entry) => {
                  const icon = atlasLookup.resolve(itemPanelRaw(entry), { surface: 'nei', preferredSize: 32 });
                  if (icon?.style && icon.candidate.source !== 'fallback') {
                    return <ItemSprite atlasStyle={icon.style} atlasClassName="nei-mod-atlas" alt="" />;
                  }
                  const url = icon?.candidate.source === 'fallback' ? icon.candidate.imageUrl : entry.iconUrl;
                  return url ? <ItemSprite imageUrl={url} alt="" loading="lazy" fallback={null} /> : null;
                }}
              />
              <IconSurfaceSettingsTrigger surfaceId="nei" title="Настройки отображения NEI" size="compact" />
            </div>
            {neiSearching ? <div className="nei-pager" aria-label="nei-pagination">
              <button type="button" className="ghost-button icon-button" aria-label="nei-prev-page" disabled={neiPage <= 0} onClick={() => changeNeiPage(-1)}>‹</button>
              <strong>{neiPage + 1}/{neiPageCount}</strong>
              <button type="button" className="ghost-button icon-button" aria-label="nei-next-page" disabled={neiPage >= neiPageCount - 1} onClick={() => changeNeiPage(1)}>›</button>
            </div> : modBrowser.groups.some(group => group.expanded) && (
              <button type="button" className="nei-collapse" onClick={modBrowser.collapseAll}>
                {english ? 'Collapse all' : 'Свернуть всё'}
              </button>
            )}
            <div
              ref={neiListRef}
              className="nei-list"
              aria-label="nei-items"
            >
              {noModsSelected ? (
                <div className="nei-empty-state">
                  <strong>{english ? 'No mods selected' : 'Моды не выбраны'}</strong>
                  <span>{english ? 'Select at least one mod to display items' : 'Выберите хотя бы один мод для отображения предметов'}</span>
                  <button type="button" className="secondary-button" onClick={neiModFilter.resetFilter}>
                    {english ? 'Show all mods' : 'Показать все моды'}
                  </button>
                </div>
              ) : noItemsInSelectedMods ? (
                <div className="nei-empty-state">
                  <strong>{english ? 'No items found in selected mods' : 'В выбранных модах предметы не найдены'}</strong>
                  <button type="button" className="secondary-button" onClick={neiModFilter.resetFilter}>
                    {english ? 'Search all mods' : 'Искать во всех модах'}
                  </button>
                </div>
              ) : neiSearching ? neiItems.map(renderNeiEntry) : (
                <NeiModGroups {...modBrowser} english={uiPreferences.language === 'en'} renderItem={renderNeiEntry}
                  renderIcon={(entry) => {
                    const icon = atlasLookup.resolve(itemPanelRaw(entry), { surface: 'nei', preferredSize: 32 });
                    if (icon?.style && icon.candidate.source !== 'fallback') {
                      return <ItemSprite atlasStyle={icon.style} atlasClassName="nei-mod-atlas" alt="" />;
                    }
                    const url = icon?.candidate.source === 'fallback' ? icon.candidate.imageUrl : entry.iconUrl;
                    return url ? <ItemSprite imageUrl={url} alt="" loading="lazy" fallback={null} /> : null;
                  }} />
              )}
            </div>
          </IconSurfaceSettingsHost>
        </Panel>
      </div>
    );
  }

  function renderTouchItemInspection() {
    if (!touchItemInspection) return null;
    const raw = touchItemInspection.raw;
    return (
      <div
        className="mobile-item-inspection"
        style={getContextMenuStyle(touchItemInspection.x, touchItemInspection.y, { width: 300, height: 210 })}
        onMouseDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div className="mobile-item-inspection-tooltip">
          {renderItemTooltip(raw, touchItemInspection.entry)}
        </div>
        {nei3dLookup?.modelKey(raw)!=null&&<button type="button" className="mobile-item-inspection-more" onClick={()=>nei3dSource.openModel(raw)}>3D</button>}
        <button
          type="button"
          className="mobile-item-inspection-more"
          aria-label={`touch-item-actions-${raw}`}
          onClick={() => openNeiItemActions(raw, touchItemInspection.x, touchItemInspection.y)}
        >
          ...
        </button>
      </div>
    );
  }

  function renderNeiContextMenu() {
    if (!neiContextMenu) return null;
    const raw = neiContextMenu.raw;
    const custom = customItems.find(item => item.item_raw === raw);
    const favoriteRaw = applyItemCaseAlias(raw);
    const isFavorite = activeFavoriteRawSet.has(favoriteRaw) || activeFavoriteRawSet.has(raw);
    const groups = oreDictGroups[parseItemRaw(raw)?.key.toLowerCase() ?? raw.toLowerCase()] ?? [];
    const taskStatus = taskLookupStatus === 'loading' ? 'Проверяю…' : rawHasTask(raw) ? 'В задаче: да' : 'В задаче: нет';
    const actions: NeiMenuAction[] = [
      { id:'recipe',label:'Посмотреть крафт',icon:'🛠️',onSelect:()=>openNeiContextRecipe(raw) },
      { id:'uses',label:'Посмотреть где используется',icon:'🔍',onSelect:()=>openNeiContextUses(raw) },
    ];
    if(nei3dLookup?.modelKey(raw)!=null) actions.push({id:'model-3d',label:'Просмотреть 3D модель',icon:'◈',onSelect:()=>nei3dSource.openModel(raw)});
    if(canUseNeiFavorites) actions.push({id:'favorites',icon:isFavorite?'🌟':'⭐',label:isFavorite?'Убрать из избранного':'Добавить в избранное',onSelect:()=>toggleNeiFavorite(raw)});
    if(canManagePrices) actions.push({id:'price',icon:'💰',label:'Минимальная цена',disabled:!manualReady||!parseManualPriceTarget(raw),
      detail:!manualReady?'Загрузка':undefined,onSelect:()=>setManualPriceRaw(raw)});
    if(canManageTasks) actions.push({id:'tasks',icon:'📋',label:'Задачи',detail:taskStatus,separatorBefore:true,children:[
      {id:'task-add',icon:'➕',label:'Добавить в задачу',onSelect:()=>handleNeiItemTaskPrefill(raw)},
      {id:'task-template',icon:'📝',label:'Добавить задачу по шаблону',disabled:!loadTaskDefaultTemplate().enabled,onSelect:()=>void handleNeiItemTemplateTask(raw)}
    ]});
    if(groups.length) actions.push({id:'ore',icon:'🧱',label:'OreDict',detail:String(groups.length),children:groups.map(group=>({
      id:'ore-'+group,label:'<ore:'+group+'>',checked:oreDictOverrides[raw]===group,onSelect:()=>setOreDictOverrides(curr=>({...curr,[raw]:curr[raw]===group?null:group}))
    }))});
    const customActions:NeiMenuAction[]=[
      {id:'local',icon:'💻',label:'Локальный custom item',onSelect:()=>openCustomItemEditor(raw,'user','local')},
      {id:'backend',icon:'☁️',label:'Backend custom item',onSelect:()=>openCustomItemEditor(raw,'user','backend')},
    ];
    if(canManageSettings)customActions.push({id:'global',icon:'🌐',label:'Backend для всех',onSelect:()=>openCustomItemEditor(raw,'global','backend')});
    if(customItems.length)customActions.push({id:'choose-custom',icon:'📂',label:'Выбрать custom item',children:customItems.map(item=>({
      id:`${item.storage ?? 'backend'}-${item.id}`,icon:'📦',label:item.display_name,detail:item.item_raw,
      onSelect:()=>{handleNeiItemPick(item.item_raw);setStatus(`Выбран custom item: ${item.display_name}`);}
    }))});
    if(custom)customActions.push({id:'delete-custom',icon:'🗑️',label:'Удалить созданный предмет',danger:true,separatorBefore:true,onSelect:()=>void removeCustomItem(custom)});
    actions.push({id:'custom',icon:'🔧',label:'Custom item',children:customActions});
    actions.push({id:'close',icon:'✕',label:'Закрыть',separatorBefore:true,onSelect:()=>undefined});
    return <NeiContextMenu x={neiContextMenu.x} y={neiContextMenu.y} raw={raw} title={resolveCellTitle(raw)}
      actions={actions} onClose={()=>setNeiContextMenu(null)} />;
  }

  function renderDraftTemplateContextMenu() {
    if (!draftTemplateContextMenu) return null;
    const draft = recipeDraftTemplates.find((item) => item.id === draftTemplateContextMenu.draftId);
    if (!draft) return null;
    return (
      <div
        className="context-menu draft-template-context-menu"
        style={getContextMenuStyle(draftTemplateContextMenu.x, draftTemplateContextMenu.y, { height: 150 })}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <strong>{draft.name}</strong>
        <button type="button" aria-label="open-draft-template" onClick={() => openRecipeDraftTemplate(draft)}>Редактировать рецепт</button>
        <button type="button" className="danger-button" aria-label="delete-draft-template" onClick={() => void removeRecipeDraftTemplate(draft.id)}>Удалить шаблон</button>
        <button type="button" className="ghost-button" onClick={() => setDraftTemplateContextMenu(null)}>Закрыть</button>
      </div>
    );
  }

  function renderCloudContextMenu() {
    if (!cloudContextMenu) return null;
    const file = cloudFiles.find((item) => item.path === cloudContextMenu.path);
    if (!file) return null;
    return (
      <div
        className="context-menu cloud-file-context-menu"
        style={getContextMenuStyle(cloudContextMenu.x, cloudContextMenu.y, { height: 190 })}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <strong>{file.name}</strong>
        <button type="button" onClick={()=>{if(can(authUser,'files:download'))void downloadCloudFile(file.path);}}>Скачать</button>
        <button type="button" onClick={() => void renameCloudFile(file.path)}>Переименовать</button>
        <button type="button" className="danger-button" onClick={() => void deleteCloudFile(file.path)}>Удалить</button>
        <button type="button" className="ghost-button" onClick={() => setCloudContextMenu(null)}>Закрыть</button>
      </div>
    );
  }

  function renderRecipeUsesModal() {
    if (!recipeUsesModal) return null;
    const pageCount = Math.max(1, recipeUsesModal.matches.length);
    const safePage = clamp(recipeUsesModal.page, 0, pageCount - 1);
    const selectedRecipe = recipeUsesModal.matches[safePage] ?? null;
    const selectedTitle = selectedRecipe
      ? (resolveCellTitle(selectedRecipe.output.raw) || selectedRecipe.output.raw)
      : recipeUsesModal.raw;
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => setRecipeUsesModal(null)}>
        <div className="modal modal-recipe-uses" role="dialog" aria-modal="true" aria-label="Использования предмета" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <h2>Использования предмета</h2>
              <span className="modal-subtitle">{recipeUsesModal.raw}</span>
            </div>
            <div className="inline-actions">
              <button type="button" onClick={() => setRecipeUsesModal(null)}>Закрыть</button>
            </div>
          </div>
          <div className="settings-modal-body">
            {recipeUsesModal.status === 'loading' ? <div className="inline-status inline-status-default">Ищу рецепты...</div> : null}
            {recipeUsesModal.status === 'error' ? <div className="inline-status inline-status-warning">{recipeUsesModal.error ?? 'Не удалось загрузить применения.'}</div> : null}
            {recipeUsesModal.status === 'ready' && !recipeUsesModal.matches.length ? (
              <div className="inline-hint inline-hint-warning">Этот предмет не найден в ингредиентах рецептов.</div>
            ) : null}
            {selectedRecipe ? (
              <div className="recipe-uses-view">
                <div className="recipe-uses-output">
                  <IconSurfaceSettingsHost surfaceId="craftOutput" title="Настроить результат рецепта">
                    <button
                      type="button"
                      className="output-icon-slot output-icon-button"
                      data-item-raw={selectedRecipe.output.raw}
                      onMouseEnter={() => updateHoveredItemRaw(selectedRecipe.output.raw)}
                      onMouseLeave={() => updateHoveredItemRaw((current) => (current === selectedRecipe.output.raw ? null : current))}
                      onFocus={() => updateHoveredItemRaw(selectedRecipe.output.raw)}
                      onBlur={() => updateHoveredItemRaw((current) => (current === selectedRecipe.output.raw ? null : current))}
                      onClick={() => openRecipeFromUses(selectedRecipe)}
                    >
                      {renderCraftItemIcon(selectedRecipe.output.raw, selectedRecipe.output_resolution?.icon_url, selectedRecipe.output_resolution?.animated, selectedRecipe.output_resolution?.animation_meta?.frametime, selectedTitle)}
                      {renderItemTooltip(selectedRecipe.output.raw)}
                    </button>
                  </IconSurfaceSettingsHost>
                  <div>
                    <strong>{selectedTitle}</strong>
                    <span>{selectedRecipe.output.raw}</span>
                    <span>{selectedRecipe.source.path ?? 'Recipes'}</span>
                  </div>
                </div>
                <IconSurfaceSettingsHost surfaceId={selectedRecipe.matrix.length === 9 ? 'craftGrid9' : 'craftGrid'} title="Настроить сетку рецепта">
                  <div className="grid-scroll-zone recipe-uses-grid">
                    <WorkbenchGrid parameter={selectedRecipe.cube_parameter} rotatable={selectedRecipe.cube_rotatable}
                      matrix={selectedRecipe.matrix}
                      atlas={itemPanelAtlas}
                      atlasImageUrl={itemPanelAtlas ? normalizeAtlasImageUrl(itemPanelAtlas.image_url) : ''}
                      displayMode={uiPreferences.display_mode}
                      animationsEnabled={areAnimationsEnabled}
                      editorMode="view"
                      extremeGroupGap={uiPreferences.workspace_layout.extreme_grid_gap ?? 8}
                      heldItemRaw={null}
                      tooltipsDisabled={false}
                      resolveCellTitle={resolveCellTitle}
                      resolveIconStyle={resolveRecipeGridIconStyle}
                      renderItemTooltip={renderItemTooltip}
                      onItemHover={updateHoveredItemRaw}
                      onCellClick={() => undefined}
                      onCellContextMenu={() => undefined}
                      onCellChange={() => undefined}
                    />
                  </div>
                </IconSurfaceSettingsHost>
                <div className="recipe-uses-actions">
                  <button type="button" className="ghost-button icon-button" aria-label="uses-prev-page" disabled={safePage <= 0} onClick={() => changeRecipeUsesPage(-1)}>‹</button>
                  <strong>{safePage + 1}/{pageCount}</strong>
                  <button type="button" className="ghost-button icon-button" aria-label="uses-next-page" disabled={safePage >= pageCount - 1} onClick={() => changeRecipeUsesPage(1)}>›</button>
                  <button type="button" className="secondary-button" onClick={() => openRecipeFromUses(selectedRecipe)}>Открыть рецепт</button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  function renderHotkeyDebugPanel() {
    if (!isHotkeyDebugActive || !hotkeyDebugEvents.length) return null;
    return (
      <aside className="hotkey-debug-panel" aria-label="recipe-hotkey-debug">
        <div className="hotkey-debug-header">
          <strong>App debug</strong>
          <button type="button" className="ghost-button" onClick={() => setHotkeyDebugEvents([])}>clear</button>
        </div>
        <ol className="hotkey-debug-list">
          {hotkeyDebugEvents.map((entry) => (
            <li key={entry.id} className={`hotkey-debug-event hotkey-debug-${entry.level}`}>
              <div className="hotkey-debug-line">
                <span>{entry.timestamp}</span>
                <strong>{entry.message}</strong>
                <em>{debugCategoryLabels[entry.category]}</em>
              </div>
              {entry.details ? (
                <dl>
                  {Object.entries(entry.details).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{formatHotkeyDebugValue(value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </li>
          ))}
        </ol>
      </aside>
    );
  }

  function renderCustomItemModal() {
    if (!customItemForm) return null;
    const canUseGlobalScope = canManageSettings;
    const isCraftMode = customItemForm.mode === 'craft';
    const nbtRawPreview = buildNbtRawFromRoot(customItemNbtRoot);
    const itemRawBase = rawWithoutNbt(customItemForm.itemRaw);
    const finalRawPreview = nbtRawPreview ? `${itemRawBase}.withTag(${nbtRawPreview})` : itemRawBase;
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => setCustomItemForm(null)}>
        <div className="modal modal-scalable modal-custom-item" role="dialog" aria-modal="true" aria-label="Редактор предмета" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <h2>{isCraftMode ? 'Редактор предмета в рецепте' : 'Custom item'}</h2>
              <span className="modal-subtitle">{isCraftMode ? 'Изменения применятся только к выбранной ячейке или output.' : 'Создание и хранение пользовательского варианта предмета.'}</span>
            </div>
            <div className="inline-actions">
              <button type="button" onClick={() => setCustomItemForm(null)}>Закрыть</button>
            </div>
          </div>
          <div className="settings-modal-body custom-item-editor-body">
            <section className="custom-item-summary">
              <div>
                <span>Исходный raw</span>
                <code>{customItemForm.sourceRaw}</code>
              </div>
              <div>
                <span>Итоговый raw</span>
                <code>{finalRawPreview || '?'}</code>
              </div>
            </section>

            <section className="settings-section custom-nbt-section">
              <div className="settings-section-title">
                <h3>NBT</h3>
                <span>{nbtRawPreview ? nbtRawPreview : 'NBT не задан.'}</span>
              </div>
              <NbtTreeEditor
                root={customItemNbtRoot}
                collapsedPaths={collapsedNbtPaths}
                labelPrefix="custom-nbt"
                emptyText="NBT не задан. Добавьте поле, объект или список."
                onChange={setCustomItemNbtRoot}
                onCollapsedPathsChange={setCollapsedNbtPaths}
              />
            </section>

            <div className={`custom-item-config-grid ${isCraftMode ? 'is-craft-mode' : ''}`}>
              <section className="settings-section custom-main-section">
                <div className="settings-section-title compact">
                  <h3>Описание предмета</h3>
                  <span>{isCraftMode ? 'Только для текущего рецепта' : 'Название, raw и заметка'}</span>
                </div>
                <div className="settings-grid">
                  <label className="field-block">
                    <span>Название</span>
                    <input aria-label="custom-item-name" type="text" value={customItemForm.displayName} onChange={(event) => setCustomItemForm((current) => current ? { ...current, displayName: event.target.value } : current)} />
                  </label>
                  <label className="field-block">
                    <span>Raw предмета</span>
                    <input aria-label="custom-item-raw" type="text" value={customItemForm.itemRaw} onChange={(event) => setCustomItemForm((current) => current ? { ...current, itemRaw: event.target.value } : current)} />
                  </label>
                </div>
                <label className="field-block">
                  <span>Комментарий</span>
                  <textarea className="compact-textarea" aria-label="custom-item-comment" value={customItemForm.comment} onChange={(event) => setCustomItemForm((current) => current ? { ...current, comment: event.target.value } : current)} placeholder="Что это за предмет и зачем он нужен" rows={3} />
                </label>
                <div className="inline-hint">Для переливающихся вариантов укажите meta `*`, например `&lt;minecraft:wool:*&gt;`.</div>
              </section>

              {!isCraftMode ? (
                <section className="settings-section custom-save-section">
                  <div className="settings-section-title compact">
                    <h3>Где сохранить</h3>
                    <span>{customItemForm.storage === 'local' ? 'local hash' : '.cubixrecipes_admin/custom_items'}</span>
                  </div>
                  <div className="custom-save-options" role="group" aria-label="custom-item-storage">
                    <label className={`custom-save-option ${customItemForm.storage === 'local' ? 'active' : ''}`}>
                      <input
                        type="radio"
                        name="custom-item-storage"
                        checked={customItemForm.storage === 'local'}
                        onChange={() => setCustomItemForm((current) => current ? { ...current, storage: 'local', scope: 'user' } : current)}
                      />
                      <strong>Только для меня</strong>
                      <span>LocalStorage по hash пользователя.</span>
                    </label>
                    <label className={`custom-save-option ${customItemForm.storage === 'backend' ? 'active' : ''}`}>
                      <input
                        type="radio"
                        name="custom-item-storage"
                        checked={customItemForm.storage === 'backend'}
                        onChange={() => setCustomItemForm((current) => current ? { ...current, storage: 'backend' } : current)}
                      />
                      <strong>Backend</strong>
                      <span>Отдельная папка custom items, не scripts.</span>
                    </label>
                  </div>
                  {customItemForm.storage === 'local' ? (
                    <div className="inline-hint inline-hint-warning">Локальный custom item хранится в кэше браузера. После очистки LocalStorage/кэша он исчезнет.</div>
                  ) : (
                    <div className="inline-hint">Backend custom items сохраняются отдельно от рецептов: <code>.cubixrecipes_admin/custom_items/items.json</code>.</div>
                  )}
                  {customItemForm.storage === 'backend' ? (
                    <label className="field-block">
                      <span>Область backend</span>
                      <select
                        aria-label="custom-item-scope"
                        value={customItemForm.scope}
                        disabled={!canUseGlobalScope}
                        onChange={(event) => setCustomItemForm((current) => current ? { ...current, scope: event.target.value as 'global' | 'user' } : current)}
                      >
                        <option value="user">Только мой backend-предмет</option>
                        <option value="global">Для всех</option>
                      </select>
                    </label>
                  ) : null}
                </section>
              ) : null}
            </div>
            {customItemsStatus ? <div className="inline-status inline-status-default">{customItemsStatus}</div> : null}
            <div className="inline-actions">
              <button type="button" className="secondary-button" onClick={() => void saveCustomItemForm()}>{isCraftMode ? 'Применить к рецепту' : 'Сохранить предмет'}</button>
              <button type="button" className="ghost-button" onClick={() => setCustomItemForm(null)}>Отмена</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderWipeUpdateModal() {
    if (!isWipeUpdateOpen||!canManageModIcons) return null;
    const summary = itemCatalogSummary ?? {};
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => setIsWipeUpdateOpen(false)}>
        <div className="modal wipe-update-modal" role="dialog" aria-modal="true" aria-label="Обновление вайпа" onClick={(event) => event.stopPropagation()}>
          <div className="modal-header">
            <div>
              <h2>Обновление вайпа</h2>
              <span className="modal-subtitle">CSV, иконки, атласы и построчный itempanel.json в один общий каталог</span>
            </div>
            <div className="inline-actions">
              <button type="button" onClick={() => setIsWipeUpdateOpen(false)}>Закрыть</button>
            </div>
          </div>
          <div className="settings-modal-body wipe-update-steps">
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>1. itempanel.csv</h3>
                <span>Список предметов, legacy ID, meta и локализованные названия.</span>
              </div>
              <label
                className="file-drop-zone compact-drop-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void handleItemPanelCsvFiles(event.dataTransfer.files);
                }}
              >
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => {
                    if (event.target.files) {
                      void handleItemPanelCsvFiles(event.target.files);
                      event.currentTarget.value = '';
                    }
                  }}
                />
                <strong>Загрузить itempanel.csv</strong>
                <span>{itemPanelCsvUploading ? 'Загрузка...' : itemPanelCsvMessage || 'Ожидает CSV из NEI dump.'}</span>
              </label>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>2. Иконки</h3>
                <span>ZIP архивы modid_x32.zip или modid_x256.zip с PNG.</span>
              </div>
              <label
                className="file-drop-zone compact-drop-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void handleModIconArchiveFiles(event.dataTransfer.files);
                }}
              >
                <input
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(event) => {
                    if (event.target.files) {
                      void handleModIconArchiveFiles(event.target.files);
                      event.currentTarget.value = '';
                    }
                  }}
                />
                <strong>Загрузить ZIP иконок</strong>
                <span>{modIconUploading ? 'Загрузка...' : modIconMessage || 'Можно загрузить несколько архивов по очереди.'}</span>
              </label>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>3. Атласы</h3>
                <span>После загрузки ZIP пересоберите атласы для отображения иконок.</span>
              </div>
              <div className="inline-actions">
                <button type="button" className="secondary-button" disabled={modIconGenerating || !(modIconStatus?.archives.length)} onClick={() => void handleGenerateModIconAtlases()}>Сгенерировать атласы</button>
                <span>{modIconGenerating ? 'Генерация...' : `Атласов: ${modIconManifest?.atlases.length ?? modIconStatus?.manifest?.atlases.length ?? 0}`}</span>
              </div>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>4. itempanel.json</h3>
                <span>Построчный SNBT файл должен совпадать с itempanel.csv по количеству строк и порядку.</span>
              </div>
              <label
                className="file-drop-zone compact-drop-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void handleItemPanelJsonFiles(event.dataTransfer.files);
                }}
              >
                <input
                  type="file"
                  accept=".json,application/json,text/plain"
                  onChange={(event) => {
                    if (event.target.files) {
                      void handleItemPanelJsonFiles(event.target.files);
                      event.currentTarget.value = '';
                    }
                  }}
                />
                <strong>Загрузить itempanel.json</strong>
                <span>{itemPanelJsonUploading ? 'Загрузка...' : itemPanelJsonMessage || 'Файл с SNBT строками из NEI dump.'}</span>
              </label>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>5. oredict.txt (опционально)</h3>
                <span>Экспорт Forge Ore Dictionary, используется для замен &lt;ore:group&gt;.</span>
              </div>
              <label
                className="file-drop-zone compact-drop-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  void handleOreDictFile(event.dataTransfer.files);
                }}
              >
                <input
                  type="file"
                  accept=".txt,text/plain"
                  onChange={(event) => {
                    if (event.target.files) {
                      void handleOreDictFile(event.target.files);
                      event.currentTarget.value = '';
                    }
                  }}
                />
                <strong>Загрузить oredict.txt</strong>
                <span>{oreDictUploading ? 'Загрузка...' : oreDictMessage || 'Ожидает файл oredict.txt.'}</span>
              </label>
            </section>
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>6. Объединение и проверка</h3>
                <span>После объединения NEI получает raw-варианты с .withTag(...), а редактор строит дерево NBT.</span>
              </div>
              <div className="kv-grid">
                <div><span>Всего</span><strong>{String(summary.entries ?? itemPanelTranslations.entries.length)}</strong></div>
                <div><span>CSV</span><strong>{String(summary.csv_entries ?? 0)}</strong></div>
                <div><span>SNBT строк</span><strong>{String(summary.snbt_rows ?? 0)}</strong></div>
                <div><span>NBT варианты</span><strong>{String(summary.nbt_entries ?? 0)}</strong></div>
                <div><span>Merged CSV</span><strong>{summary.merged_csv_exists ? 'создан' : 'нет'}</strong></div>
              </div>
              <div className="inline-actions">
                <button type="button" className="secondary-button" disabled={itemPanelMerging} onClick={() => void handleMergeItemPanelFiles()}>{itemPanelMerging ? 'Объединение...' : 'Объединить файлы'}</button>
                <button type="button" className="ghost-button" onClick={() => void refreshItemCatalogTranslations()}>Обновить каталог</button>
                <button type="button" className="ghost-button" disabled={!summary.merged_csv_exists} onClick={() => window.open(getItemPanelMergedCsvUrl(), '_blank', 'noopener,noreferrer')}>Открыть объединенный файл</button>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  function renderModIconsPanel() {
    return (
      <DiagnosticsModIconsPanel
        catalogEntries={itemPanelTranslations.entries}
        status={modIconStatus}
        manifest={modIconManifest}
        message={modIconMessage}
        uploading={modIconUploading}
        generating={modIconGenerating}
        archiveAction={modIconArchiveAction}
        normalizeImageUrl={resolveAtlasPageUrl}
        onRefreshStatus={() => void refreshModIconStatus()}
        onDownloadArchive={handleDownloadModIconArchive}
        onCleanArchive={(filename) => void handleCleanModIconArchive(filename)}
        onDeleteArchive={(filename) => void handleDeleteModIconArchive(filename)}
      />
    );
  }

  function renderCloudStoragePanel() {
    const currentScriptsDir = settings?.scripts_dir ?? '';
    const hasVolatileScriptsDir = currentScriptsDir ? isVolatileScriptsDir(currentScriptsDir) : false;
    return (
      <div className="workspace-layout workspace-layout-admin">
        <div className="workspace-column workspace-left">
          <div className="workspace-panel-shell panel-admin-cloud">
            <Panel title="Облачное хранилище" subtitle="Все найденные .zs файлы">
              <div className="admin-users-toolbar">
                <button type="button" className="secondary-button" onClick={() => void refreshCloudFiles()}>Обновить</button>
                <span>{cloudStatus}</span>
              </div>
              <div className={`cloud-storage-path ${hasVolatileScriptsDir ? 'is-warning' : 'is-ok'}`}>
                <div>
                  <span>Текущий scripts_dir</span>
                  <code>{currentScriptsDir || 'загружается...'}</code>
                </div>
                <strong>{hasVolatileScriptsDir ? 'Временный путь: файлы могут пропасть после деплоя.' : 'Persistent путь для активных .zs.'}</strong>
                {canManageSettings && currentScriptsDir !== PERSISTENT_SCRIPTS_DIR ? (
                  <button type="button" className="secondary-button" aria-label="use-persistent-scripts-dir" disabled={!settings || cloudStorageUpdating} onClick={() => void switchCloudStorageToPersistentPath()}>
                    Использовать /data/scripts
                  </button>
                ) : null}
              </div>
              <div className="admin-file-list" aria-label="cloud-zs-files">
                {cloudFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    className="admin-file-row admin-file-button"
                    aria-label={`cloud-file-${file.name}`}
                    title={file.path}
                    onClick={()=>{if(can(authUser,'files:download'))void downloadCloudFile(file.path);}}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setCloudContextMenu({ path: file.path, x: event.clientX, y: event.clientY });
                    }}
                  >
                    <div>
                      <strong>{file.name}</strong>
                      <span>{file.path}</span>
                    </div>
                    <div>
                      <span>{formatFileSize(file.size)}</span>
                      <span>{file.recipeCount} recipes</span>
                    </div>
                  </button>
                ))}
                {!cloudFiles.length ? <div className="inline-hint inline-hint-warning">Файлы .zs не найдены.</div> : null}
              </div>
            </Panel>
          </div>
        </div>
        <div className="workspace-column workspace-right">
          {authUser.is_root_admin && isRootBackupOpen ? (
            <div className="workspace-panel-shell panel-root-backup">
              <Panel title="ROOT backup" subtitle="Скрытые копии не участвуют в работе сайта">
                <div className="admin-users-toolbar">
                  <button type="button" className="secondary-button" onClick={() => void refreshRootBackups()}>Обновить backup</button>
                  <span>{cloudBackupStatus}</span>
                </div>
                <div className="admin-file-list" aria-label="root-backup-files">
                  {cloudBackups.map((backup) => (
                    <button key={backup.id} type="button" className="admin-file-row admin-file-button" onClick={() => void downloadRootBackup(backup)}>
                      <div>
                        <strong>{backup.name}</strong>
                        <span>{backup.originalPath}</span>
                      </div>
                      <span>{formatFileSize(backup.size)}</span>
                    </button>
                  ))}
                  {!cloudBackups.length ? <div className="inline-hint inline-hint-warning">Backup пока пуст.</div> : null}
                </div>
              </Panel>
            </div>
          ) : (
            <div className="workspace-panel-shell panel-admin-cloud-note">
              <Panel title="Действия" subtitle="Контекстное меню файла">
                <div className="inline-hint">ПКМ по файлу: скачать, переименовать или удалить.</div>
              </Panel>
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderRecipeFilesPanel() {
    const selectedUploadedDrafts = uploadedDrafts.filter((draft) => selectedUploadedDraftIds[draft.id]);
    const selectedUploadedDraftCount = selectedUploadedDrafts.length;
    const allUploadedDraftsSelected = uploadedDrafts.length > 0 && selectedUploadedDraftCount === uploadedDrafts.length;
    const activeUploadedDraft = getActiveUploadedDraft();
    const fileActionDrafts = getDraftsForFileAction();
    return (
      <div className="workspace-panel-shell panel-recipe-files">
        <Panel title="Файлы рецептов" subtitle="Загрузка, редактирование и скачивание">
          <label
            className="file-drop-zone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void importRecipeFiles(event.dataTransfer.files);
            }}
          >
            <input
              type="file"
              accept=".zs,text/plain"
              multiple
              onChange={(event) => {
                if (event.target.files) {
                  void importRecipeFiles(event.target.files);
                  event.currentTarget.value = '';
                }
              }}
            />
            <strong>Закиньте свои файлы для редактирования рецептов</strong>
            <span>.zs файлы можно перетащить сюда или выбрать через окно файла</span>
          </label>
          {uploadedDrafts.length ? (
            <div className="uploaded-drafts-list" aria-label="uploaded-drafts">
              <div className="uploaded-draft-toolbar">
                <label className="uploaded-draft-select-all">
                  <input
                    type="checkbox"
                    checked={allUploadedDraftsSelected}
                    onChange={(event) => setAllUploadedDraftsSelected(event.target.checked)}
                  />
                  <span>Все файлы</span>
                </label>
                <span>{selectedUploadedDraftCount ? `Выбрано: ${selectedUploadedDraftCount}` : `${uploadedDrafts.length} файлов`}</span>
              </div>
              {uploadedDrafts.map((draft) => (
                <div
                  key={draft.id}
                  role="button"
                  tabIndex={0}
                  className={`uploaded-draft-row ${selectedDraftId === draft.id ? 'active' : ''}`.trim()}
                  aria-label={`Открыть ${draft.name}`}
                  onClick={() => {
                    setSelectedDraftId(draft.id);
                    void handleParse(draft.text);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedDraftId(draft.id);
                      void handleParse(draft.text);
                    }
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label={`Выбрать ${draft.name}`}
                    checked={Boolean(selectedUploadedDraftIds[draft.id])}
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                    onChange={(event) => setUploadedDraftSelection(draft.id, event.target.checked)}
                  />
                  <span>{draft.name}</span>
                  <small>{Math.max(1, Math.round(draft.size / 1024))} KB</small>
                </div>
              ))}
            </div>
          ) : null}
          {activeUploadedDraft ? (
            <label className="field-block local-script-editor">
              <span>Локальный редактор .zs</span>
              <textarea
                aria-label="local-script-editor"
                value={activeUploadedDraft.text}
                onChange={(event) => updateUploadedDraftText(activeUploadedDraft.id, event.target.value)}
              />
            </label>
          ) : null}
          <div className="file-actions">
            <button type="button" className="secondary-button" aria-label="download-active-draft" disabled={!activeUploadedDraft} onClick={downloadActiveUploadedDraft}>Скачать текущий</button>
            <button type="button" aria-label="upload-drafts-cloud" disabled={!fileActionDrafts.length || !canManageCloudFiles} onClick={() => void uploadDraftsToCloud(fileActionDrafts)}>Выгрузить в Облако</button>
          </div>
          {selectedUploadedDraftCount ? (
            <div className="uploaded-draft-selection-actions">
              <button type="button" className="secondary-button" onClick={() => downloadUploadedDrafts(selectedUploadedDrafts)}>Скачать выбранные</button>
              <button type="button" className="ghost-button" onClick={() => deleteUploadedDrafts(selectedUploadedDrafts)}>Удалить выбранные</button>
              <button type="button" className="ghost-button" onClick={() => setSelectedUploadedDraftIds({})}>Снять выбор</button>
            </div>
          ) : null}
        </Panel>
        <RecipeCatalog
          activeServerId={activeServerId}
          onOpenRecipe={async uid => { await openRecipeFromCatalog(uid); }}
          onOpenServerRecipe={canCreateTemplates||canEditRecipes?preview=>openServerRecipePreview(preview):undefined}
          english={uiPreferences.language === 'en'}
          resolveOutputTitle={resolveCellTitle}
          renderOutputIcon={(raw, iconUrl, title) => renderCraftItemIcon(raw, iconUrl ?? getCachedItemIconUrl(raw), false, undefined, title)}
        />
      </div>
    );
  }

  function renderCloudUploadConflictModal() {
    if (!cloudUploadConflict) return null;
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => resolveCloudUploadConflict('cancel')}>
        <div
          className="modal cloud-upload-conflict-modal"
          role="dialog"
          aria-modal="true"
          aria-label="cloud-upload-conflict"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="modal-header">
            <div>
              <h2>Файл уже есть в Облаке</h2>
              <span className="modal-subtitle">Выберите, что сделать с файлом {cloudUploadConflict.filename}.</span>
            </div>
          </div>
          <div className="settings-modal-body">
            <div className="cloud-save-preview">
              <span>Файл</span>
              <strong>{cloudUploadConflict.filename}</strong>
            </div>
            <div className="cloud-conflict-actions">
              <button type="button" aria-label="cloud-upload-overwrite" onClick={() => resolveCloudUploadConflict('overwrite')}>Перезаписать</button>
              <button type="button" className="secondary-button" aria-label="cloud-upload-append" onClick={() => resolveCloudUploadConflict('append')}>Объединить</button>
              <button type="button" className="ghost-button" aria-label="cloud-upload-cancel" onClick={() => resolveCloudUploadConflict('cancel')}>Отмена</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderLocalSaveModal() {
    if (!isLocalSaveModalOpen) return null;
    const activeDraft = getActiveUploadedDraft();
    const canReplace = Boolean(activeDraft && findRecipeBlockInDraft(activeDraft));
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => setIsLocalSaveModalOpen(false)}>
        <div
          className="modal cloud-save-modal"
          role="dialog"
          aria-modal="true"
          aria-label="local-save-choice"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="modal-header">
            <div>
              <h2>Сохранить локально</h2>
              <span className="modal-subtitle">{activeDraft ? activeDraft.name : 'Локальный .zs файл не выбран'}</span>
            </div>
            <button type="button" className="ghost-button" onClick={() => setIsLocalSaveModalOpen(false)}>Закрыть</button>
          </div>
          <div className="settings-modal-body">
            <div className="cloud-save-preview">
              <span>Рецепт</span>
              <strong>{outputRaw}</strong>
            </div>
            <div className="cloud-conflict-actions">
              <button type="button" aria-label="local-save-download" onClick={() => executeLocalSave('download')}>Скачать .zs</button>
              <button type="button" className="secondary-button" aria-label="local-save-append" disabled={!activeDraft} onClick={() => executeLocalSave('append-uploaded')}>Добавить в файл</button>
              <button type="button" className="secondary-button" aria-label="local-save-replace" disabled={!canReplace} onClick={() => executeLocalSave('replace-uploaded')}>Заменить в файле</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderCloudSaveModal() {
    if (!isCloudSaveModalOpen) return null;
    return <CloudRecipeSaveDialog filename={cloudSaveNameDraft} error={cloudSaveError} saving={cloudSaving}
      modFilename={modRecipeFilename(outputRaw)} presets={savePresets.value}
      onChange={value => { setCloudSaveNameDraft(value); setCloudSaveError(''); }}
      onClose={() => { setIsCloudSaveModalOpen(false); setCloudSaveError(''); }}
      onSubmit={() => void submitCloudSave()} onManage={() => setSavePresetsOpen(true)} />;
  }

  function renderSaveConflictModal() {
    if (!isSaveConflictModalOpen) return null;
    return (
      <div className="modal-backdrop" role="presentation" onClick={() => setIsSaveConflictModalOpen(false)}>
        <div
          className="modal save-conflict-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Выбор способа сохранения рецепта"
          onClick={(event) => event.stopPropagation()}
          style={{ maxWidth: '600px', width: '100%' }}
        >
          <div className="modal-header">
            <div>
              <h2>Сохранение рецепта</h2>
              <span className="modal-subtitle">
                Рецепт для предмета {outputRaw} уже существует в файлах проекта.
              </span>
            </div>
            <button type="button" className="ghost-button" onClick={() => setIsSaveConflictModalOpen(false)}>Закрыть</button>
          </div>
          <div className="settings-modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
            <div className="conflict-files-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '20px' }}>
              {saveConflictMatches.map((match) => {
                const filePath = match.source.path || 'Неизвестный файл';
                const fileName = filePath.split(/[\\/]/).pop() || filePath;
                return (
                  <div key={match.recipe_uid} className="conflict-file-item" style={{
                    border: '1px solid var(--border-color, #3f3f46)',
                    borderRadius: '6px',
                    padding: '12px',
                    background: 'var(--bg-secondary, #18181b)'
                  }}>
                    <div style={{ marginBottom: '12px', wordBreak: 'break-all' }}>
                      <strong style={{ display: 'block', fontSize: '1.1em', marginBottom: '4px' }}>{fileName}</strong>
                      <span style={{ fontSize: '0.85em', color: 'var(--text-muted, #a1a1aa)' }}>{filePath}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="primary-button"
                        onClick={() => void executeConflictSaveOverwrite(match)}
                      >
                        Перезаписать рецепт
                      </button>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => void executeConflictSaveAdditional(filePath)}
                      >
                        Сохранить как дополнительный
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="inline-actions" style={{ borderTop: '1px solid var(--border-color, #3f3f46)', paddingTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setIsSaveConflictModalOpen(false);
                  openCloudSaveModal(cloudSaveNameDraft || defaultPresetFilename(savePresets.value, outputRaw));
                }}
              >
                Выбрать файл для сохранения
              </button>
              <button
                type="button"
                className="ghost-button"
                onClick={() => setIsSaveConflictModalOpen(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  function renderDraftBatchCloudModal() {
    if (!draftBatchCloudTemplates?.length || !draftBatchCloudPlan || draftBatchCloudScope !== draftAlternativeScope) return null;
    const validation = validateCloudRecipeFilename(draftBatchCloudNameDraft);
    return <DraftBatchCloudDialog templates={draftBatchCloudTemplates} plan={draftBatchCloudPlan}
      filename={draftBatchCloudNameDraft} busy={draftUploading} invalidFilename={Boolean(validation.error)}
      error={draftBatchCloudError || validation.error} onClose={closeDraftBatchCloudModal}
      onFilenameChange={value=>{setDraftBatchCloudNameDraft(value);setDraftBatchCloudError('')}}
      onSubmit={()=>void submitDraftBatchCloud()}/>;
  }

  function renderDraftCatalogIcon(raw: string) {
    let resolvedRaw = raw;
    if (raw.startsWith('<ore:') && raw.endsWith('>')) {
      const group = raw.slice(5, -1);
      const items = oreDictGroups[group.toLowerCase()] || [];
      if (items.length > 0) {
        const priorityMod = oreDictIconPriority[group];
        if (priorityMod) {
          const matched = items.find(item => item.toLowerCase().includes(priorityMod.toLowerCase()));
          if (matched) resolvedRaw = matched;
          else resolvedRaw = items[0];
        } else {
          resolvedRaw = items[0];
        }
      }
    }

    const resolvedIcon = atlasLookup.resolve(resolvedRaw, { surface: 'diagnostics', preferredSize: 32, wildcardTick: wildcardCycleTick });
    if (resolvedIcon?.style && resolvedIcon.candidate.source !== 'fallback') {
      return <ItemSprite atlasStyle={resolvedIcon.style} atlasClassName="nei-atlas-icon" alt="" />;
    }
    const iconUrl = resolvedIcon?.candidate.source === 'fallback' ? resolvedIcon.candidate.imageUrl : itemSearchIcons[resolvedRaw];
    return <ItemSprite imageUrl={iconUrl} alt="" onImageError={() => setItemSearchIcons((current) => ({ ...current, [resolvedRaw]: null }))} />;
  }

  function renderTextureToolsPanel() {
    return (
      <ItemTextureToolsPanel
        language={uiPreferences.language}
        title={t('textures.modsDropdown')}
        subtitle={uiPreferences.language === 'ru' ? 'Кэш иконок из itempanel.csv' : 'Icon cache from itempanel.csv'}
        modsLabel={t('textures.modsDropdown')}
        loadSelectedLabel={t('textures.loadSelected')}
        stopLabel={t('textures.stop')}
        resumeLabel={t('textures.resume')}
        cancelLabel={t('textures.cancel')}
        selectAllLabel={t('textures.selectAll')}
        clearAllLabel={t('textures.clearAll')}
        progressLabel={t('textures.progress')}
        iconsLabel={t('status.icons')}
        emptyLabel={t('textures.empty')}
        isOpen={isTextureModsOpen}
        loadState={textureLoadState}
        loadStatus={textureLoadStatus}
        mods={itemPanelModSummaries}
        selectedMods={selectedTextureMods}
        iconsResolved={iconsResolved}
        iconTotal={iconTotal}
        onToggleOpen={() => setIsTextureModsOpen((value) => !value)}
        onLoadSelected={() => void loadSelectedTextures()}
        onPause={handlePauseTextureLoading}
        onResume={handleResumeTextureLoading}
        onCancel={handleCancelTextureLoading}
        onSelectAll={() => setAllTextureModSelections(true)}
        onClearAll={() => setAllTextureModSelections(false)}
        onToggleMod={toggleTextureModSelection}
      />
    );
  }

  function renderAdminUsersContent() {
    return <AccountAccessPanel
      users={adminUsers}
      status={adminUsersStatus}
      isOwner={authUser.is_root_admin}
      onRefresh={refreshAdminUsers}
      onSaved={refreshAdminUsers}
      renderIdentityReview={(user) => <IdentityReview user={user} onDone={async()=>{await Promise.all([refreshAdminUsers(),refreshAccessControl()]);}}/>}
    />;
  }

  function renderAccessControlContent() {
    if (!authUser.is_root_admin) return null;
    return (
      <div className="access-control-panel">
        <div className="admin-users-toolbar">
          <button type="button" className="secondary-button" onClick={() => void refreshAccessControl()}>Обновить whitelist</button>
          <span>{accessStatus}</span>
        </div>
        <label className="switch-field">
          <span>Whitelist режим</span>
          <input
            aria-label="whitelist-enabled"
            type="checkbox"
            checked={accessControl.whitelist_enabled}
            onChange={(event) => void saveAccessControl(event.target.checked)}
          />
        </label>
        <label className="field-block">
          <span>Whitelist email</span>
          <textarea
            aria-label="whitelist-emails"
            value={accessWhitelistDraft}
            onChange={(event) => setAccessWhitelistDraft(event.target.value)}
          />
        </label>
        <button type="button" className="secondary-button" aria-label="save-whitelist" onClick={() => void saveAccessControl()}>Сохранить whitelist</button>
      </div>
    );
  }

  function renderAdminUsersPanel() {
    if (!canManageRoles) return null;
    return (
      <div className="workspace-panel-shell panel-admin-users">
        <Panel title="Аккаунты и доступ" subtitle="Права аккаунтов и игровых серверов">
          {renderAdminUsersContent()}
          {renderAccessControlContent()}
        </Panel>
      </div>
    );
  }

  function renderItemCaseAliasPanel() {
    return (
      <ItemCaseAliasPanel
        report={itemCaseAliasReport}
        status={itemCaseAliasStatus}
        canManage={canManageModIcons}
        generating={itemCaseAliasGenerating}
        logUploading={itemCaseAliasLogUploading}
        manualSaving={manualAliasSaving}
        manualAliasKey={manualAliasKey}
        manualAliasValue={manualAliasValue}
        onGenerate={() => void handleGenerateItemCaseAliasReport()}
        onRefresh={() => void refreshItemCaseAliasReport()}
        onLogFilesChange={(files) => void handleItemCaseAliasLogFiles(files)}
        onManualAliasKeyChange={setManualAliasKey}
        onManualAliasValueChange={setManualAliasValue}
        onSaveManualAlias={() => void handleSaveManualItemCaseAlias()}
      />
    );
  }

  function renderDebugSectionContent() {
    // The sample is computed only for the live icon settings; the historical
    // 64-variant experiment is no longer part of the production workspace.
    switch (debugSection) {
      case 'nickSettings':
        return canConfigureNicks ? <Suspense fallback={<p role="status">Загрузка подключения…</p>}><NickSettings key={authUser.email}/></Suspense> : null;
      case 'modIcons':
        return canManageModIcons ? <CatalogMaintenancePanel key={authUser.email+':'+(activeServerId||'')} serverId={activeServerId} canPreview3D={!!authUser.is_root_admin||(['admin','senior_admin','deputy_manager','manager'].includes(authUser.role)&&canManageModIcons)} navRequest={navTechnicalRequest?.section==='modIcons'?navTechnicalRequest:undefined} atlases={renderModIconsPanel} aliases={renderItemCaseAliasPanel} ore={renderOreDictPriorityPanel} onImport={()=>setIsWipeUpdateOpen(true)}/> : null;
      case 'iconSettings': {
        if(!canManageSettings)return null;
        const raw=outputRaw||visibleNeiRawItems[0]||'<minecraft:planks>';
        const useOutput=Boolean(outputRaw)&&raw===outputRaw;
        return <div className="debug-section-grid"><IconEditVisibilityControl enabled={iconSettingsEnabled} onChange={setIconSettingsEnabledForAdmin} focusRevision={navTechnicalRequest?.section==='iconSettings'&&navTechnicalRequest.view==='controls'?navTechnicalRequest.revision:undefined}/><IconSettingsPanel
          profile={iconSettingsProfile}
          settings={iconSettingsProfile==='mobile'?uiPreferences.mobile_icon_surfaces:uiPreferences.icon_surfaces}
          renderSampleIcon={()=>renderCraftItemIcon(raw,useOutput?recipe.output_resolution?.icon_url:itemSearchIcons[raw],useOutput?recipe.output_resolution?.animated:false,useOutput?recipe.output_resolution?.animation_meta?.frametime:undefined,resolveCellTitle(raw)||raw)}
          onProfileChange={setIconSettingsProfile} onChange={patchIconSurface} onResetAll={resetIconSurfaces}/></div>;
      }
      case 'access':
        return (
          <DiagnosticsAccessPanel
            navRequest={navTechnicalRequest?.section==='access'?navTechnicalRequest:undefined}
            usersContent={canManageRoles ? renderAdminUsersContent() : <div className="inline-hint inline-hint-warning">Управление ролями доступно только администраторам.</div>}
            isOwner={authUser.is_root_admin}
            onManualRefresh={refreshAccessControl}
            whitelistContent={authUser.is_root_admin ? renderAccessControlContent() : null}
          />
        );
      case 'modReplacement':
        return renderModReplacementPanel();
      case 'mcp':
        return activeServerId && can(authUser,'mcp:use') ? <McpPanel key={activeServerId} serverId={activeServerId} /> : null;
      case 'itemPrices':
        return (
          <>
          {canManagePrices&&<details className="manual-pending-prices">
            <summary>💰 Локальные изменения: {manualSnapshot.changes.length}</summary>
            <small>Ожидают отдельного переноса через MCP. Игровые цены не менялись.</small>
            {manualSnapshot.changes.map(change=><button type="button" className="ghost-button" key={change.id} onClick={()=>setManualPriceRaw(`<${change.rule.registryName}${change.rule.meta?":"+change.rule.meta:""}>${change.rule.nbt?'.withTag('+change.rule.nbt+')':""}`)}>
              <span>{change.rule.registryName}:{change.rule.meta??0}</span><strong>{formatMinimumPrice(change.rule.price)} куб / шт.</strong>
            </button>)}
          </details>}
          <ItemPricesPanel
            key={activeServerId ?? 'no-server'}
            canManage={canManagePrices}
            current={itemPrices}
            status={itemPricesStatus}
            onRefresh={() => {void refreshItemPrices();void refreshManual();}}
            onImported={(next) => {
              if (itemPricesServerRef.current !== activeServerId) return;
              itemPricesRequestRef.current += 1;
              setItemPrices(next);
              setItemPricesLoadedServer(activeServerId ?? null);
              setItemPricesStatus(`Импортировано правил: ${next.prices.length}`);
            }}
          />
          </>
        );
      default:
        return <DiagnosticsConsolePanel
          navRequest={navTechnicalRequest?.section==='overview'?navTechnicalRequest:undefined}
          staff={authUser.is_root_admin?(request)=><Suspense fallback={<p role="status">Загрузка служебных инструментов…</p>}><StaffIntegrationTools key={authUser.email} isRoot={!!authUser.is_root_admin} navRequest={request}/></Suspense>:undefined}
          status={<DiagnosticsOverviewPanel status={status} backendAvailable={backendAvailable}
            lastApiStatus={lastApiStatus} lastParseResult={lastParseResult} debugActive={isHotkeyDebugActive}
            textureLoadState={textureLoadState} iconsResolved={iconsResolved} iconTotal={iconTotal}
            draftCount={recipeDraftTemplates.length} recipeType={recipe.recipe_type} bindingMode={recipeBindingMode}
            summary={summary} filledCells={filledCells} nullCells={nullCells} unresolvedCells={unresolvedCells}
            outputIconFound={Boolean(recipe.output_resolution?.icon_url)} showDetails={canUseDebug}/>}
          logs={(canUseDebug||canManageSettings)?<DiagnosticsLogsPanel canManageSettings={canManageSettings} canUseDebug={canUseDebug} onDebugEnabledChange={setHotkeyDebugEnabledForAdmin} focusRevision={navTechnicalRequest?.section==='overview'&&navTechnicalRequest.view==='debug'?navTechnicalRequest.revision:undefined} events={hotkeyDebugEvents} categoryLabels={debugCategoryLabels}
            levelLabels={debugLevelLabels} categoryFilters={debugFilters} levelFilters={debugLevelFilters}
            debugActive={isHotkeyDebugActive} onCategoryFilterChange={toggleDebugFilter} onLevelFilterChange={toggleDebugLevel}/>:null}/>;
    }
  }

  function renderOreDictPriorityPanel() {
    const groupsWithMultipleMods = Object.entries(oreDictGroups).filter(([, items]) => {
      const mods = new Set(items.map(item => parseItemRaw(item)?.key.split(':')[0] || 'unknown'));
      return mods.size > 1;
    }).sort((a, b) => a[0].localeCompare(b[0]));

    return (
      <div className="workspace-layout workspace-layout-admin">
        <div className="workspace-column workspace-left">
          <div className="workspace-panel-shell panel-admin-mod-icons">
            <Panel title="Приоритет модов OreDict" subtitle="Выбор мода по умолчанию для отображения иконки группы">
              <section className="settings-section">
                <div className="settings-section-title">
                  <h3>Группы с несколькими вариантами</h3>
                  <span>Настройка сохраняется локально в браузере.</span>
                </div>
                {groupsWithMultipleMods.length === 0 ? (
                  <div className="inline-hint">Нет групп с предметами из разных модов (или словарь не загружен).</div>
                ) : (
                  <div className="case-alias-table-wrap">
                    <table className="case-alias-table">
                      <thead>
                        <tr>
                          <th>Группа</th>
                          <th>Доступные моды</th>
                          <th>Приоритет</th>
                        </tr>
                      </thead>
                      <tbody>
                        {groupsWithMultipleMods.map(([group, items]) => {
                          const mods = Array.from(new Set(items.map(item => parseItemRaw(item)?.key.split(':')[0] || 'unknown')));
                          const currentPriority = oreDictIconPriority[group] || '';
                          return (
                            <tr key={group}>
                              <td><code>ore:{group}</code></td>
                              <td>{mods.join(', ')}</td>
                              <td>
                                <select 
                                  value={currentPriority}
                                  onChange={(e) => setOreDictIconPriority(curr => ({ ...curr, [group]: e.target.value }))}
                                  style={{ width: '100%', padding: '4px', background: 'var(--surface-sunken)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
                                >
                                  <option value="">(первый попавшийся)</option>
                                  {mods.map(mod => <option key={mod} value={mod}>{mod}</option>)}
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  async function handleScanReplacement(modid: string) {
    const requestId = ++replacementScanId.current;
    setScannedReplacementItems([]);
    setReplacementMappings({});
    if (!modid) {
      setReplacementLoading(false);
      setReplacementStatus('');
      return;
    }
    setReplacementLoading(true);
    setReplacementStatus(uiPreferences.language === 'ru' ? 'Сканирую крафты...' : 'Scanning recipes...');
    try {
      const response = await scanModReplacement(modid);
      if (requestId !== replacementScanId.current) return;
      setScannedReplacementItems(response.items);
      const initial: Record<string, string> = {};
      response.items.forEach((item) => {
        initial[item.raw] = '';
      });
      setReplacementMappings(initial);
      setReplacementStatus(
        uiPreferences.language === 'ru'
          ? `Найдено предметов: ${response.items.length}`
          : `Found items: ${response.items.length}`
      );
    } catch (error) {
      if (requestId === replacementScanId.current) setReplacementStatus(error instanceof Error ? error.message : String(error));
    } finally {
      if (requestId === replacementScanId.current) setReplacementLoading(false);
    }
  }

  async function handleReplaceModItems() {
    if (!selectedReplacementMod) return;
    
    const activeReplacements: Record<string, string> = {};
    let hasUnmapped = false;
    scannedReplacementItems.forEach((item) => {
      const mapped = replacementMappings[item.raw];
      if (mapped) {
        activeReplacements[item.raw] = mapped;
      } else {
        hasUnmapped = true;
      }
    });

    if (hasUnmapped) {
      const msg = uiPreferences.language === 'ru'
        ? 'Пожалуйста, заполните все пустые ячейки перед заменой!'
        : 'Please fill all empty slots before replacing!';
      alert(msg);
      return;
    }

    if (Object.keys(activeReplacements).length === 0) {
      const msg = uiPreferences.language === 'ru'
        ? 'Нет предметов для замены.'
        : 'No items to replace.';
      alert(msg);
      return;
    }

    const confirmMsg = uiPreferences.language === 'ru'
      ? `Вы действительно хотите заменить ${Object.keys(activeReplacements).length} предметов во всех рецептах? Это изменит файлы конфигурации.`
      : `Are you sure you want to replace ${Object.keys(activeReplacements).length} items in all recipes? This will modify configuration files.`;
    if (!window.confirm(confirmMsg)) {
      return;
    }

    setReplacementLoading(true);
    setReplacementStatus(uiPreferences.language === 'ru' ? 'Заменяю предметы во всех файлах...' : 'Replacing items in all files...');
    try {
      const response = await replaceModItems(selectedReplacementMod, activeReplacements);
      const successMsg = uiPreferences.language === 'ru'
        ? `Успешно заменено предметов: ${response.count} в ${response.files.length} файлах!`
        : `Successfully replaced ${response.count} items in ${response.files.length} files!`;
      setReplacementStatus(successMsg);
      alert(successMsg);
      await handleScanReplacement(selectedReplacementMod);
    } catch (error) {
      setReplacementStatus(error instanceof Error ? error.message : String(error));
      alert(error instanceof Error ? error.message : String(error));
    } finally {
      setReplacementLoading(false);
    }
  }

  useEffect(() => {
    if (workspaceTab === 'technical' && debugSection === 'modReplacement') {
      void handleScanReplacement(selectedReplacementMod);
    }
  }, [selectedReplacementMod, workspaceTab, debugSection]);

  function renderModReplacementPanel() {
    return (
      <ModReplacementPanel
        language={uiPreferences.language}
        mods={itemPanelModSummaries}
        selectedMod={selectedReplacementMod}
        items={scannedReplacementItems}
        mappings={replacementMappings}
        loading={replacementLoading}
        status={replacementStatus}
        heldItemRaw={heldItemRaw}
        neiPanel={renderNeiPanel()}
        renderItemIcon={renderCraftItemIcon}
        resolveItemTitle={resolveCellTitle}
        getCachedItemIconUrl={getCachedItemIconUrl}
        onSelectedModChange={setSelectedReplacementMod}
        onMappingChange={(raw, mapped) => setReplacementMappings((current) => ({ ...current, [raw]: mapped }))}
        onHeldItemChange={(raw) => setHeldItemFromExternal(raw, 'mod-replacement')}
        onReplace={() => void handleReplaceModItems()}
      />
    );
  }

  function renderTechnicalWorkspace() {


    return (
      <TechnicalPanelShell
        title="Техническая панель"
        sections={technicalSections}
        activeSection={debugSection}
        onSelectSection={(section)=>{setNavTechnicalRequest(undefined);setDebugSection(section)}}
      >
        {renderDebugSectionContent()}
      </TechnicalPanelShell>
    );
  }

  function renderWorkspace() {
    if(!workspaceTabs.some(t=>t.id===workspaceTab))return <section className="panel" style={{padding:16}}>Нет доступа к этому разделу.</section>;
    if(workspaceTab==='itemdb')return <section className="panel" style={{padding:16}}><button type="button" onClick={()=>setSpecialWorkspace('itemdb')}>Открыть базу предметов</button></section>;
    const readonly=(tab:WorkspaceTab)=> <Suspense fallback={<p role="status">Загрузка…</p>}><ReadOnlyWorkspace key={tab+':'+activeServerId} tab={tab} server={activeServerId||'hitech'} download={can(authUser,'files:download')}/></Suspense>;
    if(workspaceTab==='bestiary'&&!can(authUser,'bestiary:edit'))return readonly('bestiary');
    if(workspaceTab==='recipe'&&!canCreateTemplates)return readonly('recipe');
    if(workspaceTab==='tasks'&&!canManageTasks)return readonly('tasks');
    if(workspaceTab==='auctions'&&!canUseAuctions)return readonly('auctions');
    if(workspaceTab==='cloud'&&!canManageCloudFiles)return readonly('cloud');

    if(bestiaryRoute&&!can(authUser,'tab:bestiary'))return <section className="panel" style={{padding:16}}>
      <h2>{uiPreferences.language==='ru'?'📖 Ссылка на бестиарий':'📖 Bestiary link'}</h2><p role="status">{uiPreferences.language==='ru'?'Нет доступа к личным черновикам. Файл не открыт.':'Draft permission is required. No file was opened.'}</p>
      <button type="button" onClick={()=>changeWorkspaceTab('editor')}>{uiPreferences.language==='ru'?'К крафтам':'Back to recipes'}</button>
    </section>;
    if (workspaceTab === 'bestiary' && can(authUser,'bestiary:edit') && activeServerId) {
      const ru=uiPreferences.language==='ru';
      if (bestiaryRoute?.kind==='invalid' || (bestiaryRoute?.kind==='valid'&&bestiaryRoute.server!==activeServerId)) return <section className="panel" style={{padding:16}} aria-label="Bestiary link">
        <h2>{ru?'📖 Ссылка на бестиарий':'📖 Bestiary link'}</h2>
        <p role="status">{bestiaryRoute.kind==='invalid'?(ru?'Некорректная ссылка. Файл не открыт.':'Invalid link. No file was opened.'):(ru?'Этот черновик находится на другом сервере. Выберите сервер из ссылки, чтобы открыть его.':'This draft belongs to another server. Select its server to open it.')}</p>
        <div className="best-row">{bestiaryRoute.kind==='valid'&&onResetServer&&<button type="button" className="primary-button" onClick={onResetServer}>{ru?'Выбрать сервер':'Select server'} · {bestiaryRoute.server}</button>}
        <button type="button" onClick={finishBestiaryLink}>{ru?'Открыть мастерскую текущего сервера':'Open this server’s workshop'}</button></div>
      </section>;
      return <Suspense fallback={<p role="status">{ru?'Загрузка бестиария…':'Loading bestiary…'}</p>}>
        <BestiaryPage key={JSON.stringify([activeServerId,authUser.email])} server={activeServerId} userKey={authUser.email} lang={uiPreferences.language}
          linkedDraft={bestiaryRoute?.kind==='valid'&&bestiaryRoute.draftId?{id:bestiaryRoute.draftId,edit:bestiaryRoute.edit}:undefined}
          onLinkHandled={finishBestiaryLink} renderIcon={renderBestiaryItemIcon} resolveItemName={resolveBestiaryItemName}/>
      </Suspense>;
    }
    if (workspaceTab === 'entities') return <EntitiesPage language={uiPreferences.language} />;
    if (workspaceTab === 'nicks' && canUseNicks) return <Suspense fallback={<p role="status">Загрузка списка игроков…</p>}><NickDirectory key={authUser.email} canExport={can(authUser,'nicks:export')}/></Suspense>;
    if (workspaceTab === 'staff') return <Suspense fallback={<p role="status">Загрузка персонала…</p>}><StaffPage key={JSON.stringify([authUser.email,activeServerId])} serverId={activeServerId??undefined} catalog={machineIdentityCatalog} renderIcon={renderMachineIdentityIcon} /></Suspense>;
    if (workspaceTab === 'machines') {
      if (!activeServerId) return <section className="panel" style={{padding:16}}>Выберите сервер для работы с механизмами.</section>;
      return <Suspense fallback={<p role="status">Загрузка механизмов…</p>}><MachineWorkspace key={JSON.stringify([activeServerId,authUser.email])} serverId={activeServerId} canEdit={can(authUser,'machines:edit')} catalog={taskItemOptions} identityCatalog={machineIdentityCatalog} renderIcon={renderCraftItemIcon} renderMachineIdentityIcon={renderMachineIdentityIcon} resolveItemName={resolveBestiaryItemName} language={uiPreferences.language}/></Suspense>;
    }
    if (workspaceTab === 'commands' && can(authUser,'tab:commands')) return <Suspense fallback={<p role="status">Загрузка справочника…</p>}><CommandReferencePage key={authUser.email} canEdit={can(authUser,'commands:edit')} userKey={authUser.email} /></Suspense>;
    if (workspaceTab === 'recipe') {
      return (
        <DraftsWorkspace
          email={authUser.email}
          preferenceScope={activeServerId ?? "none"}
          selectedDraftItemRaw={selectedDraftItemRaw}
          draftItemEntries={draftItemEntries}
          groupedDraftItems={groupedDraftItems}
          draftItemSearchQuery={draftItemSearchQuery}
          draftItemSortMode={draftItemSortMode}
          draftItemGroupMode={draftItemGroupMode}
          organization={draftOrganization}
          draftOriginFilter={draftOriginFilter}
          draftOriginCounts={allDraftOriginCounts}
          onChangeDraftOrigin={setDraftOriginFilter}
          draftSourceSelectionScope={draftSourceSelectionScope}
          draftSourceTemplates={draftSourceTemplates}
          collapsedDraftGroups={collapsedDraftGroups}
          draftItemPage={draftItemPage}
          draftItemPageCount={draftItemPageCount}
          selectedDraftTemplates={selectedDraftTemplates}
          draftPricing={draftPricing}
          itemPanelAtlas={itemPanelAtlas}
          draftPreviewAtlasUrl={itemPanelAtlas ? normalizeAtlasImageUrl(itemPanelAtlas.image_url) : ''}
          heldItemRaw={heldItemRaw}
          draftPreferencesStatus={draftPreferencesStatus}
          draftSyncError={draftSyncError}
          onRetryDraftSync={() => setDraftSyncAttempt(attempt=>attempt+1)}
          displayMode={uiPreferences.display_mode}
          animationsEnabled={areAnimationsEnabled}
          canManageCloudFiles={canManageCloudFiles&&canDownloadDrafts}
          resolveCellTitle={resolveCellTitle}
          renderDraftCatalogIcon={renderDraftCatalogIcon}
          renderCraftItemIcon={renderCraftItemIcon}
          renderItemTooltip={renderItemTooltip}
          resolveRecipeGridIconStyle={resolveRecipeGridIconStyle}
          getRecipeAvailability={getRecipeAvailability}
          onSelectDraftItem={setSelectedDraftItemRaw}
          onChangeDraftSearch={setDraftItemSearchQuery}
          onChangeDraftSort={(value) => updateRecipeDraftPreferences({ sortMode: value as DraftItemSortMode })}
          onChangeDraftGroup={(value) => updateRecipeDraftPreferences({ groupMode: value as DraftItemGroupMode })}
          onChangeDraftPage={(delta) => changeDraftItemPage(delta >= 0 ? 1 : -1)}
          onToggleDraftGroup={(key,collapsed) => setCollapsedDraftGroups((current) => ({ ...current, [key]: !(collapsed??current[key]) }))}
          onOpenDraft={openRecipeDraftTemplate}
          onOpenDraftContextMenu={(draftId, x, y) => setDraftTemplateContextMenu({ draftId, x, y })}
          alternativeScope={draftAlternativeScope}
          onDraftAlternativeUpdated={handleDraftAlternativeUpdated}
          onDraftAlternativePending={handleDraftAlternativePending}
          onExportDrafts={handleDraftBatchExport}
          onDownloadDrafts={canDownloadDrafts?handleDraftBatchDownload:undefined}
          onItemHover={updateHoveredItemRaw}
        />
      );
    }
    if (workspaceTab === 'tasks' && canManageTasks) {
      return (
        <RecipeTasksBoard
          authUser={authUser}
          itemOptions={taskItemOptions}
          prefillItem={taskPrefillItem}
          onOpenRecipe={(raw) => void openRecipeForItem(raw)}
          renderItemIcon={(raw) => renderCraftItemIcon(raw, undefined, false, undefined, resolveCellTitle(raw))}
          renderItemTooltip={renderItemTooltip}
          resolveItemTitle={resolveCellTitle}
        />
      );
    }
    if (workspaceTab === 'auctions' && canUseAuctions) {
      return (
        <AuctionBuilder
          itemOptions={auctionItemOptions}
          renderItemIcon={(item) => renderCraftItemIcon(item.raw, getCachedItemIconUrl(item.raw), false, undefined, item.title)}
        />
      );
    }
    if (workspaceTab === 'cloud' && canManageCloudFiles) {
      return renderCloudStoragePanel();
    }
    if (workspaceTab === 'technical' && canUseTechnicalPanel) {
      return renderTechnicalWorkspace();
    }
    const integratedDraftsEnabled = canCreateTemplates || canEditRecipes;
    const integratedDraftProps = {
      email: authUser.email,
      preferenceScope: activeServerId ?? "none",
      selectedDraftItemRaw,
      draftItemEntries,
      groupedDraftItems,
      draftItemSearchQuery,
      draftItemSortMode,
      draftItemGroupMode,
      organization:draftOrganization,
      draftOriginFilter,
      draftOriginCounts: allDraftOriginCounts,
      onChangeDraftOrigin: setDraftOriginFilter,
      draftSourceSelectionScope,
      draftSourceTemplates,
      draftPreferencesStatus,
      draftSyncError,
      onRetryDraftSync: () => setDraftSyncAttempt(attempt=>attempt+1),
      collapsedDraftGroups,
      draftItemPage,
      draftItemPageCount,
      selectedDraftTemplates,
      draftPricing,
      itemPanelAtlas,
      draftPreviewAtlasUrl: itemPanelAtlas ? normalizeAtlasImageUrl(itemPanelAtlas.image_url) : '',
      heldItemRaw,
      displayMode: uiPreferences.display_mode,
      animationsEnabled: areAnimationsEnabled,
      canManageCloudFiles:canManageCloudFiles&&canDownloadDrafts,
      resolveCellTitle,
      renderDraftCatalogIcon,
      renderCraftItemIcon,
      renderItemTooltip,
      resolveRecipeGridIconStyle,
      getRecipeAvailability,
      onSelectDraftItem: setSelectedDraftItemRaw,
      onChangeDraftSearch: setDraftItemSearchQuery,
      onChangeDraftSort: (value: string) => updateRecipeDraftPreferences({ sortMode: value as DraftItemSortMode }),
      onChangeDraftGroup: (value: string) => updateRecipeDraftPreferences({ groupMode: value as DraftItemGroupMode }),
      onChangeDraftPage: (delta: number) => changeDraftItemPage(delta >= 0 ? 1 : -1),
      onToggleDraftGroup: (key: string,collapsed?:boolean) => setCollapsedDraftGroups((current) => ({ ...current, [key]: !(collapsed??current[key]) })),
      onOpenDraft: openRecipeDraftTemplate,
      onOpenDraftContextMenu: (draftId: string, x: number, y: number) => setDraftTemplateContextMenu({ draftId, x, y }),
      alternativeScope: draftAlternativeScope,
      onDraftAlternativeUpdated: handleDraftAlternativeUpdated,
      onDraftAlternativePending: handleDraftAlternativePending,
      onExportDrafts: handleDraftBatchExport,
      onDownloadDrafts: canDownloadDrafts?handleDraftBatchDownload:undefined,
      onItemHover: updateHoveredItemRaw
    };
    const craftsWorkspace = (
      <CraftsWorkspace
        mode="editor"
        editorFocusRevision={editorFocusRevision}
        draftFocusRequest={draftFocusRequest} onDraftFocusHandled={request=>setDraftFocusRequest(current=>current===request?0:current)}
        favoritesPanel={canUseNeiFavorites ? renderNeiFavoritesPanel() : null}
        recipeBuilder={renderRecipeBuilderPanel()}
        recipeFiles={renderRecipeFilesPanel()}
        neiPanel={renderNeiPanel()}
        draftItemsPanel={integratedDraftsEnabled ? <DraftsWorkspace {...integratedDraftProps} region="items" /> : null}
        draftTemplatesPanel={integratedDraftsEnabled ? <DraftsWorkspace {...integratedDraftProps} region="recipes" /> : null}
        selectedDraftItemRaw={selectedDraftItemRaw}
        onClearDraftSelection={() => setSelectedDraftItemRaw(null)}
        heldItemRaw={heldItemRaw}
        mobilePlacementSignals={mobilePlacementSignals}
        onReleaseHeldItem={() => releaseHeldItem('background')}
        placementScopeKey={`${authUser.email}:${activeServerId ?? 'none'}:editor`}
        mobileEnglish={uiPreferences.language === 'en'}
      />
    );
    return integratedDraftsEnabled ? (
      <DraftsWorkspaceStateProvider key={`${authUser.email}:${activeServerId ?? "none"}`} email={authUser.email} preferenceScope={activeServerId ?? "none"} selectedDraftItemRaw={selectedDraftItemRaw} selectedDraftTemplates={selectedDraftTemplates} sourceSelectionScope={draftSourceSelectionScope}>
        {craftsWorkspace}
      </DraftsWorkspaceStateProvider>
    ) : craftsWorkspace;
  }

  function renderPanel(panel: PanelLayoutItem) {
    const panelId = panel.id;
    const common = {};

    switch (panelId) {
      case 'hero':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={t('app.subtitle')} {...common} className="hero-panel">
              <div className="hero-panel-grid">
                <div>
                  <p className="eyebrow">{t('app.name')}</p>
                  <h1>{t('app.title')}</h1>
                </div>
                <div className="hero-summary-grid">
                  <div><span>{t('app.file')}</span><strong>{recipe.source.path ?? t('app.unsaved')}</strong></div>
                  <div><span>{t('app.uid')}</span><strong>{recipe.recipe_uid}</strong></div>
                  <div><span>{t('app.source')}</span><strong>{recipe.source.kind}</strong></div>
                </div>
              </div>
            </Panel>
          </div>
        );
      case 'statusBar':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={t('status.logReady')} {...common}>
              <StatusBar items={statusItems} />
            </Panel>
          </div>
        );
      case 'toolbar':
        return null;
      case 'input':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={t('fields.sourceText')} {...common}>
              <div className="field-header">
                <span>{t('fields.sourceText')}</span>
                <div className="inline-actions">
                  <button type="button" className="secondary-button" disabled={!canCreateTemplates && !canEditRecipes} onClick={() => void handlePasteFromClipboard()}>{t('toolbar.paste')}</button>
                  <button type="button" className="ghost-button" disabled={!canCreateTemplates && !canEditRecipes} onClick={() => setInput('')}>{t('toolbar.clear')}</button>
                </div>
              </div>
              <textarea aria-label="paste-input" value={input} readOnly={!canCreateTemplates && !canEditRecipes} onChange={handleInputChange} onPaste={handleInputPaste} />
              <div className={`inline-status inline-status-${inputStatusTone}`}>
                <strong>{t('status.status')}:</strong>
                <span>{status}</span>
              </div>
              {!backendAvailable ? (
                <div className="inline-hint inline-hint-warning">
                  FastAPI backend недоступен. Frontend ходит в <code>{apiPath('')}</code>, а dev proxy сейчас ожидает backend по адресу <code>{getBackendTargetHint()}</code>. Запусти backend и повтори запрос.
                </div>
              ) : null}
            </Panel>
          </div>
        );
      case 'output':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={t('panel.output')} {...common}>
              <div className="output-card">
                <button
                  type="button"
                  className="output-icon-slot output-icon-button"
                  data-item-raw={outputRaw || undefined}
                  onMouseEnter={() => updateHoveredItemRaw(outputRaw || null)}
                  onMouseLeave={() => updateHoveredItemRaw((current) => (current === outputRaw ? null : current))}
                  onFocus={() => updateHoveredItemRaw(outputRaw || null)}
                  onBlur={() => updateHoveredItemRaw((current) => (current === outputRaw ? null : current))}
                  onClick={() => openCraftEditorModal({ kind: 'output' })}
                >
                  {renderCraftItemIcon(outputRaw, recipe.output_resolution?.icon_url, recipe.output_resolution?.animated, recipe.output_resolution?.animation_meta?.frametime, outputDisplayName ?? outputRaw)}
                  {outputRaw ? renderItemTooltip(outputRaw) : null}
                </button>
                <div className="output-details">
                  <div className="output-title-row"><h3>{outputDisplayName ?? t('values.unresolved')}</h3><span className={`badge ${recipe.output_resolution?.icon_url ? 'badge-success' : 'badge-warning'}`}>{recipe.output_resolution?.icon_url ? 'icon' : t('values.placeholder')}</span></div>
                  <label className="field-block"><span>{t('fields.rawOutput')}</span><input aria-label="output-raw" type="text" value={outputRaw} onChange={(event) => {
                    const value = event.target.value;
                    const stack = value.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
                    const base = stack?.[1]?.trim() || value;
                    setOutputRaw(base);
                    setRecipe((current) => ({ ...current, output: { ...current.output, raw: base }, output_amount: stack ? Math.max(1, Math.min(isCubixCraftRecipeType(current.recipe_type) ? 1_000_000_000 : 64, Number(stack[2]) || 1)) : current.output_amount }));
                  }} /></label>
                  <label className="field-block output-quantity-control"><span>Количество результата</span><input aria-label="output-amount" type="number" min="1" max={isCubixCraftRecipeType(recipe.recipe_type) ? 1_000_000_000 : 64} step="1" value={recipe.output_amount ?? 1} onChange={(event) => setOutputAmount(Number(event.target.value))} /></label>
                  <div className="kv-grid">
                    <div><span>{t('fields.displayName')}</span><strong>{outputDisplayName ?? t('values.unresolved')}</strong></div>
                    <div><span>{t('fields.rawId')}</span><strong>{outputRaw || '?'}</strong></div>
                    <div><span>{t('fields.iconStatus')}</span><strong>{recipe.output_resolution?.icon_url ?? t('values.placeholder')}</strong></div>
                    <div><span>{t('fields.strategy')}</span><strong>{recipe.output_resolution?.strategy ?? 'n/a'}</strong></div>
                  </div>
                </div>
              </div>
            </Panel>
          </div>
        );
      case 'grid':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={`${t('status.size')}: ${summary}`} {...common} className="grid-panel">
              <div className="grid-meta"><span>{t('status.size')}</span><strong>{summary}</strong><span>{t('fields.parsedCells')}</span><strong>{filledCells}</strong><span>{t('fields.nullCells')}</span><strong>{nullCells}</strong></div>
              <div className="grid-scroll-zone">
                <WorkbenchGrid parameter={recipe.cube_parameter} changeParameter={changeCubeParameter} rotatable={recipe.cube_rotatable} changeRotatable={changeCubeRotatable} quantityEditor={isCubixCraftRecipeType(recipe.recipe_type)} showQuantityEditors={showCraftQuantityEditors} onCellQuantityChange={setCubixCellQuantity} matrix={displayMatrixWithResolution} atlas={itemPanelAtlas} atlasImageUrl={itemPanelAtlas ? normalizeAtlasImageUrl(itemPanelAtlas.image_url) : ''} displayMode={uiPreferences.display_mode} animationsEnabled={areAnimationsEnabled} editorMode={uiPreferences.editor_mode} extremeGroupGap={uiPreferences.workspace_layout.extreme_grid_gap ?? 8} heldItemRaw={heldItemRaw} tooltipsDisabled={isLayoutSettingsOpen || isCraftEditorOpen || isNbtEditorOpen || Boolean(customItemForm)} resolveCellTitle={resolveCellTitle} resolveIconStyle={resolveRecipeGridIconStyle} renderItemTooltip={renderItemTooltip} onItemHover={updateHoveredItemRaw} onCellClick={handleCraftCellClick} onCellContextMenu={handleCraftCellContextMenu} onCellDrop={(row, col, value) => handleRecipeItemDrop({ kind: 'cell', row, col }, value)} onCellChange={(row, col, value) => {
                  setMatrixCell(row, col, value);
                }} />
              </div>
            </Panel>
          </div>
        );
      case 'settings':
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={t('fields.visiblePanels')} {...common}>
              <div className="recipe-settings-modern">
                <div className="settings-section-title compact">
                  <h3>Крафт</h3>
                  <span>{recipe.recipe_type}</span>
                </div>
                <div className="settings-grid">
                  <label className="field-block"><span>Вид крафта</span><select aria-label="settings-craft-view" value={isCubixCraftRecipeType(recipe.recipe_type) ? -9 : visibleGridSize} onChange={(event) => { const value = Number(event.target.value); if (value === -9) setGridSize(9, 'cubixcraft'); else setGridSize(value, value === 9 && isCubixCraftRecipeType(recipe.recipe_type) ? 'shaped' : undefined); }}>{[2, 3, 9, -9, 18].map((size) => <option key={size} value={size}>{size === 18 ? 'Гиперкуб' : size === -9 ? 'CubixCraft 9×9' : size === 9 ? 'Невероятный верстак 9×9' : size === 3 ? 'Верстак 3×3' : 'Инвентарь 2×2'}</option>)}</select></label>
                  <label className="field-block"><span>Тип</span><select aria-label="settings-craft-mode" disabled={matrix.length === 18} value={recipeCraftMode} onChange={(event) => setRecipeCraftMode(event.target.value as RecipeCraftMode)}><option value="shaped">Форменный</option><option value="shapeless" disabled={recipe.grid_w >= 9}>Бесформенный</option><option value="cubixcraft" disabled={recipe.grid_w !== 9}>CubixCraft 9×9</option></select></label>
                  <label className="field-block"><span>Позиция</span><select aria-label="settings-binding-mode" value={recipeBindingMode} disabled={matrix.length === 18 || recipe.recipe_type === 'ct_shapeless' || isCubixCraftRecipeType(recipe.recipe_type)} onChange={(event) => setRecipeBindingMode(event.target.value as RecipeBindingMode)}><option value="soft">Свободная</option><option value="strict">Точная</option></select></label>
                  <label className="field-block"><span>{t('fields.metaMode')}</span><select aria-label="meta-mode" value={metaMode} onChange={(event) => setMetaMode(event.target.value)}><option value="strict">{t('parseModes.strict')}</option><option value="wildcard">{t('parseModes.wildcard')}</option><option value="ignore">{t('parseModes.ignore')}</option></select></label>
                </div>
                <div className="settings-section-title compact">
                  <h3>Вид</h3>
                  <span>{uiPreferences.editor_mode}</span>
                </div>
                <div className="settings-grid">
                  <label className="field-block"><span>{t('fields.displayMode')}</span><select value={uiPreferences.display_mode} onChange={(event) => patchUiPreferences({ display_mode: event.target.value as DisplayMode })}><option value="text">text</option><option value="icons">icons</option></select></label>
                  <label className="field-block switch-field"><span>{t('fields.animations')}</span><input type="checkbox" checked={uiPreferences.animations_enabled} onChange={(event) => patchUiPreferences({ animations_enabled: event.target.checked })} /></label>
                  <label className="field-block"><span>{t('fields.density')}</span><select value={uiPreferences.density_mode} onChange={(event) => patchUiPreferences({ density_mode: event.target.value as DensityMode })}><option value="compact">compact</option><option value="normal">normal</option><option value="wide">wide</option></select></label>
                  <label className="field-block"><span>{t('fields.editorMode')}</span><select value={uiPreferences.editor_mode} onChange={(event) => patchUiPreferences({ editor_mode: event.target.value as EditorMode })}><option value="view">view</option><option value="edit">edit</option></select></label>
                  <label className="field-block"><span>Зазор 3x3</span><input aria-label="extreme-grid-gap" type="range" min={0} max={24} value={uiPreferences.workspace_layout.extreme_grid_gap ?? 8} onChange={(event) => patchUiPreferences({ workspace_layout: { ...uiPreferences.workspace_layout, extreme_grid_gap: Number(event.target.value) } })} /></label>
                </div>
              </div>
            </Panel>
          </div>
        );
      case 'info':
      case 'debug':
      case 'diagnostics':
      case 'preview':
      case 'raw': {
        const renderExtra = () => {
          switch (panelId) {
            case 'info':
              return <div className="kv-grid"><div><span>{t('status.type')}</span><strong>{recipe.recipe_type}</strong></div><div><span>{t('fields.sourceFile')}</span><strong>{recipe.source.path ?? '?'}</strong></div><div><span>{t('app.uid')}</span><strong>{recipe.recipe_uid}</strong></div><div><span>{t('fields.originPath')}</span><strong>{recipe.source.path ?? settings?.project_config_path ?? '?'}</strong></div></div>;
            case 'debug':
              return <div className="kv-grid"><div><span>{t('fields.lastApiStatus')}</span><strong>{lastApiStatus}</strong></div><div><span>{t('fields.lastParseResult')}</span><strong>{lastParseResult}</strong></div><div><span>{t('fields.iconFound')}</span><strong>{recipe.output_resolution?.icon_url ? t('values.yes') : t('values.no')}</strong></div></div>;
            case 'diagnostics':
              return <ul className="diagnostics-list"><li>Unresolved cells: {unresolvedCells}</li><li>Output icon: {recipe.output_resolution?.icon_url ?? 'not found'}</li><li>Current file: {recipe.source.path ?? 'unsaved'}</li></ul>;
            case 'preview':
              return <div className="preview-block"><strong>{outputDisplayName ?? outputRaw}</strong><span>{recipe.recipe_type}</span><span>{summary}</span></div>;
            default:
              return <pre className="raw-block">{JSON.stringify({ recipe, matrix, ui: uiPreferences }, null, 2)}</pre>;
          }
        };
        return (
          <div key={panelId} className={`workspace-panel-shell panel-${panelId}`}>
            <Panel title={getPanelLabel(uiPreferences.language, panelId)} subtitle={panelId === 'diagnostics' ? getTabLabel(uiPreferences.language, 'diagnostics') : undefined} {...common}>{renderExtra()}</Panel>
          </div>
        );
      }
      default:
        return null;
    }
  }

  const activeServerName = activeServerId
    ? (serversList.find((server) => server.id === activeServerId)?.name || activeServerId)
    : null;

  return (
    <IconSurfaceSettingsProvider
      desktopSettings={uiPreferences.icon_surfaces}
      mobileSettings={uiPreferences.mobile_icon_surfaces}
      canEdit={canManageSettings && iconSettingsEnabled}
      onLiveChange={(profile, surfaces) => applyIconSurfaceLive(profile, surfaces)}
      onSave={(profile, surfaces) => saveIconSurfaceProfile(profile, surfaces)}
      renderSampleIcon={() => renderCraftItemIcon(outputRaw || '<minecraft:stone>', recipe.output_resolution?.icon_url, recipe.output_resolution?.animated, recipe.output_resolution?.animation_meta?.frametime, outputDisplayName ?? outputRaw)}
    >
    <main className={`app-shell theme-${uiPreferences.theme_mode} density-${uiPreferences.density_mode} mode-${uiPreferences.editor_mode} columns-${uiPreferences.workspace_layout.columns} ${uiPreferences.workspace_layout.compact_header ? 'compact-header' : ''} ${workspaceTab === 'editor' ? 'is-crafts-workspace' : ''}`.trim()} style={getAppShellStyle()} onMouseDownCapture={handleHeldItemOutsideMouseDown} onContextMenuCapture={handleHeldItemContextMenu}>
      <header className="mobile-crafts-header">
        <MobileAppMenu
          appName="CubixRecipes"
          userEmail={authUser.email}
          userRole={authUser.is_root_admin?'Владелец':ranks[authUser.role]}
          serverName={activeServerName}
          tabs={displayWorkspaceTabs}
          searchEntries={navigationEntries}
          onNavigate={navigateGlobal}
          activeTab={displayedTab}
          onSelectTab={(tabId) => changeWorkspaceTab(tabId as WorkspaceTab)}
          onResetServer={onResetServer}
          language={uiPreferences.language}
          canManageSettings={canManageSettings}
          canOpenSettings={canOpenSettings}
          onLanguageChange={(language) => patchUiPreferences({ language })}
          onOpenSettings={openLayoutSettings}
          onLogout={onLogout}
        />
        <strong className="mobile-crafts-brand">CubixRecipes</strong>
        {activeServerName ? (
          <button type="button" className="mobile-crafts-server" onClick={onResetServer} aria-label="Сменить сервер" title="Сменить сервер">
            <span>{activeServerName}</span>
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m5 7 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        ) : null}
        {canOpenSettings ? (
          <button type="button" className="mobile-crafts-settings" onClick={openLayoutSettings} aria-label="Открыть настройки" title={t('app.settings')}>
            ⚙️
          </button>
        ) : null}
      </header>

      <div className="utility-bar">
        <div className="brand-with-server">
          <strong>CubixRecipes</strong>
          {activeServerId ? <ServerContextChip serverName={activeServerName} onResetServer={onResetServer} /> : null}
        </div>
        <AppWorkspaceNav tabs={displayWorkspaceTabs} activeTab={displayedTab} onSelectTab={changeWorkspaceTab} language={uiPreferences.language} searchEntries={navigationEntries} onNavigate={navigateGlobal} />
        <div className="utility-actions">
          <div className="user-chip" title={authUser.email}>
            {authUser.avatar_url ? <img src={authUser.avatar_url} alt="" /> : null}
            <span>{authUser.email}</span>
            <strong>{authUser.is_root_admin?'Владелец':ranks[authUser.role]}</strong>
          </div>
          <label className="language-switch compact-switch"><select aria-label={t('app.language')} disabled={!canManageSettings} value={uiPreferences.language} onChange={(event) => patchUiPreferences({ language: event.target.value as UiLanguage })}><option value="ru">Русский</option><option value="en">English</option></select></label>
          {canOpenSettings ? <button type="button" className="secondary-button" onClick={openLayoutSettings}>{t('app.settings')}</button> : null}
          <button type="button" className="ghost-button" onClick={() => void onLogout()}>Logout</button>
        </div>
      </div>

      {showCraftSubnav&&<nav aria-label={uiPreferences.language==='ru'?'Разделы крафтов':'Recipe sections'} className="craft-subnavigation">
        <button type="button" aria-pressed={workspaceTab==='editor'} onClick={()=>changeWorkspaceTab('editor')}>{uiPreferences.language==='ru'?'Редактор':'Editor'}</button>
        <button type="button" aria-pressed={workspaceTab==='recipe'} onClick={()=>changeWorkspaceTab('recipe')}>{uiPreferences.language==='ru'?'Черновики':'Drafts'}</button>
      </nav>}
      {renderWorkspace()}

      {heldItemRaw ? (
        <div
          ref={heldCursorRef}
          className="held-item-cursor"
          aria-hidden="true"
        >
          {renderHeldItemIcon(heldItemRaw)}
        </div>
      ) : null}
      <ItemTooltipLayer renderTooltip={renderItemTooltip} />
      {renderHotkeyDebugPanel()}
      {renderTouchItemInspection()}
      {renderNeiContextMenu()}
      {manualPriceRaw&&canManagePrices&&<ManualItemPriceDialog key={priceServerId+manualPriceRaw} targetRaw={manualPriceRaw} serverId={priceServerId} manualSnapshot={manualSnapshot} installedRules={importedPricesReady?itemPrices.prices:[]} onSaved={acceptManual} onClose={()=>setManualPriceRaw(null)} />}
      {renderDraftTemplateContextMenu()}
      {renderDraftBatchCloudModal()}
      {renderCloudContextMenu()}
      {renderCustomItemModal()}
      {renderWipeUpdateModal()}
      {renderRecipeUsesModal()}
      {renderCloudUploadConflictModal()}
      {renderLocalSaveModal()}
      {renderCloudSaveModal()}
      {savePresetsOpen && <SavePresetManager key={cloudSaveScope} value={savePresets.value} loading={savePresets.loading} saving={savePresets.saving} error={savePresets.error}
        initialFilename={isCloudSaveModalOpen ? cloudSaveNameDraft : modRecipeFilename(outputRaw)} onSave={savePresets.save} refresh={savePresets.refresh} onClose={() => setSavePresetsOpen(false)} />}
      {renderSaveConflictModal()}

      <AppSettingsModal
        open={isLayoutSettingsOpen}
        focusControl={settingsFocus}
        technicalAvailable={workspaceTabs.some(t=>t.id==='technical')}
        onOpenTechnical={section=>{setIsLayoutSettingsOpen(false);navigateGlobal({tab:'technical',section:section==='icons'?'iconSettings':'overview',view:section==='icons'?'controls':'debug'});}}
        uiPreferences={uiPreferences}
        canManageSettings={canManageSettings}
        canUseNeiFavorites={canUseNeiFavorites}
        sharedCraftDraftEnabled={sharedCraftDraftEnabled}
        iconSettingsEnabled={iconSettingsEnabled}
        isHotkeyDebugEnabled={isHotkeyDebugEnabled}
        debugFilters={debugFilters}
        debugLevelFilters={debugLevelFilters}
        debugCategoryLabels={debugCategoryLabels}
        debugLevelLabels={debugLevelLabels}
        neiFavorites={neiFavorites}
        neiHiddenPatternsDraft={neiHiddenPatternsDraft}
        onClose={() => setIsLayoutSettingsOpen(false)}
        onUiScaleChange={(uiScale) => patchUiPreferences({ ui_scale: uiScale })}
        onNeiPageSizeChange={(pageSize) => patchUiPreferences({ nei_page_size: clamp(Math.floor(pageSize || 32), 16, 512) })}
        onSharedCraftDraftChange={setSharedCraftDraftMode}
        onIconSettingsEnabledChange={setIconSettingsEnabledForAdmin}
        onHotkeyDebugEnabledChange={setHotkeyDebugEnabledForAdmin}
        onDebugFilterChange={(category, enabled) => toggleDebugFilter(category as DebugCategory, enabled)}
        onDebugLevelChange={(level, enabled) => toggleDebugLevel(level as HotkeyDebugLevel, enabled)}
        onFavoriteHotkeyChange={updateFavoriteHotkey}
        onHiddenPatternsChange={updateNeiHiddenPatterns}
      />

      {isCraftEditorOpen ? (
        <div className="modal-backdrop" role="presentation" onClick={() => { setIsCraftEditorOpen(false); setIsNbtEditorOpen(false); }}>
          <div className="modal modal-scalable craft-editor-modal" style={getModalScaleStyle('craft')} role="dialog" aria-modal="true" aria-label="Craft editor" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>{craftEditorTarget.kind === 'output' ? 'Редактирование output' : `Редактирование ячейки ${craftEditorTarget.row + 1},${craftEditorTarget.col + 1}`}</h2>
              <div className="inline-actions">
                {renderModalScaleControl('craft')}
                <button type="button" onClick={() => { setIsCraftEditorOpen(false); setIsNbtEditorOpen(false); }}>Закрыть</button>
              </div>
            </div>
            <div className="settings-modal-body">
              <label className="field-block">
                <span>Поиск предмета (ID, ID:meta, mod:item, mod:item:meta, RU/EN)</span>
                <div className="inline-actions">
                  <input aria-label="item-search" type="text" value={itemSearchQuery} onChange={(event) => setItemSearchQuery(event.target.value)} placeholder="например: draconicrevolt:der_awakeneddemonicblock или 482:1" />
                  <button type="button" className="ghost-button" aria-label="clear-item-search" onClick={() => setItemSearchQuery('')}>Очистить</button>
                </div>
                {itemSearchSuggestions.length ? (
                  <div className="suggestions-list" role="listbox" aria-label="item-search-suggestions">
                    {itemSearchSuggestions.map((entry) => (
                      <button key={itemPanelEntryIdentity(entry)} type="button" className="suggestion-item suggestion-item-with-icon" data-item-raw={itemPanelRaw(entry)} onClick={() => applyItemSearchSuggestion(entry)}>
                        {(() => {
                          const raw = itemPanelRaw(entry);
                          const resolvedIcon = atlasLookup.resolve(raw, { surface: 'diagnostics', preferredSize: 32, wildcardTick: wildcardCycleTick });
                          const modIconStyle = resolvedIcon?.style && resolvedIcon.candidate.source !== 'fallback' ? resolvedIcon.style : undefined;
                          const iconUrl = resolvedIcon?.candidate.source === 'fallback' ? resolvedIcon.candidate.imageUrl : itemSearchIcons[raw];
                          return (
                            <span className="suggestion-icon-slot" aria-hidden="true">
                              <ItemSprite atlasStyle={modIconStyle} atlasClassName="nei-atlas-icon" imageUrl={iconUrl} alt="" loading="lazy" fallback={<span aria-hidden="true">□</span>} />
                            </span>
                          );
                        })()}
                        <div className="suggestion-content">
                          <strong>{itemPanelRaw(entry)}</strong>
                          <span>{entry.displayRu}</span>
                          {entry.displayEn && entry.displayEn !== entry.displayRu ? <span>{entry.displayEn}</span> : null}
                        </div>
                        {renderItemTooltip(itemPanelRaw(entry), entry)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </label>
              <label className="field-block">
                <span>Raw предмета (формат parser: {'<modid:item[:meta]>'})</span>
                <textarea
                  aria-label="craft-source-modal"
                  value={craftSourceDraft}
                  onChange={(event) => {
                    setCraftSourceMode('raw');
                    setCraftSourceDraft(event.target.value);
                  }}
                  rows={6}
                />
              </label>
              <div className="field-block">
                <span>Структурный редактор item</span>
                <div className="settings-grid">
                  <label className="field-block">
                    <span>Mod</span>
                    <input aria-label="item-mod-input" type="text" value={itemModDraft} onChange={(event) => setItemModDraft(event.target.value)} />
                  </label>
                  <label className="field-block">
                    <span>Item</span>
                    <input aria-label="item-name-input" type="text" value={itemNameDraft} onChange={(event) => setItemNameDraft(event.target.value)} />
                  </label>
                  <label className="field-block">
                    <span>Meta</span>
                    <input aria-label="item-meta-input" type="number" min={0} value={itemMetaDraft} onChange={(event) => setItemMetaDraft(event.target.value)} />
                  </label>
                </div>
                <div className="inline-actions">
                  <button type="button" className="secondary-button" aria-label="open-nbt-editor" onClick={() => setIsNbtEditorOpen(true)}>Открыть NBT</button>
                  <span>{nbtRootDraft.entries.length ? `NBT полей: ${nbtRootDraft.entries.length}` : 'NBT не задан'}</span>
                  {craftSourceMode === 'raw' ? <button type="button" className="ghost-button" onClick={() => setCraftSourceMode('structured')}>Использовать поля</button> : null}
                </div>
                <div className="raw-preview-line"><span>Итоговый raw</span><strong>{structuredCraftRaw || '?'}</strong></div>
              </div>
              {craftEditorTarget.kind === 'output' ? (
                <section className="settings-section remove-template-settings">
                  <div className="settings-section-title compact">
                    <h3>Удаление рецепта</h3>
                    <span>{activeRemoveTemplateId() === 'none' ? 'выключено' : 'включено'}</span>
                  </div>
                  <label className="field-block switch-field">
                    <span>Добавлять recipes.remove перед рецептом</span>
                    <input
                      aria-label="remove-recipe-enabled"
                      disabled={recipe.source.kind==='server_snapshot'}
                      type="checkbox"
                      checked={activeRemoveTemplateId() !== 'none'}
                      onChange={(event) => setActiveRemoveTemplateId(event.target.checked ? BUILTIN_REMOVE_TEMPLATES[0].id : 'none')}
                    />
                  </label>
                  <div className="settings-grid">
                    <label className="field-block">
                      <span>Шаблон удаления</span>
                      <select aria-label="remove-recipe-template" disabled={recipe.source.kind==='server_snapshot'} value={activeRemoveTemplateId()} onChange={(event) => setActiveRemoveTemplateId(event.target.value)}>
                        <option value="none">Без удаления</option>
                        {removeTemplateOptions().map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                      </select>
                    </label>
                    <label className="field-block">
                      <span>Новый шаблон</span>
                      <input aria-label="remove-template-draft" type="text" value={removeTemplateDraft} onChange={(event) => setRemoveTemplateDraft(event.target.value)} />
                    </label>
                  </div>
                  <div className="inline-actions">
                    <button type="button" className="secondary-button" aria-label="add-remove-template" disabled={recipe.source.kind==='server_snapshot'} onClick={addCustomRemoveTemplate}>Добавить шаблон</button>
                  </div>
                </section>
              ) : null}
              <div className="inline-actions">
                <button type="button" className="ghost-button" aria-label="clear-craft-source" onClick={() => { setCraftSourceMode('raw'); setCraftSourceDraft(''); }}>Очистить raw</button>
                <button type="button" className="secondary-button" aria-label="copy-craft-source" onClick={() => void handleCraftModalCopy()}>Скопировать</button>
                <button type="button" className="secondary-button" aria-label="paste-craft-source" onClick={() => void handleCraftModalPaste()}>Вставить</button>
                <button
                  type="button"
                  onClick={() => {
                    const rawCandidate = craftSourceMode === 'structured' ? structuredCraftRaw : craftSourceDraft;
                    const trimmed = rawCandidate.trim();
                    if (trimmed.includes('CubeWorkbench.addRecipe') || trimmed.includes('.addShaped') || trimmed.includes('.addShapeless')) {
                      void handleParse(trimmed);
                      return;
                    }
                    setCellRaw(craftEditorTarget, trimmed);
                    setIsCraftEditorOpen(false);
                    setIsNbtEditorOpen(false);
                  }}
                >
                  Применить
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {isNbtEditorOpen ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setIsNbtEditorOpen(false)}>
          <div className="modal modal-scalable modal-nbt-tree" style={getModalScaleStyle('nbtTree')} role="dialog" aria-modal="true" aria-label="NBT tree editor" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2>Дерево NBT</h2>
              <div className="inline-actions">
                {renderModalScaleControl('nbtTree')}
                <button type="button" onClick={() => setIsNbtEditorOpen(false)}>Закрыть</button>
              </div>
            </div>
            <div className="settings-modal-body">
              <NbtTreeEditor
                root={nbtRootDraft}
                collapsedPaths={collapsedNbtPaths}
                labelPrefix="nbt"
                onChange={setNbtRootDraft}
                onCollapsedPathsChange={setCollapsedNbtPaths}
              />
            </div>
          </div>
        </div>
      ) : null}
    </main>
    </IconSurfaceSettingsProvider>
  );
}

const ReadOnlyWorkspace = lazy(()=>import('../auth/ReadOnlyWorkspace').then(m=>({default:m.ReadOnlyWorkspace})));
function IdentityReview({user,onDone}:{user:AuthUser;onDone:()=>Promise<void>}) {
  const [rank,setRank]=useState<UserRole>(user.suggested_role||'default'),[admit,setAdmit]=useState(true),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function review(approve:boolean){setBusy(true);try{await reviewNickname(user.id,approve,rank,approve&&admit);await onDone();}catch(e){setMessage(String(e));}finally{setBusy(false);}}
  return <div className="rank-identity"><small>Проверьте принадлежность ника игроку. Если ник найден в составе, звание подставляется автоматически.</small><select value={rank} onChange={e=>setRank(e.target.value as UserRole)}>{Object.entries(ranks).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><label className="rank-action"><input type="checkbox" checked={admit} onChange={e=>setAdmit(e.target.checked)}/>Допустить аккаунт через whitelist</label><button disabled={busy} onClick={()=>void review(true)}>Подтвердить ник и звание</button><button disabled={busy} onClick={()=>void review(false)}>Отклонить</button><span role="status">{message}</span></div>;
}
