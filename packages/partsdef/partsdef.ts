import Ajv from "ajv";
import schema from "./schema.json";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const ajv = new Ajv({ allErrors: true, strict: false });
const checkShape = ajv.compile(schema);

/** This validator never evaluates formulas or constructs geometry. It is not a CAD verifier. */
export function inspectPartsdef(value: unknown): string[] {
  // Enforce depth/complexity before handing untrusted input to a recursive schema validator.
  const stack = [{ value, depth: 0 }];
  let count = 0;
  while (stack.length) {
    const item = stack.pop()!;
    if (++count > 200_000 || item.depth > 64) return ["Документ превышает лимит сложности или глубины"];
    const v = item.value;
    if (typeof v === "number" && !Number.isFinite(v)) return ["Числа должны быть конечными"];
    if (v !== null && typeof v === "object") {
      for (const [key, child] of Object.entries(v)) {
        if (["__proto__", "constructor", "prototype"].includes(key)) return [`Недопустимое имя поля ${key}`];
        stack.push({ value: child, depth: item.depth + 1 });
      }
    }
  }
  if (!checkShape(value)) return (checkShape.errors ?? []).map((e) => `${e.instancePath || "/"}: ${e.message}`);
  const doc = value as Obj;
  const parts = doc.parts as Obj[],
    tables = doc.tables as Obj[];
  const errors: string[] = [];
  const partsById = new Map<string, Obj>(),
    tablesById = new Map<string, Obj>();
  for (const [items, map, label] of [
    [parts, partsById, "деталь"],
    [tables, tablesById, "таблица"],
  ] as const) {
    for (const item of items) {
      const id = item.id as string;
      if (map.has(id)) errors.push(`Дубликат ${label}: ${id}`);
      map.set(id, item);
    }
  }
  for (const table of tables) {
    const columns = table.cols as string[];
    for (const [row, values] of Object.entries(table.rows as Record<string, unknown[]>))
      if (values.length !== columns.length) errors.push(`Таблица ${table.id}: строка ${row} имеет неверную длину`);
  }
  const done = new Map<string, Obj>();
  function resolve(id: string, path: string[]): Obj | undefined {
    if (done.has(id)) return done.get(id);
    if (path.includes(id)) {
      errors.push(`Цикл extends: ${[...path, id].join(" → ")}`);
      return;
    }
    if (path.length > 64) {
      errors.push(`Слишком глубокий extends: ${id}`);
      return;
    }
    const part = partsById.get(id);
    if (!part) {
      errors.push(`Нет детали extends: ${id}`);
      return;
    }
    let result = part;
    if (typeof part.extends === "string") {
      const base = resolve(part.extends, [...path, id]);
      if (!base) return;
      const rest = { ...part };
      delete rest.extends;
      result = merge(base, rest);
    }
    done.set(id, result);
    return result;
  }
  const cats = new Set<string>();
  function collectCategories(entries: Obj[]) {
    for (const c of entries) {
      const id = c.id as string;
      if (cats.has(id)) errors.push(`Дубликат категории: ${id}`);
      cats.add(id);
      if (Array.isArray(c.children)) collectCategories(c.children as Obj[]);
    }
  }
  collectCategories(doc.categories as Obj[]);
  const materials = doc.materials as Obj;
  for (const part of parts) {
    const p = resolve(part.id as string, []);
    if (!p) continue;
    if (!["part", "assembly"].includes(String(p.kind))) errors.push(`${p.id}: нет kind после extends`);
    if (typeof p.category !== "string" || !cats.has(p.category)) errors.push(`${p.id}: неизвестная категория`);
    if (!isObj(p.name) || typeof p.name.ru !== "string" || typeof p.name.en !== "string")
      errors.push(`${p.id}: нужны ru/en имена`);
    if (!Array.isArray(p.designations)) errors.push(`${p.id}: нет designations`);
    if (p.kind === "part" && (!Array.isArray(p.bodies) || !p.bodies.length)) errors.push(`${p.id}: нет тел`);
    if (p.kind === "assembly" && (!Array.isArray(p.components) || !p.components.length))
      errors.push(`${p.id}: нет компонентов`);
    if (isObj(p.table) && !tablesById.has(String(p.table.ref))) errors.push(`${p.id}: нет таблицы ${p.table.ref}`);
    if (isObj(p.slots))
      for (const [name, slot] of Object.entries(p.slots)) {
        if (
          !isObj(slot) ||
          !Array.isArray(slot.options) ||
          !slot.options.includes(slot.default) ||
          slot.options.some(
            (m: unknown) => typeof m !== "string" || !Object.prototype.hasOwnProperty.call(materials, m),
          )
        )
          errors.push(`${p.id}: неверный слот ${name}`);
      }
    if (Array.isArray(p.components))
      for (const c of p.components) {
        if (!isObj(c) || typeof c.ref !== "string" || !partsById.has(c.ref))
          errors.push(`${p.id}: неизвестная ссылка компонента`);
      }
  }
  // Components form a separate graph from extends; both must be acyclic.
  const checked = new Set<string>();
  const visiting = new Set<string>();
  function visitComponents(id: string, depth: number) {
    if (visiting.has(id)) {
      errors.push(`Цикл компонентов: ${id}`);
      return;
    }
    if (checked.has(id)) return;
    if (depth > 64) {
      errors.push(`Слишком глубокая сборка: ${id}`);
      return;
    }
    const part = done.get(id);
    if (!part) return;
    visiting.add(id);
    if (Array.isArray(part.components))
      for (const component of part.components) {
        if (isObj(component) && typeof component.ref === "string" && done.has(component.ref))
          visitComponents(component.ref, depth + 1);
      }
    visiting.delete(id);
    checked.add(id);
  }
  for (const id of done.keys()) visitComponents(id, 0);
  return errors;
}

/** proto-4 merge: recursively merge objects, replace arrays/scalars; null deletes a key. */
function merge(base: Obj, override: Obj): Obj {
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value === null) delete out[key];
    else if (isObj(value) && isObj(base[key])) out[key] = merge(base[key] as Obj, value);
    else out[key] = value;
  }
  return out;
}
