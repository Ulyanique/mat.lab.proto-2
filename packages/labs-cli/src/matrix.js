/**
 * Матрица соответствия лабораторий (roadmap И-3).
 *
 * Два представления одного результата:
 *  - объект со схемой `labs.matrix/1` — машиночитаемый вывод (--json);
 *  - Markdown-таблица — для человека и для коммита в exchange/ как свидетельство.
 *
 * Схема версионируется по правилам INTEROPERABILITY.md: идентификатор
 * определяет одну семантику; несовместимое изменение — labs.matrix/2.
 */
import { UNIFIED_COMMANDS } from "./commands.js";

/** @typedef {{
 *   path: string, name: string, pkgName?: string|null, reachable: boolean, head: string|null,
 *   scripts: Record<string, string>, commands: Record<string, string|null>,
 *   docs: {labs: boolean, standards: boolean, standardsVersion: string|null, labsCopies: number},
 *   packages: string[],
 *   exchange: {exchange: boolean, materials: boolean, converts: string[]}
 * }} RepoFacts */

/** @typedef {{
 *   schema: "labs.matrix/1", generatedAt: string,
 *   root: RepoFacts, repos: RepoFacts[],
 *   commands: Array<{name: string, description: string}>
 * }} MatrixObject */

/**
 * Собирает машиночитаемый объект матрицы.
 *
 * @param {RepoFacts} rootFacts — факты текущего репозитория
 * @param {RepoFacts[]} cloneFacts — факты клонов из конфига (в порядке конфига)
 * @param {{generatedAt?: string}} [options]
 * @returns {MatrixObject}
 */
export function buildMatrixObject(rootFacts, cloneFacts, options = {}) {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  return {
    schema: "labs.matrix/1",
    generatedAt,
    root: rootFacts,
    repos: cloneFacts,
    commands: UNIFIED_COMMANDS.map(({ name, description }) => ({ name, description })),
  };
}

/** Ячейка команды: ✅ с именем скрипта или «—». */
function cmdCell(facts, command) {
  const resolved = facts.commands[command.name];
  return resolved ? `✅ \`${resolved}\`` : "—";
}

/**
 * Рендерит Markdown-таблицу матрицы.
 *
 * @param {MatrixObject} matrix
 * @returns {string}
 */
export function renderMarkdown(matrix) {
  const { root, repos, generatedAt } = matrix;
  const cmdNames = ["verify", "dev", "build", "test", "visual", "export:library"];

  const head =
    `# Матрица соответствия LABS (labs.matrix/1)\n\n` +
    `Сгенерировано \`labs-cli\` (roadmap И-3) ${generatedAt}. Локальные факты файлов ` +
    `и git на момент запуска — не сертификат совместимости (см. INTEROPERABILITY.md).\n\n`;

  const rootLine = `**Root:** ${root.name} · HEAD \`${root.head ?? "—"}\` · путь: \`${root.path}\`\n\n`;

  const cols = [
    "Репозиторий",
    "HEAD",
    ...cmdNames,
    "конвертеры",
    "docs/labs",
    "packages",
    "exchange",
    "материалы",
    "стандарт",
  ];
  const sep = cols.map(() => "---").join(" | ");

  const rowFor = (f) => {
    if (!f.reachable) {
      return `| ${f.name} | — | ${cmdNames.map(() => "—").join(" | ")} | — | — | — | — | — | — | *клон не найден* |`;
    }
    const cmds = cmdNames.map((n) => cmdCell(f, { name: n }));
    const std = f.docs.standards ? (f.docs.standardsVersion ?? "есть") : "—";
    return (
      `| ${f.name} | \`${f.head ?? "—"}\` | ${cmds.join(" | ")} | ` +
      `${f.exchange.converts.length ? f.exchange.converts.map((c) => `\`${c}\``).join(", ") : "—"} | ` +
      `${f.docs.labsCopies ? `${f.docs.labsCopies} док.` : "—"} | ` +
      `${f.packages.length ? f.packages.length : "—"} | ` +
      `${f.exchange.exchange ? "✅" : "—"} | ${f.exchange.materials ? "✅" : "—"} | ${std} |`
    );
  };

  const rows = [root, ...repos].map(rowFor).join("\n");
  return `${head}${rootLine}| ${cols.join(" | ")} |\n| ${sep} |\n${rows}\n`;
}
