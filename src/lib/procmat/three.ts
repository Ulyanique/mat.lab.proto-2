import * as THREE from "three";
import { analyzeOutput, num } from "./graph";
import type { BakedMaps, MaterialGraph } from "./types";

const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);

/**
 * Создаёт / обновляет MeshPhysicalMaterial из графа и запечённых текстур.
 * Каналы упакованы как в glTF ORM: AO=R, Roughness=G, Metalness=B — одна текстура на три карты.
 */
export function buildMaterial(
  graph: MaterialGraph,
  maps: BakedMaps,
  prev?: THREE.MeshPhysicalMaterial,
): THREE.MeshPhysicalMaterial {
  const { params: P, connected } = analyzeOutput(graph);
  const m = prev ?? new THREE.MeshPhysicalMaterial();
  const n = (k: string, d = 0) => num(P[k], d);

  m.color.set(0xffffff);
  m.map = maps.color;
  m.roughness = 1;
  m.roughnessMap = maps.orm;
  m.metalness = 1;
  m.metalnessMap = maps.orm;
  m.aoMap = maps.orm;
  m.aoMapIntensity = 1;
  m.normalMap = maps.normal;
  m.normalScale.set(n("normalStrength", 1), n("normalStrength", 1));
  m.ior = n("ior", 1.5);
  m.specularIntensity = n("specularIntensity", 1);

  const emissionHex = str(P.emission, "#000000").toLowerCase();
  const emissive = connected.has("emission") || (emissionHex !== "#000000" && emissionHex !== "#000");
  m.emissive.set(emissive ? 0xffffff : 0x000000);
  m.emissiveMap = emissive ? maps.emission : null;
  m.emissiveIntensity = n("emissionStrength", 1);

  const trans = connected.has("transmission") || n("transmission") > 0.001;
  m.transmission = trans ? 1 : 0;
  m.transmissionMap = trans ? maps.trans : null;
  m.thickness = 1;
  m.thicknessMap = trans ? maps.trans : null;
  m.attenuationColor.set(str(P.attenuationColor, "#ffffff"));
  const ad = n("attenuationDistance", 100);
  m.attenuationDistance = ad >= 99.9 ? Infinity : ad;
  m.dispersion = n("dispersion");

  const coat = connected.has("clearcoat") || n("clearcoat") > 0.001;
  m.clearcoat = coat ? 1 : 0;
  m.clearcoatMap = coat ? maps.coat : null;
  m.clearcoatRoughness = 1;
  m.clearcoatRoughnessMap = coat ? maps.coat : null;

  m.sheen = n("sheen");
  m.sheenRoughness = n("sheenRoughness", 0.5);
  m.sheenColor.set(str(P.sheenColor, "#ffffff"));
  m.iridescence = n("iridescence");
  m.iridescenceIOR = n("iridescenceIOR", 1.3);
  m.iridescenceThicknessMinimum = n("iridMin", 100);
  m.iridescenceThicknessMaximum = n("iridMax", 400);
  m.anisotropy = n("anisotropy");
  m.anisotropyRotation = (n("anisotropyRotation") * Math.PI) / 180;

  const alpha = str(P.alphaMode, "opaque");
  m.transparent = alpha === "blend";
  m.alphaTest = alpha === "mask" ? n("alphaCutoff", 0.5) : 0;
  m.side = P.doubleSided ? THREE.DoubleSide : THREE.FrontSide;

  const key = [
    emissive,
    trans,
    coat,
    m.sheen > 0,
    m.iridescence > 0,
    m.anisotropy > 0,
    m.dispersion > 0,
    alpha,
    !!P.doubleSided,
  ].join("|");
  if (m.userData.key !== key) {
    m.userData.key = key;
    m.needsUpdate = true;
  }
  return m;
}

/** Повторение текстур на объекте */
export function applyTiling(maps: BakedMaps, tiling: number) {
  for (const t of Object.values(maps)) {
    t.repeat.set(tiling, tiling);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
}

/** Смещение по карте высот: scale в мировых единицах */
export function applyDisplacement(
  m: THREE.MeshPhysicalMaterial,
  maps: BakedMaps,
  graph: MaterialGraph,
  enabled: boolean,
  objectSize = 1,
) {
  if (!enabled) {
    if (m.displacementMap) {
      m.displacementMap = null;
      m.needsUpdate = true;
    }
    return;
  }
  const hs = num(analyzeOutput(graph).params.heightScale, 0.02);
  if (!m.displacementMap) {
    m.displacementMap = maps.height;
    m.needsUpdate = true;
  }
  const tiling = graph.tiling ?? 1;
  m.displacementScale = (hs * objectSize) / Math.max(tiling, 1);
  m.displacementBias = -0.5 * m.displacementScale;
}
