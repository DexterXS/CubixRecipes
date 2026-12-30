# CubixRecipes

### Закрытый 3D NEI
Техраздел → Каталог → Атласы и Модели → 3D NEI · тест. Загрузить ZIP от NEI-экспортёра; сервис проверит контрольные суммы и индекс, затем откроет приватный предпросмотр предметов и мультиблоков. Для каждой сборки отдельное хранилище; старый активный NEI остаётся неизменным. Не публикует будущий вайп. Обычным пользователям режим и его ресурсы недоступны.

### Управление персоналом: заявки и каталог DC
У сотрудника с подтверждённым ником и привязкой почты «Заявки» показывают доступные виды обращений, условия, поля и историю решений. Покупка за Dark Coin — только заявка; одобрение явным действием уполномоченного руководителя применяет согласованную стоимость к локальному балансу сайта. Игра и Google-таблица не изменяются автоматически.

Владелец сайта может создать ручную позицию, точный предмет NEI текущего сервера, китстарт, Battle Pass, Premium или Premium+. Для NEI берётся только подтверждённая цена из установленной таблицы Cubix выбранного сервера: **DC = Cubix / 2**, например 100 Cubix = 50 DC. Цена сохраняется со снимком источника и ревизии; устаревшие при сохранении котировки отклоняются. Если цены нет или правила неоднозначны, владелец вводит DC вручную; запрещающие продажу маркеры не превращаются в цену. Дробные цены за единицу не округляются: при целочисленном балансе количество должно дать целую итоговую сумму DC. Старые товары и цены не пересчитываются.

### Навигация и поиск
Основные вкладки сгруппированы по задачам: Создание, Справочники, Сервер, Рабочее, Система. На ПК выбранный раздел выделен в своей группе; общий поиск открывается кнопкой «Поиск» или Ctrl+K. На телефоне поиск и группы находятся в верхнем меню. Поиск понимает русские названия и синонимы и открывает конкретный доступный подраздел: например, «атласы», «словарь руд», «права ролей», «масштаб», «никнеймы». Он не ищет личные данные, токены или содержимое файлов. Пункты, закрытые для роли, отсутствуют и в группах, и в выдаче.

### Ники после вайпа
Владелец или администратор с доступом к настройкам проекта может подключить NickSync в техразделе. Вставьте адрес `https://nick.dexterxi.de` и токен, включите подключение и сохраните. Для полной выгрузки нужен администраторский токен **NickSync**. В матрице прав отдельно выдаются просмотр вкладки «Ники» и «Выгружать полный список ников в TXT»; по умолчанию они доступны только владельцу.

Выберите дату вайпа (по Москве) и примените фильтры: показываются игроки, чей вход действительно наблюдался начиная с этой даты, в том числе зарегистрированные раньше. TXT содержит все ники по применённым фильтрам, даже если на экране загружена только первая страница. Из CubixRecipes нельзя изменить данные игроков в NickSync.

### 📖 Вкладка «Бестиарий»
После входа и выбора сервера пользователи с правом создавать черновики могут открыть **Бестиарий** рядом с «Сущностями». Откройте `cubixbestiary.zs` (UTF-8, до 2 МиБ), выберите раздел и запись или добавьте новую. Примените поля **к файлу**, затем сохраните **личный черновик** или скачайте `.zs`. Для HiTech открывается единственная облачная книга cubixbestiary.zs (в пределах действующего аккаунта); просмотр по умолчанию, обновление из облака, редактирование и экспорт одного источника. На остальных серверах **Мои книги** показывает до 30 ваших черновиков. Для удаления копии требуется подтверждение; конфликт изменения в другом окне не перезаписывает документ. Сайт не запускает скрипты и не меняет игровой сервер. README из набора является справкой, а не файлом для импорта.


CubixRecipes — локальное русскоязычное веб-приложение для парсинга, поиска, редактирования и сохранения рецептов CraftTweaker/MineTweaker/Avaritia, а также для базового разрешения иконок и названий предметов из ресурсов модов.

## Возможности
- **Каталог рецептов** — поиск, постраничный просмотр и фильтры по виду крафта и моду результата (`GET /api/recipes/browse`). Инвентарь 2×2 определяется по составу и размеру, а не проверяет механику игры.
- **CubixCraft 9×9** — отдельный тип крафта в общем редакторе и NEI, с группой Astral, точной сеткой, количеством в слотах и результатом. Импорт и экспорт `mods.cubixcraft.Astral.addRecipe(...)`; прежний редактор сохранён для совместимости с управляемыми вариантами.
- **Cubix HyperCube** — режим «Гиперкуб» в выборе размера сетки: 54 слота (6 граней по 3×3), количество 1–64, время в тиках/секундах (0 — значение из конфига мода), любая из 24 ориентаций, альтернативные ингредиенты и модификаторы CraftTweaker. Импорт и экспорт `mods.cubixhypercube.CubeWorkbench.addRecipe(...)`.
- Парсинг `recipes.addShaped(...)` и `mods.avaritia.ExtremeCrafting.addShaped(...)`, включая как матрицу `[[...]]`, так и строковый pattern+key синтаксис.
- Поддержка `null`, meta, wildcard `*`, legacy и 1.12 name-синтаксиса.
- Clipboard/parser now also normalizes literal escaped whitespace sequences like `\n` and `\t`, so recipes pasted from chats/forums parse correctly.
- The technical panel includes a step-by-step wipe update window for itempanel CSV, post-line `itempanel.json` SNBT data, mod icon ZIPs, atlas generation, an explicit merge action, and merged CSV inspection.
- NEI now prefers a backend combined item catalog built from `itempanel.csv`, `itempanel.json` SNBT tags, and icon availability; NBT variants are exposed as `.withTag(...)` item entries and open as populated NBT trees in item editors.
- На телефоне вкладки «Крафт», NEI, «Избранное», «Черновики» и «Ещё» занимают весь экран между шапкой и нижним меню. Вкладки сохраняют прокрутку и состояние; выбирайте ингредиент в каталоге, чтобы перейти к крафту, затем освободите его для автоматического возврата. Размеры и закрепление панелей больше не используются.
- Экспериментальная вкладка «Крафты — быстрый режим» использует тот же редактор с компактной постраничной NEI-панелью и общей SQLite-базой изображений для серверов.
- Входное поле теперь автоматически парсит вставленный или вручную введённый `addShaped(...)` текст, а отдельная кнопка `Парсить` запускает тот же сценарий вручную.
- При редактировании и сохранении обычных shaped-рецептов backend автоматически обрезает пустую рамку, пересчитывает размер сетки и сохраняет только реально используемые клетки; extreme-рецепты стабильно остаются 9×9.
- Если backend недоступен, поле ввода показывает явное inline-сообщение с двумя адресами: локальный `/api` frontend и текущий `VITE_BACKEND_TARGET` для dev proxy, чтобы не путались frontend-port и backend-port.
- Frontend теперь автоматически повторяет загрузку UI-настроек после временного старта backend, а control panel поднимает frontend только после ответа backend API, чтобы избежать ложного offline-состояния и стартового proxy spam.
- Поиск рецептов по output item id в локальных `.zs` файлах.
- Редактируемая сетка рецепта во frontend и отдельный блок отображения/редактирования output item.
- Сетка рецепта в icon-режиме показывает иконки по каждой ячейке (если resolver их нашёл), при наведении отображает русское имя из `itempanel.csv` по ключу предмета и meta.
- Клик по иконке в output/ячейке открывает отдельное всплывающее окно редактирования крафта с кнопками `Очистить`, `Скопировать`, `Вставить`, `Применить` для работы именно с исходным форматом `addShaped(...)`.
- Основная Admin Panel (`python admin_panel.py` или `CubixRecipes_Admin.exe`) для запуска backend/frontend и пересборки itempanel atlas.
- Базовый индексатор ресурсов и resolver со стратегиями и `confidence`.
- Индексация иконок теперь умеет читать `mods_json/*.json` (деревья jar/модов), чтобы находить текстуры предметов даже без прямого обхода архива в момент скана.
- Endpoint `/api/icons/{icon_asset_id}` теперь отдает реальный `image/png` бинарник из файла или jar-архива, а frontend корректно проигрывает sprite-анимации для текстур с `.png.mcmeta`.
- **Мультисерверность**: поддержка нескольких серверов (с дефолтным HiTech сервером) с графическим выбором серверов после авторизации. Каждый сервер полностью изолирован и хранит свои скрипты, задачи, черновики, OreDict, атласы и ассеты под `.cubixrecipes_admin/servers/{server_id}/`.
- Документация и skill-система для дальнейшего развития.


## Архитектура
- `backend/app/parsers`: парсер рецептов и item query.
- `backend/app/storage`: индексирование `.zs`, replace/append операций.
- `backend/app/indexer`: сбор индекса ресурсов из директорий и архивов.
- `backend/app/resolver`: цепочка стратегий разрешения иконок/имён.
- `backend/app/services`: orchestration use-cases.
- `backend/app/api`: FastAPI endpoints.
- `backend/app/config`: сервис конфигурации project paths и валидации путей.
- `frontend/src`: React + Vite SPA с редактируемой сеткой и русским UI.
- `.agents/skills`: локальные повторно используемые workflow-инструкции.

## Установка
### Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e .[dev]
uvicorn app.main:app --reload
```

Required auth/deploy env:
```bash
DATABASE_URL=postgresql://...
DATABASE_PRIVATE_URL=postgresql://... # optional Railway fallback if DATABASE_URL is not injected
DATABASE_PUBLIC_URL=postgresql://... # optional Railway fallback
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
AUTH_SESSION_SECRET=...
APP_PUBLIC_URL=https://your-backend.example
FRONTEND_PUBLIC_URL=https://your-frontend.example
ROOT_ADMIN_EMAIL=root.user76@gmail.com
AUTH_COOKIE_SAMESITE=none
AUTH_COOKIE_SECURE=true
CUBIXRECIPES_DATA_DIR=/data # optional; backend also accepts Railway volume mount env
```

If frontend and backend are separate Railway services, set the frontend build variable too:
```bash
VITE_API_BASE=https://your-backend.example/api
```

`APP_PUBLIC_URL` must use the same backend host as `VITE_API_BASE`; otherwise Google can complete the callback on one Railway domain while the frontend checks `/api/auth/me` on another domain and the session cookie will not match. `GOOGLE_REDIRECT_URI` can override the callback URL only when that exact host is also the API host used by the frontend.

### Обновления сайта и сессия

Новая сборка frontend публикует статический `version.json` с идентификатором той же сборки. Открытая видимая вкладка проверяет этот файл раз в полторы минуты, не будит backend и не выходит из аккаунта. При обнаружении новой сборки нажмите **Перезапустить**: локальный черновик сохраняется перед reload, а действующая серверная cookie подтверждается через `/api/auth/me` без повторного OAuth. Временно недоступная БД или конфигурация возвращает 503 и состояние восстановления, а не приглашение войти в Google.

Основной сайт хранит хэш случайной серверной сессии в общей БД; при той же базе и cookie-origin обычный деплой и даже смена ключа подписи не сбрасывают её. `AUTH_SESSION_SECRET` всё ещё должен быть настроен для Google OAuth и старых cookie. Реальное истечение или удаление cookie, отзыв сессии/доступа и смена базы не обходятся. `describe-service` Railway показывает имена переменных без значений; для диагностики проверьте наличие `AUTH_SESSION_SECRET`, `DATABASE_URL`, `APP_PUBLIC_URL`, `FRONTEND_PUBLIC_URL`, `AUTH_COOKIE_SAMESITE`, `AUTH_COOKIE_SECURE` и frontend `VITE_API_BASE`. В браузере проверяйте **наличие**, а не значение cookie в запросе `/api/auth/me`: основной сайт использует first-party cookie, не зависящую от разрешения third-party cookies.

**Пробный режим стабильной сессии:** доступен напрямую по `APP_PUBLIC_URL/app/` для обратной совместимости (ссылка больше не предлагается на обычном экране входа). На домене API это же приложение обращается к `/api` без межсайтовой cookie. Обычный сайт не перенаправляется; Google callback остаётся прежним. При отсутствии действующей cookie понадобится обычный вход в Google. Облачные черновики доступны через ту же учётную запись; несохранённое локальное состояние из другого origin не переносится, поэтому сохраните его на прежнем сайте до перехода.

Backend отдаёт на пробном маршруте только оболочку доверенного `FRONTEND_PUBLIC_URL` и статические файлы по строгому списку: fingerprinted JS/CSS, версия и bundled itempanel; не передаёт cookies, Authorization, произвольные URL и redirects upstream. Оба public URL должны быть разными HTTPS origins, а явный `GOOGLE_REDIRECT_URI`, если задан, должен совпадать с `APP_PUBLIC_URL/api/auth/google/callback`. Эксперимент не требует изменения внешнего OAuth или секретов. Если поставщик frontend недоступен, пробный режим может временно получить 502, не меняя сессию или данные. В этом режиме статическая проверка версии проходит через backend; root-scope service worker не регистрируется.


For Railway persistent backend files, attach a volume to the backend service at `/data`. When `CUBIXRECIPES_DATA_DIR=/data` or Railway exposes a volume mount env, the backend stores `cubixrecipes.config.json`, default `.zs` scripts, `.zs` backups, mod icon uploads/atlases, shared recipe draft templates, the Auctions planner, and backend custom items under `/data`. Custom items use `.cubixrecipes_admin/custom_items` and are separate from cloud `.zs` scripts.

### Frontend
```bash
cd frontend
npm install
npm run dev
```

> Vite dev server проксирует запросы `/api` на адрес из `VITE_BACKEND_TARGET` (по умолчанию `http://127.0.0.1:8000`). Если порт frontend занят, Vite может автоматически подняться на `5174`, `5175` и т.д. — это не меняет backend target.

## Запуск
- Backend по умолчанию: `http://127.0.0.1:8000`
- Backend теперь приведён к совместимой типизации для Python 3.9+, поэтому Pydantic-схемы и dataclass-модели не зависят от union-нотации `|`.
- Frontend Vite: обычно `http://127.0.0.1:5173`, но если порт занят, Vite автоматически выберет следующий свободный порт
- Для локального управления можно запустить основную панель `python admin_panel.py` из корня проекта или готовый `CubixRecipes_Admin.exe`: откроется PySide-панель с карточками Backend/Frontend, встроенными консолями, API-индикатором, кнопкой освобождения порта `:8000` и действием `Rebuild Atlas`. `Rebuild Atlas` пересобирает `frontend/public/itempanel-atlas.json` и `frontend/public/itempanel-atlas.png` из корневых `itempanel.csv` и `itempanel_icons`, показывая progress/status прямо в панели. Старый `start-dev.py` оставлен только как dev/legacy-вариант панели.


## Разработка
1. Прочитайте `AGENTS.md`.
2. Проверьте существующие skills в `.agents/skills`.
3. Внесите изменение в соответствующий модуль без смешивания слоёв.
4. Обновите тесты, `CHANGELOG.md`, а при необходимости `README.md`, `WIKI.md` и skills.

## Структура проекта
- `backend/` — FastAPI backend и unit-тесты.
- `frontend/` — React UI и frontend tests.
- `.agents/skills/` — reusable workflow notes.
- `docs/` — дополнительная проектная документация при расширении.
- `WIKI.md` — пользовательская wiki по формату рецептов и режимам.

## Roadmap
- MVP: shaped/extreme shaped parsing, storage, search, editable grid, minimal resolver.
- v2: richer resource indexing, incremental scans, multiple recipe matches, overrides UI.
- v3: animated icons, advanced crafting tree, 3D preview, more recipe formats.

### Сессия на домене сайта
Продакшн-фронтенд CubixRecipes использует Caddy (`frontend/Caddyfile`) для `/api` на том же домене. Переменная `CUBIX_API_UPSTREAM` необязательна для текущего Railway backend; если хост меняется, укажите новый HTTPS origin без пути. Google сохраняет существующий зарегистрированный backend callback; короткая одноразовая передача привязана к HttpOnly cookie браузера и сохраняется в базе данных. Сам `__Host-cubix_session` — случайный 256-битный токен, хэш которого хранится в общей БД; host-only Secure, HttpOnly, SameSite=Lax, path=/, без токенов в localStorage или URL. Для OAuth v2 подписанное состояние включает хэш независимого cookie-секрета, поэтому публичный одноразовый ticket из URL не является достаточным для входа. При переходе со старого междоменного входа нажмите обычную кнопку «Войти с Google»: одноразовый переход на настроенный backend проверяет старую first-party cookie, переносит подтверждённую разрешённую сессию на основной домен без обращения к Google, а при её отсутствии начинает стандартный OAuth. «Выбрать другой аккаунт» пропускает восстановление. Выход очищает текущую cookie и никогда не запускает восстановление автоматически. Старый backend сеанс не удаляется по GET-запросу восстановления. Действующая основная cookie переносится из старого подписанного формата автоматически при `/api/auth/me`. Новая сессия переживает redeploy и изменение ключа подписи, если БД и host прежние. Срок — 14 дней, продление при активных запросах за неделю до истечения, явный выход отзывает запись в БД. Диагностическое поле `session_status` не содержит идентификаторов или токенов; временная недоступность БД возвращает 503 без очистки cookie. Старый /app/ остаётся запасным вариантом.
