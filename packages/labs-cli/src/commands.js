/**
 * labs-cli — единые команды экосистемы LABS (roadmap И-3, идея LABS-016).
 *
 * Реестр «унифицированных» команд поверх npm-скриптов: у каждой команды
 * каноническое имя и список имён-кандидатов скрипта (алиасы нужны потому,
 * что диалекты команд в лабораториях различаются — см. PRACTICES.md реестра
 * LABS: «Состав check различается между проектами»).
 *
 * Порядок кандидатов = приоритет: первый существующий скрипт выигрывает.
 */

/** @typedef {{name: string, scripts: string[], description: string}} UnifiedCommand */

/** @type {UnifiedCommand[]} */
export const UNIFIED_COMMANDS = [
  {
    name: "verify",
    scripts: ["verify"],
    description: "typecheck + lint + тесты + production-сборка одной командой",
  },
  { name: "dev", scripts: ["dev", "start"], description: "dev-сервер лаборатории" },
  { name: "build", scripts: ["build"], description: "production-сборка" },
  { name: "test", scripts: ["test", "test:unit", "test:run"], description: "unit-тесты" },
  {
    name: "visual",
    scripts: ["visual", "test:visual", "visual:check"],
    description: "визуальный smoke в headless Chromium (sparticuz)",
  },
  {
    name: "export:library",
    scripts: ["export:library", "export-library"],
    description: "снапшот библиотеки материалов (JSON + index)",
  },
];

/**
 * Резолвит унифицированную команду в реально существующий npm-скрипт.
 *
 * @param {string} unifiedName — каноническое имя из UNIFIED_COMMANDS
 * @param {Record<string, string> | undefined} scripts — объект scripts из package.json
 * @returns {string|null} имя скрипта или null, если команда недоступна
 */
export function resolveScript(unifiedName, scripts) {
  const cmd = UNIFIED_COMMANDS.find((c) => c.name === unifiedName);
  if (!cmd) return null;
  for (const candidate of cmd.scripts) {
    if (Object.prototype.hasOwnProperty.call(scripts ?? {}, candidate)) return candidate;
  }
  return null;
}
