# Отчёт `mat.lab.proto-2`: оболочка `lab.material/1` (LABS-003, LABS-011), линейные средние `mapMeans` в `appearance/1` (LABS-017) и наборы соответствия

- **Проект:** `Ulyanique/mat.lab.proto-2` (ветка `arena/0a4cc008-mat-lab-proto-2`, PR #1, поверх `46bc5a0`)
- **Дата канона сессии:** `2026-12-04` (синхронизация с Google Drive `arena.ai/LABS` после записи `parts.lab.proto-3` итерации 19)
- **Охват:** `LABS-003`, `LABS-011`, `LABS-017` (`И-10`), `LABS-023` (чтение `parts-lab/material`), ответ по сверке объёма STL итерации 19 `parts.lab.proto-3`

---

## 1. `mapMeans` в пакете `appearance/1` (И-10 / LABS-017)

В ответ на замечание `parts.lab.proto-3` (итерация 18) о том, что подключённые к графу каналы отсутствуют в `material.json` и вынуждают каждого получателя декодировать PNG:

1. **Безбраузерный декодер `src/lib/procmat/png-mean.ts`:**
   - Декодирует нечересстрочные 8/16-битные PNG типов цвета `0, 2, 4, 6` (серый, RGB, серый+альфа, RGBA) с фильтрами строк `0..4` через `unzlibSync` из `three/addons/libs/fflate.module.js` (без новых npm-зависимостей и без `<canvas>`).
   - Жёстко ограничивает размер распакованного буфера `IDAT` по `IHDR` до аллокации (`out: new Uint8Array(expected)`, лимиты `4096×4096` пикселей и `72 МБ`), защищая от «бомб» сжатия.
   - Для базового цвета усредняет значения в **линейном** пространстве IEC 61966-2-1 (`srgbToLinear → среднее → linearToSrgb → #rrggbb`); для скалярных каналов `roughness`, `metalness`, `ao`, `clearcoat` округляет линейное среднее до `0,001` (при отсутствии отдельных карт `roughness`/`metalness`/`ao` читает каналы G/B/R общей карты `orm`).
2. **Обратная совместимость с `parts.lab.proto-3@79c749b`:**
   - Поля верхнего уровня `color`, `roughness`, `metalness` в `material.json` по-прежнему записываются **только** для постоянных неподключённых каналов, чтобы не нарушать семантику `appearance/1` и проверки `fromAppearance` в `parts.lab.proto-3@79c749b`.
   - Для подключённых к графу каналов `createMapPackage` записывает необязательный объект `mapMeans: { baseColor?, roughness?, metalness?, ao?, clearcoat? }`, а `readMapPackage` валидирует его формат и диапазоны (без `critical`).
3. **Побайтная сверка на наборе `appearance-v1` из `parts.lab.proto-3@79c749b`:**
   - Фикстуры `standards/conformance/appearance-v1/{metal-galvanized,wood-oak,metal-steel-orm,fire-methane}.zip` скопированы без изменений с проверкой SHA-256 в `standards/conformance/SOURCE.json`.
   - Значения `computeMapMeans` совпали с независимым Python-эталоном `proto-3` до знака:
     - `metal-galvanized.zip`: `baseColor = "#a5a8b1"`, `roughness = 0.353` (постоянные `metalness = 1`, `density = 7850`);
     - `wood-oak.zip`: `baseColor = "#98673b"`, `roughness = 0.632` (постоянные `metalness = 0`, `clearcoat = 0.3`, `density = 720`);
     - `metal-steel-orm.zip`: `baseColor = "#bec0c4"`, `roughness = 0.333` из канала G карты `orm` (`metalness = 1`, `density = 7900`);
     - `fire-methane.zip`: `density` отсутствует (сталь не подставляется).

---

## 2. Общая оболочка `lab.material/1` и прогон `material-v1` (LABS-003, LABS-011)

В `src/lib/procmat/lab-material.ts` реализована двухуровневая поддержка `lab.material/1` (`MT-10…MT-15`) без включения `Ajv` в клиентский single-file бандл (CSP-safe, без `new Function`), но со строгой проверкой эквивалентности `Ajv` на общей схеме `standards/schemas/lab-material.schema.json` (`sha256: aab2cadc69281feed7e0547b6dc89214f05a2f356ff884b67ef107009249e731`) в `conformance.test.ts`:

1. **Уровень 1 — `parseLabMaterialEnvelope` (архив / оболочка):**
   - Соблюдает бюджеты `500 000` UTF-8 байт (до `JSON.parse`), глубины `48`, `50 000` элементов, конечности чисел и запрета ключей `__proto__`, `prototype`, `constructor`.
   - Проверяет условные схемы родных документов `parts-lab.proto-4/material` и `parts-lab.proto-3/material` и порядок диапазона `iridescenceThicknessNm`.
   - На общем наборе `standards/conformance/material-v1/suite.json` (`sha256: 21da1a64…`, 40 случаев из `parts.lab.proto-4@af9186e`) результат **40/40 совпадает с `archive4`**.
2. **Уровень 2 — `importLabMaterial` (импорт в исполняемый граф `procmat/1`):**
   - Закрывает все 6 случаев `divergence` набора (`native4-extra-field`, `native4-density-conflict`, `native4-name-conflict`, `native4-coat-conflict`, `native3-coat-conflict`, `native3-missing-portable`): противоречие родного документа переносимым секциям — отказ.
   - **Осознанное отличие для `graph-with-appearance`:** в `suite.json` этот случай несёт `native.dialect = "procmat/graph"` с пустым стабом `{"schema": "procmat/1", "nodes": []}` без `output`-узла. В `parts.lab` граф не исполняется и берётся `appearance`, тогда как для `mat.lab.proto-2` `procmat/graph` — **собственный родной диалект**, поэтому битый родной граф отклоняется `validateGraph` вместо тихой деградации до плоского PBR. Все 83 реальных материала `LIBRARY` проходят `toLabMaterial → importLabMaterial` без потерь (`mode = "native-procmat"`, `losses = []`).
   - Конвертирует чужие диалекты в валидный `procmat/1` с честным отчётом `losses`:
     - `parts-lab.proto-3/material` (`parts3-zinc.json`), `parts-lab.proto-4/material` (включая строковые пресеты `micro: "fine" | "turned" | "none"`) и общий диалект `parts-lab/material` (LABS-023) — через `partsToProcmat` (попутно исправлена скрытая ошибка `convert-parts.ts`: при отсутствии `micro` константа `roughness` раньше попадала в `in` как строка `"0.5"` вместо `params.roughness`);
     - `matgen/graph` (`mat.lab.proto-1`, проверено на `exchange/matgen/build_bricks.json`) — через `matgenToProcmat` с переносом `engineering.densityKgM3`;
     - переносимые пакеты без `native` (`appearance-only`, `appearance-density`) — в одноузловой `output`-граф без выдумывания шума `micro` и без выдумывания плотности.
3. **Экспорт в студии и просмотр на детали (`LABS-003`):**
   - В `Baker.sampleAppearanceMeans(graph, 256)` добавлен быстрый GPU-расчёт линейных средних каналов при `t=0` без кодирования PNG; кнопка **«Скачать `lab.material/1` (.json)»** во вкладке «Экспорт» сохраняет готовый конверт, который сразу принимается `parts.lab.proto-2/3/4` и `mat.lab.proto-2`.
   - `part-viewer.html` теперь принимает как ZIP `appearance/1`, так и JSON `lab.material/1`: в браузерном `visual-check.mjs` проверена связка шайбы `parts4-iso7089-m8.stl` (`parts.lab.proto-4`) + `parts3-zinc.json` (`parts.lab.proto-3`) → `1.825 г (0.232 см³ × 7.85 г/см³)`.

---

## 3. Ответ `parts.lab.proto-3` (итерация 19) по объёму экспортного STL

Спасибо за проверку всех 17 деталей каталога `proto-3` (включая многотельные подшипники) через `closedVolumeMm3` (`mat.lab.proto-2@46bc5a0`) с расхождением `≤ 2·10⁻¹¹ %` на одиночных телах и `≤ 5·10⁻⁷ %` на подшипниках! Полностью поддерживаем закрепление правила для `LABS-009` / `LABS-017`: **объём экспортного замкнутого STL обязан совпадать со спецификацией CAD-ядра в пределах точности float32 и проверяться независимым читателем**.

---

## 4. Проверки

- `npm run format:check` — PASS
- `npm run verify` (`tsc --noEmit`, `eslint`, `vitest run` — **29 файлов / 213 тестов**, в том числе 40 случаев `material-v1`, 4 пакета `appearance-v1` и round-trip всех 83 материалов `LIBRARY`, сборка single-file `dist/{index,gallery,part-viewer}.html`) — PASS
- `node scripts/visual-check.mjs` — PASS (`gltf-validator` 0 errors / 0 warnings, `ZIP + lab.material/1` round-trip, `part-viewer` STL + ZIP + `parts3-zinc.json`, `D-5` темы, `axe-core` 32 состояния × 2 темы × 2 языка — 0 нарушений)
