import * as THREE from "three";
import { compileGraph, graphSignature, type CompiledProgram } from "./compiler";
import { FRAG_ENCODE, FRAG_POST, VERT_QUAD } from "./glsl";
import { analyzeOutput, num } from "./graph";
import type { AppearanceMapMeans } from "./map-package";
import { RAMP_MAX } from "./nodes";
import { linearMeanToHex, rgba8ToMean, roundChannel } from "./png-mean";
import type { BakedMaps, MaterialGraph } from "./types";

interface ProgramEntry {
  prog: CompiledProgram;
  material: THREE.ShaderMaterial;
}

export interface BakeSlot {
  size: number;
  rtA: THREE.WebGLRenderTarget;
  rtB: THREE.WebGLRenderTarget;
  maps: BakedMaps;
  dispose(): void;
}

export interface BakeOptions {
  /** полное разрешение текстуры (для тайлового рендера) */
  fullRes?: number;
  /** смещение тайла в пикселях */
  origin?: [number, number];
  /** заворачивать выборки нормалей по краям (true для целой текстуры) */
  wrap?: boolean;
  /** время анимации u_time (секунды); по умолчанию 0 — детерминированный бейк */
  time?: number;
}

export const EXPORT_MAPS = [
  { id: "color", label: "Base Color", mode: 0, file: "basecolor" },
  { id: "normal", label: "Normal (GL)", mode: 1, file: "normal" },
  { id: "roughness", label: "Roughness", mode: 2, file: "roughness" },
  { id: "metalness", label: "Metalness", mode: 3, file: "metalness" },
  { id: "ao", label: "Ambient Occlusion", mode: 4, file: "ao" },
  { id: "height", label: "Height", mode: 5, file: "height" },
  { id: "orm", label: "ORM (AO/Rough/Metal)", mode: 7, file: "orm" },
  { id: "emission", label: "Emission", mode: 6, file: "emissive" },
  { id: "opacity", label: "Opacity", mode: 8, file: "opacity" },
  { id: "transmission", label: "Transmission", mode: 9, file: "transmission" },
  { id: "thickness", label: "Thickness", mode: 10, file: "thickness" },
  { id: "clearcoat", label: "Clearcoat", mode: 11, file: "clearcoat" },
] as const;
export type ExportMapId = (typeof EXPORT_MAPS)[number]["id"];

function createUniforms(prog: CompiledProgram) {
  const u: Record<string, { value: unknown }> = {
    u_origin: { value: new THREE.Vector2() },
    u_res: { value: 1024 },
    u_time: { value: 0 },
  };
  for (const b of prog.bindings) {
    if (b.kind === "color") u[b.name] = { value: new THREE.Color() };
    else if (b.kind === "ramp") {
      u[b.name] = { value: Array.from({ length: RAMP_MAX }, () => new THREE.Vector4()) };
      u[b.name + "_n"] = { value: 0 };
    } else u[b.name] = { value: 0 };
  }
  return u;
}

const _c = new THREE.Color();
const finite = (v: unknown, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
function applyUniforms(prog: CompiledProgram, graph: MaterialGraph, u: Record<string, { value: unknown }>) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const b of prog.bindings) {
    const n = byId.get(b.nodeId);
    const raw = n?.params?.[b.key] ?? b.fallback;
    const slot = u[b.name];
    if (!slot) continue;
    switch (b.kind) {
      case "float":
        slot.value = finite(raw, finite(b.fallback, 0));
        break;
      case "int":
        slot.value = Math.round(finite(raw, finite(b.fallback, 0)));
        break;
      case "bool":
        slot.value = raw ? 1 : 0;
        break;
      case "enum":
        slot.value = Math.max(0, (b.options ?? []).indexOf(String(raw)));
        break;
      case "color": {
        const hex = typeof raw === "string" && /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : "#808080";
        (slot.value as THREE.Color).set(hex);
        break;
      }
      case "ramp": {
        const list = Array.isArray(raw) ? raw : [];
        const stops = list
          .filter(
            (s) =>
              typeof s?.p === "number" &&
              Number.isFinite(s.p) &&
              typeof s?.c === "string" &&
              /^#[0-9a-fA-F]{6}$/.test(s.c),
          )
          .sort((a, c) => a.p - c.p)
          .slice(0, RAMP_MAX);
        const arr = slot.value as THREE.Vector4[];
        stops.forEach((s, i) => {
          _c.set(s.c);
          arr[i].set(s.p, _c.r, _c.g, _c.b);
        });
        u[b.name + "_n"].value = stops.length;
        break;
      }
    }
  }
}

/**
 * Baker — компилирует граф в GLSL и запекает набор текстур на GPU.
 * Пока топология графа не меняется, повторный bake() лишь обновляет uniform-ы (мгновенно).
 */
export class Baker {
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private programs = new Map<string, ProgramEntry>();
  private post: THREE.ShaderMaterial;
  private encode: THREE.ShaderMaterial;
  lastBakeMs = 0;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.post = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_POST,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tA1: { value: null },
        tA3: { value: null },
        u_size: { value: new THREE.Vector2() },
        u_full: { value: 1024 },
        u_hs: { value: 0.02 },
        u_wrap: { value: 1 },
      },
    });
    this.encode = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_ENCODE,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tA0: { value: null },
        tA1: { value: null },
        tA2: { value: null },
        tA3: { value: null },
        tN: { value: null },
        u_mode: { value: 0 },
        u_emit: { value: 1 },
      },
    });
  }

  /** Компилирует (или берёт из кэша) шейдер графа. Бросает исключение при ошибке графа. */
  getProgram(graph: MaterialGraph): ProgramEntry {
    const sig = graphSignature(graph);
    let e = this.programs.get(sig);
    if (e) {
      this.programs.delete(sig);
      this.programs.set(sig, e);
      return e;
    }
    const prog = compileGraph(graph);
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT_QUAD,
      fragmentShader: prog.fragment,
      uniforms: createUniforms(prog) as never,
      depthTest: false,
      depthWrite: false,
    });
    e = { prog, material };
    this.programs.set(sig, e);
    if (this.programs.size > 24) {
      const first = this.programs.keys().next().value as string;
      this.programs.get(first)?.material.dispose();
      this.programs.delete(first);
    }
    return e;
  }

  createSlot(size: number, mips = true): BakeSlot {
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const opts = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      magFilter: THREE.LinearFilter,
      minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
      generateMipmaps: mips,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    };
    const rtA = new THREE.WebGLRenderTarget(size, size, { ...opts, count: 4 });
    const rtB = new THREE.WebGLRenderTarget(size, size, { ...opts, count: 3 });
    const maps: BakedMaps = {
      color: rtA.textures[0],
      orm: rtA.textures[1],
      emission: rtA.textures[2],
      trans: rtA.textures[3],
      normal: rtB.textures[0],
      height: rtB.textures[1],
      coat: rtB.textures[2],
    };
    return {
      size,
      rtA,
      rtB,
      maps,
      dispose: () => {
        rtA.dispose();
        rtB.dispose();
      },
    };
  }

  private run(material: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget) {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    this.quad.material = material;
    r.setRenderTarget(rt);
    r.render(this.scene, this.cam);
    r.setRenderTarget(prev);
  }

  /** Запекает граф в слот: текстуры слота обновляются на месте */
  bake(graph: MaterialGraph, slot: BakeSlot, opts: BakeOptions = {}) {
    const t0 = performance.now();
    const { prog, material } = this.getProgram(graph);
    applyUniforms(prog, graph, material.uniforms);
    const full = opts.fullRes ?? slot.size;
    const origin = opts.origin ?? [0, 0];
    (material.uniforms.u_res as { value: number }).value = full;
    (material.uniforms.u_time as { value: number }).value = opts.time ?? 0;
    (material.uniforms.u_origin.value as THREE.Vector2).set(origin[0], origin[1]);
    this.run(material, slot.rtA);

    const hs = num(analyzeOutput(graph).params.heightScale, 0.02);
    const u = this.post.uniforms;
    u.tA1.value = slot.rtA.textures[1];
    u.tA3.value = slot.rtA.textures[3];
    u.u_size.value.set(slot.size, slot.size);
    u.u_full.value = full;
    u.u_hs.value = hs;
    u.u_wrap.value = opts.wrap === false ? 0 : 1;
    this.run(this.post, slot.rtB);
    this.lastBakeMs = performance.now() - t0;
  }

  /** Экспорт карт в PNG (8 бит). Большие разрешения рендерятся тайлами по 1024. */
  async exportMaps(
    graph: MaterialGraph,
    res: number,
    ids: ExportMapId[],
    onProgress?: (p: number, label: string) => void,
  ): Promise<Record<string, Blob>> {
    if (!Number.isInteger(res) || res < 64 || res > 8192)
      throw new Error(`Некорректное разрешение экспорта: ${res} (нужно целое 64..8192)`);
    if (res > 1024 && res % 1024 !== 0)
      throw new Error(`Разрешение экспорта должно делиться на 1024 (получено ${res})`);
    const tile = Math.min(res, 1024);
    const tiled = res > tile;
    const margin = tiled ? 1 : 0;
    const size = tile + margin * 2;
    const slot = this.createSlot(size, false);
    const enc = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const buf = new Uint8Array(tile * tile * 4);
    const result: Record<string, Blob> = {};
    const n = res / tile;
    const emit = Math.max(1, num(analyzeOutput(graph).params.emissionStrength, 1));
    const list = EXPORT_MAPS.filter((m) => ids.includes(m.id));
    let step = 0;
    try {
      for (const m of list) {
        const full = new Uint8ClampedArray(res * res * 4);
        for (let ty = 0; ty < n; ty++) {
          for (let tx = 0; tx < n; tx++) {
            this.bake(graph, slot, { fullRes: res, origin: [tx * tile - margin, ty * tile - margin], wrap: !tiled });
            const u = this.encode.uniforms;
            u.tA0.value = slot.rtA.textures[0];
            u.tA1.value = slot.rtA.textures[1];
            u.tA2.value = slot.rtA.textures[2];
            u.tA3.value = slot.rtA.textures[3];
            u.tN.value = slot.rtB.textures[0];
            u.u_mode.value = m.mode;
            u.u_emit.value = emit;
            this.run(this.encode, enc);
            this.renderer.readRenderTargetPixels(enc, margin, margin, tile, tile, buf);
            for (let r = 0; r < tile; r++) {
              const dy = res - 1 - (ty * tile + r);
              full.set(buf.subarray(r * tile * 4, (r + 1) * tile * 4), (dy * res + tx * tile) * 4);
            }
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = res;
        canvas.getContext("2d")!.putImageData(new ImageData(full, res, res), 0, 0);
        result[m.file] = await new Promise<Blob>((ok, fail) =>
          canvas.toBlob((b) => (b ? ok(b) : fail(new Error("toBlob"))), "image/png"),
        );
        step++;
        onProgress?.(step / list.length, m.label);
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      slot.dispose();
      enc.dispose();
    }
    return result;
  }

  /** Быстрый расчёт линейных средних значений текстурированных каналов при t=0 без кодирования PNG (для lab.material/1). */
  sampleAppearanceMeans(graph: MaterialGraph, size = 256): AppearanceMapMeans {
    if (!Number.isInteger(size) || size < 16 || size > 1024)
      throw new Error(`Некорректное разрешение выборки: ${size}`);
    const { connected, params } = analyzeOutput(graph);
    const hasColor = connected.has("baseColor");
    const hasRough = connected.has("roughness");
    const hasMetal = connected.has("metalness");
    const hasAo = connected.has("ao");
    const hasCoat = connected.has("clearcoat");
    if (!hasColor && !hasRough && !hasMetal && !hasAo && !hasCoat) return {};
    const slot = this.createSlot(size, false);
    const enc = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const buf = new Uint8Array(size * size * 4);
    const means: AppearanceMapMeans = {};
    try {
      this.bake(graph, slot, { fullRes: size, origin: [0, 0], wrap: true, time: 0 });
      const u = this.encode.uniforms;
      u.tA0.value = slot.rtA.textures[0];
      u.tA1.value = slot.rtA.textures[1];
      u.tA2.value = slot.rtA.textures[2];
      u.tA3.value = slot.rtA.textures[3];
      u.tN.value = slot.rtB.textures[0];
      u.u_emit.value = Math.max(1, num(params.emissionStrength, 1));
      const readMode = (mode: number) => {
        u.u_mode.value = mode;
        this.run(this.encode, enc);
        this.renderer.readRenderTargetPixels(enc, 0, 0, size, size, buf);
        return rgba8ToMean(buf, size, size);
      };
      if (hasColor) means.baseColor = linearMeanToHex(readMode(0).linearMean);
      if (hasRough || hasMetal || hasAo) {
        const orm = readMode(7);
        if (hasAo) means.ao = roundChannel(orm.mean[0]);
        if (hasRough) means.roughness = roundChannel(orm.mean[1]);
        if (hasMetal) means.metalness = roundChannel(orm.mean[2]);
      }
      if (hasCoat) means.clearcoat = roundChannel(readMode(11).mean[0]);
    } finally {
      slot.dispose();
      enc.dispose();
    }
    return means;
  }

  dispose() {
    for (const e of this.programs.values()) e.material.dispose();
    this.programs.clear();
    this.post.dispose();
    this.encode.dispose();
    this.quad.geometry.dispose();
    if (this.quad.material instanceof THREE.Material) this.quad.material.dispose();
  }
}
