import { describe, expect, it } from "vitest";
import fixture from "./fixtures/proto4-240260ac.json";
import { inspectPartsdef } from "./partsdef";

const doc = () => structuredClone(fixture);
describe("partsdef candidate (proto-4 snapshot)", () => {
  it("accepts the real five-part catalog, including inherited parts and assemblies", () => {
    expect(fixture.parts).toHaveLength(25);
    expect(fixture.tables).toHaveLength(10);
    expect(inspectPartsdef(fixture)).toEqual([]);
  });
  it("retains opaque fields, raw expressions and extends in a JSON round-trip", () => {
    const copy = doc() as unknown as Record<string, unknown>;
    copy.future = { unknown: [1, 2] };
    const saved = JSON.parse(JSON.stringify(copy));
    expect(inspectPartsdef(saved)).toEqual([]);
    expect(saved).toEqual(copy);
    expect(saved.parts.find((p: { id: string }) => p.id === "iso4014").extends).toBe("iso4017");
  });
  it("rejects unsupported version, units, dialect and critical extension", () => {
    for (const mutation of [
      (d: ReturnType<typeof doc>) => {
        d.schema = "partsdef/2";
      },
      (d: ReturnType<typeof doc>) => {
        d.units.length = "inch";
      },
      (d: ReturnType<typeof doc>) => {
        d.dialect = "another";
      },
      (d: ReturnType<typeof doc>) => {
        (d as unknown as { critical: string[] }).critical = ["future"];
      },
    ]) {
      const d = doc();
      mutation(d);
      expect(inspectPartsdef(d).length).toBeGreaterThan(0);
    }
  });
  it("rejects duplicate identities, absent tables, wrong row length and absent components", () => {
    const d = doc();
    d.parts.push(structuredClone(d.parts[0]));
    d.tables[0].rows[Object.keys(d.tables[0].rows)[0] as keyof (typeof d.tables)[0]["rows"]] = [] as never;
    const obj = d.parts.find((p) => p.id === "bearing_dgbb")!;
    obj.components![0].ref = "missing";
    d.parts.find((p) => p.id === "iso4017")!.table!.ref = "missing";
    const errors = inspectPartsdef(d).join("; ");
    expect(errors).toMatch(/Дубликат/);
    expect(errors).toMatch(/неверную длину/);
    expect(errors).toMatch(/ссылка компонента/);
    expect(errors).toMatch(/нет таблицы/);
  });
  it("rejects broken and cyclic inheritance", () => {
    const d = doc();
    const p = d.parts.find((x) => x.id === "iso4014")!;
    p.extends = "absent";
    expect(inspectPartsdef(d).join(" ")).toMatch(/нет детали/i);
    p.extends = "iso4014";
    expect(inspectPartsdef(d).join(" ")).toMatch(/цикл/i);
  });
  it("supports null deletion for inherited optional fields without mutating input", () => {
    const d = doc();
    const child = d.parts.find((x) => x.id === "iso4014")! as unknown as { slots: null };
    child.slots = null;
    const before = JSON.stringify(d);
    expect(inspectPartsdef(d)).toEqual([]);
    expect(JSON.stringify(d)).toBe(before);
  });
  it("rejects component cycles without evaluating expressions", () => {
    const d = doc();
    const p = d.parts.find((x) => x.id === "bearing_dgbb")!;
    p.components![0].ref = p.id;
    expect(inspectPartsdef(d).join(" ")).toMatch(/Цикл компонентов/);
  });
  it("checks inherited material slots after recursive merge", () => {
    const d = doc();
    const parent = d.parts.find((x) => x.id === "iso4017")!;
    parent.slots!.main!.default = "missing";
    const errors = inspectPartsdef(d).join(" ");
    expect(errors).toMatch(/iso4017: неверный слот/);
    expect(errors).toMatch(/iso4014: неверный слот/);
  });
  it("rejects hostile keys, invalid numbers, and excessive depth before validating", () => {
    expect(inspectPartsdef(JSON.parse('{"__proto__": {"x": 1}}')).join()).toMatch(/Недопустимое/);
    expect(inspectPartsdef({ x: Infinity }).join()).toMatch(/конечными/);
    let nested: unknown = null;
    for (let i = 0; i < 70; i++) nested = { x: nested };
    expect(inspectPartsdef(nested).join()).toMatch(/глубины/);
  });
});
