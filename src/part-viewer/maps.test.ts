import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { LIBRARY } from "@/lib/procmat/library";
import { createMapPackage } from "@/lib/procmat/map-package";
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
});
