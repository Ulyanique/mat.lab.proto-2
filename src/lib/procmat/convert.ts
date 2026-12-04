import { NODE_DEFS } from "./nodes";
import { RAMP_MAX } from "./nodes";
import type { MaterialGraph, NodeData, ParamValue } from "./types";

/**
 * Конвертер LABS: документ mat.lab.proto-1 (matgen) → граф procmat/1 (mat.lab.proto-2).
 *
 * Приоритет — структурная совместимость: конвертированный граф обязан проходить
 * validateGraph/compileGraph. Визуальные отличия фиксируются в warnings
 * (приближения: waves→fbm, rings→wood, levels vec3→скаляр и т.п.).
 * См. docs/proto-1-exchange.md и docs/labs.md (И-7).
 */

export interface ConvertResult {
  graph: MaterialGraph | null;
  warnings: string[];
  errors: string[];
}

interface MgLink {
  node: string;
  out?: string;
}
type MgValue = number | string | MgLink;
interface MgNode {
  id: string;
  type: string;
  x?: number;
  y?: number;
  params?: Record<string, unknown>;
  inputs?: Record<string, MgValue>;
}
interface MgDoc {
  schema?: string;
  id?: string;
  name?: string;
  category?: string;
  tags?: string[];
  tiling?: number;
  phys?: Record<string, unknown>;
  vary?: Record<string, unknown>;
  nodes?: MgNode[];
}

/* ---------- таблицы соответствия ---------- */

type SocketMap = Record<string, string>; // matgen socket → procmat socket
type OutMap = Record<string, string | null>; // matgen output → procmat output (null = не поддерживается)

interface NodeMap {
  type: string;
  in?: SocketMap;
  out?: OutMap;
  params?: SocketMap; // matgen param → procmat param
  drop?: string[]; // matgen params без аналога
  warn?: string;
}

const PROFILE_MAP: Record<string, { mode: string; warn?: string }> = {
  "0": { mode: "sine" },
  "1": { mode: "saw" },
  "2": { mode: "tri" },
  "3": { mode: "saw", warn: "профиль «Меандр» → saw (приближение)" },
  "4": { mode: "saw", warn: "профиль «Гребень» → saw (приближение)" },
};

const MIX_MODES: Record<string, string> = {
  "0": "mix",
  "1": "multiply",
  "2": "screen",
  "3": "overlay",
  "4": "add",
  "5": "sub",
  "6": "difference",
  "7": "darken",
  "8": "lighten",
  "9": "softlight",
};

/** matgen math.op (по индексу enum) → цель в procmat */
function mathOpTarget(op: number): { type: string; params?: Record<string, ParamValue>; warn?: string } {
  switch (op) {
    case 0:
      return { type: "math.op", params: { op: "add" } };
    case 1:
      return { type: "math.op", params: { op: "sub" } };
    case 2:
      return { type: "math.op", params: { op: "mul" } };
    case 3:
      return { type: "math.op", params: { op: "div" } };
    case 4:
      return { type: "math.op", params: { op: "pow" } };
    case 5:
      return { type: "math.op", params: { op: "min" } };
    case 6:
      return { type: "math.op", params: { op: "max" } };
    case 7:
      return { type: "math.threshold", params: { soft: 0.001 } }; // A > B
    case 8:
      return { type: "math.threshold", params: { soft: 0.001 } }; // A < B (+invert)
    case 9:
      return { type: "math.op", params: { op: "diff" } };
    case 10:
      return { type: "math.op", params: { op: "mul" }, warn: "fract(A·B) → A×B (приближение)" };
    case 11:
      return { type: "math.op", params: { op: "pow", b: 0.5 } }; // √A
    case 12:
      return { type: "math.op", params: { op: "div" }, warn: "dome(A/B) → A÷B (приближение)" };
    case 13:
      return { type: "math.invert" }; // 1 − A
    case 14:
      return { type: "math.wave", params: { shape: "sine" }, warn: "sin(A·B) → math.wave (приближение)" };
    default:
      return { type: "math.op", params: { op: "add" } };
  }
}

const NODE_MAP: Record<string, NodeMap> = {
  value: { type: "input.value", params: { value: "value" }, out: { value: "value" } },
  color: { type: "input.color", params: { color: "color" }, out: { color: "color" } },
  noise: {
    type: "noise.fbm",
    params: { scaleX: "scaleX", scaleY: "scaleY", octaves: "octaves", gain: "gain", mode: "type", seed: "seed" },
    drop: ["lacunarity"],
    out: { value: "value" },
  },
  voronoi: {
    type: "noise.cellular",
    params: { scaleX: "scaleX", scaleY: "scaleY", jitter: "jitter", metric: "metric", seed: "seed" },
    out: { f1: "dist", edge: "edge", cell: "id", color: null, facet: null },
  },
  waves: {
    type: "noise.fbm",
    params: { count: "octaves", gain: "gain", seed: "seed" },
    out: { value: "value" },
    warn: "waves → noise.fbm (приближение: сумма направленных волн → fBm)",
  },
  weave: {
    type: "pattern.weave",
    params: { n: "count", pattern: "weave", round: "roundness", seed: "seed" },
    out: { height: "height", top: "warp", thread: "tint", ao: "along" },
  },
  bricks: {
    type: "pattern.bricks",
    params: { cols: "cols", rows: "rows", mortar: "mortar", bevel: "bevel", stagger: "offset", seed: "seed" },
    drop: ["soft"],
    out: { mask: "mask", edge: "height", id: "id", color: null, uv: "local" },
  },
  scratches: {
    type: "noise.scratches",
    params: { density: "scale", length: "length", width: "width", angle: "angle", spread: "spread", seed: "seed" },
    out: { value: "value" },
  },
  grain: {
    type: "noise.grain",
    params: { res: "scale", seed: "seed" },
    out: { value: "value", color: null },
  },
  warp: {
    type: "warp.noise",
    params: { octaves: "octaves", strength: "amount", seed: "seed" },
    out: { uv: "uv" },
  },
  stripes: {
    type: "gradient.linear",
    out: { value: "value" },
  },
  rings: {
    type: "pattern.wood",
    out: { value: "ring", radius: null },
  },
  uvOffset: {
    type: "uv.transform",
    out: { uv: "uv" },
  },
  math: {
    type: "math.op",
    out: { value: "value" },
  },
  transform: {
    type: "uv.transform",
    params: { sx: "scaleX", sy: "scaleY", ox: "offX", oy: "offY", swap: "swap" },
    out: { uv: "uv" },
  },
  ramp: {
    type: "color.ramp",
    in: { t: "in" },
    params: { interp: "interp", stops: "ramp" },
    out: { color: "color" },
  },
  mix: {
    type: "color.mix",
    in: { a: "a", b: "b", fac: "fac" },
    params: { mode: "mode", clamp: "clamp" },
    out: { color: "color" },
  },
  levels: {
    type: "math.levels",
    in: { v: "in" },
    params: { inMin: "inLow", inMax: "inHigh", gamma: "gamma", outMin: "outLow", outMax: "outHigh", clamp: "clamp" },
    out: { out: "value" },
    warn: "levels (vec3) → math.levels (скаляр)",
  },
  colorAdjust: {
    type: "color.adjust",
    in: { color: "in" },
    params: { hue: "hue", sat: "sat", val: "val", contrast: "contrast" },
    out: { out: "color" },
  },
  invert: {
    type: "math.invert",
    in: { color: "in" },
    out: { out: "value" },
    warn: "invert (vec3) → math.invert (скаляр)",
  },
  combine: { type: "color.combine", in: { r: "r", g: "g", b: "b" }, out: { color: "color" } },
  separate: { type: "color.split", in: { color: "in" }, out: { r: "r", g: "g", b: "b" } },
};

/** enum-значения matgen (индекс) → enum-значения procmat */
const ENUMS: Record<string, Record<string, string>> = {
  "noise.mode": { "0": "fbm", "1": "ridged", "2": "billow" },
  "noise.mode#name": { fBm: "fbm", Ridged: "ridged", Billow: "billow" },
  "voronoi.metric": { "0": "euclid", "1": "manhattan", "2": "chebyshev" },
  "voronoi.metric#name": { Евклид: "euclid", Манхэттен: "manhattan", Чебышёв: "chebyshev" },
  "weave.pattern": { "0": "plain", "1": "twill" },
  "weave.pattern#name": { Полотно: "plain", "Саржа 2/2": "twill" },
  "ramp.interp": { "0": "linear", "1": "smooth", "2": "constant" },
  "ramp.interp#name": { Линейная: "linear", Плавная: "smooth", Ступени: "constant" },
};

const OUTPUT_IN: SocketMap = {
  color: "baseColor",
  roughness: "roughness",
  metalness: "metalness",
  height: "height",
  ao: "ao",
  emission: "emission",
  transmission: "transmission",
  thickness: "thickness",
};

/* ---------- утилиты ---------- */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function hex6(v: unknown): string | null {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null;
}

/** диапазон параметра/сокета из def procmat */
function rangeOf(type: string, key: string): { min?: number; max?: number; int?: boolean } {
  const def = NODE_DEFS[type];
  if (!def) return {};
  const p = def.params.find((x) => x.key === key);
  if (p) return { min: p.min, max: p.max, int: p.kind === "int" };
  const s = def.inputs.find((x) => x.name === key);
  if (s) return { min: s.min, max: s.max };
  return {};
}

function clampNum(type: string, key: string, v: unknown, warn: (s: string) => void): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
  const { min, max, int } = rangeOf(type, key);
  let r = n;
  if (min !== undefined && r < min) r = min;
  if (max !== undefined && r > max) r = max;
  if (int) r = Math.round(r);
  if (r !== n) warn(`${key}: ${n} → ${r} (диапазон приёмника)`);
  return r;
}

/** значение входа (число/hex) → значение сокета приёмника (matgen допускает число в цветовом сокете = серый уровень) */
function socketConst(
  targetType: string,
  socket: string,
  v: Exclude<MgValue, MgLink>,
  warn: (s: string) => void,
): ParamValue | undefined {
  const def = NODE_DEFS[targetType];
  const sdef = def?.inputs.find((s) => s.name === socket);
  const isColor = sdef?.type === "c";
  if (typeof v === "number") {
    if (isColor) {
      const g = Math.round(clamp(v, 0, 1) * 255);
      const h = g.toString(16).padStart(2, "0");
      return `#${h}${h}${h}`;
    }
    return clampNum(targetType, socket, v, warn);
  }
  if (typeof v === "string") {
    if (hex6(v)) return v.toLowerCase();
    const n = Number(v);
    if (Number.isFinite(n) && !isColor) return clampNum(targetType, socket, n, warn);
    warn(`${socket}: значение ${JSON.stringify(v)} не распознано`);
    return undefined;
  }
  return undefined;
}

/* ---------- основной конвертер ---------- */

export function matgenToProcmat(raw: unknown): ConvertResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const warn = (msg: string) => warnings.push(msg);

  const doc = raw as MgDoc | null;
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.nodes)) {
    return { graph: null, warnings, errors: ["не документ matgen: нет массива nodes"] };
  }

  const byId = new Map<string, MgNode>();
  for (const n of doc.nodes) {
    if (!n || typeof n.id !== "string" || typeof n.type !== "string") {
      errors.push("узел без id/type пропущен");
      continue;
    }
    if (byId.has(n.id)) {
      warn(`${n.id}: дубликат id в источнике, второй узел пропущен`);
      continue;
    }
    byId.set(n.id, n);
  }

  const out: NodeData[] = [];
  const linkDrop = new Set<string>(); // `${nodeId}.${socket}` — связь не поддержана (для отчёта)

  /** разрешить выход matgen-ноды в выход procmat-ноды (с учётом coords-цепочек) */
  const resolveOut = (srcId: string, matgenOut: string | undefined): { id: string; out: string } | null => {
    let id = srcId;
    let outName = matgenOut;
    // coords-ноды выпадают: идём к их источнику uv
    for (let guard = 0; guard < 32; guard++) {
      const src = byId.get(id);
      if (!src) return null;
      if (src.type !== "coords") break;
      const uvLink = src.inputs?.uv;
      if (!uvLink || typeof uvLink !== "object") return null; // источник — дефолтный UV
      id = uvLink.node;
      outName = uvLink.out;
    }
    const src = byId.get(id);
    if (!src) return null;
    if (src.type === "output") return null;
    if (src.type === "value") return { id, out: "value" };
    if (src.type === "color") return { id, out: "color" };
    const map = NODE_MAP[src.type];
    if (!map) {
      warn(`${src.type}: тип без аналога, связь отброшена`);
      return null;
    }
    const key = outName ?? firstOut(src.type);
    const target = map.out?.[key];
    if (target === undefined) {
      // неизвестное имя выхода → первый поддержанный выход
      const firstMapped = map.out ? Object.values(map.out).find((o) => o !== null) : undefined;
      return { id, out: firstMapped ?? firstOut(src.type) };
    }
    if (target === null) {
      warn(`${id}.${key}: выход без аналога в ${map.type}, связь отброшена`);
      return null;
    }
    return { id, out: target };
  };

  const firstOut = (mgType: string): string => {
    const defaults: Record<string, string> = {
      noise: "value",
      voronoi: "f1",
      waves: "value",
      stripes: "value",
      rings: "value",
      bricks: "mask",
      weave: "height",
      scratches: "value",
      grain: "value",
      warp: "uv",
      uvOffset: "uv",
      transform: "uv",
      ramp: "color",
      mix: "color",
      levels: "out",
      math: "value",
      colorAdjust: "out",
      invert: "out",
      combine: "color",
      separate: "r",
      value: "value",
      color: "color",
    };
    return defaults[mgType] ?? "value";
  };

  // Преобразование обычных нод (byId уже дедуплицирован; Map сохраняет порядок документа)
  for (const n of byId.values()) {
    if (n.type === "output") continue;
    if (n.type === "coords") continue; // выпадают, связи разрешаются через resolveOut

    const pos: [number, number] = [typeof n.x === "number" ? n.x : 0, typeof n.y === "number" ? n.y : 0];

    // --- stripes: выбор оси по freqX/freqY ---
    if (n.type === "stripes") {
      const p = n.params ?? {};
      const fx = Number(p.freqX ?? 8),
        fy = Number(p.freqY ?? 0);
      const prof = PROFILE_MAP[String(p.profile ?? 0)];
      if (prof?.warn) warn(`${n.id}: ${prof.warn}`);
      const axis = fy === 0 ? "x" : fx === 0 ? "y" : "x";
      if (axis === "x" && fy !== 0) warn(`${n.id}: stripes с freqX=${fx} и freqY=${fy} → только X (приближение)`);
      const freq = clamp(Math.round(Math.abs(axis === "x" ? fx : fy)), 1, 64);
      if (Math.abs(axis === "x" ? fx : fy) > 64) warn(`${n.id}: частота ${axis === "x" ? fx : fy} > 64 → 64`);
      const node: NodeData = {
        id: n.id,
        type: "gradient.linear",
        pos,
        params: {
          axis,
          mode: prof?.mode ?? "saw",
          freq,
          phase: clampNum("gradient.linear", "phase", p.phase ?? 0, () => {}),
        },
      };
      // вход offset (matgen) не поддержан
      if (n.inputs?.offset !== undefined && typeof n.inputs.offset === "object")
        warn(`${n.id}: связь на offset отброшена (нет аналога)`);
      out.push(node);
      continue;
    }

    // --- rings → pattern.wood ---
    if (n.type === "rings") {
      const p = n.params ?? {};
      warn(`${n.id}: rings → pattern.wood (приближение: центр/сжатие/профиль игнорируются)`);
      const node: NodeData = {
        id: n.id,
        type: "pattern.wood",
        pos,
        params: {
          rings: clampNum("pattern.wood", "rings", p.freq ?? 12, warn),
          warp: 1.2,
          bow: 2,
          shape: 2.5,
          seed: clamp(Math.round(Number(p.seed ?? 1)) || 1, 0, 9999),
        },
      };
      if (n.inputs?.offset !== undefined && typeof n.inputs.offset === "object")
        warn(`${n.id}: связь на offset отброшена`);
      out.push(node);
      continue;
    }

    // --- math: спец-операции ---
    if (n.type === "math") {
      const p = n.params ?? {};
      const op = Math.round(Number(p.op ?? 0));
      const t = mathOpTarget(op);
      if (t.warn) warn(`${n.id}: ${t.warn}`);
      const node: NodeData = { id: n.id, type: t.type, pos, params: { ...(t.params ?? {}) } };
      const a = n.inputs?.a,
        b = n.inputs?.b;
      const aLink = a && typeof a === "object" ? resolveOut(a.node, a.out) : null;
      const bConst = b && typeof b === "number" ? b : undefined;
      if (t.type === "math.threshold") {
        if (op === 8) {
          // A < B → invert(threshold)
          out.push({
            id: `${n.id}__t`,
            type: "math.threshold",
            pos,
            params: { edge: bConst !== undefined ? clamp(bConst, 0, 1) : 0.5, soft: 0.001 },
            in: aLink ? { in: `${aLink.id}.${aLink.out}` } : undefined,
          });
          node.type = "math.invert";
          node.in = { in: `${n.id}__t.value` };
          if (bConst === undefined) warn(`${n.id}: порог B — связь, использован 0.5`);
        } else {
          node.params = { edge: bConst !== undefined ? clamp(bConst, 0, 1) : 0.5, soft: 0.001 };
          if (bConst === undefined) warn(`${n.id}: порог B — связь, использован 0.5`);
          if (aLink) node.in = { in: `${aLink.id}.${aLink.out}` };
        }
      } else if (t.type === "math.invert") {
        if (aLink) node.in = { in: `${aLink.id}.${aLink.out}` };
        else node.params = {};
      } else if (t.type === "math.wave") {
        if (aLink) node.in = { in: `${aLink.id}.${aLink.out}` };
        node.params = { ...node.params, freq: clamp(Math.round(bConst ?? 4), 1, 128), phase: 0 };
        if (bConst === undefined) warn(`${n.id}: частота B — связь, использована 4`);
      } else {
        if (aLink) node.in = { ...(node.in ?? {}), a: `${aLink.id}.${aLink.out}` };
        else node.params = { ...node.params, a: clampNum(t.type, "a", a ?? 0.5, warn) };
        if (bConst !== undefined) node.params = { ...node.params, b: clampNum(t.type, "b", bConst, warn) };
        else if (b && typeof b === "object" && node.type === "math.op") {
          const bL = resolveOut(b.node, b.out);
          if (bL) node.in = { ...(node.in ?? {}), b: `${bL.id}.${bL.out}` };
        }
      }
      out.push(node);
      continue;
    }

    // --- uvOffset ---
    if (n.type === "uvOffset") {
      const p = n.params ?? {};
      const ax = Number(p.ax ?? 0),
        ay = Number(p.ay ?? 0.5),
        bias = Number(p.bias ?? 0);
      const v = n.inputs?.value;
      if (v === undefined || typeof v === "number") {
        const val = typeof v === "number" ? v : 0;
        const ox = clamp((val - bias) * ax, 0, 1),
          oy = clamp((val - bias) * ay, 0, 1);
        if ((val - bias) * ax < 0 || (val - bias) * ay < 0)
          warn(`${n.id}: отрицательный сдвиг uvOffset обрезан (offX/offY ≥ 0)`);
        out.push({
          id: n.id,
          type: "uv.transform",
          pos,
          params: { scaleX: 1, scaleY: 1, offX: ox, offY: oy, swap: false },
        });
      } else {
        warn(`${n.id}: uvOffset по связи → warp.by (приближение, bias игнорируется)`);
        const vl = resolveOut((v as MgLink).node, (v as MgLink).out);
        out.push({
          id: n.id,
          type: "warp.by",
          pos,
          params: { amount: clamp(Math.max(Math.abs(ax), Math.abs(ay)) / 2, 0, 1) },
          in: vl ? { x: `${vl.id}.${vl.out}` } : undefined,
        });
      }
      continue;
    }

    // --- обычное сопоставление ---
    const map = NODE_MAP[n.type];
    if (!map) {
      errors.push(`${n.id}: тип "${n.type}" без аналога — материал не конвертируется`);
      return { graph: null, warnings, errors };
    }
    if (map.warn) warn(`${n.id}: ${map.warn}`);

    const node: NodeData = { id: n.id, type: map.type, pos };
    const params: Record<string, ParamValue> = {};
    const ins: Record<string, string> = {};

    for (const [mk, tk] of Object.entries(map.params ?? {})) {
      let v = n.params?.[mk];
      // enum по имени (в материалах matgen enum-ы записаны именами)
      const base = `${n.type}.${mk}`;
      if (mk === "mode" && n.type === "noise") v = mapEnum(v, `${base}#name`, ENUMS["noise.mode"]);
      else if (mk === "metric" && n.type === "voronoi") v = mapEnum(v, `${base}#name`, ENUMS["voronoi.metric"]);
      else if (mk === "pattern" && n.type === "weave") v = mapEnum(v, `${base}#name`, ENUMS["weave.pattern"]);
      else if (mk === "interp" && n.type === "ramp") v = mapEnum(v, `${base}#name`, ENUMS["ramp.interp"]);
      else if (mk === "mode" && n.type === "mix") v = mapEnum(v, `${base}#name`, MIX_MODES);

      if (mk === "seed") {
        params[tk] = clamp(Math.round(Number(v ?? 1)) || 1, 0, 9999);
        continue;
      }
      if (v === undefined) continue; // останется дефолт приёмника
      const def = NODE_DEFS[map.type];
      const pdef = def.params.find((x) => x.key === tk);
      if (pdef?.kind === "ramp") {
        params[tk] = convertRamp(v as unknown[], warn);
        continue;
      }
      if (pdef?.kind === "enum") {
        if (typeof v === "string" && (pdef.options ?? []).includes(v)) params[tk] = v;
        else warn(`${n.id}.${mk}: значение enum ${JSON.stringify(v)} не поддержано`);
        continue;
      }
      if (pdef?.kind === "bool") {
        params[tk] = v === true || v === 1 || v === "1";
        continue;
      }
      if (pdef?.kind === "color") {
        const hx = typeof v === "number" ? socketConst(map.type, tk, v, warn) : hex6(v);
        if (typeof hx === "string") params[tk] = hx.toLowerCase();
        else warn(`${n.id}.${mk}: цвет ${JSON.stringify(v)} не распознан`);
        continue;
      }
      params[tk] = clampNum(map.type, tk, v, warn);
    }
    for (const dk of map.drop ?? []) {
      // lacunarity=2 — дефолт matgen fBm, эквивалентен фиксированной лакунарности procmat
      if (dk === "lacunarity" && Number(n.params?.[dk]) === 2) continue;
      if (n.params?.[dk] !== undefined)
        warn(`${n.id}.${dk}: параметр без аналога (${JSON.stringify(n.params[dk])}), проигнорирован`);
    }

    for (const [mk, tk] of Object.entries(map.in ?? {})) {
      const v = n.inputs?.[mk];
      if (v === undefined) continue;
      if (typeof v === "object") {
        const l = resolveOut(v.node, v.out);
        if (l) ins[tk] = `${l.id}.${l.out}`;
        else linkDrop.add(`${n.id}.${mk}`);
      } else {
        const sv = socketConst(map.type, tk, v, warn);
        if (sv !== undefined) params[tk] = sv;
      }
    }

    if (Object.keys(params).length) node.params = params;
    if (Object.keys(ins).length) node.in = ins;
    out.push(node);
  }

  /** mapEnum: число-индекс или имя → значение enum приёмника */
  function mapEnum(v: unknown, nameBase: string, byIndex: Record<string, string>): string | undefined {
    if (typeof v === "number") return byIndex[String(Math.round(v))];
    if (typeof v === "string") {
      const byName = ENUMS[nameBase] ?? {};
      if (byName[v] !== undefined) return byName[v];
      return v;
    }
    return undefined;
  }

  function convertRamp(v: unknown[], warn: (s: string) => void): ParamValue {
    const arr = Array.isArray(v) ? v : [];
    const stops = arr
      .map((s) => s as { pos?: number; color?: string; p?: number; c?: string })
      .filter((s) => typeof (s.pos ?? s.p) === "number" && hex6(s.color ?? s.c))
      .map((s) => ({ p: clamp(Number(s.pos ?? s.p), 0, 1), c: String(s.color ?? s.c).toLowerCase() }))
      .sort((a, b) => a.p - b.p)
      .slice(0, RAMP_MAX);
    if (arr.length > RAMP_MAX) warn(`рамп: ${arr.length} стопов → ${RAMP_MAX}`);
    return stops.length >= 2
      ? stops
      : [
          { p: 0, c: "#000000" },
          { p: 1, c: "#ffffff" },
        ];
  }

  // --- output-нода + phys ---
  const mgOut = doc.nodes.find((n) => n.type === "output");
  if (!mgOut) {
    errors.push("нет output-ноды");
    return { graph: null, warnings, errors };
  }
  const phys = doc.phys ?? {};
  const outParams: Record<string, ParamValue> = {};
  const outIns: Record<string, string> = {};

  for (const [mk, tk] of Object.entries(OUTPUT_IN)) {
    const v = mgOut.inputs?.[mk];
    if (v === undefined) continue;
    if (typeof v === "object") {
      const l = resolveOut(v.node, v.out);
      if (l) outIns[tk] = `${l.id}.${l.out}`;
      else warn(`output.${mk}: связь отброшена`);
    } else {
      const sv = socketConst("output", tk, v, warn);
      if (sv !== undefined) outParams[tk] = sv;
    }
  }

  // phys → params
  const numP = (k: string, d: number) =>
    typeof phys[k] === "number" && Number.isFinite(phys[k] as number) ? (phys[k] as number) : d;
  const hexP = (k: string, d: string) => hex6(phys[k]) ?? d;
  if (phys.relief !== undefined)
    outParams.heightScale = clampNum(
      "output",
      "heightScale",
      numP("relief", 0.05) + (numP("displacement", 0) > 0 ? numP("displacement", 0) : 0),
      warn,
    );
  if (numP("displacement", 0) > 0) warn(`phys.displacement=${phys.displacement} свёрнут в heightScale (приближение)`);
  outParams.ior = clampNum("output", "ior", numP("ior", 1.5), warn);
  outParams.specularIntensity = clampNum("output", "specularIntensity", numP("specular", 1), warn);
  outParams.attenuationColor = hexP("attenuationColor", "#ffffff");
  const ad = numP("attenuationDistance", 0);
  outParams.attenuationDistance = ad === 0 ? 100 : clampNum("output", "attenuationDistance", ad, warn);
  if (numP("transmission", 0) > 0)
    outParams.transmission = clampNum("output", "transmission", numP("transmission", 0), warn);
  if (numP("thickness", 0) > 0) outParams.thickness = clampNum("output", "thickness", numP("thickness", 0), warn);
  outParams.clearcoat = clampNum("output", "clearcoat", numP("clearcoat", 0), warn);
  outParams.clearcoatRoughness = clampNum("output", "clearcoatRoughness", numP("clearcoatRoughness", 0.1), warn);
  outParams.sheen = clampNum("output", "sheen", numP("sheen", 0), warn);
  outParams.sheenRoughness = clampNum("output", "sheenRoughness", numP("sheenRoughness", 0.5), warn);
  outParams.sheenColor = hexP("sheenColor", "#ffffff");
  outParams.iridescence = clampNum("output", "iridescence", numP("iridescence", 0), warn);
  outParams.iridescenceIOR = clampNum("output", "iridescenceIOR", numP("iridescenceIOR", 1.3), warn);
  outParams.iridMax = clampNum("output", "iridMax", numP("iridescenceThicknessMax", 400), warn);
  outParams.anisotropy = clampNum("output", "anisotropy", numP("anisotropy", 0), warn);
  outParams.anisotropyRotation = clampNum("output", "anisotropyRotation", numP("anisotropyRotation", 0), warn);
  outParams.dispersion = clampNum("output", "dispersion", numP("dispersion", 0), warn);
  outParams.emissionStrength = clampNum("output", "emissionStrength", numP("emissiveIntensity", 1), warn);

  // autoAO: синтез filter.ao из высоты, если AO не подключён
  const autoAO = numP("autoAO", 0.5);
  if (autoAO > 0.001 && !outIns.ao) {
    const heightSrc = outIns.height;
    const aoId = "__autoao";
    out.push({
      id: aoId,
      type: "filter.ao",
      pos: [0, 0],
      params: { radius: 12, strength: clamp(autoAO * 2.4, 0, 12) },
      in: heightSrc ? { in: heightSrc } : undefined,
    });
    outIns.ao = `${aoId}.ao`;
    warn(`phys.autoAO=${autoAO} → синтезирован filter.ao из карты высот`);
  }

  out.push({
    id: mgOut.id || "out",
    type: "output",
    pos: [typeof mgOut.x === "number" ? mgOut.x : 0, typeof mgOut.y === "number" ? mgOut.y : 0],
    params: outParams,
    in: outIns,
  });

  const graph: MaterialGraph = {
    schema: "procmat/1",
    id: doc.id || "converted",
    name: doc.name || "Конвертированный",
    category: doc.category || "Мои",
    tags: doc.tags,
    tiling: clamp(Math.round(numP("tiling", doc.tiling ?? 1)), 1, 64),
    nodes: breakCycles(out, warn),
  };
  if (doc.vary && Object.keys(doc.vary).length)
    warn(`doc.vary (${Object.keys(doc.vary).length} диапазонов) не перенесён — задать варианты в procmat/variants`);

  return { graph, warnings, errors };
}

/** Разрывает циклы в графе удалением обратных связей (matgen терпел циклы, procmat — нет) */
function breakCycles(nodes: NodeData[], warn: (s: string) => void): NodeData[] {
  let g = nodes;
  for (let pass = 0; pass < 10; pass++) {
    const g2 = g.map((n) => ({ ...n, in: n.in ? { ...n.in } : undefined }));
    const byId = new Map(g2.map((n) => [n.id, n]));
    const state = new Map<string, 0 | 1 | 2>();
    const cuts: { node: string; socket: string }[] = [];

    const dfs = (id: string): void => {
      if (cuts.length) return;
      const st = state.get(id) ?? 0;
      if (st === 1) return; // обработается выше
      if (st === 2) return;
      state.set(id, 1);
      const n = byId.get(id);
      if (n?.in) {
        for (const [socket, link] of Object.entries(n.in as Record<string, string>)) {
          const srcId = link.slice(0, link.lastIndexOf("."));
          const s = state.get(srcId) ?? 0;
          if (s === 1) {
            cuts.push({ node: n.id, socket });
            return;
          }
          if (!s) dfs(srcId);
          if (cuts.length) return;
        }
      }
      state.set(id, 2);
    };

    for (const n of g2) if (!state.get(n.id)) dfs(n.id);
    if (!cuts.length) return g;
    const cut = cuts[0];
    warn(`${cut.node}.${cut.socket}: цикл разорван удалением связи`);
    const victim = g2.find((n) => n.id === cut.node)!;
    const in2 = { ...victim.in };
    delete in2[cut.socket];
    victim.in = Object.keys(in2).length ? in2 : undefined;
    g = g2;
  }
  return g;
}
