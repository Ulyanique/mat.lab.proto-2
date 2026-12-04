/**
 * LABS И-7: CLI конвертера matgen (mat.lab.proto-1) → procmat (этот репозиторий).
 *
 * Запуск:
 *   npx tsx scripts/convert-matgen.mjs [входная-папка] [выходная-папка]
 * По умолчанию: exchange/matgen → exchange/out-matgen
 *
 * На выходе: <id>.json (схема procmat/1) + отчёт в stdout (ошибки/предупреждения).
 * Конвертированные графы проходят validateGraph/compileGraph (гарантия — тест convert.test.ts).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateGraph } from "../src/lib/procmat/compiler.ts";
import { matgenToProcmat } from "../src/lib/procmat/convert.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const IN = path.resolve(__dirname, "..", process.argv[2] ?? "exchange/matgen");
const OUT = path.resolve(__dirname, "..", process.argv[3] ?? "exchange/out-matgen");

mkdirSync(OUT, { recursive: true });
const files = readdirSync(IN).filter((f) => f.endsWith(".json") && f !== "index.json");

let ok = 0,
  fail = 0,
  warns = 0;
const index = [];
for (const f of files) {
  let raw;
  try {
    raw = JSON.parse(readFileSync(path.join(IN, f), "utf8"));
  } catch {
    console.error(`SKIP ${f}: некорректный JSON`);
    fail++;
    continue;
  }
  const r = matgenToProcmat(raw);
  warns += r.warnings.length;
  if (r.errors.length || !r.graph) {
    console.error(`FAIL ${f}: ${r.errors.join("; ")}`);
    fail++;
    continue;
  }
  const errs = validateGraph(r.graph);
  if (errs.length) {
    console.error(`FAIL ${f}: validateGraph: ${errs[0]}`);
    fail++;
    continue;
  }
  writeFileSync(path.join(OUT, `${r.graph.id}.json`), JSON.stringify(r.graph, null, 2) + "\n");
  index.push({
    id: r.graph.id,
    name: r.graph.name,
    category: r.graph.category,
    file: `${r.graph.id}.json`,
    warnings: r.warnings.length,
  });
  if (r.warnings.length) console.log(`ok   ${r.graph.id} (${r.warnings.length} предупр.: ${r.warnings[0]}…)`);
  ok++;
}
index.sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(
  path.join(OUT, "index.json"),
  JSON.stringify({ schema: "procmat/1", count: index.length, materials: index }, null, 2) + "\n",
);
console.log(`\nКонвертировано: ${ok}, ошибок: ${fail}, предупреждений: ${warns} → ${OUT}`);
