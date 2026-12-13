import * as THREE from "three";
import { buildSparkAttrs, normalizeSparks, type SparkAttrs } from "./fx";
import type { FxSparks } from "./types";

/**
 * THREE.Points со stateless-частицами: позиции считаются в вершинном шейдере
 * из u_time и сеяных атрибутов (баллистика закрытой формой). Обновлять буферы
 * в кадре не нужно — только uniform времени. Freeze = фиксированный u_time.
 */

const VERT = /* glsl */ `
attribute vec3 aSeedPos;      // старт искры (на сфере объекта)
attribute vec4 aSeed;         // [смещение рождения, фактор скорости, угол, фактор размера]
uniform float uTime;
uniform float uLife;
uniform float uSpeed;
uniform float uGravity;
uniform float uSize;
uniform float uSpread;
uniform float uPixelScale;    // лёгкая подстройка под высоту вьюпорта (1.0 при ~1000 px)
uniform float uRefDist;       // референсная дистанция камеры (размер точки в px на ней)
varying float vLife;
varying float vHeat;
void main(){
  float t01 = fract(uTime / uLife + aSeed.x);
  float age = t01 * uLife;
  vec3 n = normalize(aSeedPos);
  vec3 tangent = normalize(cross(n, vec3(0.0, 1.0, 0.0013)));
  vec3 bitangent = cross(n, tangent);
  float sa = (fract(aSeed.z * 7.13) - 0.5) * 2.0 * uSpread;
  float sb = (fract(aSeed.z * 3.71) - 0.5) * 2.0 * uSpread;
  vec3 dir = normalize(n + tangent * sa + bitangent * sb + vec3(0.0, 0.4, 0.0));
  float v0 = uSpeed * (0.45 + 0.9 * aSeed.y);
  vec3 p = aSeedPos + dir * (v0 * age) + vec3(0.0, -0.5 * uGravity * age * age, 0.0);
  vLife = t01;
  vHeat = 1.0 - t01;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * aSeed.w * (1.0 - 0.55 * t01) * uPixelScale * (uRefDist / max(-mv.z, 0.05));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform vec3 uColHot;
uniform vec3 uColCool;
varying float vLife;
varying float vHeat;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  float a = smoothstep(1.0, 0.15, r) * (1.0 - vLife);
  if (a < 0.01) discard;
  vec3 col = mix(uColCool, uColHot, vHeat * vHeat);
  gl_FragColor = vec4(col * (0.5 + 1.6 * vHeat), a);
}
`;

export interface SparksHandle {
  points: THREE.Points;
  setSparks(sparks: FxSparks | null, radius: number, viewportPx: number): void;
  setTime(t: number): void;
  dispose(): void;
}

const hex = (s: string, fallback: number) => {
  const c = new THREE.Color();
  try {
    c.set(s);
    return c;
  } catch {
    return new THREE.Color(fallback);
  }
};

export function createSparks(): SparksHandle {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));
  geo.setAttribute("aSeedPos", new THREE.BufferAttribute(new Float32Array(0), 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(new Float32Array(0), 4));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: 1.2 },
      uSpeed: { value: 0.55 },
      uGravity: { value: 0.9 },
      uSize: { value: 7 },
      uSpread: { value: 0.55 },
      uPixelScale: { value: 1 },
      uRefDist: { value: 2.15 },
      uColHot: { value: new THREE.Color("#fff3c0") },
      uColCool: { value: new THREE.Color("#ff5a02") },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.visible = false;

  let attrs: SparkAttrs | null = null;
  let builtCount = -1;
  let builtRadius = -1;

  return {
    points,
    setSparks(sparks, radius, viewportPx) {
      const s = normalizeSparks(sparks);
      if (!s || s.count === 0) {
        points.visible = false;
        return;
      }
      if (!attrs || builtCount !== s.count || Math.abs(builtRadius - radius) > 1e-4) {
        attrs = buildSparkAttrs(s, radius);
        builtCount = s.count;
        builtRadius = radius;
        const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
        const seedPosAttr = geo.getAttribute("aSeedPos") as THREE.BufferAttribute;
        const seedAttr = geo.getAttribute("aSeed") as THREE.BufferAttribute;
        if (posAttr.count !== s.count) {
          geo.setAttribute("position", new THREE.BufferAttribute(attrs.origins, 3));
          geo.setAttribute("aSeedPos", new THREE.BufferAttribute(attrs.origins, 3));
          geo.setAttribute("aSeed", new THREE.BufferAttribute(attrs.seeds, 4));
        } else {
          (posAttr.array as Float32Array).set(attrs.origins);
          (seedPosAttr.array as Float32Array).set(attrs.origins);
          (seedAttr.array as Float32Array).set(attrs.seeds);
          posAttr.needsUpdate = seedPosAttr.needsUpdate = seedAttr.needsUpdate = true;
        }
      }
      const u = material.uniforms;
      u.uLife.value = s.life;
      u.uSpeed.value = s.speed;
      u.uGravity.value = s.gravity;
      u.uSize.value = s.size;
      u.uSpread.value = s.spread;
      u.uPixelScale.value = Math.min(1.6, Math.max(0.6, viewportPx / 1000));
      (u.uColHot.value as THREE.Color).copy(hex(s.colHot, 0xfff3c0));
      (u.uColCool.value as THREE.Color).copy(hex(s.colCool, 0xff5a02));
      points.visible = true;
    },
    setTime(t) {
      material.uniforms.uTime.value = t;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
