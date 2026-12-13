import { describe, expect, it } from "vitest";
import { compileGraph, graphSignature, validateGraph } from "./compiler";
import { LIBRARY } from "./library";
import type { MaterialGraph } from "./types";

const minimal = (): MaterialGraph => ({
  schema: "procmat/1",
  id: "test.minimal",
  name: "Тест",
  category: "Тест",
  nodes: [
    { id: "n1", type: "noise.fbm", params: { scaleX: 4, scaleY: 4, seed: 1 } },
    { id: "out", type: "output", in: { baseColor: "n1" } },
  ],
});

describe("validateGraph", () => {
  it("принимает минимальный корректный граф", () => {
    expect(validateGraph(minimal())).toEqual([]);
  });

  it("все материалы библиотеки валидны", () => {
    expect(LIBRARY.length).toBeGreaterThan(50);
    for (const m of LIBRARY) {
      expect(validateGraph(m), m.id).toEqual([]);
    }
  });

  it("детектирует цикл", () => {
    const g: MaterialGraph = {
      schema: "procmat/1",
      id: "t",
      name: "t",
      category: "t",
      nodes: [
        { id: "a", type: "math.invert", in: { in: "b" } },
        { id: "b", type: "math.invert", in: { in: "a" } },
        { id: "out", type: "output", in: { baseColor: "a" } },
      ],
    };
    expect(validateGraph(g).some((e) => e.includes("Цикл"))).toBe(true);
  });

  it("детектирует связь на самого себя", () => {
    const g = minimal();
    g.nodes[0].in = { uv: "n1" };
    expect(validateGraph(g).some((e) => e.includes("самого себя"))).toBe(true);
  });

  it("детектирует неизвестный тип и отсутствующий output", () => {
    const g = minimal();
    g.nodes[0].type = "nope.unknown";
    expect(validateGraph(g).some((e) => e.includes("Неизвестный тип"))).toBe(true);
    const g2 = minimal();
    g2.nodes = g2.nodes.filter((n) => n.type !== "output");
    expect(validateGraph(g2).some((e) => e.includes("output"))).toBe(true);
  });

  it("детектирует выход за диапазон и неверный цвет", () => {
    const g = minimal();
    g.nodes[0].params = { scaleX: 99999, scaleY: 4 };
    expect(validateGraph(g).some((e) => e.includes("максимума"))).toBe(true);
    const g2: MaterialGraph = {
      schema: "procmat/1",
      id: "t",
      name: "t",
      category: "t",
      nodes: [{ id: "out", type: "output", params: { attenuationColor: "red" } }],
    };
    expect(validateGraph(g2).some((e) => e.includes("hex-цвет"))).toBe(true);
  });

  it("детектирует дубликат id и битую связь", () => {
    const g = minimal();
    g.nodes.push({ id: "n1", type: "math.invert" });
    expect(validateGraph(g).some((e) => e.includes("Дубликат"))).toBe(true);
    const g2 = minimal();
    g2.nodes[1].in = { baseColor: "ghost" };
    expect(validateGraph(g2).some((e) => e.includes("не найден"))).toBe(true);
  });
});

describe("compileGraph / graphSignature", () => {
  it("компилирует все материалы библиотеки без исключений", () => {
    for (const m of LIBRARY) {
      const p = compileGraph(m);
      expect(p.fragment).toContain("void main()");
      expect(p.bindings.length).toBeGreaterThan(0);
    }
  });

  it("сигнатура стабильна при смене параметра и меняется при смене топологии", () => {
    const g = minimal();
    const s0 = graphSignature(g);
    const g2 = JSON.parse(JSON.stringify(g)) as MaterialGraph;
    g2.nodes[0].params!.seed = 42;
    expect(graphSignature(g2)).toBe(s0);
    const g3 = JSON.parse(JSON.stringify(g)) as MaterialGraph;
    g3.nodes.push({ id: "n2", type: "math.invert", in: { in: "n1" } });
    expect(graphSignature(g3)).not.toBe(s0);
  });

  it("бросает исключение без output", () => {
    const g = minimal();
    g.nodes = g.nodes.filter((n) => n.type !== "output");
    expect(() => compileGraph(g)).toThrow("output");
  });
});
