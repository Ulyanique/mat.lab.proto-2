import { describe, expect, it } from "vitest";
import { UNIFIED_COMMANDS, resolveScript } from "./src/commands.js";

describe("labs-cli: команды", () => {
  it("реестр содержит команды roadmap И-3", () => {
    const names = UNIFIED_COMMANDS.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["verify", "dev", "build", "test", "visual", "export:library"]));
  });

  it("у каждой команды есть описание и непустой список кандидатов", () => {
    for (const c of UNIFIED_COMMANDS) {
      expect(c.scripts.length).toBeGreaterThan(0);
      expect(c.description).toBeTruthy();
    }
  });

  it("точное совпадение скрипта", () => {
    expect(resolveScript("build", { build: "vite build" })).toBe("build");
  });

  it("алиас: test:unit в проектах proto-1", () => {
    expect(resolveScript("test", { "test:unit": "vitest run" })).toBe("test:unit");
  });

  it("алиас: test:visual для visual в proto-1", () => {
    expect(resolveScript("visual", { "test:visual": "node scripts/visual.mjs" })).toBe("test:visual");
  });

  it("приоритет кандидатов: первый существующий", () => {
    expect(resolveScript("test", { test: "vitest", "test:unit": "x" })).toBe("test");
  });

  it("нет скрипта → null; неизвестная команда → null", () => {
    expect(resolveScript("visual", { build: "vite build" })).toBeNull();
    expect(resolveScript("unknown", { build: "vite build" })).toBeNull();
    expect(resolveScript("dev", undefined)).toBeNull();
  });
});
