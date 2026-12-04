/**
 * Запуск резолвнутого npm-скрипта в репозитории.
 *
 * spawnImpl подменяется в тестах — реальный spawn нужен только команде `run`.
 * stdio по умолчанию inherit: labs-cli — тонкая обёртка, вывод идёт от ребёнка.
 */
import { spawn } from "node:child_process";

/**
 * Минимальный контракт spawn, нужный CLI: ребёнок с событиями error/close,
 * один обобщённый подписчик — осознанно широкий, чтобы фейк в тестах не
 * требовал перегрузок node:child_process.
 *
 * @typedef {(cmd: string, args: string[], opts: {cwd: string, stdio?: string}) =>
 *   {on(ev: "error" | "close", cb: (arg: unknown) => void): void}} SpawnLike
 */

/**
 * @param {string} repoDir — каталог репозитория (cwd ребёнка)
 * @param {string} script — имя npm-скрипта (уже резолвнутое resolveScript)
 * @param {{spawnImpl?: SpawnLike, stdio?: "inherit"|"pipe"}} [options]
 * @returns {Promise<{code: number, error?: string}>}
 */
export function runScript(repoDir, script, options = {}) {
  const { spawnImpl = spawn, stdio = "inherit" } = options;
  return new Promise((resolve) => {
    const bin = process.platform === "win32" ? "npm.cmd" : "npm";
    let child;
    try {
      child = spawnImpl(bin, ["run", script], { cwd: repoDir, stdio, shell: false });
    } catch (err) {
      resolve({ code: 1, error: String(err) });
      return;
    }
    child.on("error", (err) => resolve({ code: 1, error: String(err) }));
    child.on("close", (code) => resolve({ code: code ?? 1 }));
  });
}
