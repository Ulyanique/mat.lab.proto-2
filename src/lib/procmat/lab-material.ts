import { validateGraph } from "./compiler";
import { matgenToProcmat } from "./convert";
import { partsToProcmat, type PartsMaterialDef } from "./convert-parts";
import { normalizeDensityKgM3, upgradeGraphDensity } from "./density";
import { analyzeOutput, num } from "./graph";
import type { AppearanceMapMeans } from "./map-package";
import type { MaterialGraph, NodeData, ParamValue } from "./types";

/**
 * Общий формат обмена материалами LABS `lab.material/1` (MT-10 … MT-15, LABS-003, LABS-011).
 *
 * Двухуровневая модель (MATERIAL-CONFORMANCE.md):
 * 1. `parseLabMaterialEnvelope` — строгая проверка оболочки, бюджетов (500 КБ UTF-8, глубина 48,
 *    50 000 значений, без __proto__/prototype/constructor и Infinity) и всех ограничений общей
 *    JSON Schema `standards/schemas/lab-material.schema.json` (совпадает с `archive4` 40/40).
 * 2. `importLabMaterial` — адаптация оболочки в исполняемый граф `procmat/1` с проверкой
 *    непротиворечивости родного документа и переносимых секций и явным списком потерь (`losses`).
 *    Для родного диалекта `procmat/graph` требует валидный граф `procmat/1` без подмены на плоский PBR.
 */

export const LAB_MATERIAL_SCHEMA = "lab.material/1" as const;
export const PROCMAT_DIALECT = "procmat/graph" as const;
export const SHARED_PARTS_DIALECT = "parts-lab/material" as const;
export const CANONICAL_DIALECTS = [
  "parts-lab.proto-4/material",
  "parts-lab.proto-3/material",
  "matgen/graph",
  "procmat/graph",
] as const;

export type CanonicalLabDialect = (typeof CANONICAL_DIALECTS)[number];
export type SupportedLabDialect = CanonicalLabDialect | typeof SHARED_PARTS_DIALECT;

export const LAB_MATERIAL_LIMITS = {
  bytes: 500_000,
  depth: 48,
  items: 50_000,
} as const;

export interface LabMaterialAppearance {
  baseColor: string;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  iridescence?: number;
  iridescenceIOR?: number;
  iridescenceThicknessNm?: [number, number];
}

export interface LabMaterialPackage {
  schema: typeof LAB_MATERIAL_SCHEMA;
  id: string;
  name: string;
  source: {
    project: string;
    revision?: string;
  };
  appearance?: LabMaterialAppearance;
  engineering?: {
    densityKgM3: number;
  };
  native?: {
    dialect: SupportedLabDialect;
    version: 1;
    document: Record<string, unknown>;
  };
}

export type EnvelopeParseResult = { ok: true; pkg: LabMaterialPackage } | { ok: false; error: string };

export type ImportLabMaterialMode = "native-procmat" | "converted-matgen" | "converted-parts" | "portable-appearance";

export type ImportLabMaterialResult =
  | {
      ok: true;
      id: string;
      graph: MaterialGraph;
      pkg: LabMaterialPackage;
      mode: ImportLabMaterialMode;
      losses: string[];
    }
  | { ok: false; error: string };

export interface ExportLabMaterialResult {
  pkg: LabMaterialPackage;
  losses: string[];
}

const ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const SHA_RE = /^[0-9a-f]{40}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const TOP_KEYS = new Set(["schema", "id", "name", "source", "appearance", "engineering", "native"]);
const SOURCE_KEYS = new Set(["project", "revision"]);
const APPEARANCE_KEYS = new Set([
  "baseColor",
  "metalness",
  "roughness",
  "clearcoat",
  "clearcoatRoughness",
  "sheen",
  "iridescence",
  "iridescenceIOR",
  "iridescenceThicknessNm",
]);
const ENGINEERING_KEYS = new Set(["densityKgM3"]);
const NATIVE_KEYS = new Set(["dialect", "version", "document"]);
const MICRO_KEYS = new Set(["scale", "bump", "rough", "mottle", "mottleAmp", "tint"]);
const NATIVE_P4_KEYS = new Set([
  "name",
  "family",
  "color",
  "metalness",
  "roughness",
  "density",
  "micro",
  "cover",
  "clearcoat",
  "clearcoatRoughness",
  "sheen",
  "iridescence",
  "iridescenceIOR",
  "iridescenceThickness",
]);
const NATIVE_P3_KEYS = new Set([
  "name",
  "color",
  "metalness",
  "roughness",
  "density",
  "micro",
  "cover",
  "clearcoat",
  "clearcoatRoughness",
  "iridescence",
  "iridescenceIOR",
  "iridescenceThickness",
  "uv",
]);

const hasOwn = (obj: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(obj, key);
const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const codePointLength = (s: string) => [...s].length;
const isRangeNumber = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isBoundedString = (v: unknown, min: number, max: number): v is string => {
  if (typeof v !== "string") return false;
  const len = codePointLength(v);
  return len >= min && len <= max;
};
const isHexColor = (v: unknown): v is string => typeof v === "string" && HEX_RE.test(v);
const isFilmTuple = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && isRangeNumber(v[0], 0, 10_000) && isRangeNumber(v[1], 0, 10_000);
const onlyAllowedKeys = (obj: Record<string, unknown>, allowed: ReadonlySet<string>) =>
  Object.keys(obj).every((k) => allowed.has(k));
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function checkBoundedStructure(value: unknown): string | null {
  let items = 0;
  const visit = (v: unknown, depth: number): string | null => {
    if (++items > LAB_MATERIAL_LIMITS.items || depth > LAB_MATERIAL_LIMITS.depth)
      return "превышен лимит глубины или числа элементов";
    if (typeof v === "number" && !Number.isFinite(v)) return "нечисловое значение";
    if (!v || typeof v !== "object") return null;
    for (const [key, child] of Object.entries(v)) {
      if (key === "__proto__" || key === "prototype" || key === "constructor") return `недопустимый ключ ${key}`;
      const err = visit(child, depth + 1);
      if (err) return err;
    }
    return null;
  };
  return visit(value, 0);
}

function validateMicroObject(v: unknown): string | null {
  if (!isPlainObject(v) || !onlyAllowedKeys(v, MICRO_KEYS)) return "некорректное поле micro";
  if (
    !isRangeNumber(v.scale, 0, 10_000) ||
    !isRangeNumber(v.bump, 0, 10) ||
    !isRangeNumber(v.rough, 0, 1) ||
    !isRangeNumber(v.mottle, 0, 10_000) ||
    !isRangeNumber(v.mottleAmp, 0, 1)
  )
    return "некорректные параметры micro";
  if (hasOwn(v, "tint") && !isRangeNumber(v.tint, 0, 1)) return "некорректное поле micro.tint";
  return null;
}

function validatePartsNativeDoc(doc: unknown, variant: "proto4" | "proto3"): string | null {
  const allowed = variant === "proto4" ? NATIVE_P4_KEYS : NATIVE_P3_KEYS;
  if (!isPlainObject(doc) || !onlyAllowedKeys(doc, allowed)) return "некорректный native.document";
  if (
    !isBoundedString(doc.name, 1, 200) ||
    !isHexColor(doc.color) ||
    !isRangeNumber(doc.metalness, 0, 1) ||
    !isRangeNumber(doc.roughness, 0, 1) ||
    !isRangeNumber(doc.density, 0.001, 100_000)
  )
    return "некорректные обязательные поля native.document";
  if (variant === "proto4" && hasOwn(doc, "family") && !isBoundedString(doc.family, 1, 200))
    return "некорректное поле native.document.family";
  if (hasOwn(doc, "micro")) {
    if (variant === "proto4" && (doc.micro === "fine" || doc.micro === "turned" || doc.micro === "none")) {
      // Строковый пресет micro допустим в parts-lab.proto-4/material
    } else {
      const microErr = validateMicroObject(doc.micro);
      if (microErr) return microErr;
    }
  }
  for (const key of ["cover", "clearcoat", "clearcoatRoughness", "iridescence"] as const) {
    if (hasOwn(doc, key) && !isRangeNumber(doc[key], 0, 1)) return `некорректное поле native.document.${key}`;
  }
  if (variant === "proto4" && hasOwn(doc, "sheen") && !isRangeNumber(doc.sheen, 0, 1))
    return "некорректное поле native.document.sheen";
  if (hasOwn(doc, "iridescenceIOR") && !isRangeNumber(doc.iridescenceIOR, 1, 3))
    return "некорректное поле native.document.iridescenceIOR";
  if (hasOwn(doc, "iridescenceThickness") && !isFilmTuple(doc.iridescenceThickness))
    return "некорректное поле native.document.iridescenceThickness";
  if (variant === "proto3" && hasOwn(doc, "uv") && doc.uv !== "turned" && doc.uv !== "iso")
    return "некорректное поле native.document.uv";
  return null;
}

/** Проверка оболочки `lab.material/1` (соответствует этапу `archive4` общего набора `material-v1`). */
export function parseLabMaterialEnvelope(
  text: string,
  options?: { allowSharedPartsDialect?: boolean },
): EnvelopeParseResult {
  const fail = (msg: string): EnvelopeParseResult => ({ ok: false, error: `lab.material/1: ${msg}` });
  if (new TextEncoder().encode(text).length > LAB_MATERIAL_LIMITS.bytes) return fail("файл превышает лимит 500 КБ");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("некорректный JSON");
  }
  const structErr = checkBoundedStructure(raw);
  if (structErr) return fail(structErr);
  if (!isPlainObject(raw) || !onlyAllowedKeys(raw, TOP_KEYS))
    return fail("неизвестные или некорректные поля верхнего уровня");
  if (raw.schema !== LAB_MATERIAL_SCHEMA) return fail("ожидается схема lab.material/1");
  if (typeof raw.id !== "string" || !ID_RE.test(raw.id)) return fail("некорректный id");
  if (!isBoundedString(raw.name, 1, 200)) return fail("некорректное поле name");
  if (
    !isPlainObject(raw.source) ||
    !onlyAllowedKeys(raw.source, SOURCE_KEYS) ||
    !isBoundedString(raw.source.project, 1, 200)
  )
    return fail("некорректное поле source");
  if (hasOwn(raw.source, "revision") && (typeof raw.source.revision !== "string" || !SHA_RE.test(raw.source.revision)))
    return fail("некорректный SHA ревизии в source.revision");

  const hasAppearance = hasOwn(raw, "appearance");
  const hasEngineering = hasOwn(raw, "engineering");
  const hasNative = hasOwn(raw, "native");
  if (!hasAppearance && !hasNative) return fail("нужна секция appearance или native");

  let appearance: LabMaterialAppearance | undefined;
  if (hasAppearance) {
    const a = raw.appearance;
    if (!isPlainObject(a) || !onlyAllowedKeys(a, APPEARANCE_KEYS)) return fail("некорректная секция appearance");
    if (!isHexColor(a.baseColor) || !isRangeNumber(a.metalness, 0, 1) || !isRangeNumber(a.roughness, 0, 1))
      return fail("некорректные обязательные поля appearance");
    for (const k of ["clearcoat", "clearcoatRoughness", "sheen", "iridescence"] as const) {
      if (hasOwn(a, k) && !isRangeNumber(a[k], 0, 1)) return fail(`некорректное поле appearance.${k}`);
    }
    if (hasOwn(a, "iridescenceIOR") && !isRangeNumber(a.iridescenceIOR, 1, 3))
      return fail("некорректное поле appearance.iridescenceIOR");
    if (hasOwn(a, "iridescenceThicknessNm")) {
      if (!isFilmTuple(a.iridescenceThicknessNm)) return fail("некорректное поле appearance.iridescenceThicknessNm");
      if (a.iridescenceThicknessNm[0] > a.iridescenceThicknessNm[1])
        return fail("диапазон плёнки iridescenceThicknessNm задан в обратном порядке");
    }
    appearance = a as unknown as LabMaterialAppearance;
  }

  let engineering: { densityKgM3: number } | undefined;
  if (hasEngineering) {
    const e = raw.engineering;
    if (!isPlainObject(e) || !onlyAllowedKeys(e, ENGINEERING_KEYS) || !isRangeNumber(e.densityKgM3, 0.001, 100_000))
      return fail("некорректная секция engineering");
    engineering = { densityKgM3: e.densityKgM3 };
  }

  let native: LabMaterialPackage["native"] | undefined;
  if (hasNative) {
    const n = raw.native;
    if (!isPlainObject(n) || !onlyAllowedKeys(n, NATIVE_KEYS)) return fail("некорректная секция native");
    const allowedDialects = new Set<string>(CANONICAL_DIALECTS);
    if (options?.allowSharedPartsDialect) allowedDialects.add(SHARED_PARTS_DIALECT);
    if (typeof n.dialect !== "string" || !allowedDialects.has(n.dialect))
      return fail("неизвестный диалект native.dialect");
    if (n.version !== 1 || !isPlainObject(n.document))
      return fail("некорректные поля native.version или native.document");
    const dialect = n.dialect as SupportedLabDialect;
    if (dialect === "parts-lab.proto-4/material") {
      if (!appearance || !engineering)
        return fail("диалект parts-lab.proto-4/material требует секции appearance и engineering");
      const docErr = validatePartsNativeDoc(n.document, "proto4");
      if (docErr) return fail(docErr);
    } else if (dialect === "parts-lab.proto-3/material" || dialect === SHARED_PARTS_DIALECT) {
      if (!appearance || !engineering) return fail(`диалект ${dialect} требует секции appearance и engineering`);
      const docErr = validatePartsNativeDoc(n.document, "proto3");
      if (docErr) return fail(docErr);
    }
    native = { dialect, version: 1, document: n.document };
  }

  return {
    ok: true,
    pkg: {
      schema: LAB_MATERIAL_SCHEMA,
      id: raw.id,
      name: raw.name,
      source: {
        project: raw.source.project,
        ...(typeof raw.source.revision === "string" ? { revision: raw.source.revision } : {}),
      },
      ...(appearance ? { appearance } : {}),
      ...(engineering ? { engineering } : {}),
      ...(native ? { native } : {}),
    },
  };
}

function checkPartsConsistency(pkg: LabMaterialPackage, nd: Record<string, unknown>): string | null {
  const a = pkg.appearance!;
  const e = pkg.engineering!;
  if (nd.name !== pkg.name) return "name и native.document.name различаются";
  if (!near(e.densityKgM3, nd.density as number)) return "плотность в engineering и native.document различается";
  if (a.baseColor.toLowerCase() !== String(nd.color).toLowerCase())
    return "appearance.baseColor и native.document.color различаются";
  if (!near(a.metalness, nd.metalness as number)) return "appearance.metalness и native.document различаются";
  if (!near(a.roughness, nd.roughness as number)) return "appearance.roughness и native.document различаются";
  for (const key of ["clearcoat", "clearcoatRoughness", "sheen", "iridescence", "iridescenceIOR"] as const) {
    const pv = a[key];
    const nv = hasOwn(nd, key) ? (nd[key] as number) : undefined;
    if ((pv === undefined) !== (nv === undefined) || (pv !== undefined && !near(pv, nv!)))
      return `appearance.${key} и native.document различаются`;
  }
  const pf = a.iridescenceThicknessNm;
  const nf = hasOwn(nd, "iridescenceThickness") ? (nd.iridescenceThickness as [number, number]) : undefined;
  if ((pf === undefined) !== (nf === undefined)) return "iridescenceThicknessNm и native.document различаются";
  if (pf && nf && (!near(pf[0], nf[0]) || !near(pf[1], nf[1]) || nf[0] > nf[1]))
    return "iridescenceThicknessNm и native.document различаются";
  return null;
}

function buildPortableProcmatGraph(
  id: string,
  name: string,
  appearance: LabMaterialAppearance,
  densityKgM3: number | undefined,
  losses: string[],
): MaterialGraph {
  const params: Record<string, ParamValue> = {
    baseColor: appearance.baseColor.toLowerCase(),
    roughness: appearance.roughness,
    metalness: appearance.metalness,
    ior: 1.5,
    specularIntensity: 1,
    clearcoat: appearance.clearcoat ?? 0,
    clearcoatRoughness: appearance.clearcoatRoughness ?? 0.05,
    sheen: appearance.sheen ?? 0,
    iridescence: appearance.iridescence ?? 0,
    iridescenceIOR: clamp(appearance.iridescenceIOR ?? 1.3, 1, 2.5),
    iridMin: clamp(appearance.iridescenceThicknessNm?.[0] ?? 100, 0, 1200),
    iridMax: clamp(appearance.iridescenceThicknessNm?.[1] ?? 400, 0, 1200),
    density: densityKgM3 !== undefined ? Math.min(densityKgM3, 25_000) : 0,
  };
  if (appearance.iridescenceIOR !== undefined && appearance.iridescenceIOR > 2.5)
    losses.push(`iridescenceIOR=${appearance.iridescenceIOR} обрезан до 2.5`);
  if (appearance.iridescenceThicknessNm && appearance.iridescenceThicknessNm[1] > 1200)
    losses.push(`iridescenceThicknessNm[1]=${appearance.iridescenceThicknessNm[1]} нм обрезан до 1200 нм`);
  if (densityKgM3 !== undefined && densityKgM3 > 25_000)
    losses.push(`densityKgM3=${densityKgM3} обрезана до 25000 кг/м³`);
  if (densityKgM3 === undefined) losses.push("нет engineering.densityKgM3 — плотность не задана");
  const out: NodeData = {
    id: "out",
    type: "output",
    pos: [360, 220],
    params,
    in: {},
  };
  return {
    schema: "procmat/1",
    id,
    name,
    category: "Обмен (LABS)",
    tags: ["labs", "exchange"],
    tiling: 1,
    nodes: [out],
  };
}

/** Полный импорт пакета `lab.material/1` в исполняемый граф `procmat/1` студии. */
export function importLabMaterial(
  text: string,
  options?: { allowSharedPartsDialect?: boolean },
): ImportLabMaterialResult {
  const env = parseLabMaterialEnvelope(text, {
    allowSharedPartsDialect: options?.allowSharedPartsDialect ?? true,
  });
  if (!env.ok) return env;
  const { pkg } = env;
  const fail = (msg: string): ImportLabMaterialResult => ({ ok: false, error: `lab.material/1: ${msg}` });
  const { native, appearance, engineering } = pkg;

  if (native?.dialect === PROCMAT_DIALECT) {
    const rawDoc = native.document as unknown as MaterialGraph;
    if (!rawDoc || rawDoc.schema !== "procmat/1") return fail("native.document не соответствует схеме procmat/1");
    const errs = validateGraph(rawDoc);
    if (errs.length) return fail(`некорректный граф procmat/1 (${errs[0]})`);
    if (typeof rawDoc.id === "string" && rawDoc.id !== pkg.id) return fail("id оболочки и графа procmat/1 различаются");
    if (typeof rawDoc.name === "string" && rawDoc.name !== pkg.name)
      return fail("name оболочки и графа procmat/1 различаются");
    const { graph: normalized } = upgradeGraphDensity({
      ...rawDoc,
      id: pkg.id,
      name: pkg.name,
      category: typeof rawDoc.category === "string" && rawDoc.category ? rawDoc.category : "Обмен (LABS)",
    });
    const graphDensity = num(analyzeOutput(normalized).params.density, 0);
    if (engineering) {
      if (!near(engineering.densityKgM3, graphDensity))
        return fail("плотность в engineering.densityKgM3 и графе procmat/1 различается");
    } else if (graphDensity > 0) {
      return fail("в графе procmat/1 задана плотность, а секция engineering отсутствует");
    }
    return {
      ok: true,
      id: pkg.id,
      graph: normalized,
      pkg,
      mode: "native-procmat",
      losses: [],
    };
  }

  if (
    native?.dialect === "parts-lab.proto-4/material" ||
    native?.dialect === "parts-lab.proto-3/material" ||
    native?.dialect === SHARED_PARTS_DIALECT
  ) {
    const conflict = checkPartsConsistency(pkg, native.document);
    if (conflict) return fail(conflict);
    const nd = native.document;
    const losses: string[] = [];
    if (hasOwn(nd, "family")) losses.push("family не переносится в procmat/1");
    if (hasOwn(nd, "cover")) losses.push("cover (укрывистость покрытия) не переносится в procmat/1");
    if (hasOwn(nd, "uv")) losses.push(`uv="${String(nd.uv)}" не переносится в procmat/1`);

    let micro: PartsMaterialDef["micro"] | undefined;
    if (typeof nd.micro === "string") {
      if (nd.micro === "fine") {
        micro = { scale: 28, bump: 0.003, rough: 0.06 };
        losses.push('micro="fine" перенесён приближённо');
      } else if (nd.micro === "turned") {
        micro = { scale: 28, bump: 0.004, rough: 0.08, turned: 24 };
        losses.push('micro="turned" перенесён приближённо');
      }
    } else if (isPlainObject(nd.micro)) {
      if (hasOwn(nd.micro, "tint")) losses.push("micro.tint не переносится в procmat/1");
      micro = {
        scale: nd.micro.scale as number,
        bump: nd.micro.bump as number,
        rough: nd.micro.rough as number,
        mottle: nd.micro.mottle as number,
        mottleAmp: nd.micro.mottleAmp as number,
      };
    }

    if (!micro) {
      const graph = buildPortableProcmatGraph(pkg.id, pkg.name, appearance!, engineering!.densityKgM3, losses);
      return {
        ok: true,
        id: pkg.id,
        graph,
        pkg,
        mode: "converted-parts",
        losses,
      };
    }

    const converted = partsToProcmat(pkg.id, {
      name: pkg.name,
      color: nd.color as string,
      metalness: nd.metalness as number,
      roughness: nd.roughness as number,
      density: Math.min(engineering!.densityKgM3, 25_000),
      clearcoat: nd.clearcoat as number | undefined,
      clearcoatRoughness: nd.clearcoatRoughness as number | undefined,
      sheen: nd.sheen as number | undefined,
      iridescence: nd.iridescence as number | undefined,
      iridescenceIOR: nd.iridescenceIOR as number | undefined,
      iridescenceThickness: nd.iridescenceThickness as [number, number] | undefined,
      micro,
    });
    if (!converted.graph || converted.errors.length)
      return fail(converted.errors[0] ?? "не удалось сконвертировать материал parts.lab");
    const graph: MaterialGraph = {
      ...converted.graph,
      id: pkg.id,
      name: pkg.name,
    };
    const out = graph.nodes.find((n) => n.type === "output")!;
    if (Array.isArray(nd.iridescenceThickness)) {
      out.params = {
        ...out.params,
        iridMin: clamp(nd.iridescenceThickness[0], 0, 1200),
        iridMax: clamp(nd.iridescenceThickness[1], 0, 1200),
      };
      if (nd.iridescenceThickness[1] > 1200)
        losses.push(`iridescenceThickness[1]=${nd.iridescenceThickness[1]} нм обрезан до 1200 нм`);
    }
    if (typeof nd.iridescenceIOR === "number" && nd.iridescenceIOR > 2.5)
      losses.push(`iridescenceIOR=${nd.iridescenceIOR} обрезан до 2.5`);
    if (engineering!.densityKgM3 > 25_000)
      losses.push(`densityKgM3=${engineering!.densityKgM3} обрезана до 25000 кг/м³`);
    losses.push(...converted.warnings);
    return {
      ok: true,
      id: pkg.id,
      graph,
      pkg,
      mode: "converted-parts",
      losses,
    };
  }

  if (native?.dialect === "matgen/graph") {
    const converted = matgenToProcmat(native.document);
    if (converted.graph && converted.errors.length === 0 && validateGraph(converted.graph).length === 0) {
      const graph: MaterialGraph = {
        ...converted.graph,
        id: pkg.id,
        name: pkg.name,
      };
      if (engineering) {
        const out = graph.nodes.find((n) => n.type === "output")!;
        out.params = { ...out.params, density: Math.min(engineering.densityKgM3, 25_000) };
      }
      const losses = [...converted.warnings];
      if (!engineering) losses.push("нет engineering.densityKgM3 — плотность не задана");
      return {
        ok: true,
        id: pkg.id,
        graph,
        pkg,
        mode: "converted-matgen",
        losses,
      };
    }
    if (!appearance) return fail("граф matgen/graph не удалось сконвертировать, а секция appearance отсутствует");
    const losses = ["граф matgen/graph не сконвертирован — применён переносимый appearance"];
    const graph = buildPortableProcmatGraph(pkg.id, pkg.name, appearance, engineering?.densityKgM3, losses);
    return {
      ok: true,
      id: pkg.id,
      graph,
      pkg,
      mode: "portable-appearance",
      losses,
    };
  }

  if (!appearance) return fail("отсутствует переносимая секция appearance");
  const losses: string[] = [];
  const graph = buildPortableProcmatGraph(pkg.id, pkg.name, appearance, engineering?.densityKgM3, losses);
  return {
    ok: true,
    id: pkg.id,
    graph,
    pkg,
    mode: "portable-appearance",
    losses,
  };
}

/** Приведение произвольного id графа к допустимому шаблону `lab.material/1`. */
export function sanitizeLabMaterialId(rawId: string): string {
  if (ID_RE.test(rawId)) return rawId;
  const cleaned = rawId.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^[^a-zA-Z0-9]+/, "");
  const candidate = (cleaned || "material").slice(0, 128);
  return ID_RE.test(candidate) ? candidate : "material";
}

/** Экспорт графа `procmat/1` в общий конверт `lab.material/1` с переносимыми секциями и родным графом. */
export function toLabMaterial(
  graph: MaterialGraph,
  options?: {
    mapMeans?: AppearanceMapMeans;
    project?: string;
    revision?: string;
  },
): ExportLabMaterialResult {
  const errs = validateGraph(graph);
  if (errs.length) throw new Error(errs[0]);
  const { graph: normalized } = upgradeGraphDensity(graph);
  const id = sanitizeLabMaterialId(normalized.id);
  const name = (normalized.name?.trim() || id).slice(0, 200);

  const cleanDoc: MaterialGraph & { exchangeAppearance?: unknown } = JSON.parse(
    JSON.stringify({ ...normalized, id, name }),
  );
  delete cleanDoc.exchangeAppearance;

  const { params, connected } = analyzeOutput(cleanDoc);
  const losses: string[] = [];
  const mapMeans = options?.mapMeans;

  const baseColor = connected.has("baseColor")
    ? (mapMeans?.baseColor ?? "#808080").toLowerCase()
    : isHexColor(params.baseColor)
      ? params.baseColor.toLowerCase()
      : "#808080";
  const roughness = connected.has("roughness")
    ? clamp(mapMeans?.roughness ?? 0.5, 0, 1)
    : clamp(num(params.roughness, 0.5), 0, 1);
  const metalness = connected.has("metalness")
    ? clamp(mapMeans?.metalness ?? 0, 0, 1)
    : clamp(num(params.metalness, 0), 0, 1);

  if (connected.has("baseColor") || connected.has("roughness") || connected.has("metalness")) {
    losses.push("процедурные карты цвета/шероховатости/металличности в appearance сведены к линейным средним");
  }
  if (connected.has("height") || connected.has("ao")) {
    losses.push("рельеф (height/normal) и AO не входят в переносимую секцию appearance");
  }
  if (connected.has("emission") && num(params.emissionStrength, 1) > 0) {
    losses.push("эмиссия не входит в переносимую секцию appearance");
  }
  if (connected.has("transmission") || num(params.transmission, 0) > 0) {
    losses.push("прозрачность (transmission) не входит в переносимую секцию appearance");
  }
  if (cleanDoc.fx?.sparks || cleanDoc.fx?.smoke) {
    losses.push("эффекты частиц lab.fx/1 (искры/дым) сохранены только в native procmat/graph");
  }

  const appearance: LabMaterialAppearance = {
    baseColor,
    metalness,
    roughness,
  };
  const clearcoatVal = connected.has("clearcoat")
    ? clamp(mapMeans?.clearcoat ?? 0, 0, 1)
    : clamp(num(params.clearcoat, 0), 0, 1);
  if (clearcoatVal > 0 || connected.has("clearcoat")) {
    appearance.clearcoat = clearcoatVal;
    appearance.clearcoatRoughness = clamp(num(params.clearcoatRoughness, 0.05), 0, 1);
  }
  const sheenVal = clamp(num(params.sheen, 0), 0, 1);
  if (sheenVal > 0) appearance.sheen = sheenVal;
  const iridVal = clamp(num(params.iridescence, 0), 0, 1);
  if (iridVal > 0) {
    appearance.iridescence = iridVal;
    appearance.iridescenceIOR = clamp(num(params.iridescenceIOR, 1.3), 1, 3);
    const lo = clamp(num(params.iridMin, 100), 0, 10_000);
    const hi = clamp(Math.max(lo, num(params.iridMax, 400)), 0, 10_000);
    appearance.iridescenceThicknessNm = [lo, hi];
  }

  const densityKgM3 = normalizeDensityKgM3(params.density).densityKgM3;
  if (densityKgM3 <= 0) {
    losses.push("плотность не задана (engineering опущен — масса детали не считается)");
  }

  const pkg: LabMaterialPackage = {
    schema: LAB_MATERIAL_SCHEMA,
    id,
    name,
    source: {
      project: options?.project ?? "mat.lab.proto-2",
      ...(options?.revision ? { revision: options.revision } : {}),
    },
    appearance,
    ...(densityKgM3 > 0 ? { engineering: { densityKgM3 } } : {}),
    native: {
      dialect: PROCMAT_DIALECT,
      version: 1,
      document: cleanDoc as unknown as Record<string, unknown>,
    },
  };

  const check = parseLabMaterialEnvelope(JSON.stringify(pkg));
  if (!check.ok) throw new Error(check.error);
  return { pkg: check.pkg, losses };
}
