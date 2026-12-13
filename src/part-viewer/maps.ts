import JSZip from "jszip";
import { checkMapMeansDivergence, readMapPackage, readZipEntry, type Appearance } from "@/lib/procmat/map-package";

export const SUPPORTED = ["basecolor", "normal", "roughness", "metalness", "ao", "emissive", "opacity"] as const;
export type MapName = (typeof SUPPORTED)[number];
export type MapPackage = {
  appearance: Appearance;
  maps: Partial<Record<MapName, Uint8Array>>;
  ignored: string[];
  meanWarnings: string[];
};

/** Bound decompression before image decoding, including malicious ZIP headers. */
export async function readPreviewMaps(bytes: Uint8Array): Promise<MapPackage> {
  const { material } = await readMapPackage(bytes);
  const zip = await JSZip.loadAsync(bytes);
  const maps: MapPackage["maps"] = {};
  let total = 0;
  let pixels = 0;
  for (const name of SUPPORTED) {
    const path = material.maps[name];
    if (!path) continue;
    const data = await readZipEntry(zip.file(path)!, 32_000_000);
    total += data.length;
    if (total > 80_000_000) throw new Error("Слишком большой набор PNG");
    if (
      data.length < 33 ||
      ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => data[i] === v) ||
      new TextDecoder().decode(data.subarray(12, 16)) !== "IHDR"
    )
      throw new Error(`Карта ${name}: нужен PNG`);
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const width = view.getUint32(16),
      height = view.getUint32(20);
    if (!width || !height || width > 4096 || height > 4096 || width * height > 16_777_216)
      throw new Error(`Карта ${name}: размер PNG больше 4096×4096`);
    pixels += width * height;
    if (pixels > 33_554_432) throw new Error("Слишком много пикселей в наборе карт");
    maps[name] = data;
  }
  if (!Object.keys(maps).length) throw new Error("В архиве нет карт, поддерживаемых просмотрщиком");
  return {
    appearance: material,
    maps,
    ignored: Object.keys(material.maps).filter((n) => !SUPPORTED.includes(n as MapName)),
    meanWarnings: checkMapMeansDivergence(material, maps),
  };
}
