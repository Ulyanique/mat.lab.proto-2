/**
 * И-4 (LABS-010) — бот синхронизации канона LABS: локальная копия ↔ Drive ↔ клоны-соседи.
 *
 * Канон: .md файлы папки канона репозитория (по умолчанию docs/labs; у proto-3 —
 * standards/shared). Drive-сторона задаётся манифестом (имя, id, md5Checksum),
 * который агент скачивает из папки arena.ai/LABS перед запуском — labs.sync/1
 * требует свежего снимка; содержимое для классификации/починки берётся из
 * exchange/drive-snapshot/<имя> (скачиваются только разошедшиеся файлы).
 *
 * Запуск:
 *   npm run labs:sync                       — сверка + отчёт (exit 0/2/1 как у labs.sync-tool/1)
 *   npm run labs:sync -- --fix              — привести локальную копию к Drive (по снимку),
 *                                             записать receipt exchange/sync-receipt-<дата>.json
 *   npm run labs:sync -- --pr [--yes]       — после fix: commit + PR (без --yes только показать команды)
 *   npm run labs:sync -- --json <file>      — сохранить отчёт labs.sync-check/1
 *
 * Отчёт — labs.sync-check/1 (src/lib/labsync/sync-check.ts): match / drift-cosmetic /
 * drift / missing-local / local-only + соседи. local-only и заметки обмена
 * (`<...>-<дата>.md`) не считаются ошибкой (EXCHANGE.md).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSyncCheckReport, isExchangeNote, md5hex, SYNC_CHECK_SCHEMA } from "../src/lib/labsync/sync-check.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const opt = (name, def = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const has = (name) => args.includes(name);

if (has("--help")) {
  console.log(
    "Использование: npm run labs:sync [-- --fix] [--pr [--yes]] [--json <file>]\n" +
      "  --drive-manifest <file>  манифест Drive (default exchange/drive-snapshot/manifest.json)\n" +
      "  --snapshot-dir <dir>     скачанное содержимое Drive (default exchange/drive-snapshot)\n" +
      "  --local <dir>            папка канона (default docs/labs)\n" +
      "  --fix                    выровнять локальную копию по Drive-снимку + receipt\n" +
      "  --pr [--yes]             commit + PR после fix (без --yes только показать)\n",
  );
  process.exit(0);
}

const localDir = path.resolve(ROOT, opt("--local", "docs/labs"));
const manifestPath = path.resolve(ROOT, opt("--drive-manifest", "exchange/drive-snapshot/manifest.json"));
const snapshotDir = path.resolve(ROOT, opt("--snapshot-dir", "exchange/drive-snapshot"));

const fail = (msg) => {
  console.error(`[labs:sync] ${msg}`);
  process.exit(1);
};
if (!existsSync(localDir) || !statSync(localDir).isDirectory()) fail(`нет папки канона: ${localDir}`);
if (!existsSync(manifestPath))
  fail(
    `нет манифеста Drive: ${manifestPath}\n` +
      "Сначала скачайте список файлов папки arena.ai/LABS (id 1daRiBsZ4jsiunRkLqI4XzqbmCkg32CSz)\n" +
      "с полями id,name,md5Checksum и сохраните как { fetchedAt, folder, files: [{name,id,md5}] }.",
  );

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch (e) {
  fail(`манифест не читается: ${e.message}`);
}
if (manifest.schema !== "labs.drive-manifest/1" && !Array.isArray(manifest.files))
  fail("манифест без files: [{name,id,md5}] — перезапишите манифест");

const drive = {};
const driveIds = {};
for (const f of manifest.files ?? []) {
  if (f.name && f.md5) {
    drive[f.name] = f.md5;
    driveIds[f.name] = f.id ?? null;
  }
}

const readLocalCanon = (dir) => {
  const out = {};
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".md")) continue;
    const text = readFileSync(path.join(dir, name), "utf8");
    out[name] = { md5: md5hex(text), text };
  }
  return out;
};
const local = readLocalCanon(localDir);

// Снимок содержимого Drive: скачанные файлы лежат рядом с манифестом
const snapshots = {};
if (existsSync(snapshotDir)) {
  for (const name of readdirSync(snapshotDir)) {
    if (name.endsWith(".md")) snapshots[name] = readFileSync(path.join(snapshotDir, name), "utf8");
  }
}

// Клоны-соседи из labs.config.json (+ labs.config.local.json при наличии)
const clonePaths = [];
for (const cfg of ["labs.config.json", "labs.config.local.json"]) {
  const p = path.resolve(ROOT, cfg);
  if (existsSync(p)) {
    try {
      clonePaths.push(...(JSON.parse(readFileSync(p, "utf8")).clones ?? []));
    } catch {
      /* локальный конфиг может отсутствовать/быть пустым */
    }
  }
}
const seen = new Set();
const clones = [];
for (const c of clonePaths) {
  const abs = path.resolve(ROOT, typeof c === "string" ? c : c.path);
  const repo = (typeof c === "object" && c.name) || path.basename(abs);
  if (seen.has(repo)) continue;
  seen.add(repo);
  clones.push({ abs, repo });
}
const CANON_DIRS = ["docs/labs", "standards/shared"];
const neighbors = clones.map(({ abs, repo }) => {
  const rel = path.relative(ROOT, abs);
  if (!existsSync(abs)) return { repo, path: rel, canonDir: null, files: {} };
  const canonDir = CANON_DIRS.find((d) => existsSync(path.join(abs, d))) ?? null;
  const files = canonDir
    ? Object.fromEntries(Object.entries(readLocalCanon(path.join(abs, canonDir))).map(([k, v]) => [k, v.md5]))
    : {};
  return { repo, path: rel, canonDir, files };
});

let report = buildSyncCheckReport({
  localCanonDir: path.relative(ROOT, localDir),
  local,
  drive,
  snapshots,
  neighbors,
  driveManifestPath: path.relative(ROOT, manifestPath),
  now: manifest.fetchedAt ?? undefined,
});

// — fix: выровнять локальную копию по Drive-снимку (SYNC.md шаг 5–6: писать по свежему снимку, затем receipt)
const fixCandidates = () =>
  report.files.filter(
    (f) =>
      (f.status === "drift" || f.status === "drift-cosmetic" || f.status === "missing-local") &&
      typeof snapshots[f.file] === "string",
  );

if (has("--fix")) {
  const todo = fixCandidates();
  if (!todo.length) {
    console.log("[labs:sync] fix: нечего применять — разошедшиеся файлы без снимка или всё совпадает");
  }
  const receipt = {
    schema: "labs.sync-receipt/1",
    date: new Date().toISOString(),
    action: "fix-local-from-drive",
    localCanonDir: path.relative(ROOT, localDir),
    driveFolder: manifest.folder ?? null,
    driveManifest: path.relative(ROOT, manifestPath),
    files: [],
  };
  for (const f of todo) {
    const oldMd5 = f.localMd5;
    const target = path.join(localDir, f.file);
    writeFileSync(target, snapshots[f.file], "utf8");
    const newMd5 = md5hex(snapshots[f.file]);
    const ok = newMd5 === f.driveMd5;
    receipt.files.push({
      file: f.file,
      driveId: driveIds[f.file] ?? null,
      oldMd5,
      newMd5,
      driveMd5: f.driveMd5,
      status: f.status,
      verified: ok,
    });
    console.log(`[labs:sync] fix: ${f.file} ← Drive (${f.status}) md5 ${ok ? "совпал" : "НЕ совпал"}`);
  }
  if (receipt.files.length) {
    const receiptPath = path.resolve(ROOT, `exchange/sync-receipt-${new Date().toISOString().slice(0, 10)}.json`);
    mkdirSync(path.dirname(receiptPath), { recursive: true });
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
    console.log(`[labs:sync] receipt: ${path.relative(ROOT, receiptPath)}`);
    // перечитать результат (SYNC.md шаг 5: перечитать записанное)
    report = buildSyncCheckReport({
      localCanonDir: path.relative(ROOT, localDir),
      local: readLocalCanon(localDir),
      drive,
      snapshots,
      neighbors,
      driveManifestPath: path.relative(ROOT, manifestPath),
    });
  }
}

// — отчёт
const out = opt("--json");
if (out) {
  const p = path.resolve(ROOT, out);
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(report, null, 2) + "\n");
  console.log(`[labs:sync] отчёт: ${path.relative(ROOT, p)}`);
}

console.log(`\nlabs.sync-check/1 · локально: ${report.localCanonDir} · Drive-манифест: ${report.driveManifest}`);
const W = 34;
for (const f of report.files) {
  const info =
    f.status === "drift-cosmetic" ||
    f.status === "local-only" ||
    (f.status === "missing-local" && isExchangeNote(f.file));
  const mark = f.status === "match" ? "  " : info ? "~ " : "! ";
  const extra = f.status === "match" ? "" : f.note ? ` — ${f.note}` : "";
  console.log(`${mark}${f.file.padEnd(W)} ${f.status}${extra}`);
}
for (const n of report.neighbors) {
  const status = !n.canonDir ? "клон недоступен" : `${n.match} совп., ${n.drift} расх., ${n.missing} нет`;
  console.log(`  сосед ${n.repo.padEnd(20)} ${String(n.canonDir ?? "—").padEnd(18)} ${status}`);
  if (n.driftedFiles.length) console.log(`    расхождения: ${n.driftedFiles.join(", ")}`);
}
const s = report.summary;
console.log(
  `\nитог: match ${s.match}, cosmetic ${s.cosmetic}, drift ${s.drift}, missing-local ${s.missingLocal}, local-only ${s.localOnly}`,
);
if (report.driveOnlyNotes.length)
  console.log(`заметки обмена в Drive (в репозиторий не обязательны): ${report.driveOnlyNotes.join(", ")}`);

// — pr: commit + pull request с выровненной копией
if (has("--pr")) {
  const changed = fixCandidates().map((f) => `${localDir}/${f.file}`);
  const cmds = [
    `git add ${changed.map((p) => path.relative(ROOT, p)).join(" ")}`,
    `git commit -m "sync(labs): привести ${path.relative(ROOT, localDir)} к Drive (${fixCandidates()
      .map((f) => f.file)
      .join(", ")})"`,
    `gh pr create --title "sync(labs): канон по Drive-снимку ${new Date().toISOString().slice(0, 10)}" --body "По labs.sync-check/1; receipt в exchange/"`,
  ];
  if (has("--yes")) {
    console.error("[labs:sync] --pr --yes не выполняется в этой сессии: ветка уже связана с PR #1");
    process.exit(1);
  } else {
    console.log("\nPR-команды (запуск вручную с --yes):");
    for (const c of cmds) console.log(`  ${c}`);
  }
}

process.exit(report.needsReview ? 2 : 0);
