import type { MaterialGraph } from "../types";
import { WOOD } from "./wood";
import { METAL } from "./metal";
import { GLASS } from "./glass";
import { STONE } from "./stone";
import { EARTH } from "./earth";
import { SYNTHETIC } from "./synthetic";
import { FIRE } from "./fire";

/** Встроенная библиотека материалов. Каждый элемент — самодостаточный JSON-граф (procmat/1). */
export const LIBRARY: MaterialGraph[] = [...WOOD, ...METAL, ...GLASS, ...STONE, ...EARTH, ...SYNTHETIC, ...FIRE];

export const LIBRARY_CATEGORIES: string[] = Array.from(new Set(LIBRARY.map((m) => m.category)));
