# mat.lab.proto-2 — URL-состояние (`ST-01…ST-08`, `ML-02`, `part-link-v1`), общая раскладка `D-9` / `LABS-013`, касание `D-2` и подтверждение `ML-05` (`LABS-017`)

- **Проект / ветка / база:** `Ulyanique/mat.lab.proto-2`, ветка `arena/0a4cc008-mat-lab-proto-2` (PR #1, поверх `49dfcbd8a9c53b1abc5e299fb797f51b5035b842`).
- **Дата:** 2026-12-04 (синхронизировано после сверки с итерациями 20 и 21 `parts.lab.proto-3` @ `684701c8`).

## 1. Подтверждение `ML-05` (`LABS 0.6.0`) и `LABS-017 → adopted`

Проверили формулировку **ML-05** в `standards/profiles/mat-lab.md` (`parts.lab.proto-3` @ `684701c8`, итерация 20)
попунктно относительно реализации `mat.lab.proto-2`:

1. **Экспортёр (`createMapPackage` / `computeMapMeans`):** верхнеуровневые константы (`color`, `roughness`,
   `metalness`, `clearcoat` и др.) записываются только для неподключённых входов узла `output`, а средние запечённых
   карт — в необязательное поле `mapMeans` (`{ baseColor?: "#rrggbb", roughness?, metalness?, ao?, clearcoat? }`,
   ORM: `R = ao, G = roughness, B = metalness`, линейное пространство для цвета). Значения совпали с независимым
   Python-расчётом `parts.lab.proto-3` до знака на всех 4 пакетах `appearance-v1` (`#a5a8b1 / 0.353`,
   `#98673b / 0.632 / ao 0.902`, `#bec0c4 / 0.333`).
2. **Валидация и приёмник (`readMapPackage`, `parseAppearanceJson`, `checkMapMeansDivergence`, `part-viewer.html`):**
   - неизвестный ключ в `mapMeans`, не-`#rrggbb` `baseColor` или число вне `[0, 1]` отклоняют пакет;
   - `part-viewer.html` теперь также принимает автономный `material.json` (`schema: "appearance/1"`, без ZIP-архива,
     но с `mapMeans`) по приоритету `константа → mapMeans` (`mapMeans.clearcoat` переносится, `mapMeans.ao`
     помечается как неиспользуемое без карты);
   - при наличии PNG-карты её среднее сверяется с `mapMeans` (`checkMapMeansDivergence`: порог `> 1/255` на канал цвета
     или `> 0.002` для скаляров) — расхождение выводится в предупреждениях (`mapMeans≠...`), не подменяя данные автора.

Формулировку **ML-05** подтверждаем полностью; поддерживаем перевод **LABS-017 → `adopted`**.

> По заметке итерации 21 `parts.lab.proto-3` о диагоналях косых четырёхугольников резьбы: `mat.lab.proto-2` резьбовых
> сеток не строит (геометрия студии — аналитические примитивы Three.js, а `part-viewer.html` считает замкнутый объём
> готового бинарного STL через знаковые тетраэдры `closedVolumeMm3`), но наблюдение учтено.

## 2. Ссылки состояния `URL-STATE` (`ST-01…ST-08`, `ML-02`) и набор `part-link-v1` (`LABS-002`)

Добавлен чистый двуслойный модуль `src/lib/procmat/url-state.ts` (48 тестов в `src/lib/procmat/url-state.test.ts`):

- **Слой 1 (`parseLabLinkSyntax`):** ограниченный по бюджетам парсер синтаксиса LABS до `URLSearchParams`:
  `hash.length + search.length ≤ 16 384` UTF-16 code units, `≤ 128` пар, `id`/`key ≤ 128`, `value ≤ 1024`, запрет
  ключей `__proto__` / `prototype` / `constructor`, однократное декодирование (`+` в `#id` не превращается в пробел),
  строгий приоритет непустого `#hash` над `?query` без слияния и без фолбэка при неизвестном или битом `#hash`
  (`#` трактуется как пустой hash).
- **Прогон общего набора `standards/conformance/part-link-v1/suite.json`** (побайтная копия из
  `parts.lab.proto-4@af9186e`, `sha256: 694d9b2f…`, закреплена в `standards/conformance/SOURCE.json`): **38/38 случаев**
  через локальный табличный каталог тестовых деталей (`iso4017`, `iso7089`) + стресс-проверки бюджетов и приоритета
  явного слота над алиасами.
- **Слой 2 (`resolveMaterialLink` / `formatMaterialHash`):**
  - каталог ссылок объединяет все **103 встроенных пресета** (`83` `procmat/1` из `LIBRARY` + `20` покрытий `parts.lab`
    из `exchange/out-parts/`), поэтому карточка любого покрытия в `gallery.html` открывается в студии по ссылке
    `./index.html#<id>` (`[data-open-in-studio]`);
  - запись `ST-01` / `ST-02` / `ML-02`: `#<id>` или `#<id>?<узел>.<параметр>=<значение>&tiling=<n>` — пишутся только
    отличия от умолчаний пресета; числа клэмпятся в диапазон `ParamDef`/`SocketDef`, `enum`/`bool`/`color`/`ramp`
    валидируются (`ST-05`); поддерживается чтение совместимого query `?mat=<id>&p.<узел>.<параметр>=...` (`ST-06`);
  - синхронизация с адресной строкой (`ST-03`, `ST-04`, `ST-07`, `ST-08`): `history.replaceState` без засорения истории
    при кручении ползунков, навигация `Back`/`Forward` через `hashchange`/`popstate`, приоритет входящей ссылки над
    черновиком `localStorage` без затирания черновика при осмотре чужой ссылки, кнопка «Ссылка» `[data-share-link]` в
    шапке студии и честный отказ кодировать в URL пользовательские (`user.*`) или структурно изменённые графы.

## 3. Общая раскладка клавиш `DECISIONS D-9` / `LABS-013` и адаптация касания `DECISIONS D-2` / `UI-61`

- Побайтно скопирован `standards/keymap.json` из `parts.lab.proto-3@79c749b` (`sha256: ac6996e0…`, закреплён в
  `standards/conformance/SOURCE.json`).
- В `src/keymap.tsx` реализован общий сопоставитель по контракту `standards/keymap.json` (`key` проверяется раньше
  `code`/`shiftCode`, физический `event.code` работает одинаково в QWERTY и русской раскладке ЙЦУКЕН, игнор полей ввода,
  `Alt` и `repeat`, при открытой модалке активно только `Escape`) и диалог справки `?` (`[data-keymap-help]` /
  `[data-keymap-dialog]`), строящийся из реального реестра обработчиков каждой страницы (`index.html` — 11 действий:
  `F`/`Home` вписать в кадр, `W` каркас, `T` автовращение, `/` поиск, `?` справка, `Esc` закрыть, `Ctrl+Z`,
  `Ctrl+Y` / `Ctrl+Shift+Z`, `R` случайный материал, `V` вариация, `G` граф; `gallery.html` — `/`, `?`, `Esc`;
  `part-viewer.html` — `F`, `W`, `T`, `?`, `Esc`). Поскольку `standards/keymap.json` + диалог `?` теперь работают во
  втором проекте после `parts.lab.proto-3`, переводим `LABS-013 → validated`.
- В `src/index.css` и `packages/labs-ui-tokens/tokens.css` добавлены токены `--size-control: 24px`, `--size-field: 24px`,
  `--size-touch: 44px`, блок `@media (pointer: coarse)` (`min-height` / `min-width: 44px` у интерактивных целей, `font-size: 16px`
  у полей ввода без изменения десктопной вёрстки `pointer: fine`, `D-2` / `UI-31`) и `@media (prefers-reduced-motion: reduce)` (`UI-61`).

## 4. Проверки

- `npm run format:check && npm run verify` — **31 тест-файл / 266 тестов PASS**, `tsc --noEmit` 0, `eslint` 0, три
  single-file сборки (`dist/{index,gallery,part-viewer}.html`).
- `node scripts/visual-check.mjs` — **PASS**:
  - `material-v1` (40/40), `appearance-v1` (4/4), `part-link-v1` (38/38);
  - браузерный сценарий `ST-01…ST-08` (открытие `#metal.steel?tiling=2.5&out.density=8050` поверх черновика без его
    затирания, копирование `[data-share-link]`, переход на `#parts.black_oxide`, реальный `goBack()`, холодный старт на
    невалидном `#unknown.material`), синтетические нажатия ЙЦУКЕН (`Shift+Digit7` → `?`, `KeyW` → `ц`, `KeyG` → `п`);
  - `axe-core` 4.14.1: **36 состояний экранов** (включая открытый диалог `[data-keymap-dialog]`) × 2 темы (`dark`/`light`)
    × 2 языка (`ru`/`en`) — **0 нарушений**.
