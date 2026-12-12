/**
 * Экспорт библиотеки материалов PROCMAT в JSON-файлы (схема procmat/1).
 *
 * Контракт обмена между лабораториями (mat.lab ↔ parts.lab, см. docs/lab-standards.md):
 *   materials/<id>.json   — один материал-граф (валидация validateGraph)
 *   materials/index.json  — реестр: id, name, category, tags, файл
 *
 * Запуск: npm run export:library
 * Файлы генерируются из TS-фабрик (src/lib/procmat/library) — источник истины код.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateGraph } from "../src/lib/procmat/compiler.ts";
import { LIBRARY } from "../src/lib/procmat/library/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "..", "materials");

mkdirSync(OUT, { recursive: true });

const index = [];
let bad = 0;

for (const m of LIBRARY) {
  const errs = validateGraph(m);
  if (errs.length) {
    console.error(`SKIP ${m.id}: ${errs[0]}`);
    bad++;
    continue;
  }
  const doc = { ...m };
  writeFileSync(path.join(OUT, `${m.id}.json`), JSON.stringify(doc, null, 2) + "\n");
  const outDensity = m.nodes.find((n) => n.type === "output")?.params?.density;
  index.push({
    id: m.id,
    name: m.name,
    category: m.category,
    tags: m.tags,
    ...(typeof outDensity === "number" && outDensity > 0 ? { density: outDensity } : {}),
    file: `${m.id}.json`,
  });
}

index.sort((a, b) =>
  a.category === b.category
    ? a.id.localeCompare(b.id)
    : a.category.localeCompare(b.category) || a.id.localeCompare(b.id),
);
writeFileSync(
  path.join(OUT, "index.json"),
  JSON.stringify({ schema: "procmat/1", count: index.length, materials: index }, null, 2) + "\n",
);

console.log(`Экспортировано: ${index.length} материалов в ${OUT}` + (bad ? ` (пропущено из-за ошибок: ${bad})` : ""));
