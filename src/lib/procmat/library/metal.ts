import { GraphBuilder } from "../graph";
import type { MaterialGraph } from "../types";

interface MetalOpts {
  id: string;
  name: string;
  color: string;
  rough: number;
  brushed?: boolean;
  scratch?: number;
  smudge?: number;
  aniso?: number;
  tags?: string[];
}

/** Чистый металл: цвет = F0 (линейный отражённый цвет), шероховатость с пятнами, микро-царапины, шлифовка */
function metal(o: MetalOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, "Металл", { tiling: 1, tags: ["metal", ...(o.tags ?? [])] });
  const base = g.color(o.color, "metal");
  const smudge = g.fbm(undefined, 3, 3, { octaves: 5, contrast: 1.8, seed: 7 });
  const smudge2 = g.fbm(undefined, 11, 11, { octaves: 4, contrast: 1.6, seed: 9 });
  const ang = o.brushed ? 0 : 35;
  const scr = g.add("noise.scratches", {
    scale: 20,
    density: o.scratch ?? 0.5,
    length: 0.8,
    width: 0.012,
    angle: ang,
    spread: o.brushed ? 0.08 : 1,
    seed: 3,
  });
  const scr2 = g.add("noise.scratches", {
    scale: 52,
    density: (o.scratch ?? 0.5) * 0.8,
    length: 0.5,
    width: 0.02,
    angle: ang + 70,
    spread: o.brushed ? 0.1 : 1,
    seed: 4,
  });
  const scratches = g.op("max", scr, g.mul(scr2, 0.6));
  const sm = o.smudge ?? 1;
  let rough = g.plus(
    g.lv(smudge, { outLow: o.rough * (1 - 0.2 * sm), outHigh: o.rough * (1 + 0.25 * sm) + 0.02 * sm }),
    g.mul(scratches, 0.22),
  );
  let h = g.minus(0.55, g.mul(scratches, 0.18));
  if (o.brushed) {
    const brush = g.fbm(undefined, 2, 320, { octaves: 3, gain: 0.65, contrast: 1.9, seed: 5 });
    rough = g.plus(rough, g.mul(brush, 0.12));
    h = g.plus(h, g.mul(brush, 0.12));
  }
  const tone = g.ramp(smudge2, [
    [0, "#d2d2d2"],
    [1, "#ffffff"],
  ]);
  const c1 = g.mix(base, tone, 0.8, "multiply");
  const c2 = g.mix(c1, "#ffffff", g.mul(scratches, 0.25));
  return g.out(
    { baseColor: c2, roughness: rough, metalness: 1, height: h },
    { heightScale: 0.004, anisotropy: o.aniso ?? (o.brushed ? 0.55 : 0), ior: 1.5 },
  );
}

const gold = metal({ id: "metal.gold", name: "Золото", color: "#ffe29b", rough: 0.16 });
gold.variants = [
  { name: "Розовое золото", set: { "metal.color": "#f9c9b4" } },
  { name: "Белое золото", set: { "metal.color": "#f2eee0" } },
  { name: "Матовое золото", set: { "metal.color": "#fbd88a" } },
];
const silver = metal({ id: "metal.silver", name: "Серебро", color: "#fcfaf5", rough: 0.12 });
const copper = metal({ id: "metal.copper", name: "Медь", color: "#fad0c0", rough: 0.2 });
const brass = metal({ id: "metal.brass", name: "Латунь", color: "#ecd28c", rough: 0.24, scratch: 0.7 });
const alu = metal({ id: "metal.aluminum", name: "Алюминий шлифованный", color: "#e6e7e8", rough: 0.4, brushed: true });
const steel = metal({
  id: "metal.steel",
  name: "Нержавеющая сталь",
  color: "#b7b9bc",
  rough: 0.36,
  brushed: true,
  scratch: 0.8,
});
steel.variants = [
  { name: "Тёмная шлифованная сталь", set: { "metal.color": "#8c8e92" } },
  { name: "Титан шлифованный", set: { "metal.color": "#c1b9b1", "out.density": 4500 } },
];
const chrome = metal({ id: "metal.chrome", name: "Хром", color: "#e3e4e5", rough: 0.035, scratch: 0.25, smudge: 0.5 });
const titanium = metal({ id: "metal.titanium", name: "Титан", color: "#c1b9b1", rough: 0.3, scratch: 0.6 });
const blued = metal({
  id: "metal.blued",
  name: "Воронёная сталь",
  color: "#6a6c72",
  rough: 0.36,
  scratch: 0.9,
  smudge: 1.4,
});
const iron = metal({ id: "metal.castiron", name: "Чугун", color: "#8b8c90", rough: 0.58, scratch: 0.9, smudge: 1.6 });

/** Оцинковка: кристаллический «спангл» */
function galvanized(): MaterialGraph {
  const g = new GraphBuilder("metal.galvanized", "Оцинкованная сталь", "Металл", { tiling: 1, tags: ["metal"] });
  const c = g.cell(undefined, 7, 7, { jitter: 0.95, seed: 4 });
  const fine = g.fbm(undefined, 40, 40, { octaves: 3, contrast: 1.6, seed: 6 });
  const col = g.ramp(`${c}.id`, [
    [0, "#9ea4a6"],
    [0.5, "#c5cbcc"],
    [1, "#e9eeee"],
  ]);
  const c2 = g.mix(
    col,
    g.ramp(fine, [
      [0, "#cfcfcf"],
      [1, "#ffffff"],
    ]),
    0.7,
    "multiply",
  );
  const edge = g.inv(g.thr(`${c}.border`, 0.04, 0.03));
  const rough = g.plus(g.lv(`${c}.id`, { outLow: 0.28, outHigh: 0.5 }), g.mul(edge, 0.2));
  const scr = g.add("noise.scratches", {
    scale: 24,
    density: 0.5,
    length: 0.7,
    width: 0.015,
    angle: 20,
    spread: 1,
    seed: 8,
  });
  return g.out(
    {
      baseColor: g.mix(c2, "#ffffff", g.mul(scr, 0.2)),
      roughness: g.plus(rough, g.mul(scr, 0.15)),
      metalness: 1,
      height: g.plus(0.5, g.mul(`${c}.id`, 0.08)),
    },
    { heightScale: 0.006 },
  );
}

/** Кованая медь: вмятины от молотка */
function hammered(): MaterialGraph {
  const g = new GraphBuilder("metal.hammered", "Чеканная медь", "Металл", { tiling: 1, tags: ["metal", "copper"] });
  const base = g.color("#f2c0aa", "metal");
  const w = g.warp(undefined, 5, 0.012, { octaves: 3, seed: 2 });
  const c = g.cell(w, 9, 9, { jitter: 0.85, seed: 2 });
  const fine = g.fbm(w, 48, 48, { octaves: 3, contrast: 1.6, seed: 5 });
  const dimple = g.lv(g.minus(1, `${c}.dist`), { inLow: 0.2, inHigh: 1, gamma: 1.4 });
  const tone = g.ramp(`${c}.id`, [
    [0, "#b98a76"],
    [1, "#fff0e8"],
  ]);
  const c1 = g.mix(base, tone, 0.55, "multiply");
  const c2 = g.mix(c1, "#3a1e12", g.mul(g.inv(g.thr(`${c}.border`, 0.05, 0.05)), 0.4));
  return g.out(
    {
      baseColor: c2,
      roughness: g.plus(g.lv(fine, { outLow: 0.2, outHigh: 0.38 }), g.mul(g.inv(dimple), 0.1)),
      metalness: 1,
      height: g.plus(g.mul(dimple, 0.8), g.mul(fine, 0.05)),
      ao: g.lv(dimple, { outLow: 0.55, outHigh: 1 }),
    },
    { heightScale: 0.022 },
  );
}

/** Ржавое железо: пятна коррозии по голому металлу */
function rusty(): MaterialGraph {
  const g = new GraphBuilder("metal.rust", "Ржавое железо", "Металл", { tiling: 1, tags: ["metal", "rust", "aged"] });
  const w = g.warp(undefined, 3, 0.05, { octaves: 4, seed: 3 });
  const big = g.fbm(w, 3, 3, { octaves: 6, contrast: 1.9, seed: 3 });
  const fine = g.fbm(w, 26, 26, { octaves: 4, contrast: 2, seed: 4 });
  const rustTex = g.fbm(w, 12, 12, { octaves: 5, contrast: 2.2, seed: 5 });
  const mask = g.add(
    "math.threshold",
    { edge: 0.5, soft: 0.14 },
    { in: g.plus(g.mul(big, 0.72), g.mul(fine, 0.28)) },
    "mask",
  );
  const rustCol = g.ramp(rustTex, [
    [0, "#35170a"],
    [0.4, "#74300f"],
    [0.72, "#a64d19"],
    [1, "#c9782f"],
  ]);
  const steelCol = g.mix(
    g.color("#8e9093", "metal"),
    g.ramp(fine, [
      [0, "#b0b0b0"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  const col = g.mix(steelCol, rustCol, mask);
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(g.lv(fine, { outLow: 0.3, outHigh: 0.5 }), g.mul(mask, 0.45)),
      metalness: g.minus(1, g.mul(mask, 0.95)),
      height: g.plus(0.3, g.plus(g.mul(mask, 0.3), g.mul(rustTex, 0.3))),
      ao: g.minus(1, g.mul(mask, g.mul(g.inv(fine), 0.4))),
    },
    { heightScale: 0.018 },
  );
}

function patina(): MaterialGraph {
  const g = new GraphBuilder("metal.patina", "Медь с патиной", "Металл", {
    tiling: 1,
    tags: ["metal", "copper", "aged"],
  });
  const w = g.warp(undefined, 3, 0.06, { octaves: 4, seed: 7 });
  const big = g.fbm(w, 4, 4, { octaves: 6, contrast: 1.9, seed: 8 });
  const fine = g.fbm(w, 30, 30, { octaves: 4, contrast: 2, seed: 9 });
  const tex = g.fbm(w, 14, 14, { octaves: 5, contrast: 2, seed: 10 });
  const mask = g.add(
    "math.threshold",
    { edge: 0.5, soft: 0.2 },
    { in: g.plus(g.mul(big, 0.75), g.mul(fine, 0.25)) },
    "mask",
  );
  const green = g.ramp(tex, [
    [0, "#23705e"],
    [0.5, "#43a088"],
    [1, "#a4dcc4"],
  ]);
  const cu = g.mix(
    g.color("#e9b09c", "metal"),
    g.ramp(fine, [
      [0, "#9a7060"],
      [1, "#ffffff"],
    ]),
    0.7,
    "multiply",
  );
  return g.out(
    {
      baseColor: g.mix(cu, green, mask),
      roughness: g.plus(0.25, g.mul(mask, 0.6)),
      metalness: g.minus(1, g.mul(mask, 0.92)),
      height: g.plus(0.35, g.plus(g.mul(mask, 0.25), g.mul(tex, 0.25))),
      ao: g.minus(1, g.mul(mask, g.mul(g.inv(fine), 0.35))),
    },
    { heightScale: 0.014 },
  );
}

function corrugated(): MaterialGraph {
  const g = new GraphBuilder("metal.corrugated", "Рифлёное железо", "Металл", { tiling: 1, tags: ["metal"] });
  const w = g.warp(undefined, 3, 0.004, { octaves: 2, seed: 2 });
  const wave = g.add("gradient.linear", { axis: "x", mode: "sine", freq: 8 }, { uv: w });
  const n = g.fbm(w, 4, 40, { octaves: 5, contrast: 2, seed: 3 });
  const dirt = g.fbm(w, 6, 6, { octaves: 5, contrast: 2, seed: 4 });
  const col = g.mix(
    g.mix(
      "#c6cbcd",
      g.ramp(n, [
        [0, "#8d9193"],
        [1, "#e4e8e9"],
      ]),
      0.8,
      "multiply",
    ),
    "#4a3a2c",
    g.mul(g.thr(dirt, 0.62, 0.2), 0.45),
  );
  return g.out(
    {
      baseColor: col,
      roughness: g.plus(g.lv(n, { outLow: 0.32, outHigh: 0.55 }), g.mul(dirt, 0.15)),
      metalness: 1,
      height: g.plus(g.mul(wave, 0.8), g.mul(n, 0.05)),
      ao: g.lv(wave, { outLow: 0.7, outHigh: 1 }),
    },
    { heightScale: 0.06 },
  );
}

function carbon(): MaterialGraph {
  const g = new GraphBuilder("metal.carbon", "Углеродное волокно", "Металл", {
    tiling: 1,
    tags: ["carbon", "composite"],
  });
  const wv = g.add("pattern.weave", { count: 24, weave: "twill", roundness: 0.55, seed: 3 });
  const fine = g.grain(undefined, 1024, { smooth: true, seed: 5 });
  const col = g.ramp(`${wv}.tint`, [
    [0, "#070708"],
    [1, "#1d1d21"],
  ]);
  const shade = g.ramp(`${wv}.height`, [
    [0, "#000000"],
    [0.35, "#6f6f72"],
    [0.8, "#ffffff"],
  ]);
  const sheen = g.mul(`${wv}.along`, 0.3);
  const c = g.mix(g.mix(col, shade, 1, "multiply"), "#3a3a42", g.mul(sheen, g.plus(fine, 0)));
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(fine, { outLow: 0.34, outHigh: 0.5 }),
      metalness: 0.15,
      height: `${wv}.height`,
      ao: g.lv(`${wv}.height`, { outLow: 0.25, outHigh: 1 }),
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    },
    {
      heightScale: 0.008,
      sheen: 0.4,
      sheenColor: "#8890a8",
      sheenRoughness: 0.4,
      anisotropy: 0.5,
      anisotropyRotation: 45,
    },
  );
}

function foil(): MaterialGraph {
  const g = new GraphBuilder("metal.foil", "Мятая фольга", "Металл", { tiling: 1, tags: ["metal", "foil"] });
  const w = g.warp(undefined, 4, 0.07, { octaves: 4, seed: 4 });
  const big = g.fbm(w, 4, 4, { type: "ridged", octaves: 6, gain: 0.55, contrast: 1.4, seed: 5 });
  const c = g.cell(w, 9, 9, { jitter: 1, seed: 6 });
  const fine = g.fbm(w, 64, 64, { octaves: 3, contrast: 1.6, seed: 7 });
  const h = g.plus(g.mul(g.inv(`${c}.dist`), 0.35), g.plus(g.mul(big, 0.5), g.mul(fine, 0.05)));
  return g.out(
    {
      baseColor: g.mix(
        "#f2f3f3",
        g.ramp(big, [
          [0, "#b9bdbf"],
          [1, "#ffffff"],
        ]),
        0.6,
        "multiply",
      ),
      roughness: g.plus(0.2, g.mul(fine, 0.12)),
      metalness: 1,
      height: h,
    },
    { heightScale: 0.035 },
  );
}

export const METAL: MaterialGraph[] = [
  gold,
  silver,
  copper,
  brass,
  alu,
  steel,
  chrome,
  titanium,
  blued,
  iron,
  galvanized(),
  hammered(),
  rusty(),
  patina(),
  corrugated(),
  carbon(),
  foil(),
];
