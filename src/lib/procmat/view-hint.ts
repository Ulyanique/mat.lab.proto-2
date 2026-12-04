/**
 * Подсказка показа (graph.view, labs.view-hint/1) — рекомендация показа материала:
 * тонмаппинг, фон, bloom, экспозиция. Интероп-читатели (бейкер, экспортёры,
 * конвертеры) поле игнорируют; студия и галерея применяют при выборе материала.
 * Применяются только известные поля в допустимых диапазонах — мусор отбрасывается,
 * пользовательские настройки вне подсказки не трогаются.
 */
import type { MaterialGraph } from "./types";

const TONES = ["neutral", "aces", "agx", "none"];
const BGS = ["env", "dark", "light"];

export interface ViewHintTarget {
  tone?: string;
  background?: string;
  bloom?: boolean;
  exposure?: number;
}

export function mergeViewHint<T extends ViewHintTarget>(base: T, g: MaterialGraph | null | undefined): T {
  const hint = g?.view;
  if (!hint) return base;
  const next = { ...base };
  if (hint.tone && TONES.includes(hint.tone)) next.tone = hint.tone as T["tone"];
  if (hint.background && BGS.includes(hint.background)) next.background = hint.background as T["background"];
  if (typeof hint.bloom === "boolean") next.bloom = hint.bloom;
  if (typeof hint.exposure === "number" && Number.isFinite(hint.exposure) && hint.exposure >= 0.3 && hint.exposure <= 3)
    next.exposure = hint.exposure;
  return next;
}
