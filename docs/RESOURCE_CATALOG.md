# CubixRecipes Resource Catalogue

## Goal

One concise, server-scoped item profile for both humans and recipe-design agents. The active catalogue is backed by the existing NEI item dump, indexed `.zs` recipes, imported minimum prices, pending manual price rules, and the existing recursive minimum-cost estimator. It does **not** require the historical Item Intelligence PostgreSQL service. The old database/archive and its volume are left intact; no bootstrap or migration is performed automatically.

## Data layers and meaning

| Layer | Contents | Interpretation |
|---|---|---|
| Identity | Exact registry, metadata, variant NBT and names | Current server catalogue is authoritative; never invent IDs or silently choose a different metadata variant. |
| General item meaning | Material, form, role, category, explicit color labels, purpose | Inferred from explicit names, registry conventions and exact variant-aware OreDict; recipe graph adds positive output/ingredient roles. Editable category, material, roles and other metadata have explicit provenance. Unknown is null. |
| Mod context | Namespace, thematic domain, family, role as base mod/add-on/companion, related namespaces | Curated by known mod families; not a runtime dependency graph. Unknown mods remain unclassified. |
| Visual observation | Palette of up to six actual visible sprite color shades and their pixel shares; 2D silhouette | Background per-catalogue scan of available NEI/Atlas v2 sprite references; cached on persistent server storage. Exact observed colors contribute to the vector; fallback art is displayed separately, not treated as exact. NBT and ambiguous variants without exact visual mapping are not guessed. 2D silhouettes do not establish physical shape/material. |
| Local economy | Installed minimum, pending manual minimum, or calculated indexed recipe estimate (`+ X` if incomplete) | Not a market price or observed supply. Never infer rarity or availability solely from a high price. |
| Local utility | Known indexed recipes producing/using the item, examples and counts, usage by result mod and production by station | This is **site script** coverage, not the complete server crafting/mod manager registry. A missing entry is not proof of no craft. |
| Annotations | Purpose, local context, explicit rarity, user tags, category/material/roles/form/color | Stored separately in the existing persistent server admin-data volume, scoped to exact item identity and server, optimistic revision protection. Never writes recipes, prices, or game state. |

## Interpretable vector

Represent semantic meaning as a sparse vector of typed features, e.g. `material:copper`, `form:plate`, `role:crafting_material`, weak context features `domain:...` and `mod_family:...`, plus manually assigned tags. The profile exposes `global.vector`, a sparse mapping from feature to √weight (the actual cosine coordinates). Similarity is weighted cosine on shared features; importance differs by axis and results expose shared tags. Recommendations require shared meaningful item properties (specific role, form, material or custom tag); mod, palette, rarity or generic recipe evidence alone do not qualify. This is not a learned embedding and should not be treated as proof of equivalent recipes or interchangeable components. The numerical price and local usage counts remain separate. Verified or manually supplied rarity may be a low-weight vector tag. The presence of an indexed craft or recipe use is displayed as separate accessibility evidence, never actual supply rarity or scarcity. Missing data is not a negative fact.

Later, if needed, a multilingual text/image embedding can be added as a second retrieval signal, using the same stable identity and separately versioned index. Escape hatch: manual labels/notes override unsupported inference, and exact factual filters remain authoritative. Do not send all items to an external model by default. The first resource request schedules the resumable visual scan in the background; list coverage reports actual populated field counts and scanning progress. Indexed graph and published icon snapshots share one cached vector projection across search, profile and similarity.

## MCP use

- `search_resources` — find relevant items by name, registry, up to 8 simultaneous typed tags (AND), mod, domain and family, with pagination.
- `get_resource_profile` — inspect exact item semantics, local prices and known recipe dependencies before proposing a recipe.
- `annotate_resource` — administrator-only exact item annotation with optimistic revision; omitted fields stay unchanged, explicit null removes an override. Does not change prices, recipes or game.
- `find_similar_resources` — rank semantic neighbours by weighted common tags; inspect exact identity and price separately.
- Existing `validate_recipe`, `create_draft`, `export_drafts` remain the way to safely construct drafts. No automatic game writes or publication.

An agent should choose a plausible purpose/category first, then examine price and actual recipe dependencies, validate each exact ingredient and output, and only create a draft on explicit request. Do not infer native mod recipes from the site catalogue. Keep provenance and limitations in any balance recommendation.

## Visual recipe design

The observed displayed icon palette is a visual aid, not proof of material or item physical color. The scanner follows the same exact/raw, registry/meta, or registry display fallback used by the shared icon registry; fallbacks are clearly approximate. Pixel groups include base hue, shade, mean HEX and fraction of visible alpha-weighted pixels, plus an omitted residual. The `display_color:*` and `display_shade:*` tags are searchable and their semantic-vector coordinates scale with measured share. In normal semantic search, visual similarity alone still cannot recommend an unrelated item. Use `find_similar_resources(raw, mode="visual")` or the “По цвету” toggle to intentionally search across roles and mods by hue/shade overlap. For example, red корпус art may inform the color scheme of a new mechanism without implying recipe interchangeability.

The bundled frontend fallback atlas also supplies measured palettes when a live primary manifest has no entries. The backend-only deployment carries a compact deterministic precomputed index with source SHA-256 digests, not copies of PNG files. Regenerate it with `PYTHONPATH=backend python backend/scripts/build_bundled_icon_palettes.py` whenever the bundled frontend atlas is updated. Bundled art is always explicitly approximate.

## Source-verified item descriptions (HiTech PC)

`backend/app/services/resource_research.py` loads the compact, version-scoped research asset built by `backend/scripts/build_resource_research.py`. Factual one-sentence descriptions and item-level labels retain their evidence source URLs and distinguish upstream 1.7.10 documentation from CubixWorld materials. If the exact item is documented only in a newer upstream version and the HiTech port cannot be verified, `upstream_reference` is labeled separately as a reference, not a confirmed server mechanic. Exact registry/meta matches take priority, and NBT variants inherit only a documented common function. Manual annotations override researched values without deleting the source layer; unreviewed descriptions remain explicitly marked as classification, not verified facts. The resource profile exposes `global.research`; search and vector use verified labels. Coverage `research` counts matched catalog variants, not web pages or registry records.

Items without verified Internet sources may receive a concise factual local recipe description only when a positive indexed craft/ingredient edge exists; this is separately marked as site-recipe evidence and excluded from research coverage.

## Published 3D NEI appearance

On servers with an active verified 3D NEI ZIP the visual source becomes the exact published stack identity, with unknown/ambiguous identities omitted, including NBT distinctions. No staged ZIP is analyzed by resource routes. The first resource request queues a bounded, single-worker scan; compressed per-asset checkpoints persist in `nei3d/versions/<active>/appearance-v3.sqlite` and resume after interruption. The stable summary is published once complete, detailed six-direction palettes load only for a selected profile or design review. Legacy servers retain their previous 2D source.

The analyzer samples six orthographic directions (model-local +Z front, -Z back, +X right, -X left, +Y top, -Y bottom), applies exact model UV and captured vertex tint, and chooses the nearest visible texture surface with alpha cutout. Sampling at 16×16 is not lossless texture reconstruction; translucent pixels are nearest-surface samples rather than composited glass. Coverage is the visible fraction of each projected bounding rectangle. Dimensions are normalized model units, not world block dimensions. Flat item textures have no six invented sides. Geometry type, dominant colors and face color filters are visual evidence, not proof of material, block placeability or recipe compatibility. The visual similarity mode blends overall hue/shade overlap with common model-direction hues and modest geometry weighting. HyperCube review compares the corresponding model projections and does not change recipe economy or placement.
