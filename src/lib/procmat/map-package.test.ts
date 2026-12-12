import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { LIBRARY } from "./library";
import { createMapPackage, makeAppearance, readMapPackage } from "./map-package";
import type { MaterialGraph } from "./types";

const graph = (): MaterialGraph => structuredClone(LIBRARY[0]);
const maps = { basecolor: new Uint8Array([137, 80, 78, 71]), normal: new Uint8Array([1, 2, 3]) };

async function modified(change: (zip: JSZip, material: Record<string, unknown>) => void) {
  const zip = await JSZip.loadAsync(await createMapPackage(graph(), 42, 2, maps));
  const material = JSON.parse(await zip.file("material.json")!.async("string"));
  change(zip, material);
  zip.file("material.json", JSON.stringify(material));
  return zip.generateAsync({ type: "uint8array" });
}

describe("experimental maps package", () => {
  it("writes graph, named maps and appearance with scale, tiling and density", async () => {
    const g = graph();
    g.nodes.find((n) => n.type === "output")!.params = {
      ...g.nodes.find((n) => n.type === "output")!.params,
      density: 7850,
    };
    const zip = await JSZip.loadAsync(await createMapPackage(g, 22, 3, maps));
    const m = JSON.parse(await zip.file("material.json")!.async("string"));
    expect(m).toMatchObject({
      schema: "appearance/1",
      id: g.id,
      scaleMm: 22,
      tiling: 3,
      density: 7850,
      graph: "graph.json",
      maps: { basecolor: "maps/basecolor.png", normal: "maps/normal.png" },
    });
    expect(zip.file("maps/basecolor.png")).not.toBeNull();
    expect((await readMapPackage(await zip.generateAsync({ type: "uint8array" }))).graph.nodes).toEqual(g.nodes);
  });
  it("preserves optional appearance fields through editing and re-export", async () => {
    const first = await modified((_zip, m) => {
      m.future = { x: [1, 2] };
    });
    const { graph: imported } = await readMapPackage(first);
    imported.name = "Новое имя";
    const result = await readMapPackage(await createMapPackage(imported, 50, 4, maps));
    expect(result.material.future).toEqual({ x: [1, 2] });
    expect(result.material).toMatchObject({ name: "Новое имя", scaleMm: 50, tiling: 4 });
  });
  it("does not claim a uniform color for connected channels", () => {
    const g = graph();
    const out = g.nodes.find((n) => n.type === "output")!;
    out.in = { ...out.in, baseColor: "some.color" };
    expect(makeAppearance(g, 1, 1, maps)).not.toHaveProperty("color");
  });
  it.each([
    [
      "schema",
      (_z: JSZip, m: Record<string, unknown>) => {
        m.schema = "appearance/2";
      },
    ],
    [
      "scale",
      (_z: JSZip, m: Record<string, unknown>) => {
        m.scaleMm = -1;
      },
    ],
    [
      "density",
      (_z: JSZip, m: Record<string, unknown>) => {
        m.density = -5;
      },
    ],
    [
      "critical",
      (_z: JSZip, m: Record<string, unknown>) => {
        m.critical = ["future"];
      },
    ],
    [
      "missing map",
      (z: JSZip) => {
        z.remove("maps/normal.png");
      },
    ],
    [
      "unknown file",
      (z: JSZip) => {
        z.file("secret.txt", "x");
      },
    ],
    [
      "unlisted map",
      (z: JSZip) => {
        z.file("maps/height.png", "x");
      },
    ],
  ])("rejects %s", async (_name, fn) => {
    await expect(readMapPackage(await modified(fn))).rejects.toThrow();
  });
  it("rejects invalid archives and scales", async () => {
    await expect(readMapPackage(new Uint8Array([1, 2, 3]))).rejects.toThrow();
    await expect(createMapPackage(graph(), 0, 1, maps)).rejects.toThrow();
  });
});

it("rejects invalid PBR values", async () => {
  const bytes = await modified((_zip, m) => {
    m.roughness = 2;
  });
  await expect(readMapPackage(bytes)).rejects.toThrow("roughness");
});

it("rejects material density that disagrees with graph", async () => {
  const bytes = await modified((_zip, m) => {
    m.density = 7850;
  });
  await expect(readMapPackage(bytes)).rejects.toThrow("Плотность");
});

it("normalizes legacy kg/dm³ (< 30) in older archives to kg/m³ (DECISIONS D-4)", async () => {
  const zip = await JSZip.loadAsync(await createMapPackage(graph(), 25, 1, maps));
  const m = JSON.parse(await zip.file("material.json")!.async("string"));
  const g = JSON.parse(await zip.file("graph.json")!.async("string"));
  m.density = 7.85;
  g.nodes.find((n: { type: string }) => n.type === "output").params.density = 7.85;
  zip.file("material.json", JSON.stringify(m));
  zip.file("graph.json", JSON.stringify(g));
  const loaded = await readMapPackage(await zip.generateAsync({ type: "uint8array" }));
  expect(loaded.material.density).toBe(7850);
  expect(loaded.graph.nodes.find((n) => n.type === "output")?.params?.density).toBe(7850);
});
