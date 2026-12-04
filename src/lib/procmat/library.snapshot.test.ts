import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIBRARY } from "./library";

/**
 * Тест консистентности снапшота обмена LABS (materials/*.json).
 * Снапшот генерируется `npm run export:library` из кода библиотеки;
 * если тест падает — библиотека изменилась, нужно перегенерировать снапшот.
 */
describe("materials/ снапшот (обмен LABS)", () => {
  it("содержит index.json с корректным счётчиком", () => {
    const index = JSON.parse(readFileSync(new URL("../../../materials/index.json", import.meta.url), "utf8")) as {
      schema: string;
      count: number;
      materials: { id: string; file: string }[];
    };
    expect(index.schema).toBe("procmat/1");
    expect(index.materials.length).toBe(index.count);
  });

  it("каждый материал библиотеки есть в снапшоте и совпадает с ним", () => {
    for (const m of LIBRARY) {
      const raw = readFileSync(new URL(`../../../materials/${m.id}.json`, import.meta.url), "utf8");
      const doc = JSON.parse(raw);
      expect(doc, m.id).toEqual(m);
    }
  });

  it("index.json не содержит лишних материалов", () => {
    const index = JSON.parse(readFileSync(new URL("../../../materials/index.json", import.meta.url), "utf8")) as {
      materials: { id: string }[];
    };
    const ids = new Set(LIBRARY.map((m) => m.id));
    for (const e of index.materials) expect(ids.has(e.id), e.id).toBe(true);
    expect(index.materials.length).toBe(LIBRARY.length);
  });
});
