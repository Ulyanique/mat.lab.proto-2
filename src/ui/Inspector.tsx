import { useEffect, useMemo, useState } from "react";
import { useLanguage, useT } from "@/i18n";
import { translateDiagnostic } from "@/i18n/diagnostic";
import { translateVariantName } from "@/i18n/presets";
import { EXPORT_MAPS, type ExportMapId } from "@/lib/procmat/baker";
import { parseLink } from "@/lib/procmat/compiler";
import { LIBRARY } from "@/lib/procmat/library";
import { createGlb, planGlb } from "@/lib/procmat/glb-export";
import { toLabMaterial } from "@/lib/procmat/lab-material";
import { createMapPackage, readMapPackage } from "@/lib/procmat/map-package";
import { defaultValue, NODE_DEFS } from "@/lib/procmat/nodes";
import type { ParamDef } from "@/lib/procmat/types";
import { download, studioHolder, useStore } from "@/studio/store";
import { ParamWidget, Row, Section, SocketWidget } from "./widgets";

/** Параметры и несвязанные входы одного узла */
function NodeParams({ nodeId }: { nodeId: string }) {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const node = useStore((s) => s.graph.nodes.find((n) => n.id === nodeId));
  const setParam = useStore((s) => s.setParam);
  const disconnect = useStore((s) => s.disconnect);
  if (!node) return null;
  const def = NODE_DEFS[node.type];
  const isOut = node.type === "output";
  const val = (k: string) => node.params?.[k] ?? defaultValue(def, k)!;
  const groups = new Map<string, ParamDef[]>();
  for (const p of def.params) {
    const g = p.group ?? "Параметры";
    groups.set(g, [...(groups.get(g) ?? []), p]);
  }
  const sockets = def.inputs.filter((s) => s.type !== "v");
  return (
    <>
      {sockets.length > 0 && (
        <Section title={isOut ? "Каналы" : "Входы"}>
          {sockets.map((s) => {
            const link = node.in?.[s.name];
            if (link)
              return (
                <Row key={s.name} label={s.label}>
                  <span className="mono truncate text-[10.5px] text-mute">← {parseLink(link).join(".")}</span>
                  <button
                    className="ghost"
                    style={{ height: 20 }}
                    aria-label={`${t("отсоед.")} ${t(s.label)}`}
                    onClick={() => disconnect(node.id, s.name)}
                  >
                    {t("отсоед.")}
                  </button>
                </Row>
              );
            return (
              <SocketWidget key={s.name} def={s} value={val(s.name)} onChange={(v) => setParam(node.id, s.name, v)} />
            );
          })}
        </Section>
      )}
      {[...groups].map(([g, ps]) => (
        <Section key={g} title={g}>
          {ps.map((p) => {
            const v = val(p.key);
            return (
              <div key={p.key}>
                <ParamWidget def={p} value={v} onChange={(next) => setParam(node.id, p.key, next)} />
                {isOut && p.key === "density" && typeof v === "number" && v > 0 && (
                  <div className="mono mt-0.5 text-right text-[10px] text-mute">
                    ≈ {(v / 1000).toFixed(2)} {language === "en" ? "g/cm³" : "г/см³"}
                  </div>
                )}
              </div>
            );
          })}
        </Section>
      ))}
    </>
  );
}

function MaterialTab() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const graph = useStore((s) => s.graph);
  const rename = useStore((s) => s.rename);
  const setCategory = useStore((s) => s.setCategory);
  const amount = useStore((s) => s.varyAmount);
  const setUi = useStore((s) => s.setUi);
  const { vary, newSeed, randomMaterial, applyVariantAt } = useStore.getState();
  const cats = Array.from(new Set([...LIBRARY.map((m) => m.category), "Мои"]));
  return (
    <>
      <Section title="Материал">
        <Row label="Название">
          <input
            type="text"
            aria-label={t("Название")}
            className="w-full"
            value={graph.name}
            onChange={(e) => rename(e.target.value)}
          />
        </Row>
        <Row label="Категория">
          <select
            aria-label={t("Категория")}
            className="w-full"
            value={graph.category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {!cats.includes(graph.category) && <option>{graph.category}</option>}
            {cats.map((c) => (
              <option key={c} value={c}>
                {t(c)}
              </option>
            ))}
          </select>
        </Row>
        <Row label="ID">
          <span className="mono truncate text-[10.5px] text-mute">{graph.id}</span>
        </Row>
        <Row label="Узлов">
          <span className="mono text-[10.5px] text-mute">{graph.nodes.length}</span>
        </Row>
      </Section>
      <Section title="Генерация">
        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={vary}>{t("Вариация")}</button>
          <button onClick={newSeed}>{t("Новый seed")}</button>
          <button className="acc col-span-2" onClick={randomMaterial}>
            {t("Случайный материал")}
          </button>
        </div>
        <Row label="Интенсивность">
          <input
            type="range"
            aria-label={t("Интенсивность")}
            className="slim"
            min={0.05}
            max={1}
            step={0.05}
            value={amount}
            onChange={(e) => setUi({ varyAmount: +e.target.value })}
          />
          <span className="mono w-8 text-right text-[10.5px] text-dim">{amount.toFixed(2)}</span>
        </Row>
        {graph.variants && graph.variants.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {graph.variants.map((v, i) => (
              <button key={v.name} className="ghost !border-line2" onClick={() => applyVariantAt(i)}>
                {translateVariantName(language, graph.id, v.name)}
              </button>
            ))}
          </div>
        )}
      </Section>
      <NodeParams nodeId="out" />
    </>
  );
}

function NodeTab() {
  const t = useT();
  const selected = useStore((s) => s.selected);
  const node = useStore((s) => s.graph.nodes.find((n) => n.id === s.selected));
  const channel = useStore((s) => s.view.channel);
  const setView = useStore((s) => s.setView);
  const removeNode = useStore((s) => s.removeNode);
  if (!node || !selected) return <div className="p-4 text-mute">{t("Выберите узел в графе")}</div>;
  const def = NODE_DEFS[node.type];
  return (
    <>
      <Section title={def.category}>
        <div className="text-[13px]">{t(def.label)}</div>
        {def.desc && <div className="text-dim leading-snug">{t(def.desc)}</div>}
        <Row label="ID / тип">
          <span className="mono truncate text-[10.5px] text-mute">
            {node.id} · {node.type}
          </span>
        </Row>
        <div className="mt-1 flex gap-1.5">
          {def.outputs.length > 0 && (
            <button
              className={channel === "node" ? "on" : ""}
              onClick={() => setView({ channel: channel === "node" ? "render" : "node" })}
            >
              {t("Просмотр узла")}
            </button>
          )}
          {node.type !== "output" && <button onClick={() => removeNode(node.id)}>{t("Удалить")}</button>}
        </div>
      </Section>
      <NodeParams nodeId={node.id} />
    </>
  );
}

const DEFAULT_MAPS: ExportMapId[] = ["color", "normal", "roughness", "metalness", "ao", "height"];

function ExportTab() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const graph = useStore((s) => s.graph);
  const tiling = useStore((s) => s.view.tiling);
  const user = useStore((s) => s.user);
  const importText = useStore((s) => s.importText);
  const setUi = useStore((s) => s.setUi);
  const [res, setRes] = useState(1024);
  const [scaleMm, setScaleMm] = useState(100);
  const importedScale = (graph as typeof graph & { exchangeAppearance?: { scaleMm?: number } }).exchangeAppearance
    ?.scaleMm;
  useEffect(() => {
    setScaleMm(importedScale ?? 100);
  }, [graph.id, importedScale]);
  const [maps, setMaps] = useState<Set<ExportMapId>>(new Set(DEFAULT_MAPS));
  const [busy, setBusy] = useState<{ p: number; l: string } | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const json = useMemo(
    () => JSON.stringify({ ...graph, tiling }, (k, v) => (k === "pos" ? undefined : v), 2),
    [graph, tiling],
  );
  const slug = graph.id.replace(/[^a-z0-9]+/gi, "_");

  const exportZip = async () => {
    const studio = studioHolder.current;
    if (!studio || busy) return;
    setBusy({ p: 0, l: "компиляция" });
    try {
      const g = useStore.getState().currentGraph();
      const blobs = await studio.exportMaps(g, res, Array.from(maps), (p, l) => setBusy({ p, l }));
      const bytes = await createMapPackage(g, scaleMm, tiling, blobs);
      download(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), `${slug}_${res}.zip`);
    } catch (e) {
      setUi({
        notice: t("Экспорт не удался: ") + translateDiagnostic(language, e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(null);
      studio.rebuild();
    }
  };
  const exportGlb = async () => {
    const studio = studioHolder.current;
    if (!studio || busy) return;
    setBusy({ p: 0, l: "компиляция GLB" });
    try {
      const g = useStore.getState().currentGraph();
      const plan = planGlb(g, tiling, scaleMm);
      const blobs = await studio.exportMaps(g, Math.min(res, 2048), plan.maps, (p, l) => setBusy({ p, l }));
      setBusy({ p: 1, l: "сборка GLB" });
      const bytes = await createGlb(g, tiling, scaleMm, blobs);
      download(new Blob([bytes], { type: "model/gltf-binary" }), `${slug}.glb`);
      setUi({ notice: t("GLB экспортирован: потери и ограничения описаны во вкладке экспорта") });
    } catch (e) {
      setUi({
        notice:
          t("Экспорт GLB не удался: ") + translateDiagnostic(language, e instanceof Error ? e.message : String(e)),
      });
    } finally {
      setBusy(null);
      studio.rebuild();
    }
  };
  const bundle = () => {
    const all = [...LIBRARY, ...user];
    download(
      new Blob([JSON.stringify({ schema: "procmat-library/1", count: all.length, materials: all }, null, 1)], {
        type: "application/json",
      }),
      "procmat-library.json",
    );
  };
  const exportLabMaterial = () => {
    const studio = studioHolder.current;
    if (!studio || busy) return;
    try {
      const g = useStore.getState().currentGraph();
      const mapMeans = studio.sampleAppearanceMeans(g, 256);
      const { pkg, losses } = toLabMaterial(g, { mapMeans, project: "mat.lab.proto-2" });
      download(
        new Blob([JSON.stringify(pkg, null, 2) + "\n"], { type: "application/json" }),
        `${slug}.lab.material.json`,
      );
      setUi({
        notice: losses.length
          ? `${t("Пакет lab.material/1 экспортирован")} (${t("ограничения")}: ${losses.length})`
          : t("Пакет lab.material/1 экспортирован"),
      });
    } catch (e) {
      setUi({
        notice: t("Экспорт не удался: ") + translateDiagnostic(language, e instanceof Error ? e.message : String(e)),
      });
    } finally {
      studio.rebuild();
    }
  };

  return (
    <>
      <Section title="Карты текстур (PNG)">
        <Row label="Разрешение">
          <select aria-label={t("Разрешение")} value={res} onChange={(e) => setRes(+e.target.value)}>
            {[512, 1024, 2048, 4096].map((r) => (
              <option key={r} value={r}>
                {r} × {r}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Размер тайла, мм">
          <input
            data-package-scale
            aria-label={t("Размер тайла, мм")}
            type="number"
            min="0.001"
            max="1000000"
            step="1"
            value={scaleMm}
            onChange={(e) => setScaleMm(e.target.valueAsNumber)}
          />
        </Row>
        <div className="grid grid-cols-2 gap-x-2 gap-y-1">
          {EXPORT_MAPS.map((m) => (
            <label key={m.id} className="flex cursor-pointer items-center gap-1.5 text-dim hover:text-fg">
              <input
                type="checkbox"
                checked={maps.has(m.id)}
                onChange={(e) => {
                  const n = new Set(maps);
                  if (e.target.checked) n.add(m.id);
                  else n.delete(m.id);
                  setMaps(n);
                }}
              />
              {m.label}
            </label>
          ))}
        </div>
        <button
          className="acc mt-1"
          data-package-export
          disabled={!!busy || maps.size === 0 || !Number.isFinite(scaleMm) || scaleMm <= 0 || scaleMm > 1000000}
          onClick={exportZip}
        >
          {busy ? `${Math.round(busy.p * 100)}% · ${t(busy.l)}` : t("Скачать ZIP (PNG + JSON)")}
        </button>
        <div className="text-[10.5px] leading-snug text-mute">
          {language === "en"
            ? "Package: material.json (appearance/1 + mapMeans linear channel averages), graph.json and PNG. Tile size is set manually (default 100 mm). Animation is baked at t=0; sparks, smoke and preview micro detail are not included in the maps."
            : "Пакет: material.json (appearance/1 + линейные средние каналов mapMeans), graph.json и PNG. Размер тайла задаётся вручную (по умолчанию 100 мм). Анимация запекается при t=0; искры, дым и микрорельеф предпросмотра не входят в карты."}
        </div>
      </Section>
      <Section title="GLB · материал на сфере">
        <button
          className="acc"
          data-glb-export
          disabled={!!busy || !Number.isFinite(scaleMm) || scaleMm <= 0 || scaleMm > 1000000}
          onClick={exportGlb}
        >
          {busy ? `${Math.round(busy.p * 100)}% · ${t(busy.l)}` : t("Скачать GLB")}
        </button>
        <div className="text-[10.5px] leading-snug text-mute">
          {language === "en"
            ? "Maps are embedded, up to 2048. The 1 m sphere is for demonstration; scaleMm is metadata only. Alpha, color, ORM, normals and emission are included; glass, clearcoat, height, graph and effects are omitted. Animation is baked at t=0, HDR emission is clipped, and preview micro detail is not exported."
            : "Карты встроены; разрешение до 2048. Сфера диаметром 1 м — демонстрационная, scaleMm записывается только в метаданные. Альфа, цвет, ORM, нормали и эмиссия передаются; стекло, лак, высота, граф и эффекты не сохраняются. Анимация запекается при t=0, HDR эмиссия обрезается; микрорельеф предпросмотра не экспортируется."}
        </div>
      </Section>
      <Section title="LABS · Обмен материалом">
        <button className="acc" data-lab-material-export disabled={!!busy} onClick={exportLabMaterial}>
          {t("Скачать lab.material/1 (.json)")}
        </button>
        <div className="text-[10.5px] leading-snug text-mute">
          {language === "en"
            ? "Shared LABS envelope (lab.material/1): portable appearance with linear channel averages, SI density (engineering.densityKgM3) for parts.lab, and lossless native procmat/graph archive. Import any lab.material/1 file via Import .json."
            : "Общий конверт LABS (lab.material/1): переносимый appearance с линейными средними каналов, плотность СИ (engineering.densityKgM3) для parts.lab и полный архив графа procmat/graph. Обратный импорт — через «Импорт» / «Импорт .json»."}
        </div>
      </Section>
      <Section title="Импорт ZIP">
        <label className="flex h-6 cursor-pointer items-center justify-center border border-line2 hover:border-mute hover:bg-bg3">
          {t("Открыть пакет .zip")}
          <input
            type="file"
            data-package-import
            accept=".zip,application/zip"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                if (f.size > 100_000_000) throw new Error("ZIP больше 100 МБ");
                const result = await readMapPackage(new Uint8Array(await f.arrayBuffer()));
                if (
                  window.confirm(
                    language === "en"
                      ? "The graph and material.json metadata will be loaded. PNG maps are not kept in the studio and will be rebaked on the next export. Continue?"
                      : "Будет загружен граф и метаданные material.json. PNG-карты не сохраняются в студии и при следующем экспорте будут запечены заново. Продолжить?",
                  )
                ) {
                  importText(JSON.stringify(result.graph));
                  setScaleMm(result.material.scaleMm);
                }
              } catch (error) {
                setUi({
                  notice:
                    t("Ошибка импорта ZIP: ") +
                    translateDiagnostic(language, error instanceof Error ? error.message : String(error)),
                });
              }
            }}
          />
        </label>
      </Section>
      <Section title="Материал как JSON">
        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={() => download(new Blob([json], { type: "application/json" }), `${slug}.json`)}>
            {t("Скачать .json")}
          </button>
          <button
            onClick={() => navigator.clipboard?.writeText(json).then(() => setUi({ notice: t("JSON скопирован") }))}
          >
            {t("Копировать")}
          </button>
          <button onClick={bundle}>{t("Вся библиотека .json")}</button>
          <label className="flex h-6 cursor-pointer items-center justify-center border border-line2 hover:border-mute hover:bg-bg3">
            {t("Импорт .json")}
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) importText(await f.text());
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <textarea
          aria-label={t("Материал как JSON")}
          rows={14}
          spellCheck={false}
          value={edit ?? json}
          onChange={(e) => setEdit(e.target.value)}
        />
        <div className="flex gap-1.5">
          <button
            disabled={edit === null}
            onClick={() => {
              importText(edit!);
              setEdit(null);
            }}
          >
            {t("Применить")}
          </button>
          <button disabled={edit === null} onClick={() => setEdit(null)}>
            {t("Сбросить")}
          </button>
        </div>
      </Section>
      <Section title="Использование в проекте">
        <pre
          className="mono overflow-x-auto whitespace-pre text-[10px] leading-relaxed text-dim"
          style={{ userSelect: "text" }}
        >{`import { Baker, buildMaterial,
  applyTiling } from "./procmat";

const baker = new Baker(renderer);
const slot  = baker.createSlot(1024);
baker.bake(graph, slot);   // graph = JSON
const mat = buildMaterial(graph, slot.maps);
applyTiling(slot.maps, 2);
mesh.material = mat;`}</pre>
        <div className="text-[10.5px] leading-snug text-mute">
          {language === "en"
            ? "The src/lib/procmat folder is self-contained (depends only on three). See its README.md for details."
            : "Папка src/lib/procmat самодостаточна (зависит только от three). Подробности — README.md внутри."}
        </div>
      </Section>
    </>
  );
}

export function Inspector() {
  const t = useT();
  const tab = useStore((s) => s.rightTab);
  const setUi = useStore((s) => s.setUi);
  const tabs: [typeof tab, string][] = [
    ["material", "Материал"],
    ["node", "Нода"],
    ["export", "Экспорт"],
  ];
  return (
    <aside aria-label={t("Инспектор")} className="flex w-[324px] shrink-0 flex-col border-l border-line bg-bg1">
      <div className="flex h-8 shrink-0 border-b border-line">
        {tabs.map(([k, l]) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => setUi({ rightTab: k })}
            className={`!h-full flex-1 !border-0 !border-b ${tab === k ? "!border-fg text-fg" : "!border-transparent text-dim"} lbl !tracking-[0.1em]`}
          >
            {t(l)}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "material" && <MaterialTab />}
        {tab === "node" && <NodeTab />}
        {tab === "export" && <ExportTab />}
      </div>
    </aside>
  );
}
