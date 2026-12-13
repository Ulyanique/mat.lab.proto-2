/**
 * Оффскрин-пекарь галереи (И-5): один WebGLRenderer + Baker из procmat,
 * миниатюры и просмотр рендерятся в собственный canvas. Подсказка показа
 * (graph.view) применяется на уровне рендерера: тонмаппинг, фон, bloom,
 * экспозиция — материалы открываются «как задумано» без ручной настройки.
 * Время бейка задаётся явно — витрина детерминирована (freeze-соглашение студии).
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TeapotGeometry } from "three/addons/geometries/TeapotGeometry.js";
import { Baker, type BakeSlot } from "@/lib/procmat/baker";
import { buildMaterial, applyTiling } from "@/lib/procmat/three";
import type { MaterialGraph } from "@/lib/procmat/types";
import type { ViewHintTarget } from "@/lib/procmat/view-hint";

const TONE_MAP = {
  neutral: THREE.NeutralToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  none: THREE.NoToneMapping,
} as const;

export interface RenderSpec extends ViewHintTarget {
  tone?: "neutral" | "aces" | "agx" | "none";
  background?: "env" | "dark" | "light";
}

export type ShapeKind = "sphere" | "cube" | "cylinder" | "torus" | "teapot";

export function makeGeometry(kind: ShapeKind): THREE.BufferGeometry {
  switch (kind) {
    case "cube":
      return new RoundedBoxGeometry(0.82, 0.82, 0.82, 3, 0.06);
    case "cylinder":
      return new THREE.CylinderGeometry(0.42, 0.42, 0.9, 64);
    case "torus":
      return new THREE.TorusGeometry(0.36, 0.16, 32, 96);
    case "teapot":
      return new TeapotGeometry(0.42, 12);
    default:
      return new THREE.SphereGeometry(0.5, 64, 48);
  }
}

export class GalleryBaker {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private baker: Baker;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.Texture;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  private mat = new THREE.MeshPhysicalMaterial();
  private mesh: THREE.Mesh;
  private slots = new Map<number, BakeSlot>();
  private composer: EffectComposer | null = null;
  private disposed = false;

  constructor(size: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.canvas.height = size;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true });
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = this.pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.baker = new Baker(this.renderer);
    this.scene.environment = this.env;
    this.cam.position.set(0, 0, 2.05);
    this.mesh = new THREE.Mesh(makeGeometry("sphere"), this.mat);
    this.scene.add(this.mesh);
  }

  setShape(kind: ShapeKind) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = makeGeometry(kind);
  }

  private slot(size: number): BakeSlot {
    let s = this.slots.get(size);
    if (!s) {
      s = this.baker.createSlot(size);
      this.slots.set(size, s);
    }
    return s;
  }

  /** Скомпилировать карты материала и подготовить MeshPhysicalMaterial сцены. */
  prepare(graph: MaterialGraph, time: number, size = 256, tiling?: number) {
    const s = this.slot(size);
    this.baker.bake(graph, s, { time });
    buildMaterial(graph, s.maps, this.mat);
    applyTiling(s.maps, tiling ?? graph.tiling ?? 1);
  }

  /** Применить подсказку показа + снять кадр (dataURL). */
  shot(spec: RenderSpec, format: "image/jpeg" | "image/png" = "image/jpeg", quality = 0.85): string {
    this.applySpec(spec);
    this.render(spec);
    return this.canvas.toDataURL(format, quality);
  }

  /** Отрисовать текущий prepare() прямо в canvas (живой просмотр). */
  frame(spec: RenderSpec) {
    this.applySpec(spec);
    this.render(spec);
  }

  private applySpec(spec: RenderSpec) {
    this.renderer.toneMapping = TONE_MAP[spec.tone ?? "neutral"];
    this.renderer.toneMappingExposure = spec.exposure ?? 1;
    const bg = spec.background ?? "env";
    if (bg === "env") {
      this.scene.background = this.env;
      this.scene.backgroundBlurriness = 0.55;
    } else {
      this.scene.background = new THREE.Color(bg === "dark" ? 0x101012 : 0xe6e6e8);
    }
  }

  private render(spec: RenderSpec) {
    if (spec.bloom) {
      if (!this.composer) {
        const c = new EffectComposer(this.renderer);
        c.addPass(new RenderPass(this.scene, this.cam));
        c.addPass(new UnrealBloomPass(new THREE.Vector2(this.canvas.width, this.canvas.height), 0.55, 0.5, 0.72));
        c.addPass(new OutputPass());
        this.composer = c;
      }
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cam);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const s of this.slots.values()) s.dispose();
    this.slots.clear();
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.env.dispose();
    this.pmrem.dispose();
    this.baker.dispose();
    this.renderer.dispose();
  }
}
