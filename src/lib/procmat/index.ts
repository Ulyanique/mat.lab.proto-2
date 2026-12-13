/**
 * PROCMAT — переиспользуемое ядро процедурных PBR-материалов.
 * Зависит только от `three`. Скопируйте папку `src/lib/procmat` в свой проект.
 */
export * from "./types";
export { NODE_DEFS, NODE_LIST, CATEGORIES, getDef, defaultParams, defaultValue } from "./nodes";
export { compileGraph, validateGraph, graphSignature, parseLink } from "./compiler";
export type { CompiledProgram } from "./compiler";
export { Baker, EXPORT_MAPS } from "./baker";
export type { BakeSlot, BakeOptions, ExportMapId } from "./baker";
export { buildMaterial, applyTiling, applyDisplacement } from "./three";
export {
  GraphBuilder,
  analyzeOutput,
  autoLayout,
  ensureLayout,
  cloneGraph,
  setParam,
  connect,
  disconnect,
  addNode,
  removeNode,
  moveNode,
  wouldCycle,
} from "./graph";
export { varyGraph, randomizeGraph, rerollSeeds, applyVariant, mulberry32, randomRng } from "./variation";
export {
  LEGACY_DENSITY_THRESHOLD_KG_M3,
  MAX_DENSITY_KG_M3,
  REFERENCE_DENSITY_KG_M3,
  computeMassGrams,
  normalizeDensityKgM3,
  upgradeGraphDensity,
} from "./density";
export type { NormalizedDensity } from "./density";
export {
  PNG_LIMITS,
  linearMeanToHex,
  linearToSrgb,
  pngMean,
  rgba8ToMean,
  roundChannel,
  srgbToLinear,
  tryPngMean,
} from "./png-mean";
export type { PngMean } from "./png-mean";
export {
  CANONICAL_DIALECTS,
  LAB_MATERIAL_LIMITS,
  LAB_MATERIAL_SCHEMA,
  PROCMAT_DIALECT,
  SHARED_PARTS_DIALECT,
  importLabMaterial,
  parseLabMaterialEnvelope,
  sanitizeLabMaterialId,
  toLabMaterial,
} from "./lab-material";
export type {
  CanonicalLabDialect,
  EnvelopeParseResult,
  ExportLabMaterialResult,
  ImportLabMaterialMode,
  ImportLabMaterialResult,
  LabMaterialAppearance,
  LabMaterialPackage,
  SupportedLabDialect,
} from "./lab-material";
export { LIBRARY, LIBRARY_CATEGORIES } from "./library";
export {
  MAX_LINK_ID_LEN,
  MAX_LINK_KEY_LEN,
  MAX_LINK_PAIRS,
  MAX_LINK_VALUE_LEN,
  MAX_URL_CODE_UNITS,
  PARTS_PRESETS,
  encodeLabId,
  formatMaterialHash,
  getBuiltinPreset,
  hasBuiltinTopology,
  isUnsafeKey,
  listBuiltinPresetIds,
  parseLabLinkSyntax,
  resolveMaterialLink,
  resolvePartLink,
  stripLinkQueryParams,
} from "./url-state";
export type {
  FormatMaterialHashResult,
  MaterialLinkResolution,
  ParsedLabLink,
  PartFieldSpec,
  PartLinkResolution,
  PartLinkSpec,
  PartSlotSpec,
} from "./url-state";
