# PROCMAT — процедурные PBR-материалы (JSON-графы → GPU-текстуры)

Самодостаточная папка: зависит только от `three` (≥ r160, проверено на r187). Скопируйте `src/lib/procmat` в любой проект.

## Идея
Материал — это **JSON-граф** (схема `procmat/1`), как в Substance Designer / Blender Shader Editor.
Граф компилируется в один GLSL-шейдер и «запекается» на GPU в набор **бесшовных** текстур (MRT, half-float).
Пока топология графа не меняется, правка параметров — это обновление uniform-ов (доли миллисекунды).

## Быстрый старт (three.js)
```ts
import { Baker, buildMaterial, applyTiling, LIBRARY } from "./procmat";

const baker = new Baker(renderer);          // WebGLRenderer (WebGL2)
const slot  = baker.createSlot(1024);       // набор render-target-ов
const graph = LIBRARY.find(m => m.id === "wood.oak")!;   // или ваш JSON

baker.bake(graph, slot);                    // граф → текстуры
const material = buildMaterial(graph, slot.maps);       // MeshPhysicalMaterial
applyTiling(slot.maps, 2);
mesh.material = material;

// изменили параметр — перезапекаем (без перекомпиляции шейдера):
graph.nodes.find(n => n.id === "wood")!.params!.rings = 20;
baker.bake(graph, slot);
```
Экспорт PNG-карт (4K и выше рендерится тайлами):
```ts
const files = await baker.exportMaps(graph, 2048, ["color", "normal", "roughness", "metalness", "ao", "height", "orm"]);
// files: Record<string, Blob>
```

## Формат
```json
{
  "schema": "procmat/1", "id": "demo.stone", "name": "Камень", "category": "Камень", "tiling": 1,
  "nodes": [
    { "id": "n1", "type": "noise.cellular", "params": { "scaleX": 6, "scaleY": 6, "seed": 3 } },
    { "id": "n2", "type": "color.ramp", "params": { "ramp": [{ "p": 0, "c": "#444" }, { "p": 1, "c": "#bbb" }] }, "in": { "in": "n1.id" } },
    { "id": "out", "type": "output", "params": { "heightScale": 0.03 }, "in": { "baseColor": "n2", "height": "n1.border" } }
  ],
  "variants": [{ "name": "Светлый", "set": { "n2.ramp": [{ "p": 0, "c": "#888" }, { "p": 1, "c": "#eee" }] } }]
}
```
* `in` — связи: `"имяВхода": "idУзла"` либо `"idУзла.имяВыхода"` (без выхода берётся первый).
* Несвязанные входы-скаляры/цвета берут значение из `params[имяВхода]` (значения по умолчанию — в `nodes.ts`).
* Типы сокетов: `f` скаляр, `c` цвет (линейный RGB; в JSON — sRGB hex), `v` координаты UV; преобразования `f↔c↔v` автоматические.
* Ровно один узел `output`. Его входы — PBR-каналы: `baseColor, roughness, metalness, height, ao, emission, opacity, transmission, thickness, clearcoat, clearcoatRoughness`; параметры — `ior, heightScale, attenuationColor/Distance, dispersion, iridescence*, sheen*, anisotropy*, alphaMode, …`.
* `variants` — именованные наборы переопределений `"узел.параметр"`; `variation.ts` комбинирует их со случайным дрейфом параметров/seed (`randomizeGraph`).

## Упаковка каналов
`orm` (R=AO, G=roughness, B=metalness, A=height) — как в glTF; одна текстура обслуживает `aoMap`, `roughnessMap`, `metalnessMap`.
`trans` (R=transmission, G=thickness), `coat` (R=clearcoat, G=clearcoatRoughness), `normal` (OpenGL, Y+), `height` (R).
Глубина рельефа `heightScale` — доля ширины тайла; нормали считаются из высоты фильтром Собеля независимо от разрешения.

## Бесшовность
Все генераторы периодичны по UV: масштабы — **целые** числа, хэш ячеек заворачивается по периоду.
Доменные искажения (`warp.*`) сохраняют периодичность. Не используйте нецелые масштабы в `uv.transform`, если нужен тайлинг.

## Добавление своего узла
В `nodes.ts` добавьте `NodeDef` (входы, выходы, параметры, GLSL-шаблон: `$вход`, `$$выход`, `@параметр`);
при необходимости новые функции — в `glsl.ts`. Фильтры, которым нужны соседние отсчёты, описываются через `taps`
(подграф входа переоценивается в смещённых точках).

## Программное создание
```ts
const g = new GraphBuilder("my.metal", "Металл", "Металл");
const n = g.fbm(undefined, 6, 6, { octaves: 5 });
export default g.out({ baseColor: "#e0c080", metalness: 1, roughness: g.lv(n, { outLow: 0.2, outHigh: 0.5 }) });
```
