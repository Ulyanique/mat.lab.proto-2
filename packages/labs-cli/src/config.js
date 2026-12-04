/**
 * Конфигурация labs-cli: список клонов-лабораторий для матрицы соответствия.
 *
 * Два файла в корне репозитория:
 *  - `labs.config.json` — база, в git (переносимая конвенция: соседи рядом);
 *  - `labs.config.local.json` — переопределение конкретной машины/песочницы,
 *    в git не попадает (правило `*.local` в .gitignore). Поле `clones` в local
 *    полностью заменяет clones базы — смешивание списков не выполняется,
 *    чтобы не получить непонятную смесь окружений.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const DEFAULT_BASE = "labs.config.json";
const DEFAULT_LOCAL = "labs.config.local.json";

/**
 * Загружает и нормализует конфигурацию.
 *
 * Элемент `clones` — строка (путь; меткой станет имя каталога) или объект
 * `{ "path": "...", "name": "метка" }` для явного имени, например когда
 * package.json клона носит generic-имя (react-vite-tailwind).
 *
 * @param {string} root — корень текущего репозитория (от него считаются относительные пути)
 * @param {{baseName?: string, localName?: string}} [options] — имена файлов (для тестов)
 * @returns {Promise<{clones: Array<{path: string, label: string|null}>, sources: string[]}>}
 *          clones — абсолютные пути, без дубликатов и без самого root;
 *          sources — какие конфиг-файлы реально использованы
 */
export async function loadConfig(root, options = {}) {
  const { baseName = DEFAULT_BASE, localName = DEFAULT_LOCAL } = options;
  const rootAbs = path.resolve(root);
  const sources = [];
  let base = null;
  let local = null;

  for (const [name, slot] of [
    [baseName, "base"],
    [localName, "local"],
  ]) {
    const file = path.join(rootAbs, name);
    let raw;
    try {
      raw = await readFile(file, "utf8");
    } catch {
      continue; // отсутствие файла — норма (в т.ч. оба могут отсутствовать)
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new Error(`labs-cli: ${file}: некорректный JSON (${err.message})`);
    }
    if (parsed !== null && (typeof parsed !== "object" || Array.isArray(parsed))) {
      throw new Error(`labs-cli: ${file}: ожидается объект с полем clones`);
    }
    if (slot === "base") base = parsed;
    else local = parsed;
    sources.push(name);
  }

  const rawClones = local?.clones ?? base?.clones ?? [];
  if (!Array.isArray(rawClones)) {
    throw new Error("labs-cli: поле clones должно быть массивом путей");
  }

  const seen = new Set();
  const clones = [];
  for (const entry of rawClones) {
    let rawPath;
    let label = null;
    if (typeof entry === "string") {
      rawPath = entry;
    } else if (entry && typeof entry === "object" && typeof entry.path === "string") {
      rawPath = entry.path;
      if (entry.name !== undefined) {
        if (typeof entry.name !== "string" || entry.name.trim() === "") {
          throw new Error("labs-cli: поле name должно быть непустой строкой");
        }
        label = entry.name;
      }
    } else {
      throw new Error(
        "labs-cli: элементы clones — строки путей или объекты {path, name}",
      );
    }
    if (rawPath.trim() === "") {
      throw new Error("labs-cli: элементы clones должны быть непустыми строками");
    }
    const abs = path.isAbsolute(rawPath)
      ? path.resolve(rawPath)
      : path.resolve(rootAbs, rawPath);
    if (abs === rootAbs) continue; // текущий репозиторий учитывается отдельно как root
    if (!seen.has(abs)) {
      seen.add(abs);
      clones.push({ path: abs, label });
    }
  }
  return { clones, sources };
}
