import { describe, expect, it } from "vitest";
import { addNode, autoLayout, cloneGraph, connect, disconnect, removeNode, setParam, wouldCycle } from "./graph";
import { LIBRARY } from "./library";
import type { MaterialGraph } from "./types";

const base = (): MaterialGraph => JSON.parse(JSON.stringify(LIBRARY[0])) as MaterialGraph;

describe("редактирование графа", () => {
  it("setParam не мутирует исходник", () => {
    const g = base();
    const before = JSON.stringify(g);
    const g2 = setParam(g, g.nodes[0].id, "seed", 123);
    expect(JSON.stringify(g)).toBe(before);
    expect(g2.nodes[0].params?.seed).toBe(123);
  });

  it("connect запрещает цикл", () => {
    const g: MaterialGraph = {
      schema: "procmat/1",
      id: "t",
      name: "t",
      category: "t",
      nodes: [
        { id: "a", type: "math.invert" },
        { id: "b", type: "math.invert" },
        { id: "out", type: "output" },
      ],
    };
    expect(wouldCycle(g, "a", "b")).toBe(false);
    const g1 = connect(g, "a", "value", "b", "in");
    expect(g1.nodes.find((n) => n.id === "b")?.in?.in).toBe("a.value");
    // b -> a теперь создало бы цикл a -> b -> a
    expect(wouldCycle(g1, "b", "a")).toBe(true);
    const g2 = connect(g1, "b", "value", "a", "in");
    expect(g2).toBe(g1); // connect вернул исходник без изменений
  });

  it("disconnect и removeNode чистят связи", () => {
    const g = base();
    const linked = g.nodes.find((n) => n.in && Object.keys(n.in).length > 0);
    expect(linked).toBeTruthy();
    const key = Object.keys(linked!.in!)[0];
    const g2 = disconnect(g, linked!.id, key);
    expect(g2.nodes.find((n) => n.id === linked!.id)?.in?.[key]).toBeUndefined();
    const victim = g.nodes.find((n) => n.type !== "output")!;
    const g3 = removeNode(g, victim.id);
    expect(g3.nodes.some((n) => n.id === victim.id)).toBe(false);
    for (const n of g3.nodes) {
      for (const l of Object.values(n.in ?? {})) {
        expect(l.split(".")[0]).not.toBe(victim.id);
      }
    }
  });

  it("addNode генерирует уникальный id", () => {
    const g = base();
    const r1 = addNode(g, "math.invert", [0, 0]);
    const r2 = addNode(r1.graph, "math.invert", [0, 0]);
    expect(r1.id).not.toBe(r2.id);
    expect(r2.graph.nodes.some((n) => n.id === r2.id)).toBe(true);
  });

  it("autoLayout расставляет pos всем узлам", () => {
    const g = base();
    for (const n of g.nodes) delete n.pos;
    const laid = autoLayout(g);
    for (const n of laid.nodes) {
      expect(n.pos).toBeTruthy();
      expect(Number.isFinite(n.pos![0]) && Number.isFinite(n.pos![1])).toBe(true);
    }
  });

  it("cloneGraph — глубокая копия", () => {
    const g = base();
    const c = cloneGraph(g);
    c.nodes[0].params = { seed: 999 };
    expect(g.nodes[0].params?.seed).not.toBe(999);
  });
});
