import { useEffect, useRef } from "react";
import { useLanguage, useT } from "@/i18n";
import { useStore } from "@/studio/store";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { Inspector } from "@/ui/Inspector";
import { Library } from "@/ui/Library";
import { NodeEditor } from "@/ui/NodeEditor";
import { Viewport } from "@/ui/Viewport";

function Header() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const setLanguage = useLanguage((s) => s.setLanguage);
  const name = useStore((s) => s.graph.name);
  const meta = useStore((s) => `${s.graph.category} · ${s.graph.id}`);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const draftRestored = useStore((s) => s.draftRestored);
  const discardDraft = useStore((s) => s.discardDraft);
  const { rename, undo, redo, vary, newSeed, randomMaterial, saveUser, setUi, importText } = useStore.getState();
  const file = useRef<HTMLInputElement>(null);
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 overflow-x-auto border-b border-line bg-bg1 px-3">
      <div className="mono text-[11px] font-semibold tracking-[0.28em]">PROCMAT</div>
      <select
        data-language
        aria-label="Language / Язык"
        aria-describedby="language-scope"
        value={language}
        onChange={(e) => setLanguage(e.target.value === "en" ? "en" : "ru")}
      >
        <option value="ru">RU</option>
        <option value="en">EN · partial</option>
      </select>
      <span id="language-scope" className="sr-only">
        English is partial: material names, some errors, gallery and part viewer remain in Russian. Английский перевод
        пока неполный.
      </span>
      {draftRestored && (
        <button
          className="ghost !h-6 !text-[10px] !text-acc"
          onClick={discardDraft}
          title={t(
            "При прошлом сеансе сессия была сохранена. Нажмите, чтобы вернуться к материалу библиотеки и стереть черновик",
          )}
        >
          {t("↺ черновик")}
        </button>
      )}
      <div className="h-4 w-px bg-line2" />
      <div className="flex">
        <button
          className="ghost"
          disabled={!canUndo}
          onClick={undo}
          title={t("Отменить (Ctrl+Z)")}
          aria-label={t("Отменить (Ctrl+Z)")}
        >
          ↶
        </button>
        <button
          className="ghost"
          disabled={!canRedo}
          onClick={redo}
          title={t("Повторить (Ctrl+Shift+Z)")}
          aria-label={t("Повторить (Ctrl+Shift+Z)")}
        >
          ↷
        </button>
      </div>
      <input
        type="text"
        className="w-56 !border-transparent !bg-transparent text-[13px] hover:!border-line2 focus:!border-mute"
        value={name}
        onChange={(e) => rename(e.target.value)}
      />
      <span className="lbl hidden truncate !text-mute xl:block">{meta}</span>
      <div className="flex-1" />
      <button onClick={newSeed} title={t("Перебросить все seed (R — случайный материал, V — вариация)")}>
        {t("Новый seed")}
      </button>
      <button onClick={vary} title="V">
        {t("Вариация")}
      </button>
      <button className="acc" onClick={randomMaterial} title="R">
        {t("Случайный материал")}
      </button>
      <div className="h-4 w-px bg-line2" />
      <a href="/gallery.html" className="text-dim hover:text-fg" title={t("Витрина материалов")}>
        {t("Галерея")}
      </a>
      <a href="./part-viewer.html" className="text-dim hover:text-fg" title={t("Просмотр детали с картами")}>
        {t("Деталь + материал")}
      </a>
      <button onClick={saveUser}>{t("В «Мои»")}</button>
      <button onClick={() => file.current?.click()}>{t("Импорт")}</button>
      <button onClick={() => setUi({ rightTab: "export" })}>{t("Экспорт")}</button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) importText(await f.text());
          e.target.value = "";
        }}
      />
    </header>
  );
}

function GraphDock() {
  const t = useT();
  const language = useLanguage((s) => s.language);
  const open = useStore((s) => s.graphOpen);
  const height = useStore((s) => s.graphHeight);
  const count = useStore((s) => s.graph.nodes.length);
  const setUi = useStore((s) => s.setUi);
  const drag = (e: React.PointerEvent) => {
    e.preventDefault();
    const y0 = e.clientY,
      h0 = height;
    const move = (ev: PointerEvent) =>
      setUi({ graphHeight: Math.min(window.innerHeight * 0.8, Math.max(120, h0 + y0 - ev.clientY)) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="shrink-0 border-t border-line bg-bg1" style={{ height: open ? height : 26 }}>
      {open && <div className="h-[3px] cursor-row-resize bg-line hover:bg-mute" onPointerDown={drag} />}
      <div className="flex h-[23px] items-center gap-3 border-b border-line px-2.5">
        <span className="lbl">{t("Граф материала")}</span>
        <span className="mono text-[10px] text-mute">
          {count} {language === "en" ? (count === 1 ? "node" : "nodes") : "узлов"}
        </span>
        <div className="flex-1" />
        <button className="ghost !h-[18px]" onClick={() => setUi({ graphOpen: !open })} title="G">
          {t(open ? "свернуть ▾" : "развернуть ▴")}
        </button>
      </div>
      {open && (
        <div className="relative" style={{ height: height - 26 }}>
          <NodeEditor />
        </div>
      )}
    </div>
  );
}

export default function App() {
  const notice = useStore((s) => s.notice);
  const language = useLanguage((s) => s.language);
  useEffect(() => {
    document.documentElement.lang = language;
    document.title = language === "en" ? "PROCMAT — procedural PBR materials" : "PROCMAT — процедурные PBR-материалы";
  }, [language]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      const S = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (!mod && /^(BUTTON|A)$/.test(t.tagName)) return;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) S.redo();
        else S.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        S.redo();
      } else if (!mod && (e.key === "Delete" || e.key === "Backspace") && S.selected) {
        e.preventDefault();
        S.removeNode(S.selected);
      } else if (!mod && e.key.toLowerCase() === "r") S.randomMaterial();
      else if (!mod && e.key.toLowerCase() === "v") S.vary();
      else if (!mod && e.key.toLowerCase() === "g") S.setUi({ graphOpen: !S.graphOpen });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <ErrorBoundary>
      <div className="flex h-full w-full flex-col">
        <Header />
        <div className="flex min-h-0 flex-1">
          <Library />
          <main className="flex min-w-0 flex-1 flex-col">
            <Viewport />
            <GraphDock />
          </main>
          <Inspector />
        </div>
        {notice && (
          <div className="mono pointer-events-none fixed bottom-14 left-1/2 -translate-x-1/2 border border-line2 bg-bg1 px-3 py-1.5 text-[11px]">
            {notice}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
