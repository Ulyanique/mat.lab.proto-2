/**
 * LABS rng — общий детерминированный ГПСЧ экосистемы.
 *
 * Референс-реализация (стандарт §3): mulberry32. Копируется в проекты
 * как есть; семантика идентична src/lib/procmat/variation.ts (mat.lab).
 */

/** Детерминированный ГПСЧ: seed — целое 0…2^32-1 (конвенция LABS: 0…9999) */
export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Случайный seed по конвенции LABS (0…9999) */
export function randomSeed(): number {
  return Math.floor(Math.random() * 10000);
}

/** Треугольное распределение −1…1 (мягкая вариация вокруг текущего значения) */
export const tri = (r: Rng) => r() + r() - 1;

/** Гаусс ~N(0,1) (Бокс — Мюллер) */
export function gauss(r: Rng): number {
  const u = Math.max(r(), 1e-9);
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Случайный элемент массива */
export function pick<T>(r: Rng, arr: readonly T[]): T {
  return arr[Math.floor(r() * arr.length)];
}

export const LABS_SEED_MAX = 9999;
