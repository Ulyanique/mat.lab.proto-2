import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadPart } from "@/part-viewer/geometry";
import { readPreviewMaps } from "@/part-viewer/maps";
import {
  LEGACY_DENSITY_THRESHOLD_KG_M3,
  REFERENCE_DENSITY_KG_M3,
  computeMassGrams,
  normalizeDensityKgM3,
  upgradeGraphDensity,
} from "./density";
import { LIBRARY } from "./library";
import { createMapPackage } from "./map-package";
import type { MaterialGraph } from "./types";
import { applyVariant } from "./variation";

const png = new Uint8Array(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nF2sAAAAASUVORK5CYII=", "base64"),
);

describe("density end-to-end path (И-8, DECISIONS D-4)", () => {
  it("normalizes legacy kg/dm³ (< 30) to SI kg/m³ and preserves SI values", () => {
    expect(normalizeDensityKgM3(7.85)).toEqual({ densityKgM3: 7850, convertedFromKgDm3: true });
    expect(normalizeDensityKgM3(7850)).toEqual({ densityKgM3: 7850, convertedFromKgDm3: false });
    expect(normalizeDensityKgM3(2.7)).toEqual({ densityKgM3: 2700, convertedFromKgDm3: true });
    expect(normalizeDensityKgM3(22.59)).toEqual({ densityKgM3: 22590, convertedFromKgDm3: true });
    expect(normalizeDensityKgM3(30)).toEqual({ densityKgM3: 30, convertedFromKgDm3: false });
    expect(normalizeDensityKgM3(0)).toEqual({ densityKgM3: 0, convertedFromKgDm3: false });
    expect(normalizeDensityKgM3(-5)).toEqual({ densityKgM3: 0, convertedFromKgDm3: false });
    expect(normalizeDensityKgM3(NaN)).toEqual({ densityKgM3: 0, convertedFromKgDm3: false });
  });

  it("upgrades legacy procmat/1 graphs on import without mutating input", () => {
    const legacy: MaterialGraph = {
      schema: "procmat/1",
      id: "legacy.steel",
      name: "Сталь",
      category: "Металл",
      nodes: [{ id: "out", type: "output", params: { density: 7.85 } }],
    };
    const res = upgradeGraphDensity(legacy);
    expect(res.converted).toBe(true);
    expect(res.graph.nodes[0].params?.density).toBe(7850);
    expect(legacy.nodes[0].params?.density).toBe(7.85);
  });

  it("covers every built-in library material and passes D-4 SI range audit", () => {
    for (const m of LIBRARY) {
      expect(Object.prototype.hasOwnProperty.call(REFERENCE_DENSITY_KG_M3, m.id), m.id).toBe(true);
      const d = m.nodes.find((n) => n.type === "output")?.params?.density ?? 0;
      expect(typeof d).toBe("number");
      if ((d as number) > 0) {
        expect(d as number, m.id).toBeGreaterThanOrEqual(LEGACY_DENSITY_THRESHOLD_KG_M3);
        expect(d as number, m.id).toBeLessThanOrEqual(25000);
      }
    }
    const steel = LIBRARY.find((m) => m.id === "metal.steel")!;
    const tiVariant = steel.variants!.find((v) => v.name.includes("Титан"))!;
    const applied = applyVariant(steel, tiVariant);
    expect(applied.nodes.find((n) => n.type === "output")?.params?.density).toBe(4500);
  });

  it("computes part mass from procmat output → appearance/1 ZIP → ISO 7089 M8 STL matching parts.proto-4", async () => {
    expect(computeMassGrams(1000, 7850)).toBeCloseTo(7.85, 6);
    expect(computeMassGrams(0, 7850)).toBe(0);
    expect(computeMassGrams(1000, 0)).toBe(0);

    const galvanized = LIBRARY.find((m) => m.id === "metal.galvanized")!;
    const zipBytes = await createMapPackage(galvanized, 25, 1, { basecolor: png });
    const preview = await readPreviewMaps(zipBytes);
    expect(preview.appearance.density).toBe(7850);

    const buf = readFileSync(new URL("../../part-viewer/fixtures/parts4-iso7089-m8.stl", import.meta.url));
    const part = loadPart(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    expect(part.volumeMm3).not.toBeNull();
    expect(part.volumeMm3!).toBeCloseTo(232.457, 2);
    const massGrams = computeMassGrams(part.volumeMm3!, preview.appearance.density!);
    // parts.lab.proto-4 buildEntry(iso7089, { size: "M8" }, "standard") reports 232.5 mm³ and 1.825 g at 7850 kg/m³
    expect(massGrams).toBeCloseTo(1.8248, 3);
    part.geometry.dispose();
  });
});
