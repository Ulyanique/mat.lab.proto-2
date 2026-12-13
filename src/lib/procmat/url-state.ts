/**
 * Ссылки состояния LABS (ST-01…ST-08, ML-02, docs/labs/URL-STATE.md).
 *
 * Два чистых слоя без зависимости от DOM/React:
 * 1. parseLabLinkSyntax — ограниченный по бюджетам парсер синтаксиса `#id?...` и `?mat=...|?part=...`
 *    (16 384 UTF-16 code units, ≤128 пар, ключ ≤128, значение ≤1024, защита от __proto__/prototype/constructor,
 *    строгий приоритет непустого hash над query без слияния и без двойного декодирования).
 * 2. resolveMaterialLink / formatMaterialHash — применение и запись отличий от умолчаний (`#<id>?<узел>.<параметр>=...`)
 *    для встроенного каталога mat.lab.proto-2 (83 материала procmat/1 + 20 покрытий parts.lab),
 *    плюс resolvePartLink для прогона общего набора соответствия `part-link-v1` (38 случаев).
 */
import { upgradeGraphDensity } from "./density";
import { cloneGraph, ensureLayout } from "./graph";
import { LIBRARY } from "./library";
import { defaultValue, getDef } from "./nodes";
import type { MaterialGraph, NodeData, NodeDef, ParamValue, RampStop } from "./types";

export const MAX_URL_CODE_UNITS = 16_384;
export const MAX_LINK_PAIRS = 128;
export const MAX_LINK_KEY_LEN = 128;
export const MAX_LINK_VALUE_LEN = 1_024;
export const MAX_LINK_ID_LEN = 128;

const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function isUnsafeKey(key: string): boolean {
  return UNSAFE_KEYS.has(key);
}

type GlobPartPresets = Record<string, { default: MaterialGraph }>;

const partPresetMods: GlobPartPresets = import.meta.glob<GlobPartPresets[string]>(
  "../../../exchange/out-parts/*.json",
  { eager: true },
);

export const PARTS_PRESETS: MaterialGraph[] = Object.entries(partPresetMods)
  .filter(([p, m]) => !p.endsWith("index.json") && Array.isArray(m.default?.nodes))
  .map(([, m]) => upgradeGraphDensity(m.default).graph)
  .sort((a, b) => a.id.localeCompare(b.id));

const BUILTIN_BY_ID: Record<string, MaterialGraph> = Object.create(null) as Record<string, MaterialGraph>;
for (const g of LIBRARY) BUILTIN_BY_ID[g.id] = g;
for (const g of PARTS_PRESETS) {
  if (!(g.id in BUILTIN_BY_ID)) BUILTIN_BY_ID[g.id] = g;
}

export function getBuiltinPreset(id: string): MaterialGraph | null {
  if (!id || isUnsafeKey(id)) return null;
  return Object.prototype.hasOwnProperty.call(BUILTIN_BY_ID, id) ? BUILTIN_BY_ID[id] : null;
}

export function listBuiltinPresetIds(): string[] {
  return Object.keys(BUILTIN_BY_ID);
}

/* ================= Слой 1: ограниченный синтаксис ссылок LABS ================= */

export interface ParsedLabLink {
  mode: "hash" | "query";
  id: string;
  idKey?: string;
  entries: [string, string][];
}

export function parseLabLinkSyntax(
  hash: string,
  search: string,
  queryIdKeys: readonly string[] = ["mat", "material", "part"],
): ParsedLabLink | null {
  if (typeof hash !== "string" || typeof search !== "string") return null;
  if (hash.length + search.length > MAX_URL_CODE_UNITS) return null;

  const hasHash = hash.length > 0 && hash !== "#";
  if (hasHash) {
    const body = hash.startsWith("#") ? hash.slice(1) : hash;
    const qIdx = body.indexOf("?");
    const rawId = qIdx === -1 ? body : body.slice(0, qIdx);
    const rawParams = qIdx === -1 ? "" : body.slice(qIdx + 1);
    if (!rawId) return null;

    let id: string;
    try {
      id = decodeURIComponent(rawId);
    } catch {
      return null;
    }
    if (!id || id.length > MAX_LINK_ID_LEN || isUnsafeKey(id)) return null;

    const entries = readBoundedParams(rawParams);
    if (!entries) return null;
    return { mode: "hash", id, entries };
  }

  const rawSearch = search.startsWith("?") ? search.slice(1) : search;
  if (!rawSearch) return null;
  const entries = readBoundedParams(rawSearch);
  if (!entries) return null;

  const idKeySet = new Set(queryIdKeys);
  let foundKey: string | undefined;
  let foundId: string | undefined;
  for (const [k, v] of entries) {
    if (idKeySet.has(k)) {
      foundKey = k;
      foundId = v;
      break;
    }
  }
  if (foundKey === undefined || !foundId || foundId.length > MAX_LINK_ID_LEN || isUnsafeKey(foundId)) {
    return null;
  }
  return { mode: "query", id: foundId, idKey: foundKey, entries };
}

function readBoundedParams(rawQuery: string): [string, string][] | null {
  if (!rawQuery) return [];
  const params = new URLSearchParams(rawQuery);
  const out: [string, string][] = [];
  for (const [k, v] of params) {
    if (out.length >= MAX_LINK_PAIRS) return null;
    if (k.length > MAX_LINK_KEY_LEN || v.length > MAX_LINK_VALUE_LEN) return null;
    out.push([k, v]);
  }
  return out;
}

/* ================= Слой 2A: ссылки на материалы mat.lab (ML-02, ST-01…08) ================= */

export interface MaterialLinkResolution {
  id: string;
  mode: "hash" | "query";
  graph: MaterialGraph;
  overrides: Record<string, ParamValue>;
  tilingOverride?: number;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function parseStrictFinite(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function clamp(n: number, min?: number, max?: number): number {
  let r = n;
  if (min !== undefined && r < min) r = min;
  if (max !== undefined && r > max) r = max;
  return Object.is(r, -0) ? 0 : r;
}

function coerceNodeParam(node: NodeData, def: NodeDef, paramKey: string, raw: string): ParamValue | undefined {
  if (!raw || isUnsafeKey(paramKey)) return undefined;

  const pDef = def.params.find((p) => p.key === paramKey);
  if (pDef) {
    switch (pDef.kind) {
      case "float": {
        const n = parseStrictFinite(raw);
        return n === null ? undefined : clamp(n, pDef.min, pDef.max);
      }
      case "int": {
        const n = parseStrictFinite(raw);
        return n === null ? undefined : clamp(Math.round(n), pDef.min, pDef.max);
      }
      case "bool":
        if (raw === "true" || raw === "1") return true;
        if (raw === "false" || raw === "0") return false;
        return undefined;
      case "enum":
        return pDef.options?.includes(raw) ? raw : undefined;
      case "color":
        return HEX_COLOR_RE.test(raw) ? raw.toLowerCase() : undefined;
      case "ramp":
        return parseRampValue(raw);
    }
  }

  const sDef = def.inputs.find((s) => s.name === paramKey);
  if (sDef && sDef.type !== "v" && !Object.prototype.hasOwnProperty.call(node.in ?? {}, paramKey)) {
    if (sDef.type === "f") {
      const n = parseStrictFinite(raw);
      return n === null ? undefined : clamp(n, sDef.min ?? 0, sDef.max ?? 1);
    }
    if (sDef.type === "c") {
      return HEX_COLOR_RE.test(raw) ? raw.toLowerCase() : undefined;
    }
  }

  return undefined;
}

function parseRampValue(raw: string): RampStop[] | undefined {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 16) return undefined;
    const stops: RampStop[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return undefined;
      const rec = item as Record<string, unknown>;
      if (typeof rec.p !== "number" || !Number.isFinite(rec.p) || rec.p < 0 || rec.p > 1) return undefined;
      if (typeof rec.c !== "string" || !HEX_COLOR_RE.test(rec.c)) return undefined;
      stops.push({ p: Number(rec.p.toFixed(4)), c: rec.c.toLowerCase() });
    }
    return stops;
  } catch {
    return undefined;
  }
}

export function resolveMaterialLink(hash: string, search: string): MaterialLinkResolution | null {
  const parsed = parseLabLinkSyntax(hash, search, ["mat", "material"]);
  if (!parsed) return null;
  const preset = getBuiltinPreset(parsed.id);
  if (!preset) return null;

  // Собираем последние непустые значения по ключу (ST-05, детерминированный last-wins)
  const rawMap = new Map<string, string>();
  for (const [k, v] of parsed.entries) {
    if (v === "") continue;
    if (parsed.mode === "hash") {
      if (k === "tiling") {
        rawMap.set("tiling", v);
        continue;
      }
      const parts = k.split(".");
      if (parts.length !== 2) continue;
      const [nodeId, paramKey] = parts;
      if (!nodeId || !paramKey || nodeId === "p" || nodeId === "m") continue;
      if (isUnsafeKey(nodeId) || isUnsafeKey(paramKey)) continue;
      rawMap.set(`${nodeId}.${paramKey}`, v);
    } else {
      if (k === "p.tiling") {
        rawMap.set("tiling", v);
        continue;
      }
      if (!k.startsWith("p.")) continue;
      const rest = k.slice(2);
      const parts = rest.split(".");
      if (parts.length !== 2) continue;
      const [nodeId, paramKey] = parts;
      if (!nodeId || !paramKey || isUnsafeKey(nodeId) || isUnsafeKey(paramKey)) continue;
      rawMap.set(`${nodeId}.${paramKey}`, v);
    }
  }

  const graph = ensureLayout(cloneGraph(preset));
  const overrides: Record<string, ParamValue> = Object.create(null) as Record<string, ParamValue>;
  let tilingOverride: number | undefined;

  const rawTiling = rawMap.get("tiling");
  if (rawTiling !== undefined) {
    const t = parseStrictFinite(rawTiling);
    if (t !== null) {
      tilingOverride = clamp(Math.round(t * 4) / 4, 0.5, 16);
      graph.tiling = tilingOverride;
    }
  }

  for (const node of graph.nodes) {
    const def = getDef(node.type);
    for (const [fullKey, rawVal] of rawMap) {
      if (fullKey === "tiling") continue;
      const dot = fullKey.indexOf(".");
      const nodeId = fullKey.slice(0, dot);
      if (nodeId !== node.id) continue;
      const paramKey = fullKey.slice(dot + 1);
      const coerced = coerceNodeParam(node, def, paramKey, rawVal);
      if (coerced === undefined) continue;
      node.params = { ...node.params, [paramKey]: coerced };
      overrides[fullKey] = coerced;
    }
  }

  return { id: preset.id, mode: parsed.mode, graph, overrides, tilingOverride };
}

export type FormatMaterialHashResult =
  { ok: true; hash: string; diffCount: number } | { ok: false; reason: "custom" | "topology" };

function sameLinks(a: Record<string, string> | undefined, b: Record<string, string> | undefined): boolean {
  const ka = Object.keys(a ?? {}).sort();
  const kb = Object.keys(b ?? {}).sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i] || (a ?? {})[ka[i]] !== (b ?? {})[kb[i]]) return false;
  }
  return true;
}

export function hasBuiltinTopology(graph: MaterialGraph): boolean {
  const base = getBuiltinPreset(graph.id);
  if (!base || base.nodes.length !== graph.nodes.length) return false;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const bn of base.nodes) {
    const gn = byId.get(bn.id);
    if (!gn || gn.type !== bn.type || !sameLinks(bn.in, gn.in)) return false;
  }
  return true;
}

function effectiveParamValue(node: NodeData, def: NodeDef, key: string): ParamValue | undefined {
  if (node.params && Object.prototype.hasOwnProperty.call(node.params, key)) {
    const v = node.params[key];
    return typeof v === "string" && HEX_COLOR_RE.test(v) ? v.toLowerCase() : v;
  }
  const dv = defaultValue(def, key);
  return typeof dv === "string" && HEX_COLOR_RE.test(dv) ? dv.toLowerCase() : dv;
}

function paramValuesEqual(a: ParamValue | undefined, b: ParamValue | undefined): boolean {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-6;
  if (Array.isArray(a) && Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

function serializeParamValue(v: ParamValue): string {
  if (typeof v === "number") {
    const rounded = Number(v.toFixed(6));
    return String(Object.is(rounded, -0) ? 0 : rounded);
  }
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "string") return HEX_COLOR_RE.test(v) ? v.toLowerCase() : v;
  return JSON.stringify(v);
}

export function encodeLabId(id: string): string {
  return id.replace(/[^A-Za-z0-9._-]/g, (ch) => encodeURIComponent(ch));
}

/**
 * ST-01 / ST-02 / ML-02: кодирует материал как `#<id>` или `#<id>?<узел>.<параметр>=<значение>`,
 * записывая только отличия от встроенного пресета.
 * Для пользовательских (`user.*`) или структурно изменённых графов возвращает `{ ok: false }` (ST-08).
 */
export function formatMaterialHash(graph: MaterialGraph): FormatMaterialHashResult {
  const base = getBuiltinPreset(graph.id);
  if (!base) return { ok: false, reason: "custom" };
  if (!hasBuiltinTopology(graph)) return { ok: false, reason: "topology" };

  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const params = new URLSearchParams();
  let diffCount = 0;

  const baseTiling = base.tiling ?? 1;
  const curTiling = graph.tiling ?? 1;
  if (Math.abs(curTiling - baseTiling) > 1e-6) {
    params.set("tiling", serializeParamValue(curTiling));
    diffCount++;
  }

  for (const bn of base.nodes) {
    const gn = byId.get(bn.id)!;
    const def = getDef(bn.type);
    const keys: string[] = [
      ...def.params.map((p) => p.key),
      ...def.inputs
        .filter((s) => s.type !== "v" && !Object.prototype.hasOwnProperty.call(gn.in ?? {}, s.name))
        .map((s) => s.name),
    ];
    for (const key of keys) {
      const baseVal = effectiveParamValue(bn, def, key);
      const curVal = effectiveParamValue(gn, def, key);
      if (curVal === undefined || paramValuesEqual(curVal, baseVal)) continue;
      params.set(`${bn.id}.${key}`, serializeParamValue(curVal));
      diffCount++;
    }
  }

  const encodedId = encodeLabId(graph.id);
  const qs = params.toString();
  return {
    ok: true,
    hash: qs ? `#${encodedId}?${qs}` : `#${encodedId}`,
    diffCount,
  };
}

/**
 * Удаляет устаревшие query-ключи ссылки (`mat`, `material`, `part`, `p.*`, `m.*`),
 * оставляя служебные параметры студии (`freeze`, `t` и др.), чтобы старая query-ссылка
 * не конфликтовала с актуальным состоянием при очистке hash.
 */
export function stripLinkQueryParams(search: string): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  if (!raw) return "";
  const src = new URLSearchParams(raw);
  const kept = new URLSearchParams();
  for (const [k, v] of src) {
    if (k === "mat" || k === "material" || k === "part" || k.startsWith("p.") || k.startsWith("m.")) continue;
    kept.append(k, v);
  }
  const out = kept.toString();
  return out ? `?${out}` : "";
}

/* ================= Слой 2B: адаптер набора соответствия part-link-v1 (LABS-002) ================= */

export type PartFieldSpec =
  | { key: string; kind: "enum"; options: readonly string[] }
  | { key: string; kind: "num-select"; choices: (ctx: Record<string, string | number | boolean>) => readonly number[] }
  | {
      key: string;
      kind: "number";
      min: number;
      max: number;
      step?: number;
    }
  | { key: string; kind: "boolean" };

export interface PartSlotSpec {
  name: string;
  materials: readonly string[];
}

export interface PartLinkSpec {
  id: string;
  defaults: Record<string, string | number | boolean>;
  fields: readonly PartFieldSpec[];
  slots: readonly PartSlotSpec[];
}

export interface PartLinkResolution {
  partId: string;
  values: Record<string, Record<string, string | number | boolean>>;
  slots: Record<string, Record<string, string>>;
}

export function resolvePartLink(
  hash: string,
  search: string,
  catalog: Readonly<Record<string, PartLinkSpec>>,
): PartLinkResolution | null {
  const parsed = parseLabLinkSyntax(hash, search, ["part"]);
  if (!parsed) return null;
  if (!Object.prototype.hasOwnProperty.call(catalog, parsed.id)) return null;
  const part = catalog[parsed.id];

  const paramRaw = new Map<string, string>();
  const explicitSlotRaw = new Map<string, string>();
  const flatSlotRaw = new Map<string, string>();
  let legacyMaterialRaw: string | undefined;

  const slotNames = new Set(part.slots.map((s) => s.name));

  for (const [k, v] of parsed.entries) {
    if (v === "" || isUnsafeKey(k)) continue;
    if (parsed.mode === "query") {
      if (k.startsWith("p.")) {
        const pk = k.slice(2);
        if (pk && !isUnsafeKey(pk)) paramRaw.set(pk, v);
      } else if (k.startsWith("m.")) {
        const sk = k.slice(2);
        if (sk && !isUnsafeKey(sk)) explicitSlotRaw.set(sk, v);
      }
      continue;
    }

    // Режим hash (ST-01 / ST-06 / URL-STATE)
    if (k.startsWith("p.")) continue;
    if (k.startsWith("m_") || k.startsWith("m.")) {
      const sk = k.slice(2);
      if (sk && !isUnsafeKey(sk)) explicitSlotRaw.set(sk, v);
      continue;
    }
    if (k === "material") {
      legacyMaterialRaw = v;
      continue;
    }
    if (slotNames.has(k)) {
      flatSlotRaw.set(k, v);
      continue;
    }
    paramRaw.set(k, v);
  }

  const currentCtx: Record<string, string | number | boolean> = { ...part.defaults };
  const resolvedPartValues: Record<string, string | number | boolean> = {};

  for (const field of part.fields) {
    const raw = paramRaw.get(field.key);
    if (raw === undefined) continue;
    if (field.kind === "enum") {
      if (field.options.includes(raw)) {
        currentCtx[field.key] = raw;
        resolvedPartValues[field.key] = raw;
      }
    } else if (field.kind === "num-select") {
      const n = parseStrictFinite(raw);
      if (n === null) continue;
      const choices = field.choices(currentCtx);
      if (!choices.length) continue;
      let best = choices[0];
      let bestDist = Math.abs(n - best);
      for (let i = 1; i < choices.length; i++) {
        const dist = Math.abs(n - choices[i]);
        if (dist < bestDist) {
          best = choices[i];
          bestDist = dist;
        }
      }
      currentCtx[field.key] = best;
      resolvedPartValues[field.key] = best;
    } else if (field.kind === "number") {
      const n = parseStrictFinite(raw);
      if (n === null) continue;
      let val = clamp(n, field.min, field.max);
      if (field.step && field.step > 0) {
        val = clamp(field.min + Math.round((val - field.min) / field.step) * field.step, field.min, field.max);
      }
      currentCtx[field.key] = val;
      resolvedPartValues[field.key] = val;
    } else if (field.kind === "boolean") {
      if (raw === "true" || raw === "1") {
        currentCtx[field.key] = true;
        resolvedPartValues[field.key] = true;
      } else if (raw === "false" || raw === "0") {
        currentCtx[field.key] = false;
        resolvedPartValues[field.key] = false;
      }
    }
  }

  const resolvedSlots: Record<string, string> = {};
  for (const slot of part.slots) {
    let candidate: string | undefined;
    if (explicitSlotRaw.has(slot.name)) {
      // Явный слот имеет наивысший приоритет; если он невалиден, менее приоритетный алиас не подставляется
      candidate = explicitSlotRaw.get(slot.name);
    } else if (flatSlotRaw.has(slot.name)) {
      candidate = flatSlotRaw.get(slot.name);
    } else if (part.slots.length === 1 && legacyMaterialRaw !== undefined) {
      candidate = legacyMaterialRaw;
    }
    if (candidate !== undefined && !isUnsafeKey(candidate) && slot.materials.includes(candidate)) {
      resolvedSlots[slot.name] = candidate;
    }
  }

  return {
    partId: part.id,
    values: Object.keys(resolvedPartValues).length > 0 ? { [part.id]: resolvedPartValues } : {},
    slots: Object.keys(resolvedSlots).length > 0 ? { [part.id]: resolvedSlots } : {},
  };
}
