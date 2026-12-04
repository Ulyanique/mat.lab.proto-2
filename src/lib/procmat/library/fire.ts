import { GraphBuilder } from "../graph";
import type { MaterialGraph } from "../types";

/**
 * Горящие материалы (LABS-022): анимированная эмиссия поверх статичного procmat/1.
 *
 * Все узлы детерминированы при фиксированном u_time (freeze-режим, LABS-015),
 * поэтому снапшоты и экспорт карт воспроизводимы. Цвета пламени — эмиссионные
 * линии реальной химии: метан (голубое), медь (зелёное), калий (фиолетовое);
 * лава — свечение по рампе, близкой к чёрному телу (~900–1200 °C).
 */

const CAT = "Огонь и эмиссия";

function lava(): MaterialGraph {
  const g = new GraphBuilder("fire.lava", "Лава (текущий поток)", CAT, {
    tiling: 1,
    tags: ["fire", "lava", "emissive", "animated"],
  });

  g.add("input.time", {}, {}, "time");
  const scroll = g.add("uv.scroll", { speedX: 0.012, speedY: 0.007 }, { t: "time.t" }, "scroll");

  // «Дыхание» искажения: поле варпа пульсирует вместе с активностью лавы
  const pulse = g.add("math.wave", { freq: 1, phase: 0.15, shape: "sine", power: 1 }, { in: "time.t" }, "pulse");
  const warpGain = g.plus(pulse, 0.4);
  const warpX = g.mul(g.fbm(undefined, 3, 3, { octaves: 3, contrast: 1.4, seed: 11 }), warpGain);
  const warpY = g.mul(g.fbm(undefined, 4, 4, { octaves: 3, contrast: 1.4, seed: 23 }), warpGain);
  const warped = g.add("warp.by", { amount: 0.06 }, { uv: scroll, x: warpX, y: warpY }, "warped");

  // Трещины корки: тонкая сеть + тёплый подтёк (halo) + пятнистая активность
  const cellsA = g.cell(warped, 9, 9, { jitter: 0.8, metric: "euclid", seed: 7 });
  const cracks = g.inv(g.thr(`${cellsA}.edge`, 0.08, 0.05));
  const halo = g.add("filter.blur", { radius: 14 }, { in: cracks });
  const activity = g.lv(g.fbm(scroll, 3, 3, { octaves: 4, contrast: 1.6, seed: 41 }), { inLow: 0.28, inHigh: 0.75 });

  // Мерцание эмиссии
  const flick = g.add("math.wave", { freq: 2, phase: 0, shape: "sine", power: 1.4 }, { in: "time.t" }, "flick");
  const flickN = g.plus(g.mul(flick, 0.35), 0.65);
  const heat = g.mul(cracks, g.plus(g.mul(activity, 0.9), 0.1));
  const hot = g.mul(heat, flickN);
  // Подтёк вокруг трещин светится слабее самих трещин и только на активных участках
  const hot2 = g.op("max", hot, g.mul(g.mul(halo, activity), g.mul(flickN, 0.55)));
  const core = g.mul(hot2, hot2);

  // Свечение: тёмная вишня → оранж → жёлтое ядро (приближение чёрного тела)
  const emi = g.ramp(hot2, [
    [0, "#120200"],
    [0.3, "#7a1200"],
    [0.52, "#d5330a"],
    [0.72, "#ff7d12"],
    [1, "#ffdf7a"],
  ]);
  const emiCore = g.mix(emi, g.color("#fff3c4", "hotcore"), g.mul(core, 0.7));

  // Остывающая корка (тёмная, почти чёрная — чтобы свечение читалось)
  const crust = g.fbm(warped, 5, 5, { octaves: 5, type: "ridged", contrast: 1.5, seed: 21 });
  const crustCol = g.ramp(crust, [
    [0, "#0b0908"],
    [0.4, "#191411"],
    [0.7, "#2b231d"],
    [1, "#3e332a"],
  ]);
  const base = g.mix(crustCol, g.color("#040201", "chardark"), g.mul(cracks, 0.55));

  return g.out(
    {
      baseColor: base,
      roughness: g.minus(0.88, g.mul(cracks, 0.25)),
      height: g.minus(g.plus(g.mul(crust, 0.5), 0.25), g.mul(cracks, 0.1)),
      ao: g.minus(1, g.mul(cracks, 0.4)),
      emission: emiCore,
    },
    { emissionStrength: 9, heightScale: 0.025, ior: 1.6 },
  );
}
const lavaM = lava();
lavaM.variants = [
  { name: "Медленная корка", set: { "scroll.speedX": 0.004, "scroll.speedY": 0.002, "flick.freq": 1 } },
  { name: "Бурный поток", set: { "scroll.speedX": 0.05, "scroll.speedY": 0.03, "flick.freq": 3 } },
];

interface FlameSpec {
  id: string;
  name: string;
  /** эмиссионная рампа: тёмный → основной → средний → бело-горячий */
  dark: string;
  main: string;
  mid: string;
  hot: string;
  /** цвет глубокой подложки альбедо */
  deep: string;
  /** скорость подъёма (тайлов/с, отрицательная = вверх) */
  speedY: number;
  /** частота мерцания, Гц */
  freq: number;
}

function flame(spec: FlameSpec): MaterialGraph {
  const g = new GraphBuilder(spec.id, spec.name, CAT, {
    tiling: 1,
    tags: ["fire", "flame", "gas", "emissive", "animated"],
  });

  g.add("input.time", {}, {}, "time");
  const scroll = g.add("uv.scroll", { speedX: 0.02, speedY: spec.speedY }, { t: "time.t" }, "scroll");
  const warped = g.warp(scroll, 3, 0.11, { octaves: 3, seed: 3 });
  // Вытянутые по вертикали языки (billow): узкие по X, высокие по Y
  const flow = g.fbm(warped, 12, 3, { octaves: 4, type: "billow", contrast: 1.5, seed: 5 });

  const flick = g.add("math.wave", { freq: spec.freq, phase: 0, shape: "sine", power: 1.6 }, { in: "time.t" }, "flick");
  const gain = g.plus(g.mul(flick, 0.3), 0.7);
  const flare = g.thr(g.mul(flow, gain), 0.5, 0.12);
  const core = g.lv(flare, { inLow: 0.72, inHigh: 1, gamma: 1.3 });

  const emi = g.ramp(flare, [
    [0, spec.dark],
    [0.5, spec.main],
    [0.8, spec.mid],
    [1, spec.hot],
  ]);
  const emiCore = g.mix(emi, g.color(spec.hot, "coreColor"), g.mul(core, 0.75));

  return g.out(
    {
      baseColor: g.mix(g.color(spec.deep, "deepbase"), g.color(spec.main, "mantle"), g.mul(flow, 0.1)),
      roughness: g.minus(0.5, g.mul(flare, 0.25)),
      height: g.mul(flow, 0.35),
      emission: emiCore,
    },
    { emissionStrength: 3.6, heightScale: 0.015 },
  );
}

const FLAMES: FlameSpec[] = [
  {
    id: "fire.methane",
    name: "Пламя: метан (голубое)",
    dark: "#01102e",
    main: "#1256ff",
    mid: "#4fa0ff",
    hot: "#cdf3ff",
    deep: "#02060c",
    speedY: -0.14,
    freq: 3,
  },
  {
    id: "fire.copper",
    name: "Пламя: медь (зелёное)",
    dark: "#02150a",
    main: "#0e9e46",
    mid: "#3fe07f",
    hot: "#d2ffe0",
    deep: "#020a06",
    speedY: -0.1,
    freq: 2,
  },
  {
    id: "fire.potassium",
    name: "Пламя: калий (фиолетовое)",
    dark: "#10021f",
    main: "#6a2be2",
    mid: "#a86bff",
    hot: "#ecd9ff",
    deep: "#07020d",
    speedY: -0.12,
    freq: 4,
  },
];

export const FIRE: MaterialGraph[] = [lavaM, ...FLAMES.map(flame)];
