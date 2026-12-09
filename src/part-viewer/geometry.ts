import * as THREE from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";

/** Binary STL exported by parts: millimetres, Z up; flat box projection in source coordinates. */
export function loadPart(bytes: ArrayBuffer): { geometry: THREE.BufferGeometry; size: [number, number, number] } {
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
    // Recompute normals; STL may contain invalid/mismatched face normals.
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const max = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(max) || max <= 1e-9) throw new Error("Пустая геометрия детали");
    return { geometry, size: [size.x, size.y, size.z] };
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
