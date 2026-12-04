# PROCMAT — процедурные PBR-материалы

Часть экосистемы **LABS** ([`docs/labs.md`](docs/labs.md) — устав, [`docs/lab-standards.md`](docs/lab-standards.md) — общий стандарт mat.lab × parts.lab).

Редактор процедурных PBR-материалов: **JSON-граф узлов → один GLSL-шейдер → бесшовные GPU-текстуры** (MRT, half-float). Пока топология графа не меняется, правка параметров — это обновление uniform-ов (доли миллисекунды), без перекомпиляции шейдера.

Студия: библиотека из **79 готовых материалов** (дерево, металл, стекло, камень, земля, синтетика), нодовый редактор, просмотр каналов, вариации/рандомизация, экспорт PNG-карт до 4K и JSON-графов.

## Быстрый старт

Требуется Node ≥ 20 и браузер с WebGL2.

```bash
npm ci
npm run dev        # разработка
npm run build      # продакшн-сборка в dist/ (один HTML, ~1 МБ)
npm run preview    # предпросмотр сборки
```

## Проверки

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint (typescript-eslint + react-hooks)
npm test             # Vitest: компилятор, граф, вариации, валидность библиотеки
npm run format:check # Prettier
npm run visual       # визуальный smoke-тест в headless Chromium (WebGL2/SwiftShader)
```

Тот же набор (`typecheck` → `lint` → `test` → `build`) выполняет CI — workflow лежит в
[`.github/workflows-updates/`](.github/workflows-updates/README.md) и переносится в `.github/workflows/` вручную.

## Стандарты

- **Код**: TypeScript strict, ESLint + Prettier + EditorConfig, иммутабельные операции графа, слои `lib` (без React) / `studio` / `ui` не смешиваются.
- **Тесты**: Vitest покрывает ядро (`compiler`, `graph`, `variation`) и валидность всех материалов библиотеки; визуальный smoke-тест — `scripts/visual-check.mjs` на портативном Chromium [@sparticuz/chromium](https://github.com/Sparticuz/chromium) (WebGL2 через SwiftShader, системные библиотеки в комплекте).
- **Документация**: этот README + [`src/lib/procmat/README.md`](src/lib/procmat/README.md) + [`AGENTS.md`](AGENTS.md) (заметки для агентов и грабли) + [`docs/lab-standards.md`](docs/lab-standards.md) (общий стандарт лабораторий) + [`docs/proto-1-exchange.md`](docs/proto-1-exchange.md) и [`docs/parts-lab-exchange.md`](docs/parts-lab-exchange.md) (обмен опытом с mat.lab.proto-1 и parts.lab.proto-1…4).
- **Обмен материалами**: `npm run export:library` генерирует `materials/*.json` + `index.json` — снапшот библиотеки (схема `procmat/1`) для других лабораторий.

## Использование ядра в своём проекте

Папка [`src/lib/procmat`](src/lib/procmat/README.md) самодостаточна (зависит только от `three` ≥ r160). Скопируйте её в свой проект:

```ts
import { Baker, buildMaterial, applyTiling, LIBRARY } from "./procmat";

const baker = new Baker(renderer); // WebGLRenderer (WebGL2)
const slot = baker.createSlot(1024); // набор render-target-ов
const graph = LIBRARY.find((m) => m.id === "wood.oak")!; // или ваш JSON

baker.bake(graph, slot); // граф → текстуры
const material = buildMaterial(graph, slot.maps); // MeshPhysicalMaterial
applyTiling(slot.maps, 2);
mesh.material = material;

// изменили параметр — перезапекаем (без перекомпиляции шейдера):
graph.nodes.find((n) => n.id === "wood")!.params!.rings = 20;
baker.bake(graph, slot);

// экспорт PNG-карт (4K и выше рендерится тайлами):
const files = await baker.exportMaps(graph, 2048, ["color", "normal", "roughness", "metalness", "ao", "height", "orm"]);
```

Подробности формата (`procmat/1`), упаковки каналов, бесшовности и добавления узлов — в [`src/lib/procmat/README.md`](src/lib/procmat/README.md).

## Архитектура

```
src/
  lib/procmat/   # переиспользуемое ядро (без React): типы, узлы, компилятор GLSL,
                 #   пекарь текстур (MRT), three-адаптер, вариации, библиотека
  studio/        # Studio (three-сцена, окружения, миниатюры) + Zustand-стор
  ui/            # React-интерфейс: Viewport, NodeEditor, Inspector, Library, виджеты
  App.tsx        # раскладка и горячие клавиши
```

Ключевые идеи:

- **Компилятор** (`compiler.ts`) превращает граф в GLSL с мемоизацией по контекстам UV (фильтры с `taps` переоценивают подграф в смещённых точках). Подпись топологии (`graphSignature`) кэширует скомпилированные программы в `Baker` (LRU, 24 шт.).
- **Пекарь** (`baker.ts`) рендерит граф в MRT (4+3 half-float таргета), вторым проходом считает нормали из высоты (Собель). Экспорт 4K идёт тайлами по 1024 px с перекрытием 1 px.
- **Упаковка каналов** как в glTF: `orm` (AO/Rough/Metal/Height), `trans`, `coat`, нормали OpenGL (Y+).
- **Бесшовность**: все генераторы периодичны, масштабы — целые числа, хэш ячеек заворачивается по периоду.
- **Стор** (`store.ts`): история undo/redo с коалесценцией слайдеров (700 мс), пользовательские материалы в `localStorage`, миниатюры с кэшем.

## Горячие клавиши

| Клавиша                   | Действие                 |
| ------------------------- | ------------------------ |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Отменить / повторить     |
| `Delete`                  | Удалить выбранный узел   |
| `R`                       | Случайный материал       |
| `V`                       | Вариация текущего        |
| `G`                       | Свернуть/развернуть граф |

## Лицензия

MIT — см. [LICENSE](LICENSE).
