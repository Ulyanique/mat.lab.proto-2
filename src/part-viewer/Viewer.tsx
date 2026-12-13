import { useEffect, useRef, useState } from "react";
import { useLanguage, useT, type Language } from "@/i18n";
import { LanguageControl, useDocumentLanguage } from "@/i18n/LanguageControl";
import { translateDiagnostic } from "@/i18n/diagnostic";
import { translateMaterialName } from "@/i18n/presets";
import { KeymapDialog, KeymapHelpButton, useLabKeymap, type KeymapHandlers } from "@/keymap";
import { computeMassGrams } from "@/lib/procmat/density";
import { importLabMaterial } from "@/lib/procmat/lab-material";
import { parseAppearanceJson } from "@/lib/procmat/map-package";
import { ThemeControl } from "@/theme";
import { loadPart } from "./geometry";
import { readPreviewMaps } from "./maps";
import { PartScene } from "./scene";

function formatVolume(volumeMm3: number, language: Language): string {
  const cm3 = volumeMm3 / 1000;
  const unit = language === "en" ? "cm³" : "см³";
  return `${cm3 >= 100 ? cm3.toFixed(1) : cm3.toFixed(3)} ${unit}`;
}

function formatMass(massGrams: number, language: Language): string {
  if (massGrams >= 1000) return `${(massGrams / 1000).toFixed(3)} ${language === "en" ? "kg" : "кг"}`;
  if (massGrams >= 1) return `${massGrams.toFixed(3)} ${language === "en" ? "g" : "г"}`;
  return `${massGrams.toFixed(4)} ${language === "en" ? "g" : "г"}`;
}

export default function Viewer() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  useDocumentLanguage("LABS — Деталь и материал", "LABS — Part and material");
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PartScene | null>(null);
  const mapToken = useRef(0);
  const [part, setPart] = useState<{
    name: string;
    size: [number, number, number];
    volumeMm3: number | null;
  } | null>(null);
  const [maps, setMaps] = useState<{
    id: string;
    name: string;
    scaleMm: number | null;
    density?: number;
    ignored: string[];
    lossCount?: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const keymapHandlers: KeymapHandlers = {
    "view.fit": () => scene.current?.resetCamera(),
    "view.wire": () => {
      scene.current?.toggleWireframe();
    },
    "view.rotate": () => {
      scene.current?.toggleAutoRotate();
    },
    "app.help": () => setHelpOpen(true),
    "app.close": () => setHelpOpen(false),
  };
  useLabKeymap(keymapHandlers, { modalOpen: helpOpen });

  useEffect(() => {
    const tokenRef = mapToken;
    try {
      scene.current = new PartScene(canvas.current!);
      setSceneReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return () => {
      tokenRef.current++;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  let massLabel = t("Нужны деталь STL и карты ZIP");
  if (part && maps) {
    if (part.volumeMm3 === null) {
      massLabel = t("Незамкнутая сетка STL — объём не определён");
    } else if (!maps.density || maps.density <= 0) {
      massLabel = t("Плотность материала не задана");
    } else {
      const massG = computeMassGrams(part.volumeMm3, maps.density);
      const rhoUnit = language === "en" ? "g/cm³" : "г/см³";
      massLabel = `${formatMass(massG, language)} (${formatVolume(part.volumeMm3, language)} × ${(maps.density / 1000).toFixed(2)} ${rhoUnit})`;
    }
  }

  const viewportState = error ? "error" : busy ? "busy" : sceneReady ? "ready" : "busy";

  return (
    <div className="flex h-full flex-col bg-bg0" data-part-viewer>
      <header className="flex h-12 shrink-0 items-center gap-4 overflow-x-auto border-b border-line px-4">
        <a className="mono text-acc" href="./index.html">
          PROCMAT
        </a>
        <span className="text-dim">/</span>
        <strong>{t("Деталь + материал")}</strong>
        <span className="text-mute">{t("эксперимент · И-12")}</span>
        <LanguageControl />
        <ThemeControl />
        <KeymapHelpButton onOpen={() => setHelpOpen(true)} />
        <div className="flex-1" />
        <a href="./gallery.html" className="text-dim hover:text-fg">
          {t("Галерея")}
        </a>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside
          aria-label={t("Общий просмотр")}
          className="flex w-full shrink-0 flex-col gap-4 overflow-auto border-r border-line bg-bg1 p-5 md:w-80"
        >
          <div>
            <h1 className="mb-1 text-base">{t("Общий просмотр")}</h1>
            <p className="leading-relaxed text-dim">
              {t("Загрузите бинарный STL детали из parts и ZIP-карты из PROCMAT. Файлы остаются в браузере.")}
            </p>
          </div>
          <label className="flex cursor-pointer flex-col gap-2 border border-line2 p-3 hover:border-acc">
            <span className="lbl">{t("01 · Деталь STL")}</span>
            <span data-part-name className="break-words">
              {part
                ? `${part.name} · ${part.size.map((n) => n.toFixed(1)).join(" × ")} ${language === "en" ? "mm" : "мм"} · ${part.volumeMm3 !== null ? formatVolume(part.volumeMm3, language) : t("незамкнутая сетка")}`
                : t("Деталь не загружена")}
            </span>
            <input
              data-part-input
              type="file"
              accept=".stl,model/stl"
              className="w-full text-dim"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  if (!scene.current) throw new Error("Просмотрщик недоступен");
                  if (file.size > 50_000_000) throw new Error("STL больше 50 МБ");
                  const result = loadPart(await file.arrayBuffer());
                  try {
                    scene.current.setPart(result.geometry);
                  } catch (err) {
                    result.geometry.dispose();
                    throw err;
                  }
                  setPart({ name: file.name, size: result.size, volumeMm3: result.volumeMm3 });
                  setError("");
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              }}
            />
          </label>
          <label className="flex cursor-pointer flex-col gap-2 border border-line2 p-3 hover:border-acc">
            <span className="lbl">{t("02 · Карты ZIP / lab.material/1")}</span>
            <span data-maps-name className="break-words">
              {maps
                ? `${translateMaterialName(language, maps.id, maps.name)} · ${maps.scaleMm !== null ? `${maps.scaleMm} ${language === "en" ? "mm/tile" : "мм/тайл"}` : "lab.material/1"}${maps.density ? ` · ${maps.density} ${language === "en" ? "kg/m³" : "кг/м³"}` : ""}${maps.ignored.length ? ` · ${language === "en" ? "unused" : "не используются"}: ${maps.ignored.join(", ")}` : ""}${maps.lossCount ? ` · ${language === "en" ? "losses" : "потери"}: ${maps.lossCount}` : ""}`
                : t("Материал не загружен")}
            </span>
            <input
              data-maps-input
              type="file"
              accept=".zip,application/zip,.json,application/json"
              className="w-full text-dim"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const token = ++mapToken.current;
                setBusy(true);
                setError("");
                try {
                  if (!scene.current) throw new Error("Просмотрщик недоступен");
                  const isJson = file.name.toLowerCase().endsWith(".json") || file.type === "application/json";
                  if (isJson) {
                    if (file.size > 500_000) throw new Error("lab.material/1: файл превышает лимит 500 КБ");
                    const text = await file.text();
                    let rawSchema: unknown;
                    try {
                      rawSchema = (JSON.parse(text) as Record<string, unknown>)?.schema;
                    } catch {
                      rawSchema = undefined;
                    }
                    if (rawSchema === "appearance/1") {
                      const app = parseAppearanceJson(text);
                      if (token !== mapToken.current || !scene.current) return;
                      scene.current.setAppearanceJson(app);
                      setMaps({
                        id: app.id,
                        name: app.name,
                        scaleMm: app.scaleMm,
                        density: app.density,
                        ignored: app.mapMeans?.ao !== undefined ? ["mapMeans.ao"] : [],
                      });
                    } else {
                      const res = importLabMaterial(text);
                      if (!res.ok) throw new Error(res.error);
                      if (!res.pkg.appearance)
                        throw new Error("lab.material/1: отсутствует переносимая секция appearance");
                      if (token !== mapToken.current || !scene.current) return;
                      scene.current.setLabAppearance(res.pkg.appearance);
                      setMaps({
                        id: res.pkg.id,
                        name: res.pkg.name,
                        scaleMm: null,
                        density: res.pkg.engineering?.densityKgM3,
                        ignored: [],
                        lossCount: res.losses.length || undefined,
                      });
                    }
                  } else {
                    if (file.size > 100_000_000) throw new Error("ZIP больше 100 МБ");
                    const pkg = await readPreviewMaps(new Uint8Array(await file.arrayBuffer()));
                    if (token !== mapToken.current || !scene.current) return;
                    await scene.current.setMaps(pkg);
                    if (token !== mapToken.current) return;
                    setMaps({
                      id: pkg.appearance.id,
                      name: pkg.appearance.name,
                      scaleMm: pkg.appearance.scaleMm,
                      density: pkg.appearance.density,
                      ignored: [...pkg.ignored, ...pkg.meanWarnings.map((k) => `mapMeans≠${k}`)],
                    });
                  }
                } catch (err) {
                  if (token === mapToken.current) setError(err instanceof Error ? err.message : String(err));
                } finally {
                  if (token === mapToken.current) setBusy(false);
                }
              }}
            />
          </label>
          <div className="flex flex-col gap-1.5 border border-line2 p-3">
            <span className="lbl">{t("03 · Масса детали")}</span>
            <span data-part-mass className="mono break-words text-fg">
              {massLabel}
            </span>
          </div>
          <p className="leading-relaxed text-mute">
            {t(
              "STL считается в миллиметрах, ось Z направлена вверх; масса вычисляется для замкнутой сетки без самопересечений с одним материалом (V × ρ). Box-UV строится по граням; возможны швы и зеркалирование. Используется scaleMm из ZIP, а не tiling. Прозрачность, высота, эффекты и внешний вид могут отличаться от студии.",
            )}
          </p>
          {error && (
            <div role="alert" className="border border-err-line bg-err-bg p-3 text-err-fg">
              {translateDiagnostic(language, error)}
            </div>
          )}
        </aside>
        <main className="relative min-h-[300px] min-w-0 flex-1" data-viewport-state={viewportState}>
          <canvas ref={canvas} className="h-full w-full" aria-label={t("3D просмотр детали")} />
          <div className="pointer-events-none absolute bottom-4 left-4 bg-bg0/85 px-2 py-0.5 text-mute">
            {t("ЛКМ · вращать / колесо · масштаб")}
          </div>
        </main>
      </div>
      <KeymapDialog open={helpOpen} onClose={() => setHelpOpen(false)} handlers={keymapHandlers} />
    </div>
  );
}
