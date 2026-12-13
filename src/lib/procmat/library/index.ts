import { REFERENCE_DENSITY_KG_M3 } from "../density";
import type { MaterialGraph } from "../types";
import { WOOD } from "./wood";
import { METAL } from "./metal";
import { GLASS } from "./glass";
import { STONE } from "./stone";
import { EARTH } from "./earth";
import { SYNTHETIC } from "./synthetic";
import { FIRE } from "./fire";

function withReferenceDensity(graph: MaterialGraph): MaterialGraph {
  const density = REFERENCE_DENSITY_KG_M3[graph.id];
  if (!density || density <= 0) return graph;
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.type === "output" ? { ...node, params: { ...node.params, density } } : node,
    ),
  };
}

/** Встроенная библиотека материалов. Каждый элемент — самодостаточный JSON-граф (procmat/1). */
export const LIBRARY: MaterialGraph[] = [...WOOD, ...METAL, ...GLASS, ...STONE, ...EARTH, ...SYNTHETIC, ...FIRE].map(
  withReferenceDensity,
);

export const LIBRARY_CATEGORIES: string[] = Array.from(new Set(LIBRARY.map((m) => m.category)));
