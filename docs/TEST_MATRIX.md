# TEST_MATRIX.md — матрица тестов MySkillsOrganizer

Статус: обновлено в S6 (01.01.2027): финальная регрессия перед демо подтверждена — L0 35/35, L1 5 passed (cleanup `nodes=0`), `npm run build` OK. В S5.5 реализован экспорт JSON round-trip и добавлены 4 L0-теста в `tests/export.spec.js`.
Уровни: **L0** — unit/characterization (Vitest, моки, без сети); **L1** — integration/e2e против локального стека (`supabase start`, Playwright); **L2** — prod-only smoke (цель: → 0), только с явного разрешения человека (`E2E_TARGET=prod` + `RUN_PROD_E2E=1`).

Технический guard: `e2e/support/env.js` при `E2E_TARGET=local` (режим по умолчанию) падает до старта тестов, если любой URL бэкенда/базы не `localhost`/`127.0.0.1`/`::1`; прод-цель невозможна без `E2E_TARGET=prod` и `RUN_PROD_E2E=1`. Guard покрыт L0-тестами `tests/envGuard.spec.js`.

## L0 — unit / characterization (Vitest, jsdom, Supabase замокан)

Среда для всех: ноутбук или CI, `npm run test`, без сети и без ключей.

| # | Файл | Тест | Уровень | Обоснование |
|---|------|------|---------|-------------|
| 1 | `tests/import.spec.js` | imports valid-minimal.json: template in state, node defaults and explicit fields sent to DB | L0 | Чистая логика импорта/маппинга через мок Supabase; сеть не нужна |
| 2 | `tests/import.spec.js` | imports valid-50-nodes.json and loadTemplateNodes puts 50 mapped nodes into templateElems | L0 | Golden-фикстура 50 узлов, проверка маппинга id и состояния store на моках |
| 3 | `tests/import.spec.js` | imports valid-with-dependencies.json: local ids map to DB UUIDs and templateDeps state is populated | L0 | Контракт импорта зависимостей, только моки |
| 4 | `tests/import.spec.js` | rejects import without authenticated user and performs no Supabase calls | L0 | Ошибка авторизации в store, сети нет |
| 5 | `tests/import.spec.js` | wraps a templates insert error as "Failed to create template: ..." and stops before nodes | L0 | Обработка ошибки вставки на моке |
| 6 | `tests/dependencies.spec.js` | newDep maps from = dependent node to from_node_id and to = prerequisite to to_node_id (no swap) | L0 | Семантика from/to — чистая логика store |
| 7 | `tests/dependencies.spec.js` | loadDeps maps DB from_node_id/to_node_id back to fromNodeId/toNodeId without swapping | L0 | Обратный маппинг на моке |
| 8 | `tests/dependencies.spec.js` | loadDeps clears deps state when the user has no dependencies | L0 | Состояние store, без сети |
| 9 | `tests/dependencies.spec.js` | newTemplateDep writes from_node_id/to_node_id and template_id into templateDeps state | L0 | Контракт зависимостей шаблона на моке |
| 10 | `tests/dependencies.spec.js` | fixture contract: from is the dependent node, to is its prerequisite | L0 | Проверка golden-фикстуры |
| 11 | `tests/validation.spec.js` | accepts all valid fixtures | L0 | Клиентская валидация JSON без браузера/сети |
| 12 | `tests/validation.spec.js` | rejects invalid-missing-title.json with the specific missing_title message | L0 | Валидация `validateTemplateData` |
| 13 | `tests/validation.spec.js` | reports specific error messages for other schema violations | L0 | Валидация схемы |
| 14 | `tests/validation.spec.js` | parses valid-minimal.json via FileReader and stores parsedTemplateData | L0 | SFC `Templates.vue` + jsdom FileReader, без сети |
| 15 | `tests/validation.spec.js` | shows the generic JSON parsing error for invalid-broken.json without throwing | L0 | Обработка битого JSON |
| 16 | `tests/validation.spec.js` | shows the specific missing_title validation error for invalid-missing-title.json | L0 | S5: ошибки валидации не маскируются под parse_error; показывается специфичное сообщение |
| 17 | `tests/validation.spec.js` | rejects a non-.json file before reading it | L0 | Клиентская проверка расширения |
| 18 | `tests/i18n.spec.js` | en.json and ru.json have identical key sets (142 keys each) | L0 | Паритет локалей — чистый JSON; S5.5 добавил ключ `templates.action_icons.export_file` |
| 19 | `tests/i18n.spec.js` | every leaf value in both locale files is a non-empty string | L0 | Контракт i18n |
| 20 | `tests/i18n.spec.js` | store/lang.js setLocale passes locale messages object (.default), video-tutorial-button keys resolve | L0 | S5: исправлен namespace-баг `store/lang.js`; проверка ru/en |
| 21 | `tests/envGuard.spec.js` | recognizes localhost/127.0.0.1/::1 as local URLs | L0 | Чистый хелпер guard; S3.5 |
| 22 | `tests/envGuard.spec.js` | defaults to local target when E2E_TARGET is not set | L0 | Безопасный дефолт e2e; S3.5 |
| 23 | `tests/envGuard.spec.js` | local target fails fast on a remote VITE_SUPABASE_URL | L0 | Guard от записи на прод; S3.5 |
| 24 | `tests/envGuard.spec.js` | local target fails fast on any remote backend URL key (e.g. E2E_SUPABASE_URL) | L0 | Guard по всем URL-ключам; S3.5 |
| 25 | `tests/envGuard.spec.js` | local target fails fast on a remote E2E_BASE_URL | L0 | Guard фронтенд-URL; S3.5 |
| 26 | `tests/envGuard.spec.js` | local target requires a local Supabase URL and anon key | L0 | Ошибка конфига не должна уходить в сеть; S3.5 |
| 27 | `tests/envGuard.spec.js` | local mode refuses an unknown target | L0 | Защита от опечатки E2E_TARGET; S3.5 |
| 28 | `tests/envGuard.spec.js` | prod target without RUN_PROD_E2E=1 is rejected (no accidental writes to prod) | L0 | Явный opt-in для прод-режима; S3.5 |
| 29 | `tests/envGuard.spec.js` | prod target works only with explicit E2E_TARGET=prod and RUN_PROD_E2E=1 | L0 | Проверка прод-ветки конфига; S3.5 |
| 30 | `tests/envGuard.spec.js` | local env file loading never merges remote .env values | L0 | Локальный режим не читает `.env` с удалёнными ключами; S3.5 |
| 31 | `tests/validation.spec.js` | shows other specific validation errors for valid JSON with schema violations | L0 | S5: `handleFileSelect` показывает `missing_description` (и другие ошибки валидации), не `parse_error` |
| 32 | `tests/export.spec.js` | rejects export when no template is selected | L0 | S5.5: ошибка action `exportTemplateToJson` без выбранного шаблона, без сети |
| 33 | `tests/export.spec.js` | exports valid-minimal.json as import-contract JSON that passes validateTemplateData | L0 | S5.5: экспорт после импорта в store; ключи контракта `{ title, description, nodes, dependencies }` и поля узла; повторная валидация импорта |
| 34 | `tests/export.spec.js` | round-trips valid-with-dependencies.json: export -> validate -> re-import preserves nodes and deps | L0 | S5.5: полный round-trip с зависимостями: экспорт → `validateTemplateData` → повторный импорт сохраняет узлы и связи (from/to, UUID-идентификаторы) |
| 35 | `tests/export.spec.js` | exports valid-50-nodes.json with all 50 nodes in import-contract shape | L0 | S5.5: golden-фикстура 50 узлов экспортируется целиком в форме контракта импорта |

Итого L0: **35** (31 из S5-post + 4 новых export round-trip из S5.5).

## L1 — integration / e2e против локального стека

Среда для всех: локальный Supabase (`supabase start`, облегчённый `supabase/config.toml`, `supabase db reset` с baseline+seed), локальный Vite (`npm run dev:local`), Playwright Chromium headless, 1 worker. Запуск: `npm run test:e2e:local` (или `npm run test:e2e` — теперь по умолчанию тоже local). Прокси `e2e/support/supabase-proxy.mjs` в L1 не используется.

### Запуск L1 на новой машине
1. `supabase start` — поднять локальный стек (Docker, облегчённый `supabase/config.toml`).
2. `supabase db reset` — применить baseline+seed (2 локальных пользователя + чужой публичный шаблон) с нуля.
3. `cp tests/.env.localtest.example tests/.env.localtest` — создать gitignored файл локальных кредов (значения фиктивные, из `supabase/seed.sql` и `.env.localtest`; локальный `service_role` в example не включён — при необходимости взять из `supabase status -o env` и не коммитить).
4. `npm run test:e2e:local` — ожидается 5 passed; cleanup smoke проверяет удаление узла (GET) и падает с UUID при осиротевшем узле.
5. `supabase stop` — остановить стек после прогона.

| # | Файл | Тест | Уровень | Обоснование |
|---|------|------|---------|-------------|
| 1 | `e2e/smoke.spec.js` | smoke (local L1): sign in -> create tree -> add node -> node is visible on canvas | L1 | Перенесённый smoke S3: вход локальным seed-пользователем, POST `/rest/v1/nodes` 201, Fabric canvas, reload, cleanup DELETE + проверочный GET (fail с UUID, если узел остался); проверяется дважды подряд |
| 2 | `e2e/rls.spec.js` | RLS: foreign public template is visible to anonymous and another user | L1 | Контракт RLS на seed-данных второго пользователя: публичный шаблон и его узел читаются анонимно и другим пользователем |
| 3 | `e2e/rls.spec.js` | RLS: foreign public template cannot be updated or deleted by another user | L1 | Контракт RLS: PATCH/DELETE чужого шаблона и узла не меняют строки (0 rows), данные остаются нетронутыми |
| 4 | `e2e/tour.spec.js` | Onboarding tours: signin page does not start the signin tour for an unauthenticated user | L1 | Контракт S4: `/signin` без сессии не показывает `.v-step`, форма входа видима |
| 5 | `e2e/tour.spec.js` | Onboarding tours: canvas tour goes through all steps, finishes, persists completion and does not restart | L1 | Критический путь онбординга S4: шаг 1 on-screen → Next открывает сайдбар и `#titleInput` on-screen → шаг 3 про Public (без Ads) → Finish → `user_tours.completed=true` → reload не перезапускает тур |

Итого L1: **5** (2 RLS + smoke + 2 tour; будущие сценарии импорта, экспорта, зависимостей, шаблонов, i18n добавляются сюда же — против локального стека). В smoke обход тура (`Skip`/cookie `vtour_signin_finished`) пока оставлен как временная мера S4; полный цикл тура проверяет `e2e/tour.spec.js`.

### Плановые L1 (цель покрытия, ещё не реализованы)

| Сценарий | Уровень | Среда | Обоснование |
|---|---|---|---|
| Импорт JSON через UI → шаблон в БД → применение | L1 | локальный стек + Playwright | Контракт импорта/шаблонов; RLS и Auth воспроизводятся локально |
| Экспорт JSON → повторный импорт (round-trip) | L1 | локальный стек + Playwright | S5.5: L0 round-trip реализован (`tests/export.spec.js`), L1-сценарий в браузере остаётся плановым на S6/далее |
| Зависимости: создать/удалить узел не рвёт приложение | L1 | локальный стек + Playwright | Полностью локальный сценарий |
| Переключение EN/RU не ломает канвас/тур | L1 | локальный стек + Playwright | i18n-контракт проверяется в браузере локально |

## L2 — prod-only smoke (цель: → 0)

Правила: тег `@prod-only`, запуск только `npm run test:e2e:prod` с `RUN_PROD_E2E=1` и явного разрешения человека; только тестовый аккаунт; только свои данные; read-only где возможно; cleanup в `finally`; вне часов активности; результат — в PROJECT_STATE. Красный L2 → немедленный rollback.

| # | Тест / проверка | Уровень | Среда | Почему нельзя локально | План сведения к нулю |
|---|-----------------|---------|-------|------------------------|----------------------|
| L2-1 | Маршрутизация/редиректы Vercel (`vercel.json`, SPA-rewrites, редирект после Google OAuth на реальном домене) | L2 (планируется, автоматизированного теста нет) | задеплоенный Vercel-домен, Chromium, ручной/явный запуск | Vercel routing и OAuth-редирект живут только на реальном хостинге и домене; локальный Vite не воспроизводит edge-конфиг Vercel | Проверять конфиг `vercel.json` L0-валидацией + preview deployment Vercel на PR (тот же routing, но не прод); после стабилизации — smoke только на preview, прод-домен оставить ручному чек-листу перед релизом |
| L2-2 | Env-проводка задеплоенного бандла (бандл смотрит на нужный Supabase URL/key) | L2 (планируется; частично закрыто локальным `build:local` + `preview:local`) | задеплоенный Vercel-бандл, проверка сетевого запроса/содержимого | Локально проверяется только `build:local` против `127.0.0.1:54321`; фактические env Vercel-проекта (prod vs preview) недоступны локально | Сделать build-time L0-проверку (`build:local`/`build` содержат ожидаемый URL), а на Vercel — preview-деплой с автоматической проверкой одного GET без записи; прод-проверка сводится к одному read-only запросу или удаляется после добавления Vercel env-контракта в CI |
| L2-3 | Реальное подтверждение e-mail письмом (mailer живого проекта) | L2 (планируется, ручной, редко; автотеста нет) | живой Supabase Auth + реальный почтовый ящик тестового аккаунта | Локально работает Mailpit/autoconfirm, реальный SMTP-провайдер и шаблоны писем прод-проекта не воспроизводятся | Покрыть шаблоны писем и ссылки L0/контрактными тестами на локальном Mailpit; прод-проверку e-mail делать вручную по чек-листу при изменении auth-настроек/шаблонов, не в каждом релизе |

| # | Существующий тест | Уровень | Среда | Обоснование / статус |
|---|-------------------|---------|-------|----------------------|
| L2-4 | `e2e/smoke.spec.js`: `@prod-only smoke (remote dev)` — вход → узел → canvas → reload → cleanup | L2 (legacy S3, сохранён по требованию) | удалённый dev Supabase через локальный proxy, `E2E_TARGET=prod` + `RUN_PROD_E2E=1`, только с разрешения человека; в S3.5 **не запускался** | Дублирует L1 smoke и не относится к трём каноническим L2-причинам. План: вывести из регулярного использования (не запускать), после стабилизации L1 удалить либо заменить на read-only проверку env-проводки (L2-2) |

## Сводка

- L0: 35 тестов (Vitest, зелёные; S5.5: 6 файлов, 35 passed, включая 4 round-trip теста экспорта).
- L1: 5 тестов (Playwright против локального стека; зелёные в S5.5: 2 RLS + smoke + 2 tour).
- L2: 1 legacy-сценарий (`@prod-only`, не запускался в S3.5) + 3 плановых/ручных prod-only проверки с планом сведения к нулю.
- Дефолт e2e изменён осознанно: `npm run test:e2e` = local; удалённый запуск — только `npm run test:e2e:prod` с `RUN_PROD_E2E=1` и разрешения человека.
