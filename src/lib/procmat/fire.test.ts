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
    g.out({
      baseColor: g.ramp(t, [
        [0, "#000000"],
        [1, "#ffffff"],
      ]),
    });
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
    for (const m of fire)
      expect(
        LIBRARY.some((x) => x.id === m.id),
        m.id,
      ).toBe(true);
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

describe("procmat: искры lab.fx/1", () => {
  it("normalizeSparks: клампы и дефолты, некорректный ввод → null", async () => {
    const { normalizeSparks, SPARKS_MAX, DEFAULT_SPARKS } = await import("./fx");
    expect(normalizeSparks(null)).toBeNull();
    expect(normalizeSparks("x")).toBeNull();
    const n = normalizeSparks({ count: 9999, life: 0.1, colHot: "zzz" })!;
    expect(n.count).toBe(SPARKS_MAX);
    expect(n.life).toBe(0.3);
    expect(n.colHot).toBe(DEFAULT_SPARKS.colHot);
    expect(n.colCool).toBe(DEFAULT_SPARKS.colCool);
  });

  it("buildSparkAttrs: детерминизм по seed, точки на сфере", async () => {
    const { buildSparkAttrs, normalizeSparks } = await import("./fx");
    const s = normalizeSparks({ count: 64, seed: 42 })!;
    const a = buildSparkAttrs(s, 0.5);
    const b = buildSparkAttrs(s, 0.5);
    expect(a.count).toBe(64);
    expect(Array.from(a.origins)).toEqual(Array.from(b.origins));
    expect(Array.from(a.seeds)).toEqual(Array.from(b.seeds));
    for (let i = 0; i < a.origins.length; i += 3) {
      const r = Math.hypot(a.origins[i], a.origins[i + 1], a.origins[i + 2]);
      expect(r).toBeGreaterThan(0.3);
      expect(r).toBeLessThanOrEqual(0.5);
    }
    const c = buildSparkAttrs(normalizeSparks({ count: 64, seed: 43 })!, 0.5);
    expect(Array.from(a.origins)).not.toEqual(Array.from(c.origins));
  });

  it("fire.lava несёт fx sparks; validateGraph пропускает поле fx", async () => {
    const { validateGraph } = await import("./compiler");
    const lava = FIRE.find((m) => m.id === "fire.lava")!;
    expect(lava.fx?.schema).toBe("lab.fx/1");
    expect(lava.fx?.sparks?.count).toBeGreaterThan(0);
    expect(validateGraph(lava)).toEqual([]);
  });
});

describe("procmat: дым lab.fx/1", () => {
  it("normalizeSmoke: клампы и дефолты", async () => {
    const { normalizeSmoke, SMOKE_MAX } = await import("./fx");
    expect(normalizeSmoke(null)).toBeNull();
    const n = normalizeSmoke({ count: 500, life: 99, size: 1 })!;
    expect(n.count).toBe(SMOKE_MAX);
    expect(n.life).toBe(8);
    expect(n.size).toBe(20);
  });

  it("fire.lava несёт и искры, и дым; валидация проходит", async () => {
    const { validateGraph } = await import("./compiler");
    const lava = FIRE.find((m) => m.id === "fire.lava")!;
    expect(lava.fx?.sparks).toBeDefined();
    expect(lava.fx?.smoke?.count).toBeGreaterThan(0);
    expect(validateGraph(lava)).toEqual([]);
  });
});

describe("procmat: рекомендация показа (graph.view)", () => {
  it("огневые материалы несут view {aces, dark, bloom}; валидация проходит", async () => {
    const { validateGraph } = await import("./compiler");
    for (const m of FIRE) {
      expect(m.view?.tone, m.id).toBe("aces");
      expect(m.view?.background, m.id).toBe("dark");
      expect(m.view?.bloom, m.id).toBe(true);
      expect(validateGraph(m)).toEqual([]);
    }
  });
});
