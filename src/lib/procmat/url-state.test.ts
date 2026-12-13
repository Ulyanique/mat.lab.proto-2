import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { addNode, cloneGraph, setParam } from "./graph";
import {
  MAX_LINK_KEY_LEN,
  MAX_LINK_PAIRS,
  MAX_LINK_VALUE_LEN,
  MAX_URL_CODE_UNITS,
  formatMaterialHash,
  getBuiltinPreset,
  listBuiltinPresetIds,
  parseLabLinkSyntax,
  resolveMaterialLink,
  resolvePartLink,
  stripLinkQueryParams,
  type PartLinkResolution,
  type PartLinkSpec,
} from "./url-state";

const ROOT = resolve(import.meta.dirname, "../../..");

interface PartLinkSuiteCase {
  id: string;
  hash: string;
  search: string;
  expected: PartLinkResolution | null;
  note: string;
}

const partLinkSuite = JSON.parse(
  readFileSync(resolve(ROOT, "standards/conformance/part-link-v1/suite.json"), "utf8"),
) as { schema: string; cases: PartLinkSuiteCase[] };

/**
 * Табличный каталог тестовых деталей для прогона общего набора `part-link-v1` (38 случаев).
 */
const ISO4017_LENGTHS_BY_SIZE: Record<string, readonly number[]> = {
  M6: [16, 20, 25, 30, 35, 40, 50, 60],
  M8: [20, 25, 30, 35, 40, 50, 60, 80, 100],
  M10: [20, 25, 30, 35, 40, 50, 60, 80, 100, 120, 150],
  M12: [25, 30, 35, 40, 50, 60, 80, 100, 120, 160],
  M16: [30, 40, 50, 60, 80, 100, 120, 160, 200],
};

const FASTENER_MATERIALS = [
  "steel_88",
  "steel_109",
  "zinc_white",
  "zinc_yellow",
  "black_oxide",
  "stainless_a2",
  "stainless_a4",
] as const;

const TEST_PART_CATALOG: Record<string, PartLinkSpec> = Object.assign(Object.create(null), {
  iso4017: {
    id: "iso4017",
    defaults: { size: "M10", l: 40, hand: 1 },
    fields: [
      { key: "size", kind: "enum", options: ["M6", "M8", "M10", "M12", "M16"] },
      {
        key: "l",
        kind: "num-select",
        choices: (ctx) => ISO4017_LENGTHS_BY_SIZE[String(ctx.size)] ?? ISO4017_LENGTHS_BY_SIZE.M10,
      },
      { key: "hand", kind: "num-select", choices: () => [1, -1] },
    ],
    slots: [{ name: "main", materials: FASTENER_MATERIALS }],
  } satisfies PartLinkSpec,
  iso7089: {
    id: "iso7089",
    defaults: { size: "M10" },
    fields: [{ key: "size", kind: "enum", options: ["M6", "M8", "M10", "M12", "M16"] }],
    slots: [{ name: "main", materials: FASTENER_MATERIALS }],
  } satisfies PartLinkSpec,
});

describe("LABS conformance: набор part-link-v1 (38 случаев + бюджетные лимиты)", () => {
  it("содержит ровно 38 случаев со схемой labs.part-link-cases/1", () => {
    expect(partLinkSuite.schema).toBe("labs.part-link-cases/1");
    expect(partLinkSuite.cases).toHaveLength(38);
  });

  for (const c of partLinkSuite.cases) {
    it(`part-link-v1 [${c.id}]`, () => {
      const actual = resolvePartLink(c.hash, c.search, TEST_PART_CATALOG);
      expect(actual).toEqual(c.expected);
    });
  }

  it("отклоняет URL длиннее 16 384 UTF-16 code units до разбора параметров", () => {
    const hugeSearch = `?part=iso4017&pad=${"a".repeat(MAX_URL_CODE_UNITS)}`;
    expect(parseLabLinkSyntax("", hugeSearch)).toBeNull();
    expect(resolvePartLink("", hugeSearch, TEST_PART_CATALOG)).toBeNull();
    expect(resolveMaterialLink(`#metal.steel?pad=${"a".repeat(MAX_URL_CODE_UNITS)}`, "")).toBeNull();
  });

  it("отклоняет ссылки с числом пар > 128, ключом > 128 или значением > 1024", () => {
    const tooManyPairs = Array.from({ length: MAX_LINK_PAIRS + 1 }, (_, i) => `k${i}=1`).join("&");
    expect(parseLabLinkSyntax(`#iso4017?${tooManyPairs}`, "")).toBeNull();

    const longKey = `${"k".repeat(MAX_LINK_KEY_LEN + 1)}=1`;
    expect(parseLabLinkSyntax(`#iso4017?${longKey}`, "")).toBeNull();

    const longVal = `k=${"v".repeat(MAX_LINK_VALUE_LEN + 1)}`;
    expect(parseLabLinkSyntax(`#iso4017?${longVal}`, "")).toBeNull();
  });

  it("не подставляет менее приоритетный алиас слота, если явный слот невалиден", () => {
    const res = resolvePartLink("#iso4017?material=black_oxide&main=stainless_a2&m_main=brass", "", TEST_PART_CATALOG);
    expect(res).toEqual({
      partId: "iso4017",
      values: {},
      slots: {},
    });
  });
});

describe("mat.lab URL-state (ST-01…ST-08, ML-02)", () => {
  it("включает все 103 встроенных пресета (83 procmat/1 + 20 покрытий parts.lab) и даёт чистый round-trip по умолчанию", () => {
    const ids = listBuiltinPresetIds();
    expect(ids.length).toBe(103);
    expect(ids).toContain("metal.steel");
    expect(ids).toContain("wood.oak");
    expect(ids).toContain("parts.black_oxide");

    for (const id of ids) {
      const preset = getBuiltinPreset(id)!;
      const encoded = formatMaterialHash(preset);
      expect(encoded).toEqual({ ok: true, hash: `#${id}`, diffCount: 0 });
      const resolved = resolveMaterialLink(encoded.ok ? encoded.hash : "", "");
      expect(resolved?.id).toBe(id);
      expect(resolved?.overrides).toEqual({});
      expect(resolved?.tilingOverride).toBeUndefined();
    }
  });

  it("записывает только отличия от пресета (ST-02) и восстанавливает их из #<id>?<узел>.<параметр>=... (ML-02)", () => {
    const base = cloneGraph(getBuiltinPreset("metal.steel")!);
    const colorNode = base.nodes.find((n) => n.type === "input.color") ?? base.nodes[0];
    const noiseNode = base.nodes.find((n) => n.params && "seed" in n.params);
    expect(colorNode).toBeDefined();

    let edited = setParam(base, "out", "density", 8050);
    edited = { ...edited, tiling: 2.5 };
    if (noiseNode) edited = setParam(edited, noiseNode.id, "seed", 42);

    const formatted = formatMaterialHash(edited);
    expect(formatted.ok).toBe(true);
    if (!formatted.ok) return;
    expect(formatted.hash.startsWith("#metal.steel?")).toBe(true);
    expect(formatted.hash).toContain("tiling=2.5");
    expect(formatted.hash).toContain("out.density=8050");

    // Сброс обратно к умолчательному density=7900 исключает ключ из ссылки (ST-02)
    const backToDefaultDensity = setParam(edited, "out", "density", 7900);
    const formattedDefaultDensity = formatMaterialHash(backToDefaultDensity);
    expect(formattedDefaultDensity.ok && formattedDefaultDensity.hash).not.toContain("out.density");

    const restored = resolveMaterialLink(formatted.hash, "");
    expect(restored).not.toBeNull();
    expect(restored!.id).toBe("metal.steel");
    expect(restored!.graph.tiling).toBe(2.5);
    const outNode = restored!.graph.nodes.find((n) => n.id === "out")!;
    expect(outNode.params?.density).toBe(8050);
    if (noiseNode) {
      expect(restored!.graph.nodes.find((n) => n.id === noiseNode.id)?.params?.seed).toBe(42);
    }

    // Повторное форматирование даёт идентичный канонический hash
    expect(formatMaterialHash(restored!.graph)).toEqual(formatted);
  });

  it("читает совместимый query-формат ?mat=<id>&p.<узел>.<параметр>=... (ST-06), но отдаёт приоритет непустому hash", () => {
    const fromQuery = resolveMaterialLink("", "?mat=metal.steel&p.out.density=7800&p.tiling=4");
    expect(fromQuery).not.toBeNull();
    expect(fromQuery!.mode).toBe("query");
    expect(fromQuery!.id).toBe("metal.steel");
    expect(fromQuery!.graph.tiling).toBe(4);
    expect(fromQuery!.graph.nodes.find((n) => n.id === "out")?.params?.density).toBe(7800);

    // Непустой hash перекрывает query без слияния
    const fromBoth = resolveMaterialLink("#wood.oak", "?mat=metal.steel&p.out.density=7800&p.tiling=4");
    expect(fromBoth?.id).toBe("wood.oak");
    expect(fromBoth?.tilingOverride).toBeUndefined();
    expect(fromBoth?.overrides).toEqual({});

    // Неизвестный или битый hash не проваливается обратно в query
    expect(resolveMaterialLink("#unknown.material", "?mat=metal.steel")).toBeNull();
    expect(resolveMaterialLink("#%ZZ", "?mat=metal.steel")).toBeNull();

    // Служебные query без mat/material игнорируются
    expect(resolveMaterialLink("", "?freeze=1&t=2")).toBeNull();
  });

  it("клэмпит числа в диапазон параметра и отбрасывает мусор и опасные ключи (ST-05)", () => {
    const res = resolveMaterialLink(
      "#metal.steel?out.density=999999&tiling=999&out.doubleSided=1&out.normalStrength=-5&out.__proto__=1&__proto__.x=1&unknown.param=5",
      "",
    );
    expect(res).not.toBeNull();
    expect(res!.graph.tiling).toBe(16);
    const out = res!.graph.nodes.find((n) => n.id === "out")!;
    expect(out.params?.density).toBe(25000);
    expect(out.params?.doubleSided).toBe(true);
    expect(out.params?.normalStrength).toBe(0);
    expect(Object.prototype.hasOwnProperty.call(res!.overrides, "out.__proto__")).toBe(false);
  });

  it("отказывается кодировать пользовательские и структурно изменённые графы в URL (ST-08)", () => {
    const custom = { ...cloneGraph(getBuiltinPreset("metal.steel")!), id: "user.12345" };
    expect(formatMaterialHash(custom)).toEqual({ ok: false, reason: "custom" });

    const base = cloneGraph(getBuiltinPreset("metal.steel")!);
    const { graph: editedTopology } = addNode(base, "input.color", [0, 0]);
    expect(formatMaterialHash(editedTopology)).toEqual({ ok: false, reason: "topology" });
  });

  it("stripLinkQueryParams очищает mat/material/part/p.*/m.* и сохраняет служебные ключи freeze/t", () => {
    expect(stripLinkQueryParams("?mat=metal.steel&p.out.density=7800&freeze=1&t=2")).toBe("?freeze=1&t=2");
    expect(stripLinkQueryParams("?mat=metal.steel&p.tiling=2")).toBe("");
    expect(stripLinkQueryParams("")).toBe("");
  });
});
