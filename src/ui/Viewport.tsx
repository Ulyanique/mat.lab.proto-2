import { useEffect, useRef } from "react";
import { useLanguage, useT } from "@/i18n";
import { translateDiagnostic } from "@/i18n/diagnostic";
import { translateMaterialName } from "@/i18n/presets";
import { Studio, type Channel, type EnvName, type Primitive, type Tone } from "@/studio/Studio";
import { studioHolder, download, useStore } from "@/studio/store";

const PRIMS: [Primitive, string][] = [
  ["sphere", "Сфера"],
  ["cube", "Куб"],
  ["torus", "Тор"],
  ["cylinder", "Цилиндр"],
  ["plane", "Плоскость"],
  ["teapot", "Чайник"],
  ["knot", "Узел"],
];
const CHANNELS: [Channel, string][] = [
  ["render", "Рендер"],
  ["color", "Цвет"],
  ["normal", "Нормаль"],
  ["roughness", "Шерох."],
  ["metalness", "Металл"],
  ["ao", "AO"],
  ["height", "Высота"],
  ["emission", "Эмиссия"],
  ["transmission", "Пропуск."],
  ["node", "Нода"],
];

function Seg<T extends string>({
  items,
  value,
  onChange,
}: {
  items: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  const t = useT();
  const language = useLanguage((s) => s.language);
  return (
    <div className="flex">
      {items.map(([k, l], i) => (
        <button
          key={k}
          aria-pressed={value === k}
          className={`${value === k ? "on" : ""} ${i > 0 ? "!-ml-px" : ""}`}
          onClick={() => onChange(k)}
        >
          {language === "en" && k === "knot" ? "Knot" : t(l)}
        </button>
      ))}
    </div>
  );
}

export function Viewport() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const error = useStore((s) => s.error);
  const stats = useStore((s) => s.stats);
  const graphId = useStore((s) => s.graph.id);
  const name = useStore((s) => s.graph.name);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let studio: Studio;
    try {
      studio = new Studio(canvas);
    } catch (e) {
      useStore
        .getState()
        .setUi({ error: "WebGL2 недоступен в этом браузере: " + (e instanceof Error ? e.message : String(e)) });
      return;
    }
    studioHolder.current = studio;
    (window as unknown as { __studio?: Studio }).__studio = studio;
    (window as unknown as { __store?: typeof useStore }).__store = useStore;
    studio.onError = (m) => useStore.getState().setUi({ error: m });
    studio.onStats = (ms, res) => useStore.getState().setUi({ stats: { ms, res } });
    // Freeze-режим детерминизма: ?freeze=1&t=2.5 останавливает время анимации (для visual-тестов)
    try {
      const q = new URLSearchParams(window.location.search);
      if (q.has("freeze") || q.has("t")) {
        studio.setFrozen(q.has("freeze") && q.get("freeze") !== "0", q.has("t") ? Number(q.get("t")) : undefined);
      }
    } catch {
      /* ignore */
    }
    const st = useStore.getState();
    studio.previewNode = st.selected;
    studio.setView(st.view);
    studio.setGraph(st.graph, st.selected);

    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const s = useStore.getState();
        studio.setGraph(s.graph, s.selected);
      });
    };
    const unsub = useStore.subscribe((s, p) => {
      if (s.view !== p.view) {
        studio.previewNode = s.selected;
        studio.setView(s.view);
      }
      if (s.rev !== p.rev || (s.selected !== p.selected && s.view.channel === "node")) schedule();
    });
    const ro = new ResizeObserver(() => {
      const r = wrapRef.current!.getBoundingClientRect();
      studio.resize(r.width, r.height);
    });
    ro.observe(wrapRef.current!);
    return () => {
      unsub();
      ro.disconnect();
      cancelAnimationFrame(raf);
      studioHolder.current = null;
      studio.dispose();
    };
  }, []);

  const shot = async () => {
    const b = await studioHolder.current?.screenshot();
    if (b) download(b, `${name.replace(/\s+/g, "_")}.png`);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line bg-bg1 px-2.5 py-1.5">
        <Seg items={PRIMS} value={view.primitive} onChange={(v) => setView({ primitive: v })} />
        <Seg items={CHANNELS} value={view.channel} onChange={(v) => setView({ channel: v })} />
      </div>
      <div
        ref={wrapRef}
        data-viewport-state={error ? "error" : stats ? "ready" : "busy"}
        className="relative min-h-0 flex-1 bg-bg0"
      >
        <canvas
          ref={canvasRef}
          aria-label={t("3D предпросмотр материала")}
          className="absolute inset-0 h-full w-full"
        />
        <div className="pointer-events-none absolute left-3 top-2.5 flex flex-col gap-0.5 bg-bg0/85 px-1.5 py-0.5">
          <span className="lbl !text-fg">{translateMaterialName(language, graphId, name)}</span>
          {stats && (
            <span className="mono text-[10px] text-mute">
              {stats.res}² · {stats.ms.toFixed(1)} {language === "en" ? "ms" : "мс"}
            </span>
          )}
        </div>
        {error && (
          <div
            role="alert"
            className="absolute inset-x-3 bottom-3 border border-acc bg-bg0/95 p-2 text-acc mono text-[10.5px]"
          >
            {translateDiagnostic(language, error)}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line bg-bg1 px-2.5 py-1.5">
        <label className="flex items-center gap-1.5">
          <span className="lbl">{t("Среда")}</span>
          <select value={view.env} onChange={(e) => setView({ env: e.target.value as EnvName })}>
            <option value="studio">{t("Студия")}</option>
            <option value="sky">{t("Небо + солнце")}</option>
            <option value="contrast">{t("Контрастная")}</option>
            <option value="overcast">{t("Пасмурно")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="lbl">{t("Фон")}</span>
          <select
            value={view.background}
            onChange={(e) => setView({ background: e.target.value as "env" | "dark" | "light" })}
          >
            <option value="env">{t("Среда")}</option>
            <option value="dark">{t("Тёмный")}</option>
            <option value="light">{t("Светлый")}</option>
          </select>
        </label>
        <button
          aria-pressed={view.floor}
          className={view.floor ? "on" : ""}
          onClick={() => setView({ floor: !view.floor })}
        >
          {t("Подложка")}
        </button>
        <button
          aria-pressed={view.displace}
          className={view.displace ? "on" : ""}
          onClick={() => setView({ displace: !view.displace })}
        >
          {t("Смещение")}
        </button>
        <button
          data-micro-toggle
          className={view.microEnabled ? "on" : ""}
          aria-pressed={view.microEnabled}
          onClick={() => setView({ microEnabled: !view.microEnabled })}
          title={
            language === "en"
              ? "Preview only: not included in maps, ZIP or GLB"
              : "Только предпросмотр: не входит в карты, ZIP и GLB"
          }
        >
          {t("Микрорельеф")}
        </button>
        <button
          data-rotate-toggle
          aria-pressed={view.autoRotate}
          className={view.autoRotate ? "on" : ""}
          onClick={() => setView({ autoRotate: !view.autoRotate })}
          title="T"
        >
          {t("Вращение")}
        </button>
        <button
          data-wire-toggle
          aria-pressed={view.wireframe}
          className={view.wireframe ? "on" : ""}
          onClick={() => setView({ wireframe: !view.wireframe })}
          title="W"
        >
          {t("Каркас")}
        </button>
        <button type="button" data-fit-view onClick={() => studioHolder.current?.resetCamera()} title="F">
          {t("В кадр")}
        </button>
        <button
          aria-pressed={view.bloom}
          className={view.bloom ? "on" : ""}
          onClick={() => setView({ bloom: !view.bloom })}
          title={
            language === "en"
              ? "Bloom post-processing adds a glow to emission"
              : "Постпроцесс свечения (UnrealBloom); эмиссия расцветает ореолом"
          }
        >
          {t("Свечение")}
        </button>
        <label className="flex items-center gap-1.5">
          <span className="lbl">{t("Тайлинг")}</span>
          <input
            type="range"
            className="slim !w-20 !flex-none"
            min={1}
            max={8}
            step={0.5}
            value={view.tiling}
            onChange={(e) => setView({ tiling: +e.target.value })}
          />
          <span className="mono w-6 text-[10.5px] text-dim">{view.tiling}×</span>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="lbl">{t("Эксп.")}</span>
          <input
            type="range"
            className="slim !w-16 !flex-none"
            min={0.3}
            max={3}
            step={0.05}
            value={view.exposure}
            onChange={(e) => setView({ exposure: +e.target.value })}
          />
        </label>
        <label className="flex items-center gap-1.5">
          <span className="lbl">{language === "en" ? "Tone" : "Тон"}</span>
          <select value={view.tone} onChange={(e) => setView({ tone: e.target.value as Tone })}>
            <option value="neutral">Neutral</option>
            <option value="aces">ACES</option>
            <option value="agx">AgX</option>
            <option value="none">Linear</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <span className="lbl">{t("Карты")}</span>
          <select value={view.res} onChange={(e) => setView({ res: +e.target.value })}>
            {[512, 1024, 2048].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button className="ml-auto" onClick={shot}>
          {t("Снимок PNG")}
        </button>
      </div>
      {view.microEnabled && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line bg-bg1 px-2.5 py-1.5">
          <label
            className="flex items-center gap-1.5"
            title={
              language === "en"
                ? "Assumed size of one studio geometry unit; independent of export tile size"
                : "Принятый размер одной единицы геометрии студии; не связан с размером тайла экспорта"
            }
          >
            <span className="lbl">{t("Масштаб, мм/ед.")}</span>
            <input
              data-micro-scale
              type="number"
              min={10}
              max={1000}
              step={10}
              value={view.microMmPerUnit}
              onChange={(e) => {
                const n = e.target.valueAsNumber;
                if (Number.isFinite(n)) setView({ microMmPerUnit: Math.max(10, Math.min(1000, n)) });
              }}
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="lbl">{t("Зерно, мм")}</span>
            <input
              data-micro-period
              type="range"
              className="slim !w-20 !flex-none"
              min={0.1}
              max={20}
              step={0.1}
              value={view.microPeriodMm}
              onChange={(e) => setView({ microPeriodMm: +e.target.value })}
            />
            <span className="mono text-[10px]">{view.microPeriodMm.toFixed(1)}</span>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="lbl">{t("Рельеф, мм")}</span>
            <input
              data-micro-bump
              type="range"
              className="slim !w-20 !flex-none"
              min={0}
              max={0.5}
              step={0.01}
              value={view.microBumpMm}
              onChange={(e) => setView({ microBumpMm: +e.target.value })}
            />
            <span className="mono text-[10px]">{view.microBumpMm.toFixed(2)}</span>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="lbl">{t("Шерох.")}</span>
            <input
              data-micro-roughness
              type="range"
              className="slim !w-20 !flex-none"
              min={0}
              max={0.5}
              step={0.01}
              value={view.microRoughness}
              onChange={(e) => setView({ microRoughness: +e.target.value })}
            />
            <span className="mono text-[10px]">{view.microRoughness.toFixed(2)}</span>
          </label>
          <span className="text-[10px] text-mute">{t("Только рендер · не экспортируется")}</span>
        </div>
      )}
    </div>
  );
}
