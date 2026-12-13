/**
 * Сбор фактов о репозитории-лаборатории для матрицы соответствия.
 *
 * Факты читаются только из файлов и git — никаких сетевых запросов.
 * Недостижимый клон не падение: возвращается reachable:false и матрица
 * помечает его «—», чтобы сборка не ломалась из-за отсутствия соседа.
 */
import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { UNIFIED_COMMANDS, resolveScript } from "./commands.js";

const execFileP = promisify(execFile);

/** @typedef {import("./commands.js").UnifiedCommand} UnifiedCommand */

/**
 * Короткий SHA HEAD репозитория или null (не git / git недоступен).
 * @param {string} dir
 * @returns {Promise<string|null>}
 */
async function gitHead(dir) {
  try {
    const { stdout } = await execFileP("git", ["-C", dir, "rev-parse", "--short", "HEAD"], {
      timeout: 5000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/** @returns {Promise<boolean>} существует ли путь и является ли каталогом */
async function isDir(p) {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/** @returns {Promise<boolean>} существует ли файл */
async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

/** @returns {Promise<string[]>} имена подкаталогов (пусто, если каталога нет) */
async function subdirs(p) {
  try {
    const entries = await readdir(p, { withFileTypes: true });
    return entries.filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
}

/**
 * Версия стандарта из текста lab-standards.md.
 * Формат заголовка mat/proto-лабораторий: `**Версия:** 0.1-draft`.
 * @param {string|null} text
 * @returns {string|null}
 */
export function detectStandardVersion(text) {
  if (!text) return null;
  const byHeader = text.match(/\*\*Версия:\*\*\s*([^\s·*]+)/);
  if (byHeader) return byHeader[1];
  const generic = text.match(/lab-standards\s+(\d+\.\d+(?:\.\d+)?(?:-[a-z]+)?)/i);
  return generic ? generic[1] : null;
}

/**
 * Собирает факты об одном репозитории.
 *
 * @param {string} absPath — абсолютный путь к репозиторию
 * @param {string|null} [label] — метка из конфига (иначе имя каталога/pkg.name)
 * @returns {Promise<import("./matrix.js").RepoFacts>}
 */
export async function inspectRepo(absPath, label = null) {
  /** @type {import("./matrix.js").RepoFacts} */
  const facts = {
    path: absPath,
    name: label ?? path.basename(absPath),
    reachable: false,
    head: null,
    scripts: {},
    commands: {},
    docs: { labs: false, standards: false, standardsVersion: null, labsCopies: 0 },
    packages: [],
    exchange: { exchange: false, materials: false, converts: [] },
  };

  let scripts = {};
  try {
    const pkg = JSON.parse(await readFile(path.join(absPath, "package.json"), "utf8"));
    scripts = pkg.scripts ?? {};
    if (!label && typeof pkg.name === "string") facts.name = pkg.name;
    facts.pkgName = typeof pkg.name === "string" ? pkg.name : null;
    facts.reachable = true;
  } catch {
    // недостижим: команды предсказуемо null, а не undefined — стабильный контракт JSON
    for (const c of UNIFIED_COMMANDS) facts.commands[c.name] = null;
    return facts;
  }
  facts.scripts = scripts;
  facts.head = await gitHead(absPath);
  for (const c of UNIFIED_COMMANDS) {
    facts.commands[c.name] = resolveScript(c.name, scripts);
  }

  const docsDir = path.join(absPath, "docs");
  facts.docs.labs = await isFile(path.join(docsDir, "labs.md"));

  const standardsFile = path.join(docsDir, "lab-standards.md");
  facts.docs.standards = await isFile(standardsFile);
  if (facts.docs.standards) {
    try {
      facts.docs.standardsVersion = detectStandardVersion(await readFile(standardsFile, "utf8"));
    } catch {
      facts.docs.standardsVersion = null;
    }
  }

  const labsCopiesDir = path.join(docsDir, "labs");
  if (await isDir(labsCopiesDir)) {
    try {
      const files = await readdir(labsCopiesDir);
      facts.docs.labsCopies = files.filter((f) => f.endsWith(".md")).length;
    } catch {
      facts.docs.labsCopies = 0;
    }
  }

  facts.packages = await subdirs(path.join(absPath, "packages"));

  facts.exchange.exchange = await isDir(path.join(absPath, "exchange"));
  facts.exchange.materials = await isDir(path.join(absPath, "materials"));
  facts.exchange.converts = ["convert:matgen", "convert:parts"].filter((s) =>
    Object.prototype.hasOwnProperty.call(scripts, s),
  );

  return facts;
}
