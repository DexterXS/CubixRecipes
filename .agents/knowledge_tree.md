# CubixRecipes Knowledge Tree

Last full rebuild: 2026-06-29

## Usage Contract
- This file is the primary project knowledge source for future tasks.
- Before opening code for a task, consult this tree and identify the smallest affected file set.
- Do not rescan the whole repository unless the user explicitly says: "Перестрой дерево знаний полностью".
- After project changes, update only the affected branches and dependency links in this tree.
- If this tree conflicts with code, inspect only the touched files, then update this tree.

## Project Shape
- Architecture: modular monolith with one backend runtime and one frontend SPA.
- Backend: FastAPI application under `backend/app`.
- Frontend: React + Vite application under `frontend/src`.
- Admin shell: PySide/control scripts in `admin_panel.py`, `start-dev.py`, plus packaged `CubixRecipes_Admin.exe`.
- Local workflows and agent rules: `AGENTS.md`, `.agents/skills/*`, `.agents/knowledge_tree.md`, temporary `.agents/modularization_progress.md`.
- Project automation scripts: `scripts/*`, plus owner-specific scripts under `backend/scripts/`, `frontend/scripts/`, or `.agents/scripts/` when needed.
- Static/catalog data: root `itempanel.csv`, `itempanel.json`, `oredict.txt`, `mods_json/*.json`, `itempanel_icons/`, `frontend/public/itempanel.csv`, `frontend/public/itempanel-atlas.json`, `frontend/public/itempanel-atlas.png`.

## Machines workspace
- backend/app/machines/model.py, store.py: strict declarative template/recipe model, server-scoped atomic revisioned JSON catalog (machine_catalog.json), stale recipe binding, archive and merge; no game mutation.
- backend/app/machines/adapter_registry.py, adapters.py, adapter_values.py: documented 1.7.10 operation definitions and typed ZenScript rendering; documented signatures (including native Ender IO XML), exact legacy IDs and energy-safe NBT; custom_draft.py produces only unverified typed review text. Adapter metadata documents prior-script evidence vs reference documentation, not live server verification.
- backend/app/machines/legacy_import.py, bootstrap.py: bounded private CraftGenerator JSON-tree conversion to review-only templates; explicit server+digest private seed, no overwrite or public source data.
- `backend/app/api/nicks.py` / `app/nicks/{connection,proxy}.py`: global, read-only NickSync listing and streaming full TXT export, fixed HTTPS origin/no redirects, admin-only encrypted connection in auth DB. Independent opt-in grants `tab:nicks` / `nicks:export`. Browser workspace and tech connection form live in `frontend/src/features/nicks/`; no browser-stored bearer.
- backend/app/api/machines.py: authenticated selected-server routes and preview, tab:machines / machines:edit; mounted from routes and protected by middleware.
- frontend/src/features/machines/: lazy responsive list, template and recipe editors, typed fields, shared NEI item/icon options, import/export. Recipe presentation groups the documented Avaritia compressor consumption argument with its input and distinguishes output stack count, preserving stored legacy IDs/values. Machine identity resolves from exact selected-server NEI items and shared primary/V2/uploaded ZIP atlas sources, including legacy ZIP fallback when the primary manifest is empty; operation names remain separate and explicit saved item bindings are presentation metadata. Everyday mode shows active documented/custom mechanisms only; constructor mode owns graphical MachineCanvas (mouse/touch opt-in/keyboard movement), typed component palette, quick-start role counts/types and auto-packing (128 max), graphical custom links with cycle guards, contextual slot inspector, searchable list, settings dialogs, imported reference/archives and backup; layout-only revisions keep current recipe bindings. Explicit private legacy cleanup archives only untouched, recipe-free selected IDs. Navigation and role gates use existing workspace/auth architecture. See [Machine workspace](../docs/MACHINE_WORKSPACE.md).

## Command Reference (staff)
- The private migration script imports the original HTML and optional log text into a JSON catalog; do not commit the generated staff command records or source-specific migration rules to the public repository. One-time checksum-verified private bootstrap loads backend-only environment chunks into persistent storage without overwriting existing state. Subsequent private append-only updates are validated atomically, applied once by content digest and reject existing syntax/ID conflicts, preserving user edits. Raw examples are grouped, not executable templates.
- `backend/app/storage/command_reference.py` validates the schema, rejects duplicate syntax/scope and stale revisions, and atomically persists the single shared staff catalog at the global admin-data root `command_reference.json`, independent of the selected server and all game/recipe mutations.
- `backend/app/api/command_reference.py`: GET/PATCH `/api/command-reference`; staff read requires templates:create, mutation recipes:edit; Railway persistent volume required, never executes game commands. Merge by ID; absent entries unchanged; archive reversible.
- `frontend/src/features/command-reference/`: lazy Commands workspace; search syntax/descriptions/examples, filters by category/status/scope, local per-user favorites, detail/parameter/source views, manual edit/create/archive and JSON import/export. Historical log/source/review statuses are distinct from manual in-game verification.
- Grouped nav: `frontend/src/features/navigation/catalog.ts` indexes only visible existing tabs and technical sections; `NavigationSearch.tsx`, `NavIcon.tsx`, `navigation.css` share desktop/mobile group labels, icons and search. App routes typed destinations to the existing technical subviews and settings modal (focus only), preserving URL specialWorkspace and role checks.
- Integration: `frontend/src/app/workspaceNavigation.ts`, `frontend/src/pages/App.tsx`, `backend/app/main.py`, `backend/app/auth/permissions.py`. Tests `test_command_reference.py`, `commandReferenceModel.test.ts`, `CommandReferencePage.test.tsx`.
 
## Runtime Data Model
- Primary recipe source of truth: CraftTweaker `.zs` files from configured `scripts_dir` plus configured extra recipe sources.
- Main filesystem state:
  - `cubixrecipes.config.json`: project path config and UI preferences.
  - `.cubixrecipes_admin/servers.json`: server registry.
  - `.cubixrecipes_admin/servers/{server_id}/config.json`: per-server project config.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel/itempanel.csv`: uploaded per-server itempanel CSV.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel/itempanel.json`: uploaded per-server line-based SNBT dump.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel/itempanel_merged.csv`: explicit merged CSV/SNBT output.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel/item_catalog_cache.json`: fingerprinted serialized item catalog cache; rebuilt atomically when catalog inputs change.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel_icons/`: per-server itempanel icon source.
  - `.cubixrecipes_admin/servers/{server_id}/itempanel_atlas_cache/`: generated itempanel atlas PNG/manifest cache for the server source snapshot.
  - `.cubixrecipes_admin/shared_images.db`: shared WAL SQLite image store used by the fast crafts NEI prototype; image bytes are deduplicated globally while source mappings remain server-scoped.
  - `.cubixrecipes_admin/servers/{server_id}/recipe_draft_templates.json`: shared/admin recipe draft templates; optional per-template `alternativeExclusions`, owner-only CAS revision, no modification to stored sourceText.
  - `.cubixrecipes_admin/servers/{server_id}/recipe_draft_preferences.json`: per-user draft sort/group preferences (including origin) keyed by normalized email.
  - `.cubixrecipes_admin/servers/{server_id}/recipe_save_presets/{user_id}.json`: account/server-scoped pinned cloud save destinations, default preset and CAS revision; never edits .zs files.
  - `.cubixrecipes_admin/servers/{server_id}/server_recipe_snapshots.sqlite3`: append-only observed game recipe snapshots, atomic source-current pointer; separately stored summaries/details and historical runs, no `.zs` mutation.
  - `.cubixrecipes_admin/servers/{server_id}/resource_annotations.json`: explicit per-variant semantic annotations with revision CAS; never writes game recipes or price rules.
  - `.cubixrecipes_admin/servers/{server_id}/recipe_tasks.json`: admin task board.
  - `/data/.cubixrecipes_admin/servers/{server_id}/auction_planner.json` when backend data-dir is configured, otherwise `.cubixrecipes_admin/servers/{server_id}/auction_planner.json`: per-server Auctions day-folder planner state, including folders, lots, selected IDs, UI mode, workflow mode, command stage, saved command-generator modes with per-command enabled/disabled flags, and the persistent lot database under `lotLibrary`.
  - `.cubixrecipes_admin/servers/{server_id}/custom_items/`: backend custom item files.
  - `.cubixrecipes_admin/servers/{server_id}/mod_icon_archives/`: uploaded icon ZIP archives.
  - `.cubixrecipes_admin/servers/{server_id}/mod_icon_atlases/`: generated mod icon atlas manifests and PNG pages.
  - `.cubixrecipes_admin/servers/{server_id}/item_case_aliases/`: generated/manual item case alias reports.
  - `.cubixrecipes_admin/servers/{server_id}/secret_zs_backups/`: root/admin `.zs` backups.
  - runtime `servers/{server_id}/nei_favorites.json`: moderator/admin NEI favorites.
- SQL tables:
  - `users`: Google-authenticated users, roles, timestamps, unique `google_sub` and `email`.
  - `custom_items`: declared in auth database model for owner/global item records, unique owner/raw pair.

## Automation and Governance Scripts
- `scripts/check_file_sizes.py`
  - Reports text/code files above the project warning and hard line-count limits.
  - Default mode is a safe report that exits successfully; use `--enforce` when a hard-limit violation should fail the command.
  - Default thresholds follow `AGENTS.md`: warning above 400 lines, hard limit above 500 lines.
  - Use before adding logic to files near the limit and during modularization work.
- `scripts/icon-visual-check.mjs`
  - Runs the standalone mobile icon harness through Playwright/Chromium at the required portrait, landscape, desktop, and DPR probe sizes; writes screenshots and `artifacts/icon-visual-harness/summary.json`.
- `scripts/atlas-pixel-audit.py`
  - Uses Pillow to validate the checked-in itempanel atlas dimensions and every source rectangle, calculate alpha bounds/visible centers, and detect synthetic neighboring-cell leakage.
- `scripts/mobile-integration-check.mjs`
  - Runs the real production-component mobile harness with Chromium, exercises the mod-filter matrix, per-row sprite ownership, temporary hide/restore probes, exclusive full-page geometry, touch scrolling, template navigation, and safe diagnostics at representative phone DPRs.

## Local Governance Skills
- `.agents/skills/file-size-guard/SKILL.md`: workflow for checking file-size risk and splitting by ownership instead of arbitrary chunks.
- `.agents/skills/script-automation/SKILL.md`: workflow for turning repeated deterministic tasks into reusable scripts with dry-run/test verification.
- `.agents/skills/modular-monolith/SKILL.md`: workflow for structure changes and module boundary cleanup.
- `.agents/skills/project-rules/SKILL.md`: workflow for changing AGENTS, roadmap, and local skills.

## Backend Modules

### Entrypoint and API
- `backend/app/main.py`
  - Owns ASGI app creation by importing `create_app` from `backend/app/api/routes.py`.
- `backend/app/api/routes.py`
  - Current largest orchestration module.
  - Main classes: `ContextProxy`, `PathProxy`.
  - Main functions: `create_app`, `serialize_recipe`, `_resolve_recipe_items`, auth/OAuth helpers, CORS/session helpers, itempanel path helpers.
  - Creates FastAPI app, middleware, server-context routing, services, and endpoints.
  - Depends on nearly all backend services and stores.
- `backend/app/api/schemas.py`
  - Pydantic request models for parse/search/save/resolve/custom items/drafts/tasks/favorites/settings/auth/access/debug/mod replacement.
  - Recipe create/update/save-as schemas accept `recipe_type/templateType='hypercube'`, 18×3 flattened matrices, and `cube_parameter` (0 means server config) and `cube_rotatable` (default false).
  - Key classes: `ParseRequest`, `SearchRequest`, `IngredientSearchRequest`, `BatchSearchRequest`, `CreateRecipeRequest`, `SaveAsRequest`, `UpdateRecipeRequest`, `ResolveRequest`, `CustomItemRequest`, `RecipeDraftTemplateRequest`, `RecipeTask*Request`, `Nei*Request`, `ProjectSettingsRequest`, `IconSurfaceRequest`, `RoleUpdateRequest`, `AccessControlRequest`, `DebugLogEventRequest`, `ModReplacementRequest`.

### Domain
- `backend/app/domain/models.py`
  - Shared backend domain objects.
  - Classes/enums: `MetaMode`, `BindingMode`, `ItemRef`, `RecipeCell`, `RecipeSource`, `Recipe`, `ResolutionResult`.
  - `ItemRef.modid/name/base_key` remain lowercase normalized lookup data; `canonical_modid/canonical_name/canonical_key` preserve source registry spelling for serialization.
  - Used by parser, storage, resolver, item catalog, debug, and recipe service.
  - `ItemRef.quantity` stores validated 1..64 CraftTweaker stack counts; `Recipe.cube_parameter` stores craft ticks; `Recipe.cube_rotatable` enables all 24 orientations.

### Config
- `backend/app/config/project_config.py`
  - Project paths, UI preferences, data-dir defaults, validation, runtime directory creation.
  - Classes: `PanelLayoutItemConfig`, `WorkspaceLayoutConfig`, `UiPreferencesConfig`, `ProjectPathsConfig`, `ProjectConfigService`.
  - Reads/writes config JSON; builds recipe scan paths and icon index paths; normalizes persisted desktop/mobile UI icon surface settings under `ui_preferences.icon_surfaces` and `ui_preferences.mobile_icon_surfaces`.
  - Recognizes `CUBIXRECIPES_DATA_DIR`, Railway volume env, and `/data`.

### Configurable game ranks (2026-12-26)
- `backend/app/auth/ranks.py`: ten site ranks, root identity outside hierarchy, tab and operation catalogue, effective grants; existing default/moderator/admin IDs preserved.
- `backend/app/auth/role_policy.py`: database-backed CAS role matrix and pending/verified/rejected nickname claims, unique server + normalized nickname for approved identities; existing users retained as legacy. Owner explicitly verifies identity and rank; roster only suggests.
- `backend/app/auth/hybrid_access.py`, `backend/app/api/account_access.py`: opt-in per-account policy with legacy preservation, root-only preview/revision/hash save and audit, server-scoped roster/manual role, allow/deny and global critical grants explicitly approved, no auto whitelist admission. Selected server and MCP key server both resolve from fresh policy; only minimal roster JSON is read (not history). Pending/ambiguous automatic identity fails closed. Personnel writes use target dossier server rights.
- `frontend/src/auth/AccountAccessPanel.tsx`, `AccountAccessEditor.tsx`, `AccountPermissionMatrix.tsx`, `ServerGate.tsx`, `serverAccess.ts`: searchable root-only account UI, explicit mode and overrides/diff/whitelist confirmation, selected-server projection before App mount and fresh recheck on server switch.
- `backend/app/auth/database.py`: additive auth_rank_policy and auth_player_identity tables; no column migration. AuthService/browser session calculates grants on each request; middleware, staff actions and MCP enforce live policy. Existing whitelist is retained; root-only policy and identity review.
- `frontend/src/auth/RankPolicyPanel.tsx`, `IdentityGate.tsx`, `ReadOnlyWorkspace.tsx`: searchable responsive role editor, new account registration, view-only sections. Navigation reads tab grants; staff profile scope remains tied to verified server/nickname or prior explicit email link.
- APIs: POST /api/auth/identity, GET/PUT /api/admin/rank-policy, POST /api/admin/users/{user_id}/identity, GET /api/admin/tasks/assignees. Tests test_rank_policy.py and RankPolicyPanel.test.tsx.

### Auth and Access
- `backend/app/api/first_party_app.py`: optional `/app/` shell uses only configured HTTPS frontend origin and bounded allowlisted static assets; no proxy of API, user credentials or upstream redirects. Signed scoped Google state returns to canonical backend app only.
  - `frontend/src/config/runtime.ts` selects relative API on the trial; Bestiary route and OAuth restore retain `/app/`; no backend-origin service worker.
- Main-site `frontend/Caddyfile` proxies same-origin `/api`; `backend/app/auth/frontend_session.py` provides browser-bound one-time DB exchange. Normal login may recover a valid whitelisted legacy backend cookie via fixed top-level recovery route and separately signed state; Google fallback only if absent/denied. Explicit account selection bypasses recovery. No automatic navigation after sign-out, no credential persisted in browser storage, and source backend cookie retained to prevent GET forced logout. OAuth v2 independent secret is browser-only; state contains its digest, ticket alone cannot authenticate. `backend/app/auth/browser_session.py`: durable hashed token table and host-only secure cookie, 14-day sliding lifetime, legacy valid-cookie upgrade, explicit DB revocation. Auth checks join live user, reject expired/revoked opaque token without legacy fallback, and preserve cookie on transient DB error.
- `backend/app/auth/database.py`
  - SQLAlchemy models and session factory.
  - Tables/classes: `UserRecord` -> `users`, `CustomItemRecord` -> `custom_items`, `FrontendLoginRecord` -> `auth_frontend_login`, `BrowserSessionRecord` -> `auth_browser_session`, `Base`.
  - Functions: `utc_now`, `normalize_database_url`, `build_database_engine`, `build_session_factory`.
  - Auth and Item Intelligence share an engine factory that closes PostgreSQL connections when sessions return them.
- `backend/app/auth/service.py`
  - Google user upsert/list/role operations.
  - Classes: `PublicUser`, `AuthService`.
  - Synchronous /auth/me retries failed database initialization with a five-second cooldown. AuthGate retries temporary failures with backoff. Authenticated MCP requests also retry cold-start initialization after bearer-key validation, waiting out at most five seconds of the existing cooldown once in a synchronous worker; invalid keys never trigger reconnection.
  - Depends on `auth.database` and `auth.permissions`.
- `backend/app/auth/permissions.py`
  - Role normalization and route permission mapping.
  - Functions: `normalize_email`, `is_root_admin_email`, `normalize_role`, `role_has_permission`, `permission_for_request`.
- `backend/app/auth/access_control.py`
  - Whitelist/access mode JSON store.
  - Classes: `AccessControlConfig`, `AccessControlStore`.

### Recipe Parsing and Rendering
- `backend/app/parsers/recipe_parser.py`
  - Parses CraftTweaker/MineTweaker/Avaritia shaped, shapeless, pattern/key, item refs, metadata, wildcard, NBT suffixes, remove statements, escaped whitespace.
  - Parses `mods.cubixhypercube.CubeWorkbench.addRecipe(...)` six 3×3 faces in front/back/left/right/top/bottom order, strips line/block comments, and exposes the internal form as 18×3 rows with `recipe_type='hypercube'` and `cube_parameter` defaulting to 0 (server config) and `cube_rotatable` defaulting to false.
  - Classes: `ParseResult`, `RecipeParser`.
  - Depends on `domain.models`.
- `backend/app/services/recipe_service.py`
  - Use-case layer for parse/create/update/render operations.
  - Class: `RecipeService`.
  - Depends on `RecipeParser`, `ZsStorage`, and domain models.
  - Renders hypercube recipes back into six commented 3×3 faces and preserves validated stack quantities.
- `backend/app/services/recipe_item_rules.py`
  - Shared backend boundary rule for CraftTweaker script output: strips mutable energy NBT and emits wildcard item metadata while preserving unrelated NBT.
- `backend/app/storage/zs_storage.py`
  - Scans `.zs` files, indexes recipes, searches by output/ingredient, saves existing recipes, appends save-as recipes, creates/reads/deletes/renames managed `.zs` files, prevents unsafe writes, rescans changed files.
  - Classes: `StoredRecipe`, `ZsStorage`.
  - Depends on `RecipeParser` and domain models; hypercube calls are included in the `.zs` scan pattern and save/rescan path.

### Item and Catalog Data
- `backend/app/items/item_catalog.py`
  - Builds backend item catalog from itempanel CSV, SNBT, icon availability, OreDict; persists a fingerprinted per-server cache so unchanged startup sources reuse serialized entries and exposes the current source fingerprint for lightweight reload checks.
  - `ItemCatalogEntry.key` is the lowercase lookup key while `canonical_key` and `raw` retain itempanel registry spelling; cache version 3 invalidates older entries with the previous lowercase serialization semantics.
  - Classes/functions: `ItemCatalogEntry`, `ItemCatalogService`, `build_item_raw`.
  - Depends on `ItemPanelIconCatalog`, `itempanel_merge`, `oredict_parser`, and domain item refs.
- `backend/app/items/itempanel_merge.py`
  - Merges `itempanel.csv` rows with line-based SNBT from `itempanel.json`.
  - Classes/functions: `ItemPanelMergeReport`, `read_csv_rows`, `read_snbt_lines`, `extract_top_level_id`, `extract_top_level_damage`, `has_nbt_tag`, `extract_tag_snbt`, `merge_itempanel_csv_with_snbt`.
- `backend/app/items/oredict_parser.py`
  - Parses `oredict.txt` into group and reverse indexes.
  - Functions: `build_oredict_indexes`.
- `backend/app/items/custom_items.py`
  - File-backed custom item store.
  - Class: `CustomItemService`.
  - Depends on auth permissions for visibility/ownership.

### Resource Indexing and Resolution
- `backend/app/indexer/asset_index.py`
  - Indexes icons, models, lang entries, animation metadata, and mods JSON manifests from mods/assets/extra icon sources.
  - Class: `AssetIndex`.
  - Used by resolver, debug, routes, server context.
- `backend/app/indexer/itempanel_icon_catalog.py`
  - Scans itempanel CSV plus `itempanel_icons`, detects missing/bad icons, builds atlas data without requiring Pillow.
  - Classes: `ItemPanelIconEntry`, `ItemPanelIconCatalog`.
  - Primary startup icon source when available.
- `backend/app/indexer/itempanel_atlas_builder.py` and `backend/app/indexer/itempanel_atlas_cache.py`
  - Build and persist one server-scoped itempanel atlas/manifest keyed by source fingerprint so requests reuse generated bytes.
- `backend/app/services/shared_image_store.py`
  - Stores deduplicated Base64 PNGs in the global shared-image SQLite database and incrementally synchronizes per-server filename mappings using size/mtime fingerprints.
- `backend/app/resolver/item_resolver.py`
  - Resolves `ItemRef` to icon/name/confidence through itempanel catalog, manual overrides, model texture links, lang lookup, grouped candidates, meta-specific strategies, and fallback asset paths.
  - Class: `ItemResolver`.
  - Depends on `AssetIndex`, `ItemPanelIconCatalog`, and domain models.
- `backend/app/services/mod_icon_atlas_service.py`
  - Uploads/validates/cleans mod icon ZIP archives and packs generated per-size shared atlas pages.
  - Publishes a revisioned manifest and versioned URLs for every generated page so x32/x256 multi-page atlases can be cached safely; frontend page bytes are loaded lazily.
  - Classes: `ArchiveAlreadyExistsError`, `ArchiveNotFoundError`, `InvalidModIconArchiveError`, `ModIconSource`, `ModIconAtlasService`.
- `backend/app/services/mod_icon_atlas_build_job.py`
  - Runs ZIP/mod-icon atlas packing outside the HTTP request and exposes queued/building/ready/error status; ready completion starts the Atlas v2 rebuild.
- `backend/app/atlas/registry.py`
  - Builds the single backend ZIP-to-item registry used by Atlas v2 revisions; matches catalog raws to all available x32/x256 ZIP entries and reports mapped/unmapped counts.
- `backend/app/atlas/artifact_store.py` and `backend/app/atlas/revision_service.py`
  - Store per-server immutable Atlas v2 revisions, atomically publish the active revision pointer, and build combined primary/ZIP page snapshots in a daemon background worker; revision indexes include the unified registry candidates and mapping statistics.
  - `AtlasArtifactStore` owns safe revision/artifact paths, atomic JSON/PNG writes, and guarded pruning; `AtlasRevisionService` owns build status, active revision reads, candidate/page snapshots, explicit activation, and prune orchestration.
  - Cold startup reuses a complete active snapshot without generating another; explicit source updates still build a new revision. History is capped at the active snapshot plus three newest ready revisions, with stale failed builds cleaned separately.
  - Revision data lives under `.cubixrecipes_admin/servers/{server_id}/atlas/` and does not replace legacy itempanel/mod-atlas storage.

### Server and Admin State
- `backend/app/services/server_manager.py`
  - Multi-server isolation layer.
  - Classes: `ServerManager`, `ServerContext`; owns the process-wide `SharedImageStore` shared by all server contexts.
  - Creates per-server config, storage, item catalogs, icon catalogs, resolver, drafts, tasks, favorites, custom items, case aliases, cloud backup service, and mod icon service.
  - Migrates legacy global data into default `hitech` server context.
- `backend/app/storage/recipe_tasks.py`
  - JSON-backed per-server admin task board; optional item association, emoji, parent ID and ordered checklist groups. Legacy records receive empty defaults.
  - Class: `RecipeTaskStore`; depth limit 10 from root, cycle/missing-parent validation, leaf-only deletion, monotonic CAS timestamps, capacity rejection instead of truncation, fail-closed storage and atomic writes with a file lock.
- `backend/app/storage/auction_planner.py`
  - JSON-backed per-server Auctions planner state for frontend day folders and lots.
  - Class: `AuctionPlannerStore`.
  - Persists under the backend data-root (`/data/.cubixrecipes_admin/servers/{server_id}/auction_planner.json` on Railway/data-volume setups), bounds nested folder/lot/item lists plus the persistent lot database, dynamic command-generation profile modes, editable command templates, player target, status filters, per-command enabled flags, and per-mode generation order (`grouped` or `perLot`), and keeps the full local planner state across page reloads and deploys.
- `backend/app/services/draft_alternatives.py`: exact registry/meta alternative discovery from indexed scripts and current native snapshot, safe documented station-specific removal IDs; duplicate matrix provenance, disabled opaque/unsupported observations, owner/CAS persisted exclusions and shared export assembly (removals once before additions), reject stale/conflicting choices or unsafe legacy mixing. `backend/app/storage/recipe_drafts.py` owns transactional choices. Browser paths GET/PATCH `/api/recipe-drafts/templates/{draft_id}/alternatives`, POST `/api/recipe-drafts/templates/export`; MCP `get_draft_alternatives`, `update_draft_alternatives`, `export_drafts`.
- `backend/app/mcp/` — authenticated Streamable HTTP for AI crafting.
  - `router.py`: /api/mcp bearer transport, /api/mcp/keys session-authenticated issue/list/revoke; account role, whitelist and server binding checked every call.
  - `keys.py`: hashed, expiring keys stored in persistent global admin data. No key material in frontend logging.
  - `tools.py`, `models.py`, `recipes.py`, `costs.py`: 28 schema-validated resource/read/draft/export, price-estimate and non-deleting mirror sync tools; safe .zs rendering, catalogue validation, conservative minimum price estimates, no live publication; uses existing recipe and draft services.
  - `frontend/src/features/mcp/McpPanel.tsx`: technical-panel key management, one-time copy config by server.
- `backend/app/storage/recipe_drafts.py`
  - JSON-backed shared/admin draft templates; owner-CAS update/delete, capacity rejection and same-origin MCP deduplication. Trusted creation endpoints persist `origin` as manual or mcp, historical unknown stays unknown without rewrite.
  - Class: `RecipeDraftTemplateStore`.
- `backend/app/storage/recipe_draft_preferences.py`
  - Atomic JSON-backed per-user recipe-draft sort/group preferences.
  - Class: `RecipeDraftPreferencesStore`.
- `backend/app/storage/nei_favorites.py`
  - JSON-backed per-user NEI favorite tabs and hidden patterns.
  - Class: `NeiFavoritesStore`.
- `backend/app/storage/zs_cloud.py`
  - Cloud-file backup metadata and backup reads.
  - Class: `ZsCloudBackupService`.
- `backend/app/services/item_case_alias_service.py`
  - Generates and persists lowercase/original-case item/entity alias reports from scripts, itempanel keys, and FML logs.
  - Classes: `_AliasCandidate`, `ItemCaseAliasService`.

### Fast crafts frontend
- `frontend/src/features/fast-crafts/FastItemPanel.tsx` and `FastItemPanel.css`
  - Compact paginated NEI panel for the experimental fast crafts tab; requests 48 items at a time, debounces search, renders shared DB Base64 images, and supports picking/dragging raw item references.
- `frontend/src/services/api/fastItemPanel.ts`
  - Typed client for `/api/fast-itempanel/page`.
- `frontend/src/app/workspaceNavigation.ts` and `frontend/src/pages/App.tsx`
  - Expose `fastEditor` as a separate workspace while keeping the existing editor path unchanged; only its NEI panel is replaced.

### Debugging
- `backend/app/debug/models.py`
  - Debug DTOs: `DebugIssue`, `DebugPathEntry`, `RecipeBlockDiagnostic`, `ResolverDiagnostic`, `ParseDiagnostic`, `DebugSnapshot`.
- `backend/app/debug/debug_service.py`
  - Builds debug snapshots across config, recipes, assets, parser, and resolver.
  - Class: `DebugService`.
- `backend/app/debug/log_service.py`
  - In-memory/file-friendly debug event log.
  - Classes: `DebugLogEvent`, `DebugLogService`.

### Backend Tests
- `backend/app/tests/test_api_routes.py`: integration-style API route coverage.
- `backend/app/tests/test_parser.py`: parser matrix/item/NBT/remove/shapeless coverage.
- `backend/app/tests/test_storage.py`: recipe search/save/rescan/write safety coverage.
- `backend/app/tests/test_hypercube.py`: hypercube comments/faces/flattening, quantities, round-trip rendering, save/rescan, and API schema bounds.
- `backend/app/tests/test_resolver.py`: resolver strategy coverage.
- `backend/app/tests/test_item_catalog.py`: CSV/SNBT/catalog ordering/NBT authority coverage.
- `backend/app/tests/test_itempanel_icon_catalog.py`: icon catalog and atlas behavior.
- `backend/app/tests/test_mod_icon_atlas_service.py`: mod icon ZIP and atlas packing.
- `backend/app/tests/test_atlas_registry.py`: ZIP x32/x256 to catalog-raw mapping and registry completeness statistics.
- `backend/app/tests/test_auth_permissions.py`: auth role/permission rules.
- `backend/app/tests/test_server_manager.py`: server context fallback behavior.
- `backend/app/tests/test_project_config.py`: data-dir/config defaults.
- `backend/app/tests/test_asset_index_performance.py`: scan performance guard.
- `backend/app/tests/test_mods_json_manifests.py`: `mods_json` manifest indexability.

## Backend API Surface

### Auth and Admin Access
- `GET /api/auth/me`
- `GET /api/auth/google/start`
- `GET /api/auth/google/recover` (explicit main-site session migration, signed state)
- `GET /api/auth/google/finish` (browser-bound one-use ticket)
- `GET /api/auth/google/callback`
- `POST /api/auth/logout`
- `GET /api/admin/users`
- `PATCH /api/admin/users/{user_id}/role`
- `GET /api/admin/access`
- `PUT /api/admin/access`

### Tasks and Favorites
- `GET /api/admin/tasks`
- `POST /api/admin/tasks`
- `PATCH /api/admin/tasks/{task_id}`
- `PUT /api/admin/tasks/order`
- `PUT /api/admin/tasks/board`
- `DELETE /api/admin/tasks/{task_id}`
- `GET /api/admin/auction-planner`
- `PUT /api/admin/auction-planner`
- `GET /api/nei/favorites`
- `PUT /api/nei/favorites`

### Itempanel, OreDict, Mod Icons, Aliases
- `POST /api/admin/itempanel/csv`
- `POST /api/admin/itempanel/json`
- `POST /api/admin/itempanel/merge`
- `GET /api/admin/itempanel/merged`
- `GET /api/itempanel/catalog`
- `GET /api/itempanel/catalog/version`
- `GET /api/itempanel/atlas`
- `GET /api/itempanel/atlas.png`
- `POST /api/admin/oredict/upload`
- `GET /api/api/oredict/groups`
- `GET /api/api/oredict/item/{item_key:path}`
- `GET /api/admin/mod-icons`
- `POST /api/admin/mod-icons/archive`
- `GET /api/admin/mod-icons/archive`
- `DELETE /api/admin/mod-icons/archive`
- `POST /api/admin/mod-icons/archive/clean`
- `POST /api/admin/mod-icons/generate`
- `GET /api/admin/mod-icons/generate/status`
- `GET /api/admin/mod-icons/atlases/{filename}`
- `GET /api/mod-icons/atlas`
- `GET /api/mod-icons/atlases/{filename}`
- `POST /api/admin/atlas/v2/revisions/build`
- `GET /api/atlas/v2/meta`
- `GET /api/atlas/v2/index`
- `GET /api/atlas/v2/candidates/{raw:path}`
- `GET /api/atlas/v2/pages/{page}`
- `GET /api/atlas/v2/revisions`
- `POST /api/atlas/v2/revisions/{revision}/activate`
- `POST /api/admin/atlas/v2/revisions/prune`
- `GET /api/admin/item-case-aliases`
- `GET /api/item-case-aliases`
- `POST /api/admin/item-case-aliases/generate`
- `POST /api/admin/item-case-aliases/manual`
- `POST /api/admin/item-case-aliases/fml-log`

### Recipe and `.zs` Workflows
- `POST /api/parse`
- `POST /api/recipes/search`
- `POST /api/recipes/uses`
- `POST /api/recipes/search-batch`
- `GET /api/recipes/{recipe_uid}`
- `PUT /api/recipes/{recipe_uid}`
- `POST /api/recipes/create`
- `POST /api/recipes/save-as`
- `GET /api/zs/files`
- `POST /api/zs/files/create`
- `GET /api/admin/zs-cloud/files`
- `GET /api/admin/zs-cloud/files/download`
- `POST /api/admin/zs-cloud/files/upload`
- `DELETE /api/admin/zs-cloud/files`
- `PATCH /api/admin/zs-cloud/files/rename`
- `GET /api/admin/zs-cloud/backups`
- `GET /api/admin/zs-cloud/backups/{backup_id}/download`
- `GET /api/admin/mod-replacement/scan`
- `POST /api/admin/mod-replacement/replace`

### Index, Resolve, Settings, Debug, Servers
- `POST /api/index/scan`
- `GET /api/index/status/{scan_id}`
- `POST /api/items/resolve`
- `GET /api/items/custom`
- `POST /api/items/custom`
- `DELETE /api/items/custom/{item_id}`
- `GET /api/recipe-drafts/templates`
- `POST /api/recipe-drafts/templates`
- `DELETE /api/recipe-drafts/templates/{draft_id}`
- `GET /api/server-recipes/status`, `/api/server-recipes`, `/api/server-recipes/detail`: read-only current game snapshot catalogue. MCP admin sync batch/finalize/detail tools populate mirror only.
- `GET /api/resource-catalog`, `/profile`, `/similar`; `PATCH /api/resource-catalog/annotation` (revision CAS, recipes:edit).
- `GET /api/recipe-save-presets` / `PUT /api/recipe-save-presets` (files:add for writes; account/server scope, revision CAS).
- `GET /api/recipe-drafts/preferences`
- `PUT /api/recipe-drafts/preferences` (requires `templates:create`)
- `GET /api/settings/project`
- `PUT /api/settings/project`
- `PUT /api/settings/project/ui`
- `POST /api/debug/recipes/rescan`
- `POST /api/debug/assets/rescan`
- `GET /api/debug/config`
- `GET /api/debug/recipes`
- `GET /api/debug/assets`
- `GET /api/debug/resolver`
- `GET /api/debug/parse`
- `POST /api/debug/clear`
- `POST /api/debug/log`
- `GET /api/debug/log`
- `POST /api/debug/log/clear`
- `GET /api/debug/log/export`
- `GET /api/debug/summary`
- `GET /api/icons/{icon_asset_id:path}`
- `GET /api/servers`
- `POST /api/servers`
- `PUT /api/servers/{server_id}`
- `DELETE /api/servers/{server_id}`
- `GET /api/health`

## Frontend Modules

### Entrypoint and Shell
- `frontend/src/main.tsx`
  - Renders auth gate, server gate, and main `App`.
  - Components/types: `ServerGate`, `ServerGateProps`.
  - Depends on `AuthGate`, `ServerSelect`, `App`, global styles, mobile styles, debug logging, and shared types.
- `frontend/src/app/workspaceNavigation.ts`
  - App-shell owner for top-level workspace tab IDs, product-oriented labels, section areas, descriptions, and permission-based visibility.
  - Exports shared `WorkspaceTab` so the page shell and navigation components do not redefine the workspace-tab contract.
- `frontend/src/app/specialWorkspace.ts`
  - Shares URL navigation and history events for the item database and CubixCraft between desktop tabs and the mobile menu.
- `frontend/src/features/entity-catalog/`
  - `entityCatalog.ts` owns exact reference IDs from supplied spawner/ killer blacklists and prior Battle Pass snapshots. `EntitiesPage.tsx` provides the single Entities workspace with categories Dragons, Bosses, Mobs, Other. `EntityReferenceCard.tsx` explicitly labels sources and unknown stats; Bosses embeds the CubixRPG compendium plus the unranked Wither. The old saved `cubixrpg` / `cubix-rpg` workspace migrates to `entities`. No live registry or write operations.
- `frontend/src/features/cubix-rpg/`
  - `bossCatalog.ts` owns the dated, read-only compendium snapshot for 16 CubixRPG bosses (exact entity IDs from supplied config; stats, visible materials, explicitly unknown XP and partial ritual lists from user screenshots). `CubixRpgPage.tsx` renders order, filters, stats, and source/loot limitations inside the Entities workspace Bosses category on both navigation surfaces; no backend/game calls or write paths in this feature.
  - `bossCatalog.test.ts`, `CubixRpgPage.test.tsx`, `workspaceNavigation.test.ts` and `App.test.tsx` cover source order, IDs, unknown data, filters, permissions, desktop and mobile entry.
- `frontend/src/features/cubixcraft/cubixcraftItemPagination.ts`
  - Splits filtered catalog results into bounded pages of 240 items.
- `frontend/src/features/item-database/ItemDatabasePage.tsx`
  - Active resource view (`ResourceCatalogPage`) uses server-scoped NEI, semantic tags, prices and recipe links; old Item Intelligence interface available only in explicitly selected archive, no default bootstrap or PostgreSQL dependency.
  - Prior production records and the existing database volume remain untouched; archive may be unavailable when its separate DB is stopped.
- `backend/app/services/resource_catalog.py`, `resource_semantics.py`, `resource_mod_taxonomy.py`, `resource_icon_semantics.py`, `resource_enrichment.py`, `resource_icon_enrichment.py`, `resource_icon_sources.py`, `resource_visual_similarity.py`: shared REST/MCP read model, broader sparse semantics from variant-aware OreDict/registry/display names, curated mod domain/family, cached positive recipe edges and incremental persistent exact/approximate 2D icon observations; unified vector for search/profile/similarity, per-field coverage and relevance gate, visual hue/shade pixel share coordinates and independent visual similarity mode. Unknown values stay unknown; prices sourced from imported/manual/derived rules; scope is indexed scripts. `backend/app/storage/resource_annotations.py` persists revision-protected manual field overrides; MCP `annotate_resource` is admin-only; `api/resource_catalog.py` provides server-scoped routes. See `docs/RESOURCE_CATALOG.md`.
- `frontend/src/features/recipe-editor/recipeMatrix.ts`: обычная сетка визуально 2×2/3×3, исходная матрица остаётся неизменной до записи в дополнительную ячейку; геометрия специальных верстаков не меняется.
- `frontend/src/features/recipe-editor/serializeEditorRecipe.ts`
  - Serializes edited previews and the active grid through the same recipe ingredient normalizer.
- `backend/app/storage/server_recipe_snapshots.py`, `services/server_recipe_catalog.py`, `services/server_recipe_editor.py`, `services/server_recipe_lookup.py`, `api/server_recipes.py`: atomic non-deleting per-source observation catalogue, output-only comparisons and conservative read-only editor conversion. `/recipes/search` and `/recipes/search-batch` expose server observations separately from managed files. `frontend/src/features/recipe-editor/ServerRecipeCatalog.tsx` adds server source, editor-copy action, and explicit source badge; never edits a game snapshot. See `docs/SERVER_RECIPE_SYNC.md`.
- `frontend/src/features/recipe-save/`: compact emoji actions and nested pinned destinations (shared `NeiContextMenu`); namespace-based file names, save-as dialog, server-backed preset manager and scoped preference hook. Actual .zs appending still uses existing save-as API and explicit user selection.
- `frontend/src/features/drafts/draftPreview.ts`
  - Copies the draft matrix and clears stale item resolutions on cell changes.
- `frontend/src/app/AppWorkspaceNav.tsx`
  - Desktop workspace navigation component for the global product sections currently backed by existing workspaces: recipes, drafts, tasks, files, and tech.
  - Preserves `workspace-tab-*` test IDs for existing workflow tests.
- `frontend/src/app/ServerContextChip.tsx`
  - Global active-server chip in the app shell, including the quick change-server action.
  - Keeps server context visible outside recipe-specific UI.
- `frontend/src/pages/App.tsx`
  - Opens draft previews with the edited matrix and regenerated recipe text. Guards batch cloud append against duplicate submission and rejects outdated mod scans.
  - Central SPA workflow module and current biggest frontend file.
  - Owns editor state, NEI/itempanel loading, local draft caches, cloud `.zs` operations, admin technical panel, item/NBT editor state, recipe navigation, craft-board menu settings, task integration, debug panel wiring, mod icon/itempanel workflows, OreDict, aliases, favorites, user/admin settings, and thin integration for extracted app-shell navigation and icon-surface settings.
  - Integrates `CraftsWorkspace` for the five-zone editor screen and keeps `DraftsWorkspace` available as the transition-period standalone Черновики tab.
  - Owns account-scoped draft preference hydration/autosave and the temporary suppression of integrated draft panels when opening a draft directly from the standalone tab.
  - Persists the local craft quantity-editor visibility preference (`cubixrecipes:craft-quantity-editors:v1`); mobile defaults to read-only stack badges while the board menu can restore editable ×N controls.
  - Loads cached/bundled itempanel entries immediately; the backend catalog is a background refresh rather than a prerequisite for rendering NEI cells. The browser item catalog snapshot uses an explicit schema version so pre-canonical cached raws are ignored after this migration.
  - Key symbols include `App`, `ItemPanelEntry`, `RecipeType`, `RecipeCraftMode`, `RecipeBindingMode`, `WorkspaceTab`, `LocalDraftPayload`, `DraftGroup`, `ActiveItemInspection`, `buildItemRawValue`, `buildStructuredItemRaw`, `buildNbtRawFromRoot`, `itemPanelRaw`, `itemCatalogEntryToPanelEntry`, `dedupeItemPanelEntries`, `renderItemTooltip`, icon style builders, recipe block collectors, localStorage helpers.
  - Calls most functions through the stable `frontend/src/services/api` barrel.
  - Direct static fetch: `/itempanel.csv`.
  - Uses the shared Atlas v2 lookup for NEI, recipe, draft, suggestion, and held-item rendering; legacy endpoint/cache shapes remain adapters at the page boundary.
- `frontend/src/features/recipe-editor/mobile/useMobileItemPlacement.ts`
  - Small reducer-backed mobile placement state machine. It records the NEI/favorites source, previous sheet size/tab, scoped revision, and pending automatic return without duplicating `heldItemRaw`.
  - Supports `auto`, `persistent`, and `single` panel behavior. Auto return is produced only by explicit background/button release events; scope changes, other panels, recipe/server/workspace changes, Escape/Back cancellation, and preference changes clear the session.
  - Persists only the behavior preference in versioned user/server localStorage; temporary placement sessions never survive a full reload.
- `frontend/src/features/icons/ItemSprite.tsx`
  - Shared rendering boundary for atlas CSS sprites, static/animated images, fallback images, and absent-image states. Surface placement owns the target transform while source geometry remains in `services/atlas/spriteGeometry.ts`.

- `frontend/src/features/icon-settings/`
  - Shared icon-surface registry, desktop/mobile defaults, CSS variable builder, local trigger/host wiring, and the modal settings controller used by NEI, favorites, drafts, crafting, tasks, Auctions, and CubixCraft.
  - `IconSurfaceSettingsContext.tsx` owns one active live draft, saved snapshot, explicit global save, cancel/close rollback, profile/surface reset, retryable save errors, and mobile profile selection.
  - `IconSurfaceSettingsPopover.tsx` is the keyboard-accessible native modal/bottom sheet with advanced controls for cell/icon size, gaps, padding, border, sprite scale, offsets, overflow, smoothing, and grid grouping; the shared window has a transparent backdrop, pointer-drag header, viewport bounds, and native resize support.
  - `draftTemplateIcon` is the dedicated surface for each recipe icon in the drafts list; it is distinct from the larger selected-draft and recipe-preview surfaces.
  - `IconSurfaceSettingsHost.tsx` exposes inline/menu triggers so mobile settings do not overlay slot content; `IconSurfaceSettingsContext.tsx` closes incompatible local menus on mobile surface changes.
  - `iconSurfaces.ts` normalizes legacy four-field settings into the additive extended contract and publishes per-surface CSS variables consumed by `styles/icon-placement.css` and `IconSurfaceSettings.css`; atlas layers use one logical 32px layer plus one surface-owned transform.

- `frontend/src/services/atlas/`
  - Shared frontend Atlas v2 foundation used by the main app, CubixCraft, and the item database.
  - `types.ts`: candidate quality/source/surface contracts, registry completeness statistics, and lookup inputs.
  - `candidateSelector.ts`: deterministic quality, match, source, size, and revision ordering; invalid candidates never render.
  - `atlasLookup.ts`: normalizes active Atlas v2 primary/registry candidates, legacy itempanel, ZIP, and direct fallback candidates into O(1) raw/key indexes and produces atlas CSS styles; activates legacy ZIP matching only when the backend registry is incomplete.
  - `spriteGeometry.ts`: converts pixel/cell candidate metadata to a bounded `SpriteSourceRect`, computes aspect-preserving target geometry/background offsets, and provides cached-friendly alpha-bound primitives without reading pixels during React renders.
  - `spriteGeometry.test.ts`: covers square/rectangular sources, cell spacing/padding, incomplete rows, bounds, malformed candidates, alpha bounds, DPR snapping, and single-scale invariants.
  - `modIconMatching.ts`: compatibility fallback that maps available x32/x256 ZIP entries to catalog raws when an older/incomplete backend registry is served.
  - `atlasPageUrlResolver.ts`: shared server-aware immutable atlas URL normalization.
  - `candidateSelector.test.ts`: focused quality/source/size, multi-source, and Atlas v2 page URL coverage.

### Auth and Server Selection
- `frontend/src/auth/AuthGate.tsx`
  - Loads current user, uses last confirmed auth cache only as a signal to recheck surprising denial (never mounts private data from cached identity), renders auth/offline states, and calls logout. Normal main-site sign-in tries legacy backend session before Google and stays on main domain; obsolete trial suggestion removed. Previous durable session tolerates temporarily older response schema during rolling deploy; explicit definitive revocation/expiry wins, and non-sensitive session-status diagnostics distinguish missing/invalid/expired cases.
  - Uses `getCurrentUser`, `getGoogleLoginUrl`, `logoutCurrentUser`.
- `frontend/src/services/bootstrapCache.ts`
  - Stores server-and-user scoped bootstrap snapshots for critical startup data; restores NEI favorites synchronously and keeps the full NEI item catalog in localStorage when possible plus IndexedDB for large-catalog hydration.
  - Owns cache schema validation and never stores authentication secrets.
- `frontend/src/auth/permissions.ts`
  - Frontend role permission helper: `can`.
- `frontend/src/auth/ServerSelect.tsx`
  - Server list/create/rename/delete UI before entering app.
  - Uses `listServers`, `createServer`, `renameServer`, `deleteServer`.

### Shared UI Components
- `frontend/src/components/Panel.tsx`: reusable framed panel component.
- `frontend/src/components/RecipeGrid.tsx`: craft grid rendering/editing, cell icons, normalized atlas geometry through the shared `ItemSprite` boundary, tooltip hooks, and compact stack badges when mobile quantity editors are hidden.
- `frontend/src/components/NbtTreeEditor.tsx`: structured NBT tree editor and node helpers.
- `frontend/src/components/AnimatedIcon.tsx`: animated sprite/icon rendering.
- `frontend/src/components/ActionToolbar.tsx`: compact toolbar.
- `frontend/src/components/StatusBar.tsx`: status item row.
- `frontend/src/components/TabNav.tsx`: tab navigation using shared tab types.

### Mobile Shell Feature
- `frontend/src/features/mobile-shell/MobileAppMenu.tsx`
  - Owns the phone app drawer for workspace navigation, active server/change-server action, language/settings/logout actions, and contextual editor tools.
- `frontend/src/features/mobile-shell/MobileAppMenu.test.tsx`
  - Covers drawer opening, navigation action wiring, server action visibility, and editor tool access.

### Task Feature
- `frontend/src/features/tasks/RecipeTasksBoard.tsx`
  - Admin task board, task forms, drag/reorder/status operations, user/item search, deadline helpers, status tabs and nested task navigation.
  - Uses task API functions and shared `Panel`; ordinary tasks do not require a linked item. Checklist groups, emoji and parent ID are persisted through the existing task API.
- `frontend/src/features/tasks/RecipeTasksBoard.css`
  - Task-specific compact cards, drawer and responsive/mobile styling.
- `frontend/src/features/tasks/TaskChecklistEditor.tsx`
  - Ordered checklist groups and items, progress, checkbox state, reorder controls and a reusable emoji picker (including custom emoji).
- `frontend/src/features/tasks/taskDefaults.ts`
  - Local task default templates and text expansion.

### Recipe Editor Feature
- `frontend/src/features/recipe-editor/CraftsWorkspace.tsx`
  - Owns the fixed desktop five-zone composition: NEI favorites, editor/files, compact NEI, all drafts, and editable previews for recipes of the selected draft.
  - Renders three independent desktop columns (favorites plus drafts, editor plus files, NEI plus selected-draft recipes) so side-panel heights do not share a CSS grid row.
  - The desktop composition styling lives in `frontend/src/styles.css`: side regions use content-sized auto rows and capped fit-content columns, while the center uses content-sized editor/files rows to avoid artificial bottom whitespace.
  - Selects exactly one desktop or mobile composition through `useMobileViewport`; forwards the existing rendered panels, held-item state, placement signal and scoped release callback without duplicating recipe-editor business logic.
- `frontend/src/features/recipe-editor/mobile/`
  - `MobileCraftsWorkspace.tsx` keeps recipe builder and auxiliary panels mounted in mutually exclusive full-height pages under the app header and above persistent bottom navigation, and locks page scrolling only for the lifetime of the mobile editor.
  - `MobileCraftsPage.tsx` owns ordinary non-modal auxiliary pages; no size storage, drag/resize gestures, close controls or panel preference. Hidden pages are not painted or focusable. `useMobilePageScroll.ts` memorizes actual scroll offsets and restores them on tab/draft-detail navigation. The same active tab does not close itself; `useMobileItemPlacement.ts` opens Craft on catalogue picks and returns on explicit release, unless navigation/loads cancel the session.
  - `MobileCraftsNavigation.tsx` provides the permission-aware Craft/NEI/Favorites/Drafts/More bottom navigation with recognizable emoji symbols, localized labels, and touch/keyboard/hover hints from `MobileHintButton.tsx`.
  - `MobileCraftsWorkspace.tsx` owns safe background release hit-testing for the selected item. It ignores grid cells, controls, forms, auxiliary pages, navigation, scroll/drag/multitouch and pointer cancellation; explicit release signals are delegated to `useMobileItemPlacement`.
  - `MobileCraftsWorkspace.css` makes the draft list the sole constrained scroll owner, separates item/template levels, keeps drafts usable on short viewports, places settings in search/filter toolbars, and gives NEI a two-row header with an in-header mod filter. `styles.css` keeps the draft tile and its icon layer on the same `--icon-draft-items-cell` with explicit one-column/one-row tracks, preventing implicit-grid center drift.
  - `MobileIntegrationHarness.tsx` and `public/mobile-integration-harness.html` mount the real mobile workspace, NEI groups/filter, ItemSprite, IconSurfaceSettingsHost, tooltip layer, settings modal, and a real 9x9 grid with local fixtures for placement, cancellation, tooltip, and visual integration tests.
  - `MobileHintButton.tsx` distinguishes touch long press, mouse/pen hover, and keyboard focus; `MobileHintButton.test.tsx` covers ordinary touch, long press, pen hover and keyboard-accessible hints.
  - `useMobileViewport.ts` tracks the coarse/phone viewport and `visualViewport` height for browser chrome, keyboard, and orientation changes.
  - `MobileCraftsWorkspace.tsx` dispatches a surface-change event that closes incompatible local menus/inspection state; hidden recipe and nonselected panes are excluded from normal layout.
  - `MobileCraftsWorkspace.test.tsx` covers automatic selection behavior, explicit release, exclusive navigation, preserved contents, safe background hit-testing, and drag/scroll protection.
- `frontend/src/features/recipe-editor/MobileRecipeWorkspace.tsx`
  - Retained as the legacy tab-switching shell for compatibility tests; the active `CraftsWorkspace` mobile path now uses `features/recipe-editor/mobile/`.
- `frontend/src/features/recipe-editor/MobileRecipeWorkspace.test.tsx`
  - Covers recipe file fallback slot and NEI/Favorites tab switching structure.
- `frontend/src/features/recipe-editor/recipeMatrix.ts`
  - Owns recipe matrix cloning, resizing, trimming, source-shape normalization, and craft-mode/recipe-type mapping.
  - Extracted from `pages/App.tsx` so recipe-editor domain logic is no longer owned by the page shell.
- `frontend/src/features/recipe-editor/recipeMatrix.test.ts`
  - Covers matrix edge trimming, strict/shapeless position preservation, supported grid sizing, and recipe type mapping.
- `frontend/src/features/recipe-editor/recipeIngredientRaw.ts`
  - Normalizes live energy-bearing item NBT to wildcard CraftTweaker item references only when an NEI item is inserted into a recipe; non-energy NBT remains intact.
- `frontend/src/features/recipe-editor/recipeIngredientRaw.test.ts`
  - Covers energy field variants, wildcard metadata normalization, and preservation of unrelated NBT.
- `frontend/src/features/recipe-editor/recipeIngredientRaw.ts` is also used by the local `.zs` source renderer, so downloaded and appended scripts receive the same energy-NBT normalization as NEI insertion.

### Mobile Geometry Diagnostics
- Historical icon-size lab removed from production after the variants were selected; live mobile geometry diagnostics remain.
- `frontend/src/features/icon-lab/mobileWorkspaceDiagnostics.ts`
  - Enumerates visible NEI rows and nested atlas/img/animated sprites including pointer-events:none elements, computes symbol/sprite center error and clipping-aware visibility, reports stacking-context chains, interactive overlaps, visible global overlays, and draft scroll metrics without reading sensitive browser data.

### Diagnostics Feature
- `frontend/src/features/diagnostics/TechnicalPanelShell.tsx`
  - Owns the technical panel shell, sidebar navigation, diagnostics section IDs, visible section rendering, and compact navigation (seven tools).
  - `TechnicalPanelShell.css`: compact technical workspace on phones/tablets, one independent scroll surface, collapsible grouped menu, current section title. Desktop and mobile show the same seven main tools. Mobile menu uses the same permission-filtered controls.
  - `TechnicalSubnav.tsx`: shared mobile sub-navigation retaining panels in DOM; used in access, logs, atlas management, and mod replacement. Rank policy groups collapse on mobile, save bar stays reachable. Tests: TechnicalPanelShell.test.tsx.
  - Receives active section state and rendered section content from `pages/App.tsx`; section content still lives in the page shell until later diagnostics splits.
- `frontend/src/features/diagnostics/DebugEventsList.tsx`
  - Owns technical-panel debug event list rendering and the shared debug event/category/level types used by `pages/App.tsx`.
  - Receives filtered event data and category labels from `pages/App.tsx`.
- `frontend/src/features/diagnostics/DiagnosticsLogsPanel.tsx`
  - Owns the technical-panel logs section presentation: category filters, level filters, event count, and `DebugEventsList` composition.
  - Receives debug filter state and callbacks from `pages/App.tsx`.
- `frontend/src/features/diagnostics/DiagnosticsConsolePanel.tsx`: combines overview and logs; `DiagnosticsOverviewPanel.tsx` shows health, compact recipe summary and small explicit diagnostic report. Old runtime, recipe and raw snapshot screens retired.
- `frontend/src/features/diagnostics/CatalogMaintenancePanel.tsx`: one catalog workshop with atlas, case alias and OreDict views; opens canonical six-step wipe import wizard. Atlas preview search/pagination; duplicate ZIP/generation controls removed.
- Full audit and rationale: [docs/TECHNICAL_WORKSPACE.md](../docs/TECHNICAL_WORKSPACE.md).
- `frontend/src/features/diagnostics/DiagnosticsAccessPanel.tsx`
  - Owns the technical-panel access section layout for personnel roles, whitelist, and static role permission reference.
  - Receives role-management and whitelist content from `pages/App.tsx`.
- `frontend/src/features/diagnostics/DiagnosticsModIconsPanel.tsx`
  - Owns the technical-panel mod icon archive upload/status UI and generated atlas preview grid.
  - Receives mod-icon archive actions, status, manifest data, and image URL normalization from `pages/App.tsx`; API orchestration remains in the page shell until a later diagnostics service split.
- `frontend/src/features/diagnostics/ModReplacementPanel.tsx`
  - Owns the technical-panel mod replacement UI for choosing a source mod, mapping recipe items to replacements, and embedding the NEI picker column.
  - Receives scan/replace state, item icon renderers, and callbacks from `pages/App.tsx`; scanning and persistence remain in the page shell until a later state/service split.
- `frontend/src/features/diagnostics/ItemCaseAliasPanel.tsx`
  - Owns the technical-panel item case-alias report UI: generation controls, FML log upload, manual alias form, alias table, and missing itempanel list.
  - Receives report data and persistence callbacks from `pages/App.tsx`; report API orchestration remains in the page shell until a later diagnostics service split.

### Item Catalog Feature
- `frontend/src/features/item-catalog/ItemTextureToolsPanel.tsx`
  - Owns the itempanel texture/icon cache panel presentation: mod selection, load/pause/resume/cancel controls, status text, and selected-mod progress summaries.
  - Receives texture loading state and callbacks from `pages/App.tsx`; item catalog loading and localStorage cache ownership remain in the page shell until a later item-catalog state split.

### Icon Settings Feature
- `frontend/src/features/icon-settings/iconSurfaces.ts`
  - Registry and normalization owner for all configurable icon surfaces: NEI, favorites, draft items, craft grids, outputs, draft previews, tasks, Auctions preview/lot/NEI surfaces, held item, and mobile inspection.
  - Builds shared CSS custom properties, desktop/mobile default profiles, dynamic craft-grid fitting from viewport size, and real per-surface placement variables for grid/absolute/wrapper/scale modes.
- `frontend/src/features/icon-settings/iconSurfaces.test.ts`
  - Covers centered scale placement, normal grid/wrapper flow, and placement-variable publication for the configured surface registry.
- `frontend/src/features/icon-settings/useIconViewport.ts`
  - React hook owner for viewport tracking, mobile profile selection, and icon-surface CSS variable generation.
- `frontend/src/features/icon-settings/IconSettingsPanel.tsx`
  - Admin technical-panel UI for desktop/mobile profile switching, live icon-size previews, sliders, center-mode toggles, and reset controls.
  - On phone-width viewports, `pages/App.tsx` opens this panel on the mobile icon profile so preview values match the active runtime CSS profile.
- `frontend/src/features/icon-settings/IconSettingsPanel.css`
  - Scoped presentation for icon settings cards, previews, sliders, and center-mode controls.
  - Center-mode controls wrap inside each card so the technical panel remains readable at three-column desktop widths.

### Settings Feature
- `frontend/src/features/settings/AppSettingsModal.tsx`
  - Uses AppSettingsModal.css for bounded scrolling and keeps keyboard focus inside the modal until dismissal.
  - Owns the global settings modal presentation for UI scale, NEI page size, shared craft draft mode, hotkey debug filters, and NEI favorite/filter preferences.
  - Receives state and persistence callbacks from `pages/App.tsx`; persistence still belongs to the page shell until settings state is split further.

### Auctions Feature
- `frontend/src/features/auctions/AuctionBuilder.tsx`
  - Coordinates the local auction command planner state and actions for the folder list, opened folder, opened auction lot, graph workspace, and persistent lot database. Owns ribbon state, selected folder, selected auction, command-stage state, item picking state, status bar context, persistence wiring, full-folder command generation, per-lot command-generator scoping, and extensionless command-file download modal.
  - Uses `AuctionDayFolder` state instead of a flat top-level auction array; selected-folder auctions are passed to existing command generation so `/aca` behavior remains stable.
  - Receives item catalog options and icon renderer from `pages/App.tsx`.
- `frontend/src/features/auctions/AuctionWorkspaceView.tsx`
  - Owns central Auctions view composition and routing between opened lot, global graph workspace, opened-folder contents, folder grid with the left lot database, selected-folder details, and the selected-lot quick settings panel. It receives state/actions from `AuctionBuilder.tsx` and does not own command generation or persistence.
- `frontend/src/features/auctions/useAuctionPlannerPersistence.ts`
  - Owns Auctions planner load/autosave against `/api/admin/auction-planner`, including preserving saved command profiles and the persistent lot database when remote folders are empty so deploy/reload does not overwrite modes or detached lots with defaults.
  - Normalizes older saved planner payloads so missing `baseStartPrice`, folder `state`, graph curve, and folder defaults do not break after deploys.
  - Provides immediate save for explicit lot apply actions and periodically refreshes newer server planner state when the local tab has no unsaved edits. Command generation profiles are saved in the same backend data file.
- `frontend/src/features/auctions/auctionLotItems.ts`
  - Owns lot item ordering helpers and the rule that only the first item title drives the auction name.
- `frontend/src/features/auctions/auctionLotLibrary.ts`
  - Owns the persistent Auctions lot database model helpers: deduplicating equivalent lots across folders, auto-cleaning old description-edit clones by stable lot identity while keeping the newest record, updating existing folder records by `auction.id` during edits, keeping detached records after folders are deleted, filtering/searching records, creating unattached lots, deleting database records, and copying a database lot into a target day folder.
- `frontend/src/features/auctions/useAuctionLotLibraryState.ts`
  - Owns frontend state/actions for the lot database: syncing current folder lots into `lotLibrary`, creating detached lots, deleting database records, opening the first live attached lot, and handling drag/drop from the database into a folder.
- `frontend/src/features/auctions/auctionDayFolders.ts`
  - Owns day-folder domain helpers for the frontend Auctions workspace: creating initial folders and drafts, regular/planned folder categories, copying days while clearing server IDs, applying folder defaults, summarizing folder prices/items/currencies/ID/NBT warnings, planned-folder fixed-price graph isolation, duration-unit conversion, compact duration display, and date/time helpers. Folder currency is a default for new lots; actual lot currencies can be mixed. Folder state controls auction states; lot start price belongs to the auction draft, not individual item rows; new lots default to generating `addItem` commands until the per-lot toggle is disabled.
- `frontend/src/features/auctions/AuctionRibbon.tsx`
  - Owns the Word/Excel-style ribbon shell for the Auctions workspace. Each top tab renders only its matching groups: home creation/work checks, auction day parameters with duration picker plus timezone/start/end time controls, item/lot actions, simplified command generation/download actions, graphs/prices, tools/planner, and view mode. Day deletion and the Commands tab are shown only while the folder grid is visible.
- `frontend/src/features/auctions/AuctionDurationPicker.tsx`
  - Owns the ribbon duration popover for day/hour/minute selection. It stores the planner value as minutes while presenting a compact unit-aware selector that stays synced with the end-time control.
- `frontend/src/features/auctions/auctionCommandProfile.ts`
  - Owns command-generation profile normalization, status filtering, player target handling, legacy block-profile migration, strict enabled-flag normalization for saved checkboxes, dynamic create/rename/delete modes, empty-mode-list support, per-mode grouped/per-lot command assembly, per-lot `addItem` skipping, and dropping removed command templates before preview/download.
- `frontend/src/features/auctions/auctionCommandDefinitions.ts`
  - Owns command-generation labels, built-in editable command templates, default install/existing mode presets, scope labels, compact English status labels, and grouped/per-lot order labels shared by profile normalization and the generator modal. `/give` is not a built-in template; add it as a custom command when needed.
- `frontend/src/features/auctions/AuctionCommandGeneratorModal.tsx`
  - Owns the command generation menu opened from the ribbon: selected custom mode, mode create/rename/delete actions, grouped/per-lot order toggle, colored multi-status filter chips, player/nick input, editable command templates, enabled command order, custom commands, generated preview, variable-help toggle, profile save, and direct download.
- `frontend/src/features/auctions/AuctionCommandVariablesHelp.tsx`
  - Owns the command-generator help panel listing supported template variables, their meanings, and example values.
- `frontend/src/features/auctions/AuctionDayFolderGrid.tsx`
  - Owns the central day-folder card grid. Cards select folders without opening them, accept lot-database drops, show regular blue vs planned purple categories, use a neon folder-shaped shell with distinct selected/normal states, preview one item from up to five lots, show start date, compact day/hour/minute duration, item count, price range, price mode, actual lot currency summary, folder state, missing-ID/NBT indicators, and quick open/copy actions.
- `frontend/src/features/auctions/AuctionLotLibraryPanel.tsx`
  - Owns the left-side lot database UI shown with the folder grid: collapsed/open state, 4x16 icon grid paging, search, currency-colored borders, hover detail tooltip, detached-date labels, detached lot creation, right-click deletion context menu, and drag payload creation for dropping lots into any visible folder.
- `frontend/src/features/auctions/AuctionDayContentsPanel.tsx`
  - Owns the opened folder view: breadcrumb back to the folder list, auction lot cards inside the selected folder, selected-auction switching, lot preview item, start price/step/status/server-ID metrics, add/open/copy/delete actions, and command-stage shortcuts for a specific auction.
- `frontend/src/features/auctions/AuctionDayDetailsPanel.tsx`
  - Owns the selected-folder right panel. It manages folder-level actions and fields only: open/copy/delete folder, regular/planned category, regular folder date, planned repeat settings, currency/duration/step/state, price mode, statistics, server-ID status, graph applicability, and expert-only folder metadata.
- `frontend/src/features/auctions/AuctionLotQuickPanel.tsx`
  - Owns the selected-lot quick settings panel shown beside the opened-folder lot list: lot name, description, currency, prices, duration, state, primary server ID, per-lot `Добавить предмет` command toggle, command shortcut, full-lot open action, and explicit apply/save.
- `frontend/src/features/auctions/AuctionLotWorkspace.tsx`
  - Owns the opened auction lot screen: breadcrumb, read-only lot preview, item list with quantity/order/NBT controls, simplified apply/cancel action row, auction command-control panel without state or start/end date editing, editable whole-lot start price, and NEI catalog for adding items to the current lot.
  - Its scoped CSS keeps the opened-lot NEI picker on exact square cells from `--icon-auction-nei-cell` with zero button padding; do not stretch those columns with `1fr`, or the runtime grid will drift from the icon-settings preview.
- `frontend/src/features/auctions/AuctionDownloadModal.tsx`
  - Owns the extensionless auction command-file download dialog.
- `frontend/src/features/auctions/AuctionStatusBar.tsx`
  - Owns the context status row for folder list, opened folder, and opened lot views. It shows only useful counts such as folder totals, planned/regular counts, item counts, missing IDs, and warnings.
- `frontend/src/features/auctions/AuctionPriceModePanel.tsx`
  - Owns the selected-day price-mode panel and lightweight manual price preview without loading the graph.
- `frontend/src/features/auctions/AuctionServerIdPanel.tsx`
  - Owns selected-day server-ID lifecycle messaging and missing-ID summary.
- `frontend/src/features/auctions/AuctionHelpTip.tsx`
  - Owns local hover/focus help popovers for auction-only fields and panels, including examples for local labels, server IDs, graph percentages, item prices, and staged command downloads.
- `frontend/src/features/auctions/auctionCommands.ts`
  - Owns deterministic low-level auction command/date/price helpers and legacy staged command generation for workspace panels. User-selectable per-command template assembly, status filtering, and custom command rendering live in `auctionCommandProfile.ts`.
  - Formats configured timezone values into UTC+0 `dd.MM.yyyy_HH:mm`, strips filename extensions, applies 90-day percentage curves to whole-lot start prices by calendar-day graph index, exposes shared run-price previews for the UI, uses only entered server IDs for ID-dependent commands, skips `addItem` for lots with the per-lot toggle off, and excludes NBT items from generated commands.
- `frontend/src/features/auctions/AuctionGraphPanel.tsx`
  - Also owns the wipe-start date control and approximate wipe-end window shown above the graph.
  - Owns the graph panel inside the `Графики` ribbon tab, including currency tabs, the all-currencies overlay, point context menus, opening/editing auctions from graph points, point dragging for graph day/percentage edits, same-day conflict blocking by folder category and currency, duplicating a single auction into a new folder, folder tag assignment, and selected graph series wiring across all auction folders.
- `frontend/src/features/auctions/AuctionGraphsWorkspace.tsx`
  - Owns the dedicated global graph workspace that wraps `AuctionGraphPanel` with graph-wide folder totals, regular/planned counts, missing server-ID/NBT status, and a sorted folder queue. It is the graph-tab screen owner; the selected-day details panel is not rendered in this mode.
- `frontend/src/features/auctions/auctionFolderTags.ts`
  - Owns the one-tag-per-folder color palette used by folder cards, folder details, and graph point tinting.
- `frontend/src/features/auctions/auctionGraphModel.ts`
  - Also aggregates per-point auction duration spans for graph occupancy rendering.
  - Owns graph point aggregation across day folders: regular folders produce editable graph points, planned purple folders produce static points, folder tags flow into point colors, actual lot currencies drive placement conflicts, and horizontal point movement shifts editable regular auctions by whole days while preserving local time and blocking same-category/same-currency day conflicts.
- `frontend/src/features/auctions/AuctionPriceGraph.tsx`
  - Also renders three calendar zones, date-range x-axis labels, and duration occupancy lines.
  - Owns the draggable multi-currency 90-day SVG graph, including hover date titles, right-click point opening, static planned-folder points, and pointer dragging that changes percentage vertically and day horizontally through a local preview with pointer grab-offset preservation; release commits the last visible preview state, while expensive app state and placement checks run once on pointerup.
- `frontend/src/features/auctions/AuctionRunPricePreviewList.tsx`
  - Owns the immediate price preview under the auction graph, showing each auction run/repeat date, graph multiplier, start price, and bid step using the same calculation as command generation.
- `frontend/src/features/auctions/AuctionBuilder.css`
  - Scoped presentation for the auction builder workspace shell, item picker, and warnings. The old permanent lower editor/command-preview area is not part of the current Auctions screen.
- `frontend/src/features/auctions/AuctionGraphPanel.css`
  - Scoped presentation for the graph workspace, draggable graph SVG, and run-price preview list.

### NEI and Favorites Features
- `frontend/src/features/nei/neiModUtils.ts`
  - Shared namespace normalization, Minecraft-first group ordering, display-name mapping, and normalized mod-search text used by both grouping and filtering.
- `frontend/src/features/nei/useNeiModFilter.ts`
  - Builds the complete available-mod index from the visible pre-search catalog in one pass, applies an `all`/`include` selection with Map/Set-based filtering, and persists the selection by authenticated user and active server through versioned localStorage.
  - Keeps transient empty catalogs from overwriting saved selections, preserves unknown saved IDs, and scopes bulk actions to the internal mod-search results.
- `frontend/src/features/nei/NeiModFilter.tsx` and `NeiModFilter.css`
  - Render the NEI-only searchable multi-select filter as a portal menu over the catalog, including quick reset, single-mod selection, accessible keyboard/touch controls, viewport-aware positioning, and reduced-motion support.
  - On coarse/mobile viewports the portal becomes an opaque, near-full-height standalone panel with a three-column bulk-action row, local scrollable mod list, combined selected/total count, no automatic search focus, and constrained icon grid tracks so atlas/static/fallback sprites stay centered inside the option viewport.
- `frontend/src/features/nei/useNeiModFilter.test.ts` and `NeiModFilter.test.tsx`
  - Cover indexing, selection actions, internal-search bulk actions, persistence isolation/corruption fallback, portal interactions, and quick reset behavior.
- `frontend/src/features/nei/useNeiGroups.ts` groups the visible catalog by namespace, keeps Minecraft first, and tracks separate expanded pages per mod. Search and server changes reset the groups.
- `frontend/src/features/nei/NeiModGroups.tsx` and `NeiModGroups.css` render accessible mod headers and paging controls. The normal NEI item renderer handles both grouped and search results.
- `frontend/src/features/nei/NeiIconItem.tsx`
  - Shared icon-cell component for NEI and favorite items.
  - Owns guarded touch/pen behavior: scroll movement cancels pick, short tap picks, long press opens item inspection, pen hover remains non-selecting, and touch-generated context menus are suppressed so the tooltip action button remains the mobile path to item actions.
- `frontend/src/pages/App.tsx`
  - Owns the NEI item action menu callbacks, including mobile `...` actions for opening the item recipe and viewing recipe usages.
  - Places mod filtering between visible-catalog preparation and the existing item search/grouping pipeline, while keeping favorite icon choices sourced from the unfiltered visible catalog.
- `frontend/src/features/nei-favorites/NeiFavoritesPanel.tsx`
  - Owns icon-only NEI favorite tab presentation, local browser-style tab switching, `+` tab creation, hidden `...` settings UI, and the right-click tab menu for renaming and choosing an icon from visible NEI raws; tab icons use a fixed 24px content box.
  - Receives favorite profile state and persistence callbacks from `pages/App.tsx`.

### Frontend Services and Types
- `frontend/src/utils/formatFileSize.ts`
  - Shared frontend file-size formatter used by admin/cloud/mod-icon presentation components.
- `frontend/src/services/api/`
  - Modular frontend API client with stable barrel export at `frontend/src/services/api/index.ts`.
  - `client.ts`: shared request wrapper, conflict error, active-server header injection, JSON validation, backend-unavailable messages, blob download filename parsing.
  - `recipes.ts`: parse/create/update/search/save-as recipe endpoints.
  - `settings.ts`: project settings and UI preferences endpoints.
  - `items.ts`: item resolve, custom item, and draft-template endpoints.
  - `itempanel.ts`: item catalog/atlas and itempanel upload/merge endpoints, including static `/itempanel-atlas.json` fallback.
  - `atlas.ts`: active Atlas v2 index endpoint with server-scoped no-store refresh.
  - `auth.ts`: current user, login/logout, users, roles, access-control endpoints.
  - `tasks.ts`: admin recipe task board endpoints and `RecipeTaskPayload`.
  - `favorites.ts`: NEI favorites endpoints.
  - `modIcons.ts`: mod icon archive/admin/atlas endpoints, including background generation status polling.
  - `modIconAssetCache.ts`: server/user-scoped manifest Cache Storage; atlas page bytes are not prefetched.
  - `public/atlas-cache-sw.js`: cache-first lazy interception for every legacy mod-atlas and Atlas v2 page URL.
  - `aliases.ts`: item-case alias report/manual/FML-log endpoints.
  - `zsCloud.ts`: cloud `.zs` files and backup endpoints.
  - `oredict.ts`: OreDict upload/list endpoints.
  - `modReplacement.ts`: mod replacement scan/replace endpoints.
  - `servers.ts`: server list/create/rename/delete endpoints and `ServerInfo`.
- `frontend/src/services/debugLog.ts`
  - Frontend console capture and debug event sender.
- `frontend/src/config/runtime.ts`
  - API base resolution, Vite/backend target messages, URL helpers, itempanel fallback env helper.
- `frontend/src/types/index.ts`
  - Shared frontend response/domain types: auth, recipes, resolution, item catalog, atlas, settings, layout, desktop/mobile icon surface settings, tasks, favorites, users, cloud files, aliases, OreDict.
- `frontend/src/services/modIconAssetCache.ts`
  - Stores the mod atlas manifest in server/user-scoped browser Cache Storage; page bytes are intentionally left to the lazy atlas-page service worker.
- `frontend/src/services/modIconAssetCache.test.ts`
  - Verifies that x32/x256 pages are not read or downloaded while restoring/refreshing the manifest.
- `frontend/src/i18n.ts`
  - UI translation tree and helper getters.
- `frontend/src/styles.css`
  - Global app styling, including CSS-variable-driven craft-grid, output, favorites, draft, task, and held-item icon sizing.
  - Craft output atlas sprites keep their 32px tile and use output scale variables so phone output icons match the icon-settings preview instead of being cropped.
- `frontend/src/styles/icon-placement.css`
  - Final shared placement layer loaded after the legacy surface styles. It applies the configured center mode consistently to NEI, favorites, drafts, recipe/CubixCraft grids, outputs, tasks, held items, and Auctions icon slots; the viewport-fixed `.held-item-cursor` remains outside the flow-positioned surface group.
- `frontend/src/styles/icon-placement.test.ts`
  - Regression check that the shared flow-positioned icon selector cannot override the held-item cursor's fixed positioning.
- `frontend/src/pages/App.tsx`
  - Builds the shared Atlas lookup with the backend ZIP-registry readiness calculation scoped inside the memo callback so repeated NEI clicks cannot hit a production minifier TDZ binding.
- `frontend/src/styles/nei.css`
  - CSS-variable-driven NEI/favorites icon-cell sizing, favorite browser tabs, hidden favorite settings menu, compact mobile item action menu, and mobile item-inspection presentation.
- `frontend/src/styles/mobile.css`
  - Phone/tablet presentation layer for the main workspace, recipe builder, CSS-variable-driven craft grid/output sizing, compact NEI tabs/search, touch held-item bar, and modal sizing.
  - The recipe editor mobile shell uses dynamic/small viewport units, safe-area-aware header/navigation, scoped scroll locking, and a visual-viewport height variable without changing other app pages.
  - Narrow phone rules must not clamp 9x9 craft/output icon settings behind the profile values; the settings preview and runtime board should use the same CSS variables.
- `frontend/src/styles/mobile-craft-icons.css`
  - Touch-only craft-board icon centering rules loaded after `mobile.css`; explicitly centers recipe-builder grid/output icons with absolute 50% positioning plus translate/scale so Android Chrome does not place transformed atlas sprites in a slot corner.
- `frontend/src/styles/mobile-shell.css`
  - Phone app drawer presentation layer for global navigation, server switching, settings, logout, and contextual editor tools.
- `frontend/src/features/recipe-editor/mobile/MobileCraftsWorkspace.css`
  - Scoped one-screen editor layout, compact recipe toolbar, local craft-grid scrolling, exclusive full-height page layout, NEI/favorites/draft overflow behavior, and mobile icon-surface toolbar placement.

### Frontend Tests
- `frontend/src/App.test.tsx`: large application workflow coverage.
- `frontend/src/App.test.tsx`: includes a regression check for repeated NEI clicks and double-click output selection keeping the editor mounted.
- `frontend/src/features/nei/NeiIconItem.tsx`: covered through App NEI/favorites interaction tests.
- `frontend/src/features/nei-favorites/NeiFavoritesPanel.tsx`: covered through App favorite-tab and hidden-settings tests.
- `frontend/src/features/mobile-shell/MobileAppMenu.test.tsx`: mobile app drawer behavior.
- `frontend/src/features/recipe-editor/MobileRecipeWorkspace.test.tsx`: mobile recipe workspace shell behavior.
- `frontend/src/features/recipe-editor/mobile/MobileCraftsWorkspace.test.tsx`: mobile full-height pages, navigation state, same-tab idempotency, automatic selection/release, scroll restoration and legacy preference isolation. `MobileCraftsViewport.test.tsx` checks ten phone/tablet/desktop routing and viewport cases.
- `frontend/src/features/icons/ItemSprite.test.tsx`: shared atlas/static/fallback renderer branches.
- `frontend/src/services/atlas/spriteGeometry.test.ts`: normalized source-rectangle, aspect-ratio, bounds, alpha, and DPR geometry invariants.
- `frontend/src/features/recipe-editor/recipeMatrix.test.ts`: recipe matrix helper behavior.
- `frontend/src/app/workspaceNavigation.test.ts`: app-shell workspace tab map, labels, and permission filtering.
- Global settings modal behavior is covered through `frontend/src/App.test.tsx`.
- Technical panel shell/sidebar behavior is covered through `frontend/src/App.test.tsx`.
- Debug event list behavior is covered through `frontend/src/App.test.tsx`.
- Diagnostics logs panel behavior is covered through `frontend/src/App.test.tsx`.
- Diagnostics runtime panel behavior is covered through `frontend/src/App.test.tsx`.
- Diagnostics overview panel behavior is covered through `frontend/src/App.test.tsx`.
- Diagnostics recipe panel behavior is covered through `frontend/src/App.test.tsx`.
- Diagnostics access panel behavior is covered through `frontend/src/App.test.tsx`.
- Mod replacement technical-panel behavior is covered through `frontend/src/App.test.tsx`.
- Item case-alias technical-panel behavior is covered through `frontend/src/App.test.tsx`.
- Auction command generation is covered by `frontend/src/features/auctions/auctionCommands.test.ts`.
- Auction day-folder creation/copy/defaults/summary/server-ID status are covered by `frontend/src/features/auctions/auctionDayFolders.test.ts`.
- Auction lot first-item naming and item ordering helpers are covered by `frontend/src/features/auctions/auctionLotItems.test.ts`.
- Auction graph point aggregation, tags, day movement, same-day conflict blocking, and graph duplication are covered by `frontend/src/features/auctions/auctionGraphModel.test.ts`.
- Auction graph point folder-count labels, point-menu folder grouping, and graph-workspace summary helpers are covered by `frontend/src/features/auctions/auctionGraphUi.test.ts`.
- Auction planner backend persistence is covered by `backend/app/tests/test_auction_planner_store.py`.
- Auction workspace navigation and composition are covered by `frontend/src/app/workspaceNavigation.test.ts`; app integration is covered by `frontend/src/App.test.tsx`.
- Icon settings technical-panel entry is covered by `frontend/src/App.test.tsx`.
- `frontend/src/services/api.test.ts`: API helper behavior.
- `frontend/src/components/AnimatedIcon.test.tsx`: animated icon behavior.

## Frontend API Client Mapping
- `parseText` -> `POST /api/parse`
- `createRecipeTemplate` -> `POST /api/recipes/create`
- `updateRecipe` -> `PUT /api/recipes/{recipe_uid}`
- `searchRecipesByOutput` -> `POST /api/recipes/search`
- `searchRecipesUsingItem` -> `POST /api/recipes/uses`
- `searchRecipesByOutputs` -> `POST /api/recipes/search-batch`
- `saveRecipeAs` -> `POST /api/recipes/save-as`
- `getProjectSettings` -> `GET /api/settings/project`
- `updateProjectSettings` -> `PUT /api/settings/project`
- `updateProjectUiPreferences` -> `PUT /api/settings/project/ui`
- `resolveItemRaw` -> `POST /api/items/resolve`
- `listCustomItems` -> `GET /api/items/custom`
- `saveCustomItem` -> `POST /api/items/custom`
- `deleteCustomItem` -> `DELETE /api/items/custom/{item_id}`
- `listRecipeDraftTemplates` -> `GET /api/recipe-drafts/templates`
- Draft alternatives GET/PATCH by template ID (owner-only mutation, revision), POST `/api/recipe-drafts/templates/export` with exact selected template revisions; shared backend source generation for download and cloud.
- `saveRecipeDraftTemplate` -> `POST /api/recipe-drafts/templates`
- `deleteRecipeDraftTemplate` -> `DELETE /api/recipe-drafts/templates/{draft_id}`
- `getItemPanelAtlas` -> `GET /api/itempanel/atlas`, fallback `/itempanel-atlas.json`
- `getItemCatalog` -> `GET /api/itempanel/catalog`
- `getItemCatalogVersion` -> `GET /api/itempanel/catalog/version`
- `bootstrapCache` -> browser-local user/server bootstrap snapshots for NEI favorites and the full item catalog; backend remains authoritative and refreshes them in the background.
- `uploadItemPanelCsv` -> `POST /api/admin/itempanel/csv`
- `uploadItemPanelJson` -> `POST /api/admin/itempanel/json`
- `mergeItemPanelFiles` -> `POST /api/admin/itempanel/merge`
- `getItemPanelMergedCsvUrl` -> `GET /api/admin/itempanel/merged`
- `getCurrentUser` -> `GET /api/auth/me`
- `getGoogleLoginUrl` -> `GET /api/auth/google/start`
- `logoutCurrentUser` -> `POST /api/auth/logout`
- `listUsers` -> `GET /api/admin/users`
- `updateUserRole` -> `PATCH /api/admin/users/{user_id}/role`
- `getAccessControlSettings` -> `GET /api/admin/access`
- `updateAccessControlSettings` -> `PUT /api/admin/access`
- `listRecipeTasks` -> `GET /api/admin/tasks`
- `createRecipeTask` -> `POST /api/admin/tasks`
- `updateRecipeTask` -> `PATCH /api/admin/tasks/{task_id}`
- `reorderRecipeTasks` -> `PUT /api/admin/tasks/order`
- `updateRecipeTaskBoardMode` -> `PUT /api/admin/tasks/board`
- `deleteRecipeTask` -> `DELETE /api/admin/tasks/{task_id}`
- `getAuctionPlannerState` -> `GET /api/admin/auction-planner`
- `saveAuctionPlannerState` -> `PUT /api/admin/auction-planner`
- `getNeiFavorites` -> `GET /api/nei/favorites`
- `saveNeiFavorites` -> `PUT /api/nei/favorites`
- `getModIconAdminStatus` -> `GET /api/admin/mod-icons`
- `getModIconAtlasManifest` -> `GET /api/mod-icons/atlas`
- `uploadModIconArchive` -> `POST /api/admin/mod-icons/archive`
- `getModIconArchiveDownloadUrl` -> `GET /api/admin/mod-icons/archive`
- `deleteModIconArchive` -> `DELETE /api/admin/mod-icons/archive`
- `cleanModIconArchive` -> `POST /api/admin/mod-icons/archive/clean`
- `generateModIconAtlases` -> `POST /api/admin/mod-icons/generate`, then polls `GET /api/admin/mod-icons/generate/status` until the ZIP atlas is ready.
- `getItemCaseAliasReport` -> `GET /api/item-case-aliases`
- `generateItemCaseAliasReport` -> `POST /api/admin/item-case-aliases/generate`
- `saveManualItemCaseAlias` -> `POST /api/admin/item-case-aliases/manual`
- `uploadItemCaseAliasFmlLog` -> `POST /api/admin/item-case-aliases/fml-log`
- `listZsCloudFiles` -> `GET /api/admin/zs-cloud/files`
- `downloadZsCloudFile` -> `GET /api/admin/zs-cloud/files/download`
- `uploadZsCloudFile` -> `POST /api/admin/zs-cloud/files/upload`
- `deleteZsCloudFile` -> `DELETE /api/admin/zs-cloud/files`
- `renameZsCloudFile` -> `PATCH /api/admin/zs-cloud/files/rename`
- `listZsCloudBackups` -> `GET /api/admin/zs-cloud/backups`
- `downloadZsCloudBackup` -> `GET /api/admin/zs-cloud/backups/{backup_id}/download`
- `uploadOreDictFile` -> `POST /api/admin/oredict/upload`
- `getOreDictGroups` -> `GET /api/api/oredict/groups`
- `scanModReplacement` -> `GET /api/admin/mod-replacement/scan`
- `replaceModItems` -> `POST /api/admin/mod-replacement/replace`
- `listServers` -> `GET /api/servers`
- `createServer` -> `POST /api/servers`
- `renameServer` -> `PUT /api/servers/{server_id}`
- `deleteServer` -> `DELETE /api/servers/{server_id}`

## Feature Branches

### Recipe Parse, Edit, Search, Save
- Backend files: `api/routes.py`, `api/schemas.py`, `domain/models.py`, `parsers/recipe_parser.py`, `services/recipe_service.py`, `storage/zs_storage.py`.
- Frontend files: `pages/App.tsx`, `features/recipe-editor/recipeMatrix.ts`, `components/RecipeGrid.tsx`, `components/NbtTreeEditor.tsx`, `services/api/*`, `types/index.ts`.
- APIs: `/parse`, `/recipes/create`, `/recipes/search`, `/recipes/uses`, `/recipes/search-batch`, `/recipes/{recipe_uid}`, `/recipes/save-as`, `/zs/files`, `/zs/files/create`.
- Hypercube recipe payloads use `recipe_type/templateType='hypercube'`, a flattened 18×3 `matrix`, and integer `cube_parameter` (0 means server config) and `cube_rotatable` (default false); export rehydrates six 3×3 face matrices.
- Tests: `test_parser.py`, `test_storage.py`, `test_api_routes.py`, `App.test.tsx`, `recipeMatrix.test.ts`.
- Script safety tests: `backend/app/tests/test_recipe_service.py` and `frontend/src/features/recipe-editor/recipeIngredientRaw.test.ts`.

### Itempanel, NEI, NBT Catalog
- Backend files: `items/item_catalog.py`, `items/itempanel_merge.py`, `indexer/itempanel_icon_catalog.py`, `indexer/itempanel_atlas_builder.py`, `indexer/itempanel_atlas_cache.py`, `services/server_manager.py`, `api/routes.py`.
- Frontend files: `pages/App.tsx`, `features/item-catalog/ItemTextureToolsPanel.tsx`, `features/nei/NeiIconItem.tsx`, `features/nei-favorites/NeiFavoritesPanel.tsx`, `services/api/*`, `services/itemAssetCache.ts`, `services/itemAssetCache.test.ts`, `components/ItemTooltipLayer.tsx`, `components/ItemTooltipLayer.test.tsx`, `components/RecipeGrid.tsx`, `types/index.ts`, `styles/nei.css`, `frontend/public/itempanel.csv`, `frontend/public/itempanel-atlas.json`.
- Data files: root/server `itempanel.csv`, `itempanel.json`, `itempanel_merged.csv`, `itempanel_icons/`, `itempanel_atlas_cache/`, `oredict.txt`.
- APIs: `/itempanel/catalog`, `/itempanel/atlas`, `/itempanel/atlas.png`, `/admin/itempanel/csv`, `/admin/itempanel/json`, `/admin/itempanel/merge`, `/admin/itempanel/merged`.
- Important rule: real NBT comes from `nbt_raw` / `.withTag(...)`, not CSV `Has NBT=true` alone.
- Important frontend rule: build `itemPanelEntryByRaw` before any `resolveCellTitle` memo can run; NBT draft titles use the exact raw lookup during editor transitions.
- Important frontend rule: full itempanel NBT remains available for NEI display and the NBT editor, while recipe insertion strips mutable energy fields and uses wildcard metadata (for example `<IC2:itemBatCrystal:*>`).
- Important script rule: both the frontend source renderer and backend `RecipeService` must strip live energy NBT before any `.zs` output is downloaded or persisted; non-energy NBT remains unchanged.
- Important frontend rule: icon loading may rerender `pages/App.tsx`; texture-mod selection synchronization must preserve the existing state object when values are unchanged, and `ItemTooltipLayer` must avoid publishing identical positions.

### Icon Indexing and Resolver
- Backend files: `indexer/asset_index.py`, `indexer/itempanel_icon_catalog.py`, `indexer/itempanel_atlas_builder.py`, `indexer/itempanel_atlas_cache.py`, `resolver/item_resolver.py`, `services/mod_icon_atlas_service.py`, `api/routes.py`.
- Frontend files: `pages/App.tsx`, `features/diagnostics/DiagnosticsModIconsPanel.tsx`, `components/AnimatedIcon.tsx`, `components/RecipeGrid.tsx`, `services/api/*`.
- Data files: `mods_json/*.json`, `itempanel_icons/`, mod icon ZIP archives, generated atlases.
- APIs: `/index/scan`, `/index/status/{scan_id}`, `/items/resolve`, `/icons/{icon_asset_id:path}`, `/admin/mod-icons*`, `/mod-icons/atlas`, `/mod-icons/atlases/{filename}`.
- Tests: `test_resolver.py`, `test_asset_index_performance.py`, `test_itempanel_icon_catalog.py`, `test_mod_icon_atlas_service.py`, `test_mods_json_manifests.py`.

### Multi-Server Isolation
- Backend files: `services/server_manager.py`, `api/routes.py`, `config/project_config.py`.
- Frontend files: `main.tsx`, `auth/ServerSelect.tsx`, `pages/App.tsx`, `services/api/*`, `types/index.ts`.
- Data files: `.cubixrecipes_admin/servers.json`, `.cubixrecipes_admin/servers/{server_id}/...`, runtime `servers/{server_id}/...`.
- APIs: `/servers`, server-aware regular API via `X-Server-Id` and query fallback.
- Tests: `test_server_manager.py`, `test_api_routes.py`, `App.test.tsx`.

### Auth, Roles, Whitelist
- Backend files: `auth/database.py`, `auth/service.py`, `auth/permissions.py`, `auth/access_control.py`, `api/routes.py`.
- Frontend files: `auth/AuthGate.tsx`, `auth/permissions.ts`, `pages/App.tsx`, `services/api/*`.
- SQL tables: `users`, `custom_items`.
- APIs: `/auth/me`, `/auth/google/start`, `/auth/google/callback`, `/auth/logout`, `/admin/users`, `/admin/access`.
- Tests: `test_auth_permissions.py`, `test_api_routes.py`.

### Admin Tasks
- Backend files: `storage/recipe_tasks.py`, `api/routes.py`, `api/schemas.py`.
- Frontend files: `features/tasks/RecipeTasksBoard.tsx`, `features/tasks/taskDefaults.ts`, `pages/App.tsx`, `services/api/*`, `types/index.ts`.
- Data files: `.cubixrecipes_admin/servers/{server_id}/recipe_tasks.json`.
- APIs: `/admin/tasks`, `/admin/tasks/{task_id}`, `/admin/tasks/order`, `/admin/tasks/board`.

### Draft Templates and Custom Items
- Backend files: `storage/recipe_drafts.py`, `storage/recipe_draft_preferences.py`, `items/custom_items.py`, `api/routes.py`, `api/schemas.py`.
- Frontend files: `pages/App.tsx`, `features/drafts/DraftsWorkspace.tsx`, `components/NbtTreeEditor.tsx`, `services/api/*`, `types/index.ts`.
- `features/drafts/DraftsWorkspace.tsx` owns the compact draft item grid, source badges/filter/grouping, shared-region rendering, primary-recipe ★ state, editable recipe preview, recipe pagination, Ctrl/⌘ multi-selection, and the batch cloud-export selection UI; source-filtered batch selection cannot export a different origin; `features/drafts/useDraftsWorkspaceState.ts` owns state shared by the separated draft regions; `pages/App.tsx` owns data loading, exact NBT lookup, preference autosave, and cloud upload orchestration.
- Data files: `recipe_draft_templates.json`, `recipe_draft_preferences.json`, `custom_items/`.
- APIs: `/recipe-drafts/templates`, `/recipe-drafts/preferences`, `/items/custom`.

### ZS Cloud and Backups
- Backend files: `storage/zs_storage.py`, `storage/zs_cloud.py`, `api/routes.py`.
- Frontend files: `pages/App.tsx`, `services/api/*`, `types/index.ts`.
- Data files: configured `scripts_dir`, `.cubixrecipes_admin/servers/{server_id}/secret_zs_backups/`.
- APIs: `/admin/zs-cloud/files*`, `/admin/zs-cloud/backups*`, `/recipes/save-as`.

### OreDict and Mod Replacement
- Backend files: `items/oredict_parser.py`, `api/routes.py`, `services/item_case_alias_service.py`.
- Frontend files: `pages/App.tsx`, `services/api/*`, `types/index.ts`.
- Data files: `oredict.txt`, uploaded cloud `.zs`, FML logs, alias report files.
- APIs: `/admin/oredict/upload`, `/api/oredict/groups`, `/api/oredict/item/{item_key:path}`, `/admin/mod-replacement/scan`, `/admin/mod-replacement/replace`, `/item-case-aliases`, `/admin/item-case-aliases/*`.

### Debug and Logging
- Backend files: `debug/models.py`, `debug/debug_service.py`, `debug/log_service.py`, `api/routes.py`.
- Frontend files: `services/debugLog.ts`, `pages/App.tsx`.
- APIs: `/debug/config`, `/debug/recipes`, `/debug/assets`, `/debug/resolver`, `/debug/parse`, `/debug/summary`, `/debug/log*`, `/debug/clear`.

### Admin Desktop Shell
- Root files: `admin_panel.py`, `start-dev.py`, `CubixRecipes_Admin.spec`.
- Responsibilities: start/stop backend/frontend, display consoles/status, rebuild itempanel atlas, package admin executable.
- Related script: `backend/scripts/generate_itempanel_atlas.py`.

## Dependency Graph

### Backend Import Direction
- `api/routes.py` -> schemas, auth, config, debug, domain, indexer, items, parser, resolver, services, storage.
- `services/server_manager.py` -> config, storage, indexer, items, resolver, drafts/tasks/favorites/custom items, aliases, backups, mod icons.
- `services/recipe_service.py` -> domain, parser, storage.
- `storage/zs_storage.py` -> domain, parser.
- `parsers/recipe_parser.py` -> domain.
- `items/item_catalog.py` -> domain, itempanel icon catalog, itempanel merge, oredict parser.
- `resolver/item_resolver.py` -> domain, asset index, itempanel icon catalog.
- `debug/debug_service.py` -> config, debug models, domain.
- `auth/service.py` -> auth database, auth permissions.
- `auth/access_control.py` -> auth permissions.
- `storage/recipe_tasks.py`, `storage/recipe_drafts.py`, `storage/recipe_draft_preferences.py`, `storage/nei_favorites.py`, `items/custom_items.py` -> auth permissions.

### Frontend Import Direction
- `main.tsx` -> `pages/App`, auth gate, server select, debug log, types.
- `pages/App.tsx` -> shared components, tasks feature, runtime config, i18n, API client, debug log, auth permissions, types.
- `pages/App.tsx` -> `features/recipe-editor/recipeMatrix` for recipe matrix source-shaping helpers.
- `features/recipe-editor/CraftsWorkspace.tsx` -> `features/recipe-editor/mobile/MobileCraftsWorkspace.tsx` and `useMobileViewport.ts` only for the mobile branch; the desktop column tree remains local to `CraftsWorkspace`.
- `features/recipe-editor/mobile/MobileCraftsWorkspace.tsx` -> `MobileCraftsNavigation.tsx`, `MobileCraftsPage.tsx`, `useMobilePageScroll.ts`, and the existing rendered App panels; it does not own recipe, NEI, favorites, or draft business logic.
- `pages/App.tsx` -> `services/itemAssetCache.ts` for persistent server/user-scoped itempanel atlas snapshots and `services/bootstrapCache.ts` for early NEI favorites/catalog restoration.
- `pages/App.tsx` -> `services/modIconAssetCache.ts` for persistent server/user-scoped mod-atlas manifest loading; `main.tsx` registers `public/atlas-cache-sw.js` for lazy page caching.
- `main.tsx` -> `styles.css`, `styles/nei.css`, `styles/mobile.css`, `styles/mobile-craft-icons.css`, `styles/mobile-shell.css`.
- `features/tasks/RecipeTasksBoard.tsx` -> `Panel`, API client, types, task defaults.
- `services/api/index.ts` -> API domain modules.
- `services/api/client.ts` -> runtime config, debug log.
- `services/api/*` domain modules -> `services/api/client.ts`, shared frontend types where needed.
- `components/RecipeGrid.tsx` -> `features/icons/ItemSprite`, `services/atlas/spriteGeometry`, types.
- `features/icons/ItemSprite.tsx` -> `components/AnimatedIcon`.
- `features/icon-lab/mobileWorkspaceDiagnostics.ts` -> live mobile workspace DOM geometry diagnostics.
- `components/TabNav.tsx` -> types.
- `auth/AuthGate.tsx` -> API client, types.
- `auth/ServerSelect.tsx` -> API client, types.

## Known Structural Risks
- `backend/app/api/routes.py` is a large orchestration file and is the Stage 4 modularization target.
- `frontend/src/pages/App.tsx` is very large and is the Stage 5 modularization target.
- Normal application files should stay under the 500-line hard limit from `AGENTS.md`; existing oversized files are technical debt and should not receive new feature logic without extracting the touched concern. Mobile presentation now belongs in `frontend/src/styles/mobile.css` rather than growing `frontend/src/styles.css`.
- Current file-size guard hotspots also include `frontend/src/App.test.tsx`, `frontend/src/styles.css`, `frontend/src/features/tasks/RecipeTasksBoard.tsx`, `backend/app/tests/test_api_routes.py`, `start-dev.py`, and `admin_panel.py`.
- Static frontend itempanel files and localStorage can mask backend itempanel uploads; check loader/cache path before changing catalog behavior.
- Full backend pytest may be blocked in this environment when dependencies such as `pytest` or `fastapi` are missing; prefer focused tests for touched modules plus frontend test/build when relevant.
- `recipe_db_path` exists in config validation but is currently marked unused by backend.

### Cubix Hypercube
- Editor `CubeGrid.tsx` provides line, true cross-shaped net (back/left/front/right, top/bottom attached to front), and interactive 3D views with shared six face indices. `Cube3DPreview.tsx` distinguishes editing from rotation: short left click edits, held left-button drag rotates after movement threshold and suppresses ingredient clicks; touch follows the same gesture. Right click a filled cell opens the existing quantity/alternatives dialog with the first count focused; Ctrl+right click retains the custom item editor. Mode changes never mutate the recipe matrix. Main `App.tsx` owns the current cube view preference and passes it through `WorkbenchGrid`; view, craft type, binding and grid counts live only inside the craft-board settings menu. Other independent grids retain local view controls. `Cube3DPreview.test.tsx` covers editing/drop mapping, mode switches and isolated rotation.
- Recipe type `hypercube` uses 18 rows of 3 cells internally. Row offsets 0, 3, 6, 9, 12, 15 correspond to front, back, left, right, top, bottom. Preserve all empty slots and the numeric `cube_parameter` (0 means server config) and `cube_rotatable` (default false).
- `frontend/src/components/Cube3DPreview.tsx` is the interactive mobile 3D recipe editor (CSS transforms in `CubeGrid.css`); real 3×3 recipe grids cover the complete faces; pointer rotation writes compositor CSS per animation frame without React rerenders and never changes recipe slots or the server rotation flag. The optional all-faces mode replaces the cube rather than duplicating it. Rotation ignores only controls inside the cube scene, not its containing mobile dialog; compact read-only previews use the same gesture handling.
- When the private 3D NEI source is enabled, `Cube3DPreview` loads exact model identities lazily for visible cube cards. `public/nei3d-viewer/asset-loader.js` is shared with the single-item viewer; `cube-overlay.js` uses one off-screen WebGL context, transparent depth-tested miniatures with volumetric bases aligned to the face plane (flat sprites face-on), synchronized to the actual CSS face transforms, and legacy sprites for unknown/failed/budget-limited models. The companion `cube-count-overlay.js` projects existing DOM quantity/alternative badges above the models, avoids collisions, suppresses rear faces, forwards editable controls to the exact original cell, and restores the original DOM badges on disposal or WebGL loss. Pointer/quantity/recipe logic remains in the DOM.
- `frontend/src/components/WorkbenchGrid.tsx` selects RecipeGrid or CubeGrid. Recipe matrix sizing and local script serialization live in `frontend/src/features/recipe-editor/`. Stack sizes are trailing multipliers outside NBT.
- Backend parser and recipe service convert the internal layout to/from six nested matrices in `mods.cubixhypercube.CubeWorkbench.addRecipe`. API schema and routes preserve craft ticks and rotatable for create/update/save-as; sparse imported faces are padded, and alternative ingredient expressions and supported modifiers retain their raw script form.

### CubixCraft in the shared recipe editor
- `cubixcraft_shaped` is distinct from Avaritia's 9×9 extreme recipe: `mods.cubixcraft.Astral.addRecipe(group, output, matrix)`. It preserves item quantities, the string recipe group, and preferred marker.
- Shared editor: `frontend/src/pages/App.tsx`, `features/recipe-editor/recipeMatrix.ts`, `serializeEditorRecipe.ts`, `services/api/recipes.ts`, and `components/RecipeGrid.tsx`; use existing NEI/atlas and normal drafts/history.
- Parser/service/storage/API carry `recipe_group` and preferred without treating CubixCraft as Avaritia. The legacy workspace is not mounted. `UnifiedCubixVariants.tsx` uses the common NEI and the safe inactive-draft endpoint, with explicit import, activation, deletion, and publication. The separate `cubixcraft_variants.json` active/draft inventory must not be overwritten by ordinary script editing.

### Browse recipes
- `GET /api/recipes/browse` reads `ZsStorage.list_recipes()`, filters station and case-insensitive output namespace (`mod_id`), returns compact metadata, search-scoped category/mod counts and stable pagination. The existing detail endpoint resolves only the opened recipe. Inventory 2×2 is estimated from supported ordinary recipe geometry/count; crafting includes the inventory subset.
- `RecipeCatalog.tsx` in the shared editor uses the endpoint and guards stale responses, asks before replacing unsaved work, and loads the original recipe by ID.

### Minimum item prices
- Backend price storage/API: `backend/app/services/item_price_store.py`, `backend/app/api/item_prices.py`, and server registration in `backend/app/main.py`; rules are server-scoped under the server's persistent admin data on the Railway mount; writes outside that mount fail closed. Rules use highest flag specificity (`META`/`NBT`) without guessing equal-specificity conflicts.
- Frontend import/admin UI: `frontend/src/features/item-prices/ItemPricesPanel.tsx` and `ItemPricesPanel.css`, exposed as the `Минимальные цены` subsection of the Technical panel in `pages/App.tsx`. Local JSON validation precedes preview; merge and replace imports use revision checks and explicit confirmation for destructive replacement.
- Manual pending price changes: `backend/app/services/manual_item_prices.py`, `api/manual_item_prices.py`, `frontend/src/features/item-prices/ManualItemPriceDialog.tsx` and `services/api/manualItemPrices.ts`. Manual rules live separately on the persistent per-server volume, exact-key merge overrides imported rule for local calculations. MCP lists pending deltas only; no game writes.
- Derived estimates: `backend/app/services/derived_recipe_prices.py` (recursive cheapest complete route, quantities, alternative/ore variants, X, path-dependent cycle guard), `derived_price_cache.py` (per-server recipe-content and price revisions), `api/derived_item_prices.py`. Frontend `derivedPrices.ts`, `useRecipePriceEstimates.ts` preload a revision-matched index; no request per tooltip.
- `frontend/src/features/nei/NeiContextMenu.tsx`: compact nested menu with desktop flyouts (flip/clamp), keyboard and touch navigation. App supplies actions, including manual minimum price edit.
- Frontend matcher/tooltip: `frontend/src/features/item-prices/itemPrices.ts` indexes exact registry/meta/NBT rules and returns exact, ambiguous, uncertain, or absent matches. `pages/App.tsx` adds conservative tooltip lines (`куб за 64 шт` and per-item minimum); unknown/ambiguous rules never display a fabricated zero or price. `services/api/itemPrices.ts` owns minimum-price API calls and `services/api/client.ts` redacts full price payloads from verbose debug logs.
- `frontend/src/features/item-prices/recipeCost.ts` and `RecipeCostStrip.tsx` provide live direct ingredient minimum-cost totals from the selected server’s price index (quantity, alternatives, X for unknown); compact strip with optional details. No recipe mutation.

### Recipe tasks redesign
- `frontend/src/features/tasks/RecipeTasksBoard.tsx` now supports ordinary tasks without an item, optional `emoji`, `parentId`, recursive subtasks (up to 10 levels in the selector), checklist groups/items, full breadcrumb navigation, search, assignee and priority filtering, mobile status tabs, compact cards, progress/overdue indicators, quick status select, recipe-open, and guarded deletion of parents with children.
- `frontend/src/features/tasks/RecipeTasksBoard.css` contains the responsive task-board/editor styling. The editor uses a drawer presentation, full width on mobile, and keeps card actions inside the expanded details view to avoid bloated cards.
- `frontend/src/types/index.ts` defines `RecipeTaskChecklistItem` and `RecipeTaskChecklistGroup`; `frontend/src/services/api/tasks.ts` carries `emoji`, `parentId`, `checklistGroups`, and optional `expectedUpdatedAt` for stale-edit protection. Backend validation remains authoritative for cycle/depth/missing-parent checks.

- Draft sidebar layout: `frontend/src/styles.css` uses panel-width container queries for search, grouping, pagination and batch export; the mobile page retains the same explicit rows.

- Bundled resource palette fallback: `backend/scripts/build_bundled_icon_palettes.py` deterministically measures `frontend/public/itempanel-atlas.{json,png}` into a bounded compressed backend asset; backend-only Railway uses the same displayed fallback art when the live primary atlas has no entries.
- Visible-face sprite evidence: `resource_icon_faces.py` fits a bounded isometric alpha silhouette and samples interiors of the estimated top and two screen-facing planes. `resource_icon_semantics.py` records only reliable measured candidates; `resource_icon_enrichment.py` cache v6 recomputes asynchronously and `build_bundled_icon_palettes.py` compact schema 3 persists summaries without image bytes. `recipe_face_color_review.py` maps exact or same-meta displayed variants to advisory HyperCube top/side overlap in MCP rules/review, preserves unknown back/bottom and unmapped physical orientation; strong chromatic upper/lower region fallback only for independently known cubic output, never claimed as actual planes; does not change saves, quantities, costs or progression.

- `frontend/src/features/diagnostics/modIconCoverage.ts` compares current catalog namespaces with generated ZIP atlas entries, showing missing mods and unique item/meta counts without conflating bundled fallback art or missing catalog/loading state.

- `frontend/src/features/item-database/ResourceAnnotationDialog.tsx` displays current effective semantic fields and read-only visual/recipe/mod context; explicit pin/reset and partial revision-pinned PATCH preserve untouched automatic data.

- `backend/app/services/resource_research.py` validates a compressed source-attributed HiTech PC research layer built by `backend/scripts/build_resource_research.py`; exact registry/meta and documented common NBT function only. Source-backed purpose and labels participate in the existing index; manual overrides remain authoritative. `global.research` carries evidence URLs and scope; coverage tracks matched variants.

- `recipe_purpose_evidence` supplies concise positive recipe examples only when research is absent and inferred purpose is unknown/generic; coverage `recipe_description` is separate from public-source research.

- Recipe design guidance: `recipe_design_geometry.py` defines station dimensions, six face zoning, conceptual internal layout, symmetry and role adjacency; `recipe_design_economy.py` checks only curated tier identities against effective local minimums. `recipe_design.py` pulls exact resource semantics and exposes advisory read-only MCP rules/review; authoring remains draft-only.
- Generated draft policy: `recipe_generation_policy.py` recommends stations from exact resource semantics and the legacy NEI ID heuristic (not runtime shape proof), diagnoses 50–54/54 HyperCube occupancy, and validates explicit functional face-center openings or justified side-edge vents. `get_recipe_design_rules` / `review_recipe_design` expose the policy; MCP `create_draft` defaults generated, `update_draft` defaults preserve but opt-in generated enforces density. Manual/imported grid editing, normal syntax validation and export remain lossless.
- Generated dependency guard: `recipe_dependency_graph.py` reuses exact progression route decoding and caches observed script/native graphs by catalogue + content-keyed recipe index + current snapshot detail revision, resolves per-account draft overlay; `recipe_dependency_policy.py` finds reverse BFS proof paths and differentiates mandatory/optional/opaque routes. MCP design review accepts owned existing_draft_id for replacement. `RecipeDraftTemplateStore` validates fresh owned draft overlay under its existing cross-process write lock on generated create/update; manual/preserve/normal syntax/legacy scripts unaffected. No complete game-coverage claim.

- Resource progression: `progression_graph.py` compiles all exact indexed scripts and available current server observation details in bulk (unknown leaf/cycle/alternatives explicit); `progression_mod_evidence.py` contains documented landmarks; `resource_progression.py` pure seven-stage estimate. `resource_progression_index.py` projects all active NEI variants to revision-keyed per-server persistent gzip snapshot. Profiles expose evidence, search filters stage 0..7, MCP design review checks optional target stage. Unknown is not a fabricated stage; estimate confidence is not a validated game unlock.

- Variant progression expansion: separate source-backed `progression_variants_{network,breeding,building,tools,custom}.py` family evidence supplements exact landmarks before classification; ranges describe typical use/dependencies, not verified per-NBT unlocks. Snapshot algorithm version 2 refreshes previous projection, manual price proposals remain distinguished from installed game floors. MCP list_recipes/find_uncatalogued_crafts support stage filter and design review reports higher stage/uncertain range warnings.

- Manual resource progression: authorized editor selects exact item stage via clickable badge, changes/reverts to auto. Revision-controlled persistent per-server annotations override estimated stage only for that item, reflected in stage filters/counts and MCP recipe design. Automatic estimates remain separate; stage-only corrections must not rebuild the whole graph.

### CubixBestiary authoring
- `frontend/src/features/bestiary/` owns section catalogue, literal-only span parser, nonexecuting raw and structured editor, and personal book shelf. Navigation lives beside the read-only entity catalogue in `workspaceNavigation.ts`/App; no game connection.
- `backend/app/api/bestiary_drafts.py` and `storage/bestiary_drafts.py`: GET/POST /api/bestiary-drafts, GET/PUT/DELETE /api/bestiary-drafts/{id}; owner-private drafts, scoped to selected server and templates:create, persistent Railway volume, revision conflict on stale PUT. These never enter the recipe or Minecraft scripts directories.

### Recipe draft continuity
- App keeps integrated draft panels mounted when editing a template or opening a server recipe copy. Template cache is scoped by account, role and server; failed list requests preserve in-memory drafts and report retryable status. Explicit local recovery entries remain on cloud refresh.

- `backend/app/mcp/bestiary.py`, models/tools registry and shared `bestiary_store_for_context` expose list/get/create/update (owner+server, exact revision) without deletion or publishing. `routes.ts` validates deep links and preserves authenticated login navigation; App checks server before reading; BookPreview groups source records into read-only book sections; confirmed changes open exact draft without overwriting dirty recovery.

### Deployment/session continuity
- `frontend/vite.config.ts` emits `version.json` from same build ID as JS; `components/VersionReloadBanner.tsx` polls public static origin only while visible, listens for stale lazy chunks, explicit reload dispatches cancelable local recovery flush. `app/recovery.ts` event preserves recipe editor (`App.tsx`) and Bestiary (`BestiaryPage.tsx`) local drafts before navigation; un-applied Bestiary fields veto update.
- `auth/AuthGate.tsx` verifies real signed server session every reload; cached identity only hints at surprising denial. Bounded confirmation retry, auth recovery on API 401, and 503/temporary outage never initiate OAuth or treat cache as credential. `api/routes.py` returns no-store `/auth/me`, 503 for unavailable auth state and validates real cookie/whitelist; `/auth/google/start?choose_account=true` opts into account chooser.

- BookPreview uses a decorative bound-book spread (single leaf on mobile), section contents, genuine authored world/biome/mob relationships, page navigation and exact literal item context. `authoringContext.ts` rejects NBT/alternatives/OreDict/wildcard and mismatched/fallback atlas sprites; App resolves names/icons using the current NEI model only. No draft mutation or inferred runtime contents.
- `worldResources.json` is an external import catalogue only (13 observed HiTech PC dimension IDs/providers, 158 resource rows; -100/-112 descriptions only). `worldResources.ts` gates import on server hitech and exact nonconflicting literal dimension ID; writes documented article commands once, preserves existing bytes and skips collisions. `worldGuideIdentity.ts` contains pure source identity/link helpers, no dataset. BookPreview shows ONLY records in the current authoritative draft source; a world link navigates to its actual article in that same source, and icons/links are interpreted from authored literal text. Explicit save, download, editor and REST/MCP read the same source; no independent resource preview or auto-enrichment. Catalogue confidence is serialized as text, not runtime generation claims. Mobile imports not supported; explicit authored articles are displayed on any server. Native resource tab and addToTab links are generated from the same source, preserving already-authored articles; game article view interprets documented heading/text/break/static image formatting, with approximate wrapping. Compact cards are explicitly website-only presentation; export is unchanged authoritative source.

- Bestiary `document.ts::saveDownload` emits UTF-8 script bytes as an application/octet-stream attachment with the validated .zs filename; avoids mobile download managers appending .txt.
- HiTech BestiaryPage (singleBook) selects only the unique canonical cubixbestiary.zs from the existing owner/server-scoped cloud store, opens the latest revision in preview, refreshes clean preview on focus/minute, preserves unsaved recovery and CAS, and hides private shelf/new/copy UI. Imports update the same ID; duplicate canonical names block saves. Other servers retain old draft shelf. BookPreview surfaces authored cubix_biome_spawn_* articles directly in the biome chapter, explicitly unassigned to worlds, with no duplicate source records or inferred runtime contents.

- Production first-party frontend auth: `frontend/Caddyfile`/Railpack proxy same-origin /api to the fixed configured backend; runtime.ts chooses relative API in production and auth.ts explicitly requests return_front. `backend/app/auth/frontend_session.py` exchanges the existing Google backend callback for a 120s single-use ticket, bound to signed state in a frontend HttpOnly cookie; persistent auth_frontend_login table enforces atomic use/redeploy survival. routes.py keeps older callback/trial, no Google redirect changes, and rewrites only proxied session cookies Secure/Lax with origin checks. Existing auth secret/DB/account/whitelist authority retained.

- Draft bulk selection: `frontend/src/features/drafts/useDraftsWorkspaceState.ts` separates touch selection from preview navigation, preserves Ctrl/⌘ click, and scopes primary preferences per account/server. `draftBatch.ts` resolves exact output IDs in the current origin scope; only all-local recovery uses locally assembled script text. `DraftsWorkspace.tsx` provides selection/count, download, cloud, and apply-saved-primary actions in both layouts.

- Draft alternative selection UI: `frontend/src/features/drafts/DraftAlternativesPanel.tsx` loads alternatives only for the active synchronized draft, displays a collapsed count and server-provided station/provenance, disables unsupported rows, and immediately saves explicit exclusions with server CAS. `DraftAlternativePreview.tsx` opens read-only exact source members and static icon grids (including six HyperCube faces), without wiring editor mutation selectors. `frontend/src/services/api/draftAlternatives.ts` owns the listing/patch/export contracts; `draftExport.ts` requires authoritative backend text and revisions for remote batches, blocks mixed recovery/remote batches, and prevents append when the backend requires a new file. `DraftBatchCloudDialog.tsx` previews exact script text lazily, warns about removals, and App revalidates the confirmed plan before upload. No direct in-game mutation.

- The mobile draft browser collapses sort/group/icon filters, omits one-page pagination and empty export controls, keeps bulk actions compact, and opens as a full-height page. The list owns scrolling by default; short viewport uses panel scrolling to avoid hiding items.

## Staff personnel workspace
- `backend/app/staff/source.py` validates read-only source snapshots; two server sections, exact headers, duplicate safeguards, dates and staff discipline. Dedicated protected read bridge supplies Sheets data; no personal records or source configuration committed.
- `backend/app/staff/shop.py`: exact selected-server NEI identity and installed Cubix minimum-price snapshot, conservative PriceLookup, DC = Cubix / 2, no derived/Crystal/proposed prices, blocked sale marker; root-only quote + fresh validation on catalog save, immutable purchase price snapshot and integral total DC.
- `backend/app/staff/bindings.py`: read-time exact normalized nick group; explicit staff bindings can be shared across servers, verified account identities checked for conflicts, verified-only fallback scoped to verified server; root conflict review and persistent unlink suppression, no bulk migration.
- `backend/app/staff/store.py`: separate shared persistent SQLite state, transactional revision checks, root-verified email bindings and server-specific manager access, local disciplinary actions, timeline, requests and catalog. Local changes never write Sheets; prior history retained when reconciling.
- `backend/app/staff/writer.py`: separate optional credentials, disabled by default; field allowlist, preview hash, re-read exact source, only explicit confirmed batch edits, no row deletion or formula writes.
- `backend/app/api/staff_telegram.py`: private machine-only path allowlist and dedicated shared secret, explicit disabled-by-default activation; browser link/status/source proof and migration require ordinary site auth/root where applicable. Permission resolution uses fresh exact server policy; no token in browser.
- `backend/app/staff/telegram_bridge.py`, `telegram_jobs.py`, `telegram_migration.py`: additive SQLite tables on personnel volume, one-time hashed codes, idempotent writes, incremental source diffs, bounded outbox/leases/quiet hours, strict optional system attendance/salary and explicit legacy link migration. No resident worker; external hourly tick.
- `backend/app/staff/source.py`: direct Google Sheets read-only OAuth scope and legacy bridge fallback until `STAFF_SHEET_DIRECT_ENABLED=true`. Root direct-source preview validates schema/counts without changing data. Bridge requires source enabled/configured, secret and `STAFF_TELEGRAM_BRIDGE_ENABLED=true`; system automation separate.
- `frontend/src/features/staff/StaffTelegramLink.tsx`, `StaffDirectSourcePreview.tsx`: compact account-specific link (transient code, status, explicit revoke) and root source readiness check with no secrets or logging.
- `backend/app/api/staff_bindings.py`: root-only, no-store projection of previously signed-in Google accounts with name/email and verified game identity; no role, session, avatar or token payload; existing binding transaction unchanged.
- `backend/app/api/staff.py`: authenticated staff API independent of recipe permissions; root-only sync/settings/binding, access by verified existing Google account, no private payloads in generic UI diagnostics.
- `frontend/src/features/staff/`: responsive roster, dossier, timeline, online-by-period, filters, aggregate statistics, request-type definitions and structured optional details, exact quantity and server compatibility, separate local shop catalog with NEI picker, services and quote forms, sync preview and permission controls; a single responsive grid of labelled icon navigation buttons on desktop/mobile (no mobile section select); root-only searchable account picker with explicit save/unlink and same-server conflict guard.


## Experimental 3D NEI (2026-12-30)
- backend/app/services/nei3d_bundle.py: server-scoped private ZIP upload (4 MiB chunks), versioned validated archive, bounded streaming catalog parse, SQLite search index, exact resource inventory and read-only ZIP cache. Stores under admin_data_dir/servers/<server>/nei3d; never changes legacy itempanel or Atlas v2 active revision.
- backend/app/api/nei3d.py: /api/admin/nei3d/versions, uploads, chunks, finish/status, items, item/model, file endpoints. Existing authenticated middleware and explicit selected-server Admin-or-higher check + mod-icons:manage. All payloads private/no-store.
- frontend/src/features/diagnostics/CatalogMaintenancePanel.tsx: renamed Atlases and Models, local switch defaults to legacy; new admin-only tab mounts Nei3DPreviewPanel.tsx and performs upload/search/pagination/model selection; no persistent staged cache.
- frontend/public/nei3d-viewer: local Three.js static renderer code only, with protected resource URLs; first_party_app router allows only exact code paths. Bundle data is never served by a static route.
- backend/app/tests/test_nei3d_bundle.py and frontend diagnostic preview tests cover upload, validation, server isolation, rank checks, old-default switch. CUBIX_NEI3D_TEST_ZIP supports an actual exported package in the backend regression test.
- Production activation is intentionally not implemented: trial mode remains isolated from active NEI.

- Session-wide 3D source: `frontend/src/auth/ServerGate.tsx` owns an in-memory, account/server/role-scoped `Nei3DSourceProvider`. The technical switch selects a verified archive and loads `/api/admin/nei3d/icon-index` (exact raw + atlas page geometry, no meshes). `createAtlasLookup` prioritizes exact variants across NEI, crafting, drafts, favorites, prices, machines and resource catalog; missing/ambiguous variants retain legacy icons. Model details load only on demand. No staged data is persisted, and existing recipes/catalog identities and historical archive remain unchanged.

- Main 3D NEI release: each server has an atomic `nei3d/active.json` pointer. Only the owner can explicitly publish a verified archive (compare-and-swap expected version) or return to legacy. `/api/nei3d/*` exposes only the selected server's active visual archive to authenticated `view` users; `/api/admin/nei3d/*` remains protected for staged uploads and admin testing. Active versioned visual resources have private HTTP caching, staged resources are no-store. No archive ZIP or full SNBT file is exposed through visual routes.
- Owner-only closed-version deletion via POST /api/admin/nei3d/versions/{version}/delete requires confirmation and expected active pointer. The per-server release guard serializes publication and deletion; exact version paths are tombstoned then removed, ZIP handles released, active and legacy sources protected. Diagnostic panel supports only selected closed versions.
- `nei3d_icon_normalize.py` derives one immutable sprite atlas per ZIP version using literal extracted frontal sprite textures and alpha-fit sizing for verified 3D thumbnails. It avoids per-item requests and repeated atlas creation. Hypercube flat miniatures sit parallel to the face, volumetric miniatures use slight perspective and larger bounds.
- CubixCraft repeated mode-switch regression: `UnifiedCubixVariants` and `RecipeCostStrip` must have distinct namespaced React keys even under the same server scope.

- 3D resource visual evidence: `nei3d_geometry.py` converts verified model formats into texture/UV triangle streams; `nei3d_appearance.py` samples six model-local orthographic directions using a bounded depth buffer and alpha/tint. `nei3d_appearance_index.py` caches resumable, version-local SQLite observations only for the published active release, exact raw/meta/NBT and ambiguous identity rejection. `ResourceCatalog` consumes compact summaries for filters/similarity, reads detailed palettes on demand; `ResourceModelAppearance.tsx` shows six labeled directions or flat texture, normalized bounds and translucency. `recipe_face_color_review.py` uses corresponding measured directions, all six when available; legacy 2D approximation retained for legacy servers. No game material, placement orientation or gameplay-property inference.

- Draft organization: `api/draft_organization.py` exposes an authenticated, selected-server PATCH `/api/recipe-drafts/templates/organization` with bounded exact refs and expected revisions. `RecipeDraftTemplateStore.organize` atomically moves, archives, or restores records while preserving content. Existing list default excludes archived; explicit `include_archived=true` for editor UI; MCP and export use active only. Browser `draftOrganization.ts`, `DraftOrganizationControls.tsx` own view, folder/facet filters and batch actions; App keeps active lookup separate from archive-inclusive data, and selection/export is scoped to visible filtered results. Folder labels are persisted per draft, with empty meaning unfiled; no legacy migration or automatic archive.
