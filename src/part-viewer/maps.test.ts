import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { LIBRARY } from "@/lib/procmat/library";
import { checkMapMeansDivergence, createMapPackage, parseAppearanceJson } from "@/lib/procmat/map-package";
import { readPreviewMaps } from "./maps";

const png = new Uint8Array(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+nF2sAAAAASUVORK5CYII=", "base64"),
);

describe("preview map package", () => {
  it("extracts PNG and reports unsupported maps without silently rebaking", async () => {
    const bytes = await createMapPackage(LIBRARY[0], 25, 2, { basecolor: png, height: png });
    const p = await readPreviewMaps(bytes);
    expect(p.appearance.scaleMm).toBe(25);
    expect(p.maps.basecolor).toEqual(png);
    expect(p.ignored).toEqual(["height"]);
  });
  it("rejects invalid PNG and excessive image dimensions", async () => {
    await expect(
      readPreviewMaps(await createMapPackage(LIBRARY[0], 25, 1, { basecolor: new Uint8Array([1, 2, 3]) })),
    ).rejects.toThrow(/PNG/);
    const huge = png.slice();
    new DataView(huge.buffer).setUint32(16, 10000);
    await expect(readPreviewMaps(await createMapPackage(LIBRARY[0], 25, 1, { basecolor: huge }))).rejects.toThrow(
      /4096/,
    );
  });
  it("rejects ZIP without supported maps and unlisted files", async () => {
    const bytes = await createMapPackage(LIBRARY[0], 25, 1, { height: png });
    await expect(readPreviewMaps(bytes)).rejects.toThrow(/поддерживаемых/);
    const zip = await JSZip.loadAsync(bytes);
    zip.file("danger.txt", "x");
    await expect(readPreviewMaps(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow();
  });
  it("supports ML-05 standalone appearance/1 material.json with mapMeans and detects mapMeans divergence without mutating package", async () => {
    const standalone = parseAppearanceJson(
      JSON.stringify({
        schema: "appearance/1",
        id: "metal.steel",
        name: "Steel",
        scaleMm: 100,
        tiling: 1,
        density: 7850,
        mapMeans: { baseColor: "#a5a8b1", roughness: 0.353, clearcoat: 0.25 },
      }),
    );
    expect(standalone.mapMeans).toEqual({ baseColor: "#a5a8b1", roughness: 0.353, clearcoat: 0.25 });
    expect(standalone.density).toBe(7850);

    // 1x1 white PNG (#ffffff, mean 1.0) diverges from #a5a8b1 and roughness 0.353 -> reported as warnings without throwing
    expect(
      checkMapMeansDivergence(
        { mapMeans: { baseColor: "#a5a8b1", roughness: 0.353 } },
        { basecolor: png, roughness: png },
      ),
    ).toEqual(["baseColor", "roughness"]);
    expect(
      checkMapMeansDivergence({ mapMeans: { baseColor: "#ffffff", roughness: 1 } }, { basecolor: png, roughness: png }),
    ).toEqual([]);
  });
});
