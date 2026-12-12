import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cli = ["--import", "tsx", "scripts/partsdef-check.mjs"];
describe("partsdef CLI", () => {
  it("checks the real fixture", () => {
    expect(
      execFileSync(process.execPath, [...cli, "packages/partsdef/fixtures/proto4-240260ac.json"], { encoding: "utf8" }),
    ).toMatch(/геометрия.*не проверялись/);
  });
  it("rejects corrupt UTF-8, invalid JSON, and oversized input", () => {
    const dir = mkdtempSync(join(tmpdir(), "partsdef-test-"));
    try {
      for (const contents of [Buffer.from([0xff]), Buffer.from("{"), Buffer.alloc(5_000_001)]) {
        const f = join(dir, "input.json");
        writeFileSync(f, contents);
        const result = spawnSync(process.execPath, [...cli, f], { encoding: "utf8" });
        expect(result.status).toBe(1);
        expect(result.stderr).toMatch(/Ошибка чтения/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
