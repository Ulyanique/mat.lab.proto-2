import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { applyBoxUv, loadPart } from "./geometry";

const stl = () => {
  const buf = readFileSync(new URL("./fixtures/parts4-iso7089-m8.stl", import.meta.url));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};
describe("parts STL viewer", () => {
  it("loads the real parts.proto-4 ISO 7089 M8 washer in mm", () => {
    const part = loadPart(stl());
    expect(part.size[0]).toBeCloseTo(16);
    expect(part.size[1]).toBeCloseTo(16);
    expect(part.size[2]).toBeCloseTo(1.6);
    expect(part.volumeMm3).not.toBeNull();
    expect(part.volumeMm3!).toBeCloseTo(232.457, 2);
    expect(part.geometry.getAttribute("position").count).toBe(6912 * 3);
    applyBoxUv(part.geometry, 10);
    const uv = part.geometry.getAttribute("uv");
    expect(uv.count).toBe(6912 * 3);
    expect(Array.from(uv.array).every(Number.isFinite)).toBe(true);
    part.geometry.dispose();
  });
  it("projects physical UV using one tile per scaleMm", () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 20, 0, 0, 0, 10, 0], 3));
    applyBoxUv(g, 10);
    expect(Array.from(g.getAttribute("uv").array)).toEqual([0, 0, 2, 0, 0, 1]);
    applyBoxUv(g, 20);
    expect(Array.from(g.getAttribute("uv").array)).toEqual([0, 0, 1, 0, 0, 0.5]);
  });
  it("rejects corrupt, nonfinite and oversized input", () => {
    expect(() => loadPart(new ArrayBuffer(8))).toThrow();
    const bad = stl();
    new DataView(bad).setUint32(80, 0xffffffff, true);
    expect(() => loadPart(bad)).toThrow();
    const bad2 = stl();
    new DataView(bad2).setFloat32(96, Infinity, true);
    expect(() => loadPart(bad2)).toThrow();
    expect(() => applyBoxUv(new THREE.BufferGeometry(), 0)).toThrow();
  });
  it("returns null volumeMm3 for open STL surfaces without rejecting visual preview", () => {
    const open = new ArrayBuffer(84 + 50);
    const dv = new DataView(open);
    dv.setUint32(80, 1, true);
    const coords = [0, 0, 0, 10, 0, 0, 0, 10, 0];
    coords.forEach((v, idx) => dv.setFloat32(84 + 12 + idx * 4, v, true));
    const part = loadPart(open);
    expect(part.size).toEqual([10, 10, 0]);
    expect(part.volumeMm3).toBeNull();
    part.geometry.dispose();
  });
});
