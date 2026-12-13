import { defaultParams, getDef } from "./nodes";
import { parseLink } from "./compiler";
import type { MaterialGraph, NodeData, ParamValue, Variant } from "./types";
import { SCHEMA } from "./types";

/* ================= Построитель графов (DSL для библиотеки) ================= */

type In = string | number | undefined;

export class GraphBuilder {
  nodes: NodeData[] = [];
  variants: Variant[] = [];
  private c = 0;
  constructor(
    public id: string,
    public name: string,
    public category: string,
    public opts: { tiling?: number; tags?: string[] } = {},
  ) {}

  /** Добавляет узел. Входы: id узла ("n3" / "n3.edge"), число или "#hex" (значение несвязанного входа). */
  add(
    type: string,
    params: Record<string, ParamValue | undefined> = {},
    inputs: Record<string, In> = {},
    id?: string,
  ): string {
    const nid = id ?? `n${++this.c}`;
    const p: Record<string, ParamValue> = {};
    for (const [k, v] of Object.entries(params)) if (v !== undefined) p[k] = v;
    const links: Record<string, string> = {};
    for (const [k, v] of Object.entries(inputs)) {
      if (v === undefined) continue;
      if (typeof v === "number") p[k] = v;
      else if (v.startsWith("#")) p[k] = v;
      else links[k] = v;
    }
    this.nodes.push({ id: nid, type, params: p, in: links });
    return nid;
  }
  op(op: string, a: In, b: In, extra: Record<string, ParamValue> = {}) {
    return this.add("math.op", { op, ...extra }, { a, b });
  }
  lv(input: In, p: Record<string, ParamValue> = {}) {
    return this.add("math.levels", p, { in: input });
  }
  ramp(input: In, stops: [number, string][], interp = "linear") {
    return this.add("color.ramp", { ramp: stops.map(([p, c]) => ({ p, c })), interp }, { in: input });
  }
  mix(a: In, b: In, fac: In, mode = "mix") {
    return this.add("color.mix", { mode }, { a, b, fac });
  }
  fbm(uv: In, sx: number, sy: number, p: Record<string, ParamValue> = {}) {
    return this.add("noise.fbm", { scaleX: sx, scaleY: sy, ...p }, { uv });
  }
  mul(a: In, b: In) {
    return this.op("mul", a, b);
  }
  plus(a: In, b: In) {
    return this.op("add", a, b);
  }
  minus(a: In, b: In) {
    return this.op("sub", a, b);
  }
  inv(x: In) {
    return this.add("math.invert", {}, { in: x });
  }
  thr(x: In, edge: number, soft = 0.02) {
    return this.add("math.threshold", { edge, soft }, { in: x });
  }
  band(x: In, center: number, width: number, soft = 0.02) {
    return this.add("math.band", { center, width, soft }, { in: x });
  }
  cell(uv: In, sx: number, sy = sx, p: Record<string, ParamValue> = {}) {
    return this.add("noise.cellular", { scaleX: sx, scaleY: sy, ...p }, { uv });
  }
  spots(uv: In, sx: number, sy = sx, p: Record<string, ParamValue> = {}) {
    return this.add("noise.spots", { scaleX: sx, scaleY: sy, ...p }, { uv });
  }
  grain(uv: In, scale: number, p: Record<string, ParamValue> = {}) {
    return this.add("noise.grain", { scale, ...p }, { uv });
  }
  warp(uv: In, scale: number, amount: number, p: Record<string, ParamValue> = {}) {
    return this.add("warp.noise", { scale, amount, ...p }, { uv });
  }
  color(hex: string, id?: string) {
    return this.add("input.color", { color: hex }, {}, id);
  }
  variant(name: string, set: Record<string, ParamValue>) {
    this.variants.push({ name, set });
  }
  out(inputs: Record<string, In>, params: Record<string, ParamValue> = {}) {
    this.add("output", params, inputs, "out");
    return this.build();
  }
  build(): MaterialGraph {
    return {
      schema: SCHEMA,
      id: this.id,
      name: this.name,
      category: this.category,
      tags: this.opts.tags,
      tiling: this.opts.tiling ?? 1,
      nodes: this.nodes,
      variants: this.variants.length ? this.variants : undefined,
    };
  }
}

/* ================= Раскладка узлов ================= */

export const NODE_W = 176;
export const HEAD_H = 22;
export const ROW_H = 18;
export const PAD = 6;

export function nodeHeight(type: string): number {
  const d = getDef(type);
  return HEAD_H + PAD * 2 + Math.max(d.inputs.length, d.outputs.length, 1) * ROW_H;
}

export function autoLayout(graph: MaterialGraph): MaterialGraph {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = graph.nodes.find((n) => n.type === "output");
  const consumers = new Map<string, string[]>();
  for (const n of graph.nodes)
    for (const link of Object.values(n.in ?? {})) {
      const sid = parseLink(link)[0];
      if (!byId.has(sid)) continue;
      consumers.set(sid, [...(consumers.get(sid) ?? []), n.id]);
    }
  const depth = new Map<string, number>();
  const order: string[] = [];
  const reach = new Set<string>();
  const visit = (id: string) => {
    if (reach.has(id)) return;
    reach.add(id);
    order.push(id);
    const n = byId.get(id)!;
    for (const link of Object.values(n.in ?? {})) {
      const sid = parseLink(link)[0];
      if (byId.has(sid)) visit(sid);
    }
  };
  if (out) visit(out.id);
  const d = (id: string, guard = 0): number => {
    if (depth.has(id)) return depth.get(id)!;
    const cs = (consumers.get(id) ?? []).filter((c) => reach.has(c));
    const v = !cs.length || guard > 64 ? 0 : 1 + Math.max(...cs.map((c) => d(c, guard + 1)));
    depth.set(id, v);
    return v;
  };
  const cols = new Map<number, string[]>();
  for (const id of order) {
    const k = id === out?.id ? 0 : d(id);
    cols.set(k, [...(cols.get(k) ?? []), id]);
  }
  const loose = graph.nodes.filter((n) => !reach.has(n.id)).map((n) => n.id);
  if (loose.length) cols.set(-1, loose);
  const pos = new Map<string, [number, number]>();
  for (const [k, ids] of cols) {
    let y = 0;
    for (const id of ids) {
      pos.set(id, [-k * (NODE_W + 64), y]);
      y += nodeHeight(byId.get(id)!.type) + 16;
    }
  }
  let minX = Infinity;
  for (const p of pos.values()) minX = Math.min(minX, p[0]);
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      const p = pos.get(n.id) ?? [0, 0];
      return { ...n, pos: [Math.round(p[0] - minX + 24), Math.round(p[1] + 24)] as [number, number] };
    }),
  };
}

export function ensureLayout(graph: MaterialGraph): MaterialGraph {
  return graph.nodes.every((n) => n.pos) ? graph : autoLayout(graph);
}

/* ================= Редактирование (чистые функции) ================= */

export function wouldCycle(graph: MaterialGraph, srcId: string, dstId: string): boolean {
  if (srcId === dstId) return true;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const stack = [srcId];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === dstId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const l of Object.values(byId.get(id)?.in ?? {})) stack.push(parseLink(l)[0]);
  }
  return false;
}

export function setParam(g: MaterialGraph, id: string, key: string, value: ParamValue): MaterialGraph {
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, [key]: value } } : n)) };
}

export function connect(g: MaterialGraph, srcId: string, srcOut: string, dstId: string, dstIn: string): MaterialGraph {
  if (wouldCycle(g, srcId, dstId)) return g;
  return {
    ...g,
    nodes: g.nodes.map((n) => (n.id === dstId ? { ...n, in: { ...n.in, [dstIn]: `${srcId}.${srcOut}` } } : n)),
  };
}

export function disconnect(g: MaterialGraph, dstId: string, dstIn: string): MaterialGraph {
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if (n.id !== dstId) return n;
      const next = { ...n.in };
      delete next[dstIn];
      return { ...n, in: next };
    }),
  };
}

export function addNode(g: MaterialGraph, type: string, pos: [number, number]): { graph: MaterialGraph; id: string } {
  let max = 0;
  for (const n of g.nodes) {
    const m = /^n(\d+)$/.exec(n.id);
    if (m) max = Math.max(max, +m[1]);
  }
  const id = `n${max + 1}`;
  const node: NodeData = { id, type, params: defaultParams(getDef(type)), in: {}, pos };
  return { graph: { ...g, nodes: [...g.nodes, node] }, id };
}

export function removeNode(g: MaterialGraph, id: string): MaterialGraph {
  return {
    ...g,
    nodes: g.nodes
      .filter((n) => n.id !== id)
      .map((n) => {
        const entries = Object.entries(n.in ?? {}).filter(([, l]) => parseLink(l)[0] !== id);
        return { ...n, in: Object.fromEntries(entries) };
      }),
  };
}

export function moveNode(g: MaterialGraph, id: string, pos: [number, number]): MaterialGraph {
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, pos } : n)) };
}

export function cloneGraph<T>(g: T): T {
  return JSON.parse(JSON.stringify(g));
}

/* ================= Анализ выходного узла ================= */

export interface OutputInfo {
  params: Record<string, ParamValue>;
  /** входы, подключённые к графу */
  connected: Set<string>;
}

export function analyzeOutput(g: MaterialGraph): OutputInfo {
  const node = g.nodes.find((n) => n.type === "output");
  const params = { ...defaultParams(getDef("output")), ...(node?.params ?? {}) };
  const connected = new Set(Object.keys(node?.in ?? {}));
  return { params, connected };
}

export function num(v: ParamValue | undefined, d = 0): number {
  return typeof v === "number" ? v : d;
}
