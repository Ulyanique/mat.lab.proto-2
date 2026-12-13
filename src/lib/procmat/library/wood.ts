import { GraphBuilder } from "../graph";
import type { MaterialGraph } from "../types";

interface WoodOpts {
  id: string;
  name: string;
  seed?: number;
  rings: number;
  warp: number;
  bow: number;
  shape: number;
  colors: [number, string][];
  tint?: number;
  fiber?: number;
  pore?: number;
  poreColor?: string;
  rough?: [number, number];
  coat?: number;
  planks?: boolean;
  tags?: string[];
}

/** Фабрика пород дерева: кольца → палитра, волокна, поры, лак. Опционально — паркетная доска со швами. */
function wood(o: WoodOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, "Дерево", { tiling: 1, tags: ["wood", ...(o.tags ?? [])] });
  const seed = o.seed ?? 5;
  let uv: string | undefined;
  let br: string | undefined;
  if (o.planks) {
    br = g.add("pattern.bricks", { cols: 4, rows: 2, offset: 0.5, mortar: 0.004, bevel: 0.004, seed: 3 }, {}, "planks");
    uv = g.add("uv.shift", { strength: 1.7 }, { amount: "planks.id" });
  }
  const w = g.add("warp.noise", { scale: 2, amount: 0.012, octaves: 3, seed: 3 }, { uv });
  const wd = g.add(
    "pattern.wood",
    { rings: o.rings, warp: o.warp, bow: o.bow, shape: o.shape, seed },
    { uv: w },
    "wood",
  );
  const ring = `${wd}.ring`;
  const fib = g.fbm(w, 5, 220, { octaves: 3, gain: 0.62, contrast: 1.8, seed: 11 });
  const fib2 = g.fbm(w, 18, 600, { octaves: 2, gain: 0.5, contrast: 2.0, seed: 12 });
  const poreN = g.fbm(w, 120, 28, { octaves: 2, gain: 0.5, contrast: 2.4, seed: 21 });
  const poreT = g.add("math.threshold", { edge: 0.93, soft: 0.05 }, { in: poreN });
  const poreMask = g.op("mul", poreT, g.add("math.invert", {}, { in: ring }));
  const poreAmt = g.op("mul", poreMask, o.pore ?? 0.5);

  const base = g.ramp(ring, o.colors);
  g.nodes[g.nodes.length - 1].id = "cRing";
  g.nodes.forEach((n) => {
    if (n.in) for (const k of Object.keys(n.in)) if (n.in[k] === base) n.in[k] = "cRing";
  });
  const tintR = g.ramp(`${wd}.id`, [
    [0, "#d9d2c8"],
    [1, "#ffffff"],
  ]);
  const c1 = g.mix("cRing", tintR, o.tint ?? 0.9, "multiply");
  const fibR = g.ramp(fib, [
    [0, "#9f978d"],
    [1, "#ffffff"],
  ]);
  const c2 = g.mix(c1, fibR, o.fiber ?? 0.6, "multiply");
  let c3 = g.mix(c2, o.poreColor ?? "#2a190c", poreAmt, "mix");
  const rough = g.add(
    "math.op",
    { op: "add" },
    {
      a: g.lv(fib2, { outLow: o.rough?.[0] ?? 0.42, outHigh: o.rough?.[1] ?? 0.66 }),
      b: g.op("mul", poreMask, 0.2),
    },
  );
  const h1 = g.op("add", g.op("mul", ring, 0.15), g.op("mul", fib, 0.1));
  let height = g.op("add", g.op("sub", h1, g.op("mul", poreMask, 0.35)), 0.55);
  let ao = g.op("sub", 1, g.op("mul", poreMask, 0.5));
  if (br) {
    const gap = g.add("math.invert", {}, { in: `${br}.mask` });
    c3 = g.mix(c3, "#2b1c10", g.mul(gap, 0.85), "mix");
    height = g.op("mul", height, `${br}.height`);
    ao = g.op("mul", ao, g.op("add", `${br}.height`, 0.0, { clamp: true }));
  }
  return g.out(
    { baseColor: c3, roughness: rough, height, ao },
    {
      heightScale: br ? 0.012 : 0.006,
      clearcoat: o.coat ?? 0.25,
      clearcoatRoughness: 0.25,
      ior: 1.45,
      specularIntensity: 0.8,
    },
  );
}

const oak = wood({
  id: "wood.oak",
  name: "Дуб",
  rings: 16,
  warp: 1.2,
  bow: 3,
  shape: 2.2,
  pore: 0.65,
  coat: 0.3,
  colors: [
    [0, "#cfa670"],
    [0.6, "#b98b52"],
    [0.9, "#7d5630"],
    [1, "#6b4626"],
  ],
});
oak.variants = [
  {
    name: "Светлый дуб",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#e2c595" },
        { p: 0.6, c: "#d2aa72" },
        { p: 0.9, c: "#a67a48" },
        { p: 1, c: "#8f6638" },
      ],
    },
  },
  {
    name: "Морёный дуб",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#6b5238" },
        { p: 0.6, c: "#54402b" },
        { p: 0.9, c: "#33261a" },
        { p: 1, c: "#2a1f15" },
      ],
    },
  },
  {
    name: "Серый дуб",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#b5aa9a" },
        { p: 0.6, c: "#9d9283" },
        { p: 0.9, c: "#6e6558" },
        { p: 1, c: "#5d5549" },
      ],
    },
  },
];

const walnut = wood({
  id: "wood.walnut",
  name: "Орех",
  rings: 20,
  warp: 1.5,
  bow: 2.5,
  shape: 2.8,
  seed: 8,
  pore: 0.35,
  coat: 0.4,
  colors: [
    [0, "#6f4a33"],
    [0.6, "#583522"],
    [0.9, "#35200f"],
    [1, "#2b190b"],
  ],
  poreColor: "#150a04",
});
walnut.variants = [
  {
    name: "Светлый орех",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#8d6446" },
        { p: 0.6, c: "#744a30" },
        { p: 0.9, c: "#4a2c18" },
        { p: 1, c: "#3c2312" },
      ],
    },
  },
  {
    name: "Тёмный орех",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#4a3022" },
        { p: 0.6, c: "#392115" },
        { p: 0.9, c: "#21130a" },
        { p: 1, c: "#190d06" },
      ],
    },
  },
];

const pine = wood({
  id: "wood.pine",
  name: "Сосна",
  rings: 11,
  warp: 0.8,
  bow: 4,
  shape: 3.5,
  seed: 14,
  pore: 0.08,
  fiber: 0.5,
  coat: 0.1,
  rough: [0.55, 0.75],
  colors: [
    [0, "#ecce92"],
    [0.55, "#dfb372"],
    [0.88, "#bc8040"],
    [1, "#a96d2e"],
  ],
});
pine.variants = [
  {
    name: "Белёная сосна",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#f1e3c6" },
        { p: 0.55, c: "#e6d1a8" },
        { p: 0.88, c: "#cfaf7c" },
        { p: 1, c: "#bd9964" },
      ],
    },
  },
  {
    name: "Медовая сосна",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#e6a95a" },
        { p: 0.55, c: "#d6913e" },
        { p: 0.88, c: "#a8631c" },
        { p: 1, c: "#8f5114" },
      ],
    },
  },
];

const birch = wood({
  id: "wood.birch",
  name: "Берёза",
  rings: 30,
  warp: 0.5,
  bow: 1,
  shape: 1.6,
  seed: 21,
  pore: 0.04,
  fiber: 0.35,
  coat: 0.15,
  tint: 0.5,
  colors: [
    [0, "#f1dfb9"],
    [0.7, "#e6cc98"],
    [1, "#ceab76"],
  ],
});

const cherry = wood({
  id: "wood.cherry",
  name: "Вишня",
  rings: 18,
  warp: 1.0,
  bow: 3.4,
  shape: 2.0,
  seed: 31,
  pore: 0.12,
  coat: 0.45,
  fiber: 0.5,
  colors: [
    [0, "#c8723e"],
    [0.7, "#ac5a2d"],
    [0.93, "#80391a"],
    [1, "#6d2f14"],
  ],
});

const ebony = wood({
  id: "wood.ebony",
  name: "Эбен",
  rings: 24,
  warp: 0.7,
  bow: 1.5,
  shape: 1.8,
  seed: 41,
  pore: 0.1,
  coat: 0.6,
  fiber: 0.9,
  tint: 0.7,
  rough: [0.28, 0.45],
  poreColor: "#050302",
  colors: [
    [0, "#2b221d"],
    [0.8, "#1c1613"],
    [1, "#0e0b09"],
  ],
});

const planks = wood({
  id: "wood.planks",
  name: "Паркетная доска",
  rings: 12,
  warp: 1.2,
  bow: 3,
  shape: 2.2,
  seed: 17,
  pore: 0.4,
  coat: 0.35,
  planks: true,
  colors: [
    [0, "#cfa670"],
    [0.6, "#b98b52"],
    [0.9, "#80592f"],
    [1, "#6b4626"],
  ],
});
planks.variants = [
  {
    name: "Морёная доска",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#7a5c40" },
        { p: 0.6, c: "#624830" },
        { p: 0.9, c: "#3c2b1c" },
        { p: 1, c: "#2f2216" },
      ],
    },
  },
  {
    name: "Светлая доска",
    set: {
      "cRing.ramp": [
        { p: 0, c: "#e6cfa2" },
        { p: 0.6, c: "#d6b784" },
        { p: 0.9, c: "#ad8650" },
        { p: 1, c: "#97703c" },
      ],
    },
  },
];

/** Старая выветренная древесина с трещинами */
function weathered(): MaterialGraph {
  const g = new GraphBuilder("wood.weathered", "Старая доска", "Дерево", { tiling: 1, tags: ["wood", "aged"] });
  const w = g.add("warp.noise", { scale: 2, amount: 0.02, octaves: 3, seed: 6 });
  const wd = g.add("pattern.wood", { rings: 8, warp: 1.6, bow: 2, shape: 3, seed: 9 }, { uv: w });
  const fib = g.fbm(w, 4, 260, { octaves: 4, gain: 0.6, contrast: 2.2, seed: 5 });
  const cr = g.add("noise.cellular", { scaleX: 3, scaleY: 40, jitter: 1, seed: 4 }, { uv: w });
  const crackN = g.add("math.threshold", { edge: 0.06, soft: 0.03 }, { in: `${cr}.border` });
  const crack = g.add("math.invert", {}, { in: crackN });
  const wear = g.fbm(w, 3, 5, { octaves: 5, contrast: 1.8, seed: 3 });
  const base = g.ramp(`${wd}.ring`, [
    [0, "#a8a095"],
    [0.7, "#8d857a"],
    [1, "#5d564c"],
  ]);
  const c1 = g.mix(
    base,
    g.ramp(fib, [
      [0, "#6a645b"],
      [1, "#d9d3c8"],
    ]),
    0.75,
    "multiply",
  );
  const c2 = g.mix(
    c1,
    g.ramp(wear, [
      [0, "#c6bdae"],
      [1, "#6e6556"],
    ]),
    0.4,
    "overlay",
  );
  const c3 = g.mix(c2, "#17120d", g.op("mul", crack, 0.9));
  const h = g.op("sub", g.op("add", g.op("mul", `${wd}.ring`, 0.25), g.op("mul", fib, 0.18)), g.op("mul", crack, 0.5));
  return g.out(
    {
      baseColor: c3,
      roughness: g.lv(fib, { outLow: 0.78, outHigh: 0.98 }),
      height: g.op("add", h, 0.45),
      ao: g.op("sub", 1, g.op("mul", crack, 0.7)),
    },
    { heightScale: 0.02 },
  );
}

export const WOOD: MaterialGraph[] = [oak, walnut, pine, birch, cherry, ebony, planks, weathered()];
