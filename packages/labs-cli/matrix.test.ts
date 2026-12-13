import { describe, expect, it } from "vitest";
import { buildMatrixObject, renderMarkdown } from "./src/matrix.js";
import type { RepoFacts } from "./src/matrix.js";

function facts(over: Partial<RepoFacts> = {}): RepoFacts {
  return {
    path: "/x",
    name: "x.lab",
    reachable: true,
    head: "abc1234",
    scripts: {},
    commands: { verify: "verify", dev: null, build: "build", test: null, visual: null, "export:library": null },
    docs: { labs: true, standards: true, standardsVersion: "0.1-draft", labsCopies: 2 },
    packages: ["labs-rng"],
    exchange: { exchange: true, materials: false, converts: ["convert:parts"] },
    ...over,
  };
}

describe("labs-cli: матрица labs.matrix/1", () => {
  it("объект: схема, команды реестра, root и репо", () => {
    const m = buildMatrixObject(facts({ name: "root.lab" }), [facts({ name: "c.lab" })], {
      generatedAt: "2026-12-04T00:00:00.000Z",
    });
    expect(m.schema).toBe("labs.matrix/1");
    expect(m.generatedAt).toBe("2026-12-04T00:00:00.000Z");
    expect(m.root.name).toBe("root.lab");
    expect(m.repos).toHaveLength(1);
    expect(m.commands.map((c) => c.name)).toContain("export:library");
  });

  it("Markdown: заголовок, команды, ✅ и «—», отметка о недостижимом клоне", () => {
    const m = buildMatrixObject(
      facts({ name: "root.lab" }),
      [
        facts({ name: "good.lab", head: "deadbee" }),
        facts({ name: "ghost.lab", reachable: false, head: null, commands: {} }),
      ],
      { generatedAt: "2026-12-04T00:00:00.000Z" },
    );
    const md = renderMarkdown(m);
    expect(md).toContain("# Матрица соответствия LABS (labs.matrix/1)");
    expect(md).toContain("2026-12-04T00:00:00.000Z");
    expect(md).toContain("root.lab");
    expect(md).toContain("✅ `verify`");
    expect(md).toContain("`convert:parts`");
    expect(md).toContain("0.1-draft");
    expect(md).toContain("2 док.");
    expect(md).toContain("| ghost.lab | — |");
    expect(md).toContain("*клон не найден*");
  });
});
