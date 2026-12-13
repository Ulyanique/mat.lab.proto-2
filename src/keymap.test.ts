import { describe, expect, it } from "vitest";
import { translate } from "./i18n";
import { ALL_KEYMAP_ACTIONS, getActiveKeymapActions, matchKeymapAction } from "./keymap";

const STUDIO_IDS = new Set([
  "view.fit",
  "view.wire",
  "view.rotate",
  "app.search",
  "app.help",
  "app.close",
  "edit.undo",
  "edit.redo",
  "mat.random",
  "mat.vary",
  "mat.graph",
]);

describe("LABS keymap (DECISIONS D-9, UI-40…UI-42, LABS-013)", () => {
  it("сопоставляет физические клавиши в русской раскладке ЙЦУКЕН так же, как в QWERTY", () => {
    expect(matchKeymapAction({ key: "к", code: "KeyR" }, STUDIO_IDS)).toBe("mat.random");
    expect(matchKeymapAction({ key: "м", code: "KeyV" }, STUDIO_IDS)).toBe("mat.vary");
    expect(matchKeymapAction({ key: "п", code: "KeyG" }, STUDIO_IDS)).toBe("mat.graph");
    expect(matchKeymapAction({ key: "а", code: "KeyF" }, STUDIO_IDS)).toBe("view.fit");
    expect(matchKeymapAction({ key: "Home", code: "Home" }, STUDIO_IDS)).toBe("view.fit");
    expect(matchKeymapAction({ key: "ц", code: "KeyW" }, STUDIO_IDS)).toBe("view.wire");
    expect(matchKeymapAction({ key: "е", code: "KeyT" }, STUDIO_IDS)).toBe("view.rotate");
    expect(matchKeymapAction({ key: "я", code: "KeyZ", ctrlKey: true }, STUDIO_IDS)).toBe("edit.undo");
    expect(matchKeymapAction({ key: "н", code: "KeyY", ctrlKey: true }, STUDIO_IDS)).toBe("edit.redo");
    expect(matchKeymapAction({ key: "Я", code: "KeyZ", ctrlKey: true, shiftKey: true }, STUDIO_IDS)).toBe("edit.redo");
  });

  it("проверяет key раньше code для ? и / в обеих раскладках", () => {
    // QWERTY: Shift+Slash -> '?' (не перехватывается code: ["Slash"] у app.search)
    expect(matchKeymapAction({ key: "?", code: "Slash", shiftKey: true }, STUDIO_IDS)).toBe("app.help");
    // ЙЦУКЕН: Shift+Digit7 -> '?'
    expect(matchKeymapAction({ key: "?", code: "Digit7", shiftKey: true }, STUDIO_IDS)).toBe("app.help");
    // QWERTY '/' и ЙЦУКЕН Shift+Backslash '/' + физический Slash '.'
    expect(matchKeymapAction({ key: "/", code: "Slash" }, STUDIO_IDS)).toBe("app.search");
    expect(matchKeymapAction({ key: "/", code: "Backslash", shiftKey: true }, STUDIO_IDS)).toBe("app.search");
    expect(matchKeymapAction({ key: ".", code: "Slash" }, STUDIO_IDS)).toBe("app.search");
  });

  it("игнорирует поля ввода, Alt, автоповтор и при открытой модалке пропускает только Escape", () => {
    expect(matchKeymapAction({ key: "r", code: "KeyR", target: { tagName: "INPUT" } }, STUDIO_IDS)).toBeNull();
    expect(matchKeymapAction({ key: "r", code: "KeyR", target: { isContentEditable: true } }, STUDIO_IDS)).toBeNull();
    expect(matchKeymapAction({ key: "r", code: "KeyR", altKey: true }, STUDIO_IDS)).toBeNull();
    expect(matchKeymapAction({ key: "r", code: "KeyR", repeat: true }, STUDIO_IDS)).toBeNull();
    expect(matchKeymapAction({ key: "R", code: "KeyR", shiftKey: true }, STUDIO_IDS)).toBeNull();

    expect(matchKeymapAction({ key: "r", code: "KeyR" }, STUDIO_IDS, { modalOpen: true })).toBeNull();
    expect(
      matchKeymapAction({ key: "Escape", code: "Escape", target: { tagName: "INPUT" } }, STUDIO_IDS, {
        modalOpen: true,
      }),
    ).toBe("app.close");
  });

  it("диалог справки отдаёт только зарегистрированные обработчики и переводит все подписи на английский", () => {
    const active = getActiveKeymapActions({
      "app.search": () => {},
      "app.help": () => {},
      "app.close": () => {},
    });
    expect(active.map((a) => a.id)).toEqual(["app.search", "app.help", "app.close"]);

    for (const action of ALL_KEYMAP_ACTIONS) {
      const en = translate("en", action.label);
      expect(/[А-Яа-яЁё]/.test(en), `не переведён label ${action.id}: ${action.label}`).toBe(false);
    }
  });
});
