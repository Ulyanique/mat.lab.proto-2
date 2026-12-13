/**
 * Галерея-витрина (И-5, LABS-006): статическая страница — все материалы снапшота
 * на одной сцене (procmat/1 + покрытия parts.lab), подсказки показа (graph.view)
 * применяются автоматически. Карточки пекутся в фоне (idle-очередь, приоритет —
 * видимые); клик открывает живой просмотр (форма, тайлинг, пауза/анимация).
 * Детерминизм для визуальных тестов: время фиксировано (?freeze=1&t=2),
 * очередь ограничивается (?limit=N), фильтр — (?only=<категория>).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { translate, useLanguage, useT, type Language } from "@/i18n";
import { LanguageControl, useDocumentLanguage } from "@/i18n/LanguageControl";
import { translateMaterialName } from "@/i18n/presets";
import { KeymapDialog, KeymapHelpButton, useLabKeymap, type KeymapHandlers } from "@/keymap";
import { graphUsesTime } from "@/lib/procmat/compiler";
import { encodeLabId } from "@/lib/procmat/url-state";
import { mergeViewHint } from "@/lib/procmat/view-hint";
import { ThemeControl } from "@/theme";
import { CATEGORIES, ENTRIES, filterEntries, origin, parseParams, type GalleryEntry } from "./data";
import { GalleryBaker, type RenderSpec, type ShapeKind } from "./bake";

const SHAPES: { id: ShapeKind; label: string }[] = [
  { id: "sphere", label: "Сфера" },
  { id: "cube", label: "Куб" },
  { id: "cylinder", label: "Цилиндр" },
  { id: "torus", label: "Тор" },
  { id: "teapot", label: "Чайник" },
];

const BASE_SPEC: RenderSpec = { tone: "neutral", background: "env", bloom: false, exposure: 1 };

function specOf(e: GalleryEntry): RenderSpec {
  return mergeViewHint({ ...BASE_SPEC }, e.graph);
}

function hintLabel(spec: RenderSpec, language: Language): string {
  const parts: string[] = [];
  if (spec.tone && spec.tone !== "neutral") parts.push(spec.tone.toUpperCase());
  if (spec.background === "dark") parts.push(translate(language, "тёмный фон"));
  else if (spec.background === "light") parts.push(translate(language, "светлый фон"));
  if (spec.bloom) parts.push(translate(language, "свечение"));
  if (spec.exposure !== undefined && Math.abs(spec.exposure - 1) > 1e-6)
    parts.push(`${translate(language, "экспо")} ${spec.exposure}`);
  return parts.join(" · ");
}

export default function Gallery() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  useDocumentLanguage("LABS — Галерея материалов", "LABS — Material gallery");
  const params = useMemo(() => parseParams(window.location.search), []);
  const [cat, setCat] = useState("Все");
  const [query, setQuery] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const shown = useMemo(() => {
    const base = filterEntries(params);
    const byCat = cat === "Все" ? base : base.filter((e) => e.category === cat);
    const q = query.trim().toLowerCase();
    if (!q) return byCat;
    return byCat.filter((e) =>
      `${e.name} ${translateMaterialName("en", e.id, e.name)} ${e.id} ${e.tags.join(" ")}`.toLowerCase().includes(q),
    );
  }, [cat, params, query]);

  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [state, setState] = useState<"busy" | "ready" | "error">("busy");
  const [error, setError] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const selected = useMemo(() => shown.find((e) => e.id === selId) ?? null, [shown, selId]);

  const gridRef = useRef<HTMLDivElement>(null);
  const bakerRef = useRef<GalleryBaker | null>(null);
  const visibleRef = useRef<Set<string>>(new Set());
  const stateRef = useRef(state);
  stateRef.current = state;

  // очередь бейка карточек: idle-планировщик, приоритет видимым (паттерн библиотеки студии)
  useEffect(() => {
    let dead = false;
    let timer: number | null = null;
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
    const schedule = () => {
      if (dead || timer !== null) return;
      if (w.requestIdleCallback) timer = w.requestIdleCallback(() => ((timer = null), step()), { timeout: 800 });
      else timer = window.setTimeout(() => ((timer = null), step()), 48);
    };
    const step = () => {
      if (dead) return;
      const baker = bakerRef.current;
      if (!baker || document.hidden) {
        schedule();
        return;
      }
      const rest = shown.filter((e) => !thumbs[e.id]);
      if (!rest.length) {
        if (stateRef.current !== "error") setState("ready");
        return;
      }
      const vis = rest.filter((e) => visibleRef.current.has(e.id));
      const e = (vis.length ? vis : rest)[0];
      try {
        const spec = specOf(e);
        const time = graphUsesTime(e.graph) ? params.t : 0;
        baker.prepare(e.graph, time, 256);
        const url = baker.shot(spec);
        if (url) setThumbs((t) => ({ ...t, [e.id]: url }));
        else dead = true; // WebGL пропал — не крутимся
      } catch (err) {
        console.error("gallery bake", e.id, err);
        setError(String(err));
        setState("error");
        return;
      }
      schedule();
    };
    const warmup = window.setTimeout(() => {
      if (!bakerRef.current) {
        try {
          bakerRef.current = new GalleryBaker(256);
        } catch (err) {
          console.error("gallery webgl", err);
          setError(String(err));
          setState("error");
          return;
        }
      }
      schedule();
    }, 120);
    return () => {
      dead = true;
      clearTimeout(warmup);
      clearTimer();
    };
  }, [shown, thumbs, params.t]);

  // видимые карточки — приоритет очереди
  useEffect(() => {
    const root = gridRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          const id = (en.target as HTMLElement).dataset.galleryItem;
          if (!id) continue;
          if (en.isIntersecting) visibleRef.current.add(id);
          else visibleRef.current.delete(id);
        }
      },
      { root: gridRef.current, rootMargin: "240px 0px" },
    );
    const observeAll = () => root.querySelectorAll("[data-gallery-item]").forEach((el) => io.observe(el));
    observeAll();
    const mo = new MutationObserver(observeAll);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);

  // живой просмотр выбранного материала
  const viewerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const viewBakerRef = useRef<GalleryBaker | null>(null);
  const [shape, setShape] = useState<ShapeKind>("sphere");
  const [tiling, setTiling] = useState(1);
  const [playing, setPlaying] = useState(false);
  const timeRef = useRef(params.t);

  useEffect(() => {
    if (!selected) return;
    setShape("sphere");
    setTiling(selected.graph.tiling ?? 1);
    setPlaying(false);
    timeRef.current = params.t;
    if (!viewBakerRef.current) {
      try {
        viewBakerRef.current = new GalleryBaker(512);
      } catch (err) {
        console.error("gallery viewer webgl", err);
        setError(String(err));
        setState("error");
        return;
      }
    }
    const baker = viewBakerRef.current;
    const host = viewerRef.current;
    if (host && baker.canvas.parentElement !== host) {
      baker.canvas.className = "w-full rounded-md border border-line";
      host.replaceChildren(baker.canvas);
    }
    const spec = specOf(selected);
    const animated = graphUsesTime(selected.graph);
    let raf = 0;
    let last = 0;
    const draw = () => {
      baker.setShape(shape);
      baker.prepare(selected.graph, animated ? timeRef.current : 0, 512, tiling);
      baker.frame(spec);
    };
    draw();
    if (playing && animated) {
      const tick = (ts: number) => {
        if (last) timeRef.current += Math.min(0.05, (ts - last) / 1000);
        last = ts;
        draw();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(raf);
  }, [selected, shape, tiling, playing, params.t]);

  // Modal keyboard focus is scoped to the open viewer and returned to its card on close.
  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelId(null);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = [
        ...(dialogRef.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]",
        ) ?? []),
      ];
      if (!controls.length) return;
      const first = controls[0],
        last = controls[controls.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      const opener = openerRef.current;
      requestAnimationFrame(() => {
        if (opener?.isConnected) opener.focus();
      });
    };
  }, [selected]);

  useEffect(
    () => () => {
      viewBakerRef.current?.dispose();
      viewBakerRef.current = null;
    },
    [],
  );

  const keymapHandlers: KeymapHandlers = {
    "app.search": () => {
      const input = document.querySelector<HTMLInputElement>("[data-gallery-search]");
      input?.focus();
      input?.select();
    },
    "app.help": () => setHelpOpen(true),
    "app.close": () => {
      if (helpOpen) setHelpOpen(false);
      else if (selected) setSelId(null);
    },
  };
  useLabKeymap(keymapHandlers, { modalOpen: helpOpen || Boolean(selected) });

  return (
    <div className="flex h-screen flex-col bg-bg0 text-fg" data-gallery-state={state}>
      <header className="flex h-10 shrink-0 items-center gap-3 overflow-x-auto border-b border-line bg-bg1 px-3">
        <h1 className="mono m-0 text-[11px] font-semibold tracking-[0.28em]">{t("LABS · ГАЛЕРЕЯ")}</h1>
        <div className="text-[11px] text-dim">
          {t(
            "витрина mat.lab.proto-2: материалы procmat/1 и покрытия parts.lab на одной сцене · подсказки показа применяются автоматически",
          )}
        </div>
        <LanguageControl />
        <ThemeControl />
        <KeymapHelpButton onOpen={() => setHelpOpen(true)} />
        <a className="ml-auto text-[11px] text-acc underline-offset-2 hover:underline" href="./index.html">
          {t("Студия →")}
        </a>
      </header>

      <main className="flex min-h-0 flex-1 flex-col" data-viewport-state={state}>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-4 py-2.5">
          <input
            type="text"
            data-gallery-search
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Поиск…")}
            aria-label={t("Поиск…")}
            className="w-44"
          />
          {["Все", ...CATEGORIES].map((c) => {
            const n = c === "Все" ? ENTRIES.length : ENTRIES.filter((e) => e.category === c).length;
            return (
              <button
                key={c}
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
                className={
                  "rounded border px-2 py-0.5 text-[11px] " +
                  (cat === c ? "border-acc bg-acc/15 text-acc" : "border-line text-dim hover:text-fg")
                }
              >
                {t(c)} · {n}
              </button>
            );
          })}
          <div className="mono ml-auto text-[11px] text-dim">
            {shown.length} / {ENTRIES.length} · {state}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mx-4 mb-3 rounded border border-err-line bg-err-bg px-3 py-2 text-[12px] text-err-fg"
          >
            {t("Ошибка рендера:")} {error}
          </div>
        )}

        <div ref={gridRef} className="flex-1 overflow-y-auto px-4 pb-8">
          <div className="grid grid-cols-[repeat(auto-fill,176px)] justify-between gap-x-2.5 gap-y-3">
            {shown.map((e) => {
              const spec = specOf(e);
              const hl = hintLabel(spec, language);
              const displayName = translateMaterialName(language, e.id, e.name);
              // высота карточки — inline: глобальный безслойный `button { height: 24px }` (index.css)
              // перебивает Tailwind-утилиты из @layer utilities
              return (
                <button
                  key={e.id}
                  data-gallery-item={e.id}
                  onClick={(event) => {
                    openerRef.current = event.currentTarget;
                    setSelId(e.id);
                  }}
                  style={{ height: 224, padding: 0 }}
                  className="group flex shrink-0 flex-col overflow-hidden rounded-md border border-line bg-bg1 text-left hover:border-dim"
                >
                  <div className="relative h-[176px] w-full shrink-0 bg-bg2">
                    {thumbs[e.id] ? (
                      <img
                        src={thumbs[e.id]}
                        alt={displayName}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <div className="mono absolute inset-0 flex items-center justify-center text-[11px] text-mute">
                        {state === "error" ? "—" : "…"}
                      </div>
                    )}
                    {hl && (
                      <div className="absolute bottom-1 left-1 rounded bg-black/75 px-1 py-0.5 text-[10px] text-amber-300">
                        {hl}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-0.5 border-t border-line px-2 py-1.5">
                    <span className="truncate text-[12px]">{displayName}</span>
                    <span className="mono truncate text-[10px] text-mute">
                      {origin(e.id) === "parts.lab" ? "parts.lab · " : ""}
                      {e.id}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setSelId(null)}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gallery-viewer-title"
            className="flex max-h-full w-[min(920px,100%)] flex-col gap-2.5 overflow-auto rounded-lg border border-line bg-bg1 p-3"
            onClick={(ev) => ev.stopPropagation()}
            data-gallery-viewer=""
          >
            <div className="flex items-center gap-2">
              <div id="gallery-viewer-title" className="text-[13px] font-medium">
                {translateMaterialName(language, selected.id, selected.name)}
              </div>
              <div className="mono text-[11px] text-mute">
                {t(selected.category)} · {selected.id}
              </div>
              <div className="ml-auto flex items-center gap-1.5">
                {SHAPES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setShape(s.id)}
                    aria-pressed={shape === s.id}
                    className={
                      "rounded border px-2 py-0.5 text-[11px] " +
                      (shape === s.id ? "border-acc bg-acc/15 text-acc" : "border-line text-dim hover:text-fg")
                    }
                  >
                    {t(s.label)}
                  </button>
                ))}
                <a
                  data-open-in-studio
                  href={`./index.html#${encodeLabId(selected.id)}${tiling !== (selected.graph.tiling ?? 1) ? `?tiling=${tiling}` : ""}`}
                  title={t("Открыть материал в студии")}
                  className="inline-flex h-6 items-center rounded border border-acc px-2 text-[11px] text-acc no-underline hover:bg-acc hover:text-acc-fg"
                >
                  {t("В студию")} →
                </a>
                <button
                  ref={closeRef}
                  onClick={() => setSelId(null)}
                  className="rounded border border-line px-2 py-0.5 text-[11px]"
                >
                  {t("Закрыть")}
                </button>
              </div>
            </div>
            <div ref={viewerRef} data-gallery-viewer-canvas="" />
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-dim">
              <span>{t("Тайлинг")}</span>
              <input
                type="range"
                aria-label={t("Тайлинг")}
                min={1}
                max={6}
                step={1}
                value={tiling}
                onChange={(ev) => setTiling(Number(ev.target.value))}
                className="w-28 accent-[var(--color-acc)]"
              />
              <span className="mono">{tiling}×</span>
              {graphUsesTime(selected.graph) && (
                <button
                  onClick={() => setPlaying((p) => !p)}
                  className="rounded border border-line px-2 py-0.5 text-[11px] text-dim hover:text-fg"
                >
                  {t(playing ? "Пауза" : "Анимация")}
                </button>
              )}
              <span className="mono text-mute">
                {graphUsesTime(selected.graph)
                  ? `t=${timeRef.current.toFixed(2)}${playing ? "" : ` (${t("Пауза").toLowerCase()})`}`
                  : t("статичный")}
              </span>
              <span className="ml-auto">
                {t("Показ:")}{" "}
                <span className="text-fg">{hintLabel(specOf(selected), language) || t("студия · среда")}</span>
              </span>
            </div>
          </div>
        </div>
      )}
      <KeymapDialog open={helpOpen} onClose={() => setHelpOpen(false)} handlers={keymapHandlers} />
    </div>
  );
}
