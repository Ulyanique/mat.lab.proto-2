import { useEffect, useMemo, useState } from "react";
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
      (!q || `${m.name} ${m.id} ${(m.tags ?? []).join(" ")}`.toLowerCase().includes(q.toLowerCase())),
  );

  // фоновая генерация миниатюр встроенной библиотеки (кэш в localStorage, по одной на кадр — без джанка)
  useEffect(() => {
    let dead = false;
    let raf = 0;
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
    let i = 0;
    const save = () => {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      } catch {
        /* quota */
      }
    };
    const step = () => {
      if (dead) return;
      if (i >= queue.length) {
        save();
        return;
      }
      const studio = studioHolder.current;
      if (!studio) {
        raf = requestAnimationFrame(step);
        return;
      }
      const m = queue[i++];
      const url = studio.thumbnail(m, 96);
      if (url) {
        cache[m.id] = url;
        useStore.getState().setThumb(m.id, url);
      }
      if (i % 10 === 0) save();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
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
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-line bg-bg1">
      <div className="space-y-2 border-b border-line p-2.5">
        <div className="flex items-center justify-between">
          <span className="lbl">Библиотека</span>
          <span className="mono text-[10px] text-mute">
            {list.length} / {all.length}
          </span>
        </div>
        <input type="text" className="w-full" placeholder="Поиск…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-x-2.5 gap-y-1">
          {cats.map((c) => (
            <button
              key={c}
              className={`ghost !h-5 !px-0 !border-0 !border-b ${cat === c ? "!border-fg text-fg" : "!border-transparent text-dim"} hover:!bg-transparent`}
              onClick={() => setCat(c)}
            >
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((m) => (
          <div
            key={m.id}
            data-library-item={m.id}
            onClick={() => load(m)}
            className={`group flex cursor-pointer items-center gap-2.5 border-b border-line px-2.5 py-1.5 hover:bg-bg2 ${curId === m.id ? "bg-bg3 shadow-[inset_2px_0_0_var(--color-acc)]" : ""}`}
          >
            <div className="h-10 w-10 shrink-0 border border-line bg-bg0">
              {thumbs[m.id] && (
                <img src={thumbs[m.id]} alt="" className="h-full w-full object-cover" draggable={false} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px]">{m.name}</div>
              <div className="lbl truncate !text-[9px] !text-mute">{m.category}</div>
            </div>
            {m.id.startsWith("user.") && (
              <button
                className="ghost hidden !h-5 !w-5 !p-0 group-hover:block"
                title="Удалить"
                onClick={(e) => {
                  e.stopPropagation();
                  del(m.id);
                }}
              >
                ×
              </button>
            )}
          </div>
        ))}
        {list.length === 0 && <div className="p-4 text-mute">Ничего не найдено</div>}
      </div>
    </aside>
  );
}
