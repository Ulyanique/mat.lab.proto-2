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

const draft = loadDraft();
const first = draft ? draft.graph : ensureLayout(cloneGraph(LIBRARY[0]));
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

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
    view: draft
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

    loadMaterial: (g) =>
      set((s) => {
        const graph = ensureLayout(cloneGraph(g));
        return {
          ...hist(s),
          graph,
          rev: s.rev + 1,
          selected: null,
          view: { ...mergeViewHint(s.view, graph), tiling: graph.tiling ?? 1 },
        };
      }),
    setParam: (id, key, value) =>
      set((s) => ({ ...hist(s, `${id}.${key}`), graph: setParam(s.graph, id, key, value), rev: s.rev + 1 })),
    connect: (src, out, dst, inp) =>
      set((s) => ({ ...hist(s), graph: connect(s.graph, src, out, dst, inp), rev: s.rev + 1 })),
    disconnect: (dst, inp) => set((s) => ({ ...hist(s), graph: disconnect(s.graph, dst, inp), rev: s.rev + 1 })),
    addNode: (type, pos) => {
      let id = "";
      set((s) => {
        const r = addNode(s.graph, type, pos);
        id = r.id;
        return { ...hist(s), graph: r.graph, rev: s.rev + 1, selected: r.id, rightTab: "node" };
      });
      return id;
    },
    removeNode: (id) =>
      set((s) => {
        if (s.graph.nodes.find((n) => n.id === id)?.type === "output") return s;
        return {
          ...hist(s),
          graph: removeNode(s.graph, id),
          rev: s.rev + 1,
          selected: s.selected === id ? null : s.selected,
        };
      }),
    moveNode: (id, pos, undoable = false) =>
      set((s) => ({ ...(undoable ? hist(s, `move.${id}`) : {}), graph: moveNode(s.graph, id, pos) })),
    relayout: () => set((s) => ({ ...hist(s), graph: autoLayout(s.graph) })),
    select: (id) => set((s) => ({ selected: id, rightTab: id && s.rightTab === "material" ? "node" : s.rightTab })),
    rename: (name) => set((s) => ({ ...hist(s, "rename"), graph: { ...s.graph, name } })),
    setCategory: (category) => set((s) => ({ ...hist(s, "cat"), graph: { ...s.graph, category } })),

    vary: () => set((s) => ({ ...hist(s), graph: randomizeGraph(s.graph, randomRng(), s.varyAmount), rev: s.rev + 1 })),
    newSeed: () => set((s) => ({ ...hist(s), graph: rerollSeeds(s.graph, randomRng()), rev: s.rev + 1 })),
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
    },
    applyVariantAt: (i) =>
      set((s) => {
        const v = s.graph.variants?.[i];
        return v ? { ...hist(s), graph: applyVariant(s.graph, v), rev: s.rev + 1 } : s;
      }),

    undo: () =>
      set((s) => {
        if (!s.past.length) return s;
        const prev = s.past[s.past.length - 1];
        lastKey = "";
        return { past: s.past.slice(0, -1), future: [s.graph, ...s.future], graph: prev, rev: s.rev + 1 };
      }),
    redo: () =>
      set((s) => {
        if (!s.future.length) return s;
        lastKey = "";
        return { future: s.future.slice(1), past: [...s.past, s.graph], graph: s.future[0], rev: s.rev + 1 };
      }),

    setView: (p) =>
      set((s) => {
        const view = { ...s.view, ...p };
        return { view: { ...view, ...normalizeMicro(view) } };
      }),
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
      notify("Сохранено в «Мои»");
    },
    deleteUser: (id) => {
      const user = get().user.filter((g) => g.id !== id);
      persistUser(user);
      set({ user });
    },
    discardDraft: () =>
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
      }),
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
  };
});

export const studioHolder: { current: import("./Studio").Studio | null } = { current: null };

/** Автосохранение черновика (граф + вид) в localStorage с дебаунсом 400 мс */
let draftTimer: ReturnType<typeof setTimeout> | undefined;
useStore.subscribe((s, p) => {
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
