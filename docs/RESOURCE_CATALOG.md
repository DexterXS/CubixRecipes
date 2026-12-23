# CubixRecipes Resource Catalogue

## Goal

One concise, server-scoped item profile for both humans and recipe-design agents. The active catalogue is backed by the existing NEI item dump, indexed `.zs` recipes, imported minimum prices, pending manual price rules, and the existing recursive minimum-cost estimator. It does **not** require the historical Item Intelligence PostgreSQL service. The old database/archive and its volume are left intact; no bootstrap or migration is performed automatically.

## Data layers and meaning

| Layer | Contents | Interpretation |
|---|---|---|
| Identity | Exact registry, metadata, variant NBT and names | Current server catalogue is authoritative; never invent IDs or silently choose a different metadata variant. |
| General item meaning | Material, form, role, category, explicit color labels, purpose | Inferred only from names/registry/OreDict conventions; individually editable annotations have explicit provenance. Unknown is null. |
| Mod context | Namespace, thematic domain, family, role as base mod/add-on/companion, related namespaces | Curated by known mod families; not a runtime dependency graph. Unknown mods remain unclassified. |
| Visual observation | Palette of up to three actual sprite color families and their pixel shares; 2D silhouette | Exact available base NEI icon only, lazily calculated; no assumption about a physical material or actual 3D geometry. NBT variants without exact visual mapping are not guessed. |
| Local economy | Installed minimum, pending manual minimum, or calculated indexed recipe estimate (`+ X` if incomplete) | Not a market price or observed supply. Never infer rarity or availability solely from a high price. |
| Local utility | Known indexed recipes producing/using the item, examples and counts, usage by result mod and production by station | This is **site script** coverage, not the complete server crafting/mod manager registry. A missing entry is not proof of no craft. |
| Annotations | Purpose, local context, explicit rarity, user tags, optional form/color | Stored separately in the existing persistent server admin-data volume, scoped to exact item identity and server, optimistic revision protection. Never writes recipes, prices, or game state. |

## Interpretable vector (first version)

Represent semantic meaning as a sparse vector of typed features, e.g. `material:copper`, `form:plate`, `role:crafting_material`, weak context features `domain:...` and `mod_family:...`, plus manually assigned tags. The profile exposes `global.vector`, a sparse mapping from feature to √weight (the actual cosine coordinates). Similarity is weighted cosine on shared features; importance differs by axis and results expose shared tags. A comparison sharing only mod-context tags is capped at low similarity. This is not a learned embedding and should not be treated as proof of equivalent recipes or interchangeable components. The numerical price, local usage counts, and rarity stay separate and can be filtered/compared independently; they do not permanently alter the item identity or semantic vector when the economy changes.

Later, if needed, a multilingual text/image embedding can be added as a second retrieval signal, using the same stable identity and separately versioned index. Escape hatch: manual labels/notes override unsupported inference, and exact factual filters remain authoritative. Do not send all items to an external model by default. Local visual palette is available on exact profile reads; no bulk icon decoding on application boot or catalogue search.

## MCP use

- `search_resources` — find relevant items by name, registry, up to 8 simultaneous typed tags (AND), mod, domain and family, with pagination.
- `get_resource_profile` — inspect exact item semantics, local prices and known recipe dependencies before proposing a recipe.
- `find_similar_resources` — rank semantic neighbours by weighted common tags; inspect exact identity and price separately.
- Existing `validate_recipe`, `create_draft`, `export_drafts` remain the way to safely construct drafts. No automatic game writes or publication.

An agent should choose a plausible purpose/category first, then examine price and actual recipe dependencies, validate each exact ingredient and output, and only create a draft on explicit request. Do not infer native mod recipes from the site catalogue. Keep provenance and limitations in any balance recommendation.
