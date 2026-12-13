/**
 * Данные галереи (И-5): снапшот библиотеки materials/*.json вшивается в сборку
 * (import.meta.glob) — страница полностью статическая и работает с любого
 * статического хостинга. Параметры URL: ?only=<подстрока категории> (фильтр),
 * ?limit=N (тест-крючок: остановить очередь бейка после N карточек),
 * ?freeze=1&t=2 (детерминированное время, как в студии).
 */
import type { MaterialGraph } from "@/lib/procmat/types";

export interface GalleryEntry {
  id: string;
  name: string;
  category: string;
  tags: string[];
  graph: MaterialGraph;
}

type GlobMods = Record<string, { default: MaterialGraph }>;

/** Снапшоты: библиотека procmat (materials/) + пресеты из каталога parts (exchange/out-parts/, И-9) —
 * витрина показывает оба диалекта на одной сцене. index.json исключается. */
const mods: GlobMods = {
  ...import.meta.glob<GlobMods[string]>("../../materials/*.json", { eager: true }),
  ...import.meta.glob<GlobMods[string]>("../../exchange/out-parts/*.json", { eager: true }),
};

const collator = new Intl.Collator("ru");

export const ENTRIES: GalleryEntry[] = Object.entries(mods)
  .filter(([p]) => !p.endsWith("index.json"))
  .map(([, m]) => {
    const g = m.default;
    return { id: g.id, name: g.name, category: g.category ?? "", tags: g.tags ?? [], graph: g };
  })
  .sort((a, b) =>
    a.category === b.category
      ? collator.compare(a.name, b.name) || a.id.localeCompare(b.id)
      : collator.compare(a.category, b.category) || a.id.localeCompare(b.id),
  );

export const CATEGORIES: string[] = [...new Set(ENTRIES.map((e) => e.category))].sort(collator.compare);

export interface GalleryParams {
  /** подстрока фильтра категории (регистронезависимо), null — все */
  only: string | null;
  /** предел очереди бейка (тест-крючок), null — без предела */
  limit: number | null;
  /** freeze-режим: время остановлено на t */
  freeze: boolean;
  /** фиксированное время (сек) */
  t: number;
}

export function parseParams(search: string): GalleryParams {
  const q = new URLSearchParams(search);
  const only = q.get("only");
  const limitRaw = q.get("limit");
  const tRaw = q.get("t");
  const limit = limitRaw !== null && /^\d+$/.test(limitRaw) ? Math.max(1, parseInt(limitRaw, 10)) : null;
  return {
    only: only ? only.toLowerCase() : null,
    limit,
    freeze: q.get("freeze") === "1",
    t: tRaw !== null && Number.isFinite(Number(tRaw)) ? Math.max(0, Number(tRaw)) : 2,
  };
}

export function filterEntries(params: GalleryParams): GalleryEntry[] {
  const list = params.only ? ENTRIES.filter((e) => e.category.toLowerCase().includes(params.only!)) : ENTRIES;
  return params.limit ? list.slice(0, params.limit) : list;
}

/** Метка происхождения: parts.* — покрытия из parts.lab, остальное — procmat (mat.lab). */
export function origin(id: string): "parts.lab" | "procmat" {
  return id.startsWith("parts.") ? "parts.lab" : "procmat";
}
