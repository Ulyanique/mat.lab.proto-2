import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { main } from "./src/cli.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

function capture() {
  let out = "";
  let err = "";
  return {
    stdout: { write: (s: string) => ((out += s), undefined) },
    stderr: { write: (s: string) => ((err += s), undefined) },
    get out() {
      return out;
    },
    get err() {
      return err;
    },
  };
}

/** Фейковый «ребёнок» spawn: сразу закрывается с заданным кодом. */
function fakeChild(code: number) {
  return {
    on(ev: "error" | "close", cb: (arg: unknown) => void): void {
      if (ev === "close") queueMicrotask(() => cb(code));
    },
  };
}

/** Фейковый spawn: возвращает «ребёнка» и запоминает вызовы. */
function fakeSpawn(code: number) {
  const calls: Array<{ bin: string; args: string[]; cwd: string }> = [];
  const spawnImpl = (bin: string, args: string[], opts: { cwd: string }) => {
    calls.push({ bin, args, cwd: opts.cwd });
    return fakeChild(code);
  };
  return { spawnImpl, calls };
}

async function tmpRepo(withConfig = true) {
  const dir = await mkdtemp(path.join(tmpdir(), "labs-cli-e2e-"));
  dirs.push(dir);
  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "root.lab", scripts: { verify: "true", build: "true" } }),
  );
  if (withConfig) {
    await writeFile(path.join(dir, "labs.config.json"), JSON.stringify({ clones: ["../no-such"] }));
  }
  return dir;
}

describe("labs-cli: диспетчер", () => {
  it("help/version — 0 и текст", async () => {
    const io = capture();
    expect(await main(["help"], { ...io })).toBe(0);
    expect(io.out).toContain("labs matrix");
    const io2 = capture();
    expect(await main(["version"], { ...io2 })).toBe(0);
    expect(io2.out).toContain("labs.matrix/1");
  });

  it("list печатает резолвнутые команды root", async () => {
    const dir = await tmpRepo(false);
    const io = capture();
    expect(await main(["list"], { cwd: dir, ...io })).toBe(0);
    expect(io.out).toContain("verify           → verify");
    expect(io.out).toContain("dev              → — недоступно");
    expect(io.out).toContain("— недоступно");
  });

  it("run резолвит скрипт и возвращает код ребёнка", async () => {
    const dir = await tmpRepo(false);
    const fake = fakeSpawn(7);
    const io = capture();
    const code = await main(["run", "verify"], { cwd: dir, ...io, spawnImpl: fake.spawnImpl });
    expect(code).toBe(7);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].args).toEqual(["run", "verify"]);
    expect(fake.calls[0].cwd).toBe(dir);
    expect(io.out).toContain("npm run verify");
  });

  it("run без аргумента и без скрипта — код 1 и сообщение", async () => {
    const dir = await tmpRepo(false);
    const io = capture();
    expect(await main(["run"], { cwd: dir, ...io })).toBe(1);
    expect(io.err).toContain("укажите команду");
    const io2 = capture();
    expect(await main(["run", "visual"], { cwd: dir, ...io2 })).toBe(1);
    expect(io2.err).toContain("недоступна");
  });

  it("неизвестная команда и неизвестный флаг — код 1", async () => {
    const io = capture();
    expect(await main(["frobnicate"], { ...io })).toBe(1);
    expect(io.err).toContain("неизвестная команда");
    const io2 = capture();
    expect(await main(["list", "--wat"], { ...io2 })).toBe(1);
    expect(io2.err).toContain("неизвестный флаг");
  });

  it("matrix --json: схема labs.matrix/1, недостижимый клон помечен; stderr-подсказка", async () => {
    const dir = await tmpRepo(true);
    const io = capture();
    const code = await main(["matrix", "--json"], {
      cwd: dir,
      ...io,
      now: () => "2026-12-04T10:00:00.000Z",
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(io.out);
    expect(parsed.schema).toBe("labs.matrix/1");
    expect(parsed.generatedAt).toBe("2026-12-04T10:00:00.000Z");
    expect(parsed.root.name).toBe("root.lab");
    expect(parsed.repos).toHaveLength(1);
    expect(parsed.repos[0].reachable).toBe(false);
    expect(io.err).toContain("не найден");
  });

  it("matrix --out пишет Markdown-файл", async () => {
    const dir = await tmpRepo(true);
    const out = path.join(dir, "matrix.md");
    const io = capture();
    expect(await main(["matrix", "--out", out], { cwd: dir, ...io })).toBe(0);
    const content = await readFile(out, "utf8");
    expect(content).toContain("# Матрица соответствия LABS");
    expect(content).toContain("root.lab");
  });

  it("matrix с битым конфигом — код 1", async () => {
    const dir = await tmpRepo(false);
    await writeFile(path.join(dir, "labs.config.json"), "{ broken");
    const io = capture();
    expect(await main(["matrix"], { cwd: dir, ...io })).toBe(1);
    expect(io.err).toContain("некорректный JSON");
  });
});
