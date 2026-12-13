import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Test-only browser bundle loaded by visual-check: a consumer reads the produced GLB.
window.__checkGlb = async (base64) => {
  const bin = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const gltf = await new GLTFLoader().parseAsync(bin.buffer, "");
  let mesh;
  gltf.scene.traverse((o) => {
    if (o.isMesh) mesh = o;
  });
  if (!mesh) throw new Error("GLB: нет меша");
  const m = mesh.material;
  if (!m.map || !m.normalMap || !m.roughnessMap || !m.metalnessMap || !m.aoMap || !m.emissiveMap)
    throw new Error("GLB: отсутствуют карты после GLTFLoader");
  const uv = mesh.geometry.getAttribute("uv");
  let uvMax = 0;
  for (let i = 0; i < uv.count; i++) uvMax = Math.max(uvMax, uv.getX(i), uv.getY(i));
  const image = m.map.image;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const pixel = ctx.getImageData(0, 0, 1, 1).data;
  return {
    transparent: m.transparent,
    alpha: pixel[3],
    uvMax,
    id: mesh.userData.procmat?.id,
    scaleMm: mesh.userData.procmat?.scaleMm,
    maps: [!!m.map, !!m.normalMap, !!m.roughnessMap, !!m.metalnessMap, !!m.aoMap, !!m.emissiveMap],
  };
};
