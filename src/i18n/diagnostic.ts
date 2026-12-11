import { translate, type Language } from "./index";

const EN_PATTERNS: ReadonlyArray<readonly [RegExp, (...args: string[]) => string]> = [
  [
    /^Карта ([a-zA-Z0-9_-]+): (нужен PNG|размер PNG больше 4096×4096)$/,
    (m, reason) => `Map ${m}: ${reason === "нужен PNG" ? "PNG required" : "PNG dimensions exceed 4096×4096"}`,
  ],
  [/^Неизвестная карта: (.+)$/, (m) => `Unknown map: ${m}`],
  [/^Недопустимый или повторный файл ZIP: (.+)$/, (p) => `Invalid or duplicate ZIP entry: ${p}`],
  [/^Некорректное поле ([a-zA-Z0-9_.-]+)$/, (f) => `Invalid field ${f}`],
  [/^Некорректная карта ([a-zA-Z0-9_-]+)$/, (m) => `Invalid map ${m}`],
  [/^Неописанный файл: (.+)$/, (f) => `Undeclared file: ${f}`],
  [/^Импортировано материалов: (\d+)$/, (n) => `Imported materials: ${n}`],
  [
    /^Слишком много материалов в файле: (\d+) \(лимит (\d+)\)$/,
    (n, lim) => `Too many materials in file: ${n} (limit ${lim})`,
  ],
  [/^Дубликат id в файле: (.+)$/, (id) => `Duplicate id in file: ${id}`],
  [/^Неверная схема: (.+) \(нужна "procmat\/1"\)$/, (s) => `Invalid schema: ${s} (expected "procmat/1")`],
  [/^Слишком много узлов: (\d+) \(лимит (\d+)\)$/, (n, lim) => `Too many nodes: ${n} (limit ${lim})`],
  [/^Дубликат id: (.+)$/, (id) => `Duplicate id: ${id}`],
  [/^id не должен содержать точку: (.+)$/, (id) => `id must not contain a dot: ${id}`],
  [/^Неизвестный тип узла "([^"]+)" \((.+)\)$/, (t, id) => `Unknown node type "${t}" (${id})`],
  [/^Нужен ровно один узел output \(найдено (\d+)\)$/, (n) => `Exactly one output node is required (found ${n})`],
  [/^([^:]+): нет входа "([^"]+)" у (.+)$/, (id, inp, t) => `${id}: ${t} has no input "${inp}"`],
  [/^([^:]+): пустая связь$/, (ref) => `${ref}: empty connection`],
  [/^([^:]+): связь на самого себя$/, (ref) => `${ref}: self-connection`],
  [/^([^:]+): источник "([^"]+)" не найден$/, (ref, src) => `${ref}: source "${src}" not found`],
  [/^([^:]+): у ([^ ]+) нет выхода "([^"]+)"$/, (ref, t, out) => `${ref}: ${t} has no output "${out}"`],
  [/^([^:]+): у ([^ ]+) нет выходов$/, (ref, t) => `${ref}: ${t} has no outputs`],
  [/^([^:]+): неизвестный параметр "([^"]+)" у (.+)$/, (id, k, t) => `${id}: unknown parameter "${k}" on ${t}`],
  [/^([^:]+): ожидается число, получено (.+)$/, (ref, got) => `${ref}: expected number, got ${got}`],
  [/^([^:]+): ([^ ]+) < минимума (.+)$/, (ref, v, min) => `${ref}: ${v} < minimum ${min}`],
  [/^([^:]+): ([^ ]+) > максимума (.+)$/, (ref, v, max) => `${ref}: ${v} > maximum ${max}`],
  [/^([^:]+): ожидается boolean$/, (ref) => `${ref}: expected boolean`],
  [/^([^:]+): неверное значение enum (.+)$/, (ref, got) => `${ref}: invalid enum value ${got}`],
  [
    /^([^:]+): ожидается hex-цвет #rrggbb, получено (.+)$/,
    (ref, got) => `${ref}: expected hex color #rrggbb, got ${got}`,
  ],
  [/^([^:]+): рамп должен содержать 2\.\.8 стопов$/, (ref) => `${ref}: ramp must contain 2..8 stops`],
  [/^([^:]+): неверный стоп рампа (.+)$/, (ref, got) => `${ref}: invalid ramp stop ${got}`],
  [/^Цикл в графе: (.+)$/, (cycle) => `Cycle in graph: ${cycle}`],
  [/^WebGL2 недоступен в этом браузере: (.+)$/, (err) => `WebGL2 is unavailable in this browser: ${err}`],
];

/** Translate known diagnostics at presentation time; unknown engine/browser messages stay intact. */
export function translateDiagnostic(language: Language, message: string): string {
  if (language === "en") {
    if (message.startsWith("Ошибка импорта: ")) {
      return `Import failed: ${translateDiagnostic("en", message.slice("Ошибка импорта: ".length))}`;
    }
    for (const [pattern, format] of EN_PATTERNS) {
      const match = pattern.exec(message);
      if (match) return format(...match.slice(1));
    }
  }
  return translate(language, message);
}
