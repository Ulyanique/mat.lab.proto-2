import JSZip from "jszip";
import { EXPORT_MAPS } from "./baker";
import { validateGraph } from "./compiler";
import { normalizeDensityKgM3, upgradeGraphDensity } from "./density";
import { analyzeOutput } from "./graph";
import { linearMeanToHex, roundChannel, tryPngMean } from "./png-mean";
import type { MaterialGraph } from "./types";

/** Линейные средние значения текстурированных каналов для получателей без исполнения графа (LABS-017). */
export interface AppearanceMapMeans {
  baseColor?: string;
  roughness?: number;
  metalness?: number;
  ao?: number;
  clearcoat?: number;
}

/** Experimental mat.proto-2 profile. material.json is also the manifest. */
export type Appearance = Record<string, unknown> & {
  schema: "appearance/1";
  id: string;
  name: string;
  scaleMm: number;
  tiling: number;
  density?: number;
  mapMeans?: AppearanceMapMeans;
  graph: string;
  maps: Record<string, string>;
};

type GraphWithAppearance = MaterialGraph & { exchangeAppearance?: Record<string, unknown> };
const mapNames = new Set<string>(EXPORT_MAPS.map((m) => m.file));
const mapMeanKeys = new Set(["baseColor", "roughness", "metalness", "ao", "clearcoat"]);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Считает средние значения подключённых к графу каналов по PNG-картам (цвет — в линейном пространстве, ORM — R/G/B). */
export function computeMapMeans(
  graph: MaterialGraph,
  rawMaps: Record<string, Uint8Array>,
): AppearanceMapMeans | undefined {
  const { connected } = analyzeOutput(graph);
  const means: AppearanceMapMeans = {};
  const orm = rawMaps.orm ? tryPngMean(rawMaps.orm) : null;
  if (connected.has("baseColor") && rawMaps.basecolor) {
    const c = tryPngMean(rawMaps.basecolor);
    if (c) means.baseColor = linearMeanToHex(c.linearMean);
  }
  if (connected.has("roughness")) {
    const own = rawMaps.roughness ? tryPngMean(rawMaps.roughness) : null;
    const val = own ? own.mean[0] : orm ? orm.mean[1] : undefined;
    if (val !== undefined) means.roughness = roundChannel(val);
  }
  if (connected.has("metalness")) {
    const own = rawMaps.metalness ? tryPngMean(rawMaps.metalness) : null;
    const val = own ? own.mean[0] : orm ? orm.mean[2] : undefined;
    if (val !== undefined) means.metalness = roundChannel(val);
  }
  if (connected.has("ao")) {
    const own = rawMaps.ao ? tryPngMean(rawMaps.ao) : null;
    const val = own ? own.mean[0] : orm ? orm.mean[0] : undefined;
    if (val !== undefined) means.ao = roundChannel(val);
  }
  if (connected.has("clearcoat") && rawMaps.clearcoat) {
    const c = tryPngMean(rawMaps.clearcoat);
    if (c) means.clearcoat = roundChannel(c.mean[0]);
  }
  return Object.keys(means).length ? means : undefined;
}

export function makeAppearance(
  graph: GraphWithAppearance,
  scaleMm: number,
  tiling: number,
  maps: Record<string, unknown>,
  mapMeans?: AppearanceMapMeans,
): Appearance {
  if (!Number.isFinite(scaleMm) || scaleMm <= 0 || scaleMm > 1_000_000)
    throw new Error("Размер тайла должен быть в диапазоне (0, 1000000] мм");
  if (!Number.isFinite(tiling) || tiling <= 0 || tiling > 1000) throw new Error("Некорректное повторение тайла");
  const { params, connected } = analyzeOutput(graph);
  const material: Record<string, unknown> = { ...(graph.exchangeAppearance ?? {}) };
  delete material.mapMeans;
  // Connected channels have no single representative value: the maps contain the result.
  for (const [key, source] of Object.entries({
    color: "baseColor",
    roughness: "roughness",
    metalness: "metalness",
    transmission: "transmission",
    clearcoat: "clearcoat",
    clearcoatRoughness: "clearcoatRoughness",
  })) {
    if (connected.has(source)) delete material[key];
    else material[key] = params[source];
  }
  for (const key of [
    "ior",
    "specularIntensity",
    "attenuationColor",
    "attenuationDistance",
    "sheen",
    "sheenColor",
    "sheenRoughness",
    "iridescence",
    "iridescenceIOR",
  ])
    material[key] = params[key];
  if (typeof params.iridMin !== "number" || typeof params.iridMax !== "number" || params.iridMin > params.iridMax)
    throw new Error("Минимальная толщина плёнки больше максимальной");
  material.iridescenceThickness = [params.iridMin, params.iridMax];
  if (typeof params.density === "number" && params.density > 0)
    material.density = normalizeDensityKgM3(params.density).densityKgM3;
  else delete material.density;
  if (mapMeans && Object.keys(mapMeans).length) material.mapMeans = mapMeans;
  const paths: Record<string, string> = {};
  for (const name of Object.keys(maps)) {
    if (!mapNames.has(name)) throw new Error(`Неизвестная карта: ${name}`);
    paths[name] = `maps/${name}.png`;
  }
  return {
    ...material,
    schema: "appearance/1",
    id: graph.id,
    name: graph.name,
    scaleMm,
    tiling,
    graph: "graph.json",
    maps: paths,
  };
}

export async function createMapPackage(
  graph: MaterialGraph,
  scaleMm: number,
  tiling: number,
  maps: Record<string, Blob | Uint8Array>,
): Promise<Uint8Array> {
  const errors = validateGraph(graph);
  if (errors.length) throw new Error(errors[0]);
  if (!Object.keys(maps).length) throw new Error("Выберите хотя бы одну карту");
  const { graph: normalized } = upgradeGraphDensity(graph);
  const mapBytes = Object.values(maps).reduce(
    (sum, data) => sum + (data instanceof Uint8Array ? data.byteLength : data.size),
    0,
  );
  if (mapBytes > 250_000_000) throw new Error("Карты слишком велики для импорта в студию");
  const rawMaps: Record<string, Uint8Array> = {};
  for (const [name, data] of Object.entries(maps)) {
    rawMaps[name] = data instanceof Uint8Array ? data : new Uint8Array(await data.arrayBuffer());
  }
  const mapMeans = computeMapMeans(normalized, rawMaps);
  const material = makeAppearance(normalized, scaleMm, tiling, rawMaps, mapMeans);
  const zip = new JSZip();
  // Appearance metadata lives in material.json, not duplicated in graph.json.
  const cleanGraph: GraphWithAppearance = { ...normalized };
  delete cleanGraph.exchangeAppearance;
  zip.file("graph.json", JSON.stringify({ ...cleanGraph, tiling }, null, 2));
  zip.file("material.json", JSON.stringify(material, null, 2));
  for (const [name, data] of Object.entries(rawMaps)) zip.file(`maps/${name}.png`, data);
  const bytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  if (bytes.byteLength > 100_000_000) throw new Error("ZIP больше 100 МБ: уменьшите разрешение или число карт");
  return bytes;
}

/** Check central directory sizes before JSZip can inflate untrusted JSON. ZIP64 and multi-disk are rejected. */
function checkZip(bytes: Uint8Array) {
  if (bytes.length > 100_000_000) throw new Error("ZIP больше 100 МБ");
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (d.getUint32(i, true) === 0x06054b50 && i + 22 + d.getUint16(i + 20, true) === bytes.length) {
      end = i;
      break;
    }
  }
  if (
    end < 0 ||
    d.getUint16(end + 4, true) ||
    d.getUint16(end + 6, true) ||
    d.getUint16(end + 8, true) !== d.getUint16(end + 10, true)
  )
    throw new Error("Повреждённый или многотомный ZIP");
  const count = d.getUint16(end + 10, true),
    size = d.getUint32(end + 12, true),
    offset = d.getUint32(end + 16, true);
  if (count > 32 || count === 0xffff || offset + size !== end)
    throw new Error("Неподдерживаемый ZIP или слишком много файлов");
  let pos = offset,
    total = 0;
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || d.getUint32(pos, true) !== 0x02014b50) throw new Error("Повреждённый каталог ZIP");
    const flags = d.getUint16(pos + 8, true),
      method = d.getUint16(pos + 10, true);
    const compressed = d.getUint32(pos + 20, true),
      expanded = d.getUint32(pos + 24, true);
    const n = d.getUint16(pos + 28, true),
      extra = d.getUint16(pos + 30, true),
      comment = d.getUint16(pos + 32, true);
    if (
      pos + 46 + n + extra + comment > end ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      compressed === 0xffffffff ||
      expanded === 0xffffffff
    )
      throw new Error("Неподдерживаемая запись ZIP");
    const name = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(pos + 46, pos + 46 + n));
    if (!/^(material\.json|graph\.json|maps\/[a-z]+\.png|maps\/)$/.test(name) || names.has(name))
      throw new Error(`Недопустимый или повторный файл ZIP: ${name}`);
    names.add(name);
    if (name.endsWith(".json") && expanded > 5_000_000) throw new Error("JSON больше 5 МБ");
    total += expanded;
    if (total > 256_000_000) throw new Error("Распакованный ZIP больше 256 МБ");
    pos += 46 + n + extra + comment;
  }
  if (pos !== end) throw new Error("Повреждённый каталог ZIP");
}

export function readZipEntry(file: JSZip.JSZipObject, maxBytes: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let length = 0;
    // JSZip exposes internalStream at runtime, but omits it from its public TypeScript declarations.
    const stream = (
      file as JSZip.JSZipObject & {
        internalStream(type: string): {
          on(event: "data", cb: (chunk: Uint8Array) => void): void;
          on(event: "error", cb: (error: Error) => void): void;
          on(event: "end", cb: () => void): void;
          pause(): void;
          resume(): void;
        };
      }
    ).internalStream("uint8array");
    stream.on("data", (chunk: Uint8Array) => {
      length += chunk.length;
      if (length > maxBytes) {
        stream.pause();
        reject(new Error("Файл превышает лимит распаковки"));
        return;
      }
      chunks.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      const data = new Uint8Array(length);
      let pos = 0;
      for (const chunk of chunks) {
        data.set(chunk, pos);
        pos += chunk.length;
      }
      resolve(data);
    });
    stream.resume();
  });
}

async function readJsonFile(file: JSZip.JSZipObject): Promise<string> {
  return new TextDecoder("utf-8", { fatal: true }).decode(await readZipEntry(file, 5_000_000));
}

export async function readMapPackage(bytes: Uint8Array): Promise<{ graph: MaterialGraph; material: Appearance }> {
  checkZip(bytes);
  const zip = await JSZip.loadAsync(bytes);
  const materialFile = zip.file("material.json"),
    graphFile = zip.file("graph.json");
  if (!materialFile || !graphFile) throw new Error("Нужны material.json и graph.json");
  const material: unknown = JSON.parse(await readJsonFile(materialFile));
  if (!object(material) || material.schema !== "appearance/1") throw new Error("Нужна схема appearance/1");
  if (material.critical !== undefined) throw new Error("Обязательные расширения пакета не поддерживаются");
  if (material.graph !== "graph.json" || !object(material.maps) || !Object.keys(material.maps).length)
    throw new Error("Некорректные ссылки на граф или карты");
  if (
    typeof material.id !== "string" ||
    !material.id ||
    typeof material.name !== "string" ||
    !material.name ||
    typeof material.scaleMm !== "number" ||
    !Number.isFinite(material.scaleMm) ||
    material.scaleMm <= 0 ||
    material.scaleMm > 1_000_000 ||
    typeof material.tiling !== "number" ||
    !Number.isFinite(material.tiling) ||
    material.tiling <= 0 ||
    material.tiling > 1000
  )
    throw new Error("Некорректные id, name, scaleMm или tiling");
  if (
    material.density !== undefined &&
    (typeof material.density !== "number" ||
      !Number.isFinite(material.density) ||
      material.density <= 0 ||
      material.density > 25000)
  )
    throw new Error("Некорректная плотность (кг/м³)");
  for (const key of [
    "metalness",
    "roughness",
    "transmission",
    "clearcoat",
    "clearcoatRoughness",
    "sheen",
    "sheenRoughness",
    "iridescence",
    "specularIntensity",
  ]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1))
      throw new Error(`Некорректное поле ${key}`);
  }
  for (const key of ["color", "sheenColor", "attenuationColor"]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)))
      throw new Error(`Некорректное поле ${key}`);
  }
  for (const key of ["ior", "iridescenceIOR", "attenuationDistance"]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value <= 0))
      throw new Error(`Некорректное поле ${key}`);
  }
  if (
    material.iridescenceThickness !== undefined &&
    (!Array.isArray(material.iridescenceThickness) ||
      material.iridescenceThickness.length !== 2 ||
      material.iridescenceThickness.some((v: unknown) => typeof v !== "number" || !Number.isFinite(v) || v < 0) ||
      material.iridescenceThickness[0] > material.iridescenceThickness[1])
  )
    throw new Error("Некорректное поле iridescenceThickness");
  if (material.mapMeans !== undefined) {
    if (!object(material.mapMeans)) throw new Error("Некорректное поле mapMeans");
    for (const [key, val] of Object.entries(material.mapMeans)) {
      if (!mapMeanKeys.has(key)) throw new Error("Некорректное поле mapMeans");
      if (key === "baseColor") {
        if (typeof val !== "string" || !/^#[0-9a-fA-F]{6}$/.test(val)) throw new Error("Некорректное поле mapMeans");
      } else if (typeof val !== "number" || !Number.isFinite(val) || val < 0 || val > 1) {
        throw new Error("Некорректное поле mapMeans");
      }
    }
  }
  for (const [name, path] of Object.entries(material.maps))
    if (!mapNames.has(name) || path !== `maps/${name}.png` || !zip.file(path))
      throw new Error(`Некорректная карта ${name}`);
  for (const name of Object.keys(zip.files))
    if (name.startsWith("maps/") && name !== "maps/" && !Object.values(material.maps).includes(name))
      throw new Error(`Неописанный файл: ${name}`);
  const graph: MaterialGraph = JSON.parse(await readJsonFile(graphFile));
  if (
    !graph ||
    typeof graph.id !== "string" ||
    !graph.id ||
    typeof graph.name !== "string" ||
    !graph.name ||
    typeof graph.category !== "string"
  )
    throw new Error("Некорректные свойства графа");
  const errors = validateGraph(graph);
  if (errors.length) throw new Error(errors[0]);
  if (graph.id !== material.id || graph.name !== material.name || graph.tiling !== material.tiling)
    throw new Error("Граф и material.json не совпадают");
  const { graph: normalizedGraph } = upgradeGraphDensity(graph);
  const normalizedMaterial =
    typeof material.density === "number"
      ? { ...material, density: normalizeDensityKgM3(material.density).densityKgM3 }
      : material;
  const graphDensity = analyzeOutput(normalizedGraph).params.density;
  if ((normalizedMaterial.density ?? 0) !== graphDensity)
    throw new Error("Плотность в графе и material.json не совпадает");
  return {
    graph: { ...normalizedGraph, exchangeAppearance: normalizedMaterial } as MaterialGraph,
    material: normalizedMaterial as Appearance,
  };
}

/**
 * ML-05 (LABS-017): чтение и валидация автономного `material.json` (`appearance/1`) без ZIP-архива,
 * включая перенос через `mapMeans` при отсутствии PNG-карт.
 */
export function parseAppearanceJson(text: string): Appearance {
  if (text.length > 5_000_000) throw new Error("JSON больше 5 МБ");
  const material: unknown = JSON.parse(text);
  if (!object(material) || material.schema !== "appearance/1") throw new Error("Нужна схема appearance/1");
  if (material.critical !== undefined) throw new Error("Обязательные расширения пакета не поддерживаются");
  if (
    typeof material.id !== "string" ||
    !material.id ||
    typeof material.name !== "string" ||
    !material.name ||
    typeof material.scaleMm !== "number" ||
    !Number.isFinite(material.scaleMm) ||
    material.scaleMm <= 0 ||
    material.scaleMm > 1_000_000 ||
    typeof material.tiling !== "number" ||
    !Number.isFinite(material.tiling) ||
    material.tiling <= 0 ||
    material.tiling > 1000
  )
    throw new Error("Некорректные id, name, scaleMm или tiling");
  if (
    material.density !== undefined &&
    (typeof material.density !== "number" ||
      !Number.isFinite(material.density) ||
      material.density <= 0 ||
      material.density > 25000)
  )
    throw new Error("Некорректная плотность (кг/м³)");
  for (const key of [
    "metalness",
    "roughness",
    "transmission",
    "clearcoat",
    "clearcoatRoughness",
    "sheen",
    "sheenRoughness",
    "iridescence",
    "specularIntensity",
  ]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1))
      throw new Error(`Некорректное поле ${key}`);
  }
  for (const key of ["color", "sheenColor", "attenuationColor"]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value)))
      throw new Error(`Некорректное поле ${key}`);
  }
  for (const key of ["ior", "iridescenceIOR", "attenuationDistance"]) {
    const value = material[key];
    if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value <= 0))
      throw new Error(`Некорректное поле ${key}`);
  }
  if (material.mapMeans !== undefined) {
    if (!object(material.mapMeans)) throw new Error("Некорректное поле mapMeans");
    for (const [key, val] of Object.entries(material.mapMeans)) {
      if (!mapMeanKeys.has(key)) throw new Error("Некорректное поле mapMeans");
      if (key === "baseColor") {
        if (typeof val !== "string" || !/^#[0-9a-fA-F]{6}$/.test(val)) throw new Error("Некорректное поле mapMeans");
      } else if (typeof val !== "number" || !Number.isFinite(val) || val < 0 || val > 1) {
        throw new Error("Некорректное поле mapMeans");
      }
    }
  }
  const normalized =
    typeof material.density === "number"
      ? { ...material, density: normalizeDensityKgM3(material.density).densityKgM3 }
      : material;
  return {
    graph: typeof normalized.graph === "string" ? normalized.graph : "",
    maps: object(normalized.maps) ? (normalized.maps as Record<string, string>) : {},
    ...normalized,
  } as Appearance;
}

function hexBytes(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

/**
 * ML-05 (LABS-017): сверка `mapMeans` с фактическим средним PNG-карт пакета.
 * Возвращает список расхождений (> 1/255 на канал цвета или > 0.002 для скаляров), не подменяя данные автора.
 */
export function checkMapMeansDivergence(
  appearance: Pick<Appearance, "mapMeans">,
  rawMaps: Partial<Record<string, Uint8Array>>,
): string[] {
  const mm = appearance.mapMeans;
  if (!mm) return [];
  const warnings: string[] = [];
  const orm = rawMaps.orm ? tryPngMean(rawMaps.orm) : null;

  if (mm.baseColor && rawMaps.basecolor) {
    const actual = tryPngMean(rawMaps.basecolor);
    if (actual) {
      const actualHex = linearMeanToHex(actual.linearMean);
      const [r1, g1, b1] = hexBytes(mm.baseColor);
      const [r2, g2, b2] = hexBytes(actualHex);
      if (Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2)) > 1) {
        warnings.push("baseColor");
      }
    }
  }
  const scalarPairs: [keyof AppearanceMapMeans, Uint8Array | undefined, number | undefined][] = [
    ["roughness", rawMaps.roughness, orm?.mean[1]],
    ["metalness", rawMaps.metalness, orm?.mean[2]],
    ["ao", rawMaps.ao, orm?.mean[0]],
    ["clearcoat", rawMaps.clearcoat, undefined],
  ];
  for (const [key, mapBytes, ormFallback] of scalarPairs) {
    const expected = mm[key];
    if (typeof expected !== "number") continue;
    const own = mapBytes ? tryPngMean(mapBytes) : null;
    const actual = own ? own.mean[0] : ormFallback;
    if (actual !== undefined && Math.abs(actual - expected) > 0.002 + 1e-9) {
      warnings.push(key);
    }
  }
  return warnings;
}
