import { create } from "zustand";
import { LIBRARY } from "@/lib/procmat/library";
import { validateGraph } from "@/lib/procmat/compiler";
import { upgradeGraphDensity } from "@/lib/procmat/density";
import { importLabMaterial, LAB_MATERIAL_SCHEMA } from "@/lib/procmat/lab-material";
import {
  addNode,
  autoLayout,
  cloneGraph,
  connect,
  disconnect,
  ensureLayout,
  moveNode,
  removeNode,
  setParam,
} from "@/lib/procmat/graph";
import { formatMaterialHash, resolveMaterialLink, stripLinkQueryParams } from "@/lib/procmat/url-state";
import { applyVariant, randomRng, randomizeGraph, rerollSeeds } from "@/lib/procmat/variation";
import type { MaterialGraph, ParamValue } from "@/lib/procmat/types";
import { mergeViewHint } from "@/lib/procmat/view-hint";
import { normalizeMicro } from "@/lib/procmat/micro-overlay";
import { DEFAULT_VIEW, type ViewSettings } from "./Studio";

export type RightTab = "material" | "node" | "export";

interface State {
  graph: MaterialGraph;
  rev: number;
  selected: string | null;
  past: MaterialGraph[];
  future: MaterialGraph[];
  view: ViewSettings;
  user: MaterialGraph[];
  thumbs: Record<string, string>;
  error: string | null;
  notice: string | null;
  stats: { ms: number; res: number } | null;
  rightTab: RightTab;
  graphOpen: boolean;
  graphHeight: number;
  varyAmount: number;
  /** true, если при старте был восстановлен автосейв предыдущего сеанса */
  draftRestored: boolean;

  loadMaterial: (g: MaterialGraph) => void;
  setParam: (id: string, key: string, value: ParamValue) => void;
  connect: (src: string, out: string, dst: string, inp: string) => void;
  disconnect: (dst: string, inp: string) => void;
  addNode: (type: string, pos: [number, number]) => string;
  removeNode: (id: string) => void;
  moveNode: (id: string, pos: [number, number], undoable?: boolean) => void;
  relayout: () => void;
  select: (id: string | null) => void;
  rename: (name: string) => void;
  setCategory: (c: string) => void;
  vary: () => void;
  newSeed: () => void;
  randomMaterial: () => void;
  applyVariantAt: (i: number) => void;
  undo: () => void;
  redo: () => void;
  setView: (p: Partial<ViewSettings>) => void;
  setUi: (
    p: Partial<Pick<State, "rightTab" | "graphOpen" | "graphHeight" | "varyAmount" | "error" | "stats" | "notice">>,
  ) => void;
  setThumb: (id: string, url: string) => void;
  saveUser: () => void;
  deleteUser: (id: string) => void;
  importText: (text: string) => void;
  discardDraft: () => void;
  currentGraph: () => MaterialGraph;
  /** ST-03 / ST-04: применить состояние из location.hash / location.search (hashchange / popstate) без записи в историю */
  applyLocationLink: () => boolean;
  /** ST-07 / ST-08: скопировать воспроизводимую ссылку `#<id>?...` на встроенный материал */
  copyShareLink: () => Promise<boolean>;
}

const USER_KEY = "procmat.user.v1";
function loadUser(): MaterialGraph[] {
  try {
    const raw = JSON.parse(localStorage.getItem(USER_KEY) || "[]") as MaterialGraph[];
    return raw.filter((g) => g?.schema === "procmat/1" && validateGraph(g).length === 0);
  } catch {
    return [];
  }
}
const persistUser = (u: MaterialGraph[]) => {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify(u));
  } catch {
    /* quota */
  }
};

const DRAFT_KEY = "procmat.draft.v1";
interface Draft {
  graph: MaterialGraph;
  view: ViewSettings;
  at: number;
}
function loadDraft(): Draft | null {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as Draft | null;
    if (!raw || raw.graph?.schema !== "procmat/1" || !Array.isArray(raw.graph?.nodes)) return null;
    if (validateGraph(raw.graph).length > 0) return null;
    const view = { ...DEFAULT_VIEW, ...raw.view };
    return { graph: ensureLayout(cloneGraph(raw.graph)), view: { ...view, ...normalizeMicro(view) }, at: raw.at || 0 };
  } catch {
    return null;
  }
}

let lastKey = "";
let lastT = 0;
function hist(s: State, key?: string): Pick<State, "past" | "future"> {
  const now = performance.now();
  if (key && key === lastKey && now - lastT < 700) {
    lastT = now;
    return { past: s.past, future: [] };
  }
  lastKey = key ?? "";
  lastT = now;
  return { past: [...s.past.slice(-60), s.graph], future: [] };
}

// ST-04: валидная ссылка при старте имеет приоритет над локальным черновиком и не затирает его при открытии
const initialLink =
  typeof window !== "undefined" ? resolveMaterialLink(window.location.hash, window.location.search) : null;
const draft = initialLink ? null : loadDraft();
const first = initialLink ? initialLink.graph : draft ? draft.graph : ensureLayout(cloneGraph(LIBRARY[0]));
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

/** Подавляет автосейв и replaceState при навигации Back/Forward (hashchange / popstate) */
let suppressExternalSync = false;
/** ST-04: пока открыта внешняя ссылка без правок материала, осмотр вида (среда/каркас) не затирает черновик */
let openedFromExternalLink = Boolean(initialLink);
let urlSyncTimer: ReturnType<typeof setTimeout> | undefined;

function writeLocationForGraph(graph: MaterialGraph): void {
  if (typeof window === "undefined" || !window.history?.replaceState) return;
  clearTimeout(urlSyncTimer);
  urlSyncTimer = undefined;
  const formatted = formatMaterialHash(graph);
  const cleanSearch = stripLinkQueryParams(window.location.search);
  const base = `${window.location.pathname}${cleanSearch}`;
  try {
    if (formatted.ok) {
      const next = `${base}${formatted.hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next !== current) window.history.replaceState(null, "", next);
    } else {
      // ST-08: кастомный материал или изменённая топология не кодируются в URL;
      // очищаем устаревшую ссылку на пресет, чтобы reload восстановил локальный черновик.
      const hadMaterialLink =
        resolveMaterialLink(window.location.hash, window.location.search) !== null ||
        cleanSearch !== window.location.search;
      if (hadMaterialLink) window.history.replaceState(null, "", base);
    }
  } catch {
    /* браузерный лимит частоты replaceState */
  }
}

function scheduleLocationSync(getGraph: () => MaterialGraph, immediate = false): void {
  if (suppressExternalSync || typeof window === "undefined") return;
  if (immediate) {
    writeLocationForGraph(getGraph());
    return;
  }
  clearTimeout(urlSyncTimer);
  urlSyncTimer = setTimeout(() => {
    urlSyncTimer = undefined;
    writeLocationForGraph(getGraph());
  }, 120);
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* fallback ниже */
    }
  }
  if (typeof document !== "undefined") {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "true");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  }
}

export const useStore = create<State>((set, get) => {
  const notify = (msg: string) => {
    set({ notice: msg });
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => set({ notice: null }), 2800);
  };
  const allMaterials = () => [...LIBRARY, ...get().user];

  return {
    graph: first,
    rev: 0,
    selected: null,
    past: [],
    future: [],
    view: initialLink
      ? { ...mergeViewHint(DEFAULT_VIEW, first), tiling: first.tiling ?? 1 }
      : draft
        ? { ...DEFAULT_VIEW, ...draft.view, tiling: draft.view.tiling ?? first.tiling ?? 1 }
        : { ...DEFAULT_VIEW, tiling: first.tiling ?? 1 },
    user: loadUser(),
    thumbs: {},
    error: null,
    notice: null,
    stats: null,
    rightTab: "material",
    graphOpen: true,
    graphHeight: 340,
    varyAmount: 0.5,
    draftRestored: !!draft,

    currentGraph: () => ({ ...get().graph, tiling: get().view.tiling }),

    loadMaterial: (g) => {
      set((s) => {
        const graph = ensureLayout(cloneGraph(g));
        return {
          ...hist(s),
          graph,
          rev: s.rev + 1,
          selected: null,
          view: { ...mergeViewHint(s.view, graph), tiling: graph.tiling ?? 1 },
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    setParam: (id, key, value) => {
      set((s) => ({ ...hist(s, `${id}.${key}`), graph: setParam(s.graph, id, key, value), rev: s.rev + 1 }));
      scheduleLocationSync(() => get().currentGraph(), false);
    },
    connect: (src, out, dst, inp) => {
      set((s) => ({ ...hist(s), graph: connect(s.graph, src, out, dst, inp), rev: s.rev + 1 }));
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    disconnect: (dst, inp) => {
      set((s) => ({ ...hist(s), graph: disconnect(s.graph, dst, inp), rev: s.rev + 1 }));
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    addNode: (type, pos) => {
      let id = "";
      set((s) => {
        const r = addNode(s.graph, type, pos);
        id = r.id;
        return { ...hist(s), graph: r.graph, rev: s.rev + 1, selected: r.id, rightTab: "node" };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
      return id;
    },
    removeNode: (id) => {
      set((s) => {
        if (s.graph.nodes.find((n) => n.id === id)?.type === "output") return s;
        return {
          ...hist(s),
          graph: removeNode(s.graph, id),
          rev: s.rev + 1,
          selected: s.selected === id ? null : s.selected,
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    moveNode: (id, pos, undoable = false) =>
      set((s) => ({ ...(undoable ? hist(s, `move.${id}`) : {}), graph: moveNode(s.graph, id, pos) })),
    relayout: () => set((s) => ({ ...hist(s), graph: autoLayout(s.graph) })),
    select: (id) => set((s) => ({ selected: id, rightTab: id && s.rightTab === "material" ? "node" : s.rightTab })),
    rename: (name) => set((s) => ({ ...hist(s, "rename"), graph: { ...s.graph, name } })),
    setCategory: (category) => set((s) => ({ ...hist(s, "cat"), graph: { ...s.graph, category } })),

    vary: () => {
      set((s) => ({ ...hist(s), graph: randomizeGraph(s.graph, randomRng(), s.varyAmount), rev: s.rev + 1 }));
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    newSeed: () => {
      set((s) => ({ ...hist(s), graph: rerollSeeds(s.graph, randomRng()), rev: s.rev + 1 }));
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    randomMaterial: () => {
      const all = allMaterials();
      const cur = get().graph.id;
      let pick = all[Math.floor(Math.random() * all.length)];
      for (let i = 0; i < 6 && pick.id === cur; i++) pick = all[Math.floor(Math.random() * all.length)];
      set((s) => {
        const g = ensureLayout(randomizeGraph(cloneGraph(pick), randomRng(), Math.max(0.35, s.varyAmount)));
        return {
          ...hist(s),
          graph: g,
          rev: s.rev + 1,
          selected: null,
          view: { ...mergeViewHint(s.view, g), tiling: g.tiling ?? 1 },
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    applyVariantAt: (i) => {
      set((s) => {
        const v = s.graph.variants?.[i];
        return v ? { ...hist(s), graph: applyVariant(s.graph, v), rev: s.rev + 1 } : s;
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },

    undo: () => {
      set((s) => {
        if (!s.past.length) return s;
        const prev = s.past[s.past.length - 1];
        lastKey = "";
        return {
          past: s.past.slice(0, -1),
          future: [s.graph, ...s.future],
          graph: prev,
          rev: s.rev + 1,
          view: { ...s.view, tiling: prev.tiling ?? s.view.tiling },
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    redo: () => {
      set((s) => {
        if (!s.future.length) return s;
        lastKey = "";
        const next = s.future[0];
        return {
          future: s.future.slice(1),
          past: [...s.past, s.graph],
          graph: next,
          rev: s.rev + 1,
          view: { ...s.view, tiling: next.tiling ?? s.view.tiling },
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },

    setView: (p) => {
      set((s) => {
        const view = { ...s.view, ...p };
        const normalized = { ...view, ...normalizeMicro(view) };
        return {
          view: normalized,
          ...(p.tiling !== undefined ? { graph: { ...s.graph, tiling: normalized.tiling } } : {}),
        };
      });
      if (p.tiling !== undefined) scheduleLocationSync(() => get().currentGraph(), false);
    },
    setUi: (p) => set(p),
    setThumb: (id, url) => set((s) => ({ thumbs: { ...s.thumbs, [id]: url } })),

    saveUser: () => {
      const s = get();
      const g = cloneGraph(s.currentGraph());
      g.id = `user.${Date.now().toString(36)}`;
      g.category = "Мои";
      const user = [...s.user, g];
      persistUser(user);
      set({ user, graph: { ...s.graph, id: g.id, category: "Мои" } });
      scheduleLocationSync(() => get().currentGraph(), true);
      notify("Сохранено в «Мои»");
    },
    deleteUser: (id) => {
      const user = get().user.filter((g) => g.id !== id);
      persistUser(user);
      set({ user });
    },
    discardDraft: () => {
      set((s) => {
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          /* ignore */
        }
        const graph = ensureLayout(cloneGraph(LIBRARY[0]));
        return {
          ...hist(s),
          graph,
          rev: s.rev + 1,
          selected: null,
          draftRestored: false,
          view: { ...s.view, tiling: graph.tiling ?? 1 },
        };
      });
      scheduleLocationSync(() => get().currentGraph(), true);
    },
    importText: (text) => {
      try {
        if (text.length > 5_000_000) throw new Error("Файл слишком большой (лимит 5 МБ)");
        const data = JSON.parse(text);
        if (data && typeof data === "object" && !Array.isArray(data) && data.schema === LAB_MATERIAL_SCHEMA) {
          const lab = importLabMaterial(text);
          if (!lab.ok) throw new Error(lab.error);
          get().loadMaterial(lab.graph);
          notify(
            lab.losses.length
              ? `Материал lab.material/1 загружен (потери: ${lab.losses.length})`
              : "Материал lab.material/1 загружен",
          );
          return;
        }
        const list: MaterialGraph[] = Array.isArray(data?.materials) ? data.materials : [data];
        if (list.length > 200) throw new Error(`Слишком много материалов в файле: ${list.length} (лимит 200)`);
        const ok = list.filter((g) => g?.schema === "procmat/1").map((g) => upgradeGraphDensity(g).graph);
        if (!ok.length) throw new Error("Не найден материал схемы procmat/1");
        for (const g of ok) {
          const errs = validateGraph(g);
          if (errs.length) throw new Error(errs[0]);
        }
        const seen = new Set<string>();
        for (const g of ok) {
          if (seen.has(g.id)) throw new Error(`Дубликат id в файле: ${g.id}`);
          seen.add(g.id);
        }
        if (ok.length === 1) {
          get().loadMaterial(ok[0]);
          notify("Материал загружен");
        } else {
          const user = [...get().user, ...ok.map((g) => ({ ...g, category: g.category || "Мои" }))];
          persistUser(user);
          set({ user });
          notify(`Импортировано материалов: ${ok.length}`);
        }
      } catch (e) {
        notify("Ошибка импорта: " + (e instanceof Error ? e.message : String(e)));
      }
    },

    applyLocationLink: () => {
      if (typeof window === "undefined") return false;
      const resolved = resolveMaterialLink(window.location.hash, window.location.search);
      if (!resolved) return false;
      suppressExternalSync = true;
      openedFromExternalLink = true;
      try {
        set((s) => ({
          ...hist(s),
          graph: resolved.graph,
          rev: s.rev + 1,
          selected: null,
          view: { ...mergeViewHint(s.view, resolved.graph), tiling: resolved.graph.tiling ?? 1 },
        }));
      } finally {
        suppressExternalSync = false;
      }
      return true;
    },

    copyShareLink: async () => {
      const formatted = formatMaterialHash(get().currentGraph());
      if (!formatted.ok) {
        notify(
          "Ссылкой можно делиться только для встроенных материалов без правки структуры графа — используйте «Экспорт»",
        );
        return false;
      }
      writeLocationForGraph(get().currentGraph());
      const url =
        typeof window !== "undefined"
          ? `${window.location.origin}${window.location.pathname}${stripLinkQueryParams(window.location.search)}${formatted.hash}`
          : formatted.hash;
      await copyTextToClipboard(url);
      notify("Ссылка скопирована");
      return true;
    },
  };
});

export const studioHolder: { current: import("./Studio").Studio | null } = { current: null };

/** Автосохранение черновика (граф + вид) в localStorage с дебаунсом 400 мс */
let draftTimer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((s, p) => {
  if (suppressExternalSync) return;
  if (s.graph !== p.graph) openedFromExternalLink = false;
  if (openedFromExternalLink) return;
  if (s.graph === p.graph && s.view === p.view) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    const { graph, view } = useStore.getState();
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ graph, view, at: Date.now() } satisfies Draft));
    } catch {
      /* quota */
    }
  }, 400);
});

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
