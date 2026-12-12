import { normalizeDensityKgM3 } from "./density";
import type { MaterialGraph, NodeData, ParamValue } from "./types";

/**
 * Конвертер LABS И-9: каталог материалов parts.lab (appearance-подмножество,
 * референс parts.lab.proto-2 materials.json) → пресеты procmat/1 для mat.lab.
 *
 * Строит простой граф: базовый цвет + процедурное зерно (шероховатость/высота)
 * + пятнистость (fBm). Плотность (density, кг/м³) переносится в output-ноду —
 * сквозное поле LABS для расчёта массы деталей.
 */

export interface PartsMaterialDef {
  name?: string;
  color: string;
  metalness?: number;
  roughness?: number;
  density?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  sheenColor?: string;
  iridescence?: number;
  iridescenceIOR?: number;
  iridescenceThickness?: [number, number];
  specularIntensity?: number;
  micro?: {
    scale?: number;
    bump?: number;
    rough?: number;
    mottle?: number;
    mottleAmp?: number;
    turned?: number;
  };
}

export interface PartsConvertResult {
  graph: MaterialGraph | null;
  warnings: string[];
  errors: string[];
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const hex = (v: unknown, d: string): string =>
  typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : d;

export function partsToProcmat(id: string, def: PartsMaterialDef): PartsConvertResult {
  const warnings: string[] = [];
  const errors: string[] = [];
  const warn = (s: string) => warnings.push(s);

  if (!/^#[0-9a-fA-F]{6}$/.test(String(def.color))) {
    errors.push(`${id}: цвет ${JSON.stringify(def.color)} не hex #rrggbb`);
    return { graph: null, warnings, errors };
  }
  const micro = def.micro ?? {};
  const hasMicro = micro.scale !== undefined || micro.bump !== undefined || micro.rough !== undefined;

  const nodes: NodeData[] = [];
  const base = hex(def.color, "#808080");
  nodes.push({ id: "base", type: "input.color", pos: [40, 40], params: { color: base } });

  // зерно: шероховатость/высота
  const grainScale = clamp(Math.round(num(micro.scale, 24)), 8, 4096);
  nodes.push({
    id: "grain",
    type: "noise.grain",
    pos: [40, 220],
    params: { scale: grainScale, smooth: true, seed: 7 },
  });

  const rough = num(def.roughness, 0.5);
  const roughVar = clamp(num(micro.rough, 0.08), 0, 0.5);
  let roughnessLink: string | undefined;
  if (hasMicro && roughVar > 0.001) {
    nodes.push({
      id: "rvar",
      type: "math.levels",
      pos: [300, 220],
      params: { inLow: 0, inHigh: 1, gamma: 1, outLow: -roughVar, outHigh: roughVar, clamp: false },
      in: { in: "grain.value" },
    });
    nodes.push({
      id: "rough",
      type: "math.op",
      pos: [560, 220],
      params: { op: "add", clamp: true, b: clamp(rough, 0, 1) },
      in: { a: "rvar.value" },
    });
    roughnessLink = "rough.value";
  }

  // пятнистость: низкочастотный fBm модулирует яркость базового цвета
  let colorLink = "base.color";
  const mottleAmp = num(micro.mottleAmp, 0);
  if (mottleAmp > 0.001) {
    const mottleFreq = clamp(Math.round(num(micro.mottle, 3)), 1, 64);
    nodes.push({
      id: "mottle",
      type: "noise.fbm",
      pos: [40, 420],
      params: { scaleX: mottleFreq, scaleY: mottleFreq, octaves: 3, gain: 0.5, type: "fbm", contrast: 1.5, seed: 11 },
    });
    nodes.push({
      id: "mfac",
      type: "math.levels",
      pos: [300, 420],
      params: { inLow: 0, inHigh: 1, gamma: 1, outLow: 0, outHigh: clamp(mottleAmp * 10, 0, 1), clamp: true },
      in: { in: "mottle.value" },
    });
    nodes.push({
      id: "dark",
      type: "color.adjust",
      pos: [300, 560],
      params: { hue: 0, sat: 1, val: clamp(1 - mottleAmp * 2, 0.1, 3), contrast: 1, gamma: 1 },
      in: { in: "base.color" },
    });
    nodes.push({
      id: "cmix",
      type: "color.mix",
      pos: [560, 460],
      params: { mode: "mix", clamp: true },
      in: { a: "base.color", b: "dark.color", fac: "mfac.value" },
    });
    colorLink = "cmix.color";
  }

  // высота: зерно + следы точения
  let heightLink: string | undefined;
  const turned = num(micro.turned, 0);
  if (turned > 0.001) {
    warn(`micro.turned=${turned} → gradient.linear по Y (приближение: следы точения концентрические)`);
    nodes.push({
      id: "turn",
      type: "gradient.linear",
      pos: [40, 640],
      params: { axis: "y", mode: "tri", freq: clamp(Math.round(turned), 1, 64), phase: 0 },
    });
    nodes.push({
      id: "hmix",
      type: "math.op",
      pos: [560, 640],
      params: { op: "avg", clamp: true },
      in: { a: "grain.value", b: "turn.value" },
    });
    heightLink = "hmix.value";
  } else if (num(micro.bump, 0) > 0.0001) {
    heightLink = "grain.value";
  }

  const normDensity = normalizeDensityKgM3(def.density);
  if (normDensity.convertedFromKgDm3) {
    warn(
      `density=${def.density} (< 30) интерпретирована как кг/дм³ и переведена в ${normDensity.densityKgM3} кг/м³ (D-4)`,
    );
  }
  const params: Record<string, ParamValue> = {
    metalness: clamp(num(def.metalness, 0), 0, 1),
    ior: 1.5,
    specularIntensity: clamp(num(def.specularIntensity, 1), 0, 1),
    clearcoat: clamp(num(def.clearcoat, 0), 0, 1),
    clearcoatRoughness: clamp(num(def.clearcoatRoughness, 0.2), 0, 1),
    sheen: clamp(num(def.sheen, 0), 0, 1),
    iridescence: clamp(num(def.iridescence, 0), 0, 1),
    iridescenceIOR: clamp(num(def.iridescenceIOR, 1.3), 1, 2.5),
    iridMax: clamp(num(def.iridescenceThickness?.[1], 400), 0, 1200),
    density: normDensity.densityKgM3,
  };
  if (hasMicro) {
    params.heightScale = clamp(num(micro.bump, 0.004) * 50, 0.002, 0.3);
    if (num(micro.bump, 0) * 50 > 0.3) warn(`micro.bump=${micro.bump} обрезан до heightScale=0.3`);
  }
  if (def.sheenColor && /^#[0-9a-fA-F]{6}$/.test(def.sheenColor)) params.sheenColor = def.sheenColor.toLowerCase();

  if (!roughnessLink) params.roughness = clamp(rough, 0, 1);

  const out: NodeData = {
    id: "out",
    type: "output",
    pos: [900, 300],
    params,
    in: {
      baseColor: colorLink,
      ...(roughnessLink ? { roughness: roughnessLink } : {}),
      ...(heightLink ? { height: heightLink } : {}),
    } satisfies Record<string, string>,
  };
  nodes.push(out);

  const graph: MaterialGraph = {
    schema: "procmat/1",
    id: `parts.${id}`,
    name: def.name ?? id,
    category: "Покрытия (parts)",
    tags: ["labs", "parts", "exchange"],
    tiling: 1,
    nodes,
  };
  return { graph, warnings, errors };
}

/** Каталог materials.json parts.lab → список пресетов */
export function partsCatalogToProcmat(catalog: Record<string, PartsMaterialDef>): PartsConvertResult[] {
  return Object.entries(catalog).map(([id, def]) => partsToProcmat(id, def));
}
