import { GraphBuilder } from "../graph";
import type { MaterialGraph } from "../types";

/**
 * Горящие материалы (LABS-022): анимированная эмиссия поверх статичного procmat/1.
 * Целевой показ — ACES-тонмаппинг (roll-off бережёт насыщенность ярких ядер).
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
  // Два слоя движения: корка дрейфует медленно, расплав под ней бежит быстрее
  const drift = g.add("uv.scroll", { speedX: 0.008, speedY: 0.004 }, { t: "time.t" }, "drift");
  const under = g.add("uv.scroll", { speedX: 0.022, speedY: -0.012 }, { t: "time.t" }, "under");

  // Варп корки (лёгкий — плиты должны оставаться читаемыми)
  const warped = g.warp(drift, 3, 0.05, { octaves: 3, seed: 11 });

  // Плиты корки (крупные, рваные)
  const plates = g.cell(warped, 6, 6, { jitter: 0.95, metric: "euclid", seed: 7 });

  // Переменная ширина трещин: край вороного сравнивается с шумовым полем
  const widthField = g.mul(g.fbm(drift, 5, 5, { octaves: 3, contrast: 1.2, seed: 17 }), 0.075);
  const dEdge = g.op("sub", `${plates}.edge`, widthField);
  const cracks = g.inv(g.thr(dEdge, 0.042, 0.055));

  // Зоны активности: крупные области тёплые или запечённые
  const zone = g.lv(g.fbm(drift, 2, 2, { octaves: 3, contrast: 1.8, seed: 41 }), { inLow: 0.42, inHigh: 0.78 });

  // Прорывы (весты): небольшие озёра-проливы, где расплав выходит наружу
  const vents = g.spots(warped, 5, 5, { density: 0.3, rmin: 0.03, rmax: 0.13, soft: 0.5, seed: 23 });
  const ventMask = g.mul(`${vents}.dome`, zone);
  // Волосяные трещины второго порядка: темнеют и углубляются, почти не светятся
  const platesB = g.cell(warped, 16, 16, { jitter: 0.85, metric: "euclid", seed: 61 });
  const hairline = g.inv(g.thr(`${platesB}.edge`, 0.04, 0.03));

  // Мерцание и подтёк тепла вокруг трещин
  const flick = g.add("math.wave", { freq: 2, phase: 0, shape: "sine", power: 1.4 }, { in: "time.t" }, "flick");
  const flickN = g.plus(g.mul(flick, 0.3), 0.7);
  const halo = g.add("filter.blur", { radius: 16 }, { in: cracks });

  // Бегущие полосы расплава под коркой (свой слой движения — параллакс)
  const streaks = g.fbm(under, 10, 3, { octaves: 3, type: "billow", contrast: 1.4, seed: 53 });
  const flowGlow = g.plus(g.mul(streaks, 0.65), 0.35);
  const heatCore = g.mul(cracks, g.mul(g.op("max", g.mul(zone, 0.95), flowGlow), 0.85));
  const hotA = g.mul(heatCore, flickN);
  const hotB = g.mul(ventMask, g.mul(flickN, 1.1));
  const hotHalo = g.mul(g.mul(halo, zone), g.mul(flickN, 0.35));
  const hot = g.op("max", g.op("max", hotA, hotB), hotHalo);
  const hairHot = g.mul(hairline, g.mul(zone, 0.12));
  const hotFinal = g.op("max", hot, hairHot);
  const core = g.mul(hotFinal, hotFinal);

  // Свечение: широкая красная кайма, горячее бело-жёлтое ядро в трещинах
  const emi = g.ramp(hotFinal, [
    [0, "#000000"],
    [0.14, "#170200"],
    [0.34, "#7c1202"],
    [0.55, "#c92a02"],
    [0.75, "#ff5a02"],
    [0.9, "#ffa41e"],
    [1, "#ffe08a"],
  ]);
  const emiCore = g.mix(emi, g.color("#ffe9b0", "hotcore"), g.mul(core, 0.5));

  // Корка: почти чёрная, с пепельно-серым налётом; в трещинах — обугленная
  const crust = g.fbm(warped, 6, 6, { octaves: 5, type: "ridged", contrast: 1.6, seed: 21 });
  const ash = g.fbm(drift, 3, 3, { octaves: 3, contrast: 1.3, seed: 37 });
  const crustCol = g.ramp(crust, [
    [0, "#0a0807"],
    [0.5, "#181310"],
    [1, "#262019"],
  ]);
  const base = g.mix(crustCol, g.color("#45403a", "ash"), g.mul(ash, 0.35));
  const base2 = g.mix(base, g.color("#020101", "char"), g.mul(g.op("max", cracks, hairline), 0.5));

  const out = g.out(
    {
      baseColor: base2,
      roughness: g.minus(0.9, g.mul(hot, 0.45)),
      height: g.minus(g.plus(g.mul(crust, 0.5), 0.25), g.mul(g.op("max", cracks, hairline), 0.25)),
      ao: g.minus(1, g.mul(g.op("max", cracks, hairline), 0.55)),
      emission: emiCore,
    },
    { emissionStrength: 2.6, heightScale: 0.03, normalStrength: 1.6, ior: 1.6 },
  );
  // Искры lab.fx/1: stateless GPU-частицы, баллистика от u_time (freeze-детерминизм)
  out.fx = {
    schema: "lab.fx/1",
    sparks: {
      count: 140,
      life: 1.1,
      speed: 0.5,
      gravity: 1.0,
      size: 6,
      spread: 0.6,
      colHot: "#fff3c0",
      colCool: "#ff5a02",
      seed: 11,
    },
    smoke: { count: 22, life: 3.2, rise: 0.75, size: 150, seed: 11 },
  };
  // Рекомендация показа: ACES (roll-off бережёт насыщенность) + тёмный фон + bloom
  out.view = { tone: "aces", background: "dark", bloom: true };
  return out;
}
const lavaM = lava();
lavaM.variants = [
  {
    name: "Медленная корка",
    set: {
      "drift.speedX": 0.003,
      "drift.speedY": 0.001,
      "under.speedX": 0.008,
      "under.speedY": -0.004,
      "flick.freq": 1,
    },
  },
  {
    name: "Бурный поток",
    set: { "drift.speedX": 0.02, "drift.speedY": 0.012, "under.speedX": 0.06, "under.speedY": -0.03, "flick.freq": 3 },
  },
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

  const out = g.out(
    {
      baseColor: g.mix(g.color(spec.deep, "deepbase"), g.color(spec.main, "mantle"), g.mul(flow, 0.1)),
      roughness: g.minus(0.5, g.mul(flare, 0.25)),
      height: g.mul(flow, 0.35),
      emission: emiCore,
    },
    { emissionStrength: 3.6, heightScale: 0.015 },
  );
  out.view = { tone: "aces", background: "dark", bloom: true };
  return out;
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
