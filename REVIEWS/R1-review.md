# R1 — независимое ревью тестовой инфраструктуры (S1–S3)

- **Ревьюируемый SHA:** `e0f54b01873d633a72338f5d0bc0472eff7923ff` (detached HEAD worktree `/home/yurii/Projects/VueJs/skills-organizer-review`)
- **Дата ревью:** 2026-12-29
- **Диапазон:** `f5fa698..e0f54b0`, 6 коммитов:
  - `2f47df8` chore: handoff kit (S1, только AGENTS/PROJECT_STATE/PROMPTS/ROADMAP/TESTS)
  - `7849d4e` docs: аудит S1 (только PROJECT_STATE.md)
  - `f7f5d8d` test: Vitest-каркас, фикстуры, characterization (S2)
  - `c02c1fa` docs: S2 (только PROJECT_STATE.md)
  - `9da8334` test: Playwright smoke, CI, прокси (S3)
  - `e0f54b0` docs: S3 (только PROJECT_STATE.md)
- **Важно о границах:** в worktree HEAD = `e0f54b0` (S3). Основное дерево уже на `35919b6` (S3.5), который **вне зафиксированного диапазона R1**. Всё, что касается S3.5 (guard local-режима, локальный стек, TEST_MATRIX, SAFE_TESTING_DESIGN), в этом ревью помечено N/A — подлежит отдельному ревью R2.
- Ревьювер код не редактировал, не коммитил, не пушил, не деплоил; в удалённый Supabase не писал; прод-e2e не запускал. Docker-контейнеры не поднимались (`docker ps` пуст; `supabase stop` не требуется).

## Таблица чек-листа

| № | Пункт | Вердикт | Доказательство |
|---|-------|---------|----------------|
| 1 | Scope: S2/S3 без правок `src/`, легаси `test/` не тронут | **PASS** | `git diff f5fa698..HEAD -- src/ test/ .env vercel.json` — пустой вывод. Per-commit: `git show --stat f7f5d8d 9da8334 c02c1fa e0f54b0` — ни один не трогает `src/`, `.env`, `test/`. `git diff --stat f5fa698..HEAD -- test/ \| wc -l` → 0. Diff диапазона: 28 файлов, только тесты/e2e/CI/docs/package(.lock)/.gitignore. `vite.config.js`, `vercel.json`, `supabase/config.toml` — без изменений (`git diff` пуст). |
| 2 | Секреты: нет ключей/паролей/строк подключения в git; .gitignore | **PASS** (1 MINOR) | `git log -p f5fa698..HEAD \| grep -Ei 'eyJ…\|postgres://\|password\s*[:=]\|service_role'` → только 3 безобидных совпадения: `E2E_PASSWORD: ${{ secrets.E2E_PASSWORD }}` (ci.yml:37), `const PASSWORD = env.E2E_PASSWORD \|\| ''` (smoke.spec.js:6), `signInWithPassword` в моке (supabaseMock.js:126). JWT (`eyJ`), `postgres://`, `service_role` — 0 совпадений. `grep -rniE 'eyJ\|supabase\.co\|password\|apikey' tests/fixtures/` — пусто. `git ls-files` — `.env`/`tests/.env.test` не отслеживаются; `env.example` содержит только плейсхолдеры. `git check-ignore -v .env tests/.env.test` → покрыты (.gitignore:22–23). `tests/.env.localtest` НЕ покрыт — MINOR-1 (файла нет, относится к будущему S3.5). |
| 3 | Тесты честные; фактический прогон | **PASS** | Фактически: `npm ci` (exit 0, целостность lock подтверждена) → `npm run test` (Node 24): **Test Files 4 passed (4), Tests 20 passed (20), 0 failed, 0 skipped**, Vitest 2.1.9, 2.67 с. Skip/`.only`/пустых ассертов нет (`grep 'skip\|todo\|\.only' tests/*.spec.js` — пусто). KNOWN DEFECT-тесты утверждают ТЕКУЩЕЕ поведение и сверены с исходниками: маскировка ошибок — общий try/catch в `src/components/Templates.vue` (`handleFileSelect`, строки ~684–693: `JSON.parse` + `validateTemplateData` в одном try → `parse_error`), тест tests/validation.spec.js:130–143 помечен «KNOWN DEFECT (фикс в S5)»; namespace вместо `.default` — `src/store/lang.js:11–17` (`import(...).then(msgs => i18n.setLocaleMessage(payload, msgs))`), тест tests/i18n.spec.js:50–78 проверяет и ru, и возврат к en. Моки без сети: все 4 спека делают `vi.mock('@/helpers/supabaseConfig')`; единственный `createClient` в src — src/helpers/supabaseConfig.js:6 (перехвачен моком); tests/helpers/supabaseMock.js — чистая память (очереди ответов, никаких fetch/http). |
| 4 | e2e и прокси (S3): обвязка не в приложении; smoke чистит свои данные; креды из env | **PASS** (1 MINOR) | `grep -rn 'supabase-proxy\|54321' src/ vite.config.js index.html` — пусто; прокси поднимается только `webServer` в playwright.config.js:24–53 и только при baseURL=localhost:3000 (строка 11, 76). Подмена — исключительно `VITE_SUPABASE_URL` dev-сервера (playwright.config.js:49). Smoke (e2e/smoke.spec.js) создаёт один узел с уникальным title `E2E smoke ${Date.now()}` (строка 95) и удаляет только его по id через REST DELETE в `finally` (строки 68–89, 163–166). Креды только из env/`.env`/`tests/.env.test` (e2e/support/env.js:25–36, приоритет у process.env); без них `test.skip` (smoke.spec.js:92). Guard local-режима и дефолт `test:e2e` → local: **N/A для R1** (это S3.5, вне диапазона; в HEAD скрипт `test:e2e` = `playwright test` против удалённого dev-проекта, что задокументировано в PROJECT_STATE.md:26 и журнале решений 28.12.2026). MINOR-2: при падении cleanup только `console.warn` (smoke.spec.js:87) — осиротевший узел не флагует прогон. |
| 5 | Локальный стек (S3.5): config.toml, baseline-миграция, db reset, seed, L1 | **N/A / NOT VERIFIABLE** | S3.5 (`35919b6`) отсутствует в зафиксированном worktree (`git worktree list`: review = e0f54b0). В диапазоне `git diff f5fa698..HEAD -- supabase/` пуст — config.toml/миграции/seed не менялись. L1 (`supabase start` → `test:e2e:local` → `stop`) не запускался: скрипта `test:e2e:local` в HEAD нет, стек к диапазону не относится. Docker stats: контейнеры не запускались. Проверить в R2 на `35919b6`. |
| 6 | CI: валидность, unit без секретов, e2e self-skip | **PASS** (1 MINOR) | YAML распарсен (`python3 -c "import yaml; yaml.safe_load(...)"` → jobs: `unit`, `e2e`; `e2e.needs: unit`). Job `unit` (ci.yml:14–29): checkout → setup-node 24 → `npm ci` → `npm run test`, секретов не требует. Job `e2e` (ci.yml:51–67): шаг `Check e2e secrets` пишет `configured=false` + `::notice` при отсутствии любого из 4 secrets; install/run/artifact имеют `if: steps.secrets.outputs.configured == 'true'` — без секретов job зелёный со skip-notice. Ключей в workflow нет (только `${{ secrets.* }}`). MINOR-3: `package-lock.json` одновременно отслеживается в git и перечислен в `.gitignore` (унаследовано, не регресс диапазона) — путаница; CI `cache: npm` и `npm ci` от него зависят. |
| 7 | Документация соответствует реальности | **PASS** (1 MINOR) | PROJECT_STATE.md сверен с кодом/прогонами: 20 тестов / 4 файла — совпадает с фактом; версии vitest 2.1.9 / @vue/test-utils 1.3.6 / jsdom 29.1.1 / @playwright/test 1.66.1 — совпадают с package.json и выводом Vitest; описания фикстур, моков, прокси, CI, KNOWN DEFECT — совпадают с прочитанным кодом (см. п.3, 4, 6). Журнал сеансов S1–S3 заполнен (PROJECT_STATE.md:51–53), журнал решений содержит решения человека о моках/удалённом dev-проекте (строки 46–47). Каталога `sessions/` в HEAD нет — журналом по конституции является PROJECT_STATE.md, он ведётся; отсутствие отдельного каталога не нарушение AGENTS.md. `docs/TEST_MATRIX.md`, `SAFE_TESTING_DESIGN.md` — отсутствуют (артефакты S3.5, N/A для R1). MINOR-4: STATE утверждает «push не делался / workflow не запускался» — на момент коммита правдоподобно, но CI фактически ни разу не исполнялся (гейт недели 1 ROADMAP «зелёный smoke в CI» ещё не достигнут). |
| 8 | Регресс прода: build, прод-конфигурация | **PASS** | `npm run build` (Node 24) — exit 0, `✓ built in 6.64s`; предупреждения (чанк >500 кБ, CSS Stylus) — те же, что зафиксированы в S1, не новые. `.env` не отслеживается и не менялся в диапазоне; скрипты `dev`/`build`/`start`/`preview` в package.json без изменений (diff только добавляет `test`, `test:watch`, `test:e2e` и 4 devDependencies); `vercel.json`, `vite.config.js` — diff пуст. |

## Фактические прогоны (окружение ревью: Node v24.10.0 через nvm)

| Команда | Результат |
|---|---|
| `npm ci` | exit 0 (целостность package-lock подтверждена; audit-предупреждения — известные, зафиксированы в STATE) |
| `npm run test` | **20 passed / 0 failed / 0 skipped**, 4 файла, Vitest 2.1.9, 2.67 с |
| `npm run build` | exit 0, 6.64 с, предупреждения о размере чанка (предсуществующие) |
| `npm run test:e2e` | **НЕ запускался** (сознательно): пишет в общий удалённый dev-Supabase; в worktree нет `.env`/`tests/.env.test` с кредами; прод-e2e запрещён заданием ревью |
| `supabase start` / `test:e2e:local` / `supabase stop` | **N/A** — S3.5 вне диапазона R1; контейнеры не поднимались (`docker ps` пуст) |
| Рабочее дерево после прогонов | `git status --short` — чисто (dist/, test-results/ игнорируются) |

## Находки

### BLOCKER
Нет.

### MAJOR
Нет.

### MINOR
1. **`.gitignore` не покрывает `tests/.env.localtest`** — `.gitignore:22–23` (есть только `.env`, `tests/.env.test`). Файла пока нет, но S3.5 вводит local-режим; если креды локального стека лягут в `tests/.env.localtest`, они не будут защищены ignore. Рекомендация: добавить строку в `.gitignore` в сеансе S3.5 (проверить в R2, возможно уже сделано в `35919b6`).
2. **Cleanup smoke-узла «best-effort»** — `e2e/smoke.spec.js:86–88`: при ошибке DELETE только `console.warn`, прогон остаётся зелёным, узел `E2E smoke …` осиротевает в общем удалённом dev-проекте. STATE утверждает «аккаунт после прогонов чист» — это наблюденный факт, а не гарантия. Рекомендация: в S3.5/S5 сделать cleanup проверяемым (assert или явный failed-статус при неудаle), либо перейти на локальный стек (S3.5 это и делает).
3. **`package-lock.json` одновременно tracked и в `.gitignore`** — `.gitignore` (строка `package-lock.json`, унаследовано до диапазона). CI (`cache: npm`, `npm ci`) зависит от лока; ignore-строка вводит в заблуждение и может привести к случайному `git rm --cached`. Не регресс S1–S3. Рекомендация: убрать строку из `.gitignore` отдельным маленьким коммитом с записью в STATE.
4. **CI ни разу не исполнялся** — PROJECT_STATE.md:28 честно фиксирует «push не делался». Гейт недели 1 ROADMAP («зелёный smoke в CI») не достигнут; корректность self-skip проверена только чтением YAML/условий. Рекомендация: после push проверить фактический прогон unit-job и skip-notice e2e-job без secrets.

### Наблюдения (не дефекты диапазона)
- Прокси `e2e/support/supabase-proxy.mjs` слушает только `127.0.0.1` (строка 87), CORS `*` допустим для тестовой обвязки; в приложение не встроен, в прод не попадает. Обоснование (зависание долгоживущих TCP в этой сети) задокументировано в STATE:27 и решении 28.12.2026.
- Перезапись `package-lock.json` в S3 (3103 строк) проверена: добавлены только тестовые деревья (vitest/jsdom/playwright/@vue/test-utils + transitive, вкл. вложенный jsdom для fabric), удалены осиротевшие transitive `canvas` (~80 записей верхнего уровня, node-pre-gyp и пр.); `lockfileVersion: 3` не менялся; нестандартных `resolved` URL нет; `npm ci` проходит. Соответствует заявлению STATE:33.
- Легаси `test/` не тронут; `supabase/config.toml`, `supabase-schema.sql`, Edge Function — вне diff.

## Итоговый вердикт: **APPROVE**

Диапазон `f5fa698..e0f54b0` (S1–S3) соответствует заявленным задачам: малые diff'ы, `src/` и прод-конфигурация не тронуты, секретов в git нет, 20 characterization-тестов честные и зелёные (фактически воспроизведено), KNOWN DEFECT зафиксированы корректно с пометкой «фикс в S5», e2e/прокси — изолированная тестовая обвязка, CI валиден и само-скипается без секретов, build зелёный. BLOCKER/MAJOR нет; 4 MINOR не блокируют.

## Что проверить в следующем ревью (R2, коммит `35919b6` — S3.5)
1. Guard «local-режим не может писать на удалённый URL»: прочитать код, запустить unit-тест guard'а, попробовать обойти (E2E_BASE_URL/E2E_SUPABASE_URL подмена).
2. Осознанность и документированность переключения дефолта `test:e2e` на local; SAFE_TESTING_DESIGN.md и docs/TEST_MATRIX.md (покрытие всех тестов, L2-обоснования).
3. Локальный стек: облегчение config.toml, происхождение baseline-миграции (read-only дамп vs supabase-schema.sql), чистота `supabase db reset`, seed без реальных секретов, service_role не в git; L1-прогон `supabase start → test:e2e:local → supabase stop` + docker stats при RAM ~4.4 ГБ.
4. Закрыт ли MINOR-1 (`.gitignore` для `tests/.env.localtest`) и MINOR-2 (гарантированный cleanup).
5. Отсутствие изменений `src/` и `.env` в S3.5; фактический первый прогон CI на GitHub после push.