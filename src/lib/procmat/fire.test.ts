import { describe, expect, it } from "vitest";
import { LIBRARY } from "./library";
import { FIRE } from "./library/fire";
import { compileGraph, graphUsesTime, validateGraph } from "./compiler";
import { applyVariant } from "./variation";
import { GraphBuilder } from "./graph";

describe("procmat: узлы анимации (input.time, uv.scroll)", () => {
  it("input.time компилируется в uniform u_time и делает граф анимированным", () => {
    const g = new GraphBuilder("t.min", "Минимум", "Тест");
    const t = g.add("input.time", {}, {}, "time");
    g.out({ baseColor: g.ramp(t, [[0, "#000000"], [1, "#ffffff"]]) });
    expect(validateGraph(g.build())).toEqual([]);
    expect(graphUsesTime(g.build())).toBe(true);
    const prog = compileGraph(g.build());
    expect(prog.fragment).toContain("uniform float u_time;");
    expect(prog.fragment).toContain("= u_time;");
  });

  it("неанимированный граф: graphUsesTime = false", () => {
    const wood = LIBRARY.find((m) => m.id === "wood.oak") ?? LIBRARY[0];
    expect(graphUsesTime(wood)).toBe(false);
  });

  it("uv.scroll: отрицательные скорости валидны (движение вверх), выход за диапазон — ошибка", () => {
    const g = new GraphBuilder("t.scroll", "Прокрутка", "Тест");
    const s = g.add("uv.scroll", { speedX: -0.14, speedY: 0.02 }, { t: 2.5 });
    g.out({ baseColor: g.add("input.color", { color: "#ffffff" }, {}, "c0") });
    expect(validateGraph(g.build())).toEqual([]);
    expect(graphUsesTime(g.build())).toBe(false); // время как значение, не узел

    const bad = new GraphBuilder("t.bad", "Плохо", "Тест");
    bad.add("uv.scroll", { speedX: 3 });
    bad.out({ baseColor: bad.add("input.color", { color: "#ffffff" }, {}, "c1") });
    const errs = validateGraph(bad.build());
    expect(errs.some((e) => e.includes("speedX"))).toBe(true);
    void s;
  });
});

describe("procmat: горящие материалы (LABS-022)", () => {
  const fire = FIRE;

  it("все графы огня корректны и анимированы", () => {
    expect(fire.map((m) => m.id)).toEqual(["fire.lava", "fire.methane", "fire.copper", "fire.potassium"]);
    for (const m of fire) {
      expect(validateGraph(m), m.id).toEqual([]);
      expect(graphUsesTime(m), m.id).toBe(true);
    }
  });

  it("все графы огня компилируются; эмиссия подключена к выходу", () => {
    for (const m of fire) {
      const prog = compileGraph(m);
      expect(prog.fragment).toContain("uniform float u_time;");
      const out = m.nodes.find((n) => n.type === "output");
      expect(out?.in?.emission, m.id).toBeTruthy();
    }
  });

  it("варианты лавы применяются без ошибок валидации", () => {
    const lava = fire.find((m) => m.id === "fire.lava")!;
    expect(lava.variants?.length).toBe(2);
    for (const v of lava.variants!) {
      const g = applyVariant(lava, v);
      expect(validateGraph(g)).toEqual([]);
    }
  });

  it("материалы огня входят в библиотеку и снапшот", () => {
    for (const m of fire) expect(LIBRARY.some((x) => x.id === m.id), m.id).toBe(true);
  });

  it("старые горячие материалы (лавa, угли) тоже анимированы", () => {
    for (const id of ["earth.lava", "earth.embers"]) {
      const m = LIBRARY.find((x) => x.id === id);
      expect(m, id).toBeDefined();
      expect(graphUsesTime(m!), id).toBe(true);
      expect(validateGraph(m!)).toEqual([]);
    }
  });
});
