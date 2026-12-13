import type { MaterialGraph } from "./types";

/**
 * Порог перехода кг/дм³ → кг/м³ по решению LABS DECISIONS D-4 (LABS-019, PR-12):
 * самый плотный элемент — осмий (22,59 г/см³), а конструкционных/каталожных материалов
 * легче 30 кг/м³ в обмене нет. Значения (0, 30) при чтении считаются старой записью в кг/дм³.
 */
export const LEGACY_DENSITY_THRESHOLD_KG_M3 = 30;
export const MAX_DENSITY_KG_M3 = 25000;

export interface NormalizedDensity {
  densityKgM3: number;
  convertedFromKgDm3: boolean;
}

/** Приводит входную плотность к СИ (кг/м³); 0 означает «плотность не задана». */
export function normalizeDensityKgM3(raw: unknown): NormalizedDensity {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return { densityKgM3: 0, convertedFromKgDm3: false };
  }
  if (raw < LEGACY_DENSITY_THRESHOLD_KG_M3) {
    const scaled = Math.round(raw * 1e6) / 1e3;
    return { densityKgM3: Math.min(scaled, MAX_DENSITY_KG_M3), convertedFromKgDm3: true };
  }
  return { densityKgM3: Math.min(raw, MAX_DENSITY_KG_M3), convertedFromKgDm3: false };
}

/** Расчёт массы детали в граммах: V (мм³) × ρ (кг/м³) × 10⁻⁶ (DECISIONS D-4). */
export function computeMassGrams(volumeMm3: number, densityKgM3: number): number {
  if (!Number.isFinite(volumeMm3) || !Number.isFinite(densityKgM3) || volumeMm3 <= 0 || densityKgM3 <= 0) {
    return 0;
  }
  return volumeMm3 * densityKgM3 * 1e-6;
}

/** Страховка читателя (D-4 / PR-12) при импорте старых графов procmat/1 с density в кг/дм³. */
export function upgradeGraphDensity(graph: MaterialGraph): { graph: MaterialGraph; converted: boolean } {
  const outIndex = graph.nodes.findIndex((n) => n.type === "output");
  if (outIndex < 0) return { graph, converted: false };
  const out = graph.nodes[outIndex];
  const raw = out.params?.density;
  const norm = normalizeDensityKgM3(raw);
  if (!norm.convertedFromKgDm3) return { graph, converted: false };
  const nodes = graph.nodes.slice();
  nodes[outIndex] = { ...out, params: { ...out.params, density: norm.densityKgM3 } };
  const next: MaterialGraph & { exchangeAppearance?: Record<string, unknown> } = { ...graph, nodes };
  if (next.exchangeAppearance && typeof next.exchangeAppearance.density === "number") {
    next.exchangeAppearance = {
      ...next.exchangeAppearance,
      density: normalizeDensityKgM3(next.exchangeAppearance.density).densityKgM3,
    };
  }
  return { graph: next, converted: true };
}

/**
 * Справочные объёмные плотности встроенной библиотеки PROCMAT в кг/м³ (СИ, И-8).
 * Для газовых пламён, тонких плёнок и покрытий без заданной подложки указан 0
 * («объёмная плотность не задана» — поле density опускается в material.json).
 */
export const REFERENCE_DENSITY_KG_M3: Record<string, number> = {
  // Дерево (воздушно-сухая древесина ~12 % влажности)
  "wood.oak": 720,
  "wood.walnut": 640,
  "wood.pine": 520,
  "wood.birch": 650,
  "wood.cherry": 600,
  "wood.ebony": 1120,
  "wood.planks": 700,
  "wood.weathered": 560,

  // Металлы и конструкционные сплавы (согласовано с каталогами parts.lab)
  "metal.gold": 19320,
  "metal.silver": 10490,
  "metal.copper": 8960,
  "metal.brass": 8450,
  "metal.aluminum": 2700,
  "metal.steel": 7900,
  "metal.chrome": 7190,
  "metal.titanium": 4500,
  "metal.blued": 7850,
  "metal.castiron": 7200,
  "metal.galvanized": 7850,
  "metal.hammered": 8960,
  "metal.rust": 7850,
  "metal.patina": 8960,
  "metal.corrugated": 7850,
  "metal.carbon": 1600,
  "metal.foil": 2700,

  // Стекло, кристаллы и жидкости
  "glass.clear": 2500,
  "glass.frosted": 2500,
  "glass.bottle": 2500,
  "glass.amber": 2500,
  "glass.cobalt": 2500,
  "glass.reeded": 2500,
  "glass.cathedral": 2500,
  "glass.drops": 2500,
  "liquid.water": 1000,
  "liquid.sea": 1025,
  "glass.ice": 917,
  "glass.frost": 400,
  "glass.bubble": 0,
  "glass.honey": 1420,
  "glass.crystal": 3510,

  // Камень, керамика и строительные материалы
  "stone.granite": 2650,
  "stone.carrara": 2710,
  "stone.nero": 2710,
  "stone.verde": 2680,
  "stone.basalt": 2900,
  "stone.sandstone": 2300,
  "stone.slate": 2750,
  "stone.concrete": 2400,
  "stone.asphalt": 2350,
  "stone.cobble": 2650,
  "stone.brick": 1800,
  "stone.subway": 2300,
  "stone.terracotta": 2000,
  "stone.blacktile": 2400,
  "stone.terrazzo": 2500,
  "stone.plaster": 1600,

  // Земля, сыпучие породы и твёрдое топливо
  "earth.coal": 1350,
  "earth.embers": 400,
  "earth.lava": 2700,
  "earth.soil": 1400,
  "earth.sand": 1600,
  "earth.gravel": 1700,
  "earth.snow": 300,
  "earth.cracked": 1500,

  // Кожа, текстиль, полимеры и органика
  "leather.brown": 950,
  "leather.black": 950,
  "leather.tan": 950,
  "fabric.denim": 520,
  "fabric.linen": 480,
  "fabric.velvet": 450,
  "synth.rubber": 1200,
  "synth.plastic": 1180,
  "synth.abs": 1050,
  "synth.carpaint": 0,
  "synth.cardboard": 690,
  "synth.cork": 240,
  "synth.wax": 900,
  "synth.porcelain": 2400,
  "synth.pearl": 2700,

  // Огонь и расплавы
  "fire.lava": 2700,
  "fire.methane": 0,
  "fire.copper": 0,
  "fire.potassium": 0,
};
