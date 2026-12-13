import * as THREE from "three";

/** View-only settings: the size of one studio geometry unit is a user assumption, not a material property. */
export interface MicroSettings {
  microEnabled: boolean;
  microMmPerUnit: number;
  microPeriodMm: number;
  microBumpMm: number;
  microRoughness: number;
}

export const DEFAULT_MICRO: MicroSettings = {
  microEnabled: false,
  microMmPerUnit: 100,
  microPeriodMm: 2,
  microBumpMm: 0.05,
  microRoughness: 0.15,
};

const bounded = (v: number, fallback: number, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function normalizeMicro(s: MicroSettings): MicroSettings {
  return {
    microEnabled: s.microEnabled === true,
    microMmPerUnit: bounded(s.microMmPerUnit, DEFAULT_MICRO.microMmPerUnit, 10, 1000),
    microPeriodMm: bounded(s.microPeriodMm, DEFAULT_MICRO.microPeriodMm, 0.1, 20),
    microBumpMm: bounded(s.microBumpMm, DEFAULT_MICRO.microBumpMm, 0, 0.5),
    microRoughness: bounded(s.microRoughness, DEFAULT_MICRO.microRoughness, 0, 0.5),
  };
}

// Adapted from parts.lab.proto-2 src/render/materials.ts at a416590f106155243102c2e1a3381e76b9d3c6b7.
// Copyright (c) 2026 Ulyanique, MIT; see PARTS-PROTO2-LICENSE.txt.
const MICRO_GLSL = /* glsl */ `
varying vec3 vMicroPos;
uniform vec4 uMicroOverlay; // mm per unit, grain frequency (1/mm), bump (mm), roughness variation
float microHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float microNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(microHash(i), microHash(i + vec3(1,0,0)), f.x), mix(microHash(i + vec3(0,1,0)), microHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(microHash(i + vec3(0,0,1)), microHash(i + vec3(1,0,1)), f.x), mix(microHash(i + vec3(0,1,1)), microHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float microFade(float frequency, float pixelMm) { return 1.0 - smoothstep(0.25, 0.7, frequency * pixelMm); }
float microGrain(vec3 p) {
  float pixelMm = length(fwidth(p)) + 1e-6;
  float f = uMicroOverlay.y;
  return (microNoise(p * f) - 0.5) * 2.0 * microFade(f, pixelMm)
       + (microNoise(p * (f * 2.7) + 17.3) - 0.5) * microFade(f * 2.7, pixelMm);
}
`;

function replaceRequired(source: string, marker: string, replacement: string): string {
  if (!source.includes(marker)) throw new Error(`Micro overlay: отсутствует ${marker}`);
  return source.replace(marker, replacement);
}

/** Installs one material-specific shader hook; settings update uniforms, not shader programs. */
export function installMicroOverlay(material: THREE.MeshPhysicalMaterial) {
  let enabled = false;
  const uniform = { value: new THREE.Vector4() };
  material.customProgramCacheKey = () => (enabled ? "procmat-micro-v1" : "procmat-micro-off");
  material.onBeforeCompile = (shader) => {
    // Three may reuse a cached enabled program with uniforms from a later disabled
    // variant, so keep this shared uniform in every variant, even when unused.
    shader.uniforms.uMicroOverlay = uniform;
    if (!enabled) return;
    shader.vertexShader = replaceRequired(
      shader.vertexShader,
      "#include <common>",
      "#include <common>\nvarying vec3 vMicroPos;\nuniform vec4 uMicroOverlay;",
    );
    shader.vertexShader = replaceRequired(
      shader.vertexShader,
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvMicroPos = position * uMicroOverlay.x;",
    );
    shader.fragmentShader = replaceRequired(
      shader.fragmentShader,
      "#include <common>",
      "#include <common>\n" + MICRO_GLSL,
    );
    shader.fragmentShader = replaceRequired(
      shader.fragmentShader,
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      float microH = microGrain(vMicroPos);
      roughnessFactor = clamp(roughnessFactor + uMicroOverlay.w * microH * 0.5, 0.0, 1.0);
      microH *= uMicroOverlay.z / uMicroOverlay.x;`,
    );
    shader.fragmentShader = replaceRequired(
      shader.fragmentShader,
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      {
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1) * faceDirection;
        vec3 grad = sign(det) * (dFdx(microH) * r1 + dFdy(microH) * r2);
        normal = normalize(normal - grad / max(abs(det), 1e-8));
      }`,
    );
  };
  return (settings: MicroSettings) => {
    const s = normalizeMicro(settings);
    uniform.value.set(s.microMmPerUnit, 1 / s.microPeriodMm, s.microBumpMm, s.microRoughness);
    if (enabled !== s.microEnabled) {
      enabled = s.microEnabled;
      material.needsUpdate = true;
    }
  };
}
