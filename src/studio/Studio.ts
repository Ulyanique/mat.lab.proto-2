import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TeapotGeometry } from "three/addons/geometries/TeapotGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Baker, type BakeSlot } from "@/lib/procmat/baker";
import { graphUsesTime } from "@/lib/procmat/compiler";
import { createSparks, type SparksHandle } from "@/lib/procmat/fx-points";
import { createSmoke, type SmokeHandle } from "@/lib/procmat/fx-smoke";
import { FRAG_VIEW, VERT_VIEW } from "@/lib/procmat/glsl";
import { getDef } from "@/lib/procmat/nodes";
import { DEFAULT_MICRO, installMicroOverlay, type MicroSettings } from "@/lib/procmat/micro-overlay";
import { applyDisplacement, applyTiling, buildMaterial } from "@/lib/procmat/three";
import { analyzeOutput, num } from "@/lib/procmat/graph";
import type { MaterialGraph } from "@/lib/procmat/types";

export type Primitive = "sphere" | "cube" | "torus" | "cylinder" | "plane" | "teapot" | "knot";
export type EnvName = "studio" | "sky" | "contrast" | "overcast";
export type Channel =
  "render" | "color" | "normal" | "roughness" | "metalness" | "ao" | "height" | "emission" | "transmission" | "node";
export type Tone = "neutral" | "aces" | "agx" | "none";

export interface ViewSettings extends MicroSettings {
  primitive: Primitive;
  env: EnvName;
  background: "env" | "dark" | "light";
  floor: boolean;
  channel: Channel;
  tiling: number;
  displace: boolean;
  res: number;
  autoRotate: boolean;
  wireframe: boolean;
  exposure: number;
  tone: Tone;
  /** bloom-постпроцесс (свечение эмиссии) */
  bloom: boolean;
}

export const DEFAULT_VIEW: ViewSettings = {
  ...DEFAULT_MICRO,
  primitive: "sphere",
  env: "studio",
  background: "env",
  floor: false,
  channel: "render",
  tiling: 1,
  displace: false,
  res: 1024,
  autoRotate: false,
  wireframe: false,
  exposure: 1,
  tone: "neutral",
  bloom: false,
};

/** Период перебейка анимированных материалов (~30 Гц) */
const ANIM_INTERVAL_MS = 1000 / 30;

function makeGeometry(p: Primitive): THREE.BufferGeometry {
  switch (p) {
    case "sphere":
      return new THREE.SphereGeometry(0.5, 192, 128);
    case "cube":
      return new RoundedBoxGeometry(0.8, 0.8, 0.8, 12, 0.035);
    case "torus":
      return new THREE.TorusGeometry(0.34, 0.15, 96, 192);
    case "cylinder":
      return new THREE.CylinderGeometry(0.38, 0.38, 0.9, 160, 96);
    case "plane":
      return new THREE.PlaneGeometry(1.1, 1.1, 256, 256);
    case "teapot":
      return new TeapotGeometry(0.42, 20);
    case "knot":
      return new THREE.TorusKnotGeometry(0.3, 0.11, 320, 64);
  }
}

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform float sunPower;
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.55)) : mix(horizon * 0.75, ground, clamp(-h * 5.0, 0.0, 1.0));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  col += vec3(1.0, 0.93, 0.8) * (pow(s, 1200.0) * sunPower + pow(s, 24.0) * sunPower * 0.015);
  gl_FragColor = vec4(col, 1.0);
}`;

function skyScene(zenith: number[], horizon: number[], ground: number[], sunPower: number) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader:
      "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: SKY_FRAG,
    uniforms: {
      zenith: { value: new THREE.Vector3(...zenith) },
      horizon: { value: new THREE.Vector3(...horizon) },
      ground: { value: new THREE.Vector3(...ground) },
      sunDir: { value: new THREE.Vector3(0.55, 0.62, 0.45) },
      sunPower: { value: sunPower },
    },
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat));
  return scene;
}

function contrastScene() {
  const scene = new THREE.Scene();
  const strip = (w: number, h: number, pos: number[], rot: number[], k: number, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(tint[0], tint[1], tint[2]).multiplyScalar(k),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    scene.add(m);
  };
  strip(8, 1.2, [0, 4.5, 0], [Math.PI / 2, 0, 0], 22);
  strip(0.9, 7, [-5, 1, 1], [0, Math.PI / 2, 0], 14, [0.85, 0.92, 1]);
  strip(0.9, 7, [5, 1, -1], [0, Math.PI / 2, 0], 14, [1, 0.9, 0.78]);
  strip(5, 0.5, [0, 0.5, -6], [0, 0, 0], 8);
  strip(10, 10, [0, -4.5, 0], [Math.PI / 2, 0, 0], 0.15);
  return scene;
}

export class Studio {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(33, 1, 0.05, 100);
  controls: OrbitControls;
  baker: Baker;
  slot: BakeSlot;
  view: ViewSettings = { ...DEFAULT_VIEW };
  graph: MaterialGraph | null = null;
  previewNode: string | null = null;
  material = new THREE.MeshPhysicalMaterial();
  private setMicro = installMicroOverlay(this.material);
  mesh: THREE.Mesh;
  floor: THREE.Mesh;
  viewMat: THREE.ShaderMaterial;
  /** Искры lab.fx/1 (stateless GPU-частицы; время — uniform) */
  sparks: SparksHandle;
  /** Дым lab.fx/1 (point-sprite билборды) */
  smoke: SmokeHandle;
  planeGeo = new THREE.PlaneGeometry(1.5, 1.5);
  onError?: (msg: string | null) => void;
  onStats?: (ms: number, res: number) => void;
  private envs = new Map<EnvName, THREE.Texture>();
  private pmrem: THREE.PMREMGenerator;
  /** Постпроцессинг собирается лениво — при первом включении bloom (старт не тяжелеет) */
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private dirty = true;
  private raf = 0;
  private builtPrimitive: Primitive | null = null;
  private lastError: string | null = null;
  private w = 1;
  private h = 1;
  /** Анимация: текущее время (секунды), заморозка и признак анимированности текущего графа */
  time = 0;
  frozen = false;
  private animated = false;
  /** у текущего графа есть эффекты lab.fx/1 (искры) */
  private fxActive = false;
  private lastAnimMs = 0;
  private lastTickMs = 0;
  private thumb?: {
    slot: BakeSlot;
    scene: THREE.Scene;
    cam: THREE.PerspectiveCamera;
    mat: THREE.MeshPhysicalMaterial;
    ctx: CanvasRenderingContext2D;
    canvas: HTMLCanvasElement;
  };
  /** Малый слот для интерактивных правок: бейк за ~1 мс при драге слайдера */
  private previewSlot: BakeSlot;
  /** Последний слот, в который выполнялся бейк (для шейдер-вью и обновления материала) */
  private lastBaked: BakeSlot | null = null;
  private fullTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.debug.onShaderError = (gl, program, _vs, fs) => {
      const log = (gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(program) || "ошибка шейдера").trim();
      console.error("[procmat] shader error\n" + log);
      this.lastError = "Ошибка шейдера: " + log.split("\n").slice(0, 3).join(" ");
      this.onError?.(this.lastError);
    };
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.baker = new Baker(this.renderer);
    this.slot = this.baker.createSlot(this.view.res);
    this.previewSlot = this.baker.createSlot(256);

    this.camera.position.set(0.0, 0.28, 2.15);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 6;
    this.controls.autoRotateSpeed = 1.2;
    this.controls.addEventListener("change", () => (this.dirty = true));

    this.mesh = new THREE.Mesh(makeGeometry("sphere"), this.material);
    this.builtPrimitive = "sphere";
    this.scene.add(this.mesh);
    this.sparks = createSparks();
    this.sparks.points.visible = false;
    this.scene.add(this.sparks.points);
    this.smoke = createSmoke();
    this.smoke.points.visible = false;
    this.scene.add(this.smoke.points);

    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    const cx = cv.getContext("2d")!;
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        cx.fillStyle = (x + y) % 2 ? "#4b4b50" : "#1b1b1e";
        cx.fillRect(x * 128, y * 128, 128, 128);
      }
    const ct = new THREE.CanvasTexture(cv);
    ct.colorSpace = THREE.SRGBColorSpace;
    ct.wrapS = ct.wrapT = THREE.RepeatWrapping;
    ct.repeat.set(6, 6);
    ct.anisotropy = 8;
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshStandardMaterial({ map: ct, roughness: 0.75 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.visible = false;
    this.scene.add(this.floor);

    this.viewMat = new THREE.ShaderMaterial({
      vertexShader: VERT_VIEW,
      fragmentShader: FRAG_VIEW,
      uniforms: { tex: { value: null }, u_mode: { value: 0 }, u_gain: { value: 1 }, u_tile: { value: 1 } },
    });

    this.applyView(true);
    this.lastTickMs = performance.now();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min((now - this.lastTickMs) / 1000, 0.1);
      this.lastTickMs = now;
      this.controls.update();
      if (this.animated && !this.frozen && now - this.lastAnimMs >= ANIM_INTERVAL_MS) {
        this.lastAnimMs = now;
        this.time += dt;
        this.rebuild(this.slot);
      }
      if (this.fxActive) {
        this.sparks.setTime(this.time);
        this.smoke.setTime(this.time);
      }
      if (this.dirty || (this.view.autoRotate && this.view.channel === "render")) {
        this.dirty = false;
        this.renderFrame();
      }
    };
    tick(this.lastTickMs);
  }

  /** Кадр: с bloom-постпроцессом или напрямую */
  private renderFrame() {
    if (this.view.bloom) {
      if (!this.composer) this.buildComposer();
      this.composer!.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private buildComposer() {
    const c = new EffectComposer(this.renderer);
    c.setPixelRatio(this.renderer.getPixelRatio());
    c.setSize(this.w || 2, this.h || 2);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(this.w || 2, this.h || 2), 0.55, 0.5, 0.72);
    c.addPass(this.bloomPass);
    c.addPass(new OutputPass());
    this.composer = c;
  }

  /* ---------- окружение ---------- */
  private getEnv(name: EnvName): THREE.Texture {
    let t = this.envs.get(name);
    if (t) return t;
    if (name === "studio") t = this.pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    else if (name === "sky")
      t = this.pmrem.fromScene(
        skyScene([0.16, 0.36, 0.85], [0.8, 0.88, 1.0], [0.22, 0.2, 0.18], 60),
        0,
        0.1,
        100,
      ).texture;
    else if (name === "overcast")
      t = this.pmrem.fromScene(skyScene([0.7, 0.74, 0.8], [0.9, 0.9, 0.9], [0.18, 0.18, 0.18], 0), 0, 0.1, 100).texture;
    else t = this.pmrem.fromScene(contrastScene(), 0.01, 0.1, 100).texture;
    this.envs.set(name, t);
    return t;
  }

  /* ---------- настройки вида ---------- */
  /**
   * Freeze-режим детерминизма: время остановлено на t (по умолчанию 0).
   * Включается параметрами URL `?freeze=1&t=2` — визуальные тесты и снятие
   * скриншотов получают одинаковые кадры (LABS-015).
   */
  setFrozen(frozen: boolean, t?: number) {
    this.frozen = frozen;
    if (t !== undefined && Number.isFinite(t)) this.time = Math.max(0, t);
    if (frozen) this.rebuild(this.slot);
  }

  setView(patch: Partial<ViewSettings>) {
    const prev = this.view;
    this.view = { ...prev, ...patch };
    this.setMicro(this.view);
    if (patch.res !== undefined && patch.res !== prev.res) {
      this.slot.dispose();
      this.slot = this.baker.createSlot(this.view.res);
      this.lastBaked = null;
      this.material.userData.key = "";
      this.rebuild(this.slot);
    }
    this.applyView(patch.primitive !== undefined || patch.channel !== undefined);
    if (patch.channel !== undefined && (patch.channel === "node" || prev.channel === "node")) this.rebuild();
    else if (patch.tiling !== undefined || patch.displace !== undefined) this.applyMaterialExtras();
  }

  private applyView(force = false) {
    const v = this.view;
    const isRender = v.channel === "render";
    const env = this.getEnv(v.env);
    this.scene.environment = env;
    if (!isRender) this.scene.background = new THREE.Color(0x0e0e10);
    else if (v.background === "env") {
      this.scene.background = env;
      this.scene.backgroundBlurriness = 0.3;
    } else this.scene.background = new THREE.Color(v.background === "dark" ? 0x101012 : 0xe6e6e8);
    this.renderer.toneMapping = {
      neutral: THREE.NeutralToneMapping,
      aces: THREE.ACESFilmicToneMapping,
      agx: THREE.AgXToneMapping,
      none: THREE.NoToneMapping,
    }[v.tone];
    this.renderer.toneMappingExposure = v.exposure;
    this.controls.autoRotate = v.autoRotate && isRender;
    this.material.wireframe = Boolean(v.wireframe) && isRender;

    if (force || this.builtPrimitive !== v.primitive) {
      if (this.builtPrimitive !== v.primitive) {
        this.mesh.geometry.dispose();
        this.mesh.geometry = makeGeometry(v.primitive);
        this.builtPrimitive = v.primitive;
      }
    }
    if (isRender) {
      this.mesh.material = this.material;
      if (this.mesh.geometry === this.planeGeo) this.mesh.geometry = makeGeometry(v.primitive);
    } else {
      this.mesh.material = this.viewMat;
      this.mesh.geometry = this.planeGeo;
    }
    if (force) {
      if (!isRender) {
        this.camera.position.set(0, 0, 2.3);
        this.controls.target.set(0, 0, 0);
      } else if (
        this.camera.position.z < 0.1 ||
        (Math.abs(this.camera.position.x) < 1e-6 && this.camera.position.y === 0)
      )
        this.camera.position.set(0, 0.28, 2.15);
      this.controls.update();
    }
    this.mesh.geometry.computeBoundingBox();
    const bb = this.mesh.geometry.boundingBox!;
    this.floor.position.y = bb.min.y - 0.003;
    this.floor.visible = v.floor && isRender && v.primitive !== "plane";
    this.updateViewMat();
    this.dirty = true;
  }

  private updateViewMat() {
    const u = this.viewMat.uniforms;
    const m = (this.lastBaked ?? this.slot).maps;
    const map: Record<string, [THREE.Texture, number]> = {
      color: [m.color, 0],
      normal: [m.normal, 1],
      roughness: [m.orm, 3],
      metalness: [m.orm, 4],
      ao: [m.orm, 2],
      height: [m.height, 2],
      emission: [m.emission, 0],
      transmission: [m.trans, 2],
    };
    let sel: [THREE.Texture, number] = map[this.view.channel] ?? [m.color, 0];
    if (this.view.channel === "node") sel = [m.color, this.previewIsColor ? 0 : 1];
    u.tex.value = sel[0];
    u.u_mode.value = sel[1];
    u.u_tile.value = this.view.tiling;
  }
  private previewIsColor = false;

  private applyMaterialExtras(slot: BakeSlot = this.lastBaked ?? this.slot) {
    if (!this.graph) return;
    applyTiling(slot.maps, this.view.tiling);
    applyDisplacement(
      this.material,
      slot.maps,
      { ...this.graph, tiling: this.view.tiling },
      this.view.displace && this.view.channel === "render",
      1,
    );
    this.updateViewMat();
    this.dirty = true;
  }

  /* ---------- граф ---------- */
  /**
   * Обновление графа. Во время интерактивных правок (драг слайдера, ввод текста)
   * сначала выполняется быстрый бейк в малый слот 256², а через FULL_DELAY_MS после
   * последнего изменения — полный бейк в рабочем разрешении. `final` пропускает
   * превью-стадию (например, при загрузке материала из библиотеки не во время драга).
   */
  setGraph(graph: MaterialGraph, previewNode: string | null = null, opts: { final?: boolean } = {}) {
    this.graph = graph;
    this.previewNode = previewNode;
    this.animated = graphUsesTime(graph) || !!graph.fx?.sparks;
    this.fxActive = !!graph.fx?.sparks && this.view.channel === "render";
    if (opts.final) {
      if (this.fullTimer) {
        clearTimeout(this.fullTimer);
        this.fullTimer = null;
      }
      this.rebuild(this.slot);
      return;
    }
    this.rebuild(this.previewSlot);
    if (this.fullTimer) clearTimeout(this.fullTimer);
    this.fullTimer = setTimeout(() => {
      this.fullTimer = null;
      if (this.graph) this.rebuild(this.slot);
    }, 280);
  }

  private previewGraph(graph: MaterialGraph, node: string): MaterialGraph | null {
    const src = graph.nodes.find((n) => n.id === node);
    if (!src) return null;
    const def = getDef(src.type);
    if (!def.outputs.length) return null;
    this.previewIsColor = def.outputs[0].type === "c";
    return {
      ...graph,
      nodes: [
        ...graph.nodes.filter((n) => n.type !== "output"),
        { id: "__pv", type: "output", params: {}, in: { baseColor: `${node}.${def.outputs[0].name}` } },
      ],
    };
  }

  rebuild(slot: BakeSlot = this.slot) {
    if (!this.graph) return;
    try {
      this.lastError = null;
      let g = this.graph;
      if (this.view.channel === "node" && this.previewNode)
        g = this.previewGraph(this.graph, this.previewNode) ?? this.graph;
      this.baker.bake(g, slot, { time: this.time });
      this.lastBaked = slot;
      buildMaterial(this.graph, slot.maps, this.material);
      this.material.wireframe = Boolean(this.view.wireframe) && this.view.channel === "render";
      this.applyMaterialExtras(slot);
      this.updateFx();
      if (slot === this.slot) this.onStats?.(this.baker.lastBakeMs, slot.size);
      this.onError?.(this.lastError);
    } catch (e) {
      this.onError?.(e instanceof Error ? e.message : String(e));
    }
    this.dirty = true;
  }

  /* ---------- служебное ---------- */
  /** Настройка эффектов lab.fx/1 под текущий граф и вид (видимы только в «Рендере») */
  private updateFx() {
    const g = this.graph;
    const on = (!!g?.fx?.sparks || !!g?.fx?.smoke) && this.view.channel === "render";
    this.fxActive = on;
    const bs = this.mesh.geometry.boundingSphere;
    const radius = Math.max(0.05, bs?.radius ?? 0.5);
    // искры
    const sparksOn = on && !!g?.fx?.sparks;
    if (sparksOn) this.sparks.setSparks(g.fx!.sparks!, radius, this.h || 600);
    else this.sparks.points.visible = false;
    // дым
    const sm = g?.fx?.smoke;
    if (on && sm) {
      this.smoke.setEnabled(true, radius, sm.count, sm.seed, sm.life, sm.size, sm.rise);
      this.smoke.setTime(this.time);
    } else this.smoke.points.visible = false;
  }

  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(this.w, this.h);
    this.updateFx();
    this.dirty = true;
  }

  invalidate() {
    this.dirty = true;
  }

  /** Вписать модель в кадр (DECISIONS D-9: F / Home) */
  resetCamera() {
    if (this.view.channel === "render") {
      this.camera.position.set(0, 0.28, 2.15);
    } else {
      this.camera.position.set(0, 0, 2.3);
    }
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.dirty = true;
  }

  screenshot(): Promise<Blob | null> {
    this.renderFrame();
    return new Promise((r) => this.canvas.toBlob((b) => r(b), "image/png"));
  }

  /** Миниатюра материала: сфера, отрисованная в углу основного холста и скопированная в 2D */
  thumbnail(graph: MaterialGraph, size = 96): string | null {
    try {
      if (this.renderer.domElement.height < size || this.renderer.domElement.width < size) return null;
      if (!this.thumb) {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x131315);
        const mat = new THREE.MeshPhysicalMaterial();
        scene.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 64, 48), mat));
        const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
        cam.position.set(0, 0, 2.05);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        // бейк 128²: для миниатюры 96 px хватает, а стоимость — в 4 раза ниже
        this.thumb = { slot: this.baker.createSlot(128), scene, cam, mat, ctx: canvas.getContext("2d")!, canvas };
      }
      const t = this.thumb;
      const env = this.getEnv(this.view.env);
      t.scene.environment = env;
      t.scene.background = env;
      t.scene.backgroundBlurriness = 0.55;
      this.baker.bake(graph, t.slot);
      buildMaterial(graph, t.slot.maps, t.mat);
      applyTiling(t.slot.maps, graph.tiling ?? 1);
      const r = this.renderer;
      const pr = r.getPixelRatio();
      const css = size / pr;
      r.setScissorTest(true);
      r.setViewport(0, 0, css, css);
      r.setScissor(0, 0, css, css);
      r.render(t.scene, t.cam);
      t.ctx.clearRect(0, 0, size, size);
      t.ctx.drawImage(r.domElement, 0, r.domElement.height - size, size, size, 0, 0, size, size);
      r.setScissorTest(false);
      r.setViewport(0, 0, this.w, this.h);
      this.dirty = true;
      return t.canvas.toDataURL("image/jpeg", 0.82);
    } catch (e) {
      console.warn("thumbnail", e);
      return null;
    }
  }

  async exportMaps(
    graph: MaterialGraph,
    res: number,
    ids: Parameters<Baker["exportMaps"]>[2],
    onProgress?: (p: number, l: string) => void,
  ) {
    return this.baker.exportMaps(graph, res, ids, onProgress);
  }

  sampleAppearanceMeans(graph: MaterialGraph, size = 256) {
    return this.baker.sampleAppearanceMeans(graph, size);
  }

  outputInfo() {
    return this.graph ? analyzeOutput(this.graph) : null;
  }
  heightScale() {
    return this.graph ? num(analyzeOutput(this.graph).params.heightScale, 0.02) : 0;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    if (this.fullTimer) clearTimeout(this.fullTimer);
    this.controls.dispose();
    this.sparks.dispose();
    this.smoke.dispose();
    this.composer?.dispose();
    this.baker.dispose();
    this.slot.dispose();
    this.previewSlot.dispose();
    for (const t of this.envs.values()) t.dispose();
    this.envs.clear();
    this.pmrem.dispose();
    this.mesh.geometry.dispose();
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
    this.planeGeo.dispose();
    this.viewMat.dispose();
    this.material.dispose();
    if (this.thumb) {
      this.thumb.slot.dispose();
      this.thumb.mat.dispose();
      (this.thumb.scene.children[0] as THREE.Mesh | undefined)?.geometry.dispose();
    }
    this.renderer.dispose();
  }
}
