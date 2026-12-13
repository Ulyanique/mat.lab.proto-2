import { useEffect, useRef, useState } from "react";
import { useLanguage, useT } from "@/i18n";
import { LanguageControl, useDocumentLanguage } from "@/i18n/LanguageControl";
import { translateDiagnostic } from "@/i18n/diagnostic";
import { KeymapDialog, KeymapHelpButton, useLabKeymap, type KeymapHandlers } from "@/keymap";
import { LIBRARY } from "@/lib/procmat/library";
import { studioHolder, useStore } from "@/studio/store";
import { ThemeControl } from "@/theme";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { Inspector } from "@/ui/Inspector";
import { Library } from "@/ui/Library";
import { NodeEditor } from "@/ui/NodeEditor";
import { Viewport } from "@/ui/Viewport";

const BUILT_IN_CATEGORIES = new Set([
  ...LIBRARY.map((m) => m.category),
  "Мои",
  "Все",
  "Обмен (LABS)",
  "Покрытия (parts)",
]);

function Header({ onOpenKeymap }: { onOpenKeymap: () => void }) {
  const t = useT();
  const name = useStore((s) => s.graph.name);
  const category = useStore((s) => s.graph.category);
  const graphId = useStore((s) => s.graph.id);
  const meta = `${BUILT_IN_CATEGORIES.has(category) ? t(category) : category} · ${graphId}`;
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const draftRestored = useStore((s) => s.draftRestored);
  const discardDraft = useStore((s) => s.discardDraft);
  const { rename, undo, redo, vary, newSeed, randomMaterial, saveUser, setUi, importText, copyShareLink } =
    useStore.getState();
  const file = useRef<HTMLInputElement>(null);
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 overflow-x-auto border-b border-line bg-bg1 px-3">
      <h1 className="mono m-0 text-[11px] font-semibold tracking-[0.28em]">PROCMAT</h1>
      <LanguageControl />
      <ThemeControl />
      <KeymapHelpButton onOpen={onOpenKeymap} />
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
        aria-label={t("Название материала")}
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
      <a href="./gallery.html" className="text-dim hover:text-fg" title={t("Витрина материалов")}>
        {t("Галерея")}
      </a>
      <a href="./part-viewer.html" className="text-dim hover:text-fg" title={t("Просмотр детали с картами")}>
        {t("Деталь + материал")}
      </a>
      <button
        type="button"
        data-share-link
        onClick={() => void copyShareLink()}
        title={t("Скопировать ссылку на материал")}
      >
        {t("Ссылка")}
      </button>
      <button onClick={saveUser}>{t("В «Мои»")}</button>
      <button onClick={() => file.current?.click()}>{t("Импорт")}</button>
      <button onClick={() => setUi({ rightTab: "export" })}>{t("Экспорт")}</button>
      <input
        ref={file}
        type="file"
        aria-label={t("Импорт .json")}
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
  const language = useLanguage((s) => s.language);
  const notice = useStore((s) => s.notice);
  const [helpOpen, setHelpOpen] = useState(false);
  useDocumentLanguage("PROCMAT — процедурные PBR-материалы", "PROCMAT — procedural PBR materials");

  const keymapHandlers: KeymapHandlers = {
    "view.fit": () => studioHolder.current?.resetCamera(),
    "view.wire": () => {
      const S = useStore.getState();
      S.setView({ wireframe: !S.view.wireframe });
    },
    "view.rotate": () => {
      const S = useStore.getState();
      S.setView({ autoRotate: !S.view.autoRotate });
    },
    "app.search": () => {
      const input = document.querySelector<HTMLInputElement>("[data-lib-search]");
      input?.focus();
      input?.select();
    },
    "app.help": () => setHelpOpen(true),
    "app.close": () => setHelpOpen(false),
    "edit.undo": () => useStore.getState().undo(),
    "edit.redo": () => useStore.getState().redo(),
    "mat.random": () => useStore.getState().randomMaterial(),
    "mat.vary": () => useStore.getState().vary(),
    "mat.graph": () => {
      const S = useStore.getState();
      S.setUi({ graphOpen: !S.graphOpen });
    },
  };

  useLabKeymap(keymapHandlers, { modalOpen: helpOpen });

  useEffect(() => {
    const onNav = () => {
      useStore.getState().applyLocationLink();
    };
    window.addEventListener("hashchange", onNav);
    window.addEventListener("popstate", onNav);
    return () => {
      window.removeEventListener("hashchange", onNav);
      window.removeEventListener("popstate", onNav);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (helpOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName) || t.isContentEditable) return;
      const S = useStore.getState();
      if ((e.key === "Delete" || e.key === "Backspace") && S.selected) {
        e.preventDefault();
        S.removeNode(S.selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [helpOpen]);

  return (
    <ErrorBoundary>
      <div className="flex h-full w-full flex-col">
        <Header onOpenKeymap={() => setHelpOpen(true)} />
        <div className="flex min-h-0 flex-1">
          <Library />
          <main className="flex min-w-0 flex-1 flex-col">
            <Viewport />
            <GraphDock />
          </main>
          <Inspector />
        </div>
        <KeymapDialog open={helpOpen} onClose={() => setHelpOpen(false)} handlers={keymapHandlers} />
        {notice && (
          <div
            data-notice
            aria-live="polite"
            className="mono pointer-events-none fixed bottom-14 left-1/2 -translate-x-1/2 border border-line2 bg-bg1 px-3 py-1.5 text-[11px]"
          >
            {translateDiagnostic(language, notice)}
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
