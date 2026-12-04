import * as THREE from "three";
import { cloneGraph } from "./graph";
import { getDef } from "./nodes";
import type { MaterialGraph, ParamDef, ParamValue, RampStop, SocketDef, Variant } from "./types";

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const randomRng = (): Rng => mulberry32((Math.random() * 2 ** 32) >>> 0);

const tri = (r: Rng) => r() + r() - 1; // треугольное распределение −1..1
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function jitterColor(hex: string, r: Rng, amount: number, k = 1): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  if (hsl.s > 0.05) hsl.h = (hsl.h + tri(r) * 0.035 * amount * k + 1) % 1;
  hsl.s = clamp(hsl.s * (1 + tri(r) * 0.3 * amount * k), 0, 1);
  hsl.l = clamp(hsl.l * (1 + tri(r) * 0.28 * amount * k), 0, 1);
  c.setHSL(hsl.h, hsl.s, hsl.l, THREE.SRGBColorSpace);
  return "#" + c.getHexString(THREE.SRGBColorSpace);
}

function varyNumber(
  def: Pick<ParamDef, "min" | "max" | "kind" | "vary">,
  cur: number,
  r: Rng,
  amount: number,
  strength = 1,
): number {
  const min = def.min ?? 0,
    max = def.max ?? 1;
  let v: number;
  if (def.vary === "rel") v = cur * (1 + tri(r) * 0.35 * amount * strength);
  else v = cur + tri(r) * (max - min) * 0.12 * amount * strength;
  v = clamp(v, min, max);
  return def.kind === "int" ? Math.round(v) : v;
}

/** Обновляет все seed-параметры, оставляя остальное нетронутым */
export function rerollSeeds(graph: MaterialGraph, r: Rng): MaterialGraph {
  const g = cloneGraph(graph);
  for (const n of g.nodes) {
    const def = getDef(n.type);
    if (def.params.some((p) => p.key === "seed")) n.params = { ...n.params, seed: Math.floor(r() * 9999) };
  }
  return g;
}

export function applyVariant(graph: MaterialGraph, variant: Variant): MaterialGraph {
  const g = cloneGraph(graph);
  for (const [path, val] of Object.entries(variant.set)) {
    const i = path.indexOf(".");
    const id = path.slice(0, i),
      key = path.slice(i + 1);
    const n = g.nodes.find((x) => x.id === id);
    if (n) n.params = { ...n.params, [key]: JSON.parse(JSON.stringify(val)) };
  }
  return g;
}

/** Вариация: новые seed, небольшое смещение параметров, цветовой дрейф */
export function varyGraph(graph: MaterialGraph, r: Rng, amount = 0.5): MaterialGraph {
  const g = rerollSeeds(graph, r);
  for (const n of g.nodes) {
    const def = getDef(n.type);
    const params = { ...(n.params ?? {}) };
    const isOut = n.type === "output";
    for (const p of def.params) {
      if (p.key === "seed" || p.vary === "none") continue;
      const cur: ParamValue = params[p.key] ?? p.default;
      if ((p.kind === "float" || p.kind === "int") && typeof cur === "number")
        params[p.key] = varyNumber(p, cur, r, amount);
      else if (p.kind === "color" && typeof cur === "string") params[p.key] = jitterColor(cur, r, amount);
      else if (p.kind === "ramp" && Array.isArray(cur)) {
        const stops = (cur as RampStop[]).map((s, i, arr) => ({
          p: i === 0 || i === arr.length - 1 ? s.p : clamp(s.p + tri(r) * 0.05 * amount, 0.001, 0.999),
          c: jitterColor(s.c, r, amount, 0.8),
        }));
        stops.sort((a, b) => a.p - b.p);
        params[p.key] = stops;
      }
    }
    for (const s of def.inputs as SocketDef[]) {
      if (s.type === "v" || s.vary === "none" || n.in?.[s.name]) continue;
      if (isOut && !["roughness", "clearcoatRoughness", "thickness", "ao"].includes(s.name)) continue;
      const cur = params[s.name] ?? s.default;
      if (s.type === "f" && typeof cur === "number") {
        params[s.name] = varyNumber(
          { min: s.min ?? 0, max: s.max ?? 1, kind: "float", vary: "abs" },
          cur,
          r,
          amount,
          0.6,
        );
      } else if (s.type === "c" && typeof cur === "string" && !isOut) {
        params[s.name] = jitterColor(cur, r, amount, 0.7);
      }
    }
    n.params = params;
  }
  return g;
}

/** Случайная вариация материала: иногда — готовый вариант (палитра), затем мягкий дрейф параметров */
export function randomizeGraph(graph: MaterialGraph, r: Rng, amount = 0.5, forceVariant = false): MaterialGraph {
  let g = graph;
  if (graph.variants?.length && (forceVariant || r() < 0.55)) {
    g = applyVariant(g, graph.variants[Math.floor(r() * graph.variants.length)]);
  }
  return varyGraph(g, r, amount);
}
