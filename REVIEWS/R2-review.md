# R2 — ревью S3.5 (dual-mode, локальный стек) + S3.6 (предpush-гигиена)

- **SHA:** `ac1c7f828179827df6e2e1cc911b208ed40859e7` · **Дата:** 2026-12-30 · **Диапазон:** `e0f54b0..ac1c7f8` (2 коммита: `35919b6` S3.5, `ac1c7f8` S3.6). S1–S3 одобрены в R1, не перепроверялись.
- ШАГ 0 выполнен как задано: rev-parse ac1c7f8 OK; HEAD основного дерева = ac1c7f8 (не ушёл дальше); worktree detached на ac1c7f8; R1-отчёт перенесён в `.bak` (в ac1c7f8 он tracked); node v24.10.0; `npm ci` OK.
- Ревьювер не редактировал код, не коммитил/пушил/деплоил, в удалённый Supabase не обращался, прод-e2e не запускал. Единственный созданный файл — gitignored `tests/.env.localtest` с фиктивными локальными seed-кредами (из коммитированного `supabase/seed.sql`), нужен для L1; вне индекса.

## Чек-лист

| № | Пункт | Вердикт | Доказательство |
|---|-------|---------|----------------|
| 1 | Scope | **PASS** | `git diff e0f54b0..HEAD -- src/ test/ .env vercel.json` — пуст. `--numstat` вне заявленного списка (supabase/, .env.localtest, .gitignore, package.json, e2e/, tests/, playwright.config.js, docs/, REVIEWS/, STATE, ROADMAP, sessions/, SAFE_TESTING_DESIGN, .github/) — 0 файлов. `supabase/.branches/`, `.temp/` не tracked (CLI-артефакты, untracked). `supabase-schema.sql`, `supabase/functions/` — diff 0. |
| 2 | Секреты | **PASS** | `git log -p e0f54b0..HEAD` по паттернам: единственный JWT — стандартный demo-anon (`iss:supabase-demo, role:anon`) в `.env.localtest:3`, публичный по дизайну; `service_role`/`postgres://` — только упоминания в доках, ключей нет. Пароли в seed — фиктивные локальные (`local-test-pass-123`, seed.sql:30,47), bcrypt через `extensions.crypt`. `git check-ignore tests/.env.localtest` → .gitignore:23; `git ls-files` — не в индексе. `grep -c 'secrets\.' ci.yml` → **0**. |
| 3 | Guard | **PASS** | `e2e/support/env.js`: `guardLocalEnv` отклоняет любой не-localhost URL во всех `*SUPABASE*URL*`/`E2E_BASE_URL` ключах; local-ветка требует локальный URL+key и читает только `.env.localtest`/`tests/.env.localtest` (удалённый `.env` не подмешивается); prod требует `E2E_TARGET=prod` **И** `RUN_PROD_E2E=1` (env.js `resolveE2EConfig`/`getE2EConfig`). `playwright.config.js:6` вызывает `getE2EConfig()` до старта — fail-fast. `tests/envGuard.spec.js` — 10 реальных тестов на все ветки (remote URL, unknown target, prod без флага, RUN_PROD_E2E=0, неутечка .env), не пустышки. **Факт: `npm run test` → 30 passed (30), 5 файлов, 0 failed/skipped.** |
| 4 | Локальный стек | **PASS** | config.toml: `[analytics] enabled=false` (:46), `[storage.vector] false` (:75), `[storage.analytics] false`, `[db.pooler] false` (:26), realtime=false (:39) — grep `realtime\|.channel(\|postgres_changes` по src/ → 0 совпадений (обосновано); imgproxy/vector top-level в CLI 2.70.5 нет (комментарий :44); studio (:50) и edge-runtime оставлены осознанно (STATE:32, дизайн). **Факт L1:** `supabase start` OK (9 контейнеров) → `supabase db reset` — «Applying migration 00000000000000_baseline.sql... Seeding... Finished» без ошибок → `npm run test:e2e:local` → **3 passed (13.4s)**: 2 RLS + smoke 9.8s. Cleanup: `psql` → `nodes=0`, `templates=1`, `users=2` (seed цел). `docker stats --no-stream`: 9 контейнеров, суммарно **≈621 MiB** (db 101, studio 169, kong 96, storage 96, pg_meta 83, rest 32, edge 26, auth 12, inbucket 6) — в пределах ожидания ≈700–900. `supabase stop` — «Stopped», `docker ps` пуст. |
| 5 | Baseline + seed | **PASS** | Шапка baseline (:1–3): «generated from a read-only schema dump of the live dev project (read-only RPC generate_complete_schema_dump via anon key)» — не подозреваемый supabase-schema.sql (STATE:33: `SUPABASE_DB_URL` в .env не оказалось → RPC-дамп, единственное read-only обращение). 6 правок подтверждены в файле: (1) `DEFAULT gen_random_uuid()`/`now()` во всех таблицах (:7 и далее); (2) `users_pkey PRIMARY KEY (id)` (:133–135); (3) тела 4 функций развёрнуты, без вложенной обёртки (`delete_template` :223, `generate_complete_schema_dump` :246, `handle_new_auth_user` :500, `update_updated_at_column` :537); (4) политики в кавычках + `ON public.<table>` (:599+); (5) `ENABLE ROW LEVEL SECURITY` ровно 8 таблиц (:589–596); (6) триггер `on_auth_user_created AFTER INSERT ON auth.users` (:583). Каждая правка обоснована в STATE:33. Seed: 2 пользователя (bcrypt, confirmed email, auth.identities) + чужой публичный шаблон 3333…/узел 4444… (:94–135); реальных секретов нет; `db reset` применяет чисто (п.4). |
| 6 | Режимы | **PASS** | diff package.json: `dev`/`build`/`preview`/`start` не изменены; добавлены `dev:local`/`build:local`/`preview:local` (`--mode localtest`), `test:e2e:local`, `test:e2e:prod`; `test:e2e` = `E2E_TARGET=local … --grep-invert @prod-only` — смена дефолта задокументирована (STATE:35 «Осознанная смена дефолта безопасности», решение 30.12 STATE:64, SAFE_TESTING_DESIGN §2). **Факт: `npm run build` → exit 0, ✓ built in 6.97s.** `git diff e0f54b0..HEAD -- .env` пуст (untracked, не менялся). |
| 7 | Гигиена S3.6 | **PASS** | .gitignore: строка `package-lock.json` удалена, `tests/.env.localtest` добавлена (:23); `git ls-files package-lock.json` → tracked. ci.yml: единственный job `unit` — checkout@v4 → setup-node@v4 (24, cache npm) → npm ci → npm run test → npm run build; PyYAML: `jobs: ['unit']`, 5 шагов; e2e-job/secrets отсутствуют (13 удалённых строк с secrets/e2e в diff). Прод-cleanup (smoke.spec.js): `deleteNodeViaRestStrict` (DELETE, бросает при !ok) → `nodeExistsViaRest` (GET select=id) → цикл 2 попытки → `cleanupProdNodeOrFail` бросает `PROD CLEANUP FAILED … Remove it manually by UUID: ${nodeId}`; вызывается в `finally` только при label='prod' (:218–224). Код прочитан, прод-тест НЕ запускался. `REVIEWS/R1-review.md` tracked (`git ls-files`), закоммичен в ac1c7f8. ROADMAP: +1 строка бэклога CI-e2e в P1 (:37); раздел «Чего НЕ делаем» (:52) не тронут (весь diff ROADMAP = 1 добавленная строка). |
| 8 | Документы | **PASS** | docs/TEST_MATRIX.md: L0 — все 30 тестов поимённо (20 S2 + 10 guard), L1 — 3 (smoke + 2 RLS), L2 — legacy `@prod-only` + 3 плановых, каждый с «почему нельзя локально» (Vercel routing/OAuth-домен, env задеплоенного бандла, реальный SMTP) и планом сведения к нулю — обоснования разумны. STATE сверен с фактами: Docker 29.10.2 + причина (clone3/seccomp EPERM на 20.10.6, эскалация человеку — STATE:30), 9 контейнеров ≈700 MiB (замер ревью ≈621 — согласуется), 30/30 и 3 passed подтверждены ревью; статус MINOR R1: 1 — закрыт в S3.5 (check-ignore), 2/3 — закрыты в S3.6 (cleanup/gitignore+CI), 4 — первым push (STATE:42). sessions/2026-12-30-s3.5.md и -s3.6.md заполнены (задача, окружение, изменения, проверки). |

## Фактические прогоны (Node v24.10.0, Docker 29.10.2, CLI 2.70.5)

| Команда | Результат |
|---|---|
| `npm ci` | exit 0 |
| `npm run test` | **30 passed / 0 failed / 0 skipped** (5 файлов, 6.31 с) |
| `supabase start` → `db reset` | OK, baseline+seed применены с нуля без ошибок |
| `npm run test:e2e:local` | **3 passed (13.4 с)** — RLS×2 + smoke (9.8 с) |
| Cleanup-проверка (psql) | `nodes=0`, `templates=1`, `users=2` — тестовый узел удалён, seed цел |
| `docker stats --no-stream` | 9 контейнеров, ≈621 MiB суммарно (пик studio 169 MiB) |
| `npm run build` | exit 0, 6.97 с |
| `supabase stop` | Stopped; `docker ps` пуст |
| `test:e2e:prod` | НЕ запускался (запрет ревью); prod-cleanup проверен чтением кода |

## Находки

**BLOCKER:** нет. **MAJOR:** нет.

**MINOR:**
1. **Нет шаблона `tests/.env.localtest.example`** — файл gitignored и не воссоздаётся из репо автоматически; ревьюверу пришлось выводить креды из `supabase/seed.sql:30` и STATE:34. Новому агенту/машине L1 не запустится без ручного шага. Рекомендация: добавить коммитируемый example-файл (фиктивные локальные креды) или явную инструкцию создания в SAFE_TESTING_DESIGN §2 / sessions-шаблон.
2. **Local-cleanup остаётся best-effort** (`deleteNodeViaRest` c `console.warn`, smoke.spec.js:86–88) — допустимо для сбрасываемого локального стека, и ревью подтвердило nodes=0; но при сбое cleanup осиротевший узел не виден в отчёте. Рекомендация (не блокирует): логировать UUID осиротевшего узла заметным предупреждением в итогах прогона, либо переиспользовать strict-вариант и в L1.

**Наблюдения:** demo-anon JWT в `.env.localtest` и фиктивные пароли в seed.sql — публичные/локальные по дизайну (SAFE_TESTING_DESIGN §2), не утечка. Контейнеры именуются проектом `my-skills-organizer` (project_id из config.toml) — стек ревью и основного дерева общие по имени; параллельный запуск невозможен, для одного ревьюера корректно.

## Статус закрытия MINOR-находок R1
- **MINOR-1** (ignore tests/.env.localtest): закрыт в S3.5 — .gitignore:23, check-ignore подтверждён.
- **MINOR-2** (best-effort прод-cleanup): закрыт в S3.6 — `cleanupProdNodeOrFail` (DELETE→GET→retry→fail с UUID).
- **MINOR-3** (package-lock в ignore при tracked): закрыт в S3.6 — строка убрана, lock tracked.
- **MINOR-4** (CI ни разу не запускался): открыт by design — закрывается первым push после APPROVE (STATE:42).

## Вердикт: **APPROVE**

Диапазон соответствует S3.5/S3.6: src/ и прод-конфиг не тронуты, секретов нет, guard технически запрещает запись на прод из local-режима и покрыт тестами, локальный стек облегчён обоснованно (≈621 MiB), baseline из read-only дампа с 6 обоснованными правками применяется чисто, L1 3/3 и L0 30/30 зелёные (воспроизведено ревьювером), CI unit+build без secrets, гигиена закрыла MINOR-1..3 R1. Два MINOR не блокируют.

## Что смотреть в R3 (перед push S4)
1. Первый фактический прогон CI на GitHub (unit+build зелёный) — закрытие MINOR-4 R1; Vercel-деплой не сломан прод-конфигурацией.
2. S4 (починка тура): тесты сначала (characterization на сломанный тур → зелёные после фикса), тур проходит end-to-end; пересмотр обходов тура в smoke (cookie/Skip) — тест должен фиксировать завершение, а не обходить.
3. `user_tours` запись (completeTour/onStop), дубль `StopCallback` в SignIn.vue — регресс-тесты.
4. MINOR R2: example-файл локальных кредов; заметность сбоя local-cleanup.
5. Перед push: `git log -p` нового диапазона на секреты; `.env`/src-контракты не тронуты; ROADMAP-гейт недели 2.