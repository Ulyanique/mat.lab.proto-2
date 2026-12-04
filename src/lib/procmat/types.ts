/**
 * PROCMAT — формат процедурного материала (JSON, схема "procmat/1").
 *
 * Материал = ориентированный граф узлов. Каждый узел имеет тип (см. nodes.ts),
 * параметры и связи входов. Единственный узел типа "output" описывает PBR-каналы.
 * Граф компилируется в GLSL и «запекается» в набор тайлящихся текстур на GPU.
 */

/** f — скаляр, c — цвет (линейный RGB), v — 2D-координаты */
export type SocketType = "f" | "c" | "v";

export interface RampStop {
  /** позиция 0..1 */
  p: number;
  /** цвет sRGB в hex, например "#c8a06a" */
  c: string;
}

export type ParamValue = number | boolean | string | RampStop[];

export type ParamKind = "float" | "int" | "bool" | "enum" | "color" | "ramp";

export interface ParamDef {
  key: string;
  label: string;
  kind: ParamKind;
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  /** как варьировать при случайной генерации: abs — от диапазона, rel — мультипликативно, none — не трогать */
  vary?: "abs" | "rel" | "none";
  /** группа в инспекторе */
  group?: string;
}

export interface SocketDef {
  name: string;
  label: string;
  type: SocketType;
  /** Не менять несвязанный вход при случайной вариации. */
  vary?: "none";
  /** значение по умолчанию для несвязанного входа (f: число, c: hex) */
  default?: number | string;
  min?: number;
  max?: number;
  step?: number;
}

export interface CodeCtx {
  /** выражение входа (уже приведено к типу сокета) */
  i(name: string): string;
  /** имя uniform-параметра */
  p(name: string): string;
  /** имя выходной переменной */
  o(name: string): string;
  /** значение отсчёта фильтра k (float) */
  t(k: number): string;
}

export interface NodeDef {
  type: string;
  label: string;
  category: string;
  desc?: string;
  inputs: SocketDef[];
  outputs: SocketDef[];
  params: ParamDef[];
  /** шаблон GLSL: $name — вход, $$name — выход, @name — параметр */
  code?: string | ((c: CodeCtx) => string);
  /** фильтры: входной сокет переоценивается в смещённых точках (смещения в пикселях @ 1024) */
  taps?: { input: string; offsets: [number, number][]; radius: string };
}

export interface NodeData {
  id: string;
  type: string;
  params?: Record<string, ParamValue>;
  /** связи: имя входа -> "nodeId" либо "nodeId.outputName" */
  in?: Record<string, string>;
  pos?: [number, number];
}

export interface Variant {
  name: string;
  /** переопределения параметров: "nodeId.param" -> значение */
  set: Record<string, ParamValue>;
}

/**
 * Слой эффектов (lab.fx/1) — необязательное поле материала. Частицы и пост-эффекты
 * живут вне PBR-графа: экспортёры карт их игнорируют, интероп не затронут.
 */
export interface FxSparks {
  /** максимум живых искр (клампится 0..600) */
  count: number;
  /** время жизни искры, с */
  life: number;
  /** начальная скорость (масштаб размера объекта), м/с */
  speed: number;
  /** гравитация вниз (0..2), м/с² */
  gravity: number;
  /** размер точки (px на расстоянии камеры ~2.5) */
  size: number;
  /** разброс направления от нормали (0..1) */
  spread: number;
  /** цвет горячей искры (sRGB hex) */
  colHot: string;
  /** цвет остывшей искры (sRGB hex) */
  colCool: string;
  /** seed детерминизма (labs-rng) */
  seed: number;
}

export interface FxSmoke {
  /** максимум клубов (клампится 0..80) */
  count: number;
  /** время жизни клуба, с */
  life: number;
  /** скорость подъёма (масштаб размера объекта) */
  rise: number;
  /** размер клуба в px на референсной дистанции камеры */
  size: number;
  /** seed детерминизма */
  seed: number;
}

export interface FxDesc {
  schema: "lab.fx/1";
  sparks?: FxSparks;
  smoke?: FxSmoke;
}

/**
 * Рекомендация показа (необязательная): как вьюпорт должен показывать материал.
 * Читатель-интероп без вьюпорта просто игнорирует поле; валидатор — тоже.
 */
export interface MaterialViewHint {
  /** tone mapping: "neutral" | "aces" | "agx" | "none" */
  tone?: string;
  /** фон: "env" | "dark" | "light" */
  background?: string;
  /** включить bloom-постпроцесс */
  bloom?: boolean;
  /** экспозиция 0.3..3 */
  exposure?: number;
}

export interface MaterialGraph {
  schema: "procmat/1";
  id: string;
  name: string;
  category: string;
  tags?: string[];
  /** сколько раз тайл повторяется на объекте по умолчанию */
  tiling?: number;
  nodes: NodeData[];
  variants?: Variant[];
  /** эффекты поверх материала (схема lab.fx/1) — искры, в перспективе дым */
  fx?: FxDesc;
  /** рекомендация показа вьюпортом (ACES/bloom/фон) */
  view?: MaterialViewHint;
}

/** Набор запечённых текстур (GPU). Все линейные, кроме оговорённого. */
export interface BakedMaps {
  /** rgb — albedo (линейный), a — opacity */
  color: import("three").Texture;
  /** r — AO, g — roughness, b — metalness, a — height */
  orm: import("three").Texture;
  /** rgb — emission (HDR) */
  emission: import("three").Texture;
  /** r — transmission, g — thickness, b — clearcoat, a — clearcoatRoughness */
  trans: import("three").Texture;
  /** нормали OpenGL (Y+), кодировка *0.5+0.5 */
  normal: import("three").Texture;
  /** r — height 0..1 */
  height: import("three").Texture;
  /** r — clearcoat, g — clearcoatRoughness */
  coat: import("three").Texture;
}

export const SCHEMA = "procmat/1" as const;
