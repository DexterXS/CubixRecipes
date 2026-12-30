export type CellValue = string | null;
export type DisplayMode = 'text' | 'icons';
export type DensityMode = 'compact' | 'normal' | 'wide';
export type EditorMode = 'view' | 'edit';
export type ThemeMode = 'dark' | 'light';
export type UiScale = 1 | 1.15 | 1.3 | 1.5;
export type AppTab = 'editor' | 'preview' | 'diagnostics' | 'raw';
export type UiLanguage = 'ru' | 'en';
export type PanelId = 'hero' | 'statusBar' | 'toolbar' | 'input' | 'output' | 'grid' | 'info' | 'debug' | 'settings' | 'diagnostics' | 'preview' | 'raw';
export type PanelZone = 'topLeft' | 'topRight' | 'bottom' | 'sidebar';

export interface ResolutionView {
  item_raw?: string;
  display_name?: string | null;
  icon_asset_id?: string | null;
  icon_url?: string | null;
  animated?: boolean;
  animation_meta?: { frametime?: number; frames?: Array<number | { index?: number; time?: number }>; interpolate?: boolean } | null;
  confidence?: number;
  strategy?: string;
}

export interface RecipeView {
  recipe_uid: string;
  recipe_type: string;
  cube_parameter?: number;
  /** Optional CraftTweaker orientation flag for CubeWorkbench recipes. */
  cube_rotatable?: boolean;
  /** CubixCraft recipe metadata; kept separate from the source item raw. */
  recipe_group?: string | null;
  preferred?: boolean;
  active?: boolean;
  output_amount?: number;
  max_amount?: number;
  binding_mode?: 'soft' | 'strict';
  name?: string | null;
  output: { raw: string };
  output_resolution?: ResolutionView | null;
  grid_w: number;
  grid_h: number;
  matrix: { raw: CellValue; amount?: number; resolution?: ResolutionView | null }[][];
  source: {
    kind: string;
    path?: string | null;
    server_id?: string;
    run_id?: string;
    recipe_id?: string;
  };
  remove_template?: string | null;
}

export interface PanelLayoutItem {
  id: PanelId;
  zone: PanelZone;
  order: number;
  visible: boolean;
  height?: number;
  width_units?: number;
}

export interface WorkspaceLayout {
  columns: 1 | 2 | 3;
  compact_header: boolean;
  extreme_grid_gap?: number;
}

export type IconCenterMode = 'grid' | 'absolute' | 'wrapper' | 'scale';
export type IconOverflowMode = 'clip' | 'visible' | 'scroll';
export type IconSmoothingMode = 'pixelated' | 'smooth';

export interface IconSurfaceSettings {
  cell: number;
  icon: number;
  gap: number;
  gapX: number;
  gapY: number;
  padding: number;
  borderWidth: number;
  spriteScale: number;
  offsetX: number;
  offsetY: number;
  overflow: IconOverflowMode;
  smoothing: IconSmoothingMode;
  groupRows: boolean;
  groupColumns: boolean;
  mode: IconCenterMode;
}

export interface UiPreferences {
  display_mode: DisplayMode;
  animations_enabled: boolean;
  density_mode: DensityMode;
  editor_mode: EditorMode;
  theme_mode: ThemeMode;
  ui_scale: UiScale;
  nei_page_size: number;
  language: UiLanguage;
  active_view_tab: AppTab;
  reset_layout_version: number;
  panel_layout: PanelLayoutItem[];
  workspace_layout: WorkspaceLayout;
  icon_surfaces: Record<string, IconSurfaceSettings>;
  mobile_icon_surfaces: Record<string, IconSurfaceSettings>;
}

export interface ProjectSettings {
  scripts_dir: string;
  mods_dir: string;
  assets_dir: string;
  recipe_db_path: string;
  extra_icon_sources: string[];
  extra_recipe_sources: string[];
  verbose_debug_logging: boolean;
  project_config_path: string;
  ui_preferences: UiPreferences;
  validation?: Record<string, unknown>;
}

export interface ItemPanelAtlasEntry {
  x: number;
  y: number;
  w: number;
  h: number;
  display_name: string;
  item_key: string;
  meta: number | null;
  quality?: 'good' | 'question' | 'empty' | 'invalid' | string;
  source?: 'primary' | 'zip' | 'additional' | 'fallback' | string;
  coordinate_space?: 'pixel' | 'cell' | string;
}

export interface ItemPanelAtlas {
  revision?: string;
  image_url: string;
  tile_size: number;
  columns: number;
  rows: number;
  atlas_width?: number;
  atlas_height?: number;
  coordinate_space?: 'pixel' | 'cell' | string;
  spacing?: number | { x?: number; y?: number };
  padding?: number | { x?: number; y?: number };
  entries: Record<string, ItemPanelAtlasEntry>;
}

export interface ItemCatalogEntry {
  key: string;
  canonical_key?: string;
  legacy_id: number | null;
  meta: number;
  has_nbt: boolean;
  display_ru: string;
  display_en: string;
  raw: string;
  nbt_raw?: string | null;
  has_icon: boolean;
  icon_url?: string | null;
  sources: string[];
  ore_groups?: string[];
}

export interface OreDictGroupsResponse {
  groups: Record<string, string[]>;
  available: boolean;
}

export interface ItemCatalogResponse {
  entries: ItemCatalogEntry[];
  summary: Record<string, unknown>;
}

export type UserRole = 'default'|'helper'|'junior_moderator'|'moderator'|'senior_moderator'|'junior_admin'|'admin'|'senior_admin'|'deputy_manager'|'manager';
export type RecipeTaskStatus = 'planned' | 'in_progress' | 'review' | 'done';
export type RecipeTaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type RecipeTaskBoardMode = 'free' | 'priority' | 'deadline' | 'created';

export interface RecipeTaskChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface RecipeTaskChecklistGroup {
  id: string;
  title: string;
  emoji: string;
  items: RecipeTaskChecklistItem[];
}

export type AccountAccessMode = 'legacy' | 'auto' | 'manual';
export type ServerAccessStatus = 'legacy' | 'manual' | 'auto' | 'unresolved' | 'conflict' | 'pending' | 'invalid';
export interface ServerAccessGrant {
  role: UserRole;
  permissions: string[];
  status: ServerAccessStatus;
}

export interface AuthUser {
  id: number;
  email: string;
  name?: string | null;
  avatar_url?: string | null;
  role: UserRole;
  permissions?: string[] | null;
  suggested_role?: UserRole;
  access_mode?: AccountAccessMode | null;
  access_server?: string | null;
  server_access?: Record<string, ServerAccessGrant>;
  identity?: {status: "legacy"|"pending"|"verified"|"rejected"; nickname?: string|null; server?: string|null} | null;
  is_root_admin: boolean;
  created_at?: string | null;
  last_login_at?: string | null;
}

export interface AuthMeResponse {
  authenticated: boolean;
  auth_configured: boolean;
  auth_retryable?: boolean;
  session_status?: 'active' | 'legacy_active' | 'missing_cookie' | 'invalid_legacy_session' | 'invalid_session' | 'expired_session' | 'missing_identity';
  root_admin_email: string;
  configuration_error?: string | null;
  access_allowed?: boolean;
  admission_mode?: 'manual'|'google_sheet';
  access_denied_reason?: 'not_in_personnel_sheet'|'personnel_sheet_unavailable'|'manual'|string|null;
  telegram_bot_username?: string|null;
  whitelist_enabled?: boolean;
  whitelist_emails?: string[];
  user: AuthUser | null;
}

export interface AccessControlSettings {
  whitelist_enabled: boolean;
  whitelist_emails: string[];
}

export interface CustomItem {
  id: number;
  scope: 'global' | 'user';
  storage?: 'local' | 'backend';
  owner_email?: string | null;
  created_by_email: string;
  source_raw: string;
  item_raw: string;
  display_name: string;
  nbt_raw?: string | null;
  comment?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface RecipeDraftTemplate {
  id: string;
  folder?: string;
  archivedAt?: number | null;
  /** Explicitly unsynced local recovery record; never sent as a backend ID. */
  localOnly?: boolean;
  /** Server-verified old alternative exclusions, never inferred locally. */
  alternativeExclusions?: string[];
  /** Persisted server attribution; absent legacy data stays unknown. */
  origin?: 'mcp' | 'manual' | 'unknown';
  outputRaw: string;
  recipe: RecipeView;
  sourceText: string;
  createdByEmail: string;
  createdAt: number;
  updatedAt: number;
  name: string;
}

export interface RecipeTask {
  id: string;
  itemRaw: string;
  itemTitle: string;
  title: string;
  description: string;
  status: RecipeTaskStatus;
  priority: RecipeTaskPriority;
  estimatedDays: number;
  deadlineDate: string;
  assigneeEmail: string;
  helperEmails: string[];
  createdByEmail: string;
  createdAt: number;
  updatedAt: number;
  submittedByEmail: string;
  submittedAt: number;
  reviewedByEmail: string;
  approvedAt: number;
  sortOrder: number;
  emoji?: string;
  parentId?: string;
  checklistGroups?: RecipeTaskChecklistGroup[];
}

export interface RecipeTaskBoard {
  boardMode: RecipeTaskBoardMode;
  tasks: RecipeTask[];
}

export interface NeiFavoriteItem {
  raw: string;
  addedAt: number;
}

export interface NeiFavoriteTab {
  id: string;
  name: string;
  iconRaw?: string | null;
  items: NeiFavoriteItem[];
}

export interface NeiFavoritesProfile {
  activeTabId: string;
  favoriteHotkey: string;
  hiddenPatterns: string[];
  tabs: NeiFavoriteTab[];
}

export interface ModIconArchiveInfo {
  name: string;
  size: number;
  modifiedAt?: string;
}

export interface ModIconAtlasEntry {
  key?: string;
  modid: string;
  iconName?: string;
  entryName?: string;
  size: number;
  page: number;
  atlasFile: string;
  image_url: string;
  x: number;
  y: number;
  w: number;
  h: number;
  quality?: 'good' | 'question' | 'empty' | 'invalid' | string;
  source?: 'primary' | 'zip' | 'additional' | 'fallback' | string;
  coordinateSpace?: 'pixel' | 'cell' | string;
}

export interface ModIconAtlasManifest {
  revision?: string;
  updatedAt?: string;
  maxAtlasSize: number;
  fallbackAtlasUrl: string;
  archives: ModIconArchiveInfo[];
  atlases: Array<{
    size: number;
    page: number;
    image_url: string;
    file: string;
    modid?: string;
    columns: number;
    rows: number;
    tileSize: number;
    atlasWidth?: number;
    atlasHeight?: number;
    coordinateSpace?: 'pixel' | 'cell' | string;
    spacing?: number | { x?: number; y?: number };
    padding?: number | { x?: number; y?: number };
    entries: Record<string, ModIconAtlasEntry>;
  }>;
  entries: Record<'x32' | 'x256', Record<string, ModIconAtlasEntry>>;
  duplicates: Array<Record<string, string>>;
  rejected: Array<Record<string, string>>;
  totalMods: number;
  totalIcons?: number;
}

export interface ModIconAdminStatus {
  archives: ModIconArchiveInfo[];
  manifest: ModIconAtlasManifest | null;
  rules: {
    acceptedArchive: string;
    acceptedFiles: string[];
    maxAtlasSize: number;
  };
}

export interface ItemCaseAliasEntry {
  lower_key: string;
  original: string;
  modid: string;
  metas: string[];
  files: string[];
}

export interface ItemCaseAliasReport {
  generatedAt: string;
  sourceLabel?: string;
  aliasesPath: string;
  reportPath: string;
  manualAliasesPath?: string;
  fmlLogAliasesPath?: string;
  summary: {
    generatedAt: string;
    scriptsDir: string;
    sourceLabel?: string;
    itempanelCsv: string;
    scriptFiles: number;
    scriptItemRefs: number;
    uniqueItemKeys: number;
    mixedCaseItemAliases: number;
    itempanelKeys: number;
    matchedItemKeys: number;
    missingItemKeys: number;
    logItemAliases?: number;
    manualItemAliases?: number;
    itemConflicts: number;
    scriptEntityRefs: number;
    uniqueEntityKeys: number;
    entityConflicts: number;
  };
  itemAliases: Record<string, string>;
  autoItemAliases?: Record<string, string>;
  logItemAliases?: Record<string, string>;
  manualItemAliases?: Record<string, string>;
  fmlLogSummary?: {
    updatedAt?: string | null;
    sourceFilename?: string | null;
    totalMatches: number;
    itemMatches: number;
    blockMatches: number;
    aliases: number;
    conflicts: Array<Record<string, unknown>>;
  } | null;
  entityAliases: Record<string, string>;
  matchedItems: ItemCaseAliasEntry[];
  missingItems: ItemCaseAliasEntry[];
  missingByMod: Array<{ modid: string; count: number }>;
  itemConflicts: Array<Record<string, unknown>>;
  entityConflicts: Array<Record<string, unknown>>;
}

export interface ZsCloudFile {
  path: string;
  name: string;
  size: number;
  modifiedAt: string;
  recipeCount: number;
}

export interface ZsCloudBackup {
  id: string;
  name: string;
  originalPath: string;
  size: number;
  updatedAt: string;
}
