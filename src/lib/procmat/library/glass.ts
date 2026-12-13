import { GraphBuilder } from "../graph";
import type { MaterialGraph } from "../types";

const CAT = "Стекло и жидкости";

interface GlassOpts {
  id: string;
  name: string;
  tint: string;
  dist: number;
  rough: number;
  frost?: number;
  ior?: number;
  thick?: number;
}

/** Стекло: пропускание + объёмное поглощение, микро-царапины и разводы в карте шероховатости */
function glass(o: GlassOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, CAT, { tiling: 1, tags: ["glass", "transparent"] });
  const smudge = g.fbm(undefined, 4, 4, { octaves: 5, contrast: 1.7, seed: 2 });
  const fine = g.fbm(undefined, 40, 40, { octaves: 3, contrast: 1.7, seed: 3 });
  const scr = g.add("noise.scratches", {
    scale: 24,
    density: 0.35,
    length: 0.7,
    width: 0.01,
    angle: 20,
    spread: 1,
    seed: 5,
  });
  const scr2 = g.add("noise.scratches", {
    scale: 64,
    density: 0.5,
    length: 0.4,
    width: 0.02,
    angle: 100,
    spread: 1,
    seed: 6,
  });
  const frost = o.frost ?? 0;
  const rough = g.plus(
    g.lv(frost > 0 ? g.plus(g.mul(smudge, 0.6), g.mul(fine, 0.4)) : smudge, {
      outLow: o.rough,
      outHigh: o.rough + (frost > 0 ? frost : 0.05),
    }),
    g.mul(g.op("max", scr, g.mul(scr2, 0.6)), frost > 0 ? 0.1 : 0.3),
  );
  return g.out(
    {
      baseColor: "#ffffff",
      roughness: rough,
      transmission: 1,
      thickness: o.thick ?? 0.8,
      height: g.plus(0.5, g.mul(frost > 0 ? fine : smudge, 0.05)),
    },
    {
      ior: o.ior ?? 1.52,
      attenuationColor: o.tint,
      attenuationDistance: o.dist,
      heightScale: frost > 0 ? 0.004 : 0.002,
    },
  );
}

const clear = glass({ id: "glass.clear", name: "Стекло прозрачное", tint: "#e6fbf3", dist: 4, rough: 0.02 });
clear.variants = [
  { name: "Зелёное стекло", set: { "out.attenuationColor": "#2f8a52", "out.attenuationDistance": 0.45 } },
  { name: "Дымчатое стекло", set: { "out.attenuationColor": "#4e5458", "out.attenuationDistance": 0.5 } },
  { name: "Голубое стекло", set: { "out.attenuationColor": "#5cb7e8", "out.attenuationDistance": 0.7 } },
];
const frosted = glass({
  id: "glass.frosted",
  name: "Стекло матовое",
  tint: "#f2fbf8",
  dist: 6,
  rough: 0.38,
  frost: 0.28,
});
const bottle = glass({
  id: "glass.bottle",
  name: "Стекло бутылочное",
  tint: "#2b8a4a",
  dist: 0.4,
  rough: 0.03,
  thick: 1,
});
const amber = glass({ id: "glass.amber", name: "Стекло янтарное", tint: "#c9710a", dist: 0.3, rough: 0.03, thick: 1 });
const cobalt = glass({
  id: "glass.cobalt",
  name: "Стекло кобальтовое",
  tint: "#1c40c4",
  dist: 0.25,
  rough: 0.03,
  thick: 1,
});

/** Рифлёное стекло */
function reeded(): MaterialGraph {
  const g = new GraphBuilder("glass.reeded", "Рифлёное стекло", CAT, { tiling: 1, tags: ["glass"] });
  const w = g.warp(undefined, 3, 0.002, { octaves: 2, seed: 3 });
  const flute = g.add("gradient.linear", { axis: "x", mode: "sine", freq: 20 }, { uv: w });
  const smudge = g.fbm(undefined, 4, 4, { octaves: 4, contrast: 1.6, seed: 2 });
  return g.out(
    {
      baseColor: "#ffffff",
      roughness: g.lv(smudge, { outLow: 0.03, outHigh: 0.12 }),
      transmission: 1,
      thickness: 0.9,
      height: flute,
    },
    { ior: 1.52, attenuationColor: "#e8fbf2", attenuationDistance: 3, heightScale: 0.07 },
  );
}

/** Узорчатое «соборное» стекло */
function cathedral(): MaterialGraph {
  const g = new GraphBuilder("glass.cathedral", "Стекло узорчатое", CAT, { tiling: 1, tags: ["glass"] });
  const w = g.warp(undefined, 3, 0.02, { octaves: 3, seed: 4 });
  const c = g.cell(w, 8, 8, { jitter: 0.9, seed: 5 });
  const fine = g.fbm(w, 30, 30, { octaves: 3, contrast: 1.6, seed: 6 });
  const dome = g.lv(g.minus(1, `${c}.dist`), { inLow: 0.25, inHigh: 1, gamma: 1.2 });
  return g.out(
    {
      baseColor: "#ffffff",
      roughness: g.lv(fine, { outLow: 0.04, outHigh: 0.14 }),
      transmission: 1,
      thickness: 1,
      height: g.plus(g.mul(dome, 0.85), g.mul(fine, 0.05)),
    },
    { ior: 1.52, attenuationColor: "#dff5ea", attenuationDistance: 3, heightScale: 0.05 },
  );
}

/** Капли воды на стекле */
function drops(): MaterialGraph {
  const g = new GraphBuilder("glass.drops", "Капли на стекле", CAT, { tiling: 1, tags: ["water", "glass"] });
  const big = g.spots(undefined, 6, 6, { density: 0.75, rmin: 0.08, rmax: 0.4, soft: 0.12, seed: 2 });
  const mid = g.spots(undefined, 16, 16, { density: 0.8, rmin: 0.08, rmax: 0.42, soft: 0.12, seed: 3 });
  const tiny = g.spots(undefined, 44, 44, { density: 0.85, rmin: 0.08, rmax: 0.4, soft: 0.1, seed: 4 });
  const dome = g.op("max", `${big}.dome`, g.op("max", g.mul(`${mid}.dome`, 0.7), g.mul(`${tiny}.dome`, 0.45)));
  const mask = g.op("max", `${big}.mask`, g.op("max", `${mid}.mask`, `${tiny}.mask`));
  const mist = g.fbm(undefined, 5, 5, { octaves: 5, contrast: 1.7, seed: 8 });
  return g.out(
    {
      baseColor: "#ffffff",
      roughness: g.plus(g.lv(mist, { outLow: 0.06, outHigh: 0.22 }), g.mul(mask, -0.18)),
      transmission: 1,
      thickness: g.plus(0.2, g.mul(dome, 0.8)),
      height: g.plus(0.15, g.mul(dome, 0.7)),
    },
    { ior: 1.4, attenuationColor: "#eefaff", attenuationDistance: 5, heightScale: 0.09 },
  );
}

function water(id: string, name: string, tint: string, dist: number, hs: number, scale: number): MaterialGraph {
  const g = new GraphBuilder(id, name, CAT, { tiling: 1, tags: ["water", "liquid"] });
  const w = g.warp(undefined, 3, 0.05, { octaves: 3, seed: 2 });
  const a = g.fbm(w, scale, scale, { octaves: 6, gain: 0.55, contrast: 1.5, seed: 3 });
  const b = g.fbm(w, scale * 4, scale * 4, { octaves: 3, contrast: 1.5, seed: 4 });
  const h = g.plus(g.mul(a, 0.75), g.mul(b, 0.25));
  return g.out(
    {
      baseColor: "#ffffff",
      roughness: g.lv(b, { outLow: 0.01, outHigh: 0.05 }),
      transmission: 1,
      thickness: 1.4,
      height: h,
    },
    { ior: 1.333, attenuationColor: tint, attenuationDistance: dist, heightScale: hs },
  );
}

function ice(): MaterialGraph {
  const g = new GraphBuilder("glass.ice", "Лёд", CAT, { tiling: 1, tags: ["ice", "frozen"] });
  const w = g.warp(undefined, 3, 0.06, { octaves: 4, seed: 3 });
  const cr = g.cell(w, 3, 3, { jitter: 1, seed: 5 });
  const cr2 = g.cell(g.warp(undefined, 7, 0.04, { octaves: 3, seed: 8 }), 8, 8, { jitter: 1, seed: 9 });
  const crack = g.op(
    "max",
    g.inv(g.thr(`${cr}.border`, 0.02, 0.025)),
    g.mul(g.inv(g.thr(`${cr2}.border`, 0.015, 0.02)), 0.5),
  );
  const bub = g.spots(w, 14, 14, { density: 0.5, rmin: 0.05, rmax: 0.2, soft: 0.5, seed: 4 });
  const cloud = g.thr(g.fbm(w, 3, 3, { octaves: 6, contrast: 1.8, seed: 6 }), 0.55, 0.22);
  const wave = g.fbm(w, 5, 5, { octaves: 6, contrast: 1.5, seed: 7 });
  const white = g.op("max", g.mul(cloud, 0.75), g.op("max", g.mul(crack, 0.9), g.mul(`${bub}.mask`, 0.7)));
  return g.out(
    {
      baseColor: g.mix("#dff2ff", "#ffffff", white),
      roughness: g.plus(0.04, g.plus(g.mul(cloud, 0.35), g.mul(crack, 0.2))),
      transmission: g.minus(1, g.mul(g.op("max", cloud, g.mul(crack, 0.8)), 0.6)),
      thickness: 1.2,
      height: g.minus(g.plus(0.5, g.mul(wave, 0.25)), g.mul(crack, 0.15)),
    },
    { ior: 1.31, attenuationColor: "#a9dcf7", attenuationDistance: 1.4, heightScale: 0.02 },
  );
}

function frost(): MaterialGraph {
  const g = new GraphBuilder("glass.frost", "Иней", CAT, { tiling: 1, tags: ["ice", "frost"] });
  const w = g.warp(undefined, 4, 0.03, { octaves: 3, seed: 3 });
  const c = g.cell(w, 36, 36, { jitter: 1, seed: 4 });
  const rid = g.fbm(w, 22, 22, { type: "ridged", octaves: 5, gain: 0.6, contrast: 1.5, seed: 5 });
  const patch = g.thr(g.fbm(w, 3, 3, { octaves: 5, contrast: 1.8, seed: 6 }), 0.45, 0.3);
  const crystals = g.plus(g.mul(rid, 0.6), g.mul(g.lv(`${c}.edge`, { inHigh: 0.6 }), 0.4));
  return g.out(
    {
      baseColor: g.mix("#cfe6f5", "#ffffff", g.mul(patch, crystals)),
      roughness: g.plus(0.35, g.mul(patch, 0.5)),
      transmission: g.minus(1, g.mul(patch, 0.7)),
      thickness: 0.4,
      height: g.plus(0.3, g.mul(g.mul(crystals, patch), 0.7)),
    },
    { ior: 1.31, attenuationColor: "#dff2ff", attenuationDistance: 3, heightScale: 0.02 },
  );
}

function bubble(): MaterialGraph {
  const g = new GraphBuilder("glass.bubble", "Мыльный пузырь", CAT, { tiling: 1, tags: ["iridescent", "thin-film"] });
  const n = g.fbm(undefined, 3, 3, { octaves: 4, contrast: 1.5, seed: 2 });
  return g.out(
    { baseColor: "#ffffff", roughness: 0, transmission: 1, thickness: 0.03, height: g.plus(0.5, g.mul(n, 0.1)) },
    {
      ior: 1.05,
      iridescence: 1,
      iridescenceIOR: 1.33,
      iridMin: 200,
      iridMax: 800,
      specularIntensity: 1,
      heightScale: 0.004,
      attenuationColor: "#ffffff",
    },
  );
}

function honey(): MaterialGraph {
  const g = new GraphBuilder("glass.honey", "Мёд / янтарь", CAT, { tiling: 1, tags: ["liquid", "resin"] });
  const w = g.warp(undefined, 3, 0.03, { octaves: 3, seed: 2 });
  const bub = g.spots(w, 12, 12, { density: 0.5, rmin: 0.04, rmax: 0.16, soft: 0.3, seed: 3 });
  const swirl = g.fbm(w, 3, 3, { octaves: 5, contrast: 1.6, seed: 4 });
  return g.out(
    {
      baseColor: g.mix("#ffffff", "#ffe9b0", g.mul(`${bub}.mask`, 0.8)),
      roughness: g.plus(0.05, g.mul(`${bub}.mask`, 0.05)),
      transmission: 1,
      thickness: 1.2,
      height: g.plus(g.mul(swirl, 0.2), g.mul(`${bub}.dome`, 0.2)),
    },
    { ior: 1.49, attenuationColor: "#e08a0c", attenuationDistance: 0.28, heightScale: 0.012, clearcoat: 0 },
  );
}

function diamond(): MaterialGraph {
  const g = new GraphBuilder("glass.crystal", "Кристалл (алмаз)", CAT, { tiling: 1, tags: ["gem", "crystal"] });
  const c = g.cell(undefined, 4, 4, { jitter: 1, seed: 4 });
  return g.out(
    { baseColor: "#ffffff", roughness: 0, transmission: 1, thickness: 1.4, height: g.plus(0.5, g.mul(`${c}.id`, 0.5)) },
    { ior: 2.42, dispersion: 1.2, attenuationColor: "#f3f7ff", attenuationDistance: 20, heightScale: 0.03 },
  );
}

export const GLASS: MaterialGraph[] = [
  clear,
  frosted,
  bottle,
  amber,
  cobalt,
  reeded(),
  cathedral(),
  drops(),
  water("liquid.water", "Вода", "#a6d9ea", 3, 0.012, 4),
  water("liquid.sea", "Морская вода", "#0b6c86", 0.55, 0.022, 3),
  ice(),
  frost(),
  bubble(),
  honey(),
  diamond(),
];
