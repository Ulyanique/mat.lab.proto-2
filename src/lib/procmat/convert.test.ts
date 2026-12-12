import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileGraph, validateGraph } from "./compiler";
import { matgenToProcmat } from "./convert";

const FIXTURES = new URL("../../../exchange/matgen/", import.meta.url);
const files = readdirSync(FIXTURES).filter((f) => f.endsWith(".json") && f !== "index.json");

/**
 * И-7 (LABS): конвертер matgen → procmat обязан переводить ВСЕ 63 материала
 * mat.lab.proto-1 в структурно валидные графы procmat/1.
 */
describe("convert: matgen → procmat", () => {
  it("конвертирует все фикстуры в валидные компилируемые графы", () => {
    let totalWarnings = 0;
    for (const f of files) {
      const raw = JSON.parse(readFileSync(new URL(f, FIXTURES), "utf8"));
      const r = matgenToProcmat(raw);
      expect(r.errors, `${f}: ${r.errors.join("; ")}`).toEqual([]);
      expect(r.graph, f).toBeTruthy();
      expect(validateGraph(r.graph!), `${f}: ${validateGraph(r.graph!).join("; ")}`).toEqual([]);
      expect(() => compileGraph(r.graph!), f).not.toThrow();
      totalWarnings += r.warnings.length;
    }
    // приближения зафиксированы в warnings, но их не должно быть запредельно много
    expect(totalWarnings).toBeGreaterThan(0);
    expect(totalWarnings).toBeLessThan(350);
  });

  it("wood_oak: tiling, phys и autoAO переносятся", () => {
    const raw = JSON.parse(readFileSync(new URL("wood_oak.json", FIXTURES), "utf8"));
    const r = matgenToProcmat(raw);
    expect(r.graph!.tiling).toBe(1);
    const out = r.graph!.nodes.find((n) => n.type === "output")!;
    expect(out.params!.ior).toBeCloseTo(1.5);
    expect(out.params!.clearcoat).toBeCloseTo(0.12);
    expect(out.params!.specularIntensity).toBeCloseTo(0.7);
    // autoAO 0.6 + подключённый ao → filter.ao не нужен
    expect(r.graph!.nodes.find((n) => n.type === "filter.ao")).toBeUndefined();
  });

  it("autoAO без подключения ao синтезирует filter.ao", () => {
    const doc = {
      schema: "procmat/1",
      id: "t",
      name: "t",
      category: "t",
      phys: { autoAO: 0.6, relief: 0.03, tiling: 1 },
      nodes: [
        { id: "n", type: "noise", params: { scaleX: 4, scaleY: 4, octaves: 4, gain: 0.5, mode: "fBm", seed: 1 } },
        {
          id: "h",
          type: "levels",
          params: { inMin: 0, inMax: 1, gamma: 1, outMin: 0, outMax: 1, clamp: true },
          inputs: { v: { node: "n", out: "value" } },
        },
        {
          id: "out",
          type: "output",
          inputs: { color: { node: "n", out: "value" }, height: { node: "h", out: "out" } },
        },
      ],
    };
    const r = matgenToProcmat(doc);
    expect(r.errors).toEqual([]);
    const ao = r.graph!.nodes.find((n) => n.type === "filter.ao");
    expect(ao).toBeTruthy();
    const out = r.graph!.nodes.find((n) => n.type === "output")!;
    expect(out.in?.ao).toBe(`${ao!.id}.ao`);
  });

  it("рамп matgen {pos,color} → procmat {p,c}", () => {
    const raw = JSON.parse(readFileSync(new URL("wood_oak.json", FIXTURES), "utf8"));
    const r = matgenToProcmat(raw);
    const rampNode = r.graph!.nodes.find((n) => n.type === "color.ramp")!;
    const stops = rampNode.params!.ramp as { p: number; c: string }[];
    expect(stops.length).toBeGreaterThanOrEqual(2);
    for (const s of stops) {
      expect(s.c).toMatch(/^#[0-9a-f]{6}$/);
      expect(s.p).toBeGreaterThanOrEqual(0);
      expect(s.p).toBeLessThanOrEqual(1);
    }
  });

  it("связи переписываются в формат id.out", () => {
    const raw = JSON.parse(readFileSync(new URL("wood_oak.json", FIXTURES), "utf8"));
    const r = matgenToProcmat(raw);
    for (const n of r.graph!.nodes) {
      for (const l of Object.values(n.in ?? {})) {
        expect(l).toMatch(/^[A-Za-z0-9_.]+\.[A-Za-z0-9_]+$/);
      }
    }
  });

  it("не-документ даёт ошибку, а не исключение", () => {
    expect(matgenToProcmat(null).errors.length).toBeGreaterThan(0);
    expect(matgenToProcmat({}).errors.length).toBeGreaterThan(0);
  });
});
