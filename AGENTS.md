# AGENTS.md

## Purpose
CubixRecipes must remain maintainable, extensible, modular, and self-improving while strictly avoiding unnecessary complexity, slow operations, and speculative behavior.

The target architecture is a modular monolith: one cohesive project/runtime surface with strict internal module boundaries. "Monolith" must never mean one large file, mixed layers, or hidden coupling.

---

## Core Rules
- Never write monolithic code.
- Always keep modular architecture.
- Separate backend and frontend.
- Keep logic layers isolated.
- Avoid duplication.
- Always think about future scalability.
- Code must be readable, modular, testable, and maintainable.
- Prefer modular-monolith evolution over service fragmentation until a clear runtime boundary is proven necessary.

### Critical Behavior Rules
- NEVER assume missing information.
- ALWAYS ask clarifying questions if anything is unclear.
- NEVER generate placeholder or fake implementations.
- NEVER modify unrelated files.
- NEVER refactor unless explicitly requested.

### Golden Recipe Script Rule
- Never serialize live energy NBT into generated or downloaded CraftTweaker `.zs` scripts. Energy-bearing item references must be emitted without mutable energy tags and with wildcard metadata when required, for example `<IC2:itemBatCrystal:*>`.
- Full energy NBT may remain in the NEI catalog, item previews, and the NBT editor, but every script-emission boundary must enforce this rule and have a regression test. Non-energy NBT must remain intact.

### Golden AI Recipe Generation Rule
- For a newly generated HyperCube, prefer genuine cube-shaped/placeable blocks, panels, mechanisms and storage; flat/portable items, armor and tools normally use shaped/Avaritia. Exact NEI legacy IDs are only a shape hint, never a proof of the model or block status. Mark uncertain shape and verify before choosing a cube.
- Generate 54/54 occupied cells by default. Allow at most four empty cells, only rarely, explicitly justified by the output function (e.g. resource inlet at top center, outlet at bottom center, justified side-edge vent). Never add arbitrary filler to satisfy occupancy.
- Redistribute quantities of the actual functional ingredients across the geometry first. Then select materials by role, face, progression and current exact server price; recalculate total counts, unit cost, effective output minimum, alternatives and nearby tiers after every revision. Never treat missing price or unknown semantics as zero or as verified evidence.
- For HyperCube visual design, prefer a material whose measured display palette matches the **corresponding visible result plane** (top and screen-facing sides separately), among candidates already proven compatible in role, tier and price. Read `face_colors` from MCP design rules/review; never use the whole result icon as a substitute for one face, assume true side orientation/back/bottom from 2D art, or turn fallback colors into exact variant facts. Visual overlap is advisory; do not alter quantities/price/role just to match color. For a separately established cubic output with strongly contrasting upper/lower icon regions, approximate region guidance may supplement an unsuitable silhouette only when labelled as regions, not actual faces.
- When the current published NEI has verified 3D geometry, use measured local-axis projections for all six HyperCube directions. Unknown projections stay unknown; flat inventory sprites have no six invented sides. Geometry, alpha coverage and color are visual evidence, not proof of material, block placeability, role or world placement orientation.
- Never generate a direct or indirect circular craft: do not use the exact result as an ingredient or any ingredient with a confirmed supported subcraft path back to the result. Inspect the selected-server indexed scripts, current observed game detail and account-owned draft alternatives. A confirmed optional cyclic path still needs removing in newly generated recipes; known noncyclic alternative routes and incomplete data must be reported separately. Metadata/NBT variants are exact identities (except explicit wildcard/OreDict options); missing/opaque steps are unknown, not proof of no cycle. Legacy reversible recipes and exact retained layouts remain untouched in preserve mode.
- Call `get_recipe_design_rules` and `review_recipe_design` before generated draft creation; enforce `generation_mode=generated` with `functional_openings` for justified holes. Use `generation_mode=preserve` only for exact retained manual/existing/imported grids, not as a bypass for newly generated layouts. Never mutate active game recipes during generation. See [recipe design rules](docs/RECIPE_DESIGN_RULES.md).

---

## Execution Modes

### Default Mode: cautious
Use this mode unless explicitly told otherwise.

Behavior:
1. Analyze first.
2. Identify relevant files.
3. Ask questions if ambiguity exists.
4. Propose a minimal plan.
5. WAIT for confirmation.
6. Only then implement.

### Micro Task Mode
For very small tasks (e.g. rename button, change text):

- DO NOT scan the whole repository.
- Limit scope to 1–2 files.
- DO NOT refactor.
- DO NOT optimize.
- DO NOT add improvements.
- Perform only the requested change.
- Show exact diff after change.

### Fast Mode (only if explicitly requested)
- Skip questions.
- Implement directly.
- Still avoid breaking functionality.

---

## Development Workflow

### Project Knowledge Tree
- `.agents/knowledge_tree.md` is the primary structured source for project architecture, module ownership, API/file dependencies, runtime data, and feature-to-file mapping.
- Before each new task, consult `.agents/knowledge_tree.md`, identify the minimal affected files, and open only those files unless a full rebuild is explicitly requested.
- Update `.agents/knowledge_tree.md` after changes to affected functionality, module links, APIs, data files, or ownership boundaries.
- Rebuild the whole tree only when the user explicitly says: "Перестрой дерево знаний полностью".

### Local Site Verification
- Never start frontend dev servers, open localhost, or verify CubixRecipes as a local website unless the user explicitly asks for that in the current task.

### Before implementing
1. Read `AGENTS.md`.
2. Identify task scope (micro / normal / complex).
3. Check existing skills.
4. Locate exact files before coding.
5. If unclear → STOP and ask.
6. For optimization or architecture work, update and follow the active roadmap in this file before touching application code.

### After implementing
1. Update tests if logic changed.
2. Update `README.md` if needed.
3. Update `CHANGELOG.md`.
4. Update `AGENTS.md` if a new durable rule is discovered.
5. Update or create a skill if the workflow changed.
6. After every completed task, commit and push the finished changes directly to the GitHub `main` branch unless the user explicitly says not to push or asks for another branch/PR flow. Treat `main` as the default delivery branch.

---

## Task Execution Rules

### Step-by-step execution
For non-trivial tasks:
1. Analyze codebase.
2. Identify dependencies.
3. Highlight risks.
4. Ask clarifying questions (if needed).
5. Propose minimal safe plan.
6. Wait for approval.
7. Implement changes.
8. Show diff + summary.

### Strict Limitation Rule
- Do not expand task scope.
- Do not "improve unrelated things".
- Do not redesign architecture unless explicitly asked.

---

## Skill System

### Rules
- Skills live in `.agents/skills`.
- Skills are reusable workflows.
- Skills must evolve.
- Skills must be concrete. Empty placeholder skills are not allowed.
- If two skills overlap, keep the narrower skill for repeated exact work and use a broader coordination skill only for multi-step projects.

### Behavior
When a task is complex, repetitive, or risky:
1. Check existing skills.
2. If none exists, create a new one.
3. Use it.
4. If it fails, improve it.
5. Save the improved version.

### Skill Evolution Rule
If something does not work:
- treat it as a skill failure;
- update the skill with missing steps, edge cases, and validations;
- ensure failure cannot repeat.

---

## Architecture Rules

### Modular Monolith
- Keep one repo and one coordinated product boundary.
- Backend modules should follow `api -> application/service -> domain -> infrastructure` direction.
- Frontend modules should be feature-oriented and share only stable types/utilities through shared modules.
- Routes/components may orchestrate, but must not become the home for business rules, persistence rules, indexing algorithms, or large UI workflows.
- New modules must have clear ownership and tests where behavior changes.

### Backend
- FastAPI.
- Modular services.
- Clear separation of concerns.
- No business logic in routes.

### Frontend
- React + Vite.
- Component-based design.
- Isolated features.
- No logic leakage between components.

---

## Performance Rules

- Prefer minimal changes over global changes.
- Avoid full-repo scans unless necessary.
- Avoid long-running operations for small tasks.
- Always choose the fastest correct approach.
- Measure before and after significant optimization work.
- Prefer incremental scans, caches with invalidation, and bounded debug payloads over repeated full recomputation.
- Heavy startup work must be lazy, cached, or explicitly tracked as a startup cost.

---

## File Size and Module Rules

### File Size Limits
- Target application file size: 300 lines or less.
- Warning zone: 300-400 lines. New code is allowed only when the file still has a clear single responsibility.
- Split zone: 400-500 lines. Before adding new logic, check whether the touched concern should move into a module folder.
- Hard limit: 500 lines for normal application code.
- If a file is already over 500 lines, do not add new feature logic directly to it. First extract the touched concern into a focused module, hook, service, router, or utility with a clear owner.
- Generated files, data files, and fixture-heavy tests may exceed the limit only when documented by the task. Large tests should still be split when practical.

### Large File Change Rule
- When a requested change touches a file that is already over 500 lines, keep the edit to the smallest safe behavior change.
- If the change adds a new workflow, state, route group, service method family, or UI section, create or extend the appropriate module folder instead of growing the large file.
- Do not split by arbitrary line count. Split by ownership, feature boundary, or layer responsibility.
- After extracting a concern, update `.agents/knowledge_tree.md` so future agents know the new owner.

### Script Automation Rule
- If a task is repeated 3-4 times, or can be reliably expressed as deterministic steps, create a reusable script for it.
- Do not keep spending agent time on repeatable manual work when a script can own the task.
- Before manually repeating a workflow, check existing scripts and `.agents/knowledge_tree.md`.
- Scripts must live in an appropriate project folder such as `scripts/`, `backend/scripts/`, `frontend/scripts/`, or `.agents/scripts/` depending on ownership.
- Every script must have a clear purpose, safe defaults, readable output, validation, and error handling.
- After creating or changing a script, test it with the smallest focused test or dry-run that proves the behavior.
- Future agents must use the script for the repeated task once it exists, then verify the result through tests or a dry-run.

### Test-First Development Rule
- Prefer writing the test or contract check before implementing new behavior when the expected result can be described clearly.
- Use test-first especially for parsers, storage behavior, API response contracts, services, data migrations, deterministic scripts, and bug fixes.
- A valid test-first loop is: write a focused failing test, implement the smallest code that passes it, then refactor only if needed and approved by scope.
- For UI-only copy/style changes, a pre-existing visual or component test is enough when a new test would add little value.
- Do not fake tests around implementation details. Tests must describe observable behavior, API shape, file output, or a stable module contract.

---

## Active Optimization Roadmap

### Current Goal
Build a maintainable modular monolith and remove major performance bottlenecks without broad rewrites.

### Tracking Rules
1. Keep this roadmap current while optimization work is active.
2. Move one stage at a time unless the user explicitly asks for parallel work.
3. Record measurable findings before changing behavior.
4. Do not start a later stage if an earlier stage exposes a blocking design decision.

### Stage 0: Agent Governance
- Status: completed.
- Clean `AGENTS.md` and `.agents/skills`.
- Add missing skills for optimization and modular-monolith work.
- Ensure future agents can continue the roadmap without rediscovery.

### Stage 1: Baseline Measurements
- Status: completed.
- Measure backend startup time.
- Measure recipe scan time.
- Measure asset scan time and memory-sensitive report sizes.
- Measure frontend build/test time and identify the heaviest UI workflows.
- Baseline on 2026-05-19:
  - `create_app(config_path=...)`: 6.902s, 33 routes.
  - `ZsStorage.scan(...)`: 0.113s, 3 files, 197 recipes, 9 scan errors.
  - `AssetIndex.scan_paths(...)`: 10.262s, 2 paths, 42,067 icon candidates, 39,667 icon keys, 34,652 icon assets, 5 models, 50 lang locales, 12 scan errors, 4 missing icons.
  - `frontend npm.cmd run build`: Vite build 1.42s, shell wall time about 4.5s.
  - `frontend npm.cmd run test`: 25 tests passed, Vitest duration 9.95s; `App.test.tsx` took about 6.339s.
  - Backend pytest could not run because current `venv` lacks `pytest`.

### Stage 2: Backend Startup and Scan Costs
- Status: in progress.
- Reduce mandatory startup scans.
- Make asset indexing lazy, cached, or background-tracked.
- Avoid full recipe rescans after single-file saves.
- Progress on 2026-05-19:
  - Asset scan now skips irrelevant files before reading bytes.
  - Texture PNGs are indexed from path/locator without loading binary content during scans.
  - `AssetIndex.scan_paths(...)`: 10.262s -> 2.988s with the same 42,067 icon candidates.
  - `create_app(config_path=...)`: 6.902s -> 1.553s with the same 33 routes.
  - Recipe save operations now rescan only the changed `.zs` file instead of all recipe sources.
  - `itempanel_icons`/NEI dump catalog is now the primary startup icon source; old asset scan is skipped during startup when the catalog is available and remains available via explicit index/debug rescans.
  - `create_app(config_path=...)` after itempanel catalog integration and startup asset-scan skip: about 2.001s.
  - Added a per-server persistent itempanel atlas cache; the backend reuses the generated PNG/manifest when the source fingerprint is unchanged instead of rebuilding it for each client, while keeping first generation lazy so cold startup is not blocked.
  - Removed the frontend Canvas merge of generated mod atlases from the itempanel startup path; generated mod atlas pages remain server-owned and are no longer recombined per page load.
  - Added the first Atlas v2 backend slice: immutable per-server revisions, atomic `current.json` publication, background snapshot builds, ready-artifact reads, revision/page APIs, and explicit root-admin activation while legacy atlas endpoints remain unchanged.
  - The frontend now reads the active Atlas v2 index when available and uses its immutable page URLs through the shared lookup, while retaining legacy sources as fallback.
  - Added an explicit root-admin Atlas v2 revision garbage collector that keeps the active/recent ready artifacts and never touches building/error revisions.
  - ZIP/mod-icon atlas generation now runs in a daemon background job with a status endpoint; completion triggers an Atlas v2 rebuild without blocking the HTTP request.
  - Progress on 2026-09-20: added an atomic per-server item catalog cache keyed by CSV/SNBT/OreDict/icon fingerprints; on the current 12,762-entry dataset, catalog startup fell from 17.458s cold to 0.329s warm (icon scan included: 18.489s to 0.913s).
  - Remaining Stage 2 work: move any remaining source generation behind queued background jobs and validate cold-start and warm-restart timings on Railway.

- Railway idle memory on 2026-11-14 before the database connection change: backend ~163 MB, PostgreSQL ~62 MB, with traffic pauses of up to 15 seconds in the observed window. Close idle PostgreSQL sessions in both auth and Item Intelligence, then verify that the deployed services can sleep.

### Stage 3: Asset Index and Resolver
- Status: next.
- Add safe persistent AssetIndex cache or fingerprinting.
- Avoid reading irrelevant archive entries.
- Add resolver result caching and later batch resolve if needed.
- Prefer the `itempanel_icons` catalog over jar/assets heuristics; keep old resolver strategies as fallback/debug paths.

### Stage 4: API Modularization
- Status: pending.
- Split large route registration by concern.
- Move orchestration into application services.
- Keep response shapes stable.

### Stage 5: Frontend Modularization
- Status: in progress.
- Split `frontend/src/pages/App.tsx` by feature and hooks.
- Keep UI behavior stable while extracting item search, layout, recipe editor, and debug panels.
- Progress on 2026-05-20:
  - Removed dynamic workspace drag/drop, drop targets, and resizer controls.
  - Replaced the draggable zone layout with a fixed three-column workspace while preserving panel visibility controls and modal workflows.
  - Added top-level workspace tabs for editor/recipe/items/debug flows.
  - Moved itempanel texture-cache controls out of the global header into the items tab.
  - Added persisted dark/light theme mode with a compact sun/moon toggle.
  - Progress on 2026-12-21: extracted NEI mod filtering into dedicated hook/UI modules; App.tsx now only composes the filter into the existing catalog pipeline.

### Stage 6: Frontend Performance
- Status: in progress.
- Optimize itempanel loading/search.
- Bound localStorage caches.
- Reduce redundant debug/API calls.
- Progress on 2026-09-18:
  - Added a persistent browser Cache Storage snapshot for the published itempanel atlas, keyed by server and authenticated user, with immediate stale rendering and background refresh.
  - Kept the existing server-scoped localStorage catalog cache for fast subject/search metadata and keyed in-memory atlas requests by server to prevent cross-server reuse.
  - Removed client-side Canvas recomposition of mod icons; the frontend now consumes the server-generated itempanel atlas directly while the already-generated mod atlas remains a separate server-owned overlay layer.
  - Added revisioned backend mod-atlas URLs, manifest caching, and a lazy Cache Storage service worker for generated x32/x256 pages, including future additional pages; page bytes are cached only after the browser requests that page.
  - Changed itempanel startup to render the bundled catalog immediately while the backend catalog refreshes in the background, preventing an empty NEI during slow API responses.
  - Added the first Atlas v2 vertical slice: a shared frontend candidate registry/selector now combines primary itempanel, ZIP x32/x256, and direct fallback candidates by quality/source/size; App, CubixCraft, and the item database use the shared lookup, and backend atlas manifests expose normalized quality/source metadata.
  - Added the unified backend Atlas v2 registry: ZIP x32/x256 entries are matched to item-catalog raws once during the immutable revision build, with mapping statistics published in the index; the frontend uses that registry globally and keeps the old matcher only as an incomplete-registry fallback.
  - Progress on 2026-09-20: added session-scoped auth hydration for F5 reloads and a lightweight item-catalog fingerprint check; unchanged reloads keep the workspace visible and skip the full catalog response.
  - Progress on 2026-09-20: added the first unified bootstrap-cache slice for NEI favorites, scoped by user and server, with immediate local restoration and background backend refresh.
  - Progress on 2026-09-20: added a server-and-user scoped IndexedDB snapshot for the full NEI item catalog; large catalogs restore before the backend refresh and continue updating in the background.
  - Progress on 2026-12-21: indexed visible NEI mods in one pass and memoized selection/search projections so the searchable filter does not rescan the full catalog while its query changes.
  - Remaining Stage 2/Atlas v2 work: validate the deployed Railway revision and cold/warm behavior after the registry build.

### Stage 7: Documentation and Regression Guardrails
- Status: pending.
- Update README/CHANGELOG only when user-facing or workflow behavior changes.
- Add focused tests for each optimized behavior.

---

## Logging & Project Memory

### Improvement Log
- Initial structured FastAPI + React/Vite MVP created.
- Agent governance cleaned: modular-monolith target, active optimization roadmap, and concrete local skills are now tracked.

### Error Log
- Browser screenshot tool unavailable in this environment.
- Backend pytest unavailable in current `venv`: `No module named pytest`.
- The full frontend suite on rollback base `2210dc9` currently has four unrelated failures in workspace navigation and task-card expectations; the new item-asset-cache tests and production build pass.

### Change Notes
- Added parser, storage, resolver, indexer, API routes, frontend editor, tests, wiki, and reusable skills.
- Added optimization/modular-monolith roadmap and filled empty local skill files.
- Captured Stage 1 optimization baseline; asset scan is the dominant measured backend cost.
- Optimized asset indexing to avoid unnecessary file reads while preserving indexed icon counts.
- Optimized recipe storage saves to use changed-file rescans instead of full recipe rescans.
- Added NEI/itempanel icon catalog as the primary icon resolver source and filtered bad dump icons before UI display.
- Frontend workspace now uses task tabs and a theme toggle; texture-cache actions live in the items tab instead of the global header.
- Added Minecraft 1.7.10 remove-template recipe rendering, local uploaded `.zs` save choices, CSV itempanel refresh, whitelist mode, and configurable 9x9 grouping gaps.
- Added a wipe-update workflow, backend combined item catalog from itempanel CSV/NBT/icon data, and shared per-size mod icon atlas packing.
- Added persistent browser itempanel atlas caching with server/user isolation and stale-while-revalidate startup loading.
- Added persistent per-server itempanel atlas caching and removed per-page browser-side atlas recomposition.
- Added persistent per-server item catalog caching with source fingerprint invalidation and atomic writes; unchanged startup sources now skip the full catalog rebuild.

### Known Issues
- Resolver heuristics not fully implemented.

### Technical Debt
- Replace in-memory stores with persistent storage.
- Expand parser coverage.

### Decisions
- `.zs` files are source of truth.
- Resource indexing and recipe storage are separate.
- Russian UI/docs preserved.

### Next Iteration Notes
- Implement trim-view logic.
- Add icon binary serving.
- Improve resolver traversal.
- Start Stage 2 with backend startup/asset scan cost reduction.

---

## Improvement Policy

After every significant change:
- Review logs.
- Update skills if needed.
- Improve weak spots.
- Reduce future ambiguity.
