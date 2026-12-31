# 2026-12-31 - Compact craft settings menu

- Move HyperCube view mode and grid statistics into the existing craft-board settings menu; remove duplicated craft type, recipe mode, binding and mobile selector from the working area.

# 2026-12-31 - HyperCube editor view modes

- HyperCube editor: line, cross net and interactive 3D modes share the same 54 cells; short left click edits, left-button drag rotates without taking an ingredient. Right-clicking an occupied cell opens quantity editing in all three modes.

# 2026-12-31 - Safe archived 3D NEI deletion

- Owner-only deletion of one selected closed ZIP version and its generated index, with explicit confirmation, active-release compare-and-swap protection, server scope, and atomic removal from the visible list. Publication and deletion serialize across processes. The active 3D NEI and legacy atlas never change.

# 2026-12-30 - Hypercube stack count overlay

- Render stack quantities and alternatives as upright, game-style white numbers with a dark outline (without a prefix or box) above 3D miniatures; hidden faces do not show through. Nearby badges avoid collisions, and editable badges retain the exact cell's ingredient action. Original face badges remain the fallback.

# 2026-12-30 - Hypercube miniature face alignment

- Volumetric miniature models now stand with their native base on each face, without decorative tilt or a visible gap. Flat sprites retain their face-on orientation.

# 2026-12-30 - Draft folders and reversible archive

- Active/archive workspaces with counts, persistent one-level folder labels, filter by folder/mod/author/recipe type/origin, folder/recipe-type grouping, and atomic batch move/archive/restore.
- Each organization action uses exact draft IDs and expected revisions, per-server ownership and existing edit permissions. Archived drafts remain lossless, are hidden by default, and cannot enter REST/MCP exports or active recipe lookup. Restore to edit or export; no automatic deletion or archiving.

# 2026-12-30 - Six-direction 3D resource appearance

- Analyze the published NEI model textures, UV, tint, reconstructed geometry and six orthographic directions; independently label flat items, intersecting planes, panels, cube-like and other volumes. Report sampled hue/shade shares, coverage, translucent pixels and normalized model dimensions.
- Per-version resumable SQLite observations; active-only source identity, exact registry/meta/NBT, no analysis of staged archives and no startup rebuild. Full profile direction palettes, clickable geometry/face colors, direction-aware visual comparison and HyperCube design review.

# 2026-12-30 - Published 3D NEI, frontal sprites and fitted icons

- Owner-only per-server atomic active release; normal authenticated users load only the active 3D snapshot by default, staged archives stay admin-only. Legacy remains available as fallback and explicit rollback.
- Fixed repeated CubixCraft panel duplication on grid-type switches (distinct keyed siblings).
- One derived sprite sheet set per version: flat items use exact extracted frontal textures, 3D models retain perspective, and visible content is fitted to the cell. Miniature flat items align with cube faces and models have larger bounds.

# 2026-12-30 - Hypercube 3D miniature items

- In private 3D NEI mode, visible hypercube faces render their exact exported item meshes as depth-tested miniature models, synchronized with existing rotation and cell interactions. One shared WebGL context, lazy visible-card loading, bounded model budgets, and legacy sprite fallback.

# 2026-12-30 - Site-wide 3D NEI preview source

- The technical mode switch now applies the selected verified 3D NEI version to shared item icon resolution throughout the admin session, not just the import screen. Exact variant match and legacy fallback; protected model viewer on demand; no public publication or recipe identity mutation.

# 2026-12-30 - Atlas storage retention

- Reuse the active Atlas v2 snapshot on Railway cold starts; explicit source changes still rebuild. Keep only the active snapshot and three latest ready revisions, and prune stale failed/interrupted builds.

# 2026-12-30 — 3D NEI (закрытый эксперимент)

- Техраздел → Каталог → Атласы и Модели: переключатель текущей логики и независимого 3D NEI. Старый каталог остаётся действующим; переключатель не публикует данные.
- Импорт версионированного ZIP CubixRecipe крупными частями с проверкой SHA-256, безопасных путей, индекса и ссылок. SQLite-индекс и архив хранятся отдельно для каждого сервера; выборка страниц, иконки и только выбранная 3D-модель загружаются по мере необходимости.
- Эксперимент доступен только подтверждённым администраторам выбранного сервера (Админ и выше плюс право каталога); все API и ресурсы закрыты, ответы private/no-store, данные следующего вайпа не попадают в постоянный кеш. Публикация общего NEI остаётся будущим отдельным действием.
- Встроенный просмотрщик использует тот же Three.js 3D-рендерер, включая модели GEO, OBJ, прямые игровые сетки и преобразованные формы. Тесты разрешений, ZIP и переключения источника.

# 2026-12-28 — интеграция Telegram персонала (выключена до проверки подключения)

- Приватный API бота с отдельным секретом, одноразовой привязкой Telegram к подтверждённому аккаунту сайта, проверкой актуальных серверных прав, редактированием только разрешённых досье/заявок и защитой повторных операций.
- Прямое чтение таблицы сайтом (read-only Google service account), отдельный предпросмотр для владельца без записи. Старый источник остаётся до явного включения прямого чтения; переключатель интеграции и автоматические начисления/учёт по умолчанию выключены.
- Почасовой внешний вызов сверяет изменения с сохранённой исходной версией и не перезаписывает локальные конфликтующие данные. Очередь уведомлений с подтверждением доставки и тихими часами. Фоновых постоянных циклов нет.

# 2026-12-28 — гибридный доступ аккаунтов

- «Аккаунты и доступ»: подтверждение ника, связанные серверные досье, поисковый список, явный предпросмотр и сохранение индивидуальных разрешений.
- Все существующие аккаунты остаются в старом режиме до решения владельца. Режим по составу использует подтверждённую активную серверную должность; ручной режим задаёт отдельные звания. Глобальные и критические права — только явно, запреты и скрытая вкладка блокируют связанные действия; роль владельца недоступна для назначения.
- Предпросмотр показывает разницу по серверам и допуск whitelist, изменения сохраняются с revision/hash и аудитом. HTTP, MCP и персонал проверяют актуальные права на сервере; клиент не переносит гранты при смене сервера.

# 2026-12-28 — одна привязка сотрудника на всех серверах

- Односторонняя привязка существующего точного ника без конфликтов автоматически отображается на обоих серверах без миграции данных. Новая привязка и отвязка работают для общего ника, а должности, баланс, журнал и разрешения управления остаются отдельными.
- Разные явно привязанные или подтверждённые аккаунты не объединяются автоматически. Владелец видит конфликт и может явно исправить выбранное досье; другой сервер сохраняется. Отвязка сохраняет запрет автоматического восстановления. Самостоятельно указанный неподтверждённый ник не предоставляет прав.

# 2026-12-28 — привязка аккаунтов персонала

- Владелец сайта может выбрать из списка аккаунтов, которые уже входили в CubixRecipes; поиск по имени, подтверждённому нику или почте, ручной ввод и явная отвязка. Серверный список минимизирован, защищён и не кэшируется; конфликт на том же сервере блокируется, другой сервер разрешён как ранее.

# 2026-12-28 — вкладки персонала с иконками

- Внутреннее меню персонала desktop/mobile теперь единая компактная сетка SVG-вкладок, без выпадающего списка и горизонтальной прокрутки; подсветка текущего раздела и прежняя видимость по правам.

# 2026-12-28 — персонал: мобильный интерфейс, заявки и локальный магазин

- Компактная шапка и вкладки, сворачиваемые фильтры, исправлен перенос чисел в статистике.
- Выбор доступной заявки и поля по типу, история с явным решением руководителя, проверка привязки сотрудника.
- Товары и услуги: ручные позиции, точный NEI, китстарт, Battle Pass, Premium и Premium+. Автоматическая котировка DC = Cubix / 2 из активной установленной таблицы выбранного сервера; ручная цена только без точной котировки, маркер запрета не продаётся.
- Цена заявки фиксируется, дробные итоговые DC не округляются, списание только при ручном локальном approval. Состав, старые записи, цены и Google-таблица не мигрируются; игра не затрагивается.

# 2026-12-28 — компактная навигация

- Пять групп вместо длинного плоского списка разделов; общий набор SVG-иконок, активная вкладка, выпадающие меню и компактный телефонный интерфейс.
- Единый поиск страниц, технических подразделов и настроек по названиям и синонимам; глубокие переходы и безопасное открытие существующих форм без изменения их значений.
- Видимость берётся из действующих прав, существующие tab IDs и specialWorkspace/bestiary links сохранены. Серверный API и права не менялись.

# 2026-12-27 — приватный справочник ников

- Добавлены фильтры NickSync (в том числе реальный вход с даты вайпа по МСК), курсорные страницы и полный TXT с учётом фильтров.
- Права чтения и экспорта независимы, доступ по умолчанию закрыт. Серверный токен вводится в техразделе, хранится зашифрованным и не возвращается клиенту. Игровые данные не меняются.

# 2026-12-26 — distinguish machine ingredient cost from output count

- In the exact Avaritia 1.7.10 compressor contract, present the separate numeric consumption argument beside the input item rather than as an ambiguous generic parameter; preserve the output stack count independently.
- Avoid duplicate input stack count controls for that known contract. Keep stored slot IDs and values compatible with earlier recipes; unknown templates retain their existing fields.

# 2026-12-26 — graphical machine constructor

- Open the actual machine scheme by default, rather than a full-length properties form. A categorized component palette creates typed input, output, parameter and decoration slots. Quick start creates multiple typed nodes (including 5 inputs + 3 outputs) with automatically packed positions, up to 128 slots.
- Move slots with mouse, explicit touch move mode or keyboard arrows; choose an element to open its inspector (desktop side panel, mobile focused pane). A searchable list remains available for dense imported layouts. Custom node linking can be done by selecting the destination on the canvas, with cycle rejection and unlinking.
- Keep machine identity, adapter, dimensions, and advanced technical settings in contextual panels. Maintain exact NEI atlas icons, immutable verified adapter semantics, and existing storage/export rules.
- Presentation-only layout edits keep matching recipes current; real recipe schema changes still require explicit rebind.

# 2026-12-26 — restore uploaded atlas icons in Machines

- Use the existing NEI atlas sources (including uploaded ZIP atlases) when rendering exact machine item bindings, rather than relying solely on a fresh primary manifest or a complete V2 registry.
- Keep exact registry/Meta/NBT checks for the selected catalog; choose a valid atlas candidate even when another candidate is not usable.

# 2026-12-26 — exact machine identity

- Mechanism cards and editor headings show an exact item icon/name from the selected-server NEI catalog, with operation labels separate from the machine name.
- Resolve documented/legacy identities by exact registry identity only; missing or ambiguous bindings stay visibly unbound. Constructor supports a manual exact item binding without altering recipe signatures.
- Presentation-only bindings preserve already current recipe relations; existing drafts and archived legacy records remain intact.

# 2026-12-26 — simpler machine workflow

- Split everyday machine recipes from the advanced constructor: choose a machine, enter inputs/output/parameters, save, and retrieve the code/file. Hide technical metadata, backup/import and legacy templates from normal use.
- Group active documented/custom mechanisms by mod; keep the constructor, imported reference templates and reversible archives accessible separately.
- Added safe one-time archive cleanup for explicitly selected initial legacy records only; skip edited or referenced records. No hard delete, no game changes.

# 2026-12-26 — Machines workspace

- Added integrated machine template/processing recipe editor: server-scoped searchable catalog, desktop/mobile layout, exact NEI selection, reusable typed slots and 29 documented 1.7.10 adapters (including native Ender IO XML); draft-only unknown mechanisms.
- Import legacy CraftGenerator pages into inert review templates and merge JSON without overwriting existing IDs; version-pinned recipes, archive, revision conflict protection, separate rank grants.
- One-time private migration, validated script preview/export, exact old-input replacement for supported Thermal operations; no game commands or recipe-file writes. Energy NBT is normalized at script-generation boundaries.

# 2026-12-26 — private command catalog updates

- Added validated, idempotent append-only private updates to the existing catalog without modifying existing cards or exposing command data in source.

# 2026-12-26 — technical workspace cleanup

- Audited all 14 legacy sections plus the wipe action; consolidated to seven top-level tools.
- Retired historical 64-variant icon lab, overlapping state/recipe/raw views; kept actual mobile diagnostics and a small explicit diagnostic report.
- Catalog groups atlas management, case alias and OreDict; canonical six-step import retained, duplicate import buttons removed. Search and paginate atlas preview. No recipe, staff, role, or source data changes.

# 2026-12-26 — mobile technical workspace

- Added compact grouped technical menu, fixed section toolbar and single scrolling content area on mobile/tablet.
- Split access, logs, atlas, and mod replacement into compact mobile subviews; preserve mounted state. Collapse per-rank action groups and keep save controls reachable. Desktop sidebar/order preserved.

# 2026-12-26 — configurable ranks and player registration

- Added ten game ranks and independent root site owner; server-enforced editable permissions and tab visibility.
- New Google accounts submit nickname/server for manual owner verification; existing accounts and whitelist preserved.
- Added read-only workspaces, task assignee directory, scoped staff rights and MCP checks. Matrix changes use persistent revision-checked database writes.

## Staff management
- Added separate mobile/desktop personnel dossiers, local disciplinary operations, logs, requests, item catalog, email binding and read-only reconciliation by default. Write-back blocked unless separately configured and explicitly confirmed.

## 2026-12-26 — CubixAdmin command reference
- Migrated all 2,143 historical command-source rows into 566 navigable cards; grouped 1,601 example rows and retained exact provenance, detected 3 exact duplicate lines, separated archival and uncertain commands from documented and dated log evidence. No claim of live game verification.
- Added staff-only Commands workspace on desktop and mobile, lazy loading, search and status/category/server filters, parameter details, historical examples, favorites, copy, add/edit/archive, JSON export and ID-based import.
- Global shared cloud catalog with revision conflict protection, atomic persistence and validated edits, independent of recipe files, game connections and server selection.
 
## 2026-12-24 — Alternative recipes in draft export
- Per-template keep/remove selection defaults to keep. Exact indexed/current native alternatives show station, provenance, coverage, and disabled unsupported cases. Persist only validated removal IDs under owner revision; old source text stays intact.
- Shared web/MCP export emits deduplicated documented removal calls for old station before additions, rejects stale or conflicting selections and unsafe manual-removal mixing. New-file-only cloud export with removal selection avoids removing previously appended additions.
- Draft detail now has a collapsed alternative list with default-checked keep controls, exact removal previews, an inline «Просмотреть» button for read-only old visual matrices and separately inspectable group members, explicit unsupported reasons, and automatic revision-aware persistence. The cloud confirmation revalidates the exact export plan and previews it; local-only recovery stays separate and mixed batches fail closed.

## 2026-12-24 — Full-screen mobile craft navigation
- Craft, NEI, Favorites, Drafts and More now occupy one full-height page between the app header and persistent bottom navigation. No overlapping editor, resizing, grab handle, close button or tap-to-close.
- Keep mounted recipe/cube, filters, draft detail and local scroll offsets; automatic ingredient selection opens Craft, and releasing the held ingredient returns to the originating catalogue unless the user has navigated elsewhere.
- Remove old mobile panel size/pin/automatic mode preferences from UI and runtime; ignore stored legacy preferences. More is the sole mobile destination for editor file actions. Real edit/confirmation and settings dialogs remain modal; desktop workspace unchanged.
- Replace sheet drag/detent checks with exclusive-page geometry, responsive routing and scroll restoration tests.

## 2026-12-24 — Main-site session recovery
- Normal production login recovers a valid whitelisted legacy backend cookie via one bounded first-party navigation and browser-bound one-use ticket, without Google interaction when possible. A missing/denied cookie falls back to Google; explicit account selection bypasses recovery. Keep existing main domain, stable signed cookie and secure explicit logout. Remove obsolete trial suggestion.
- New first-party sessions use host-only Secure HttpOnly random tokens with hash persisted in auth DB, independent of OAuth signing-key changes; 14-day sliding expiry and immediate revocable logout. Valid legacy signed frontend sessions automatically upgrade. Distinguish invalid/expired/missing cookie and identity, transient DB errors never clear cookies. OAuth v2 independent browser binding is not recorded in navigation URLs. Start/callback retry cold auth database; AuthGate tolerates older worker responses after an established durable session.

## 2026-12-24 — Circular generated recipe guard
- Reject confirmed direct/indirect result dependencies in new generated MCP drafts across exact script/current server detail/owned draft variants. Read-only review shows source recipe paths, documented mandatory/optional alternatives and incomplete coverage. Existing/legacy preserve recipes are untouched.
- Cache observed graph by revision and validate fresh account-owned draft overlay atomically with store writes, excluding only the replaced owned draft. Check actual normalized export grid, not a stale raw input string.

## 2026-12-24 — Irregular solar icon color fallback
- If strict isometric plane fit is unsuitable, measure separate alpha-eroded upper/lower interior regions only with sufficient area and substantial hue contrast. Use this explicitly approximate region guidance for independently known cubic output; unknown/flat output and unseen sides remain unknown. Async icon index cache v6, bundled schema 3.

## 2026-12-24 — HyperCube visible face color guidance
- Measure approximate top and two screen-facing palettes from suitable isometric NEI sprite pixels; bounded asynchronous index cache v5 and bundled asset schema 2. Never infer invisible back/bottom or exact game side orientation; weak geometry and unmatched variants remain unknown/tentative.
- MCP recipe design rules/review expose per-plane palettes and advisory per-cell hue/shade overlap, keeping unknown alternatives, functional roles, progression and price independent. Prefer color-compatible materials among otherwise valid resources.

## 2026-12-24 — Intentional dense HyperCube generation
- New generated MCP drafts default to a 54-cell shell and require at least 50 occupied cells with explicit functional openings (centres or justified side-edge vents). Exact manual/imported layouts, ordinary edits, validation and export remain unchanged.
- Generation rules and review recommend station by catalogue shape evidence (legacy NEI IDs are heuristic), expose occupancy and opening diagnostics, and favor shaped/Avaritia for flat and portable items. Keep quantity, role, economy and progression checks rather than filler.

## 2026-12-24 — Bestiary download extension

## 2026-12-24 — Compact mobile draft browser
- Draft sheet opens expanded by default for the new layout, while subsequent manually chosen sizes remain saved.
- Mobile search and filters share one row; sorting/grouping/icon settings are disclosed on demand, one-page pagination is omitted, and the empty selection footer is hidden. Selected export uses a single compact row while the recipe grid retains scrolling space, even with expanded filters at a short detent. Desktop workflow and exports are unchanged.


## 2026-12-24 — Draft bulk selection and favorite actions
- Added explicit checkbox-style multi-selection on phones, Ctrl/⌘ selection on desktop, select every filtered result across pages, count and clear actions.
- Separated download of the selected .zs recipes from the existing cloud append modal; scoped exact-output selection to current source/server, with all/primary/explicit modes.
- Added one-tap apply of the saved ★ primary recipe and direct download/cloud actions in the selected-item recipe panel. Existing local primary preferences are migrated per server.

- Download .zs scripts as generic binary attachments so mobile download managers do not infer a .txt suffix from text/plain; preserve the exact filename and UTF-8 bytes.

## 2026-12-24 — MCP cold-start recovery
- MCP bearer authentication reuses the bounded AuthService database reconnect after valid-key verification, waiting out the existing startup retry cooldown once so the first valid request can recover. Retains fail-closed account and server checks.

## 2026-12-24 — First-party browser authentication
- Serve /api through the production frontend proxy, preserving the original site origin. Use a short-lived, browser-bound, single-use OAuth handoff to retain the existing Google callback.
- First-party session cookie survives deployment with the same signing key and database. Preserve legacy and backend-hosted fallback routes.

## 2026-12-24 — Canonical HiTech bestiary
- Open the latest cloud book in preview, hide personal shelf, preserve local edits and exact revision.
- Surface verified biome spawn articles under Biomes without invented world bindings.

# Changelog

## [Unreleased]

- HyperCube: вращение пальцем и стрелками в мобильной панели черновиков; внешний диалог больше не блокирует жесты, вложенные элементы редактирования остаются защищены.

- Бестиарий: игровой предварительный просмотр статей по документированным командам (цвета §, текст, заголовки, разрывы, допустимые картинки; автоматические переносы приблизительные), компактный режим чтения. Импорт ресурсов создаёт нативную вкладку CubixBestiary и ссылки addToTab, без дублирования статей.

- Бестиарий: единственная модель содержимого книги — сохранённый текст черновика; редактор, просмотр мира/статьи, облако, MCP и экспорт используют те же записи. Внешний каталог ресурсов больше не показывается как содержимое книги, только как явный импорт.

- Бестиарий: кнопка заполнения текущего .zs документированными статьями о ресурсах измерений. Существующие записи сохраняются побайтно, повторный импорт не дублирует статьи; сохранение в облако явное. Быстрый переход к ресурсам из перечня миров.

- 📖 Справочник ресурсов миров HiTech PC в книжном предпросмотре: 13 точных ID измерений, 158 записей с источниками, статусами подтверждения и точными NEI-иконками при доступности. Стандартная генерация модов не считается доказанной на сервере; данные не попадают в .zs и не применяются к Mobile.

- Опциональная first-party оболочка `APP_PUBLIC_URL/app/`: тот же опубликованный frontend на домене API для проверки стабильности Google-сессии без межсайтовой cookie. Ограниченный статический proxy и подписанная, привязанная к cookie OAuth-цель; прежний сайт и callback без миграции. Облако общее, локальные черновики остаются в своём origin.

- 📖 Бестиарий выглядит как раскрытая книга: обложка, двухстраничные листы, оглавление, навигация мир → биом → моб, перелистывание, поиск и мобильная одностраничная версия. Имена и иконки известных предметов берутся только по точному ID/meta из существующего NEI; неподтверждённое сохраняет исходное обозначение. Предпросмотр не создаёт и не изменяет записи .zs.

- Обновление сайта теперь обнаруживается статическим файлом версии без постоянных запросов к backend. Перезапуск только по кнопке с сохранением локальных черновиков; сессия подтверждается сервером без Google OAuth при действующей cookie. Временная недоступность БД не считается выходом; выбор другого Google-аккаунта отдельным действием.

- 📖 Бестиарий: отдельный книжный предпросмотр записей черновика, поиск и кнопка редактирования. MCP умеет читать, создавать и обновлять личные книги с проверкой версии; возвращает ссылки на просмотр и редактирование. Применение скриптов в игре не поддерживается.

- Редактор крафтов: список черновиков и шаблонов остаётся на экране при открытии рецепта из шаблона или серверного каталога. Неудачная загрузка (включая 401) не очищает уже загруженный список; добавлены объяснение причины и повторная загрузка.

- 📖 «Бестиарий»: отдельная мастерская .zs с формами по разделам CubixBestiary, эмодзи, точечными изменениями исходника, приватными облачными черновиками и скачиванием. В игру скрипты не отправляются.

- Вкладка CubixRPG заменена на «Сущности»: 48 известных ID в категориях драконы, боссы, мобы и прочее, отдельный справочник без подтверждения текущей доступности; сохранены все 16 карточек CubixRPG и фильтры редкости.

- Вкладка CubixRPG: справочник 16 боссов по возрастанию сложности, поиск по названию и Entity ID, фильтр редкости, известные параметры и материалы ритуалов; источник и неполные данные отмечены, без записи на игровой сервер и без редактирования лута.

- Ручной выбор этапа прямо по метке ресурса: 1–7, изменение и возврат автоматической оценки. Сохраняется для точного варианта на выбранном сервере; используется фильтрами и MCP без изменения игрового сервера.

- Расширены ориентиры развития для вариантов AE2/Extra Utilities, пчеловодства, генетики, Tinkers/ExtraTiC, микро-блоков, Chisel и точных Cubix-предметов. Диапазон типичной стадии отображается отдельно от точной оценки; MCP умеет отбирать индексируемые и неиндексируемые выходы по этапу.

- Семь этапов развития предметов: объяснимая оценка из семейств тиров, фактов, состава и экономики крафтов, сохранение на серверном томе с пересчётом по ревизиям; фильтр в базе ресурсов и MCP-проверка целевого этапа крафта.

- Вращаемый 3D-куб в превью черновиков HyperCube: выбор грани, количество ингредиентов и просмотр без изменения рецепта.

- MCP: библиотека правил проектирования крафтов по станциям и классам предметов, анализ геометрии, смысловых ролей и ценовых тиров; только рекомендации и чтение, без публикации.

- Если нет проверенной документации и назначение неизвестно или слишком общее, карточка использует реальные примеры рецептов сайта, отдельно отмечая локальный источник.

- Проверенные назначения предметов HiTech из документации модов и материалов CubixWorld: короткие описания, источники, дополнительные ярлыки и покрытие. Ручные поля не перезаписываются.

- Редактор ресурсов показывает актуальные автоматические свойства, роли, ярлыки и наблюдаемую палитру. Ручные переопределения сохраняются только при явном изменении или закреплении; можно вернуть Авто.

- В техразделе атласов показан список модов из каталога без ZIP-иконок, с поиском, счётчиками и пометкой загруженного архива.

- Цвета из резервного атласа интерфейса рассчитаны заранее и доступны серверу даже без исходных PNG; учитываются реальные доли пикселей и источник.

- Draft sidebar controls now fit the panel width: search, grouping, pagination and cloud export remain visible on narrow desktop and mobile layouts.
- Обычные рецепты теперь всегда показываются как 2×2 или 3×3; пустые клетки на экране не искажают исходный прямоугольный рецепт при сохранении. Кнопка настроек верстака вынесена в отдельную строку.
- Цвет иконки: доли оттенков и HEX из отображаемых спрайтов, включая безопасный визуальный fallback по registry/meta. Ярлыки `display_color`/`display_shade`, координаты с долями пикселей и отдельный подбор «По цвету» в UI/MCP.
- Серверный крафт можно открыть как несохранённую копию в редакторе и сохранить отдельным рецептом сайта/черновиком; оригинал и облако не перезаписываются автоматически. NEI учитывает зарегистрированные выходы серверного снимка отдельно от облака. Meta 32767 отображается и переносится как wildcard `:*`. Несовместимые условия, NBT и нераскрытые составы остаются для просмотра.
- Анализ палитр учитывает старые координаты Atlas v2 и актуальные ZIP-атласы, сохраняет приблизительные цвета отдельно от точных и диагностирует недоступные источники.
- Каталог рецептов раскрыт по умолчанию, чтобы переключатель «Облако / Сервер» был виден сразу.
- Черновики различают источник создания (MCP, вручную, неизвестный для старых записей): группировка, компактные бейджи, фильтр и соответствующий состав пакетной выгрузки. Источник задаётся сервером, сохраняется при редактировании, существующие записи не переписываются.
- Массовое обогащение ресурсов: расширенные категории, роли, формы и материалы, точный OreDict по варианту, фактические связи крафтов, фоновые наблюдения палитр и прогресс покрытия. Смысловой вектор обновляется по тем же данным; совпадение только по моду/цвету больше не выдаёт нерелевантные похожие предметы. Редкость не подменяется ценой. Ручные поля и аннотации MCP с проверкой ревизии.
- Синхронизация игрового каталога через MCP: отдельные неизменяемые снимки по источнику, пакетная загрузка 100 сводок/30 составов, проверка и атомарная активация полных снимков, поиск по серверным результатам. Облачные `.zs` и черновики не удаляются и не меняются. В каталоге крафтов появился источник «Сервер» с просмотром состава и статусом покрытия.
- Смысловые ярлыки различают пластины, броню, строительные полублоки и головки инструментов по контексту названия и registry ID.
- Активная база ресурсов: NEI, тематические направления и семейства модов/аддонов, объяснимые смысловые ярлыки и поиск похожих предметов, реальные цвета доступных иконок, локальные рецепты и минимальные цены, ручные аннотации с ревизией. MCP использует ту же структуру, отдельная историческая PostgreSQL база не нужна активному каталогу. Архив и данные сохранены.
- Компактное меню действий с крафтом: эмодзи, подсказки, вложенное меню сохранения, имя .zs по namespace мода, «Сохранить как», личные закреплённые шаблоны с выбором по умолчанию и откреплением без удаления файла.
- Расчётные минималки для всех индексируемых рецептов: рекурсивно, за штуку, минимум из известных вариантов, +X для неизвестных. Ручные цены из меню NEI хранятся отдельно, доступны в MCP как ожидающие переноса. Меню NEI компактное с эмодзи и подменю.
- В редакторе крафта добавлен живой калькулятор минимальных цен: стоимость ингредиентов и единицы результата, диапазоны альтернатив и X для неизвестных цен.
- MCP Streamable HTTP для ИИ: 17 инструментов поиска, цен, проверки, сохранения и выгрузки черновиков; ключи с отзывом, привязка к серверу и текущей роли, без публикации крафтов.
- Сцена мобильного гиперкуба размещена перед параметрами; размер учитывает высоту видимой области экрана, а зазор рассчитан на поворот углов; контейнер иконок сохраняет доступную высоту и прокрутку.
### Added
- Мобильный гиперкуб: редактирование всех 54 ячеек непосредственно на 3D-гранях, без дублирующей сетки; плавный поворот через requestAnimationFrame, актуальная подпись грани.
- Раздел задач: обычные задачи без предмета, эмодзи, группы чек-листов, вложенные подзадачи до 10 уровней, компактная доска и мобильная навигация.
- Хранилище задач: защита от циклов, устаревших сохранений, удаления родителя и потери записей при достижении лимита; существующие задачи остаются совместимыми.
- Техраздел: импорт минимальных цен предметов из MCP JSON с предпросмотром, режимами обновления и полной замены, проверкой ревизии и скачиванием сохранённых правил.
- NEI выводит минимальные цены за 64 и 1 предмет; учитываются registry, meta и NBT, конфликтующие правила не заменяются догадками. Цены хранятся отдельно для каждого сервера на постоянном томе Railway.
- В мобильном гиперкубе интерактивный CSS 3D-куб: вращение пальцем, цветные подписанные стороны, выбор грани без изменения матрицы рецепта.
- Настройка «Показывать кнопки ×N» в меню крафта; на телефоне по умолчанию остаются только компактные индикаторы стопок больше 1.
- Каталог рецептов отображает иконку, локализованное название результата, ID и количество; поиск учитывает русские и английские названия.
- Вид крафта выбирается в едином редакторе; варианты CubixCraft импортируются, сохраняются, включаются, отключаются и публикуются там же с явным подтверждением.
- Каталог рецептов: отбор по верстаку и моду результата, поиск, счётчики и пагинация, открытие выбранного рецепта в общем редакторе.
- Режим CubixCraft 9×9 в общем редакторе с единым NEI, собственным рецептом Astral, группой, количеством и маркером preferred. Старый раздел остаётся совместимым с существующими вариантами.
- Расширен редактор гиперкуба по ТЗ: время крафта, 24 ориентации, альтернативы с индивидуальными количествами, модификаторы CraftTweaker, сводка ресурсов и импорт неполных граней.
- Cubix Hypercube — шесть граней 3×3 в редакторе, переключение на телефоне, количество 1–64 и импорт/экспорт CubeWorkbench.addRecipe.
- Добавлен явный мобильный цикл выбора ингредиента: `useMobileItemPlacement` различает источник (NEI/избранное/сетка), режим панели (`auto`/`persistent`/`single`), сессию размещения и ожидаемый возврат. В режиме `auto` каталог временно скрывается после выбора и возвращается только после явного освобождения предмета, с восстановлением вкладки и размера листа.
- В настройки мобильного редактора добавлен раздел «После выбора предмета» с режимами «Автоматически», «Оставлять открытым» и «Закрывать». Значение хранится по пользователю и серверу с безопасным возвратом к `auto` при отсутствии или повреждении данных.
- Добавлены production-компонентные проверки цикла NEI/избранного: многократное размещение, безопасное освобождение фоном/кнопкой, отмена при смене панели/рецепта/сервера, восстановление состояния каталога, 20 быстрых циклов и синтетическая проверка pen hover.
- Расширен production-компонентный мобильный visual harness: он проверяет принадлежность NEI-иконок своим строкам, фильтры модов, touch-прокрутку черновиков, переход к шаблонам, drag-метрики bottom sheet и несколько DPR; диагностика IconScaleLab включает эти безопасные данные без cookies, токенов и содержимого форм.
- Добавлены понятные мобильные подсказки: обычный touch выполняет действие без tooltip, удержание показывает описание, mouse/pen hover используют задержку, а клавиатурный focus сохраняет доступность и видимую рамку.
- Переработана мобильная оболочка редактора крафтов: редактор теперь занимает один viewport, а NEI, избранное, черновики и файловые действия открываются через взаимно исключающие bottom sheets с нижней навигацией, локальной прокруткой и сохранением состояния.
- Добавлены компактный мобильный header, permission-aware навигация, session-память высоты листов, visualViewport-подстройка под клавиатуру/адресную строку и отдельная мобильная ветка без изменения desktop-композиции.
- Мобильный фильтр модов переведён в near-full-screen portal-панель с непрозрачным фоном, тремя массовыми действиями в одной строке, прокручиваемым списком и сохранением поиска.
- Добавлен единый `ItemSprite` и нормализатор `spriteGeometry` для CSS-спрайтов атласа, обычных/анимированных изображений и fallback-иконок; исходные прямоугольники теперь приводятся к пиксельным координатам до единственного расчёта масштаба поверхности.
- В `IconScaleLab` добавлена автоматическая диагностика реального DOM: DPR, visualViewport, computed styles, transform, stacking-context цепочки, пересечения, ошибки центрирования и экспорт JSON через скачивание, clipboard или экранный отчёт.
- Добавлены воспроизводимый `mobile-icon-visual-harness.html`, Playwright-скрипт с проверками viewport/DPR и независимый Pillow-аудит атласа с alpha bounds и synthetic neighbor-leakage тестом.
- Browse the standard NEI catalog by collapsed mod groups with independent pages. Search still shows one flat grid and clearing the query collapses all groups.
- Added a searchable NEI mod multi-select filter with per-server/user persistence, quick single-mod selection, independent item-search filtering, portal dropdown behavior, and empty states.

### Fixed
- Компактная панель параметров CubixCraft и исправленное размещение слота результата справа в 9×9, включая узкие телефоны. Панель гиперкуба больше не пересекается с кнопкой меню.
- Удалены устаревшие вкладки быстрого режима и CubixCraft, их runtime-оверлеи; сохранён доступ к старым локальным черновикам и вариантам.
- Публикация CubixCraft перечитывает текущий .zs, не затрагивает посторонние рецепты и комментарии, а повреждённое хранилище вариантов не перезаписывается.
- Количество результата обычных рецептов (1–64) сохраняется при импорте, редактировании и экспорте; поддержаны пространства имён ProjectRed с символом | без смешивания с альтернативами ингредиентов.
- Удалена постоянная кнопка закрепления из мобильных заголовков; её поведение перенесено в единую пользовательскую настройку, чтобы NEI и избранное не управлялись конкурирующими механизмами.
- Исправлено освобождение выбранного предмета: учитываются primary pointer, pointerId, движение, multitouch, pointercancel, drag/scroll и composedPath; ячейки, кнопки, формы, нижняя навигация и открытые панели не считаются безопасным фоном.
- Исправлена поддержка pen hover: pointerenter/move стилуса без контакта показывают лёгкую подсказку без выбора предмета, pointerdown отменяет hover, а touch сохраняет long-press поведение.
- В compact NEI уплотнены строки заголовка и поиска, фильтр модов перенесён в header, а действие «Свернуть всё» показывается только при раскрытых группах. В успешной загрузке избранного убрана постоянная строка статуса; ошибки и повторная попытка сохранены.
- Исправлено центрирование иконок в строках портального `NeiModFilter`: ограничены grid tracks контейнера, поэтому atlas/img/fallback-варианты больше не раздвигают 24px viewport и не получают смещение без отрицательных margin или ручных translate.
- Исправлено смещение иконки группы NEI: вложенный `ItemSprite` больше не наследует абсолютное размещение поверхности внутри 22px viewport и не вырывается в центр списка; добавлены локальный containing block, clipping и центрирование без изменения пользовательских surface-настроек.
- Исправлено запаздывание bottom sheet: drag-фаза теперь обновляет высоту через единичный `requestAnimationFrame` без постоянного `transition`, layout измеряется один раз на захвате, а release/cancel/blur/orientation корректно завершают идемпотентный snap.
- Исправлена прокрутка черновиков: `draft-item-list` стал единственным constrained scroll owner с flex/min-height цепочкой до панели, последний предмет доступен в compact/medium/expanded, а шаблоны выбранного предмета открываются отдельным уровнем с возвратом и сохранением scrollTop.
- Исправлено геометрическое смещение предметов черновиков: внешний `.draft-item-button` теперь использует ту же `--icon-draft-items-cell`, что и внутренний слой, а явные `minmax(0, 1fr)` tracks исключают implicit-track offset; измеренная ошибка центра стала 0/0 px.
- Для коротких viewport установлен только внешний минимальный размер draft bottom sheet; прежнее внутреннее ограничение `workspace-panel-shell` удалено, поэтому список не растягивает панель своим intrinsic-размером.
- Изолированы слои мобильного рабочего пространства: редактор, активный bottom sheet, навигация и модальные слои получили локальные stacking contexts; скрытый редактор больше не принимает pointer events поверх открытой панели.
- Кнопки настроек иконок перенесены в панели инструментов craft/NEI/favorites/drafts и меню результата, поэтому больше не лежат поверх предметов, счётчиков и кнопки `…`; старые surface-настройки и значения пользователя сохранены.
- Убрано повторное масштабирование atlas-иконок из мобильных и legacy CSS-правил; сетка, output, черновики, NEI, CubixCraft и диагностические preview используют одну геометрическую модель без произвольных компенсационных смещений.
- Backend metadata для itempanel и ZIP atlas теперь явно содержит natural page dimensions и coordinate space, сохраняя pixel-coordinate совместимость со старыми индексами.
- Keep draft preview edits when opening the recipe editor, clear bulk selection, and block duplicate cloud submissions.
- Reconnect mobile navigation to the item database, restore mobile editing actions, and paginate the CubixCraft catalog.
- Keep header controls, NEI, settings and mod replacement usable in constrained layouts. Restore keyboard access to file inputs and settings.
- Match NEI metadata, synchronize favorite tabs, and avoid duplicate scans and stale item lookups.
- Scope catalog operations and price imports to the selected server. Keep the prior production catalog available for reading.
- Retry auth database initialization after cold starts and preserve sessions during temporary database outages.
- Close idle PostgreSQL connections after auth and Item Intelligence operations so Railway Serverless can suspend the backend and database between visits.
- Restored the `dataclasses.field` import required by active recipe domain models after unused-model cleanup; backend startup now completes again.
- Removed unused auction workspace components, dead backend DTOs/helpers, stale workspace-layout fields, and the unused `authlib` dependency; preserved runtime data, user-authored scripts, and deployment artifacts for explicit review.
- Fixed editing NBT recipe drafts from the Drafts workspace by initializing the item-panel raw lookup before title and recipe-grid resolution runs.
- Fixed the React `#185` NEI crash by preventing equivalent icon-mod selection and tooltip-position state updates from starting a render loop while item icons load.
- Fixed the NEI held-item cursor drifting to the bottom of the workspace after icon-placement CSS changes by keeping its viewport-fixed positioning intact.
- Fixed the production NEI repeat-click crash (`Cannot access 'Vd' before initialization`) by keeping the Atlas registry readiness calculation inside its memoized lookup builder.
- Fixed energy-bearing recipe ingredients by converting live charge/energy NBT to wildcard CraftTweaker item references during recipe insertion, while preserving full NBT for NEI display and the NBT editor.
- Added a golden script-safety rule enforced in both frontend source generation and backend recipe rendering, with regression tests preventing live energy NBT from entering `.zs` files.
- Сделал панель управления выбранным лотом липкой при прокрутке: она остаётся видимой, а длинное содержимое прокручивается внутри панели; на узких экранах сохраняется обычная вертикальная компоновка.

### Added
- Добавил экспериментальную вкладку «Крафты — быстрый режим»: она использует тот же редактор, но компактную постраничную NEI-панель с изображениями из общей SQLite-базы, общей для серверов.
- Ускорил переключение вкладок избранного NEI: выбранная вкладка меняется локально без немедленной перерисовки всего редактора, а сохранение профиля остаётся отложенным.
- Добавил ПКМ по вкладке избранного для смены имени и иконки из доступных предметов NEI; имя вкладки также остаётся доступно при наведении.
- Нормализовал размер иконок вкладок и убрал лишние успешные сообщения «Настройки сохранены» и «Избранное сохранено».
- Исправил компоновку объединённого окна: избранное и черновики слева, NEI и крафты выбранного черновика справа теперь идут независимыми вертикальными стеками; нижняя левая панель больше не ждёт высоту правого NEI, а центр получил больше ширины.
- Уплотнил объединённое окно крафтов: боковые панели теперь занимают высоту по содержимому и идут сверху последовательно, их колонки подстраиваются под набор предметов, а центральный редактор и список файлов больше не растягиваются пустым пространством; глобальная верхняя навигация стала тоньше.
- Объединил редактор крафтов, компактный NEI, избранное NEI, список черновиков и крафты выбранного черновика в одну пятизонную рабочую область; сохранена отдельная вкладка «Черновики» для переходного периода.
- Добавил иконки вкладок избранного NEI с выбором из предметов или перетаскиванием, при этом имя вкладки остаётся доступным через `aria-label` и подсказку.
- Добавил автосохранение сортировки и группировки черновиков в аккаунт с локальным fallback, пагинацию крафтов и редактируемое превью рецепта.
- Added authenticated per-server persistence for recipe-draft sort/group preferences, keyed by normalized user email and written atomically through `/api/recipe-drafts/preferences`.
- Added local icon-surface settings menus for NEI, favorites, drafts, crafting, tasks, Auctions, CubixCraft, and mobile surfaces, including per-recipe icons in the draft list. Changes apply live, while explicit global save, cancel, surface/profile reset, desktop/mobile profiles, native modal focus handling, transparent backdrop, draggable/resizable window controls, and backward-compatible advanced layout settings keep persistence predictable.
- Preserved canonical/case-sensitive CraftTweaker item IDs across parsing, itempanel catalog generation, recipe editing, wildcard rendering, and bundled catalog fallback while keeping lowercase lookup keys and invalidating previous backend and browser item catalog cache formats.
- Added shared icon placement variables and a final placement stylesheet so icon-surface `grid`, `absolute`, `wrapper`, and `scale` settings now control the real NEI, draft, recipe-grid, CubixCraft, held-item, task, and Auctions slots instead of only the settings preview.
- Added a fingerprinted per-server item catalog cache that atomically stores catalog entries and invalidates when CSV, SNBT, OreDict, or icon sources change; unchanged startup loads now skip repeated icon URL resolution.
- Added session-scoped auth hydration for page reloads and a lightweight item-catalog fingerprint endpoint; a warm F5 now keeps the workspace visible while auth refreshes in the background and skips the full catalog download when its sources are unchanged.
- Added a server-and-user scoped browser bootstrap cache for NEI favorites: the last confirmed profile is restored immediately after F5, persisted in localStorage with an IndexedDB copy, and refreshed from the backend in the background.
- Added a server-and-user scoped IndexedDB snapshot for the full NEI item catalog, so the catalog can be restored before the backend refresh even when the large localStorage snapshot cannot fit in quota.
- Added the first Atlas v2 slice: one shared multi-source candidate selector now combines primary itempanel, ZIP x32/x256, and direct fallback icons, prefers good candidates over question/empty icons, respects the requested size, and keeps URL/server normalization in one service. CubixCraft, the main editor, and the item database use it; atlas manifests now include quality/source metadata.
- Added the first Atlas v2 backend revision layer: per-server background snapshot builds write immutable ready artifacts and publish them through an atomic `current.json` pointer, with metadata/index/candidate/page APIs and explicit root-admin activation; legacy atlas endpoints remain unchanged.
- Added a unified backend Atlas v2 registry that maps ZIP icon entries from every generated x32/x256 page to item-catalog raws during revision builds, publishes completeness statistics, and lets the main editor, CubixCraft, and the item database share the same mapping.
- Connected the frontend Atlas lookup to the active Atlas v2 index: primary candidates now use immutable revisioned page URLs when available, with legacy itempanel/mod/fallback sources preserved as compatibility fallbacks.
- Added a guarded root-admin Atlas v2 revision-prune endpoint that removes only old ready artifacts while preserving the active and recent revisions.
- Moved ZIP/mod-icon atlas generation out of the HTTP request into a background job with status polling; the completed job now triggers a fresh Atlas v2 snapshot and no longer returns a stale manifest while rebuilding.
- Restored the focused drafts workspace behavior from the archived version: exact NBT variant matching, per-card raw output details, primary-recipe ★ selection, Ctrl/⌘ multi-selection, and batch draft export without changing saved recipe data.
- Added immediate bundled itempanel catalog rendering while the backend catalog refreshes in the background, so NEI cells are present before API metadata or icon assets finish loading.
- Added revisioned server-side mod atlas publications and browser Cache Storage for the manifest plus every generated x32/x256 atlas page, so additional pages reuse local cached object URLs after reloads.
- Completed lazy mod-atlas page caching: the browser stores only the manifest at startup and Cache Storage captures x32/x256 (and future) atlas pages on their first real request, avoiding eager downloads of unused pages.
- Added persistent server/browser caching for the published itempanel atlas: the backend builds it once per server source snapshot, clients show the cached atlas immediately on reload, and the browser no longer rebuilds it by merging mod atlases on every page load.
- Reworked the Auctions frontend toward a local day-folder command planner: added day-folder state/types/helpers, a ribbon menu, day folder grid, selected-day details panel, normal/expert mode, lazy price graph rendering, and focused day-folder tests while preserving existing `/aca` command generation.
- Changed the Auctions workspace into an explicit three-level structure: folder list, opened folder with auction lots, and opened auction lot with preview/content/control/NEI zones.
- Added `/data`-backed backend persistence for the Auctions planner under `/data/.cubixrecipes_admin/servers/{server_id}/auction_planner.json` when a backend data volume is configured, with frontend load/autosave through `/api/admin/auction-planner` so local folders/lots survive reloads and deploys.
- Changed the Auctions ribbon so each top tab shows only its relevant groups instead of dumping creation, prices, lots, IDs, commands, planner, and mode controls together.
- Added an editable Auctions graph panel under the `Графики` ribbon tab, with graph curve persistence in the planner state.
- Updated Auctions graphs to show all currencies together or one currency at a time, include static planned-folder points, show point dates on hover, open auction lists from graph points with right click, and allow editable points to move by day and percentage.
- Added Auctions graph wipe-date controls, three 30-day calendar zones with date-range labels, and per-point duration lines that show how long auction lots occupy the wipe timeline.
- Improved Auctions graph readability in dark theme with brighter SVG labels, label backplates, clearer grid contrast, and cleaner point captions.
- Added graph point management for merged auction dates: right-click lists folders/auctions, graph points can be moved by day/percentage, auctions can be opened for editing or duplicated into a new folder, and folders can receive one color tag that tints graph points.
- Added a dedicated Auctions global graph workspace with a folder queue/status sidebar so the `Графики` tab no longer mixes in the selected-day detail panel.
- Extracted the Auctions central workspace composition into `AuctionWorkspaceView`, keeping `/aca` generation in the builder while reducing the oversized builder module.
- Added a selected-lot quick settings side panel for opened Auctions folders, with immediate apply/save for lot name, description, currency, price, duration, status, and server ID edits.
- Added Auctions ribbon start/end time controls beside the timezone selector; the end time now drives the day duration, including overnight ranges.
- Added a unit-aware Auctions duration picker with day/hour/minute modes that stays synced both ways with the end-time control.
- Changed Auctions folder cards to display duration as compact days, hours, and minutes instead of raw minutes.
- Added a saved Auctions command-generation profile stored in backend data, with one selected mode, status filters, player/nick target, editable command templates, per-command ordering, custom commands, generated preview, and direct download.
- Polished the Auctions folder cards and command generator modal so folder rows read cleaner and the generator keeps controls/preview inside the visible dialog.
- Made the Auctions command generator modal near full-screen and compacted command rows for denser editing.
- Updated the Auctions command generator so modes can be created, renamed, and deleted down to zero; each mode can generate commands grouped or as a per-lot cycle; obsolete ID-row, inventory-clear, and built-in give-item templates are removed from saved profiles.
- Added a command-generator variable help panel, colored multi-status filter chips, and a per-lot `Добавить предмет` quick setting that controls whether `/aca addItem` is generated for that specific lot.
- Added a persistent left-side Auctions lot database with a compact 4x16 icon grid, search, currency-colored borders, hover details, detached lot creation, and drag/drop into any visible day folder.
- Restyled Auctions folder cards into a neon folder-shaped shell with a real tab, stronger selected/normal states, and five lot-item preview slots.
- Fixed Auctions lot database syncing so typing a lot description updates the existing record instead of creating duplicates, and moved database deletion into a right-click context menu.
- Added automatic cleanup for old Auctions lot-database clones created by per-letter description edits, keeping the newest matching lot record.
- Made per-lot Auctions `Commands` buttons open the full command generator scoped to only that selected lot.
- Changed auction lot naming so the first item in the lot becomes the auction name; item order can be changed with up/down controls and later items do not affect the name.
- Polished the Auctions day-folder screen: folder cards now use aligned label/value rows, wider readable columns, cleaner actions, and a steadier right-side folder settings panel.
- Added admin-configurable icon surfaces for Auctions preview, lot items, and the Auctions NEI picker.
- Added regular blue vs planned purple auction folder categories; planned folders hide fixed dates, use repeat settings, and ignore global price graphs.
- Added a context-only Auctions status bar for folder list, opened folder, and opened lot views without technical CPU/memory-style metrics.
- Added an opened day-folder view for Auctions so a day folder can show its internal auction drafts, selected draft, item/setting/command shortcuts, missing server-ID status, and NBT warnings.
- Removed the old permanent lower Auctions editor/command-preview area so the day-folder workspace no longer renders legacy panels below the main layout.
- Added an Auctions workspace with planned/repeating auction setup, timezone-aware `/aca` command generation, draggable 90-day price curves for VAULT/DONATE/BONUS, NEI/catalog item picking, NBT item warnings with command exclusion, and extensionless command-file download.
- Changed the Auctions generator to a staged server-ID workflow: create empty slots first, enter generated server IDs, then generate item insertion and final configuration/schedule commands for new or existing auctions.
- Changed Auctions pricing so start price belongs to the whole lot, not to individual items; the 90-day graph applies its multiplier to the lot start price.
- Changed the Auctions price graph to draw a smooth equalizer-style curve through auction date control points instead of sharp 90-day spike segments.
- Added an Auctions graph price preview: repeat occurrences are shown as read-only markers, while repeating auctions keep a constant price from the first graph point because the server repeat command cannot change price per occurrence.
- Added auction-only hover/focus help popovers for panels and fields, including explanations and examples for local labels, server IDs, graph percentages, item prices, and command-file steps.
- Added an auction plan inventory preview plus an auction-local admin setting that caps how many items can be added to one auction.
- Changed the Auctions items/file view into a single workspace with the NEI catalog beside the selected auction's internal inventory.
- Added a diagnostics item case-alias panel component, moving the alias report, FML log upload, manual alias form, and missing-item list out of the main app page shell.
- Added a diagnostics mod-icons panel component, moving archive upload/status and atlas preview UI out of the main app page shell.
- Added a diagnostics mod replacement panel component, moving the bulk mod replacement UI and mapping table out of the main app page shell.
- Added an item-catalog texture tools component, moving itempanel icon-cache mod selection and loading controls out of the main app page shell.
- Added a diagnostics access panel component, moving the technical-panel personnel/whitelist/role-reference layout out of the main app page shell.
- Added a diagnostics recipe panel component, moving the technical-panel recipe/grid/output diagnostics section out of the main app page shell.
- Added a diagnostics overview panel component, moving the technical-panel status/quick-debug overview out of the main app page shell.
- Added a diagnostics runtime panel component, moving the technical-panel runtime/status section out of the main app page shell.
- Added a diagnostics logs panel component, moving the technical-panel logs section and its filter UI out of the main app page shell.
- Added a diagnostics debug-events list component and moved debug event rendering/types out of the main app page shell.
- Added a dedicated diagnostics technical-panel shell component, moving sidebar section navigation and the wipe-update action out of the main app page shell.
- Added a dedicated settings feature component for the global settings modal, moving UI/debug/NEI preference presentation out of the main app page shell.
- Added an app-shell navigation boundary with product-oriented workspace labels, a reusable desktop workspace nav component, and a dedicated active-server chip outside the recipe page shell.
- Added mobile NEI item context-menu actions for opening an item's recipe and viewing where the item is used from the long-press `...` menu.
- Added separate desktop and mobile icon-surface profiles, selectable from the admin icon settings panel.
- Added admin-configurable icon surface settings for NEI, favorites, drafts, craft grids, outputs, tasks, and mobile held/inspection previews, with live previews and shared CSS variables.
- Added a temporary technical-panel icon scale lab with 64 real-icon variants for comparing small-cell centering and sizing strategies.
- Added modular NEI/favorites icon-cell UI with browser-style favorite tabs, a `+` tab creator, hidden `...` favorite settings, mobile long-press item inspection, and `...` item actions for NEI/favorites.
- Added a mobile app drawer with workspace navigation, server switch, language, settings, logout, and editor tools, plus NEI/Favorites tab switching in the recipe workspace.
- Added a dedicated mobile stylesheet for phone/tablet recipe editing, with touch-sized craft grid/NEI controls, stacked editor/search layout, mobile modal sizing, and a touch-visible selected-item bar for NEI insertion.
- Extracted recipe matrix helper logic from `App.tsx` into `frontend/src/features/recipe-editor/recipeMatrix.ts` with focused unit coverage.
- Split the frontend API client from one oversized `services/api.ts` file into domain modules under `frontend/src/services/api/` while preserving the existing `services/api` import path.
- Added governance rules for file-size limits, repeatable-task script automation, and test-first development, plus reusable `file-size-guard` / `script-automation` skills and `scripts/check_file_sizes.py`.
- Added `.agents/knowledge_tree.md` as the primary structured project knowledge source, plus a local `knowledge-tree` skill and AGENTS rule requiring future tasks to consult and maintain it.
- Added multi-server architecture with server selection, creation, renaming, and deletion support. Each server has fully isolated data (scripts, mods, item catalog, oredict, custom items, recipe tasks, draft templates, and favorites) stored under `.cubixrecipes_admin/servers/{server_id}/`.
- Added automatic backwards-compatible migration of legacy configuration and data files into the default **HiTech** server context on the first run.
- Added ContextProxy and PathProxy dynamic routing based on the `X-Server-Id` request header to allow backend routes to work seamlessly without modifying their internal logic.
- Added a premium, modern server select grid screen with sleek futuristic gradients, glowing hover states, and smooth card transition animations.

### Fixed
- Fixed item hover tooltips being clipped by NEI, favorites, recipe-grid, draft, search, and task scroll containers; desktop tooltips now render in a viewport-bound overlay that flips sides near the window edge, while mobile long-press inspection remains unchanged.
- Fixed the admin icon settings grid and Auctions NEI picker sizing: center-mode buttons now wrap instead of overlapping, and the opened-lot NEI catalog uses exact square cells with zero button padding from the `auctionNei` icon-surface settings instead of stretching columns.
- Fixed saved Auctions command-generator modes after deploy/reload: disabled command checkboxes now stay disabled through frontend/backend normalization, and saved profiles are not dropped when remote day folders are empty.
- Made Auctions folder cards show currency beside start price and bid step, show each lot description directly in the opened-folder list, and mark missing descriptions as high-risk warnings.
- Removed top-ribbon apply/delete clutter from opened Auctions lot lists: day deletion now appears only on the folder grid, and explicit apply lives on the selected-lot quick panel.
- Simplified the Auctions command ribbon to working generate/download actions and shows the tab only on the day-folder grid.
- Made the Auctions planner refresh newer server state in already-open tabs when they have no unsaved local edits, so explicit lot apply/save changes propagate without a manual page reload.
- Fixed mixed-currency Auctions folders: folder currency is now treated as the default for new lots, folder cards/details show actual lot currencies, and graph placement conflicts use the real currencies inside lots.
- Fixed Auctions graph point movement so dragged points keep moving across rerenders, cannot merge onto an occupied day with the same folder category and currency, and no longer keep menu drag/drop code for splitting or merging folders.
- Fixed Auctions graph day indexing so graph percentages are read from the same calendar day after releasing a dragged point, even when the graph start value contains a non-midnight time.
- Optimized Auctions graph dragging by rendering movement through a local SVG preview, preserving the pointer grab offset, committing the last visible preview instead of recalculating on pointer-up, keeping percentage changes when an invalid day drop snaps back, and running the placement check only once on pointer release.
- Fixed Auctions graph point badges so merged points count unique folders, not auctions inside those folders, and the point context menu now groups lots under their folder.
- Fixed Android Chrome mobile craft-board icon centering by using explicit absolute centering for craft grid and output icons in touch layouts.
- Fixed phone icon settings opening on the desktop profile and removed hidden narrow-screen caps that made 9x9 craft/output sizes differ from the mobile settings preview.
- Fixed mobile craft output atlas icons being cropped by icon-size settings, which could make the real phone view appear offset compared with the mobile icon-settings preview.
- Reworked the craft-board settings trigger into a compact 2x2 status/settings button so it no longer overlaps the recipe board on mobile.
- Reduced the mobile 9x9 craft-board footprint so the output side no longer gets clipped on narrow phone screens.
- Made the mobile editor more compact without shrinking NEI item cells: NEI/Favorites tabs are flatter, the mobile NEI heading is hidden, search is smaller, and recipe navigation stays compact below the craft board.
- Changed the default NEI page size to 32 items and replaced the manual page-size input with a dropdown of fixed options.
- Added symbol-coded craft settings inside the craft-board `...` menu for grid size, recipe type, and binding mode, with green active and red inactive states.
- Applied the selected icon-lab variants: #64 for compact 9x9 craft-grid icons and #52 for 9x9 draft preview icons.
- Fixed mobile NEI long-press behavior so item text no longer gets selected, touch long-press no longer opens the full action menu accidentally, and item-cell `...` actions are hidden on touch screens while remaining available from the mobile item tooltip.
- Removed the hardcoded `1.7.10 - 1.12.2` badges from server selection cards.
- Fixed mobile recipe editor layout issues where header actions squeezed panel titles into vertical text, workspace tabs overlapped, craft board controls left too much empty space, and hover tooltips/held cursor appeared on touch screens.
- Simplified the mobile editor workspace into a craft-first flow: recipe file tools move into the app drawer, NEI favorites move into a tab next to NEI, the craft board keeps output to the right, and NEI remains below the craft area.
- Fixed atlas/icon mismatch when switching between different servers by making item catalog and atlas useEffect hooks re-run on server change, appending active server ID as a cache-busting query parameter to image/atlas URLs, and allowing the backend context middleware to resolve server ID from query parameters.
- Fixed multi-server itempanel fallback and cache isolation: the default server can still read the project root itempanel catalog until a server-specific catalog is uploaded, frontend itempanel/icon caches are scoped by server, project settings rescan no longer calls a removed SNBT helper, and the craft table draft can stay shared across servers through a local setting.

- Added recipe navigation arrows (◀ N/M ▶) at the bottom of the craft board, always visible; arrows are active when multiple recipes exist for the same output, showing 1/1 when there is only one.
- Fixed cloud file download filename: exposed `Content-Disposition` header via CORS `expose_headers` so the browser now receives and uses the actual filename from the server instead of falling back to `download.zs`.
- Исправлено группирование и обновление списка в панели черновиков: переработана функция группировки `groupedDraftItems` для объединения элементов под уникальными ключами с помощью `Map`, что предотвращает появление дубликатов React-ключей и решает проблему дублирования/наложения списков при переключении групп.
- Устранено дублирование и объединение имен пользователей через запятую при группировке по персоналу («По персоналу»): теперь каждый автор отображается в виде отдельной группы со своим списком предметов.
- Исправлен тест обновления вайпа `wipe update modal exposes csv icons atlas json and merge steps` в связи с добавлением шага oredict.txt.

- Added moderator/admin NEI favorites stored in `data/nei_favorites.json`, with named tabs, hover+hotkey toggling, configurable favorite hotkey, and per-user NEI hidden-pattern filters.
- Added a configurable NEI page size setting, reusable item tooltips across NEI/grids/tasks, and NEI context-menu task status.
- Added task default templates with a one-click NEI "add task by template" action that keeps the current workspace open.
- Added a craft-board overflow menu for output details plus copy/paste of the current craft body while preserving each recipe output.
- Added archive download/delete/cleanup actions to the admin atlas panel and moved itempanel CSV upload out of that panel.
- Added wider task edit dialogs with computed deadline-day counters, searchable user pickers for assignees/helpers, and an `Open recipe` task action.
- Added task-card deletion controls, modal task editing with status changes, and a `Готово` column cleanup action for the admin `Задачи` board.
- Added task item search/prefill for the admin `Задачи` board, including icon-backed item selection, automatic title filling, today-default deadlines, and a NEI context-menu action to start a task from an item.
- Added an admin-only `Задачи` workspace with four kanban columns, compact expandable item task cards, drag-and-drop status movement, free/sorted board modes, priorities, deadlines, estimated days, assignees, helpers, and backend-backed shared task storage.
- Added persistent `/data`-backed itempanel merge storage under `.cubixrecipes_admin/itempanel`, so uploaded itempanel data and generated `itempanel_merged.csv` survive deploys when the project config is on the Railway volume.
- Added a `Техническая панель` workspace for admin/operator technical flows: mod icon ZIPs, itempanel CSV/atlas controls, roles, whitelist, debug data, and a temporary lowercase-to-original-case item/entity alias report generated from uploaded cloud `.zs` files or `fml-client-latest.log`, with an editable on-site alias table used when inserting recipe items.
- Added per-output recipe removal templates for Minecraft 1.7.10 style scripts, including `recipes.remove({output_wildcard})`, exact/meta-0 removal, shaped/shapeless removal templates, and custom local template storage.
- Added a local `.zs` editor/save chooser so edited recipes can be downloaded, appended to a loaded site-local file, or replace the matching block in that loaded file without using cloud storage.
- Added admin `itempanel.csv` upload support, refreshing the backend itempanel catalog/atlas from the admin UI.
- Added a step-by-step `Обновление вайпа` admin window for uploading itempanel CSV, post-line `itempanel.json` SNBT data, mod icon ZIPs, regenerating atlases, explicitly merging files, opening `itempanel_merged.csv`, and checking the combined item catalog.
- Added a backend combined item catalog that merges `itempanel.csv`, `itempanel.json` SNBT tags, and itempanel icon availability so NBT variants can appear in NEI as `.withTag(...)` entries and open as populated NBT trees.
- Added admin-managed whitelist mode: when enabled, non-admin accounts outside the whitelist see an access banner instead of the app.
- Added configurable 9x9 Avaritia visual grouping: every 3x3 block is separated and the gap is saved in UI preferences.
- Added Railway/backend volume-aware project config defaults: mounted `/data` storage is used for runtime config, default `.zs` scripts, admin backups, generated mod atlases, and shared recipe draft templates.
- Added backend-backed recipe draft templates so moderators see only their own drafts while admins can browse and remove all saved templates.
- Added a redesigned custom item/NBT editor with comment fields, local hash-based custom items, backend custom-item storage under `.cubixrecipes_admin/custom_items`, custom-item selection from the NEI context menu, and `Ctrl+Right Click` editing for NEI, craft-grid cells, and craft output.
- Added `2x2` recipe editing, `ct_shapeless` recipe parsing/rendering, and a strict placement mode that preserves empty grid borders when admins need exact shaped positioning.
- Added admin-only mod icon controls for `.zip` uploads with strict `modid_x32.png` / `modid_x256.png` validation and per-size atlas generation, plus `Облако` for listing, downloading, renaming, and deleting all managed `.zs` files.
- Added hidden ROOT-only `Ctrl+B` backup access inside `Облако`; `.zs` backups are written under `.cubixrecipes_admin`, excluded from normal cloud listings and recipe scans, and remain isolated when admins delete files.

### Fixed
- Добавлено окно разрешения конфликтов сохранения рецептов: перед записью рецепта в облако фронтенд проверяет, существует ли рецепт для данного предмета в файлах проекта, и предлагает пользователю перезаписать существующий рецепт, сохранить его как дополнительный или записать в отдельный файл, перечисляя все файлы, в которых рецепт найден.
- Made dropdown-style action menus close after selecting an action or clicking outside, and widened the Custom item editor with a card-based NBT tree layout.
- Preserved itempanel CSV order in the backend item catalog so NEI follows the same ordering as the itempanel source.
- Made task "Open recipe" create an editable blank recipe with the task item as output when no existing recipe is found.
- Kept local uploaded draft recipe lookups fresh for R/U hotkeys after importing `.zs` files.
- Moved `Обновление вайпа` into the left technical sidebar so the wipe workflow is separated from regular mod-icon upload actions.
- Made the custom item editor wider and reordered it into an NBT-first layout with compact save/details panels.
- Replaced the old binary itempanel NBT merge path with explicit backend CSV + line-based `itempanel.json` SNBT merging that writes `itempanel_merged.csv` only after the admin clicks `Объединить файлы`.
- Added backend support for importing SNBT `tag:{...}` data from `itempanel_merged.csv`, so CSV-embedded NBT is imported as `.withTag(...)` variants while CSV/meta-only rows no longer count as real NBT.
- Treat NEI NBT outlines as real `.withTag(...)`/`nbt_raw` markers only, so meta-only item variants no longer receive the yellow NBT border.
- Added independent NEI/draft item markers: recipe availability controls green/red fill, while NBT presence controls yellow/red outline; item search suggestions now preserve `.withTag(...)` values when opening the NBT editor.
- Made craft grids render generated mod-icon atlas sprites too, so items dragged from NEI no longer turn into `?` in recipe cells when their icon exists only in the uploaded mod atlas layer.
- Restored the static base itempanel atlas fallback when the backend itempanel atlas is empty, so default NEI icons remain visible while uploaded mod-icon atlases override them where available.
- Restored NEI, draft, and craft-grid item icon display after combined item catalog loading by returning `icon_url` with catalog rows and refreshing stale frontend missing-icon cache entries.
- Exposed the active cloud `scripts_dir` in the Cloud workspace, warning admins when it points at volatile container storage and adding a one-click switch to `/data/scripts`.
- Renamed `Облако .zs` to `Облако`, separated recipe history buttons from similar-recipe navigation, disabled empty history actions, and moved recipe removal/template controls into output detail settings.
- Updated generated shaped/extreme recipe output to place the matrix opening bracket after the output comma and render rows on separate lines, matching the requested 1.7.10 script style.
- Normalized itempanel atlas sprites by trimming transparent PNG padding before centering them in 32x32 tiles, removing manual preview offsets for Minecraft block icons.
- Centered draft-template item icons and made the saved-template preview frame fixed-size across 2x2, 3x3, and 9x9 recipes while scaling only the inner craft grid.
- Polished recipe editor/debug UX: clamped custom context menus to the viewport, made right-click release held items without opening the browser menu, removed the redundant output raw field, restyled the craft output slot, scaled 9x9 draft previews to fit, removed the top-bar language caption, and expanded admin debug into a sectioned workspace with category/level filters.
- Reworked the `Черновики` workspace to show only saved recipe-template outputs by default, removed the draft-only checkbox, and replaced accidental card-open behavior with an inline preview plus explicit `Редактировать рецепт` actions.
- Made `Файлы рецептов` download/upload actions operate on uploaded `.zs` files instead of the currently edited recipe, with overwrite/merge/cancel handling for cloud filename conflicts.
- Optimized held item cursor movement so mouse tracking updates the cursor DOM node with `requestAnimationFrame` instead of re-rendering the whole React app on every pointer move.
- Connected generated mod icon atlases to itempanel/NEI display matching and removed the admin preview cap so all generated icons are visible.
- Packed uploaded mod icon ZIPs into shared per-size atlas pages, filling one atlas before creating the next instead of generating separate underfilled atlases per mod.
- Replaced the browser path prompt for `Выгрузить в Облако` with a controlled filename modal and restricted recipe save-as writes to safe `.zs` filenames inside `scripts_dir`.
- Reworked `Файлы рецептов` uploads with checkbox multi-select actions for downloading/deleting selected `.zs` drafts and renamed the cloud upload action to `Выгрузить в Облако`.
- Corrected admin mod icon ZIP handling to accept archives named like `modid_x32.zip` / `modid_x256.zip` with PNG files inside, generating per-mod atlas pages from all contained icons.
- Reworked recipe detail settings and NBT controls with text actions, automatic structured raw syncing, and a wider nested NBT layout.
- Made Google OAuth start URL construction compatible with the project Python range by removing a Python 3.12-only multiline f-string expression.
- Reworked the `Черновики` workspace into an item-first draft browser with count sorting, draft-only filtering, purple draft outlines, recipe-preview tooltips, open/delete actions, and separate local/cloud/draft save buttons guarded by output-result validation.
- Hid the recipe-grid internal raw inputs in view mode so read-only/default users no longer see dark dots over craft slots while editing remains blocked.
- Indexed uploaded `.zs` draft recipe outputs in the frontend so `R` can open already-loaded local draft recipes without waiting for empty backend lookups, and added hotkey debug timings for recipe searches and draft parsing.
- Added local uploaded `.zs` draft fallback for `U` uses lookup, so the paged uses window can show recipes from already-loaded drafts even when backend `/recipes/uses` returns no matches.
- Made backend matrix parsing tolerate CraftTweaker wrapper calls around item references, fixing local draft recipe opens that failed with `malformed node or string` during `R` lookup.
- Moved the on-page R/U hotkey debug panel behind an admin-only Settings toggle and disabled it by default.
- Made `R` fall back to matching locally uploaded `.zs` drafts when backend recipe search returns no matches, and log that fallback in the on-page hotkey debug panel.
- Added an on-page R/U hotkey debug panel and made recipe/uses hotkeys read physical `KeyR`/`KeyU`, so they work across English and Russian keyboard layouts while exposing hover, focus, DOM raw, and API lookup steps.
- Added per-user local draft persistence keyed by a hashed Google email, so the current craft, editor input, NEI search, recipe history, uploaded draft metadata, and temporary craft/NBT editor fields survive page reloads on the same PC.
- Made recipe hotkeys item-aware outside NEI: `R` now opens recipes from hovered NEI, craft-grid, and output items, `U` opens a paged "used in recipes" modal, and recipe navigation now has back/forward arrows.
- Repaired mojibake Russian UI strings in the React app, raised modal layering above grid hover targets, added NEI recipe-availability highlighting with a backend batch lookup, and added PostgreSQL-backed custom item overrides with per-user/global scope plus NBT editing.
- Simplified the frontend shell into a static `Главное меню` / `Черновики` / admin-only `Отладка` flow, moved scale and staff-role controls into Settings, removed the View/items customization controls, and added recipe file draft import/download actions.
- Prevented Railway Google sign-in from saving the session on a different backend host than the one used by `VITE_API_BASE`; OAuth callbacks now follow the actual `/auth/google/start` request host unless `GOOGLE_REDIRECT_URI` is explicitly set.
- Made Google OAuth `state` self-contained and signed so Railway callbacks can complete even when the temporary state cookie is not returned by the browser.
- Replaced Authlib's session-backed OAuth state handling with an explicit signed HttpOnly state cookie to avoid Google callback `mismatching_state` failures on Railway.
- Added `httpx` to backend runtime dependencies because Authlib's Starlette OAuth client imports it outside the dev/test dependency set.
- Added a root `requirements.txt` that delegates to `backend/requirements.txt` so Railway/Railpack installs backend auth dependencies even when the service root is the repository root.
- Added Railway Postgres fallbacks for `DATABASE_PUBLIC_URL` and `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE` when `DATABASE_URL` is not injected into the backend service.
- Improved Railway auth configuration detection: backend now accepts common Postgres URL aliases and lets CORS preflight requests pass before auth checks.
- Fixed cross-domain Railway auth sessions by using `SameSite=None; Secure` cookies when `FRONTEND_PUBLIC_URL` and `APP_PUBLIC_URL` point to different hosts.
- Fixed separate Railway frontend/backend deployments by allowing absolute `VITE_API_BASE` values and enabling credentialed CORS from `FRONTEND_PUBLIC_URL`.
- Added mandatory Google account authentication backed by PostgreSQL users, with `admin`/`moderator`/`default` roles and immutable root-admin protection for `root.user76@gmail.com`.
- Added `backend/requirements.txt` for Railpack-style backend deploys so `fastapi`, `pydantic`, and `uvicorn` are installed before the container runs `uvicorn`.
- Fixed recipe builder slot atlas previews after NEI insertion: craft-grid atlas sprites now keep a real `32x32` source box, scale visually instead of collapsing to zero height, and hover/drop layers cover the whole slot.
- Fixed wildcard-meta item previews in recipe cells and output slots so raws like `<mod:item:*>` use the first matching itempanel atlas sprite instead of showing a `?`.
- Restored the main PySide `admin_panel.py` / `CubixRecipes_Admin.exe` control panel and added a `Rebuild Atlas` action with progress/status there.
- Added NEI painting controls for the recipe grid: clicking outside cells drops the held cursor item, left-dragging with a held item fills crossed cells, and right-dragging with an empty cursor clears crossed cells.
- Added NEI recipe lookup with the `R` key: hovering an item opens the matching recipe from the local `Recipes` folder, and the normal save action writes it back through the same loaded recipe source.
- Hardened the PySide admin panel port handling: backend startup now uses a real bind-test for `127.0.0.1:8000`, distinguishes `API: OCCUPIED` from panel-owned `API: ONLINE`, resolves the project root correctly from onedir builds, and only reports port cleanup success after the port is actually reusable.
- Stopped the admin panel from polling `/health` forever; API checks now run only as a short backend readiness probe and stop after the first `200 OK` or a startup timeout, avoiding continuous `TIME_WAIT` growth.
- Reworked the recipe craft grid into a Minecraft-style grey slot board, limited recipe builder sizes to `3x3` and `9x9`, and wired grid/output cells to render itempanel atlas icons directly.
- Added a generated static itempanel atlas fallback in `frontend/public`, removed the atlas builder's Pillow dependency, fixed NEI wheel paging to use a non-passive listener, and deduplicated itempanel entries to stop React duplicate-key warnings.
- Fixed the PySide admin panel controls: start/stop buttons now follow `QProcess` state, stop requests terminate child process trees, backend reload is opt-in, and panel restart uses a detached launch to avoid PyInstaller `_MEI` runtime errors.
- Added lazy itempanel icon atlas generation (`/api/itempanel/atlas` + `/api/itempanel/atlas.png`) and switched the NEI item panel to render atlas slices instead of issuing one image request per visible item.
- Added NEI-style paging to the right item panel: dense icon pages now show a page counter, next/previous controls, and mouse-wheel page switching while keeping search scoped and resetting to page 1 on new queries.
- Reworked the frontend workspace around top-level tabs (`Редактор`, `Рецепт`, `Предметы`, `Отладка`), moved texture-cache controls into the `Предметы` tab, reduced header button clutter, and added a persisted dark/light theme toggle.
- Simplified the editor tools panel to only save actions (`Сохранить`, `Сохранить как`); parsing now relies on the existing automatic parse flow for pasted/edited recipes.
- Rebuilt the frontend workspace into a fixed three-column layout and removed dynamic panel drag/drop, drop targets, and resize handles while keeping panel visibility controls and modal workflows.
- Added `itempanel_icons`/NEI dump support as the primary icon source: backend now resolves item icons through `itempanel.csv` display names first, filters broken dump icons, and skips the heavy asset scan during startup when the catalog is available.
- Optimized backend asset indexing by skipping irrelevant files before reading bytes and registering texture PNGs from their paths/locators without loading binary content during scans.
- Optimized recipe saves so `save_existing` and `save_as` rescan only the changed `.zs` file instead of all configured recipe sources.
- Resolver now applies Avaritia-specific meta mapping for `Resource`, `Resource_Block`, and `Singularity`: meta is mapped to internal subtype texture keys (including shared `singularity` textures) and localized singularity names are taken from lang keys like `item.singularity_<type>.name`.
- Fixed animated sprite previews when UI animation is disabled: animated textures now render their first frame as a static preview instead of disappearing.
- Fixed grid icon refresh after inline cell edits: clearing a cell now removes stale icons immediately, and pasting a known item raw restores its icon preview without requiring a full re-parse.
- Craft editor now includes item autocomplete search from a single CSV source with support for `ID`, `ID:meta`, `mod:item`, `mod:item:meta`, RU names, and EN names; selected suggestions are inserted without empty `.withTag(...)` suffixes.
- Added a first-stage structured NBT editor in the craft modal (fixed `mod/item/meta` fields + add/remove NBT key/value rows) with raw builder logic that only appends `.withTag(...)` when NBT fields are non-empty.
- Replaced stage-1 NBT key/value rows with a collapsible tree editor that supports nested `compound`/`list` nodes and per-value type dropdowns (`byte`/`short`/`int`/`long`/`float`/`double`/`string`/arrays) for cleaner `.withTag(...)` construction.
- Craft/help/layout modals now support local zoom via a gear control (`0.8x`–`1.5x`) and manual resize, reducing overlap in dense editors; craft-modal utility actions were switched to icon buttons for clearer compact controls.
- Structured NBT tree editor moved into its own dedicated modal window (with separate zoom control) and NBT row layout was widened/reflowed to prevent value/type overlap in dense nested trees.
- Item-search suggestions no longer duplicate Russian name in the second line when `display_en` is missing in `itempanel.csv` (second line is now hidden unless distinct EN text exists).
- Craft item-search suggestions now show mini static item icons (non-animated) using a cached `/api/items/resolve` lookup per suggestion.
- Frontend now persists item-search caches in browser `localStorage` (`itempanel` entries + resolved suggestion icons), so refreshes reuse cached data and reduce slow reload-time icon lookups.
- Backend parser now accepts item references with optional `.withTag(...)` suffix in item-query and matrix parsing flows, so frontend structured editor output works end-to-end with save/parse routes.
- Fixed `invalid syntax` failures when parsing `addShaped` matrices that contain `<item>.withTag({...})` cells (including 9x9 Avaritia recipes).
- Hardened backend write-path handling for `/api/recipes/save-as` and `/api/zs/files/create`: writes are now restricted to configured recipe roots and out-of-scope paths return HTTP 400.
- Added backend input bounds for recipe grid/matrix payloads to prevent oversized allocations and invalid matrix dimensions.
- Normalized API error semantics: `PUT /api/recipes/{recipe_uid}` now returns HTTP 404 for unknown recipe ids; `GET /api/index/status/{scan_id}` now returns HTTP 404 for unknown scan ids.
- Resolver manual overrides are now applied before automatic lookup strategies, so explicit user overrides always win.
- Reduced asset-scan report memory pressure by capping stored skipped-file samples while still tracking total skipped count.
- Project settings validation now explicitly marks `recipe_db_path` as stored-but-unused in current backend runtime.
- Улучшен парсинг `itempanel.csv` во frontend: теперь учитываются `meta`, сохраняются `id`/`has_nbt` как структурные поля для будущих задач, при отсутствии meta в item raw используется дефолт `0`, а fallback на «первую попавшуюся meta» добавлен как отключаемая настройка (`VITE_ITEMPANEL_FALLBACK_TO_FIRST_META=false` по умолчанию).
- Улучшены эвристики resolver для meta-текстур: добавлены дополнительные meta-суффиксы (`_`, `/`, `.`, `-`), ранжирование кандидатов по meta и имени предмета, а рискованный fallback на grouped variants для meta-miss теперь отключён по умолчанию и включается только через `settings.fallback_to_first_variant_for_meta_miss`.
- Добавлены параметризованные тесты по `mods_json/*.json` для каждого мода с текстурами, чтобы проверять индексацию манифестов модов на реальных деревьях файлов.
- Исправлена индексация block-текстур из вложенных подпапок (например `textures/blocks/animated/...`): backend теперь регистрирует дополнительный alias-ключ по basename, из-за чего предметы вроде `<draconicrevolt:der_awakeneddemonicblock>` корректно резолвятся в иконку.
- Recipe grid now renders resolved item icons directly in cells, shows Russian hover names sourced from `itempanel.csv` (by `item key + meta` fallback), and allows opening craft-edit modal from grid/output icons.
- Added a dedicated craft-edit modal with `Очистить / Скопировать / Вставить / Применить` actions that operate on parsed CraftTweaker `addShaped(...)` source format for quick round-trip editing.
- Fixed recipe/item key normalization across parser/index/resolver so mixed-case ids like `<Avaritia:Resource_Block:1>` resolve against lowercase indexed textures.
- Grid icon click editor now opens per-item editing context (output or a specific cell) instead of a shared full-recipe text modal.
- Synced frontend `itempanel.csv` with the latest root dataset and improved RU title lookup: ignore empty/placeholder names, support wildcard-meta fallback (`*` → prefer meta `1`/`0`/any known), and apply localized name to output title too.
- Fixed grid tooltip title priority: now itempanel-based Russian names are preferred over resolver raw placeholders.
- Tooltip localization now resolves strictly by itempanel column 1 key and displays only column 5 `display_name`; wildcard meta inputs (`:*`) append `*` back to the translated text.
- Updated `start-dev.py` control panel visuals to a black theme (dark background, muted hints, dark action buttons) for less eye strain.
- Cleaned up frontend/backend address handling: API calls and debug logging now use a shared runtime config, the inline offline hint explains both `/api` and the current dev-proxy target, and Vite proxy target/port are configured from env instead of scattered hardcoded strings.
- Fixed startup race between backend and frontend: the control panel now waits for backend health-check readiness before launching frontend, status labels reflect API readiness more accurately, the panel backend now starts in stable no-reload mode by default, and the SPA retries loading UI settings after temporary backend unavailability.
- Rebuilt `start-dev.py` logging so the control panel now uses a dedicated action log, bounded in-memory buffers for console/action output, separate stdout/stderr readers, stderr highlighting, and unbuffered child-process env defaults for more reliable live logs.
- Backend parser now normalizes clipboard text that contains literal escaped whitespace sequences like `\n`/`\t`, so pasted `mods.avaritia.ExtremeCrafting.addShaped(...)` recipes parse correctly.
- Frontend input panel now auto-parses pasted or manually inserted `addShaped(...)` text instead of only updating the textarea, and the main toolbar action is labeled `Парсить` to better match its behavior.
- Frontend now shows an inline warning in the input panel when `/api/parse` cannot reach the backend, so connection-refused failures are visible even if the status panel is hidden.
- Backend resolver now skips malformed `models/item` texture references instead of crashing `/api/parse` with HTTP 500 when a mod asset uses `#layer0` or another invalid `layer0` value.
- Frontend now suppresses repeated `/api/debug/log` retries and skips background UI-preference autosaves while the backend is offline, so connection-refused states no longer masquerade as unrelated save errors.
- Replaced placeholder icon proxy with real binary streaming: `/api/icons/{icon_asset_id}` now reads PNG data from indexed files/jar entries and returns actual images.
- Resolver/source parsing now correctly handles asset ids for Windows-like paths via a robust `source|relative_path` format while preserving backward compatibility.
- Fixed icon URLs for Windows/jar-based sources by URL-encoding `icon_asset_id` in resolver responses and decoding it in icon proxy routes, so textures with `:\` and separators now load correctly in browser requests.
- Fixed noisy asset scan parse errors by only parsing `.png.mcmeta` animation metadata for texture paths under `/textures/items/` and `/textures/blocks/`.

### Added
- Added a persisted UI preference `animations_enabled` with a new Settings panel toggle, allowing users to disable animated item icons globally for output and grid previews.
- Grid cells now use an expanded icon area (near full-cell preview) and include inline `Копировать / Вставить / Очистить` actions for faster per-cell editing without opening the craft modal.
- Added zoned frontend docking layout with separate top-left, top-right, bottom, and sidebar drop targets, per-zone drag reorder, visible drop-zone highlighting, panel resize, and persisted native resizers for the main/sidebar split, top-left/top-right split, and top/bottom section heights.
- Added a utility-bar settings button with an explicit “save current window layout” action that writes the current panel arrangement and zone sizes back to the backend config for reuse on the next app start.
- Added structured backend debug diagnostics endpoints/state for config, recipe scans, asset scans, resolver traces, parse history, missing links, summary counters, and a ring-buffer unified log API that collects backend/frontend/API/UI events.
- Added a new Control Panel `Full Debug Log` tab with source/level filters, copy/save/clear controls, auto-scroll, `Test Debug Pipeline`, and explicit request diagnostics for the unified log URL/status/error body.
- Fixed backend asset indexing so `mods_dir` directories now scan nested `.jar`/`.zip` files, boot logs show raw/normalized config and final index paths, and resolver diagnostics include non-empty checked sources from real asset paths.
- Added project path configuration storage in `cubixrecipes.config.json`, backend settings endpoints, and a new Control Panel `Settings` tab with browse actions and path validation.
- Added recipe output rendering/editing in the React UI, including output resolution metadata in API responses for future icon/name display.
- Added `mods_json` manifest indexing support: backend now reads JSON tree snapshots of mods/jars, registers texture candidates from those trees, and marks animated textures when paired `.png.mcmeta` entries exist.
- Added animated output icon rendering in frontend using sprite-sheet playback for resources marked as animated.

### Changed
- Backend now reloads storage/index inputs from the shared project config and serializes output/item resolution data together with parsed recipes.

### Fixed
- Added Vite `/api` proxy and wired frontend toolbar actions so parse/save/create/help/wiki controls now execute real flows instead of inert buttons.
- Added frontend parse/save error handling so the UI leaves the `Парсинг...` state on backend failures and shows actionable status messages.
- Expanded backend `save-as` API to accept generated/frontend-edited recipes and return the newly saved recipe for immediate UI refresh.

### Added
- Initial CubixRecipes project bootstrap with FastAPI backend, React+Vite frontend, docs, skills, and MVP recipe/parser/storage/resolver flow.
- Added a root `start-dev.py` control panel with Start/Stop/Restart actions for backend and frontend; on Windows it launches the dev servers in separate consoles.


### Changed
- Replaced placeholder repository files with a structured modular architecture for backend and frontend development.
- Expanded `start-dev.py` with an in-window action log that explains launches, stops, restart reasons, and which managed processes can currently be stopped.
- Reworked `start-dev.py` into a tabbed control panel with embedded backend/frontend consoles and a dedicated action log, streaming each process output directly into the app instead of opening separate windows.
- Sanitized embedded console output in `start-dev.py` so ANSI color/control sequences from tools like Vite are stripped before rendering in Tkinter.
- Added copyable/selectable console text, clickable HTTP/HTTPS links, UTF-8 subprocess decoding, and extra mojibake cleanup for embedded console tabs.
- Replaced backend `|` union type hints with Python 3.9-compatible typing constructs (`Optional`/`Union`) so FastAPI/Pydantic imports no longer fail in older runtime environments.
- Removed backend `dataclass(slots=True)` usage so Python 3.9 runtimes no longer fail during module import with `TypeError: dataclass() got an unexpected keyword argument 'slots'`.
- Improved `start-dev.py` backend startup validation so it checks which Python interpreter actually has `uvicorn` installed and shows an actionable install command when the environment is incomplete.

### Fixed
- Cleaned project instructions so AGENTS.md now contains only permanent workflow and maintenance rules.
- Rebuilt the frontend into a multi-panel recipe editor with a sticky action toolbar, status bar, collapsible cards, responsive three-column workspace, stronger output presentation, adaptive scrollable grid, quick diagnostics/info sidebar, and config-backed UI preferences for display/density/editor modes.
- Optimized debug/control-panel flow by moving Tkinter backend requests off the main thread, adding incremental unified log fetching with cursor-based updates, deduplicating repeated log spam, and simplifying wiki opening so docs no longer depend on the heavy debug pipeline.
- Reworked the frontend into a modular RU-first workspace with configurable panel layout, panel visibility controls via a `View` menu, panel move/reorder actions, persisted language/layout preferences, and a default input-left/output-right composition.


- Fixed Full Debug Log timeouts by adding a lightweight query path with diagnostics, a dedicated UI-preferences endpoint that avoids full rescans, and control-panel request timing/bottleneck reporting.
- Replaced button-first panel movement with drag-and-drop, persisted panel heights/workspace splitters, and mouse-driven resize handles in the React workspace.
- Fixed workspace panel label translations for the new `hero`/`toolbar`/`statusBar` panels and prevented late settings loads from overwriting user layout changes made immediately after startup.
