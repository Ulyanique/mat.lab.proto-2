import { describe, expect, it } from "vitest";
import { CATEGORIES, ENTRIES, filterEntries, origin, parseParams } from "./data";

describe("gallery: снапшот библиотеки", () => {
  it("все материалы вшиты и валидны по форме (procmat + parts)", () => {
    expect(ENTRIES.length).toBeGreaterThanOrEqual(83);
    expect(ENTRIES.filter((e) => e.id.startsWith("parts.")).length).toBeGreaterThanOrEqual(20);
    for (const e of ENTRIES) {
      expect(e.id).toBeTruthy();
      expect(e.name).toBeTruthy();
      expect(Array.isArray(e.graph.nodes)).toBe(true);
    }
  });
  it("категории покрывают все записи, сортировка детерминирована", () => {
    const sum = CATEGORIES.reduce((n, c) => n + ENTRIES.filter((e) => e.category === c).length, 0);
    expect(sum).toBe(ENTRIES.length);
    expect([...ENTRIES].sort((a, b) => a.id.localeCompare(b.id)).map((e) => e.id)).not.toEqual(
      ENTRIES.map((e) => e.id),
    ); // сортировка — по категории/имени, не по id
  });
  it("parts-покрытия помечены происхождением parts.lab", () => {
    const parts = ENTRIES.filter((e) => e.id.startsWith("parts."));
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every((e) => origin(e.id) === "parts.lab")).toBe(true);
    expect(origin("fire.lava")).toBe("procmat");
  });
  it("огневые материалы несут подсказку показа {aces, dark, bloom}", () => {
    const fire = ENTRIES.filter((e) => e.id.startsWith("fire."));
    expect(fire.length).toBeGreaterThanOrEqual(4);
    for (const e of fire) {
      expect(e.graph.view).toMatchObject({ tone: "aces", background: "dark", bloom: true });
    }
  });
});

describe("gallery: параметры URL", () => {
  it("only/limit/freeze/t", () => {
    expect(parseParams("")).toEqual({ only: null, limit: null, freeze: false, t: 2 });
    const p = parseParams("?only=" + encodeURIComponent("Огонь") + "&limit=12&freeze=1&t=2.5");
    expect(p.only).toBe("огонь");
    expect(p.limit).toBe(12);
    expect(p.freeze).toBe(true);
    expect(p.t).toBeCloseTo(2.5);
    expect(parseParams("?limit=abc").limit).toBeNull();
    expect(parseParams("?limit=-3").limit).toBeNull();
    expect(parseParams("?t=x").t).toBe(2);
  });
  it("filterEntries режет по категории и лимиту", () => {
    const fire = filterEntries({ only: "огонь", limit: null, freeze: true, t: 2 });
    expect(fire.length).toBeGreaterThanOrEqual(4);
    expect(fire.every((e) => e.category.toLowerCase().includes("огонь"))).toBe(true);
    const capped = filterEntries({ only: null, limit: 5, freeze: false, t: 2 });
    expect(capped).toHaveLength(5);
  });
});
