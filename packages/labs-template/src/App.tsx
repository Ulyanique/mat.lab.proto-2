import { useState } from "react";
import { ErrorBoundary } from "./ui/ErrorBoundary";

// Каркас: шапка (id лаборатории, undo/redo), левый каталог, центр, правый инспектор.
// Слои: src/<core>/ (без React/DOM) → src/<render>/ → src/ui/. См. docs/lab-standards.md §2.

function Header() {
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-bg1 px-3">
      <div className="mono text-[11px] font-semibold tracking-[0.28em]">LABS · TEMPLATE</div>
      <div className="h-4 w-px bg-line2" />
      <button className="ghost" title="Отменить (Ctrl+Z)">
        ↶
      </button>
      <button className="ghost" title="Повторить (Ctrl+Shift+Z)">
        ↷
      </button>
      <div className="flex-1" />
      <button>Каталог</button>
      <button className="acc">Экспорт</button>
    </header>
  );
}

function Sidebar() {
  const items = ["объект-1", "объект-2", "объект-3"];
  const [cur, setCur] = useState(items[0]);
  return (
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-line bg-bg1">
      <div className="border-b border-line p-2.5">
        <input type="text" className="w-full" placeholder="Поиск…" />
      </div>
      <div className="flex-1 overflow-y-auto">
        {items.map((it) => (
          <div
            key={it}
            data-library-item={it}
            onClick={() => setCur(it)}
            className={`cursor-pointer border-b border-line px-2.5 py-1.5 hover:bg-bg2 ${cur === it ? "bg-bg3 shadow-[inset_2px_0_0_var(--color-acc)]" : ""}`}
          >
            {it}
          </div>
        ))}
      </div>
    </aside>
  );
}

function Inspector() {
  return (
    <aside className="flex w-[324px] shrink-0 flex-col border-l border-line bg-bg1">
      <div className="lbl border-b border-line px-3 py-2.5">Инспектор</div>
      <div className="flex flex-col gap-1.5 border-b border-line px-3 py-2.5">
        <div className="flex min-h-[22px] items-center gap-2">
          <span className="w-[112px] shrink-0 text-dim">Параметр</span>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <input type="range" className="slim" min={0} max={1} step={0.01} defaultValue={0.5} />
          </div>
        </div>
      </div>
    </aside>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <div className="flex h-full flex-col">
        <Header />
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <main className="min-w-0 flex-1 bg-bg0">{/* Вьюпорт лаборатории (three.js / логика домена) */}</main>
          <Inspector />
        </div>
      </div>
    </ErrorBoundary>
  );
}
