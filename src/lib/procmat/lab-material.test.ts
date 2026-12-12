import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Ajv from "ajv";
import JSZip from "jszip";
import { zlibSync } from "three/addons/libs/fflate.module.js";
import { describe, expect, it } from "vitest";
import { compileGraph, validateGraph } from "./compiler";
import { analyzeOutput, num } from "./graph";
import { importLabMaterial, SHARED_PARTS_DIALECT, toLabMaterial } from "./lab-material";
import { LIBRARY } from "./library";
import { createMapPackage, readMapPackage } from "./map-package";
import { linearMeanToHex, pngMean, rgba8ToMean, roundChannel } from "./png-mean";

const ROOT = resolve(import.meta.dirname, "../../..");
const schema = JSON.parse(readFileSync(resolve(ROOT, "standards/schemas/lab-material.schema.json"), "utf8"));
const validateSchema = new Ajv({ strict: false, allErrors: false }).compile(schema);

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function makeTestPng(width: number, height: number, rgba: Uint8Array, colorType = 6, interlace = 0): Uint8Array {
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width);
  iv.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[12] = interlace;
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = zlibSync(raw);
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const cIhdr = pngChunk("IHDR", ihdr);
  const cIdat = pngChunk("IDAT", idat);
  const cIend = pngChunk("IEND", new Uint8Array(0));
  const total = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let pos = 0;
  for (const part of [sig, cIhdr, cIdat, cIend]) {
    total.set(part, pos);
    pos += part.length;
  }
  return total;
}

describe("lab.material/1: экспорт и round-trip всей библиотеки LIBRARY (83 материала)", () => {
  it("все 83 материала LIBRARY экспортируются в валидный lab.material/1 и возвращаются без потерь", () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(83);
    for (const preset of LIBRARY) {
      const { pkg } = toLabMaterial(preset, {
        mapMeans: { baseColor: "#7a828c", roughness: 0.42, metalness: 0.15 },
      });
      const serialized = JSON.stringify(pkg);
      expect(validateSchema(JSON.parse(serialized)), preset.id).toBe(true);

      const imported = importLabMaterial(serialized);
      expect(imported.ok, preset.id).toBe(true);
      if (!imported.ok) continue;
      expect(imported.mode).toBe("native-procmat");
      expect(imported.losses).toEqual([]);
      expect(imported.graph.id).toBe(preset.id);
      expect(imported.graph.name).toBe(preset.name);
      expect(imported.graph.nodes).toEqual(preset.nodes);

      const density = num(analyzeOutput(preset).params.density, 0);
      if (density > 0) expect(pkg.engineering).toEqual({ densityKgM3: density });
      else expect(pkg.engineering).toBeUndefined();
    }
  });
});

describe("lab.material/1: межпроектные мосты (parts.lab proto-3/4, LABS-023, matgen)", () => {
  it("импортирует реальный экспорт parts3-zinc.json (parts-lab.proto-3/material) в валидный граф procmat/1", () => {
    const raw = readFileSync(resolve(ROOT, "standards/conformance/material-v1/parts3-zinc.json"), "utf8");
    const res = importLabMaterial(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.mode).toBe("converted-parts");
    expect(res.id).toBe("zinc");
    expect(validateGraph(res.graph)).toEqual([]);
    expect(() => compileGraph(res.graph)).not.toThrow();
    expect(analyzeOutput(res.graph).params.density).toBe(7850);
    expect(res.losses.some((l) => l.includes("cover"))).toBe(true);
    expect(res.losses.some((l) => l.includes("micro.tint"))).toBe(true);
  });

  it("поддерживает общий диалект LABS-023 parts-lab/material при импорте в студию", () => {
    const raw = JSON.parse(readFileSync(resolve(ROOT, "standards/conformance/material-v1/parts3-zinc.json"), "utf8"));
    raw.native.dialect = SHARED_PARTS_DIALECT;
    const res = importLabMaterial(JSON.stringify(raw));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.mode).toBe("converted-parts");
    expect(analyzeOutput(res.graph).params.density).toBe(7850);
  });

  it("поддерживает строковые пресеты micro ('fine', 'turned', 'none') диалекта parts-lab.proto-4/material", () => {
    for (const micro of ["fine", "turned", "none"] as const) {
      const pkg = {
        schema: "lab.material/1",
        id: `steel_${micro}`,
        name: `Сталь ${micro}`,
        source: { project: "parts-4" },
        appearance: { baseColor: "#9aa2ab", metalness: 1, roughness: 0.32 },
        engineering: { densityKgM3: 7850 },
        native: {
          dialect: "parts-lab.proto-4/material",
          version: 1,
          document: {
            name: `Сталь ${micro}`,
            color: "#9aa2ab",
            metalness: 1,
            roughness: 0.32,
            density: 7850,
            micro,
          },
        },
      };
      const text = JSON.stringify(pkg);
      expect(validateSchema(pkg)).toBe(true);
      const res = importLabMaterial(text);
      expect(res.ok, micro).toBe(true);
      if (!res.ok) continue;
      expect(validateGraph(res.graph)).toEqual([]);
      expect(() => compileGraph(res.graph)).not.toThrow();
    }
  });

  it("конвертирует реальный граф mat.lab.proto-1 в диалекте matgen/graph", () => {
    const matgenDoc = JSON.parse(readFileSync(resolve(ROOT, "exchange/matgen/build_bricks.json"), "utf8"));
    const pkg = {
      schema: "lab.material/1",
      id: "build.bricks",
      name: "Кирпичная кладка",
      source: { project: "mat.lab.proto-1" },
      engineering: { densityKgM3: 1800 },
      native: {
        dialect: "matgen/graph",
        version: 1,
        document: matgenDoc,
      },
    };
    expect(validateSchema(pkg)).toBe(true);
    const res = importLabMaterial(JSON.stringify(pkg));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.mode).toBe("converted-matgen");
    expect(validateGraph(res.graph)).toEqual([]);
    expect(analyzeOutput(res.graph).params.density).toBe(1800);
  });
});

describe("pngMean + mapMeans в appearance/1", () => {
  it("pngMean совпадает с rgba8ToMean в линейном пространстве (не арифметическое среднее sRGB)", () => {
    // Половина чёрных (0,0,0) и половина белых (255,255,255) пикселей:
    // линейное среднее = 0.5 → sRGB ≈ 188 (#bcbcbc), а не #808080!
    const rgba = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
    const png = makeTestPng(2, 2, rgba);
    const fromPng = pngMean(png);
    const fromBuf = rgba8ToMean(rgba, 2, 2);
    expect(fromPng.linearMean).toEqual(fromBuf.linearMean);
    expect(linearMeanToHex(fromPng.linearMean)).toBe("#bcbcbc");
    expect(roundChannel(fromPng.mean[0])).toBe(0.5);
  });

  it("отклоняет палитровый, чересстрочный и обрезанный PNG", () => {
    const rgba = new Uint8Array(16).fill(128);
    expect(() => pngMean(makeTestPng(2, 2, rgba, 3, 0))).toThrow("палитрой");
    expect(() => pngMean(makeTestPng(2, 2, rgba, 6, 1))).toThrow("чересстрочной");
    expect(() => pngMean(makeTestPng(2, 2, rgba).subarray(0, 40))).toThrow();
  });

  it("readMapPackage отклоняет некорректное поле mapMeans в material.json", async () => {
    const g = structuredClone(LIBRARY[0]);
    const png = makeTestPng(2, 2, new Uint8Array(16).fill(200));
    const zipBytes = await createMapPackage(g, 100, 1, { basecolor: png });
    const zip = await JSZip.loadAsync(zipBytes);
    const mat = JSON.parse(await zip.file("material.json")!.async("string"));
    mat.mapMeans = { baseColor: "not-hex" };
    zip.file("material.json", JSON.stringify(mat));
    await expect(readMapPackage(await zip.generateAsync({ type: "uint8array" }))).rejects.toThrow("mapMeans");
  });
});
