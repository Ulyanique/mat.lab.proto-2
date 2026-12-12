import { mulberry32 } from "./variation";
import type { FxSparks } from "./types";

/**
 * lab.fx/1 — искры: stateless GPU-частицы.
 *
 * Позиция каждой искры — закрытая форма баллистики от uniform u_time в вершинном
 * шейдере; атрибуты (точка старта на сфере объекта, seed-параметры) сеются один раз
 * через mulberry32. Отсюда: freeze-режим детерминирован, CPU в кадре — ноль,
 * «перемотка» времени бесплатна.
 */

export const FX_SCHEMA = "lab.fx/1" as const;
export const SPARKS_MAX = 600;

export const DEFAULT_SPARKS: FxSparks = {
  count: 120,
  life: 1.2,
  speed: 0.55,
  gravity: 0.9,
  size: 7,
  spread: 0.55,
  colHot: "#fff3c0",
  colCool: "#ff5a02",
  seed: 7,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? v : d;
  return Math.min(hi, Math.max(lo, n));
};

/** Нормализует параметры искр (клампы, дефолты). null — sparks отсутствуют или некорректны. */
export function normalizeSparks(raw: unknown): FxSparks | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<FxSparks>;
  return {
    count: Math.round(num(r.count, 0, SPARKS_MAX, DEFAULT_SPARKS.count)),
    life: num(r.life, 0.3, 4, DEFAULT_SPARKS.life),
    speed: num(r.speed, 0.05, 2, DEFAULT_SPARKS.speed),
    gravity: num(r.gravity, 0, 2, DEFAULT_SPARKS.gravity),
    size: num(r.size, 1, 16, DEFAULT_SPARKS.size),
    spread: num(r.spread, 0, 1, DEFAULT_SPARKS.spread),
    colHot: typeof r.colHot === "string" && HEX.test(r.colHot) ? r.colHot : DEFAULT_SPARKS.colHot,
    colCool: typeof r.colCool === "string" && HEX.test(r.colCool) ? r.colCool : DEFAULT_SPARKS.colCool,
    seed: Math.round(num(r.seed, 0, 9999, DEFAULT_SPARKS.seed)),
  };
}

export const SMOKE_MAX = 80;

export const DEFAULT_SMOKE = { count: 22, life: 3.2, rise: 0.75, size: 150, seed: 7 };

/** Нормализует параметры дыма. null — некорректный ввод. */
export function normalizeSmoke(
  raw: unknown,
): { count: number; life: number; rise: number; size: number; seed: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<import("./types").FxSmoke>;
  return {
    count: Math.round(num(r.count, 0, SMOKE_MAX, DEFAULT_SMOKE.count)),
    life: num(r.life, 1, 8, DEFAULT_SMOKE.life),
    rise: num(r.rise, 0.1, 2, DEFAULT_SMOKE.rise),
    size: num(r.size, 20, 400, DEFAULT_SMOKE.size),
    seed: Math.round(num(r.seed, 0, 9999, DEFAULT_SMOKE.seed)),
  };
}

export interface SparkAttrs {
  /** position = точка старта на сфере радиуса radius (центр в нуле), length = count*3 */
  origins: Float32Array;
  /** vec4: [смещение рождения 0..1, фактор скорости, угол-джиттер, фактор размера] */
  seeds: Float32Array;
  count: number;
}

/**
 * Строит сеяные атрибуты эмиттера: старты равномерно по сфере, параметры — из хэшей.
 * Одинаковый seed + count → побайтово одинаковые массивы (тестируется).
 */
export function buildSparkAttrs(sparks: FxSparks, radius = 0.5): SparkAttrs {
  const count = Math.max(0, Math.min(SPARKS_MAX, Math.round(sparks.count)));
  const origins = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const rng = mulberry32(sparks.seed >>> 0 || 1);
  for (let i = 0; i < count; i++) {
    // равномерная точка на сфере (Марсалья)
    const z = rng() * 2 - 1;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    const rad = radius * (0.92 + rng() * 0.06); // чуть внутрь от поверхности
    origins[i * 3] = r * Math.cos(a) * rad;
    origins[i * 3 + 1] = z * rad;
    origins[i * 3 + 2] = r * Math.sin(a) * rad;
    seeds[i * 4] = rng(); // смещение рождения в цикле
    seeds[i * 4 + 1] = rng(); // фактор скорости
    seeds[i * 4 + 2] = rng(); // угол разброса
    seeds[i * 4 + 3] = 0.5 + rng() * 0.9; // фактор размера
  }
  return { origins, seeds, count };
}
