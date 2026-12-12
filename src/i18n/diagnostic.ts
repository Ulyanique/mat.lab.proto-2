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
  [/^Материал lab\.material\/1 загружен \(потери: (\d+)\)$/, (n) => `lab.material/1 material loaded (losses: ${n})`],
];

const LAB_MATERIAL_DETAILS: Record<string, string> = {
  "файл превышает лимит 500 КБ": "file exceeds the 500 KB limit",
  "некорректный JSON": "invalid JSON",
  "превышен лимит глубины или числа элементов": "depth or item count limit exceeded",
  "нечисловое значение": "non-finite number",
  "неизвестные или некорректные поля верхнего уровня": "unknown or invalid top-level fields",
  "ожидается схема lab.material/1": "expected lab.material/1 schema",
  "некорректный id": "invalid id",
  "некорректное поле name": "invalid name field",
  "некорректное поле source": "invalid source field",
  "некорректный SHA ревизии в source.revision": "invalid commit SHA in source.revision",
  "нужна секция appearance или native": "appearance or native section is required",
  "некорректная секция appearance": "invalid appearance section",
  "некорректные обязательные поля appearance": "invalid required appearance fields",
  "диапазон плёнки iridescenceThicknessNm задан в обратном порядке": "iridescenceThicknessNm film range is reversed",
  "некорректная секция engineering": "invalid engineering section",
  "некорректная секция native": "invalid native section",
  "неизвестный диалект native.dialect": "unknown native.dialect",
  "некорректные поля native.version или native.document": "invalid native.version or native.document",
  "некорректный native.document": "invalid native.document",
  "некорректные обязательные поля native.document": "invalid required native.document fields",
  "некорректное поле micro": "invalid micro field",
  "некорректные параметры micro": "invalid micro parameters",
  "некорректное поле micro.tint": "invalid micro.tint field",
  "native.document не соответствует схеме procmat/1": "native.document does not match procmat/1 schema",
  "id оболочки и графа procmat/1 различаются": "envelope id and procmat/1 graph id differ",
  "name оболочки и графа procmat/1 различаются": "envelope name and procmat/1 graph name differ",
  "плотность в engineering.densityKgM3 и графе procmat/1 различается":
    "engineering.densityKgM3 and procmat/1 graph density differ",
  "в графе procmat/1 задана плотность, а секция engineering отсутствует":
    "procmat/1 graph sets density, while engineering section is missing",
  "name и native.document.name различаются": "name and native.document.name differ",
  "плотность в engineering и native.document различается": "engineering and native.document density differ",
  "appearance.baseColor и native.document.color различаются": "appearance.baseColor and native.document.color differ",
  "appearance.metalness и native.document различаются": "appearance.metalness and native.document differ",
  "appearance.roughness и native.document различаются": "appearance.roughness and native.document differ",
  "iridescenceThicknessNm и native.document различаются": "iridescenceThicknessNm and native.document differ",
  "отсутствует переносимая секция appearance": "portable appearance section is missing",
};

function translateLabMaterialDetail(detail: string): string {
  if (LAB_MATERIAL_DETAILS[detail]) return LAB_MATERIAL_DETAILS[detail];
  let m = /^недопустимый ключ (.+)$/.exec(detail);
  if (m) return `disallowed key ${m[1]}`;
  m = /^некорректное поле ([a-zA-Z0-9_.-]+)$/.exec(detail);
  if (m) return `invalid field ${m[1]}`;
  m = /^диалект ([^ ]+) требует секции appearance и engineering$/.exec(detail);
  if (m) return `dialect ${m[1]} requires both appearance and engineering sections`;
  m = /^appearance\.([a-zA-Z0-9_]+) и native\.document различаются$/.exec(detail);
  if (m) return `appearance.${m[1]} and native.document differ`;
  m = /^некорректный граф procmat\/1 \((.+)\)$/.exec(detail);
  if (m) return `invalid procmat/1 graph (${translateDiagnostic("en", m[1])})`;
  return detail;
}

/** Translate known diagnostics at presentation time; unknown engine/browser messages stay intact. */
export function translateDiagnostic(language: Language, message: string): string {
  if (language === "en") {
    if (message.startsWith("Ошибка импорта: ")) {
      return `Import failed: ${translateDiagnostic("en", message.slice("Ошибка импорта: ".length))}`;
    }
    if (message.startsWith("lab.material/1: ")) {
      return `lab.material/1: ${translateLabMaterialDetail(message.slice("lab.material/1: ".length))}`;
    }
    for (const [pattern, format] of EN_PATTERNS) {
      const match = pattern.exec(message);
      if (match) return format(...match.slice(1));
    }
  }
  return translate(language, message);
}
