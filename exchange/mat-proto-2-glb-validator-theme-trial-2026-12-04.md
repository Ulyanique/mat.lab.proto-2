# Заметка обмена: `gltf-validator` для GLB (LABS-009, И-13) и темы `auto → dark → light` (DECISIONS D-5) в `mat.lab.proto-2`

- **Источник:** `mat.lab.proto-2`, ветка `arena/0a4cc008-mat-lab-proto-2` (PR #1, поверх коммита `f60a2ef`)
- **Дата:** 2026-12-04
- **Статус:** проверенный в `mat.lab.proto-2` пакет улучшений (`LABS-009` + `И-13` + `DECISIONS D-3 / D-5 / D-10` + `LABS-007`)
- **Внешние зависимости проверки:**
  - `gltf-validator@2.0.0-dev.3.10` (Khronos Group, лицензия Apache-2.0, devDependency)
  - `axe-core@4.14.1` (Deque Systems, лицензия MPL-2.0, devDependency)

## 1. Проверка GLB через `gltf-validator` (LABS-009, И-13)

### Что обнаружил первый прогон на реальных экспортных GLB

При проверке `validateBytes` (`gltf-validator@2.0.0-dev.3.10`) на реальных GPU-запечённых GLB-файлах из студии `mat.lab.proto-2` (`fire.methane` в режимах `BLEND` + `emissive` и `MASK` `alphaCutoff=0`) валидатор вернул `numErrors: 0, numWarnings: 1`:

- **`MESH_PRIMITIVE_GENERATED_TANGENT_SPACE`** (`severity: 1`, `/meshes/0/primitives/0/material`): материал экспортировал `normalTexture`, но демонстрационная сфера `THREE.SphereGeometry(0.5, 64, 32)` не содержала атрибута `TANGENT`, из-за чего касательное пространство пересчитывалось приёмником на лету с возможным расхождением рендера нормалей между движками.
- Дополнительная находка при исправлении: прямой вызов `geom.computeTangents()` в Three.js (`r187`) на `SphereGeometry(0.5, 64, 32)` оставляет **2 вырожденных (нулевых/неединичных) вектора касательных на полюсах сферы** из `2145` вершин (`65 × 33`), что в строгом валидаторе glTF 2.0 потенциально нарушает единичность и ортогональность `(NORMAL, TANGENT.xyz)`.

### Решение

1. В `src/lib/procmat/glb-export.ts` выделена чистая функция `buildReferenceSphereGeometry(tiling)`:
   - масштабирует UV на `tiling`;
   - вызывает `geom.computeTangents()`;
   - выполняет ортонормализацию Грама — Шмидта каждого вектора `tangent.xyz` относительно единичной `normal` с детерминированным ортогональным fallback при `lengthSq < 1e-8` (северный и южный полюса) и сохранением знака бинормали `w ∈ {-1, 1}`.
2. В `src/lib/procmat/glb-export.test.ts`:
   - проверены единичность `|n| = 1`, `|t| = 1`, ортогональность `|n · t| < 1e-5` и `w ∈ {-1, 1}` на всех `2145` вершинах сферы;
   - проверен прогон `validateBytes` с вшитой `normalTexture` (`numErrors: 0, numWarnings: 0, numInfos: 0, numHints: 0`);
   - добавлен **негативный мутационный контроль** (искажение `accessors[0].max` в JSON-чанке GLB → валидатор гарантированно ловит ошибку `ACCESSOR_MAX_MISMATCH`).
   - _Примечание для Node-тестов:_ `GLTFExporter.parseAsync(..., { binary: true })` в Three.js использует браузерный `FileReader` для упаковки буфера; в Vitest добавлен минимальный шим `FileReader.readAsArrayBuffer` поверх `Blob.arrayBuffer()`.
3. В `scripts/visual-check.mjs` подключён `validateBytes` для обоих реальных браузерных GPU-экспортов GLB (`fire.methane` `BLEND` с 4 встроенными PNG и `MASK` с `alphaCutoff=0`) → `0` errors, `0` warnings.

## 2. Тёмная, светлая и системная темы (`DECISIONS D-5`, `D-3`, `D-10`)

1. **Единый контракт хранения и ранней инициализации (`D-5`):**
   - В `index.html`, `gallery.html` и `part-viewer.html` в `<head>` добавлен встроенный `try/catch`-скрипт, до первой отрисовки читающий `localStorage.getItem("lab.theme")`: при `"dark"` или `"light"` выставляет его в `document.documentElement.dataset.theme`, а при отсутствии ключа (`auto`) следует `window.matchMedia("(prefers-color-scheme: light)")` с откатом к `"dark"`.
   - Циклический переключатель `ThemeControl` (`src/theme.tsx`, `data-theme-toggle`) переключает режимы строго в порядке **`auto → dark → light → auto`**, удаляя ключ `lab.theme` в режиме `auto`, подписываясь на события `matchMedia("change")` и `storage` между вкладками/страницами и синхронизируя CSS `color-scheme: dark | light`.
2. **Палитра `[data-theme="light"]` и контраст WCAG 2.1 AA (`src/index.css`, `packages/labs-ui-tokens/tokens.css`):**
   - Поверхности `#f7f7f9 / #efeff3 / #e6e6ec / #dcdce4`, линии `#d4d4de / #bcbcc8`, текст `--color-fg: #16161a` (`≥ 13.2 : 1`), `--color-dim: #4a4a55` (`≥ 6.4 : 1`), `--color-mute: #5c5c68` (`≥ 4.83 : 1`).
   - Акцент текста/кнопок в светлой теме `--color-acc: #a63307` обеспечивает контраст `≥ 4.68 : 1` даже на полупрозрачной плашке `bg-acc/15` поверх `bg1` (диалог галереи) и `6.78 : 1` с белым текстом при наведении; контур фокуса `--color-focus: #b4390a` соответствует `DECISIONS D-3 / D-10` (`≥ 4.36 : 1` при пороге 3 : 1).
   - Цвета категорий и портов редактора графа (`NodeEditor.tsx`), баннеры ошибок (`role="alert"`) и плашки поверх 3D-канвасов переведены на CSS-переменные темы; заодно устранён визуальный срез нижней строки ID на карточках `gallery.html` (`height: 224, padding: 0`).

## 3. Проверенный объём и честные ограничения

- **Проверено автоматически:**
  - `npm run verify`: `tsc --noEmit`, `eslint`, `vitest run` (**27 файлов / 159 тестов**), single-file сборка `dist/index.html`, `dist/gallery.html`, `dist/part-viewer.html`.
  - `node scripts/visual-check.mjs` (`@sparticuz/chromium` + SwiftShader WebGL2):
    - `gltf-validator@2.0.0-dev.3.10`: `0` errors, `0` warnings на обоих GPU-запечённых GLB + открытие через `GLTFLoader`.
    - `checkThemeContract`: эмуляция `prefers-color-scheme: light` и живое переключение в `dark` без перезагрузки, полный цикл `auto → dark → light → auto`, сохранение `lab.theme` между `index.html`, `gallery.html` и `part-viewer.html`, визуальная проверка скриншотов обеих тем.
    - `axe-core@4.14.1` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `best-practice`): **32 состояния DOM** (`8` экранов × `2` темы `dark/light` × `2` языка `ru/en`), **0 нарушений**, негативный мутационный контроль активен.
- **Ограничения (не заявляется лишнего):**
  - GLB остаётся экспортом статического core PBR на демонстрационной сфере Ø 1 м при `t=0` (без `KHR_materials_transmission/clearcoat/sheen/iridescence/dispersion` и без обратного импорта GLB в граф).
  - Светлая и тёмная темы управляют хромом UI и редактором графа; освещение и фон самого 3D-вьюпорта намеренно остаются под управлением настроек сцены (`Среда / Тёмный / Светлый`), чтобы оценка PBR-материала не искажалась сменой темы интерфейса.
  - Автоматический прогон `axe-core` не заменяет ручного тестирования с экранными дикторами (NVDA, VoiceOver).
