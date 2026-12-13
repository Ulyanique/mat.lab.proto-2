import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { DEFAULT_MICRO, installMicroOverlay, normalizeMicro } from "./micro-overlay";

describe("viewport micro overlay", () => {
  it("is off by default and sanitizes persisted view values", () => {
    expect(DEFAULT_MICRO.microEnabled).toBe(false);
    expect(
      normalizeMicro({
        ...DEFAULT_MICRO,
        microEnabled: true,
        microMmPerUnit: NaN,
        microPeriodMm: 0,
        microBumpMm: -5,
        microRoughness: 9,
      }),
    ).toEqual({
      microEnabled: true,
      microMmPerUnit: 100,
      microPeriodMm: 0.1,
      microBumpMm: 0,
      microRoughness: 0.5,
    });
  });
  it("injects after the baked roughness and normal, uses millimetre uniforms, and does not recompile on slider changes", () => {
    const m = new THREE.MeshPhysicalMaterial();
    const update = installMicroOverlay(m);
    const oldKey = m.customProgramCacheKey();
    const version = m.version;
    update({
      ...DEFAULT_MICRO,
      microEnabled: true,
      microMmPerUnit: 50,
      microPeriodMm: 4,
      microBumpMm: 0.1,
      microRoughness: 0.2,
    });
    expect(m.version).toBe(version + 1);
    expect(m.customProgramCacheKey()).not.toBe(oldKey);
    const shader = {
      vertexShader: THREE.ShaderLib.physical.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      uniforms: {} as Record<string, THREE.IUniform>,
    };
    m.onBeforeCompile(shader as unknown as Parameters<typeof m.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain("vMicroPos = position * uMicroOverlay.x");
    expect(shader.fragmentShader).toContain("#include <roughnessmap_fragment>\n      float microH");
    expect(shader.fragmentShader).toContain("#include <normal_fragment_maps>\n      {");
    expect(shader.uniforms.uMicroOverlay.value.toArray()).toEqual([50, 0.25, 0.1, 0.2]);
    const currentVersion = m.version;
    update({ ...DEFAULT_MICRO, microEnabled: true, microPeriodMm: 5 });
    expect(m.version).toBe(currentVersion);
    expect(shader.uniforms.uMicroOverlay.value.y).toBe(0.2);
    update(DEFAULT_MICRO);
    expect(m.version).toBe(currentVersion + 1);
    expect(m.customProgramCacheKey()).toBe(oldKey);
    const plain = {
      ...shader,
      vertexShader: THREE.ShaderLib.physical.vertexShader,
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
    };
    m.onBeforeCompile(plain as unknown as Parameters<typeof m.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    expect(plain.fragmentShader).not.toContain("microGrain");
    expect(plain.uniforms.uMicroOverlay).toBe(shader.uniforms.uMicroOverlay);
    m.dispose();
  });
  it("fails explicitly if Three shader chunks change", () => {
    const m = new THREE.MeshPhysicalMaterial();
    installMicroOverlay(m)({ ...DEFAULT_MICRO, microEnabled: true });
    expect(() =>
      m.onBeforeCompile(
        { vertexShader: "", fragmentShader: "", uniforms: {} } as unknown as Parameters<typeof m.onBeforeCompile>[0],
        {} as THREE.WebGLRenderer,
      ),
    ).toThrow(/отсутствует/);
    m.dispose();
  });
});
