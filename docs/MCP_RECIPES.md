# MCP для ИИ в CubixRecipes

В **Технической панели → 🤖 MCP для ИИ** выберите сервер (HiTech PC/Mobile), создайте ключ с нужным сроком и скопируйте конфигурацию. Ключ отображается один раз, привязан к пользователю и серверу; его можно отозвать. Ключи хранятся в серверном persistent volume в хешированном виде. Не передавайте ключ в публичный чат и не добавляйте его в Git.

Streamable HTTP: POST `/api/mcp`, заголовок `Authorization: Bearer <ваш ключ>`. Поддерживаются версии протокола 2025-03-26, 2025-06-18, 2025-11-25, статические JSON-ответы. Это индивидуальный bearer key, не публичный OAuth-коннектор. В клиенте, поддерживающем HTTP MCP с заголовками, можно использовать адрес и JSON из панели. Для Codex CLI с переменной окружения: `[mcp_servers.cubixrecipes]`, `url = "<адрес из панели>"`, `bearer_token_env_var = "CUBIX_MCP_TOKEN"`.

## Работа ИИ

1. `get_context` — выбранный сервер, дата/ревизия импортированных цен и ограничение охвата.
2. `list_mods`, `search_items`, `get_item`, `find_uncatalogued_crafts` — имеющиеся предметы и кандидаты без **индексируемого** рецепта. Ноль не доказывает отсутствия рецептов мода или игровых механизмов.
3. `list_recipes`, `find_recipes`, `find_usages`, `get_recipe` — изучение существующих рецептов из скриптов сайта.
4. `get_price`, `validate_recipe` — проверка ID, размеров, безопасности, скрипт и стоимость прямых ингредиентов. Неизвестные/неоднозначные цены не считаются нулём; минимальные цены не являются рыночными. Учитываются разные количества и альтернативы; нестандартный NBT, OreDict или модификаторы могут сделать стоимость неизвестной. Это не симулятор игрового исполнения.
5. `get_calculated_price` — минимальная известная стоимость по цепочке индексируемых крафтов, с отметкой неполной оценки. `list_manual_price_changes` (администратор цен) — локальные правки с ID, Meta, NBT, флагами, исходной ценой и ревизией для последующей сверки с игровым MCP. Не переносит цены в игру.
6. `get_recipe_design_rules` → `review_recipe_design` — перед созданием новых крафтов: шаблон компоновки, назначение граней, функциональные роли, симметрия, соседство, расположение и экономика тиров. Подробнее: [Правила проектирования](RECIPE_DESIGN_RULES.md).
7. `create_draft`, `list_drafts`, `get_draft`, `update_draft`, `delete_draft` — собственные черновики в существующей вкладке сайта. Изменение/удаление требуют актуальный updatedAt.
8. `export_drafts` — по конкретным ID собрать проверенный текст .zs, не публикуя его. Человек также может выбрать черновики и выгрузить их в интерфейсе сайта.

Hypercube: 18 строк по 3 ячейки (front, back, left, right, top, bottom). Avaritia/CubixCraft: 9×9, обычный рецепт: не более 3×3. Пустая ячейка — JSON null. Для результата quantity задаётся output_amount. У каждого recipe draft есть sourceText, вид, матрица, сохранённый результат.

Новые AI HyperCube-черновики: шесть полных граней по умолчанию, минимум 50 из 54 ячеек. HyperCube предпочтителен для объёмных блоков, панелей и механизмов, а для плоских/переносимых предметов следует предпочесть shaped/Avaritia. Tool `review_recipe_design` возвращает `generation.density`, `station_suitability` и ограничения. До четырёх функциональных отверстий (центры или боковые ребра вентиляции, не углы) допускаются только с явно заданными `functional_openings` (грань, row, column, purpose, reason; см. правила). В `review_recipe_design` передавай `generation_mode` и `functional_openings` рядом с полями рецепта; в `create_draft` и `update_draft` — рядом с полем `recipe`. Новый черновик по умолчанию `generated`, редактирование существующего — `preserve`; для регенерации явно передай `generation_mode=generated`. Для точных ручных и импортированных рецептов `preserve` сохраняет старую сетку, включая пустоты. `validate_recipe`, браузерный редактор и экспорт не применяют ограничения генерации. Рекомендация станции и смысл портов не являются проверкой игровой механики.

`get_recipe_design_rules.face_colors` и `review_recipe_design.face_colors` показывают приближённые измеренные палитры видимого верха/экранных сторон результата HyperCube и совпадение цвета ингредиентов по занятым ячейкам. Используется консервативная геометрия силуэта и реальные пиксели атласа, не общая палитра всей иконки как цвет отдельной грани. Для известных объёмных солнечных панелей и блоков нестандартной формы допускается условная отдельная подсказка `upper_region_approximation` по контрастным верхней/нижней областям иконки; это не подтверждённые грани. Задняя/нижняя и абсолютная ориентация сторон неизвестны. Источник exact vs same-meta display fallback, уверенность и неизвестные альтернативы отражены явно. Цветовой анализ рекомендательный: сначала функциональная роль, доступность, цена и прогрессия. Фоновая индексация может ещё не иметь пригодной иконки; в этом случае ответ unknown/tentative, без выдуманных цветов.

`review_recipe_design.dependencies` проверяет прямую/косвенную циклическую зависимость результата по индексированным скриптам, доступным деталям игровых крафтов и собственным облачным черновикам того же сервера. Возвращает подтверждённые пути и ID источников, статус обязательности/альтернатив, покрытие неизвестных/неполных подкрафтов. `generation_mode=generated` блокирует подтверждённую петлю до сохранения, включая циклическую альтернативу; `preserve` оставляет существующие обратимые/ручные макеты. Для предварительного просмотра обновления укажи `existing_draft_id` (собственный ID). Подтверждённое отсутствие петли во всей игре не гарантируется. Анализ использует фактическую нормализованную матрицу экспорта; записи проверки черновиков сериализуются по владельцу и серверу.

MCP не запускает игры, не может записать/удалить действующий .zs, менять каталог, цены, аукционы или аккаунты. Полномочия текущей учётной записи и whitelist проверяются при каждом запросе.

### Этапы развития (read-only)

`get_progression_stages`, фильтр `search_resources(stage=1..7)` и `review_recipe_design(target_stage=...)`: см. [методику прогрессии](RESOURCE_PROGRESSION.md). 0 — недостаточно данных.

### Resource semantics (read-only)

- `search_resources`: `{q?,mod?,domain?,family?,tag?,tags?,offset?,limit?}` (limit 1–100; up to 8 tags with exact AND matching, in addition to the single tag), active NEI catalogue and visible manual annotations, term and tag counts.
- `get_resource_profile`: `{raw}` requires exact registry/meta/NBT variant; returns lexical fields (unknown = null), manual annotation and provenance, server-local price status, examples/counts of indexed recipes and uses.
- `find_similar_resources`: `{raw,limit?}` (1–50), weighted sparse lexical/annotation tag cosine (`get_resource_profile` also exposes `global.vector` feature coordinates), scores and shared tags. This is explainable similarity, not learned embeddings or proof of interchangeability.

Price status distinguishes installed rules, pending manual overrides, derived estimates, partial estimates (known subtotal + unknown X), ambiguous and unknown. Rarity is never inferred from price. Recipe coverage is indexed scripts only (exact/wildcard/OreDict references); modified/unsupported inputs and native mod recipes may be missing. Station is inferred from editor layout, not tested gameplay. No legacy Intelligence DB or external model is used; none of these methods writes game or recipe files.

Mod-domain/family metadata is a curated context map, not runtime dependency detection. Known addon/companion relationships are descriptive; unknown namespaces remain unknown. Context-only similarity is capped at 0.15. Resource profiles expose observed indexed recipe usage by output mod and production by editor-station eligibility.

### Observed game recipe snapshots

Website scripts and observed game recipes are separate. Before suggesting a new draft, read `get_context`, then `find_recipes` (which includes separately labeled `server_snapshot` output candidates), or use `list_server_recipes` and `get_server_recipe` to inspect original detail. The snapshot does not contain any fabricated composition; `detailsAvailable:false` or `has_detail:false` means ingredients cannot be inspected.

- `sync_server_recipe_batch` (admin only): `{run_id,source,observed_at,expected_total,offset,recipes}`, original game summaries, max 100. Same page is idempotent, changed/overlapping pages rejected. No .zs or game writes.
- `finalize_server_recipe_snapshot` (admin only): `{run_id}` makes the complete contiguous, newer observation current for the explicitly registered source. Old observations and all website scripts remain intact.
- `sync_server_recipe_details` (admin only): `{run_id,recipes}` max 30 original inspected full detail records, validated against matching summary and preserved exactly.
- `get_server_recipe_sync_status`: `{run_id?}` progress, current sources, historical runs and inspectability.
- `list_server_recipes`: `{q?,mod?,source?,missing_site?,offset?,limit?}`. Current observed game summaries, site output presence (registry/meta/count only, not recipe equivalence), no NBT equivalence claim.
- `get_server_recipe`: `{run_id,id}` original summary and detail or null. Historical runs are retained.

Initially only `minecraft:crafting` is registered. Other managers are not inferred. Script editing/drafts and recipe cost algorithms remain independent of snapshot observations.


## 📖 Personal Bestiary workbooks

All four tools use the existing key-bound account and server, exactly the same private cloud store as the website's Bestiary Workshop. They never execute `.zs`, touch live game data, or publish scripts.

- `list_bestiary_drafts` `{}`: metadata/revisions and safe view/edit links.
- `get_bestiary_draft` `{id}`: exact saved UTF-8 source and revision.
- `create_bestiary_draft` `{filename,source}`: new private book; returns its ID and links.
- `update_bestiary_draft` `{id,filename,source,revision}`: replace only that exact revision. Read again if a conflict occurs.

Use `view_url` for the book preview or `edit_url` to open the form directly; these links contain only server and draft IDs, no API key. Authenticate in the site to open them. The viewer summarizes authored records, not automatically generated or current in-game contents. An MCP request retains the 512 KiB total JSON envelope limit; the browser draft storage supports up to 2 MiB per file. Larger manuscripts can be edited in the site and downloaded there.
