import { useEffect, useRef, useState } from "react";
import { useLanguage, useT } from "@/i18n";
import { LanguageControl, useDocumentLanguage } from "@/i18n/LanguageControl";
import { translateDiagnostic } from "@/i18n/diagnostic";
import { loadPart } from "./geometry";
import { readPreviewMaps } from "./maps";
import { PartScene } from "./scene";

export default function Viewer() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  useDocumentLanguage("LABS — Деталь и материал", "LABS — Part and material");
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<PartScene | null>(null);
  const mapToken = useRef(0);
  const [part, setPart] = useState<{ name: string; size: [number, number, number] } | null>(null);
  const [maps, setMaps] = useState<{ name: string; scaleMm: number; ignored: string[] } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const tokenRef = mapToken;
    try {
      scene.current = new PartScene(canvas.current!);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    return () => {
      tokenRef.current++;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  return (
    <main className="flex h-full flex-col bg-bg0" data-part-viewer>
      <header className="flex h-12 shrink-0 items-center gap-4 overflow-x-auto border-b border-line px-4">
        <a className="mono text-acc" href="./index.html">
          PROCMAT
        </a>
        <span className="text-dim">/</span>
        <strong>{t("Деталь + материал")}</strong>
        <span className="text-mute">{t("эксперимент · И-12")}</span>
        <LanguageControl />
        <div className="flex-1" />
        <a href="./gallery.html" className="text-dim hover:text-fg">
          {t("Галерея")}
        </a>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex w-full shrink-0 flex-col gap-4 overflow-auto border-r border-line bg-bg1 p-5 md:w-80">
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
                ? `${part.name} · ${part.size.map((n) => n.toFixed(1)).join(" × ")} ${language === "en" ? "mm" : "мм"}`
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
                  setPart({ name: file.name, size: result.size });
                  setError("");
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                }
              }}
            />
          </label>
          <label className="flex cursor-pointer flex-col gap-2 border border-line2 p-3 hover:border-acc">
            <span className="lbl">{t("02 · Карты ZIP")}</span>
            <span data-maps-name className="break-words">
              {maps
                ? `${maps.name} · ${maps.scaleMm} ${language === "en" ? "mm/tile" : "мм/тайл"}${maps.ignored.length ? ` · ${language === "en" ? "unused" : "не используются"}: ${maps.ignored.join(", ")}` : ""}`
                : t("Материал не загружен")}
            </span>
            <input
              data-maps-input
              type="file"
              accept=".zip,application/zip"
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
                  if (file.size > 100_000_000) throw new Error("ZIP больше 100 МБ");
                  const pkg = await readPreviewMaps(new Uint8Array(await file.arrayBuffer()));
                  if (token !== mapToken.current || !scene.current) return;
                  await scene.current.setMaps(pkg);
                  if (token !== mapToken.current) return;
                  setMaps({ name: pkg.appearance.name, scaleMm: pkg.appearance.scaleMm, ignored: pkg.ignored });
                } catch (err) {
                  if (token === mapToken.current) setError(err instanceof Error ? err.message : String(err));
                } finally {
                  if (token === mapToken.current) setBusy(false);
                }
              }}
            />
          </label>
          <p className="leading-relaxed text-mute">
            {t(
              "STL считается в миллиметрах, ось Z направлена вверх. Box-UV строится по граням; возможны швы и зеркалирование. Используется scaleMm из ZIP, а не tiling. Прозрачность, высота, эффекты и внешний вид могут отличаться от студии.",
            )}
          </p>
          {error && (
            <div role="alert" className="border border-red-700 p-3 text-red-300">
              {translateDiagnostic(language, error)}
            </div>
          )}
        </aside>
        <div className="relative min-h-[300px] min-w-0 flex-1">
          <canvas ref={canvas} className="h-full w-full" aria-label={t("3D просмотр детали")} />
          <div className="pointer-events-none absolute bottom-4 left-4 text-mute">
            {t("ЛКМ · вращать / колесо · масштаб")}
          </div>
        </div>
      </div>
    </main>
  );
}
