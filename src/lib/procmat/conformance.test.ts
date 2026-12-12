import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Ajv from "ajv";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { compileGraph, validateGraph } from "./compiler";
import { importLabMaterial, parseLabMaterialEnvelope, toLabMaterial } from "./lab-material";
import { computeMapMeans, createMapPackage, readMapPackage } from "./map-package";

const ROOT = resolve(import.meta.dirname, "../../..");
const sourceManifest = JSON.parse(readFileSync(resolve(ROOT, "standards/conformance/SOURCE.json"), "utf8")) as {
  copiedUnchanged: boolean;
  files: Record<string, string>;
};
const labMaterialSchema = JSON.parse(readFileSync(resolve(ROOT, "standards/schemas/lab-material.schema.json"), "utf8"));
const validateSchema = new Ajv({ strict: false, allErrors: false }).compile(labMaterialSchema);

interface MaterialConformanceCase {
  id: string;
  text?: string;
  recipe?: string;
  scope: string;
  note: string;
  expected: {
    schema: boolean;
    archive4: boolean;
    native4: boolean;
    import3: boolean;
  };
}

const materialSuite = JSON.parse(
  readFileSync(resolve(ROOT, "standards/conformance/material-v1/suite.json"), "utf8"),
) as { schema: string; cases: MaterialConformanceCase[] };

function buildCaseText(c: MaterialConformanceCase): string {
  if (c.text !== undefined) return c.text;
  const pkg = {
    schema: "lab.material/1",
    id: "budget",
    name: "Budget",
    source: { project: "conformance" },
    native: {
      dialect: "procmat/graph",
      version: 1,
      document: {} as Record<string, unknown>,
    },
  };
  if (c.recipe === "bytes") return " ".repeat(500_001) + JSON.stringify(pkg);
  if (c.recipe === "utf8") pkg.native.document.text = "界".repeat(170_000);
  else if (c.recipe === "items") pkg.native.document.values = Array(50_001).fill(0);
  else if (c.recipe === "depth") {
    let value: unknown = 0;
    for (let i = 0; i < 49; i++) value = { child: value };
    pkg.native.document.nested = value;
  } else throw new Error(`Неизвестный рецепт набора соответствия: ${String(c.recipe)}`);
  return JSON.stringify(pkg);
}

function schemaAccepts(text: string): boolean {
  try {
    return validateSchema(JSON.parse(text)) === true;
  } catch {
    return false;
  }
}

/**
 * Ожидания этапа `importLabMaterial` в mat.lab.proto-2:
 * - Принимаются родные документы parts.lab (proto-3, proto-4) без противоречий с переносимыми секциями,
 *   а также переносимые пакеты appearance-only / appearance-density.
 * - Закрыты все 6 известных расхождений набора (`divergence`: лишние поля и конфликты родного документа с оболочкой).
 * - `graph-with-appearance` содержит `native.dialect = "procmat/graph"` с пустым стабом `nodes: []` (без `output`):
 *   поскольку `procmat/graph` — родной диалект mat.lab.proto-2, битый родной граф отклоняется `validateGraph`,
 *   а не подменяется плоским `appearance`.
 */
const IMPORT_ACCEPTED_IDS = new Set([
  "native4-real",
  "native3-real",
  "native3-uv",
  "appearance-only",
  "appearance-density",
]);

const CLOSED_DIVERGENCE_IDS = [
  "native4-extra-field",
  "native4-density-conflict",
  "native4-name-conflict",
  "native4-coat-conflict",
  "native3-coat-conflict",
  "native3-missing-portable",
];

describe("LABS conformance: неизменность общих фикстур и схем", () => {
  it("все файлы standards/conformance и общая JSON Schema побайтно совпадают с закреплёнными SHA-256", () => {
    expect(sourceManifest.copiedUnchanged).toBe(true);
    for (const [relPath, expectedSha] of Object.entries(sourceManifest.files)) {
      const actualSha = createHash("sha256")
        .update(readFileSync(resolve(ROOT, relPath)))
        .digest("hex");
      expect(actualSha, relPath).toBe(expectedSha);
    }
  });
});

describe("LABS conformance: lab.material/1 · material-v1 (40 случаев)", () => {
  it("набор содержит все 40 случаев и фиксирует 6 закрытых расхождений", () => {
    expect(materialSuite.cases).toHaveLength(40);
    expect(
      materialSuite.cases
        .filter((c) => c.scope === "divergence")
        .map((c) => c.id)
        .sort(),
    ).toEqual([...CLOSED_DIVERGENCE_IDS].sort());
  });

  it.each(materialSuite.cases.map((c) => [c.id, c] as const))("archive4 = 40/40 и строгий import: %s", (id, c) => {
    const text = buildCaseText(c);

    // Уровень 1 (оболочка / архив): 40/40 совпадение с archive4 из parts.lab.proto-4.
    const env = parseLabMaterialEnvelope(text, { allowSharedPartsDialect: false });
    expect(env.ok, env.ok ? `archive принял ${id}` : env.error).toBe(c.expected.archive4);
    if (env.ok) {
      expect(schemaAccepts(text), `${id}: оболочка принята, но отклонена JSON Schema`).toBe(true);
    }

    // Уровень 2 (импорт в граф procmat/1): ни один битый или противоречивый пакет не проходит.
    const imp = importLabMaterial(text, { allowSharedPartsDialect: false });
    const wantImport = IMPORT_ACCEPTED_IDS.has(id);
    expect(imp.ok, imp.ok ? `import принял ${id}` : imp.error).toBe(wantImport);
    if (imp.ok) {
      expect(schemaAccepts(text), `${id}: импорт принял то, что отклоняет JSON Schema`).toBe(true);
      expect(validateGraph(imp.graph)).toEqual([]);
      expect(() => compileGraph(imp.graph)).not.toThrow();
    }
  });
});

describe("LABS conformance: appearance/1 · appearance-v1 (сверка с parts.lab.proto-3@79c749b)", () => {
  async function loadFixtureZip(fileName: string) {
    const bytes = new Uint8Array(readFileSync(resolve(ROOT, "standards/conformance/appearance-v1", fileName)));
    const parsed = await readMapPackage(bytes);
    const zip = await JSZip.loadAsync(bytes);
    const rawMaps: Record<string, Uint8Array> = {};
    for (const [mapName, mapPath] of Object.entries(parsed.material.maps)) {
      rawMaps[mapName] = await zip.file(mapPath)!.async("uint8array");
    }
    const mapMeans = computeMapMeans(parsed.graph, rawMaps);
    const repacked = await readMapPackage(
      await createMapPackage(parsed.graph, parsed.material.scaleMm, parsed.material.tiling, rawMaps),
    );
    return { parsed, rawMaps, mapMeans, repacked };
  }

  it("metal-galvanized.zip: линейные средние #a5a8b1 / R 0.353 и постоянный M 1, плотность 7850 кг/м³", async () => {
    const { parsed, mapMeans, repacked } = await loadFixtureZip("metal-galvanized.zip");
    expect(parsed.material.density).toBe(7850);
    expect(parsed.material.metalness).toBe(1);
    expect(mapMeans).toEqual({ baseColor: "#a5a8b1", roughness: 0.353 });
    expect(repacked.material.mapMeans).toEqual({ baseColor: "#a5a8b1", roughness: 0.353 });
    expect(repacked.material).not.toHaveProperty("color");
    expect(repacked.material).not.toHaveProperty("roughness");

    const exported = toLabMaterial(parsed.graph, { mapMeans });
    expect(validateSchema(exported.pkg)).toBe(true);
    expect(exported.pkg.appearance).toMatchObject({
      baseColor: "#a5a8b1",
      roughness: 0.353,
      metalness: 1,
    });
    expect(exported.pkg.engineering).toEqual({ densityKgM3: 7850 });
  });

  it("wood-oak.zip: линейные средние #98673b / R 0.632 / AO, постоянный M 0, лак 0.3, плотность 720 кг/м³", async () => {
    const { parsed, mapMeans, repacked } = await loadFixtureZip("wood-oak.zip");
    expect(parsed.material.density).toBe(720);
    expect(parsed.material.metalness).toBe(0);
    expect(parsed.material.clearcoat).toBe(0.3);
    expect(mapMeans).toMatchObject({ baseColor: "#98673b", roughness: 0.632 });
    expect(repacked.material.mapMeans).toEqual(mapMeans);

    const exported = toLabMaterial(parsed.graph, { mapMeans });
    expect(validateSchema(exported.pkg)).toBe(true);
    expect(exported.pkg.appearance).toMatchObject({
      baseColor: "#98673b",
      roughness: 0.632,
      metalness: 0,
      clearcoat: 0.3,
    });
    expect(exported.pkg.engineering).toEqual({ densityKgM3: 720 });
  });

  it("metal-steel-orm.zip: чтение шероховатости 0.333 из канала G карты ORM и цвета #bec0c4", async () => {
    const { parsed, mapMeans, repacked } = await loadFixtureZip("metal-steel-orm.zip");
    expect(parsed.material.density).toBe(7900);
    expect(parsed.material.metalness).toBe(1);
    expect(mapMeans).toEqual({ baseColor: "#bec0c4", roughness: 0.333 });
    expect(repacked.material.mapMeans).toEqual({ baseColor: "#bec0c4", roughness: 0.333 });
  });

  it("fire-methane.zip: пламя без плотности не получает выдуманную сталь ни в appearance/1, ни в lab.material/1", async () => {
    const { parsed, mapMeans, repacked } = await loadFixtureZip("fire-methane.zip");
    expect(parsed.material.density).toBeUndefined();
    expect(repacked.material.density).toBeUndefined();
    const exported = toLabMaterial(parsed.graph, { mapMeans });
    expect(validateSchema(exported.pkg)).toBe(true);
    expect(exported.pkg.engineering).toBeUndefined();
    expect(exported.losses.some((l) => l.includes("плотность не задана"))).toBe(true);
  });
});
