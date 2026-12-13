/**
 * LABS И-9: CLI конвертера каталога parts.lab → пресеты procmat/1.
 *
 * Запуск:
 *   npx tsx scripts/convert-parts.mjs [materials.json] [выходная-папка]
 * По умолчанию: exchange/parts/materials.json → exchange/out-parts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateGraph } from "../src/lib/procmat/compiler.ts";
import { partsCatalogToProcmat } from "../src/lib/procmat/convert-parts.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IN = path.resolve(__dirname, "..", process.argv[2] ?? "exchange/parts/materials.json");
const OUT = path.resolve(__dirname, "..", process.argv[3] ?? "exchange/out-parts");

const catalog = JSON.parse(readFileSync(IN, "utf8"));
mkdirSync(OUT, { recursive: true });

const results = partsCatalogToProcmat(catalog);
const index = [];
let ok = 0,
  fail = 0;
for (const r of results) {
  if (r.errors.length || !r.graph) {
    console.error(`FAIL ${r.graph?.id ?? "?"}: ${r.errors.join("; ")}`);
    fail++;
    continue;
  }
  const errs = validateGraph(r.graph);
  if (errs.length) {
    console.error(`FAIL ${r.graph.id}: validateGraph: ${errs[0]}`);
    fail++;
    continue;
  }
  writeFileSync(path.join(OUT, `${r.graph.id}.json`), JSON.stringify(r.graph, null, 2) + "\n");
  const outDensity = r.graph.nodes.find((n) => n.type === "output")?.params?.density;
  index.push({
    id: r.graph.id,
    name: r.graph.name,
    category: r.graph.category,
    ...(typeof outDensity === "number" && outDensity > 0 ? { density: outDensity } : {}),
    file: `${r.graph.id}.json`,
  });
  ok++;
}
index.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(
  path.join(OUT, "index.json"),
  JSON.stringify({ schema: "procmat/1", count: index.length, materials: index }, null, 2) + "\n",
);
console.log(`\nПресетов создано: ${ok}, ошибок: ${fail} → ${OUT}`);
