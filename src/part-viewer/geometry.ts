import * as THREE from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

/**
 * Signed volume (mm³) for a closed, outward-oriented triangle mesh.
 * Returns null if the mesh has open/unbalanced boundary edges or non-positive volume,
 * so open shells never produce a misleading part mass.
 */
function closedVolumeMm3(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): number | null {
  const nv = p.count;
  if (nv < 12 || nv % 3 !== 0) return null;
  const Q = 1e4;
  const weld = new Int32Array(nv);
  const vertices = new Map<string, number>();
  let wc = 0;
  for (let i = 0; i < nv; i++) {
    const k = `${Math.round(p.getX(i) * Q)},${Math.round(p.getY(i) * Q)},${Math.round(p.getZ(i) * Q)}`;
    let w = vertices.get(k);
    if (w === undefined) {
      w = wc++;
      vertices.set(k, w);
    }
    weld[i] = w;
  }
  const stride = wc + 1;
  const balance = new Map<number, number>();
  let vol6 = 0;
  let validTris = 0;
  for (let i = 0; i < nv; i += 3) {
    const a = weld[i],
      b = weld[i + 1],
      c = weld[i + 2];
    if (a === b || b === c || a === c) continue;
    validTris++;
    const ax = p.getX(i),
      ay = p.getY(i),
      az = p.getZ(i);
    const bx = p.getX(i + 1),
      by = p.getY(i + 1),
      bz = p.getZ(i + 1);
    const cx = p.getX(i + 2),
      cy = p.getY(i + 2),
      cz = p.getZ(i + 2);
    vol6 += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = u < v ? u * stride + v : v * stride + u;
      balance.set(key, (balance.get(key) ?? 0) + (u < v ? 1 : -1));
    }
  }
  if (validTris < 4 || !balance.size) return null;
  for (const net of balance.values()) if (net !== 0) return null;
  const volume = vol6 / 6;
  return Number.isFinite(volume) && volume > 1e-6 ? volume : null;
}

/** Binary STL exported by parts: millimetres, Z up; flat box projection in source coordinates. */
export function loadPart(bytes: ArrayBuffer): {
  geometry: THREE.BufferGeometry;
  size: [number, number, number];
  volumeMm3: number | null;
} {
  if (bytes.byteLength < 84 || bytes.byteLength > 50_000_000)
    throw new Error("Деталь должна быть бинарным STL размером до 50 МБ");
  const data = new DataView(bytes),
    count = data.getUint32(80, true);
  if (!count || count > 500_000 || 84 + count * 50 !== bytes.byteLength)
    throw new Error("Некорректный бинарный STL (лимит 500 000 треугольников)");
  const geometry = new STLLoader().parse(bytes);
  try {
    const p = geometry.getAttribute("position");
    if (!p || p.count !== count * 3) throw new Error("Некорректные вершины STL");
    for (let i = 0; i < p.count; i++)
      for (const v of [p.getX(i), p.getY(i), p.getZ(i)])
        if (!Number.isFinite(v) || Math.abs(v) > 1_000_000) throw new Error("Некорректные координаты STL");
    const volumeMm3 = closedVolumeMm3(p);
    // Recompute normals; STL may contain invalid/mismatched face normals.
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(max) || max <= 1e-9) throw new Error("Пустая геометрия детали");
    return { geometry, size: [size.x, size.y, size.z], volumeMm3 };
  } catch (e) {
    geometry.dispose();
    throw e;
  }
}

export function applyBoxUv(geometry: THREE.BufferGeometry, scaleMm: number) {
  if (!Number.isFinite(scaleMm) || scaleMm <= 0 || scaleMm > 1_000_000) throw new Error("Некорректный масштаб карты");
  const p = geometry.getAttribute("position");
  if (!p || p.count % 3 !== 0 || geometry.index) throw new Error("Требуется треугольная неиндексированная сетка");
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    normal = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    normal.subVectors(b, a).cross(c.sub(a));
    const x = Math.abs(normal.x),
      y = Math.abs(normal.y),
      z = Math.abs(normal.z);
    for (let k = 0; k < 3; k++) {
      const j = i + k;
      if (z >= x && z >= y) {
        uv[j * 2] = p.getX(j) / scaleMm;
        uv[j * 2 + 1] = p.getY(j) / scaleMm;
      } else if (x >= y) {
        uv[j * 2] = p.getY(j) / scaleMm;
        uv[j * 2 + 1] = p.getZ(j) / scaleMm;
      } else {
        uv[j * 2] = p.getX(j) / scaleMm;
        uv[j * 2 + 1] = p.getZ(j) / scaleMm;
      }
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
