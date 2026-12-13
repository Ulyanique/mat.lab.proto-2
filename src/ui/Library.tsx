import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage, useT } from "@/i18n";
import { translateMaterialName } from "@/i18n/presets";
import { graphSignature } from "@/lib/procmat/compiler";
import { LIBRARY } from "@/lib/procmat/library";
import { studioHolder, useStore } from "@/studio/store";

const CACHE_KEY = "procmat.thumbs.v3";
const USER_CACHE_KEY = "procmat.thumbs.user.v1";

/** Короткий детерминированный хэш строки (FNV-подобный) */
const hashStr = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (((h << 5) + h + s.charCodeAt(i)) >>> 0) | 0;
  return (h >>> 0).toString(36);
};

export function Library() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const builtInCategories = new Set([
    ...LIBRARY.map((m) => m.category),
    "Мои",
    "Все",
    "Обмен (LABS)",
    "Покрытия (parts)",
  ]);
  const categoryLabel = (category: string) => (builtInCategories.has(category) ? t(category) : category);
  const user = useStore((s) => s.user);
  const thumbs = useStore((s) => s.thumbs);
  const curId = useStore((s) => s.graph.id);
  const load = useStore((s) => s.loadMaterial);
  const del = useStore((s) => s.deleteUser);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("Все");
  const all = useMemo(() => [...LIBRARY, ...user], [user]);
  const cats = useMemo(() => ["Все", ...Array.from(new Set(all.map((m) => m.category)))], [all]);
  const list = all.filter(
    (m) =>
      (cat === "Все" || m.category === cat) &&
      (!q ||
        `${m.name} ${translateMaterialName("en", m.id, m.name)} ${m.id} ${(m.tags ?? []).join(" ")}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  /** id элементов, попадающих в viewport (+240px запас) — они получают приоритет миниатюр */
  const visibleRef = useRef<Set<string>>(new Set());

  // отслеживание видимых элементов (приоритет генерации миниатюр при холодном старте)
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.libraryItem;
          if (!id) continue;
          if (e.isIntersecting) visibleRef.current.add(id);
          else visibleRef.current.delete(id);
        }
      },
      { root, rootMargin: "240px 0px" },
    );
    const observeAll = () => {
      root.querySelectorAll("[data-library-item]").forEach((el) => io.observe(el));
    };
    observeAll();
    const mo = new MutationObserver(observeAll); // список меняется при поиске/фильтре
    mo.observe(root, { childList: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  // фоновая генерация миниатюр встроенной библиотеки: кэш в localStorage, по одной в idle-окне,
  // приоритет — видимым элементам; пауза при скрытой вкладке (старт не мешает вводу)
  useEffect(() => {
    let dead = false;
    let timer: number | null = null;
    let saved = 0;
    let cache: Record<string, string> = {};
    try {
      cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    } catch {
      /* ignore */
    }
    const init: Record<string, string> = {};
    for (const m of LIBRARY) if (cache[m.id]) init[m.id] = cache[m.id];
    useStore.setState((s) => ({ thumbs: { ...init, ...s.thumbs } }));
    const queue = LIBRARY.filter((m) => !cache[m.id]);
    if (!queue.length) return;
    const save = () => {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      } catch {
        /* quota */
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (h: number) => void;
    };
    const clearTimer = () => {
      if (timer === null) return;
      if (w.cancelIdleCallback) w.cancelIdleCallback(timer);
      else clearTimeout(timer);
      timer = null;
    };
    const schedule = (delay = 0) => {
      if (dead || timer !== null) return;
      if (w.requestIdleCallback)
        timer = w.requestIdleCallback(() => ((timer = null), step()), { timeout: 600 + delay });
      else timer = window.setTimeout(() => ((timer = null), step()), 48 + delay);
    };
    const step = () => {
      if (dead) return;
      const studio = studioHolder.current;
      if (!studio || document.hidden) {
        schedule(400);
        return;
      }
      const rest = queue.filter((m) => !cache[m.id]);
      if (!rest.length) {
        save();
        return;
      }
      const vis = rest.filter((m) => visibleRef.current.has(m.id));
      const m = (vis.length ? vis : rest)[0];
      const url = studio.thumbnail(m, 96);
      if (url) {
        cache[m.id] = url;
        useStore.getState().setThumb(m.id, url);
        saved++;
        if (saved % 10 === 0) save();
      } else {
        cache[m.id] = ""; // неуспешная попытка не должна крутиться в очереди
      }
      schedule();
    };
    // даём студии смонтироваться и сделать первый бейк, прежде чем начинать фон
    const warmup = window.setTimeout(() => schedule(), 900);
    const onVis = () => {
      if (!document.hidden) schedule(200);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      dead = true;
      clearTimeout(warmup);
      clearTimer();
      document.removeEventListener("visibilitychange", onVis);
      save();
    };
  }, []);

  // миниатюры «Мои»: ключ кэша = id + хэш сигнатуры графа, перегенерация при правке
  useEffect(() => {
    const studio = studioHolder.current;
    if (!studio) return;
    let cache: Record<string, string> = {};
    try {
      cache = JSON.parse(localStorage.getItem(USER_CACHE_KEY) || "{}");
    } catch {
      /* ignore */
    }
    let dirty = false;
    for (const m of user) {
      const key = `${m.id}#${hashStr(graphSignature(m))}`;
      if (cache[key]) {
        if (thumbs[m.id] !== cache[key]) useStore.getState().setThumb(m.id, cache[key]);
        continue;
      }
      const url = studio.thumbnail(m, 96);
      if (url) {
        cache[key] = url;
        useStore.getState().setThumb(m.id, url);
        dirty = true;
      }
    }
    if (dirty) {
      try {
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(cache));
      } catch {
        /* quota */
      }
    }
  }, [user, thumbs]);

  return (
    <aside aria-label={t("Библиотека")} className="flex w-[264px] shrink-0 flex-col border-r border-line bg-bg1">
      <div className="space-y-2 border-b border-line p-2.5">
        <div className="flex items-center justify-between">
          <span className="lbl">{t("Библиотека")}</span>
          <span className="mono text-[10px] text-mute">
            {list.length} / {all.length}
          </span>
        </div>
        <input
          type="text"
          data-lib-search
          className="w-full"
          placeholder={t("Поиск…")}
          aria-label={t("Поиск…")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
          {cats.map((c) => (
            <button
              key={c}
              aria-pressed={cat === c}
              className={`ghost !h-5 !px-0 !border-0 !border-b ${cat === c ? "!border-fg text-fg" : "!border-transparent text-dim"} hover:!bg-transparent`}
              onClick={() => setCat(c)}
            >
              {categoryLabel(c)}
            </button>
          ))}
        </div>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {list.map((m) => {
          const displayName = translateMaterialName(language, m.id, m.name);
          const selected = curId === m.id;
          return (
            <div
              key={m.id}
              className={`group flex items-center border-b border-line hover:bg-bg2 ${selected ? "bg-bg3 shadow-[inset_2px_0_0_var(--color-acc)]" : ""}`}
            >
              <button
                type="button"
                data-library-item={m.id}
                aria-pressed={selected}
                onClick={() => load(m)}
                style={{ height: "auto" }}
                className="flex min-w-0 flex-1 items-center gap-2.5 !border-0 !bg-transparent !px-2.5 !py-1.5 text-left hover:!bg-transparent"
              >
                <div className="h-10 w-10 shrink-0 border border-line bg-bg0">
                  {thumbs[m.id] && (
                    <img src={thumbs[m.id]} alt="" className="h-full w-full object-cover" draggable={false} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px]">{displayName}</div>
                  <div className="lbl truncate !text-[9px] !text-mute">{categoryLabel(m.category)}</div>
                </div>
              </button>
              {m.id.startsWith("user.") && (
                <button
                  type="button"
                  className="ghost mr-2 !h-5 !w-5 shrink-0 !p-0 opacity-0 focus:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
                  title={t("Удалить")}
                  aria-label={`${t("Удалить")} ${displayName}`}
                  onClick={() => del(m.id)}
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
        {list.length === 0 && <div className="p-4 text-mute">{t("Ничего не найдено")}</div>}
      </div>
    </aside>
  );
}
