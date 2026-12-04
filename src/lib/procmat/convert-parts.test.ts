import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileGraph, validateGraph } from "./compiler";
import { partsCatalogToProcmat } from "./convert-parts";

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

  it("density переносится в output-ноду (сквозное поле LABS)", () => {
    const [first] = partsCatalogToProcmat(catalog as never);
    const out = first.graph!.nodes.find((n) => n.type === "output")!;
    expect(typeof out.params!.density).toBe("number");
    expect(out.params!.density).toBeGreaterThan(0);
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
