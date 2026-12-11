import * as THREE from "three";

/**
 * Дым lab.fx/1: stateless point-sprite билборды. Жизнь каждого клуба — от u_time
 * в вершинном шейдере (как у искр): CPU в кадре — ноль, freeze детерминирован.
 * Альфа — процедурный fbm в фрагменте от gl_PointCoord.
 */

const VERT = /* glsl */ `
attribute vec4 aSeed;         // [смещение рождения, угол старта, фактор дрейфа, масштаб]
attribute float aSector;      // угол вокруг сферы (откуда поднимается клуб)
uniform float uTime;
uniform float uLife;
uniform float uRise;
uniform float uRadius;
uniform float uSizePx;        // размер клуба в px на референсной дистанции
uniform float uRefDist;
varying float vFade;
varying float vSeed;
void main(){
  float t01 = fract(uTime / uLife + aSeed.x);
  vFade = sin(min(t01 * 3.14159, 3.14159));
  vSeed = aSeed.z * 10.0;
  // старт чуть над поверхностью в секторе, подъём вверх с дрейфом по спирали
  vec3 start = vec3(cos(aSector) * uRadius * 0.98, uRadius * 0.5, sin(aSector) * uRadius * 0.98);
  float rise = uRise * t01 * (0.7 + 0.6 * aSeed.z);
  float ang = aSector + (aSeed.z - 0.5) * 0.8 * t01;
  vec3 p = start + vec3(cos(ang) * rise * 0.35, rise, sin(ang) * rise * 0.35);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float size = uSizePx * (0.35 + 1.15 * t01) * (0.75 + 0.5 * aSeed.w);
  gl_PointSize = size * (uRefDist / max(-mv.z, 0.05));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
varying float vFade;
varying float vSeed;
float h11(vec2 p){
  vec3 q = fract(vec3(p.xyx) * vec3(443.897, 441.423, 437.195) + vSeed);
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h11(i), h11(i + vec2(1, 0)), u.x), mix(h11(i + vec2(0, 1)), h11(i + vec2(1, 1)), u.x), u.y);
}
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  // клуб: мягкий диск + fbm-клочья, скроллящиеся вверх со временем
  vec2 q = gl_PointCoord * 4.0 + vec2(0.0, -uTime * 0.3 + vSeed);
  float n = vnoise(q) * 0.55 + vnoise(q * 2.3 + 7.7) * 0.3 + vnoise(q * 5.1 + 3.1) * 0.15;
  float body = smoothstep(1.0, 0.25, r);
  float alpha = body * (0.3 + 0.7 * n) * vFade * 0.32;
  if (alpha < 0.01) discard;
  // дым слегка подсвечен снизу (от лавы)
  vec3 col = mix(vec3(0.14, 0.12, 0.11), vec3(0.42, 0.28, 0.19), clamp(1.0 - r, 0.0, 1.0) * 0.5);
  gl_FragColor = vec4(col, alpha);
}
`;

export interface SmokeHandle {
  points: THREE.Points;
  setEnabled(
    on: boolean,
    radius: number,
    count: number,
    seed: number,
    life: number,
    sizePx: number,
    rise: number,
  ): void;
  setTime(t: number): void;
  dispose(): void;
}

export const SMOKE_MAX = 80;

export function createSmoke(): SmokeHandle {
  const geo = new THREE.BufferGeometry();
  const N = SMOKE_MAX;
  const pos = new Float32Array(N * 3);
  const seeds = new Float32Array(N * 4);
  const sector = new Float32Array(N);
  const rngFactory = (s: number) => {
    let a = s >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const reseed = (seed: number) => {
    const r = rngFactory(seed || 1);
    for (let i = 0; i < N; i++) {
      seeds[i * 4] = i / N; // равномерное смещение рождения — поток без всплесков
      seeds[i * 4 + 1] = r() * Math.PI * 2;
      seeds[i * 4 + 2] = r();
      seeds[i * 4 + 3] = r();
      sector[i] = r() * Math.PI * 2;
    }
  };
  reseed(7);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  geo.setAttribute("aSector", new THREE.BufferAttribute(sector, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime: { value: 0 },
      uLife: { value: 2.6 },
      uRise: { value: 0.7 },
      uRadius: { value: 0.5 },
      uSizePx: { value: 140 },
      uRefDist: { value: 2.15 },
    },
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.visible = false;

  return {
    points,
    setEnabled(on, radius, count, seed, life, sizePx, rise) {
      points.visible = on;
      if (!on) return;
      const u = material.uniforms;
      u.uRadius.value = radius;
      u.uLife.value = life;
      u.uSizePx.value = sizePx;
      u.uRise.value = rise;
      if (seed !== (points.userData.seed ?? -1)) {
        reseed(seed);
        points.userData.seed = seed;
        (geo.getAttribute("aSeed") as THREE.BufferAttribute).needsUpdate = true;
        (geo.getAttribute("aSector") as THREE.BufferAttribute).needsUpdate = true;
      }
      geo.setDrawRange(0, Math.min(SMOKE_MAX, Math.max(0, count)));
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
