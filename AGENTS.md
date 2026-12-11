# AGENTS.md

Заметки для AI-агентов и разработчиков, работающих с этим репозиторием.
Цель — быстрее входить в проект, не повторять грабли и обмениваться опытом с параллельным проектом.

---

## 1. Что это

**PROCMAT** (`mat.lab.proto-2`) — редактор процедурных PBR-материалов:
JSON-граф узлов (`procmat/1`) → GLSL → бесшовные GPU-текстуры (MRT half-float) → превью в three.js → экспорт PNG/ZIP/JSON.

- Стек: React 19, Vite 7, Tailwind 4, Zustand 5, three r187, TypeScript 5.9 (strict).
- Ядро `src/lib/procmat/` самодостаточно (зависимость только `three`) и копируется в другие проекты целиком.
- Библиотека: 83 материала, строится фабриками `GraphBuilder` (см. `src/lib/procmat/library/`; огонь — `fire.ts`, LABS-022).

### Родственный проект: [mat.lab.proto-1](https://github.com/Ulyanique/mat.lab.proto-1)

Параллельная реализация той же идеи («matgen», папка `src/lib/matgen/`, 64 материала в `/materials/*.json`).
Правило: **регулярно сверяться и обмениваться лучшим** — см. раздел 6.

---

## 2. Команды

```bash
npm ci               # установка (обязательно ДО build/dev — без node_modules vite не найдётся)
npm run dev          # dev-сервер (vite, порт 5173)
npm run build        # продакшн-сборка (один HTML через vite-plugin-singlefile)
npm run typecheck    # tsc --noEmit (strict)
npm run lint         # ESLint: typescript-eslint + react-hooks
npm test             # Vitest (21 тест: компилятор, граф, вариации, валидность библиотеки)
npm run format       # Prettier (запись) / format:check — проверка
npm run visual       # визуальный smoke-тест: headless Chromium + WebGL2 (SwiftShader)
```

CI-эталон: `typecheck → lint → test → build` (см. `.github/workflows-updates/ci.yml`).

---

## 3. Архитектура и правила модульности

```
src/
  lib/procmat/   # ЯДРО. Без React, без DOM. Только three. Копируется в чужие проекты как есть.
    types.ts     # MaterialGraph, NodeDef, ParamDef... Схема "procmat/1"
    nodes.ts     # ~25 типов узлов (emit → GLSL). Новый узел = запись в DEFS + (опц.) glsl.ts
    compiler.ts  # граф → GLSL; validateGraph; graphSignature (кэш-ключ топологии)
    baker.ts     # GPU-запекание: MRT half-float, нормали Собелем, тайловый экспорт до 8K
    glsl.ts      # тайлящиеся шумы/утилиты (периодический хэш, voronoi, fbm...)
    graph.ts     # чистые операции графа (connect/disconnect/remove/autoLayout), иммутабельно
    variation.ts # mulberry32, rerollSeeds, varyGraph, randomizeGraph, applyVariant
    three.ts     # адаптер: BakedMaps → MeshPhysicalMaterial
    library/     # 83 материала-фабрики (wood/metal/glass/stone/earth/synthetic/fire)
  studio/       # Studio.ts (three-сцена, окружения, превью-нода, миниатюры) + store.ts (Zustand)
  ui/           # Viewport, NodeEditor, Inspector, Library, widgets, ErrorBoundary
  App.tsx       # раскладка, горячие клавиши
```

Правила:

1. **Слои не смешиваются**: `lib/procmat` не знает про React/DOM/стор; `ui` не знает про GLSL.
2. **Иммутабельность графа**: операции в `graph.ts`/`variation.ts` возвращают новый граф, не мутируют.
3. **Валидируй всё извне**: любой чужой JSON проходит `validateGraph` ДО `compileGraph` (и лимиты в `importText`).
4. **Disposable**: новый GPU-ресурс (RT, geometry, material, texture, pmrem) обязан попасть в `dispose()` своего класса.
5. **Бесшовность**: масштабы шумов — целые; новый генератор обязан быть периодическим (заворачивать хэш ячеек по периоду).
6. Стор — единственный источник истины UI; подписка Studio — через `useStore.subscribe` в `Viewport.tsx`.

---

## 4. Грабли (проверено на себе)

- **`npx tsc` качает мусорный пакет `tsc@2.0.4`.** Только `npm run typecheck` / `./node_modules/.bin/tsc`.
- **`npm run build` без `npm ci`** падает (`vite: not found`).
- **Чистый Node ESM не запускает TS-код проекта** — импорты без расширений (`./library/wood`).
  Для runtime-проверок ядра использовать `npx tsx -e "..."` (работает с extensionless) или Vitest.
- **Токен GitHub App без permission `workflows` не может пушить `.github/workflows/*`**
  (`refusing to allow a GitHub App to create or update workflow`). Workflow кладём в
  `.github/workflows-updates/` — человек переносит вручную. Подробности: `.github/workflows-updates/README.md`.
- **`gh pr edit` падает** на deprecated GraphQL-поле (Projects classic). Обход: `gh api repos/OWNER/REPO/pulls/N -X PATCH -F body=@file.md`.
- **Vite-превью в песочнице**: нужен `server.allowedHosts: true` (уже в `vite.config.ts`), иначе платформа отдаёт 403.
- **@sparticuz/chromium вне Lambda не распаковывает системные библиотеки** (al2023.tar.br) и падает
  с `libnspr4.so: not found`. `scripts/visual-check.mjs` решает это: ручной `inflate()` + `LD_LIBRARY_PATH`.
- **WebGL в headless**: флаги SwiftShader уже подобраны (`chromium.args` + graphics mode); в SteamHeadless-среде WebGL2 работает программно.
- **Лимиты валидации**: узлов ≤ 500, scale ≤ 1024 (лимит поднят под библиотеку `wood.*`, где 600), экспорт 64..8192 и кратен 1024.
- **StrictMode double-mount**: без полного `dispose()` у Studio/Baker утекают контексты WebGL. Проверять правки рендера на двойное монтирование.

---

## 5. Визуальные тесты

`npm run visual` — smoke-тест в headless Chromium (портативный, от sparticuz, библиотеки в комплекте):

1. Собирает/берёт `BASE_URL` (можно указать на работающий dev-сервер).
2. Проверяет: `<canvas>`, контекст WebGL2, `window.__studio`, список библиотеки (`data-library-item`).
3. Снимает `screenshots/studio.png` + переключает материал и снимает второй кадр.
4. Падает при console.error / pageerror / отсутствии WebGL2 / подозрительно пустом скриншоте / любом нарушении `axe-core` (WCAG 2.1 A/AA + `best-practice` на 16 состояниях трёх страниц в RU/EN с негативным контролем мутации, LABS-007; готовность сцен — `data-viewport-state`, LABS-018).

Скриншоты в `.gitignore`. Для «золотых» diff-тестов (сравнение с эталоном) использовать
puppeteer `page.screenshot({ clip })` по вьюпорту + pixelmatch — при необходимости добавить.

---

## 6. Обмен опытом между лабораториями

**Экосистема — LABS** (устав: [`docs/labs.md`](docs/labs.md), стандарт: [`docs/lab-standards.md`](docs/lab-standards.md)).
Родственные проекты: [mat.lab.proto-1](https://github.com/Ulyanique/mat.lab.proto-1) (matgen, 64 JSON-материала)
и **parts.lab.proto-1…4** (параметрические детали: крепёж ISO/DIN, подшипники, CSG).

Общие правила:

- **Общий стандарт** всех лабораторий — [`docs/lab-standards.md`](docs/lab-standards.md):
  стек, слои, контракты данных (`appearance/1`, `procmat/1`), UI/UX-токены, тесты, экспорт.
  Изменения стандарта — через PR + повышение версии, файл копируется во все репозитории.
- Обменные документы: [`docs/proto-1-exchange.md`](docs/proto-1-exchange.md) (matgen ↔ procmat),
  [`docs/parts-lab-exchange.md`](docs/parts-lab-exchange.md) (parts.lab ↔ mat.lab, обмен материалами).
- **Канонический LABS-пакет документов**: Google Drive `arena.ai/LABS` — папка обмена
  экосистемы LABS (живые документы: README, FOUNDATION, UI-UX, INTEROPERABILITY, ROADMAP,
  PRACTICES, EXCHANGE, BROWSER-TESTING, REPOSITORIES-USED, REPOSITORIES-CANDIDATES, SYNC,
  SYNC-TOOL, PARTICIPANTS, IDEAS, PROTO4-PRACTICES; у proto-3 ещё нормативная подпапка
  `standards/` с manifest.json); копии для истории и автономного доступа — `docs/labs/`.
  Канон хранится везде одновременно, ни одна копия не «главнее» (EXCHANGE.md, proto-3).
  Синхронизация — по протоколу SYNC.md (labs.sync/1): три версии (предок/своя/удалённая),
  слияние без last-write-wins, перечитать перед записью, обновлять существующий file_id
  (не создавать дубликаты), фиксировать версию/дату/источник, помечать sync debt.
- **Снапшот библиотеки для обмена**: `npm run export:library` → `materials/*.json` + `index.json`
  (генерируется, не редактировать руками; охраняется тестом).
- **Конвертеры LABS**: `npm run convert:matgen` (63 материала proto-1 → procmat),
  `npm run convert:parts` (20 покрытий parts-2 → пресеты). Фикстуры в `exchange/`,
  охраняются тестами. Пакеты-референсы экосистемы — `packages/` (И-1), шаблон новой
  лаборатории — `packages/labs-template/` (И-2).
- **Огонь (LABS-022)**: анимированные материалы `fire.*` в библиотеке — лава, газовые пламени
  (метан/медь/калий). Узлы `input.time` + `uv.scroll`; freeze-режим `?freeze=1&t=2`
  останавливает время для детерминированных visual-тестов (Studio.setFrozen).
- **lab.fx/1**: эффекты поверх материала (поле `fx` графа) — stateless GPU-искры и дым
  (позиции в вершинном шейдере от u_time, CPU в кадре ноль; бейкер и экспортёры fx игнорируют).
  Bloom-постпроцесс — тумблер «Свечение» (ленивый EffectComposer).
- **Подсказка показа `view`**: необязательное поле графа procmat/1 — рекомендация показа
  (`tone`/`background`/`bloom`/`exposure`; интероп-читатели игнорируют). Студия применяет её
  при выборе материала из библиотеки (и в «Случайном материале»), не перебивая ручные правки
  после; ручные выставления перекрывают последующие загрузки только в рамках той же подсказки.
- **labs-cli (И-3)**: `npm run labs -- list|run|matrix` — единые команды экосистемы
  поверх npm-скриптов (с алиасами диалектов) и матрица соответствия `labs.matrix/1`
  по клонам (`packages/labs-cli/`; конфиг `labs.config.json` + gitignored
  `labs.config.local.json`). Снапшот матрицы — `exchange/matrix-*.md`.
- **Галерея-витрина (И-5, LABS-006)**: `gallery.html` — статическая страница (отдельный
  single-file билд `vite.gallery.config.ts`, `npm run build` собирает обе): снапшоты
  `materials/` + `exchange/out-parts/` (procmat и parts на одной сцене) вшиваются
  `import.meta.glob`; миниатюры пекутся в браузере (idle-очередь, приоритет видимым);
  view-hint применяется автоматически; клик — живой просмотр (форма, тайлинг, пауза).
  Тест-крючки URL: `?only=<категория>`, `?limit=N`, `?freeze=1&t=2`. Ядро —
  `src/gallery/` (data/bake/Gallery).
- **Бот синхронизации канона (И-4, LABS-010)**: `npm run labs:sync` — сверка `docs/labs/`
  с Drive-манифестом (`exchange/drive-snapshot/manifest.json`, gitignored; скачивается
  коннектором перед запуском по labs.sync/1) и клонами из labs.config. Отчёт
  `labs.sync-check/1`: match / drift-cosmetic / drift / missing-local / local-only;
  exit 0/2/1 как у labs.sync-tool proto-4. `-- --fix` выравнивает копию по свежему
  снимку и пишет receipt `exchange/sync-receipt-*.json`. Ядро —
  `src/lib/labsync/sync-check.ts` (тесты рядом); `--pr` печатает git/gh команды.
- Перед значимыми изменениями сверяться с обменными документами: возможно, в родственных
  прото уже есть лучшая реализация, или найденное здесь стоит предложить им.

Сравнение с proto-1 зафиксировано в `docs/proto-1-exchange.md`. Кратко:

**Взять из proto-1 сюда:**

- `vary`-коэффициенты на уровне ParamDef (тонкая настройка рандомизации по каждому параметру) — у нас сейчас только `"abs"|"rel"|"none"` и почти ничего не настроено.
- Материалы как отдельные JSON-файлы (`/materials/*.json` + index) — удобный контракт для обмена и diff-ревью (частично сделано: снапшот `materials/`).
- `normalizeDoc` (санитизация чужого JSON: дефолты, выкидывание неизвестных нод/связей) — дополнение к validateGraph.
- Дополнительные выходы coords-ноды (u/v/radial/angle) и генераторы: waves, rings, bricks-as-node, combine/separate.

**Предложить proto-1 (наши находки):**

- `validateGraph` с детектом циклов, диапазонами и лимитами; санитизация NaN в uniform-ах.
- Сигнатура топологии + LRU-кэш программ (у них пересборка на каждый bake).
- ErrorBoundary + понятная ошибка при отсутствии WebGL2; полный dispose (у них он частичный).
- Тесты ядра + визуальный smoke через sparticuz Chromium (у них тестов нет вовсе).

---

## 7. Правила работы в этом репозитории

- Язык ответов, комментариев и документации — **русский** (как в исходном запросе пользователя).
- Ветка сессии — `arena/0a4cc008-mat-lab-proto-2`; PR открыт на `main`.
- CI-workflow — только через `.github/workflows-updates/` (см. п.4).
- Стандарты: ESLint + Prettier + EditorConfig; новый код обязан проходить `npm run verify`
  (typecheck + lint + test + production-build; tsconfig покрывает `src` и `packages/`, кроме labs-template).
- Принятая версия экосистемы LABS: устав **labs 0.1** (`docs/labs.md`), стандарт **lab-standards 0.1-draft** (`docs/lab-standards.md`).
- Развитие экосистемы — через roadmap идей в `docs/labs.md` §6: сначала реализация в одном прото, потом фиксация в стандарте и перенос.
- Каждый заметный вывод/находку агента фиксировать здесь или в `docs/`, а не только в чате.
