import { GraphBuilder } from "../graph";
import type { MaterialGraph, RampStop } from "../types";

const CAT = "Ткани, кожа, пластик";
const rs = (a: [number, string][]): RampStop[] => a.map(([p, c]) => ({ p, c }));

function leather(id: string, name: string, dark: string, light: string, crease: string): MaterialGraph {
  const g = new GraphBuilder(id, name, CAT, { tiling: 2, tags: ["leather"] });
  const w = g.warp(undefined, 3, 0.03, { octaves: 3, seed: 2 });
  const cells = g.cell(w, 48, 48, { jitter: 0.9, seed: 3 });
  const wr = g.fbm(w, 9, 9, { octaves: 5, contrast: 1.7, seed: 5 });
  const pit = g.lv(`${cells}.border`, { inHigh: 0.4 });
  const h = g.plus(g.plus(g.mul(pit, 0.5), g.mul(wr, 0.35)), 0.1);
  const base = g.add(
    "color.ramp",
    {
      ramp: rs([
        [0, dark],
        [1, light],
      ]),
      interp: "linear",
    },
    { in: wr },
    "leather",
  );
  const col = g.mix(base, g.color(crease, "crease"), g.mul(g.inv(pit), 0.55));
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(0.4, g.mul(g.inv(pit), 0.25)),
      height: h,
      ao: g.lv(pit, { outLow: 0.55, outHigh: 1 }),
      clearcoat: 0.12,
      clearcoatRoughness: 0.35,
    },
    { heightScale: 0.012, sheen: 0.25, sheenColor: "#ffe0c8", sheenRoughness: 0.5, ior: 1.45 },
  );
}

function denim(): MaterialGraph {
  const g = new GraphBuilder("fabric.denim", "Джинса", CAT, { tiling: 1, tags: ["fabric", "textile"] });
  const wv = g.add("pattern.weave", { count: 96, weave: "twill", roundness: 0.6, seed: 3 }, {}, "weave");
  const slub = g.fbm(undefined, 3, 200, { octaves: 3, contrast: 1.8, seed: 4 });
  const fade = g.fbm(undefined, 4, 4, { octaves: 5, contrast: 1.8, seed: 5 });
  const thread = g.mix(g.color("#6f87b0", "weft"), g.color("#1c3664", "warpColor"), `${wv}.warp`);
  const c1 = g.mix(
    thread,
    g.ramp(`${wv}.tint`, [
      [0, "#b8bcc6"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  const c2 = g.mix(
    c1,
    g.ramp(slub, [
      [0, "#9aa0ac"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  const c3 = g.mix(c2, "#a9bad4", g.mul(g.thr(fade, 0.55, 0.3), 0.4));
  return g.out(
    {
      baseColor: c3,
      roughness: g.lv(slub, { outLow: 0.88, outHigh: 1 }),
      height: g.plus(g.mul(`${wv}.height`, 0.7), g.mul(slub, 0.08)),
      ao: g.lv(`${wv}.height`, { outLow: 0.4, outHigh: 1 }),
    },
    { heightScale: 0.012, sheen: 0.6, sheenColor: "#8aa6d6", sheenRoughness: 0.5 },
  );
}
const denimM = denim();
denimM.variants = [
  { name: "Чёрная джинса", set: { "weft.color": "#3a3d44", "warpColor.color": "#0e0f12" } },
  { name: "Светлая джинса", set: { "weft.color": "#a9bddc", "warpColor.color": "#5a7bb0" } },
];

function linen(): MaterialGraph {
  const g = new GraphBuilder("fabric.linen", "Лён", CAT, { tiling: 1, tags: ["fabric", "textile"] });
  const wv = g.add("pattern.weave", { count: 64, weave: "plain", roundness: 0.7, seed: 4 });
  const slubH = g.fbm(undefined, 3, 140, { octaves: 3, contrast: 1.8, seed: 5 });
  const slubV = g.fbm(undefined, 140, 3, { octaves: 3, contrast: 1.8, seed: 6 });
  const slub = g.op("max", slubH, slubV);
  const c = g.mix(
    g.ramp(`${wv}.tint`, [
      [0, "#bfb399"],
      [1, "#efe5cf"],
    ]),
    g.ramp(slub, [
      [0, "#c8c0b0"],
      [1, "#ffffff"],
    ]),
    0.7,
    "multiply",
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(slub, { outLow: 0.85, outHigh: 1 }),
      height: g.plus(g.mul(`${wv}.height`, 0.7), g.mul(slub, 0.12)),
      ao: g.lv(`${wv}.height`, { outLow: 0.35, outHigh: 1 }),
    },
    { heightScale: 0.014, sheen: 0.4, sheenColor: "#fff0d8", sheenRoughness: 0.6 },
  );
}

function velvet(): MaterialGraph {
  const g = new GraphBuilder("fabric.velvet", "Бархат", CAT, { tiling: 1, tags: ["fabric", "textile"] });
  const pile = g.fbm(undefined, 80, 80, { octaves: 3, contrast: 1.8, seed: 3 });
  const pat = g.fbm(undefined, 4, 4, { octaves: 5, contrast: 1.6, seed: 4 });
  const col = g.add(
    "color.ramp",
    {
      ramp: rs([
        [0, "#4a0a16"],
        [1, "#7c1424"],
      ]),
      interp: "linear",
    },
    { in: g.plus(g.mul(pat, 0.6), g.mul(pile, 0.4)) },
    "velvet",
  );
  return g.out(
    { baseColor: col, roughness: g.lv(pile, { outLow: 0.8, outHigh: 1 }), height: g.plus(0.4, g.mul(pile, 0.3)) },
    { heightScale: 0.006, sheen: 1, sheenColor: "#ff8a9a", sheenRoughness: 0.3 },
  );
}
const velvetM = velvet();
velvetM.variants = [
  {
    name: "Синий бархат",
    set: {
      "velvet.ramp": rs([
        [0, "#081a4a"],
        [1, "#1a3a8c"],
      ]),
    },
  },
  {
    name: "Изумрудный бархат",
    set: {
      "velvet.ramp": rs([
        [0, "#05301c"],
        [1, "#0e6a3e"],
      ]),
    },
  },
  {
    name: "Чёрный бархат",
    set: {
      "velvet.ramp": rs([
        [0, "#050506"],
        [1, "#16161a"],
      ]),
    },
  },
];

function rubber(): MaterialGraph {
  const g = new GraphBuilder("synth.rubber", "Резина", CAT, { tiling: 1, tags: ["rubber"] });
  const fine = g.grain(undefined, 1024, { smooth: true, seed: 2 });
  const b = g.fbm(undefined, 8, 8, { octaves: 5, contrast: 1.6, seed: 3 });
  return g.out(
    {
      baseColor: g.mix(
        "#161616",
        g.ramp(g.plus(g.mul(fine, 0.5), g.mul(b, 0.5)), [
          [0, "#6a6a6a"],
          [1, "#ffffff"],
        ]),
        1,
        "multiply",
      ),
      roughness: g.lv(fine, { outLow: 0.75, outHigh: 0.95 }),
      height: g.plus(g.mul(fine, 0.4), g.mul(b, 0.2)),
    },
    { heightScale: 0.006, ior: 1.5 },
  );
}

function plastic(id: string, name: string, color: string, rough: number, coat = 0): MaterialGraph {
  const g = new GraphBuilder(id, name, CAT, { tiling: 1, tags: ["plastic"] });
  const peel = g.fbm(undefined, 48, 48, { octaves: 3, contrast: 1.6, seed: 3 });
  const b = g.fbm(undefined, 5, 5, { octaves: 4, contrast: 1.4, seed: 4 });
  return g.out(
    {
      baseColor: g.mix(
        g.color(color, "plastic"),
        g.ramp(b, [
          [0, "#e4e4e4"],
          [1, "#ffffff"],
        ]),
        0.8,
        "multiply",
      ),
      roughness: g.plus(rough, g.mul(peel, 0.05)),
      height: g.plus(0.5, g.mul(peel, 0.3)),
      clearcoat: coat,
      clearcoatRoughness: 0.04,
    },
    { heightScale: 0.0012, ior: 1.46 },
  );
}
const plasticRed = plastic("synth.plastic", "Пластик глянцевый", "#c8201c", 0.22);
plasticRed.variants = [
  { name: "Синий пластик", set: { "plastic.color": "#1e4fc0" } },
  { name: "Жёлтый пластик", set: { "plastic.color": "#e8b81c" } },
  { name: "Зелёный пластик", set: { "plastic.color": "#1f9a4a" } },
];

function carPaint(): MaterialGraph {
  const g = new GraphBuilder("synth.carpaint", "Автоэмаль металлик", CAT, { tiling: 1, tags: ["paint", "automotive"] });
  const flakes = g.grain(undefined, 900, { seed: 3 });
  const f2 = g.thr(g.grain(undefined, 900, { seed: 4 }), 0.75, 0.1);
  const peel = g.fbm(undefined, 60, 60, { octaves: 2, contrast: 1.5, seed: 5 });
  const mask = g.thr(flakes, 0.55, 0.3);
  const col = g.mix(g.color("#0f3590", "paint"), "#8fa6e8", g.mul(mask, 0.18));
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(0.4, g.mul(peel, 0.08)),
      metalness: g.mul(f2, 0.8),
      height: g.plus(g.mul(flakes, 0.5), g.mul(peel, 0.1)),
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    },
    { heightScale: 0.0035, ior: 1.5 },
  );
}
const carPaintM = carPaint();
carPaintM.variants = [
  { name: "Красный металлик", set: { "paint.color": "#9a0f14" } },
  { name: "Серебристый металлик", set: { "paint.color": "#9ea3ab" } },
  { name: "Зелёный металлик", set: { "paint.color": "#0f4a2a" } },
  { name: "Чёрный металлик", set: { "paint.color": "#0a0a0c" } },
];

function cardboard(): MaterialGraph {
  const g = new GraphBuilder("synth.cardboard", "Картон", CAT, { tiling: 1, tags: ["paper"] });
  const fa = g.fbm(undefined, 6, 160, { octaves: 4, contrast: 1.7, seed: 3 });
  const fb = g.fbm(undefined, 160, 6, { octaves: 4, contrast: 1.7, seed: 4 });
  const fibres = g.plus(g.mul(fa, 0.5), g.mul(fb, 0.5));
  const corr = g.add("gradient.linear", { axis: "x", mode: "sine", freq: 36 });
  const blot = g.fbm(undefined, 4, 4, { octaves: 5, contrast: 1.6, seed: 5 });
  const c = g.mix(
    g.mix(
      g.color("#b78d5b", "paper"),
      g.ramp(fibres, [
        [0, "#a08060"],
        [1, "#ffffff"],
      ]),
      0.8,
      "multiply",
    ),
    g.ramp(blot, [
      [0, "#c0b0a0"],
      [1, "#ffffff"],
    ]),
    0.5,
    "multiply",
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(fibres, { outLow: 0.88, outHigh: 1 }),
      height: g.plus(g.mul(corr, 0.25), g.mul(fibres, 0.15)),
      ao: g.lv(corr, { outLow: 0.8, outHigh: 1 }),
    },
    { heightScale: 0.008 },
  );
}
const cardboardM = cardboard();
cardboardM.variants = [{ name: "Белая бумага", set: { "paper.color": "#f1eee8" } }];

function cork(): MaterialGraph {
  const g = new GraphBuilder("synth.cork", "Пробка", CAT, { tiling: 1, tags: ["organic"] });
  const w = g.warp(undefined, 6, 0.02, { octaves: 3, seed: 2 });
  const c = g.cell(w, 30, 30, { jitter: 1, seed: 3 });
  const holes = g.spots(w, 40, 40, { density: 0.28, rmin: 0.05, rmax: 0.28, soft: 0.2, seed: 6 });
  const b = g.fbm(w, 18, 18, { octaves: 5, contrast: 1.8, seed: 7 });
  const col = g.mix(
    g.mix(
      g.ramp(b, [
        [0, "#9c6338"],
        [0.5, "#bd8650"],
        [1, "#d9a96e"],
      ]),
      g.ramp(`${c}.id`, [
        [0, "#c8b09a"],
        [1, "#ffffff"],
      ]),
      0.7,
      "multiply",
    ),
    "#38200f",
    g.mul(`${holes}.mask`, 0.75),
  );
  return g.out(
    {
      baseColor: col,
      roughness: g.lv(b, { outLow: 0.85, outHigh: 1 }),
      height: g.minus(g.plus(0.5, g.mul(`${c}.dist`, 0.2)), g.mul(`${holes}.mask`, 0.4)),
      ao: g.minus(1, g.mul(`${holes}.mask`, 0.6)),
    },
    { heightScale: 0.02 },
  );
}

function wax(): MaterialGraph {
  const g = new GraphBuilder("synth.wax", "Воск (парафин)", CAT, { tiling: 1, tags: ["wax", "translucent"] });
  const n = g.fbm(undefined, 3, 3, { octaves: 4, contrast: 1.5, seed: 2 });
  return g.out(
    {
      baseColor: g.mix("#f4ead0", "#ffffff", g.mul(n, 0.4)),
      roughness: g.lv(n, { outLow: 0.32, outHigh: 0.5 }),
      transmission: 0.6,
      thickness: 0.6,
      height: g.plus(0.5, g.mul(n, 0.3)),
      clearcoat: 0.3,
      clearcoatRoughness: 0.3,
    },
    { ior: 1.45, attenuationColor: "#ecd9a0", attenuationDistance: 0.14, heightScale: 0.006 },
  );
}

function porcelain(): MaterialGraph {
  const g = new GraphBuilder("synth.porcelain", "Фарфор", CAT, { tiling: 1, tags: ["ceramic"] });
  const peel = g.fbm(undefined, 40, 40, { octaves: 3, contrast: 1.5, seed: 2 });
  const b = g.fbm(undefined, 4, 4, { octaves: 4, contrast: 1.4, seed: 3 });
  return g.out(
    {
      baseColor: g.mix(
        "#f6f4ef",
        g.ramp(b, [
          [0, "#e8e6e0"],
          [1, "#ffffff"],
        ]),
        0.7,
        "multiply",
      ),
      roughness: g.plus(0.06, g.mul(peel, 0.04)),
      height: g.plus(0.5, g.mul(peel, 0.3)),
      clearcoat: 0.4,
      clearcoatRoughness: 0.03,
    },
    { heightScale: 0.0012, ior: 1.52 },
  );
}

function pearl(): MaterialGraph {
  const g = new GraphBuilder("synth.pearl", "Жемчуг", CAT, { tiling: 1, tags: ["iridescent", "gem"] });
  const n = g.fbm(undefined, 6, 6, { octaves: 5, contrast: 1.6, seed: 2 });
  const f = g.fbm(undefined, 40, 40, { octaves: 3, contrast: 1.6, seed: 3 });
  return g.out(
    {
      baseColor: g.mix(
        g.color("#f1ebe3", "pearl"),
        g.ramp(n, [
          [0, "#e6dccf"],
          [1, "#ffffff"],
        ]),
        0.7,
        "multiply",
      ),
      roughness: g.lv(f, { outLow: 0.16, outHigh: 0.3 }),
      height: g.plus(0.5, g.mul(f, 0.2)),
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    },
    { iridescence: 1, iridescenceIOR: 1.7, iridMin: 200, iridMax: 700, heightScale: 0.002, ior: 1.6 },
  );
}
const pearlM = pearl();
pearlM.variants = [
  { name: "Чёрный жемчуг", set: { "pearl.color": "#2a2b30" } },
  { name: "Золотой жемчуг", set: { "pearl.color": "#e8cf9a" } },
];

export const SYNTHETIC: MaterialGraph[] = [
  leather("leather.brown", "Кожа коричневая", "#3a2012", "#6a3c20", "#140a05"),
  leather("leather.black", "Кожа чёрная", "#0c0c0d", "#1f1f21", "#030303"),
  leather("leather.tan", "Кожа светлая", "#8a5a32", "#c28a54", "#40250f"),
  denimM,
  linen(),
  velvetM,
  rubber(),
  plasticRed,
  plastic("synth.abs", "Пластик матовый (ABS)", "#e9e7e2", 0.5),
  carPaintM,
  cardboardM,
  cork(),
  wax(),
  porcelain(),
  pearlM,
];
