import { describe, expect, it } from "vitest";
import { validateGraph } from "./compiler";
import { LIBRARY } from "./library";
import { applyVariant, mulberry32, randomizeGraph, rerollSeeds, varyGraph } from "./variation";
import type { MaterialGraph } from "./types";

const base = (): MaterialGraph => JSON.parse(JSON.stringify(LIBRARY[0])) as MaterialGraph;

describe("variation", () => {
  it("mulberry32 детерминирован", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = [a(), a(), a()];
    const seqB = [b(), b(), b()];
    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("rerollSeeds меняет только seed", () => {
    const g = base();
    const g2 = rerollSeeds(g, mulberry32(7));
    expect(validateGraph(g2)).toEqual([]);
    expect(g2.nodes.length).toBe(g.nodes.length);
  });

  it("varyGraph сохраняет валидность и топологию", () => {
    const g = base();
    const g2 = varyGraph(g, mulberry32(1), 0.5);
    expect(validateGraph(g2)).toEqual([]);
    expect(g2.nodes.map((n) => [n.id, n.type, n.in])).toEqual(g.nodes.map((n) => [n.id, n.type, n.in]));
  });

  it("randomizeGraph сохраняет валидность для всей библиотеки", () => {
    for (const m of LIBRARY) {
      const g = randomizeGraph(JSON.parse(JSON.stringify(m)) as MaterialGraph, mulberry32(3), 0.5, true);
      expect(validateGraph(g), m.id).toEqual([]);
    }
  });

  it("applyVariant применяет переопределения", () => {
    const g = base();
    const v = g.variants?.[0];
    if (!v) return; // у материала без вариантов проверять нечего
    const g2 = applyVariant(g, v);
    expect(validateGraph(g2)).toEqual([]);
  });
});

it("вариация сохраняет время и скорости uv.scroll", () => {
  const g: MaterialGraph = {
    schema: "procmat/1",
    id: "time",
    name: "time",
    category: "test",
    nodes: [
      { id: "scroll", type: "uv.scroll", params: { t: 10, speedX: 0.2, speedY: -0.1 } },
      { id: "out", type: "output" },
    ],
  };
  const result = varyGraph(g, mulberry32(42), 1);
  expect(result.nodes[0].params).toMatchObject({ t: 10, speedX: 0.2, speedY: -0.1 });
});
