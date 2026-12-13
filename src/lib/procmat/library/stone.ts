import { GraphBuilder } from "../graph";
import type { MaterialGraph, RampStop } from "../types";

const CAT = "Камень и строительные";
const rs = (a: [number, string][]): RampStop[] => a.map(([p, c]) => ({ p, c }));

function granite(): MaterialGraph {
  const g = new GraphBuilder("stone.granite", "Гранит", CAT, { tiling: 1, tags: ["stone", "polished"] });
  const cell = g.cell(undefined, 130, 130, { jitter: 1, seed: 4 });
  const mineral = g.add(
    "color.ramp",
    {
      ramp: rs([
        [0, "#1d1c1e"],
        [0.28, "#cfcac6"],
        [0.48, "#b9b2ad"],
        [0.62, "#e0c8bd"],
        [0.8, "#6f6b69"],
      ]),
      interp: "constant",
    },
    { in: `${cell}.id` },
    "minerals",
  );
  const blotch = g.fbm(undefined, 6, 6, { octaves: 4, contrast: 1.6, seed: 8 });
  const mica = g.thr(g.grain(undefined, 1024, { seed: 11 }), 0.988, 0.004);
  const c1 = g.mix(
    mineral,
    g.ramp(blotch, [
      [0, "#cfcfcf"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  const c2 = g.mix(c1, "#ffffff", g.mul(mica, 0.7));
  const edge = g.inv(g.thr(`${cell}.border`, 0.05, 0.04));
  return g.out(
    {
      baseColor: c2,
      roughness: g.plus(g.lv(blotch, { outLow: 0.1, outHigh: 0.26 }), g.mul(edge, 0.25)),
      metalness: g.mul(mica, 0.3),
      height: g.plus(0.5, g.mul(g.inv(edge), 0.05)),
      ao: g.minus(1, g.mul(edge, 0.2)),
    },
    { heightScale: 0.003 },
  );
}
const graniteM = granite();
graniteM.variants = [
  {
    name: "Серый гранит",
    set: {
      "minerals.ramp": rs([
        [0, "#222426"],
        [0.3, "#a9acae"],
        [0.55, "#c9ccce"],
        [0.8, "#5f6366"],
      ]),
    },
  },
  {
    name: "Красный гранит",
    set: {
      "minerals.ramp": rs([
        [0, "#1c1a1b"],
        [0.3, "#c98d7e"],
        [0.55, "#a8574a"],
        [0.8, "#6b4a44"],
      ]),
    },
  },
  {
    name: "Чёрный гранит",
    set: {
      "minerals.ramp": rs([
        [0, "#0a0a0b"],
        [0.3, "#2a2b2e"],
        [0.55, "#3a3b3f"],
        [0.8, "#151516"],
      ]),
    },
  },
];

interface MarbleOpts {
  id: string;
  name: string;
  cloud: [number, string][];
  vein: string;
  vein2: string;
  w1: number;
  w2: number;
  seed: number;
  rough: number;
}
function marble(o: MarbleOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, CAT, { tiling: 1, tags: ["stone", "marble", "polished"] });
  const w = g.warp(undefined, 2, 0.2, { octaves: 4, seed: o.seed });
  const n1 = g.fbm(w, 3, 3, { octaves: 5, contrast: 1.7, seed: o.seed + 1 });
  const n2 = g.fbm(w, 7, 7, { octaves: 5, contrast: 1.7, seed: o.seed + 2 });
  const cloud = g.fbm(w, 2, 2, { octaves: 6, contrast: 1.5, seed: o.seed + 3 });
  const v1 = g.band(n1, 0.5, o.w1, 0.06);
  const v2 = g.band(n2, 0.5, o.w2, 0.04);
  const base = g.add("color.ramp", { ramp: rs(o.cloud), interp: "linear" }, { in: cloud }, "cloud");
  const c1 = g.mix(base, g.color(o.vein, "vein"), g.mul(v1, 0.8));
  const c2 = g.mix(c1, g.color(o.vein2, "vein2"), g.mul(v2, 0.55));
  return g.out(
    {
      baseColor: c2,
      roughness: g.plus(g.lv(cloud, { outLow: o.rough, outHigh: o.rough + 0.1 }), g.mul(g.op("max", v1, v2), 0.06)),
      height: g.plus(0.5, g.mul(cloud, 0.04)),
    },
    { heightScale: 0.002, clearcoat: 0.15, clearcoatRoughness: 0.08 },
  );
}
const carrara = marble({
  id: "stone.carrara",
  name: "Мрамор Каррара",
  cloud: [
    [0, "#e4e1dc"],
    [1, "#fbfaf8"],
  ],
  vein: "#80838a",
  vein2: "#a9abb0",
  w1: 0.016,
  w2: 0.008,
  seed: 3,
  rough: 0.07,
});
carrara.variants = [
  {
    name: "Розовый мрамор",
    set: {
      "cloud.ramp": rs([
        [0, "#e8c9c0"],
        [1, "#f8e8e2"],
      ]),
      "vein.color": "#a86a62",
      "vein2.color": "#c99890",
    },
  },
  {
    name: "Серый мрамор",
    set: {
      "cloud.ramp": rs([
        [0, "#a7a9ad"],
        [1, "#d3d4d6"],
      ]),
      "vein.color": "#55585d",
      "vein2.color": "#7d8085",
    },
  },
];
const nero = marble({
  id: "stone.nero",
  name: "Мрамор Неро Маркина",
  cloud: [
    [0, "#070708"],
    [1, "#161618"],
  ],
  vein: "#f0efec",
  vein2: "#a8a8aa",
  w1: 0.012,
  w2: 0.006,
  seed: 21,
  rough: 0.05,
});
const verde = marble({
  id: "stone.verde",
  name: "Мрамор зелёный",
  cloud: [
    [0, "#13382a"],
    [1, "#2a6048"],
  ],
  vein: "#d9e6d8",
  vein2: "#7fa890",
  w1: 0.014,
  w2: 0.008,
  seed: 34,
  rough: 0.07,
});

function basalt(): MaterialGraph {
  const g = new GraphBuilder("stone.basalt", "Базальт", CAT, { tiling: 1, tags: ["stone", "volcanic"] });
  const w = g.warp(undefined, 3, 0.04, { octaves: 3, seed: 2 });
  const b = g.fbm(w, 8, 8, { octaves: 6, contrast: 1.8, seed: 3 });
  const ves = g.spots(w, 12, 12, { density: 0.35, rmin: 0.04, rmax: 0.16, soft: 0.25, seed: 5 });
  const c = g.mix(
    g.ramp(b, [
      [0, "#1b1c1e"],
      [1, "#3b3d41"],
    ]),
    "#09090a",
    g.mul(`${ves}.mask`, 0.9),
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(b, { outLow: 0.62, outHigh: 0.9 }),
      height: g.minus(g.plus(0.5, g.mul(b, 0.3)), g.mul(`${ves}.mask`, 0.4)),
      ao: g.minus(1, g.mul(`${ves}.mask`, 0.7)),
    },
    { heightScale: 0.03 },
  );
}

function sandstone(): MaterialGraph {
  const g = new GraphBuilder("stone.sandstone", "Песчаник", CAT, { tiling: 1, tags: ["stone", "layered"] });
  const w = g.warp(undefined, 2, 0.02, { octaves: 3, seed: 2 });
  const layers = g.fbm(w, 2, 26, { octaves: 4, gain: 0.6, contrast: 2, seed: 3 });
  const grain = g.grain(undefined, 1536, { seed: 4 });
  const c = g.mix(
    g.ramp(layers, [
      [0, "#b58859"],
      [0.5, "#cfa573"],
      [1, "#e3c291"],
    ]),
    g.ramp(grain, [
      [0, "#b7a190"],
      [1, "#ffffff"],
    ]),
    0.55,
    "multiply",
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(grain, { outLow: 0.88, outHigh: 1 }),
      height: g.plus(g.mul(layers, 0.5), g.mul(grain, 0.1)),
    },
    { heightScale: 0.02 },
  );
}

function slate(): MaterialGraph {
  const g = new GraphBuilder("stone.slate", "Сланец", CAT, { tiling: 1, tags: ["stone", "layered"] });
  const w = g.warp(undefined, 3, 0.015, { octaves: 3, seed: 2 });
  const p = g.cell(w, 3, 8, { jitter: 0.9, seed: 4 });
  const f = g.fbm(w, 22, 22, { octaves: 5, contrast: 1.8, seed: 5 });
  const c = g.mix(
    g.ramp(`${p}.id`, [
      [0, "#272c33"],
      [0.5, "#3c434b"],
      [1, "#58606a"],
    ]),
    g.ramp(f, [
      [0, "#8d9096"],
      [1, "#ffffff"],
    ]),
    0.7,
    "multiply",
  );
  const edge = g.inv(g.thr(`${p}.border`, 0.04, 0.03));
  return g.out(
    {
      baseColor: g.mix(c, "#0e1013", g.mul(edge, 0.7)),
      roughness: g.lv(f, { outLow: 0.55, outHigh: 0.82 }),
      height: g.minus(g.plus(g.mul(`${p}.id`, 0.4), g.mul(f, 0.12)), g.mul(edge, 0.3)),
      ao: g.minus(1, g.mul(edge, 0.5)),
    },
    { heightScale: 0.03 },
  );
}

function concrete(): MaterialGraph {
  const g = new GraphBuilder("stone.concrete", "Бетон", CAT, { tiling: 1, tags: ["concrete", "construction"] });
  const base = g.fbm(undefined, 6, 6, { octaves: 6, contrast: 1.5, seed: 3 });
  const fine = g.grain(undefined, 1024, { smooth: true, seed: 5 });
  const pores = g.spots(undefined, 40, 40, { density: 0.5, rmin: 0.04, rmax: 0.2, soft: 0.3, seed: 6 });
  const stain = g.fbm(undefined, 3, 18, { octaves: 5, contrast: 2, seed: 8 });
  const c1 = g.mix(
    g.ramp(base, [
      [0, "#8a8a87"],
      [1, "#b7b7b3"],
    ]),
    "#3b3b39",
    g.mul(`${pores}.mask`, 0.75),
  );
  const c2 = g.mix(
    c1,
    g.ramp(fine, [
      [0, "#c8c8c6"],
      [1, "#ffffff"],
    ]),
    0.5,
    "multiply",
  );
  const c3 = g.mix(c2, "#4c4b46", g.mul(g.thr(stain, 0.6, 0.25), 0.3));
  return g.out(
    {
      baseColor: c3,
      roughness: g.lv(fine, { outLow: 0.84, outHigh: 0.97 }),
      height: g.plus(g.minus(0.5, g.mul(`${pores}.mask`, 0.45)), g.mul(base, 0.15)),
      ao: g.minus(1, g.mul(`${pores}.mask`, 0.6)),
    },
    { heightScale: 0.012 },
  );
}

function asphalt(): MaterialGraph {
  const g = new GraphBuilder("stone.asphalt", "Асфальт", CAT, { tiling: 1, tags: ["road", "construction"] });
  const a = g.cell(undefined, 70, 70, { jitter: 1, seed: 3 });
  const b = g.cell(undefined, 34, 34, { jitter: 1, seed: 7 });
  const fine = g.grain(undefined, 1536, { seed: 5 });
  const tar = g.inv(g.thr(`${a}.border`, 0.07, 0.05));
  const stones = g.ramp(g.plus(g.mul(`${a}.id`, 0.6), g.mul(`${b}.id`, 0.4)), [
    [0, "#262628"],
    [0.5, "#55555a"],
    [1, "#8c8a86"],
  ]);
  const c = g.mix(
    g.mix(stones, "#0f0f10", g.mul(tar, 0.85)),
    g.ramp(fine, [
      [0, "#9a9a9a"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.plus(g.lv(fine, { outLow: 0.8, outHigh: 0.95 }), g.mul(tar, 0.03)),
      height: g.minus(g.plus(0.4, g.mul(g.minus(1, `${a}.dist`), 0.5)), g.mul(tar, 0.2)),
      ao: g.minus(1, g.mul(tar, 0.5)),
    },
    { heightScale: 0.02 },
  );
}

function cobble(): MaterialGraph {
  const g = new GraphBuilder("stone.cobble", "Брусчатка", CAT, { tiling: 1, tags: ["street", "stone"] });
  const w = g.warp(undefined, 6, 0.012, { octaves: 3, seed: 2 });
  const c = g.cell(w, 6, 6, { jitter: 0.75, seed: 3 });
  const mask = g.thr(`${c}.border`, 0.07, 0.03);
  const dome = g.lv(`${c}.border`, { inHigh: 0.55, gamma: 0.8 });
  const tex = g.fbm(w, 36, 36, { octaves: 5, contrast: 1.7, seed: 4 });
  const mid = g.fbm(w, 9, 9, { octaves: 4, contrast: 1.6, seed: 5 });
  const stone = g.mix(
    g.ramp(`${c}.id`, [
      [0, "#6c6964"],
      [0.35, "#8c8882"],
      [0.7, "#686d71"],
      [1, "#8c7d6e"],
    ]),
    g.ramp(g.plus(g.mul(tex, 0.5), g.mul(mid, 0.5)), [
      [0, "#7d7a76"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  const col = g.mix("#2a241d", stone, mask);
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(0.8, g.mul(tex, 0.15)),
      height: g.mul(g.plus(g.mul(dome, 0.8), g.mul(tex, 0.1)), mask),
      ao: g.lv(dome, { outLow: 0.15, outHigh: 1 }),
    },
    { heightScale: 0.05 },
  );
}

function brick(): MaterialGraph {
  const g = new GraphBuilder("stone.brick", "Кирпичная кладка", CAT, { tiling: 1, tags: ["brick", "wall"] });
  const br = g.add(
    "pattern.bricks",
    { cols: 5, rows: 16, offset: 0.5, mortar: 0.012, bevel: 0.004, seed: 3 },
    {},
    "bricks",
  );
  const uvb = g.add("uv.shift", { strength: 1 }, { amount: "bricks.id" });
  const tex = g.fbm(uvb, 20, 20, { octaves: 5, contrast: 1.7, seed: 3 });
  const tex2 = g.fbm(uvb, 90, 90, { octaves: 3, contrast: 1.7, seed: 4 });
  const bc = g.add(
    "color.ramp",
    {
      ramp: rs([
        [0, "#8b3a26"],
        [0.35, "#a24a2e"],
        [0.7, "#7b3322"],
        [1, "#b8613a"],
      ]),
      interp: "linear",
    },
    { in: `${br}.id` },
    "brickColor",
  );
  const c1 = g.mix(
    bc,
    g.ramp(g.plus(g.mul(tex, 0.6), g.mul(tex2, 0.4)), [
      [0, "#7d6e65"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  const mortarC = g.mix(
    "#a39a8b",
    g.ramp(g.grain(undefined, 1024, { seed: 6 }), [
      [0, "#8a8274"],
      [1, "#d8d0c0"],
    ]),
    0.7,
    "multiply",
  );
  const col = g.mix(mortarC, c1, `${br}.mask`);
  return g.out(
    {
      baseColor: col,
      roughness: g.lv(tex2, { outLow: 0.78, outHigh: 0.96 }),
      height: g.plus(g.mul(`${br}.height`, 0.7), g.plus(g.mul(tex, 0.1), g.mul(tex2, 0.06))),
      ao: g.lv(`${br}.height`, { outLow: 0.35, outHigh: 1 }),
    },
    { heightScale: 0.03 },
  );
}
const brickM = brick();
brickM.variants = [
  {
    name: "Светлый кирпич",
    set: {
      "brickColor.ramp": rs([
        [0, "#c9a07a"],
        [0.35, "#d6b08a"],
        [0.7, "#b88f6a"],
        [1, "#e2c19c"],
      ]),
    },
  },
  {
    name: "Тёмный кирпич",
    set: {
      "brickColor.ramp": rs([
        [0, "#4a2a22"],
        [0.35, "#5e3328"],
        [0.7, "#3c211b"],
        [1, "#6e4030"],
      ]),
    },
  },
  {
    name: "Белый кирпич",
    set: {
      "brickColor.ramp": rs([
        [0, "#d8d4cc"],
        [0.35, "#e6e2da"],
        [0.7, "#c9c5bc"],
        [1, "#efece5"],
      ]),
    },
  },
];

interface TileOpts {
  tiling?: number;
  id: string;
  name: string;
  cols: number;
  rows: number;
  offset: number;
  colors: [number, string][];
  grout: string;
  rough: number;
  mortar?: number;
  coat?: number;
}
function tiles(o: TileOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, CAT, { tiling: o.tiling ?? 2, tags: ["tile", "ceramic"] });
  const br = g.add(
    "pattern.bricks",
    { cols: o.cols, rows: o.rows, offset: o.offset, mortar: o.mortar ?? 0.008, bevel: 0.006, seed: 5 },
    {},
    "tiles",
  );
  const glaze = g.fbm(undefined, 40, 40, { octaves: 3, contrast: 1.6, seed: 4 });
  const tint = g.add("color.ramp", { ramp: rs(o.colors), interp: "linear" }, { in: `${br}.id` }, "glaze");
  const t = g.mix(
    tint,
    g.ramp(glaze, [
      [0, "#e6e6e6"],
      [1, "#ffffff"],
    ]),
    0.7,
    "multiply",
  );
  const groutC = g.mix(
    g.color(o.grout, "grout"),
    g.ramp(g.grain(undefined, 1024, { seed: 7 }), [
      [0, "#b0b0b0"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  const col = g.mix(groutC, t, `${br}.mask`);
  const rough = g.plus(o.rough, g.mul(g.inv(`${br}.mask`), 0.8 - o.rough));
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(rough, g.mul(glaze, 0.04)),
      height: g.plus(g.mul(`${br}.height`, 0.6), g.mul(glaze, 0.02)),
      ao: g.lv(`${br}.height`, { outLow: 0.4, outHigh: 1 }),
      clearcoat: o.coat ?? 0,
    },
    { heightScale: 0.012, clearcoatRoughness: 0.05 },
  );
}

function terrazzo(): MaterialGraph {
  const g = new GraphBuilder("stone.terrazzo", "Терраццо", CAT, { tiling: 1, tags: ["stone", "polished"] });
  const cement = g.ramp(g.fbm(undefined, 8, 8, { octaves: 5, contrast: 1.5, seed: 3 }), [
    [0, "#d6d1c7"],
    [1, "#ece8df"],
  ]);
  const chipRamp = rs([
    [0, "#ffffff"],
    [0.38, "#ffffff"],
    [0.45, "#d9a8a0"],
    [0.58, "#2a2a2c"],
    [0.72, "#8a8f94"],
    [0.85, "#b2c2a2"],
    [1, "#e6d3b0"],
  ]);
  const a = g.cell(undefined, 9, 9, { jitter: 1, seed: 3 });
  const b = g.cell(undefined, 22, 22, { jitter: 1, seed: 8 });
  const ma = g.mul(g.thr(`${a}.border`, 0.2, 0.015), g.thr(`${a}.id`, 0.38, 0.001));
  const mb = g.mul(g.thr(`${b}.border`, 0.2, 0.02), g.thr(`${b}.id`, 0.3, 0.001));
  const ca = g.add("color.ramp", { ramp: chipRamp, interp: "constant" }, { in: `${a}.id` });
  const cb = g.add("color.ramp", { ramp: chipRamp, interp: "constant" }, { in: `${b}.id` });
  const c = g.mix(g.mix(cement, cb, mb), ca, ma);
  return g.out(
    {
      baseColor: c,
      roughness: g.plus(0.13, g.mul(g.inv(g.op("max", ma, mb)), 0.06)),
      height: g.plus(0.5, g.mul(g.op("max", ma, mb), 0.03)),
    },
    { heightScale: 0.002, clearcoat: 0.2, clearcoatRoughness: 0.06 },
  );
}

function plaster(): MaterialGraph {
  const g = new GraphBuilder("stone.plaster", "Штукатурка", CAT, { tiling: 1, tags: ["wall", "construction"] });
  const b = g.fbm(undefined, 5, 5, { octaves: 6, contrast: 1.6, seed: 3 });
  const f = g.fbm(undefined, 60, 60, { octaves: 3, contrast: 1.8, seed: 4 });
  const c = g.mix(
    g.ramp(b, [
      [0, "#cfc8ba"],
      [1, "#e6e0d3"],
    ]),
    g.ramp(f, [
      [0, "#d4d4d4"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  return g.out(
    { baseColor: c, roughness: g.lv(f, { outLow: 0.9, outHigh: 1 }), height: g.plus(g.mul(b, 0.4), g.mul(f, 0.15)) },
    { heightScale: 0.015 },
  );
}

export const STONE: MaterialGraph[] = [
  graniteM,
  carrara,
  nero,
  verde,
  basalt(),
  sandstone(),
  slate(),
  concrete(),
  asphalt(),
  cobble(),
  brickM,
  tiles({
    id: "stone.subway",
    name: "Плитка метро (белая)",
    cols: 4,
    rows: 8,
    offset: 0.5,
    colors: [
      [0, "#e8e9e6"],
      [1, "#fafaf8"],
    ],
    grout: "#8d8b85",
    rough: 0.06,
    coat: 0.2,
  }),
  tiles({
    id: "stone.terracotta",
    name: "Плитка терракотовая",
    cols: 4,
    rows: 4,
    offset: 0,
    colors: [
      [0, "#a4512f"],
      [0.5, "#b8643d"],
      [1, "#c97b50"],
    ],
    grout: "#7d756a",
    rough: 0.55,
    mortar: 0.012,
  }),
  tiles({
    id: "stone.blacktile",
    name: "Плитка чёрная глянцевая",
    cols: 4,
    rows: 4,
    offset: 0,
    colors: [
      [0, "#0a0a0b"],
      [1, "#1a1a1c"],
    ],
    grout: "#55524d",
    rough: 0.04,
    coat: 0.5,
  }),
  terrazzo(),
  plaster(),
];
