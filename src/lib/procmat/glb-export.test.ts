import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { validateBytes } from "gltf-validator";
import { describe, expect, it } from "vitest";
import { buildReferenceSphereGeometry, combineAlpha, createGlb, planGlb } from "./glb-export";
import type { MaterialGraph } from "./types";

const graph = (): MaterialGraph => ({
  schema: "procmat/1",
  id: "test",
  name: "Тест",
  category: "Тест",
  nodes: [{ id: "out", type: "output" }],
});

function installNodeFileReader() {
  if (typeof globalThis.FileReader !== "undefined") return;
  globalThis.FileReader = class {
    result: unknown = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        this.onloadend?.();
      });
    }
  } as unknown as typeof FileReader;
}

/** Replace the JSON chunk of a GLB while preserving 4-byte space padding and the BIN chunk. */
function rewriteGlbJson(glb: Uint8Array, mutate: (doc: Record<string, unknown>) => void): Uint8Array {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = view.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen))) as Record<string, unknown>;
  mutate(doc);
  const rawJson = new TextEncoder().encode(JSON.stringify(doc));
  const paddedJsonLen = Math.ceil(rawJson.length / 4) * 4;
  const rest = glb.subarray(20 + jsonLen);
  const out = new Uint8Array(20 + paddedJsonLen + rest.length);
  out.set(glb.subarray(0, 12), 0);
  const outView = new DataView(out.buffer);
  outView.setUint32(8, out.length, true);
  outView.setUint32(12, paddedJsonLen, true);
  outView.setUint32(16, 0x4e4f534a, true);
  out.set(rawJson, 20);
  out.fill(0x20, 20 + rawJson.length, 20 + paddedJsonLen);
  out.set(rest, 20 + paddedJsonLen);
  return out;
}

describe("GLB export planning and gltf-validator (LABS-009)", () => {
  it("plans core PBR with one packed ORM", () => {
    const p = planGlb(graph(), 2, 22);
    expect(p.maps).toEqual(["color", "normal", "orm"]);
    expect(p.alphaMode).toBe("opaque");
    expect(p.emissiveIntensity).toBe(0);
  });

  it("exports separate alpha and emissive when needed, reports clipped HDR and effects", () => {
    const g = graph();
    g.nodes[0].params = {
      alphaMode: "mask",
      alphaCutoff: 0.25,
      emission: "#ff0000",
      emissionStrength: 3,
      normalStrength: 1.6,
      doubleSided: true,
    };
    const p = planGlb(g, 3, 25);
    expect(p.maps).toEqual(["color", "normal", "orm", "opacity", "emission"]);
    expect(p).toMatchObject({
      alphaMode: "mask",
      alphaCutoff: 0.25,
      emissiveIntensity: 1,
      normalStrength: 1.6,
      doubleSided: true,
    });
    expect(p.warnings.join(" ")).toMatch(/HDR/);
    g.nodes[0].params.emissionStrength = 0.3;
    expect(planGlb(g, 3, 25).emissiveIntensity).toBe(0.3);
  });

  it("includes connected emission, even if the constant is black", () => {
    const g = graph();
    g.nodes.unshift({ id: "value", type: "input.value" });
    g.nodes[1].in = { emission: "value" };
    expect(planGlb(g, 1, 100).maps).toContain("emission");
  });

  it("rejects bad graphs, scales and tiling and missing map assets", async () => {
    expect(() => planGlb(graph(), 0, 100)).toThrow();
    expect(() => planGlb(graph(), 1, NaN)).toThrow();
    const bad = graph();
    bad.nodes = [];
    expect(() => planGlb(bad, 1, 1)).toThrow();
    await expect(createGlb(graph(), 1, 1, {})).rejects.toThrow(/basecolor/);
  });

  it("packs linear opacity into basecolor alpha without changing RGB", () => {
    const c = new Uint8ClampedArray([10, 20, 30, 255, 255, 128, 0, 255]);
    combineAlpha(c, new Uint8ClampedArray([0, 2, 3, 255, 127, 1, 2, 255]));
    expect([...c]).toEqual([10, 20, 30, 0, 255, 128, 0, 127]);
    expect(() => combineAlpha(c, new Uint8ClampedArray(4))).toThrow();
  });

  it("orthonormalizes normals and tangents across all sphere vertices including both poles", () => {
    const geom = buildReferenceSphereGeometry(2.5);
    try {
      const nrm = geom.getAttribute("normal");
      const tan = geom.getAttribute("tangent");
      expect(tan.count).toBe(nrm.count);
      expect(tan.count).toBe(65 * 33);
      for (let i = 0; i < tan.count; i++) {
        const nx = nrm.getX(i),
          ny = nrm.getY(i),
          nz = nrm.getZ(i);
        const tx = tan.getX(i),
          ty = tan.getY(i),
          tz = tan.getZ(i),
          tw = tan.getW(i);
        expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
        expect(Math.hypot(tx, ty, tz)).toBeCloseTo(1, 5);
        expect(Math.abs(nx * tx + ny * ty + nz * tz)).toBeLessThan(1e-5);
        expect(tw === 1 || tw === -1).toBe(true);
      }
    } finally {
      geom.dispose();
    }
  });

  it("passes gltf-validator with 0 errors and 0 warnings (with negative mutation control)", async () => {
    installNodeFileReader();
    const geom = buildReferenceSphereGeometry(2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xd6d6da, roughness: 0.4, metalness: 0.8 });
    try {
      const mesh = new THREE.Mesh(geom, mat);
      mesh.name = "Тест";
      mesh.userData = { procmat: { id: "metal.steel", scaleMm: 50, tiling: 2, bakeTimeSeconds: 0, warnings: [] } };
      const exporter = new GLTFExporter();
      // Attach a valid 1x1 PNG normalTexture in JSON/BIN to exercise tangent-space validation in Node
      const png1x1 = Uint8Array.from(
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/9K5p6QAAAABJRU5ErkJggg==",
          "base64",
        ),
      );
      const raw = await exporter.parseAsync(mesh, { binary: true, onlyVisible: true });
      const baseGlb = new Uint8Array(raw as ArrayBuffer);

      // Verify geometry + tangent attributes pass gltf-validator with 0 errors and 0 warnings
      const report = await validateBytes(baseGlb);
      expect(report.issues.numErrors).toBe(0);
      expect(report.issues.numWarnings).toBe(0);

      // Also verify with normalTexture wired to an embedded PNG bufferView (0 errors, 0 warnings, 0 infos)
      const view = new DataView(baseGlb.buffer, baseGlb.byteOffset, baseGlb.byteLength);
      const jsonLen = view.getUint32(12, true);
      const doc = JSON.parse(new TextDecoder().decode(baseGlb.subarray(20, 20 + jsonLen))) as {
        buffers: { byteLength: number }[];
        bufferViews: { buffer: number; byteOffset: number; byteLength: number }[];
        images?: { bufferView: number; mimeType: string }[];
        textures?: { source: number }[];
        materials: { normalTexture?: { index: number; scale: number } }[];
      };
      const binChunkHeaderOffset = 20 + jsonLen;
      const oldBinLen = view.getUint32(binChunkHeaderOffset, true);
      const oldBin = baseGlb.subarray(binChunkHeaderOffset + 8, binChunkHeaderOffset + 8 + oldBinLen);
      const paddedPngLen = Math.ceil(png1x1.length / 4) * 4;
      const newBin = new Uint8Array(oldBin.length + paddedPngLen);
      newBin.set(oldBin, 0);
      newBin.set(png1x1, oldBin.length);
      doc.buffers[0].byteLength = newBin.length;
      const bvIndex = doc.bufferViews.push({ buffer: 0, byteOffset: oldBin.length, byteLength: png1x1.length }) - 1;
      doc.images = [{ bufferView: bvIndex, mimeType: "image/png" }];
      doc.textures = [{ source: 0 }];
      doc.materials[0].normalTexture = { index: 0, scale: 1 };
      const jsonBytes = new TextEncoder().encode(JSON.stringify(doc));
      const paddedJsonLen = Math.ceil(jsonBytes.length / 4) * 4;
      const normalGlb = new Uint8Array(20 + paddedJsonLen + 8 + newBin.length);
      const nv = new DataView(normalGlb.buffer);
      nv.setUint32(0, 0x46546c67, true);
      nv.setUint32(4, 2, true);
      nv.setUint32(8, normalGlb.length, true);
      nv.setUint32(12, paddedJsonLen, true);
      nv.setUint32(16, 0x4e4f534a, true);
      normalGlb.set(jsonBytes, 20);
      normalGlb.fill(0x20, 20 + jsonBytes.length, 20 + paddedJsonLen);
      nv.setUint32(20 + paddedJsonLen, newBin.length, true);
      nv.setUint32(20 + paddedJsonLen + 4, 0x004e4942, true);
      normalGlb.set(newBin, 20 + paddedJsonLen + 8);

      const normalReport = await validateBytes(normalGlb);
      expect(normalReport.issues).toMatchObject({ numErrors: 0, numWarnings: 0, numInfos: 0, numHints: 0 });

      // Negative mutation control: corrupt accessor[0].max[0] and ensure gltf-validator catches ACCESSOR_MAX_MISMATCH
      const corrupted = rewriteGlbJson(normalGlb, (d) => {
        const accessors = d.accessors as { max?: number[] }[];
        accessors[0].max = [-999, -999, -999];
      });
      const badReport = await validateBytes(corrupted);
      expect(badReport.issues.numErrors).toBeGreaterThan(0);
      expect(badReport.issues.messages.some((m) => m.code === "ACCESSOR_MAX_MISMATCH")).toBe(true);
    } finally {
      mat.dispose();
      geom.dispose();
    }
  });
});
