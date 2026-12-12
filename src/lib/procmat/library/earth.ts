import { GraphBuilder } from "../graph";
import type { MaterialGraph, RampStop } from "../types";

const CAT = "Земля и топливо";
const rs = (a: [number, string][]): RampStop[] => a.map(([p, c]) => ({ p, c }));

function coal(): MaterialGraph {
  const g = new GraphBuilder("earth.coal", "Уголь", CAT, { tiling: 1, tags: ["coal", "fuel"] });
  const w = g.warp(undefined, 3, 0.08, { octaves: 4, seed: 2 });
  const ch = g.cell(w, 7, 7, { jitter: 1, seed: 3 });
  const rid = g.fbm(w, 14, 14, { type: "ridged", octaves: 6, contrast: 1.6, seed: 4 });
  const fine = g.fbm(w, 60, 60, { octaves: 4, contrast: 1.8, seed: 6 });
  const chunk = g.lv(`${ch}.border`, { inHigh: 0.5 });
  const h = g.plus(g.plus(g.mul(chunk, 0.55), g.mul(rid, 0.35)), g.mul(fine, 0.1));
  const dust = g.thr(g.fbm(w, 5, 5, { octaves: 5, contrast: 2, seed: 8 }), 0.62, 0.15);
  const sparkle = g.thr(g.grain(undefined, 1024, { seed: 11 }), 0.992, 0.004);
  const col0 = g.mix(
    g.ramp(`${ch}.id`, [
      [0, "#09090a"],
      [1, "#26262a"],
    ]),
    g.ramp(fine, [
      [0, "#707072"],
      [1, "#ffffff"],
    ]),
    1,
    "multiply",
  );
  const col = g.mix(g.mix(col0, "#4d4d50", g.mul(dust, 0.5)), "#c8c8d0", g.mul(sparkle, 0.8));
  return g.out(
    {
      baseColor: col,
      roughness: g.minus(g.plus(g.lv(rid, { outLow: 0.28, outHigh: 0.7 }), g.mul(dust, 0.3)), g.mul(sparkle, 0.25)),
      metalness: g.mul(sparkle, 0.7),
      height: h,
      ao: g.lv(chunk, { outLow: 0.3, outHigh: 1 }),
    },
    { heightScale: 0.05 },
  );
}

interface HotOpts {
  id: string;
  name: string;
  scale: number;
  crack: number;
  soft: number;
  crust: [number, string][];
  emit: [number, string][];
  strength: number;
  tags: string[];
}
function hot(o: HotOpts): MaterialGraph {
  const g = new GraphBuilder(o.id, o.name, CAT, { tiling: 1, tags: o.tags });
  // Оживление (LABS-022): медленный дрейф корки + пульс жара (узлы времени, freeze-режим)
  g.add("input.time", {}, {}, "time");
  const drift = g.add("uv.scroll", { speedX: 0.006, speedY: 0.003 }, { t: "time.t" }, "drift");
  const w = g.warp(drift, 3, 0.1, { octaves: 4, seed: 4 });
  const ch = g.cell(w, o.scale, o.scale, { jitter: 1, seed: 7 });
  const rid = g.fbm(w, 16, 16, { type: "ridged", octaves: 5, contrast: 1.5, seed: 9 });
  const pulse = g.fbm(w, 5, 5, { octaves: 4, contrast: 1.8, seed: 3 });
  const flick = g.add("math.wave", { freq: 1.6, phase: 0, shape: "sine", power: 1.3 }, { in: "time.t" }, "flick");
  const flickN = g.plus(g.mul(flick, 0.25), 0.75);
  const crack = g.inv(g.thr(`${ch}.border`, o.crack, o.soft));
  const heat = g.op("min", g.mul(g.mul(crack, g.plus(0.6, g.mul(pulse, 0.7))), flickN), 1);
  const ash = g.thr(g.fbm(w, 6, 6, { octaves: 5, contrast: 2, seed: 5 }), 0.58, 0.2);
  const crust = g.mix(
    g.add(
      "color.ramp",
      { ramp: rs(o.crust), interp: "linear" },
      { in: g.plus(g.mul(rid, 0.7), g.mul(`${ch}.id`, 0.3)) },
      "crust",
    ),
    "#6b6865",
    g.mul(ash, 0.45),
  );
  const chunk = g.lv(`${ch}.border`, { inHigh: 0.4 });
  const em = g.add("color.ramp", { ramp: rs(o.emit), interp: "linear" }, { in: heat }, "heat");
  return g.out(
    {
      baseColor: crust,
      roughness: g.plus(0.7, g.mul(ash, 0.2)),
      height: g.minus(g.plus(g.mul(chunk, 0.5), g.mul(rid, 0.3)), g.mul(crack, 0.3)),
      emission: em,
      ao: g.minus(1, g.mul(crack, 0.5)),
    },
    { heightScale: 0.04, emissionStrength: o.strength },
  );
}

function soil(): MaterialGraph {
  const g = new GraphBuilder("earth.soil", "Земля", CAT, { tiling: 1, tags: ["ground", "dirt"] });
  const w = g.warp(undefined, 3, 0.03, { octaves: 3, seed: 2 });
  const b = g.fbm(w, 8, 8, { octaves: 7, contrast: 1.7, seed: 3 });
  const grain = g.grain(undefined, 1024, { seed: 5 });
  const peb = g.spots(w, 22, 22, { density: 0.3, rmin: 0.05, rmax: 0.2, soft: 0.2, seed: 6 });
  const c = g.mix(
    g.mix(
      g.ramp(b, [
        [0, "#2b1d12"],
        [0.5, "#4a3320"],
        [1, "#6e4f33"],
      ]),
      "#807264",
      g.mul(`${peb}.mask`, 0.8),
    ),
    g.ramp(grain, [
      [0, "#9a9a9a"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  return g.out(
    {
      baseColor: c,
      roughness: g.lv(grain, { outLow: 0.9, outHigh: 1 }),
      height: g.plus(g.mul(b, 0.5), g.mul(`${peb}.dome`, 0.3)),
      ao: g.minus(1, g.mul(g.inv(b), 0.35)),
    },
    { heightScale: 0.04 },
  );
}

function sand(): MaterialGraph {
  const g = new GraphBuilder("earth.sand", "Песок", CAT, { tiling: 1, tags: ["ground", "desert"] });
  const w = g.warp(undefined, 3, 0.05, { octaves: 4, seed: 2 });
  const rip = g.add("gradient.linear", { axis: "y", mode: "sine", freq: 12 }, { uv: w });
  const grain = g.grain(undefined, 1536, { seed: 4 });
  const broad = g.fbm(w, 4, 4, { octaves: 5, contrast: 1.6, seed: 3 });
  const sp = g.thr(g.grain(undefined, 2048, { seed: 9 }), 0.993, 0.003);
  const c = g.mix(
    g.ramp(broad, [
      [0, "#c6a574"],
      [1, "#e6cb98"],
    ]),
    g.ramp(grain, [
      [0, "#b0a090"],
      [1, "#ffffff"],
    ]),
    0.6,
    "multiply",
  );
  return g.out(
    {
      baseColor: g.mix(c, "#ffffff", g.mul(sp, 0.6)),
      roughness: g.minus(0.93, g.mul(sp, 0.4)),
      height: g.plus(g.mul(rip, 0.45), g.plus(g.mul(grain, 0.1), g.mul(broad, 0.2))),
      ao: g.lv(rip, { outLow: 0.75, outHigh: 1 }),
    },
    { heightScale: 0.025 },
  );
}

function gravel(): MaterialGraph {
  const g = new GraphBuilder("earth.gravel", "Галька", CAT, { tiling: 1, tags: ["ground", "stone"] });
  const w = g.warp(undefined, 6, 0.01, { octaves: 3, seed: 2 });
  const c = g.cell(w, 9, 9, { jitter: 0.85, seed: 3 });
  const mask = g.thr(`${c}.border`, 0.06, 0.04);
  const dome = g.lv(`${c}.border`, { inHigh: 0.5, gamma: 0.7 });
  const tex = g.fbm(w, 40, 40, { octaves: 4, contrast: 1.7, seed: 4 });
  const stone = g.mix(
    g.ramp(`${c}.id`, [
      [0, "#5f5a54"],
      [0.25, "#9a9186"],
      [0.5, "#c7bdae"],
      [0.75, "#7a6e60"],
      [1, "#a39a8e"],
    ]),
    g.ramp(tex, [
      [0, "#9c9c9c"],
      [1, "#ffffff"],
    ]),
    0.8,
    "multiply",
  );
  return g.out(
    {
      baseColor: g.mix("#1d1812", stone, mask),
      roughness: g.plus(0.55, g.mul(tex, 0.25)),
      height: g.mul(g.plus(g.mul(dome, 0.8), g.mul(tex, 0.08)), mask),
      ao: g.lv(dome, { outLow: 0.1, outHigh: 1 }),
    },
    { heightScale: 0.07 },
  );
}

function snow(): MaterialGraph {
  const g = new GraphBuilder("earth.snow", "Снег", CAT, { tiling: 1, tags: ["snow", "winter"] });
  const w = g.warp(undefined, 3, 0.03, { octaves: 3, seed: 2 });
  const b = g.fbm(w, 5, 5, { octaves: 6, contrast: 1.4, seed: 3 });
  const f = g.grain(undefined, 1536, { smooth: true, seed: 6 });
  const sp = g.thr(g.grain(undefined, 2048, { seed: 9 }), 0.986, 0.004);
  return g.out(
    {
      baseColor: g.mix(
        g.ramp(b, [
          [0, "#dfe8f3"],
          [1, "#ffffff"],
        ]),
        "#ffffff",
        g.mul(sp, 0.5),
      ),
      roughness: g.minus(g.plus(0.74, g.mul(f, 0.1)), g.mul(sp, 0.5)),
      metalness: g.mul(sp, 0.35),
      height: g.plus(g.mul(b, 0.5), g.mul(f, 0.05)),
    },
    { heightScale: 0.03, sheen: 1, sheenColor: "#c6dcff", sheenRoughness: 0.4 },
  );
}

function cracked(): MaterialGraph {
  const g = new GraphBuilder("earth.cracked", "Растрескавшаяся земля", CAT, { tiling: 1, tags: ["ground", "dry"] });
  const w = g.warp(undefined, 4, 0.025, { octaves: 4, seed: 2 });
  const c = g.cell(w, 5, 5, { jitter: 0.9, seed: 4 });
  const crack = g.inv(g.thr(`${c}.border`, 0.035, 0.03));
  const tex = g.fbm(w, 18, 18, { octaves: 5, contrast: 1.8, seed: 5 });
  const fine = g.grain(undefined, 1024, { smooth: true, seed: 7 });
  const plate = g.lv(`${c}.border`, { inHigh: 0.5, gamma: 0.6 });
  const col = g.mix(
    g.mix(
      g.ramp(`${c}.id`, [
        [0, "#a58a66"],
        [0.5, "#b99d78"],
        [1, "#c9ae88"],
      ]),
      g.ramp(tex, [
        [0, "#8a7a68"],
        [1, "#ffffff"],
      ]),
      0.75,
      "multiply",
    ),
    "#251a10",
    g.mul(crack, 0.92),
  );
  return g.out(
    {
      baseColor: col,
      roughness: g.lv(fine, { outLow: 0.88, outHigh: 1 }),
      height: g.minus(g.plus(g.mul(plate, 0.5), g.mul(tex, 0.12)), g.mul(crack, 0.1)),
      ao: g.minus(1, g.mul(crack, 0.85)),
    },
    { heightScale: 0.06 },
  );
}

export const EARTH: MaterialGraph[] = [
  coal(),
  hot({
    id: "earth.embers",
    name: "Раскалённый уголь",
    scale: 6,
    crack: 0.07,
    soft: 0.06,
    strength: 4,
    tags: ["fire", "emissive"],
    crust: [
      [0, "#070707"],
      [0.5, "#161515"],
      [1, "#2b2928"],
    ],
    emit: [
      [0, "#000000"],
      [0.25, "#4a0800"],
      [0.55, "#d02800"],
      [0.8, "#ff8a10"],
      [1, "#ffe090"],
    ],
  }),
  hot({
    id: "earth.lava",
    name: "Лава",
    scale: 4,
    crack: 0.16,
    soft: 0.12,
    strength: 6,
    tags: ["fire", "emissive", "volcanic"],
    crust: [
      [0, "#080707"],
      [0.5, "#1a1716"],
      [1, "#35302d"],
    ],
    emit: [
      [0, "#1a0000"],
      [0.2, "#7a1000"],
      [0.5, "#e83c00"],
      [0.8, "#ffa21a"],
      [1, "#fff0a0"],
    ],
  }),
  soil(),
  sand(),
  gravel(),
  snow(),
  cracked(),
];
