import { describe, expect, it } from "vitest";
import { gauss, mulberry32, pick, randomSeed, tri } from "./src/rng";

describe("labs-rng (референс LABS)", () => {
  it("mulberry32 детерминирован", () => {
    const a = [...Array.from({ length: 5 }, () => 0)].map(() => mulberry32(42)());
    const b = [...Array.from({ length: 5 }, () => 0)].map(() => mulberry32(42)());
    expect(a).toEqual(b);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("разные seed — разные последовательности", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it("tri в диапазоне −1…1, pick возвращает элемент", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 100; i++) {
      const v = tri(r);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(["a", "b", "c"]).toContain(pick(r, ["a", "b", "c"]));
  });

  it("gauss конечен, randomSeed в конвенции 0…9999", () => {
    const r = mulberry32(9);
    for (let i = 0; i < 50; i++) expect(Number.isFinite(gauss(r))).toBe(true);
    for (let i = 0; i < 50; i++) {
      const s = randomSeed();
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(9999);
    }
  });
});
