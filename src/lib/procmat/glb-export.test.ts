import { describe, expect, it } from "vitest";
import { combineAlpha, createGlb, planGlb } from "./glb-export";
import type { MaterialGraph } from "./types";

const graph = (): MaterialGraph => ({
  schema: "procmat/1",
  id: "test",
  name: "Тест",
  category: "Тест",
  nodes: [{ id: "out", type: "output" }],
});
describe("GLB export planning", () => {
  it("plans core PBR with one packed ORM", () => {
    const p = planGlb(graph(), 2, 22);
    expect(p.maps).toEqual(["color", "normal", "orm"]);
    expect(p.alphaMode).toBe("opaque");
    expect(p.emissiveIntensity).toBe(0);
  });
  it("exports separate alpha and emissive when needed, reports clipped HDR and effects", () => {
    const g = graph();
    g.nodes[0].params = {
      alphaMode: "mask",
      alphaCutoff: 0.25,
      emission: "#ff0000",
      emissionStrength: 3,
      normalStrength: 1.6,
      doubleSided: true,
    };
    const p = planGlb(g, 3, 25);
    expect(p.maps).toEqual(["color", "normal", "orm", "opacity", "emission"]);
    expect(p).toMatchObject({
      alphaMode: "mask",
      alphaCutoff: 0.25,
      emissiveIntensity: 1,
      normalStrength: 1.6,
      doubleSided: true,
    });
    expect(p.warnings.join(" ")).toMatch(/HDR/);
    g.nodes[0].params.emissionStrength = 0.3;
    expect(planGlb(g, 3, 25).emissiveIntensity).toBe(0.3);
  });
  it("includes connected emission, even if the constant is black", () => {
    const g = graph();
    g.nodes.unshift({ id: "value", type: "input.value" });
    g.nodes[1].in = { emission: "value" };
    expect(planGlb(g, 1, 100).maps).toContain("emission");
  });
  it("rejects bad graphs, scales and tiling and missing map assets", async () => {
    expect(() => planGlb(graph(), 0, 100)).toThrow();
    expect(() => planGlb(graph(), 1, NaN)).toThrow();
    const bad = graph();
    bad.nodes = [];
    expect(() => planGlb(bad, 1, 1)).toThrow();
    await expect(createGlb(graph(), 1, 1, {})).rejects.toThrow(/basecolor/);
  });
  it("packs linear opacity into basecolor alpha without changing RGB", () => {
    const c = new Uint8ClampedArray([10, 20, 30, 255, 255, 128, 0, 255]);
    combineAlpha(c, new Uint8ClampedArray([0, 2, 3, 255, 127, 1, 2, 255]));
    expect([...c]).toEqual([10, 20, 30, 0, 255, 128, 0, 127]);
    expect(() => combineAlpha(c, new Uint8ClampedArray(4))).toThrow();
  });
});
