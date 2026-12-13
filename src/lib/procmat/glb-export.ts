import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import type { ExportMapId } from "./baker";
import { graphUsesTime, validateGraph } from "./compiler";
import { analyzeOutput, num } from "./graph";
import type { MaterialGraph } from "./types";

export interface GlbPlan {
  maps: ExportMapId[];
  alphaMode: "opaque" | "blend" | "mask";
  alphaCutoff: number;
  normalStrength: number;
  doubleSided: boolean;
  emissiveIntensity: number;
  warnings: string[];
}

/** Only core glTF material features are promised; procedural/physical extras are explicitly reported. */
export function planGlb(graph: MaterialGraph, tiling: number, scaleMm: number): GlbPlan {
  const errors = validateGraph(graph);
  if (errors.length) throw new Error(errors[0]);
  if (!Number.isFinite(tiling) || tiling <= 0 || tiling > 1000) throw new Error("Некорректное повторение");
  if (!Number.isFinite(scaleMm) || scaleMm <= 0 || scaleMm > 1_000_000) throw new Error("Некорректный размер тайла");
  const { params, connected } = analyzeOutput(graph);
  const mode = params.alphaMode === "blend" || params.alphaMode === "mask" ? params.alphaMode : "opaque";
  const emissive =
    connected.has("emission") || (typeof params.emission === "string" && params.emission.toLowerCase() !== "#000000");
  const maps: ExportMapId[] = ["color", "normal", "orm"];
  if (mode !== "opaque") maps.push("opacity");
  if (emissive) maps.push("emission");
  const strength = num(params.emissionStrength, 1);
  const warnings = [
    "Сфера — демонстрационная геометрия, диаметр 1 м; физический масштаб карты не применяется автоматически.",
    "Передаются только PBR-карты и альфа; физические расширения (стекло, лак, ворс, иризация, анизотропия), высота и граф не включены.",
  ];
  if (graphUsesTime(graph)) warnings.push("Анимированный граф запекается при t=0.");
  if (graph.fx) warnings.push("Искры и дым не экспортируются.");
  if (emissive && strength > 1) warnings.push("Эмиссия при запекании обрезается до 0…1; HDR теряется.");
  return {
    maps,
    alphaMode: mode,
    alphaCutoff: num(params.alphaCutoff, 0.5),
    normalStrength: num(params.normalStrength, 1),
    doubleSided: params.doubleSided === true,
    emissiveIntensity: emissive ? strength / Math.max(1, strength) : 0,
    warnings,
  };
}

/** Sets basecolor alpha from the separately baked linear opacity map (red channel). */
export function combineAlpha(color: Uint8ClampedArray, opacity: Uint8ClampedArray): void {
  if (color.length !== opacity.length || color.length % 4 !== 0)
    throw new Error("Размеры карт цвета и непрозрачности не совпадают");
  for (let i = 0; i < color.length; i += 4) color[i + 3] = opacity[i];
}

async function canvasFromBlob(blob: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas 2D недоступен");
    ctx.drawImage(bitmap, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/**
 * Build the 1 m reference sphere with tiled UVs and Gram-Schmidt orthonormalized tangents
 * (including degenerate North/South pole vertices) so gltf-validator reports 0 errors and 0 warnings.
 */
export function buildReferenceSphereGeometry(tiling: number): THREE.SphereGeometry {
  const geom = new THREE.SphereGeometry(0.5, 64, 32);
  const uv = geom.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tiling, uv.getY(i) * tiling);
  geom.computeTangents();
  const nrm = geom.getAttribute("normal");
  const tan = geom.getAttribute("tangent");
  const nVec = new THREE.Vector3();
  const tVec = new THREE.Vector3();
  for (let i = 0; i < tan.count; i++) {
    nVec.fromBufferAttribute(nrm, i);
    if (nVec.lengthSq() < 1e-12) nVec.set(0, 1, 0);
    else nVec.normalize();
    nrm.setXYZ(i, nVec.x, nVec.y, nVec.z);

    tVec.set(tan.getX(i), tan.getY(i), tan.getZ(i));
    tVec.addScaledVector(nVec, -tVec.dot(nVec));
    if (tVec.lengthSq() < 1e-8) {
      if (Math.abs(nVec.y) < 0.9) tVec.set(0, 1, 0).cross(nVec).normalize();
      else tVec.set(0, 0, 1).cross(nVec).normalize();
    } else {
      tVec.normalize();
    }
    tan.setXYZW(i, tVec.x, tVec.y, tVec.z, tan.getW(i) < 0 ? -1 : 1);
  }
  return geom;
}

/** Build a self-contained GLB with a UV-mapped reference sphere; bitmaps are baked at t=0. */
export async function createGlb(
  graph: MaterialGraph,
  tiling: number,
  scaleMm: number,
  blobs: Record<string, Blob>,
): Promise<ArrayBuffer> {
  const plan = planGlb(graph, tiling, scaleMm);
  for (const key of [
    "basecolor",
    "normal",
    "orm",
    ...(plan.alphaMode !== "opaque" ? ["opacity"] : []),
    ...(plan.maps.includes("emission") ? ["emissive"] : []),
  ])
    if (!blobs[key]) throw new Error(`Отсутствует карта ${key}`);
  const color = await canvasFromBlob(blobs.basecolor);
  if (plan.alphaMode !== "opaque") {
    const opacity = await canvasFromBlob(blobs.opacity);
    if (opacity.width !== color.width || opacity.height !== color.height)
      throw new Error("Размеры карт цвета и непрозрачности не совпадают");
    const ctx = color.getContext("2d", { willReadFrequently: true })!,
      image = ctx.getImageData(0, 0, color.width, color.height);
    combineAlpha(
      image.data,
      opacity.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, color.width, color.height).data,
    );
    ctx.putImageData(image, 0, 0);
  }
  const textures: THREE.Texture[] = [];
  const texture = async (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace = THREE.NoColorSpace) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = colorSpace;
    textures.push(t);
    return t;
  };
  const geom = buildReferenceSphereGeometry(tiling);
  const mat = new THREE.MeshStandardMaterial();
  try {
    mat.name = graph.name;
    mat.color.set(0xffffff);
    mat.map = await texture(color, THREE.SRGBColorSpace);
    const orm = await texture(await canvasFromBlob(blobs.orm));
    mat.roughness = 1;
    mat.metalness = 1;
    mat.roughnessMap = orm;
    mat.metalnessMap = orm;
    mat.aoMap = orm;
    mat.normalMap = await texture(await canvasFromBlob(blobs.normal));
    mat.normalScale.setScalar(plan.normalStrength);
    if (plan.maps.includes("emission")) {
      // GLTFExporter does not fold emissiveIntensity below 1 into emissiveFactor.
      mat.emissive.setRGB(plan.emissiveIntensity, plan.emissiveIntensity, plan.emissiveIntensity);
      mat.emissiveMap = await texture(await canvasFromBlob(blobs.emissive), THREE.SRGBColorSpace);
    }
    mat.transparent = plan.alphaMode === "blend";
    mat.alphaTest = plan.alphaMode === "mask" ? plan.alphaCutoff : 0;
    mat.side = plan.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = graph.name;
    mesh.userData = { procmat: { id: graph.id, scaleMm, tiling, bakeTimeSeconds: 0, warnings: plan.warnings } };
    const exporter = new GLTFExporter();
    // Three.js writes MASK only for alphaTest > 0; a zero cutoff is still a valid glTF mask.
    if (plan.alphaMode === "mask")
      exporter.register(() => ({
        writeMaterialAsync: async (material, definition) => {
          if (material === mat) {
            definition.alphaMode = "MASK";
            definition.alphaCutoff = plan.alphaCutoff;
          }
        },
      }));
    const result = await exporter.parseAsync(mesh, { binary: true, onlyVisible: true });
    if (!(result instanceof ArrayBuffer)) throw new Error("Не удалось создать бинарный GLB");
    return result;
  } finally {
    textures.forEach((t) => t.dispose());
    mat.dispose();
    geom.dispose();
  }
}
