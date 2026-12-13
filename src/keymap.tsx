/**
 * Общая раскладка клавиш LABS (DECISIONS D-9, UI-40…UI-42, LABS-013).
 *
 * Читает побайтную копию `standards/keymap.json`:
 * - `key` проверяется раньше `code`/`shiftCode` (символ уже учитывает Shift — `?` и `/`);
 * - `code` срабатывает по физической клавише без Shift (QWERTY и ЙЦУКЕН дают один и тот же `event.code`);
 * - `shiftCode` срабатывает по физической клавише с Shift (`Ctrl+Shift+KeyZ`);
 * - `mod: true` требует `Ctrl`/`⌘`, без `mod` `Ctrl`/`⌘` запрещены; `Alt` и `repeat` игнорируются;
 * - ввод в полях (`INPUT`/`TEXTAREA`/`SELECT`/`contenteditable`) игнорируется; при открытой модалке активно только `Escape`.
 * Диалог `?` рендерится из того же реестра обработчиков и показывает только реально работающие действия текущей страницы.
 */
import { useEffect, useRef } from "react";
import rawKeymap from "../standards/keymap.json";
import { useT } from "@/i18n";

export interface KeymapActionSpec {
  id: string;
  label: string;
  code?: string[];
  shiftCode?: string[];
  key?: string[];
  mod?: boolean;
  hint: string;
  scope?: string;
}

export const ALL_KEYMAP_ACTIONS: readonly KeymapActionSpec[] = [
  ...(rawKeymap.actions as KeymapActionSpec[]),
  ...(rawKeymap.domain["mat.lab"] as KeymapActionSpec[]),
  ...(rawKeymap.domain["parts.lab"] as KeymapActionSpec[]),
];

export type KeymapHandlers = Partial<Record<string, () => void>>;

export interface KeyLikeEvent {
  key: string;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target?: unknown;
}

export function isEditableKeyTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  if (el.isContentEditable === true) return true;
  if (typeof el.tagName !== "string") return false;
  const tag = el.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function matchKeymapAction(
  e: KeyLikeEvent,
  activeIds: ReadonlySet<string>,
  opts: { modalOpen?: boolean } = {},
): string | null {
  if (e.defaultPrevented || e.repeat || e.altKey) return null;

  const hasMod = Boolean(e.ctrlKey || e.metaKey);

  if (opts.modalOpen) {
    if (!hasMod && e.key === "Escape" && activeIds.has("app.close")) return "app.close";
    return null;
  }

  if (isEditableKeyTarget(e.target)) return null;

  const candidates = ALL_KEYMAP_ACTIONS.filter((a) => activeIds.has(a.id) && Boolean(a.mod) === hasMod);

  // Проход 1: `key` проверяется раньше `code` (символ уже учитывает Shift)
  for (const a of candidates) {
    if (a.key?.includes(e.key)) return a.id;
  }

  // Проход 2: физический `code` (без Shift) и `shiftCode` (с Shift)
  for (const a of candidates) {
    if (!e.shiftKey && a.code?.includes(e.code)) return a.id;
    if (e.shiftKey && a.shiftCode?.includes(e.code)) return a.id;
  }

  return null;
}

export function getActiveKeymapActions(handlers: KeymapHandlers): KeymapActionSpec[] {
  return ALL_KEYMAP_ACTIONS.filter((a) => typeof handlers[a.id] === "function");
}

export function useLabKeymap(handlers: KeymapHandlers, opts: { modalOpen?: boolean } = {}): void {
  const handlersRef = useRef(handlers);
  const modalRef = useRef(Boolean(opts.modalOpen));
  handlersRef.current = handlers;
  modalRef.current = Boolean(opts.modalOpen);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const current = handlersRef.current;
      const activeIds = new Set(Object.keys(current).filter((k) => typeof current[k] === "function"));
      const matched = matchKeymapAction(e, activeIds, { modalOpen: modalRef.current });
      if (!matched) return;
      const fn = current[matched];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}

export function KeymapHelpButton({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const label = t("Справка по клавишам");
  return (
    <button
      type="button"
      data-keymap-help
      className="ghost mono px-2 text-dim hover:text-fg"
      onClick={onOpen}
      title={`${label} (?)`}
      aria-label={label}
    >
      ?
    </button>
  );
}

export function KeymapDialog({
  open,
  onClose,
  handlers,
}: {
  open: boolean;
  onClose: () => void;
  handlers: KeymapHandlers;
}) {
  const t = useT();
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    return () => {
      openerRef.current?.focus();
    };
  }, [open]);

  if (!open) return null;
  const actions = getActiveKeymapActions(handlers);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keymap-dialog-title"
        data-keymap-dialog
        className="flex max-h-[85vh] w-full max-w-[460px] flex-col border border-line2 bg-bg1 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 id="keymap-dialog-title" className="m-0 text-sm font-semibold">
            {t("Справка по клавишам")}
          </h2>
          <button ref={closeBtnRef} type="button" data-keymap-close onClick={onClose}>
            {t("Закрыть")}
          </button>
        </div>
        <div className="flex flex-col gap-1.5 overflow-y-auto px-4 py-3">
          {actions.map((action) => (
            <div
              key={action.id}
              data-keymap-row={action.id}
              className="flex items-center justify-between gap-4 border-b border-line/60 py-1.5 last:border-b-0"
            >
              <span className="text-fg">{t(action.label)}</span>
              <kbd className="mono shrink-0 border border-line2 bg-bg2 px-2 py-0.5 text-[11px] text-fg">
                {action.hint}
              </kbd>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-4 py-2 text-[11px] text-dim">
          {t("Клавиши работают независимо от раскладки (QWERTY / ЙЦУКЕН).")}
        </div>
      </div>
    </div>
  );
}
