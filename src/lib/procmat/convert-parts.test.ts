import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileGraph, validateGraph } from "./compiler";
import { partsCatalogToProcmat, partsToProcmat } from "./convert-parts";

/**
 * И-9 (LABS): конвертер каталога parts.lab (appearance-подмножество) → пресеты procmat/1.
 * Все 20 материалов parts.lab.proto-2 обязаны превращаться в валидные компилируемые графы.
 */
describe("convert: parts.lab → procmat пресеты", () => {
  const catalog = JSON.parse(
    readFileSync(new URL("../../../exchange/parts/materials.json", import.meta.url), "utf8"),
  ) as Record<string, { name?: string; color: string; density?: number; micro?: Record<string, number> }>;

  it("каталог фикстур содержит 20 покрытий", () => {
    expect(Object.keys(catalog).length).toBe(20);
  });

  it("все покрытия конвертируются в валидные компилируемые графы", () => {
    const results = partsCatalogToProcmat(catalog as never);
    for (const r of results) {
      expect(r.errors, r.graph?.id ?? "?").toEqual([]);
      expect(validateGraph(r.graph!), `${r.graph?.id}: ${validateGraph(r.graph!).join("; ")}`).toEqual([]);
      expect(() => compileGraph(r.graph!), r.graph?.id).not.toThrow();
    }
  });

  it("density переносится в output-ноду в СИ (кг/м³, DECISIONS D-4) и совпадает со снапшотом out-parts", () => {
    const results = partsCatalogToProcmat(catalog as never);
    for (const r of results) {
      const out = r.graph!.nodes.find((n) => n.type === "output")!;
      const d = out.params!.density as number;
      expect(typeof d).toBe("number");
      expect(d, r.graph!.id).toBeGreaterThanOrEqual(1000);
      expect(d, r.graph!.id).toBeLessThanOrEqual(25000);
      const snap = JSON.parse(
        readFileSync(new URL(`../../../exchange/out-parts/${r.graph!.id}.json`, import.meta.url), "utf8"),
      );
      expect(snap).toEqual(r.graph);
    }
    const zinc = results.find((r) => r.graph!.id === "parts.zinc_blue")!;
    expect(zinc.graph!.nodes.find((n) => n.type === "output")!.params!.density).toBe(7850);
    const alreadySi = partsToProcmat("steel_si", { name: "Сталь СИ", color: "#808080", density: 7850 });
    expect(alreadySi.graph!.nodes.find((n) => n.type === "output")!.params!.density).toBe(7850);
    expect(alreadySi.warnings).toEqual([]);
  });

  it("id и категория по конвенции обмена", () => {
    const results = partsCatalogToProcmat(catalog as never);
    for (const r of results) {
      expect(r.graph!.id).toMatch(/^parts\.[a-z0-9_]+$/);
      expect(r.graph!.category).toBe("Покрытия (parts)");
      expect(r.graph!.tags).toContain("labs");
    }
  });
});
