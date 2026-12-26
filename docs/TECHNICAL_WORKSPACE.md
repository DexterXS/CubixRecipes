# Technical workspace audit — 2026-12-26

This is a user-interface cleanup, not a deletion of server data, game recipes,
stored configuration, staff records, or API capabilities. Ownership and role
permissions remain unchanged; each remaining panel respects the permissions
already assigned to the user.

| Previous entry | Finding | Decision |
|---|---|---|
| Обзор | Useful health indicators, but several duplicate the runtime and recipe views. | Consolidate into **Диагностика / Состояние**. |
| Состояния | Last API, status, icon loading and draft count are useful; transient pointer state and repeated button flags are noisy and sometimes misleading. | Merge meaningful status fields into Диагностика. Remove separate panel. |
| Текущий рецепт | Unique counts, binding mode and output icon availability useful for troubleshooting; same recipe can be viewed in editor. | Collapsible summary in Диагностика. |
| Сырые данные | Serializes complete recipe, local UI state and draft ownership metadata on each technical render. Not needed for normal work. | Replace with explicit small diagnostic report (no emails, raw NBT, storage, paths, or credentials). |
| Логи | Useful real debug event list and filters. | Keep under Диагностика / Журнал событий. |
| Иконки тест | Historical 64-variant experiment. Selected variants already applied (see historical CHANGELOG); live icon profile editor supports preview, sizing and centering. | Remove obsolete lab UI and CSS. Keep live mobile geometry diagnostics used by MobileCraftsWorkspace and integration tests. |
| Иконки | Live configured surface-specific desktop/mobile profiles. | Keep. |
| Атласы | Archive management, coverage and generated atlas preview remain necessary. ZIP uploading and generation duplicated the wipe wizard. Preview rendered all entries at once. | Catalog / Атласы. Keep archive management; use canonical import wizard for ZIP and generation. Search/paginate preview. |
| Словарь регистра | Used in applyItemCaseAlias before item insertion/export; edits are meaningful. | Catalog / Регистр ID. Keep functionality. |
| OreDict иконки | oreDictIconPriority is used in renderDraftCatalogIcon; browser settings persist. | Catalog / OreDict. Keep functionality. |
| Обновление вайпа | Active manual import path for itempanel CSV, ZIP, SNBT, OreDict and merge; new automated exporter is not a verified replacement. | Keep all steps inside Catalog as the only import entry. |
| Минимальные цены | Price imports and local pending changes used by recipes/NEI/MCP. | Keep. |
| Замена мода | Actual scan and confirmed bulk file replacement, not a dummy UI. | Keep. Do not execute it during cleanup. |
| MCP для ИИ | Active key management and recipe/bestiary integration. | Keep. |
| Доступ | Recently added registration, rank matrix and whitelist. | Keep. |

Result: seven top-level entries, with catalog maintenance and diagnostics grouped
into their own subviews. All source data and existing import/mutation endpoints
stay intact. The mobile navigation introduced in the previous update remains.
