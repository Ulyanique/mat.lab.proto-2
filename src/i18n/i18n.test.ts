import { describe, expect, it } from "vitest";
import { CATEGORIES, NODE_LIST } from "../lib/procmat/nodes";
import { LIBRARY } from "../lib/procmat/library";
import { translate } from "./index";

const cyrillic = /[А-Яа-яЁё]/;
describe("studio translation catalog", () => {
  it("covers all built-in node labels, sockets, groups, descriptions and categories in English", () => {
    const entries: string[] = [
      ...CATEGORIES,
      ...LIBRARY.map((g) => g.category),
      "Генерация",
      "Интенсивность",
      "ID / тип",
    ];
    for (const node of NODE_LIST) {
      entries.push(node.label, node.category);
      if (node.desc) entries.push(node.desc);
      for (const item of [...node.inputs, ...node.outputs, ...node.params]) entries.push(item.label);
      for (const param of node.params) if (param.group) entries.push(param.group);
    }
    const missing = [...new Set(entries.filter((s) => cyrillic.test(s) && translate("en", s) === s))];
    expect(missing).toEqual([]);
  });
  it("keeps source in Russian and falls back without modifying unknown text", () => {
    expect(translate("ru", "Значение")).toBe("Значение");
    expect(translate("en", "Значение")).toBe("Value");
    expect(translate("en", "Название пользователя")).toBe("Название пользователя");
    expect(translate("en", "toString")).toBe("toString");
    expect(translate("en", "__proto__")).toBe("__proto__");
  });
});
