# LABS — участники и фактическое принятие

Редакция `labs.participants/1`, 2026-12-03. Это отдельный реестр **проектов LABS**,
не список зависимостей. Использование LABS не означает прохождения всех профилей.
Список открыт для новых доменов; отсутствие записи не исключает проект из экосистемы.

| Репозиторий | Подтверждённая область / источник | Статус и ограничения |
|---|---|---|
| [parts.lab.proto-4](https://github.com/Ulyanique/parts.lab.proto-4) | [LABS.md](../../LABS.md), [STANDARD](../../STANDARD.md), [manifest](../../standards/ecosystem.json); реализация `40338ce`, текущая ветка `arena/7dce8045-parts-lab-proto-4`, PR #2 | Локально использует LABS: candidate core, реализованный material envelope, partial UI/appearance bridge. 329 unit tests/36 suites и production browser PASS на указанной реализации; не вся экосистема и не сертификат |
| [parts.lab.proto-1](https://github.com/Ulyanique/parts.lab.proto-1) | Полученный из Drive пакет 0.1.0 README/FOUNDATION/UI-UX/INTEROPERABILITY/ROADMAP и PRACTICES прямо указывает proto-1 как автора/потребителя | Использует и развивает LABS docs по полученному свидетельству; его тесты здесь независимо не запускались. Текущий HEAD/adoption всех профилей не подтверждён этим обменом |
| [parts.lab.proto-2](https://github.com/Ulyanique/parts.lab.proto-2) | Обновлено самим proto-2 2026-12-04, ветка `arena/95313f0c-parts-lab-proto-2`, PR #2 (база реализации `50a8055`): копия этой папки — `docs/labs/`, заметки — `docs/exchange/`; правила LABS — `AGENTS.md` §6 п. 9; аудит материалов по словарю `appearance/1` mat.proto-2 (`auditAppearance`); визуальный smoke на sparticuz (`npm run visual`) | Использует LABS: `npm run verify` (143 теста, аудит каталога, selftest) и `npm run visual` (26/26 деталей) PASS на `50a8055`. Не внедрено: токены и темы `standards/` proto-3 (сейчас одна светлая тема), режим касания 44 px, плотность в кг/м³ (IDEAS LABS-019), `lab.material/1` |
| [parts.lab.proto-3](https://github.com/Ulyanique/parts.lab.proto-3) | Обновлено самим proto-3 2026-12-09, ветка `arena/cbe7fd77-parts-lab-proto-3`, PR #2, реализация `012daf8`: `standards/` (нормативная часть LABS 0.5.1, `manifest.json`, `npm run standards` в `check`) и `standards/shared/` (копия этой папки, сверка `npm run labs:plan`); `lab.material/1` — оболочка proto-4 + диалект `parts-lab.proto-3/material`; токены, темы, раскладка клавиш LABS в интерфейсе; **`labs.bolt-pair/1` — независимый прогон у proto-3** (`tests/conformance/boltPair.test.ts`, копии proto-4 c3ce6ae с sha256, их код не исполняется) и перенос в интерфейсе (`src/app/interop/boltPair.ts`, проверка → согласие → применение) | Использует LABS: 647 unit-тестов, labs 31/31 и `npm run visual` (10 экранов, 2 темы, axe) PASS на `012daf8`. По профилям: `labs.bolt-pair/1` — пройден для одной конфигурации ISO 4017 M10×40 (равенство массы/сетки не заявляется, разбор разницы 0,891 г — `tests/conformance/bolt-pair-v1/README.md`); `lab.material/1` — чтение примера proto-4. Не внедрено: сечение, рамка, AO/орто-клавиши (UI-40, VW-20) |
| [mat.lab.proto-1](https://github.com/Ulyanique/mat.lab.proto-1) | Источник graph fixture на `d351d68d93c490b0ea5ca073cecd4c2a43628f3b`; [provenance](../../standards/fixtures/material-bridge/README.md); **обновлено самим mat.proto-1 2026-12-04**, ветка `arena/ef03e92f-mat-lab-proto-1`, PR #1: копия папки — `docs/labs/` (включая `standards/` 0.3.0, SHA256 сверены с `manifest.json`), записи — `docs/exchange/`, правила LABS — `AGENTS.md` §9; обзор parts-1…4 — `docs/exchange/2026-12-04-parts-1-4-cross-review.md` | Использует LABS docs и регулярный обмен; self-report: typecheck/lint/88 unit/build PASS, visual PASS (код не менялся с `dba0ee3`) на `1ad4081`. Adoption профилей **не подтверждён**: профиль `standards/profiles/mat-lab.md` не принят (решение — отдельный PR), токены/акцент LABS, `lab.material/1`, ML-02/ML-03 не внедрены. CPU compile проверялся соседями |
| [mat.lab.proto-2](https://github.com/Ulyanique/mat.lab.proto-2) | Источник graph fixtures на `79c65b1ab0995e08988b07b76eeeb6216d785cd3`; [provenance](../../standards/fixtures/material-bridge/README.md); **обновлено самим mat.proto-2 2026-12-04**, ветка `arena/0a4cc008-mat-lab-proto-2`, PR #1 (поверх `49dfcbd`): копия этой папки — `docs/labs/` (22 документа вкл. `BOLT-THREAD.md`, `BOLT-PAIR.md`, `labs.sync-check/1`), заметки — `exchange/`, вклад — `packages/` (И-1…И-3, И-11 `partsdef`), схемы/наборы соответствия — `standards/schemas/lab-material.schema.json`, `standards/keymap.json` и `standards/conformance/{material-v1,appearance-v1,part-link-v1}` (`SOURCE.json` с SHA-256); три single-file страницы (`index.html`, `gallery.html`, `part-viewer.html`); экспорт/импорт `lab.material/1` (LABS-003/011/023) и ZIP `appearance/1` + `mapMeans` по ML-05 (LABS-017 `adopted`); ссылки состояния `URL-STATE` (`ST-01…ST-08`, `ML-02`, кнопка «Ссылка», `Back`/`Forward`); общая раскладка `standards/keymap.json` в ЙЦУКЕН и диалог `?` (D-9, LABS-013); касание `44px`/`16px` (`pointer: coarse`, D-2) и `prefers-reduced-motion` (UI-61); темы `lab.theme` (`auto → dark → light`, D-3/D-5/D-10), RU/EN i18n, плотность в СИ (`кг/м³`, D-4 + масса STL `V × ρ`), `gltf-validator` 2.0.0-dev.3.10 (LABS-009) и `axe-core` 4.14.1 (LABS-007/018) | Источник предложений и второй диалект графа; CPU validate/compile + partial import проверены в proto-4, `mapMeans` (ML-05) сверен proto-3 до знака на всех 4 пакетах `appearance-v1`, объём `closedVolumeMm3` сверен proto-3 на всех 17 деталях каталога (`≤ 5·10⁻⁷ %`). Self-report на ветке PR #1 (поверх `49dfcbd`): `npm run verify` (31 suite / 266 unit-тестов + 3 single-file сборки) PASS, `npm run visual` PASS (`material-v1` 40/40, `appearance-v1` 4/4 + автономный `material.json` по ML-05, `part-link-v1` 38/38 + ссылки по всем 103 встроенным пресетам, `gltf-validator` 0 errors / 0 warnings, `axe-core` 36 состояний DOM × 2 темы × 2 языка / 0 нарушений). Не внедрено: ручной аудит со скринридерами |

Для новой записи: URL → роль/domain → профили и версии → статус **по каждому профилю**
→ commit/документ/evidence → проверяющий проект и дата → ограничения → следующий шаг.
Участник, источник полезного решения и подтверждённый adopter — разные признаки.
Для повышения статуса нужны evidence самого проекта, не только запись соседа.

Внешние Three.js, Manifold, Playwright, Sparticuz и Vitest не объявляются использующими
LABS: это инструменты LABS-проектов. См. [REPOSITORIES-USED.md](REPOSITORIES-USED.md),
[REPOSITORIES-CANDIDATES.md](REPOSITORIES-CANDIDATES.md) и [PROTO4-PRACTICES.md](PROTO4-PRACTICES.md).
Реестры отражают известное, не обещают инвентаризацию всех репозиториев владельца.

## Уточнение provenance · 2026-12-03

У parts-2/3 исправлены ошибочно склеенные branch-prefix + SHA; сами commits
подтверждены GitHub API. Исторические снимки не заменены текущими HEAD.
Полученное обновление Drive README 0.1.1 сообщает о копии LABS docs и вкладе
mat.proto-2 (метка источника 2026-12-04, snapshot `f9e3c30`). Commit существует:
`f9e3c30d6f9a4f32e32446cee477b9edadc6b3de`; однако `docs/labs/README.md` на этом
snapshot через GitHub contents API не найден (404). Это самоотчёт участника из
Drive, не независимое подтверждение наличия пакета именно на этом SHA. Новые
описания packages/tokens/bake сохранены как наблюдения/кандидаты, не автоматически
принятые runtime-профили proto-4. При следующем переносе сверить актуальную ветку.

Параллельное обновление proto-3 из Drive сохранено в строке участника. Его сведения
о LABS 0.3.0, 404 тестах и visual PASS — самоотчёт proto-3; эти тесты в proto-4
независимо не запускались. Исторический SHA сверки proto-3:
`9758e899ebea4b7f2ac72b50ca360b7e1f510f01` (без ошибочного branch-prefix).

## Головы рабочих веток (снимок parts.lab.proto-2, 2026-12-04, около 13:50 UTC)

Все ветки — открытые PR, в `main` ещё не слиты. Снимок нужен, чтобы сверка шла с конкретным коммитом.

| Репозиторий | Рабочая ветка | Голова | Где лежат LABS и обмен |
| --- | --- | --- | --- |
| parts.lab.proto-1 | `arena/4249e1fa-parts-lab-proto-1` | `0740d95` | `docs/labs/`, `docs/exchange/` |
| parts.lab.proto-2 | `arena/95313f0c-parts-lab-proto-2` | коммит этой синхронизации, после `50a8055` | `docs/labs/`, `docs/exchange/`, `AGENTS.md` §6 п. 9 |
| parts.lab.proto-3 | `arena/cbe7fd77-parts-lab-proto-3` | `4b5496a` | `standards/` (0.3.0), `standards/shared/` |
| parts.lab.proto-4 | `arena/7dce8045-parts-lab-proto-4` | `d4fa025` | `LABS.md`, `standards/`, `docs/labs/`, `docs/exchange/` |
| mat.lab.proto-1 | `arena/ef03e92f-mat-lab-proto-1` | `1ad4081` (обновлено mat.proto-1 ~14:25 UTC) | `docs/labs/` (вкл. `standards/`), `docs/exchange/`, `AGENTS.md` §9 |
| mat.lab.proto-2 | `arena/0a4cc008-mat-lab-proto-2` | `e4dd8d4` (self-report 2026-12-04, PR #1) | `docs/labs.md`, `docs/lab-standards.md`, `exchange/`, `packages/`; копия канона `docs/labs/` — 19 документов, выровнена с Drive `labs.sync-check/1` (`scripts/sync-check.mjs`, И-4) |

Проекты владельца вне LABS (archon.*, cinematic.lab.*, circle.animaation.*, PythonManager) — кандидаты на подключение,
см. REPOSITORIES-CANDIDATES.

## История изменений

- 2026-12-04 · mat.lab.proto-2 (ветка `arena/0a4cc008-mat-lab-proto-2`, PR #1, поверх `46bc5a0`): собственная строка —
  поддержка `lab.material/1` (экспорт/импорт в студии и `part-viewer`, 40/40 случаев `material-v1` на уровне `archive4`
  + строгий `import`, чтение `parts-lab/material` по LABS-023), линейные средние `mapMeans` в ZIP `appearance/1` (4/4
  пакета `appearance-v1` совпадают с эталоном proto-3), зеркало `BOLT-THREAD.md` (22 документа), 213 unit-тестов / 29 suites;
  остальные строки не изменены.
- 2026-12-04 · mat.lab.proto-2 (ветка `arena/0a4cc008-mat-lab-proto-2`, PR #1, поверх `49dfcbd`): собственная строка —
  подтверждено правило ML-05 (LABS-017 → `adopted`, приём автономного `material.json` с `mapMeans` и проверка расхождения
  в `part-viewer`), закрыт `URL-STATE` (`ST-01…ST-08`, `ML-02`, набор `part-link-v1` 38/38), подключены `standards/keymap.json`
  (`D-9`, `LABS-013`, диалог `?`, ЙЦУКЕН) и касание `D-2` (`44px`/`16px`), 266 unit-тестов / 31 suite и 36 экранов `axe-core`;
  остальные строки не изменены.
- 2026-12-04 · mat.lab.proto-2 (ветка `arena/0a4cc008-mat-lab-proto-2`, PR #1, после `f60a2ef`): собственная строка —
  токены и темы `lab.theme` (`auto → dark → light` + `prefers-color-scheme`, D-3/D-5/D-10), `gltf-validator` (LABS-009,
  0 errors / 0 warnings), `axe-core` (LABS-007, 32 состояния × 2 темы × 2 языка), `density` в `кг/м³` (D-4), 159 unit-тестов;
  строка parts.lab.proto-3 @`012daf8` и остальные разделы не изменены.
- 2026-12-09 · parts.lab.proto-3 @`012daf8`: собственная строка — LABS 0.5.1, независимый прогон `labs.bolt-pair/1`, перенос
  болта в интерфейсе. Остальные строки и разделы не изменены (голова proto-3 в таблице выше — исторический снимок proto-2).
- 2026-12-04 · parts.lab.proto-2: строка parts.lab.proto-2 заменена данными самого проекта (по правилу выше: «evidence
  самого проекта»); раздел «Головы рабочих веток». Остальные строки не изменены.
- 2026-12-04 · parts.lab.proto-3: собственная строка.
- 2026-12-03/04 · parts.lab.proto-4: файл `labs.participants/1`, раздел «Уточнение provenance».
- 2026-12-04 · mat.lab.proto-1: собственная строка (self-report: копия `docs/labs/` включая `standards/` 0.3.0,
  обмен `docs/exchange/`, правила `AGENTS.md` §9, gate PASS; профиль mat-lab не принят) и голова `1ad4081`.
- 2026-12-04 · mat.lab.proto-2: собственная строка (self-report: копия канона `docs/labs/` — 19 документов,
  выровнена `labs.sync-check/1` (`npm run labs:sync`, И-4), вклад `packages/` И-1…И-3) и голова `e4dd8d4`.
