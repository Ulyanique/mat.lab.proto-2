import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { LabMaterialAppearance } from "@/lib/procmat/lab-material";
import { applyBoxUv } from "./geometry";
import type { MapName, MapPackage } from "./maps";

const number = (value: unknown, fallback: number) => (typeof value === "number" ? value : fallback);

export class PartScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
  private controls: OrbitControls;
  private mesh: THREE.Mesh | null = null;
  private material = new THREE.MeshPhysicalMaterial({ color: 0x9fa8b2, roughness: 0.5, metalness: 0.2 });
  private textures: THREE.Texture[] = [];
  private bitmaps: ImageBitmap[] = [];
  private scaleMm = 100;
  private pmrem: THREE.PMREMGenerator;
  private env: THREE.WebGLRenderTarget;
  private animation = 0;
  private observer: ResizeObserver;
  private disposed = false;
  private generation = 0;
  private wireframe = false;
  private autoRotate = false;
  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x17191d);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene.add(new THREE.HemisphereLight(0xf1f5ff, 0x303238, 1.5));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(2, 4, 5);
    this.scene.add(light);
    const room = new RoomEnvironment();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = this.pmrem.fromScene(room);
    room.dispose();
    this.scene.environment = this.env.texture;
    this.camera.position.set(1.3, 0.9, 2.4);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 10;
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    const tick = () => {
      this.animation = requestAnimationFrame(tick);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }
  private resize() {
    const width = Math.max(1, this.canvas.clientWidth),
      height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  setPart(geometry: THREE.BufferGeometry) {
    applyBoxUv(geometry, this.scaleMm);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!,
      center = box.getCenter(new THREE.Vector3()),
      size = box.getSize(new THREE.Vector3());
    const scale = 1.5 / Math.max(size.x, size.y, size.z);
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.copy(center).multiplyScalar(-scale);
    mesh.scale.setScalar(scale);
    // Keep UVs in source millimetres; rotate only the parent (STL Z-up -> viewer Y-up).
    const group = new THREE.Group();
    group.rotation.x = -Math.PI / 2;
    group.add(mesh);
    if (this.mesh) {
      this.scene.remove(this.mesh.parent!);
      this.mesh.geometry.dispose();
    }
    this.mesh = mesh;
    this.scene.add(group);
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(1.6, 1.2, 2.8);
    this.controls.update();
  }
  async setMaps(pkg: MapPackage) {
    const gen = ++this.generation;
    const textures: THREE.Texture[] = [],
      bitmaps: ImageBitmap[] = [];
    const byName: Partial<Record<MapName, THREE.Texture>> = {};
    try {
      for (const [key, data] of Object.entries(pkg.maps) as [MapName, Uint8Array][]) {
        const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/png" }), {
          imageOrientation: "flipY",
        });
        bitmaps.push(bitmap);
        if (this.disposed || gen !== this.generation) throw new Error("Загрузка отменена");
        const tex = new THREE.Texture(bitmap);
        tex.needsUpdate = true;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        if (key === "basecolor" || key === "emissive") tex.colorSpace = THREE.SRGBColorSpace;
        textures.push(tex);
        byName[key] = tex;
      }
      if (this.mesh) applyBoxUv(this.mesh.geometry, pkg.appearance.scaleMm);
      const m = new THREE.MeshPhysicalMaterial({
        color: byName.basecolor
          ? 0xffffff
          : typeof pkg.appearance.color === "string"
            ? pkg.appearance.color
            : typeof pkg.appearance.mapMeans?.baseColor === "string"
              ? pkg.appearance.mapMeans.baseColor
              : "#808080",
        map: byName.basecolor ?? null,
        normalMap: byName.normal ?? null,
        roughness: byName.roughness ? 1 : number(pkg.appearance.roughness ?? pkg.appearance.mapMeans?.roughness, 0.5),
        roughnessMap: byName.roughness ?? null,
        metalness: byName.metalness ? 1 : number(pkg.appearance.metalness ?? pkg.appearance.mapMeans?.metalness, 0),
        metalnessMap: byName.metalness ?? null,
        aoMap: byName.ao ?? null,
        emissive: byName.emissive ? 0xffffff : 0x000000,
        emissiveMap: byName.emissive ?? null,
        alphaMap: byName.opacity ?? null,
        transparent: !!byName.opacity,
        ior: number(pkg.appearance.ior, 1.5),
        sheen: number(pkg.appearance.sheen, 0),
        clearcoat: number(pkg.appearance.clearcoat ?? pkg.appearance.mapMeans?.clearcoat, 0),
        clearcoatRoughness: number(pkg.appearance.clearcoatRoughness, 0.05),
      });
      const oldMaterial = this.material,
        oldTextures = this.textures,
        oldBitmaps = this.bitmaps;
      m.wireframe = this.wireframe;
      this.material = m;
      this.textures = textures;
      this.bitmaps = bitmaps;
      this.scaleMm = pkg.appearance.scaleMm;
      if (this.mesh) this.mesh.material = m;
      oldMaterial.dispose();
      oldTextures.forEach((t) => t.dispose());
      oldBitmaps.forEach((b) => b.close());
    } catch (error) {
      textures.forEach((t) => t.dispose());
      bitmaps.forEach((b) => b.close());
      throw error;
    }
  }
  setLabAppearance(appearance: LabMaterialAppearance) {
    this.generation++;
    const m = new THREE.MeshPhysicalMaterial({
      color: appearance.baseColor,
      roughness: appearance.roughness,
      metalness: appearance.metalness,
      clearcoat: appearance.clearcoat ?? 0,
      clearcoatRoughness: appearance.clearcoatRoughness ?? 0.05,
      sheen: appearance.sheen ?? 0,
      iridescence: appearance.iridescence ?? 0,
      iridescenceIOR: appearance.iridescenceIOR ?? 1.3,
      ...(appearance.iridescenceThicknessNm
        ? {
            iridescenceThicknessMinimum: appearance.iridescenceThicknessNm[0],
            iridescenceThicknessMaximum: appearance.iridescenceThicknessNm[1],
          }
        : {}),
    });
    const oldMaterial = this.material,
      oldTextures = this.textures,
      oldBitmaps = this.bitmaps;
    m.wireframe = this.wireframe;
    this.material = m;
    this.textures = [];
    this.bitmaps = [];
    if (this.mesh) this.mesh.material = m;
    oldMaterial.dispose();
    oldTextures.forEach((t) => t.dispose());
    oldBitmaps.forEach((b) => b.close());
  }
  setAppearanceJson(appearance: MapPackage["appearance"]) {
    this.generation++;
    if (this.mesh) applyBoxUv(this.mesh.geometry, appearance.scaleMm);
    const m = new THREE.MeshPhysicalMaterial({
      color:
        typeof appearance.color === "string"
          ? appearance.color
          : typeof appearance.mapMeans?.baseColor === "string"
            ? appearance.mapMeans.baseColor
            : "#808080",
      roughness: number(appearance.roughness ?? appearance.mapMeans?.roughness, 0.5),
      metalness: number(appearance.metalness ?? appearance.mapMeans?.metalness, 0),
      ior: number(appearance.ior, 1.5),
      sheen: number(appearance.sheen, 0),
      clearcoat: number(appearance.clearcoat ?? appearance.mapMeans?.clearcoat, 0),
      clearcoatRoughness: number(appearance.clearcoatRoughness, 0.05),
    });
    const oldMaterial = this.material,
      oldTextures = this.textures,
      oldBitmaps = this.bitmaps;
    m.wireframe = this.wireframe;
    this.material = m;
    this.textures = [];
    this.bitmaps = [];
    this.scaleMm = appearance.scaleMm;
    if (this.mesh) this.mesh.material = m;
    oldMaterial.dispose();
    oldTextures.forEach((t) => t.dispose());
    oldBitmaps.forEach((b) => b.close());
  }
  resetCamera() {
    this.controls.target.set(0, 0, 0);
    if (this.mesh) this.camera.position.set(1.6, 1.2, 2.8);
    else this.camera.position.set(1.3, 0.9, 2.4);
    this.controls.update();
  }
  toggleWireframe(): boolean {
    this.wireframe = !this.wireframe;
    this.material.wireframe = this.wireframe;
    this.material.needsUpdate = true;
    return this.wireframe;
  }
  toggleAutoRotate(): boolean {
    this.autoRotate = !this.autoRotate;
    this.controls.autoRotate = this.autoRotate;
    return this.autoRotate;
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    cancelAnimationFrame(this.animation);
    this.observer.disconnect();
    this.mesh?.geometry.dispose();
    this.material.dispose();
    this.textures.forEach((t) => t.dispose());
    this.bitmaps.forEach((b) => b.close());
    this.controls.dispose();
    this.env.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
  }
}
