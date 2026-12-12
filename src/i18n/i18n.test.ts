import { describe, expect, it } from "vitest";
import { CATEGORIES as GALLERY_CATEGORIES, ENTRIES as GALLERY_ENTRIES } from "../gallery/data";
import { validateGraph } from "../lib/procmat/compiler";
import { LIBRARY } from "../lib/procmat/library";
import { CATEGORIES, NODE_LIST } from "../lib/procmat/nodes";
import type { MaterialGraph } from "../lib/procmat/types";
import { translateDiagnostic } from "./diagnostic";
import { translate } from "./index";
import { PRESET_RU_EN, translateMaterialName, translateVariantName } from "./presets";

const cyrillic = /[А-Яа-яЁё]/;

describe("studio translation catalog", () => {
  it("covers all built-in node labels, sockets, groups, descriptions and categories in English", () => {
    const entries: string[] = [
      ...CATEGORIES,
      ...GALLERY_CATEGORIES,
      ...LIBRARY.map((g) => g.category),
      "Генерация",
      "Интенсивность",
      "ID / тип",
      "Инспектор",
      "Название материала",
      "3D предпросмотр материала",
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

  it("covers all 103 built-in materials (83 procmat + 20 parts coatings) and all built-in variants without mutating user names", () => {
    for (const entry of GALLERY_ENTRIES) {
      expect(PRESET_RU_EN[entry.id]?.[0], `preset RU mismatch for ${entry.id}`).toBe(entry.name);
      const en = translateMaterialName("en", entry.id, entry.name);
      expect(en.length).toBeGreaterThan(0);
      expect(cyrillic.test(en), `untranslated preset ${entry.id}: ${en}`).toBe(false);
      expect(translateMaterialName("ru", entry.id, entry.name)).toBe(entry.name);
    }
    for (const mat of LIBRARY) {
      for (const variant of mat.variants ?? []) {
        const en = translateVariantName("en", mat.id, variant.name);
        expect(cyrillic.test(en), `untranslated variant ${mat.id} / ${variant.name}: ${en}`).toBe(false);
        expect(translateVariantName("ru", mat.id, variant.name)).toBe(variant.name);
      }
    }
    // Custom user names and renamed presets stay untouched
    expect(translateMaterialName("en", "user.custom", "Дуб")).toBe("Дуб");
    expect(translateMaterialName("en", "wood.oak", "Мой дуб")).toBe("Мой дуб");
    expect(translateMaterialName("en", "i18n-test", "Название пользователя")).toBe("Название пользователя");
    expect(translateVariantName("en", "user.custom", "Светлый дуб")).toBe("Светлый дуб");
    expect(translateVariantName("en", "wood.oak", "Пользовательский вариант")).toBe("Пользовательский вариант");
  });

  it("translates all graph validation, JSON import, viewer and package diagnostics while preserving unknown messages", () => {
    const validationErrors = [
      ...validateGraph({ schema: "bad" as "procmat/1", id: "x", name: "x", category: "Мои", nodes: [] }),
      ...validateGraph({ schema: "procmat/1", id: "x", name: "x", category: "Мои", nodes: null as unknown as [] }),
      ...validateGraph({
        schema: "procmat/1",
        id: "x",
        name: "x",
        category: "Мои",
        nodes: Array.from({ length: 501 }, (_, i) => ({
          id: i === 0 ? "out" : `n${i}`,
          type: i === 0 ? "output" : "input.value",
        })),
      }),
      ...validateGraph({
        schema: "procmat/1",
        id: "x",
        name: "x",
        category: "Мои",
        nodes: [
          { id: "", type: "input.value" },
          { id: "a.b", type: "input.value" },
          { id: "dup", type: "input.value" },
          { id: "dup", type: "unknown.node" },
        ],
      }),
      ...validateGraph({
        schema: "procmat/1",
        id: "x",
        name: "x",
        category: "Мои",
        nodes: [
          {
            id: "v",
            type: "input.value",
            in: { missing: "v", bad: "" },
            params: { unknownParam: 1, value: "nan" },
          },
          { id: "m", type: "math.op", in: { a: "m.out", b: "missingNode", extra: "out" }, params: { op: "nope" } },
          { id: "c", type: "color.ramp", in: { t: "v.noSuchOut" }, params: { stops: [{ p: 0, c: "#000000" }] } },
          {
            id: "c2",
            type: "color.ramp",
            params: {
              stops: [
                { p: 0, c: "bad" },
                { p: 2, c: "#ffffff" },
              ],
            },
          },
          { id: "cl", type: "math.clamp", params: { lo: -999, hi: 999, clamp01: "yes" } },
          { id: "out", type: "output", params: { baseColor: "not-hex", doubleSided: "no" } },
        ],
      } as unknown as MaterialGraph),
      ...validateGraph({
        schema: "procmat/1",
        id: "x",
        name: "x",
        category: "Мои",
        nodes: [
          { id: "a", type: "math.op", in: { a: "b" } },
          { id: "b", type: "math.op", in: { a: "a" } },
          { id: "out", type: "output", in: { roughness: "a" } },
        ],
      }),
    ];
    expect(validationErrors.length).toBeGreaterThanOrEqual(20);
    for (const err of validationErrors) {
      const en = translateDiagnostic("en", err);
      expect(cyrillic.test(en), `untranslated validation error: ${err} -> ${en}`).toBe(false);
      const wrapped = translateDiagnostic("en", `Ошибка импорта: ${err}`);
      expect(wrapped.startsWith("Import failed: ")).toBe(true);
      expect(cyrillic.test(wrapped), `untranslated import error: ${wrapped}`).toBe(false);
    }

    const storeAndViewerSamples: [string, string][] = [
      ["STL больше 50 МБ", "STL exceeds 50 MB"],
      ["Карта roughness: нужен PNG", "Map roughness: PNG required"],
      ["Карта ao: размер PNG больше 4096×4096", "Map ao: PNG dimensions exceed 4096×4096"],
      ["Некорректное поле iridescenceThickness", "Invalid field iridescenceThickness"],
      ["Неописанный файл: maps/extra.png", "Undeclared file: maps/extra.png"],
      ["Сохранено в «Мои»", "Saved to My materials"],
      ["Материал загружен", "Material loaded"],
      ["Импортировано материалов: 4", "Imported materials: 4"],
      [
        "Ошибка импорта: Слишком много материалов в файле: 205 (лимит 200)",
        "Import failed: Too many materials in file: 205 (limit 200)",
      ],
      ["Ошибка импорта: Дубликат id в файле: wood.oak", "Import failed: Duplicate id in file: wood.oak"],
      ["Ошибка импорта: Файл слишком большой (лимит 5 МБ)", "Import failed: File is too large (limit 5 MB)"],
      ["Ошибка импорта: Не найден материал схемы procmat/1", "Import failed: No procmat/1 material found"],
      [
        "WebGL2 недоступен в этом браузере: context creation failed",
        "WebGL2 is unavailable in this browser: context creation failed",
      ],
      ["Материал lab.material/1 загружен", "lab.material/1 material loaded"],
      ["Материал lab.material/1 загружен (потери: 2)", "lab.material/1 material loaded (losses: 2)"],
      [
        "Ошибка импорта: lab.material/1: плотность в engineering и native.document различается",
        "Import failed: lab.material/1: engineering and native.document density differ",
      ],
      [
        "Ошибка импорта: lab.material/1: некорректный граф procmat/1 (Нужен ровно один узел output (найдено 0))",
        "Import failed: lab.material/1: invalid procmat/1 graph (Exactly one output node is required (found 0))",
      ],
    ];
    for (const [ru, en] of storeAndViewerSamples) {
      expect(translateDiagnostic("en", ru)).toBe(en);
      expect(translateDiagnostic("ru", ru)).toBe(ru);
    }
    expect(translateDiagnostic("en", "Неизвестная ошибка движка")).toBe("Неизвестная ошибка движка");
  });

  it("keeps source in Russian and falls back without modifying unknown text", () => {
    expect(translate("ru", "Значение")).toBe("Значение");
    expect(translate("en", "Значение")).toBe("Value");
    expect(translate("en", "Название пользователя")).toBe("Название пользователя");
    expect(translate("en", "toString")).toBe("toString");
    expect(translate("en", "__proto__")).toBe("__proto__");
  });
});
