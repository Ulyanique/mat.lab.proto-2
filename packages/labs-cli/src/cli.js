/**
 * labs-cli — диспетчер команд. Чистая логика без process.*: окружение
 * (cwd, потоки, spawn, часы) внедряется параметрами, что даёт прямые
 * тесты через vitest без подмены модулей.
 *
 * Коды выхода (по конвенции SYNC-TOOL proto-4):
 *  0 — успех; 1 — ошибочный ввод или IO; для `run` — код дочернего процесса.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { UNIFIED_COMMANDS, resolveScript } from "./commands.js";
import { loadConfig } from "./config.js";
import { inspectRepo } from "./inspect.js";
import { buildMatrixObject, renderMarkdown } from "./matrix.js";
import { runScript } from "./runner.js";

const USAGE = `labs — единые команды LABS (И-3). Использование:

  labs list                 — унифицированные команды и их скрипты в текущем репо
  labs run <команда>        — запустить команду (npm run) [--repo <путь>]
  labs matrix [--json]      — матрица соответствия по клонам из labs.config.json
                              [--out <файл>] — записать Markdown в файл
  labs version              — версия CLI
  labs help                 — эта справка

Конфиг клонов: labs.config.json (база) + labs.config.local.json (переопределение,
в git не попадает). Схема вывода матрицы: labs.matrix/1.`;

/** Простое чтение флагов: --json, --out <файл>, --repo <путь>. */
function parseFlags(rest, stderr) {
  /** @type {{json: boolean, out?: string, repo?: string}} */
  const flags = { json: false };
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--json") flags.json = true;
    else if (arg === "--out") {
      if (i + 1 >= rest.length) {
        stderr.write("labs-cli: флагу --out нужен путь к файлу\n");
        return null;
      }
      flags.out = rest[++i];
    } else if (arg === "--repo") {
      if (i + 1 >= rest.length) {
        stderr.write("labs-cli: флагу --repo нужен путь к репозиторию\n");
        return null;
      }
      flags.repo = rest[++i];
    } else if (arg.startsWith("--")) {
      stderr.write(`labs-cli: неизвестный флаг ${arg}\n`);
      return null;
    } else positional.push(arg);
  }
  return { flags, positional };
}

/**
 * Точка входа CLI.
 *
 * @param {string[]} argv — аргументы после имени бинаря
 * @param {{
 *   cwd?: string,
 *   stdout?: {write(s: string): void},
 *   stderr?: {write(s: string): void},
 *   spawnImpl?: import("./runner.js").SpawnLike,
 *   now?: () => string,
 * }} [env] — внедряемое окружение
 * @returns {Promise<number>} код выхода
 */
export async function main(argv, env = {}) {
  const {
    cwd = process.cwd(),
    stdout = process.stdout,
    stderr = process.stderr,
    spawnImpl,
    now = () => new Date().toISOString(),
  } = env;

  const [cmd = "help", ...rest] = argv;
  const parsed = parseFlags(rest, stderr);
  if (!parsed) return 1;
  const { flags, positional } = parsed;

  switch (cmd) {
    case "help":
    case "--help":
    case "-h": {
      stdout.write(USAGE + "\n");
      return 0;
    }
    case "version":
    case "--version": {
      stdout.write("labs-cli 0.1.0 (labs.matrix/1)\n");
      return 0;
    }
    case "list": {
      const repoPath = path.resolve(flags.repo ?? cwd);
      const facts = await inspectRepo(repoPath);
      stdout.write(`Единые команды → npm-скрипты (${facts.name}):\n`);
      for (const c of UNIFIED_COMMANDS) {
        const resolved = resolveScript(c.name, facts.scripts);
        stdout.write(`  ${c.name.padEnd(16)} → ${resolved ? resolved : "— недоступно"}   (${c.description})\n`);
      }
      return 0;
    }
    case "run": {
      const name = positional[0];
      if (!name) {
        stderr.write("labs-cli: укажите команду: labs run <verify|dev|build|test|visual|export:library>\n");
        return 1;
      }
      const repoPath = path.resolve(flags.repo ?? cwd);
      const facts = await inspectRepo(repoPath);
      const script = resolveScript(name, facts.scripts);
      if (!script) {
        stderr.write(`labs-cli: команда «${name}» недоступна в ${repoPath} (нет подходящего npm-скрипта)\n`);
        return 1;
      }
      stdout.write(`labs: npm run ${script} в ${repoPath}\n`);
      const { code, error } = await runScript(repoPath, script, { spawnImpl, stdio: "inherit" });
      if (error) stderr.write(`labs-cli: ${error}\n`);
      return code;
    }
    case "matrix": {
      let config;
      try {
        config = await loadConfig(cwd);
      } catch (err) {
        stderr.write(String(err && err.message ? err.message : err) + "\n");
        return 1;
      }
      const rootFacts = await inspectRepo(path.resolve(cwd));
      const cloneFacts = [];
      for (const clone of config.clones) {
        cloneFacts.push(await inspectRepo(clone.path, clone.label));
      }
      const matrix = buildMatrixObject(rootFacts, cloneFacts, { generatedAt: now() });
      const missing = matrix.repos.filter((r) => !r.reachable).length;

      if (flags.json) {
        stdout.write(JSON.stringify(matrix, null, 2) + "\n");
      } else {
        stdout.write(renderMarkdown(matrix));
      }
      if (flags.out) {
        const content = flags.json ? JSON.stringify(matrix, null, 2) + "\n" : renderMarkdown(matrix);
        await writeFile(flags.out, content, "utf8");
        stdout.write(`labs: записано ${flags.out}\n`);
      }
      if (missing > 0) {
        stderr.write(`labs: ${missing} клон(ов) не найден(о) — строки помечены «—», заполните labs.config.json\n`);
      }
      return 0;
    }
    default: {
      stderr.write(`labs-cli: неизвестная команда «${cmd}». Справка: labs help\n`);
      return 1;
    }
  }
}
