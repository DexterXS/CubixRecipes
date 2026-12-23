# Game recipe synchronization (PC source of truth)

## Non-deleting contract

The active `.zs` collection is authored content. The observed game registry is a separate, read-only catalogue. Never generate duplicate script registrations merely because a native game recipe is already present. A game snapshot is not the same as a published change to the server.

- A complete new game snapshot becomes the current observation for its source; older original observations remain preserved.
- A snapshot never removes, edits or renames any `.zs` cloud file, draft, user annotation or game recipe. A cloud-only recipe remains present even when no corresponding result appears in the current game source.
- An output match (registry, metadata, stack quantity) is a candidate, not full input-grid or NBT equivalence. A source may provide no composition; keep this explicit. Do not infer recipe ingredients from price or name.
- Game registration IDs belong to a live snapshot and may change after a reload; do not assume the same output or old ID proves that the input grid stayed the same.
- The user can explicitly convert supported, verified game recipes to drafts via existing draft workflows; the observation itself does not generate or publish executable scripts.

## Synchronization protocol (site MCP)

The caller obtains current game pages via a separate, authorized game MCP connection. The site does not store or forward that game's credentials. The caller pins a `run_id`, game `source`, `observed_at`, and `expected_total`, then sends up to 100 original summaries per page with `sync_server_recipe_batch`. A complete contiguous, unique snapshot is activated only by `finalize_server_recipe_snapshot`. `sync_server_recipe_details` attaches up to 30 fresh matching detail records to that run. Replaying a byte-equivalent batch is idempotent. Conflicting content, stale/incomplete runs and source mismatches are rejected. An admin key is required for mirror writes, and existing recipe/script publication restrictions still apply.

Read paths: `get_server_recipe_sync_status`, `list_server_recipes`, `get_server_recipe` and the **Сервер** source in the recipe catalogue. The old **Облако** source is independently editable. When balancing an item, inspect the server result and actual detail first, inspect authored cloud versions separately, validate the proposal and save a draft. Do not silently overwrite an authored recipe based only on equal registry IDs.

## Actual game coverage observed 23 December 2026 (HiTech PC)

`minecraft.service.recipe.reference` exposes `minecraft:crafting` (CraftingManager, 8,334 registrations at the check) and `minecraft:smelting` (FurnaceRecipes, 342; not a workbench and not included in this sync). For crafting, 4,586 registrations advertise a readable composition; 3,748 use uninspectable handlers. Avaritia, CubixCraft and HyperCube are separate mod managers and are not exposed by the current game MCP. Their absence from this snapshot is **not** absence of a game recipe. Preserve current cloud scripts for those workbenches.

## Requested extension to the game MCP (for the game plugin maintainer)

Register parsers for MineTweaker `ShapedRecipeBasic`, `ShapedRecipeOre`, `ShapelessRecipeBasic`, and related ore variants; register actual sources for CubixCraft, Avaritia's extreme workbench, and CubeWorkbench. Each source must emit exact output registry/meta/NBT/count, ordered grid/dimensions or six faces, exact ingredient alternatives and quantities, catalyst/return semantics, group/preference flags, rotation/ticks and constraints as applicable. Provide a bounded paginated read-only bulk endpoint returning summaries and inspectable details together with source revision/snapshot identity. Execute read-only extraction on a safe game-thread time budget; never call recipe registration/removal during enumeration. The site mirror can then ingest those observed sources without overwriting authored content.

## Editing a server recipe as a separate site copy

`GET /api/server-recipes/editor-preview?run_id=...&id=...` is read-only and returns a supported or unsupported result, with a precise reason. It validates the original snapshot's complete recipe and converts only the supported vanilla/Forge crafting-table subset without losing geometry or semantics. Vanilla wildcard damage 32767 becomes `<registry:*>` for ingredients. Unknown conditions, fluid/nonconsumed ingredients, compressed NBT, incompatible alternatives, dynamic/multiple outputs and unsupported handlers remain view-only. A supported editor view has temporary `new-recipe` identity and `server_snapshot` source. The UI shows the source, disables removal templates and overwriting a managed file from this source, and saves only after explicit user action as a new site recipe or draft. The immutable snapshot stays unchanged.

NEI's existing output search APIs additionally return `server_matches` and `server_total`, separate from `matches` for cloud scripts. Batch counts use the current snapshot's indexed registry/meta outputs, not ingredient equivalence or exact NBT matching. No current snapshot or unsupported output raw yields unknown (`null`), not a claim of absence.
