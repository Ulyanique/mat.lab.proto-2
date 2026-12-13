import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "./src/config.js";

const dirs: string[] = [];
async function tmpRoot() {
  const dir = await mkdtemp(path.join(tmpdir(), "labs-cli-config-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe("labs-cli: конфигурация клонов", () => {
  it("без файлов конфига — пустой список, без источников", async () => {
    const root = await tmpRoot();
    const cfg = await loadConfig(root);
    expect(cfg.clones).toEqual([]);
    expect(cfg.sources).toEqual([]);
  });

  it("база: относительные пути нормализуются к абсолютным", async () => {
    const root = await tmpRoot();
    await writeFile(path.join(root, "labs.config.json"), JSON.stringify({ clones: ["../a", "b"] }));
    const cfg = await loadConfig(root);
    expect(cfg.clones).toEqual([
      { path: path.resolve(root, "../a"), label: null },
      { path: path.resolve(root, "b"), label: null },
    ]);
    expect(cfg.sources).toEqual(["labs.config.json"]);
  });

  it("local заменяет clones базы целиком", async () => {
    const root = await tmpRoot();
    await writeFile(path.join(root, "labs.config.json"), JSON.stringify({ clones: ["../a"] }));
    await writeFile(path.join(root, "labs.config.local.json"), JSON.stringify({ clones: ["/tmp/x"] }));
    const cfg = await loadConfig(root);
    expect(cfg.clones).toEqual([{ path: "/tmp/x", label: null }]);
    expect(cfg.sources).toEqual(["labs.config.json", "labs.config.local.json"]);
  });

  it("дубликаты и сам root исключаются", async () => {
    const root = await tmpRoot();
    await writeFile(path.join(root, "labs.config.json"), JSON.stringify({ clones: ["../a", "../a", "."] }));
    const cfg = await loadConfig(root);
    expect(cfg.clones).toEqual([{ path: path.resolve(root, "../a"), label: null }]);
  });

  it("объект {path, name} задаёт метку; невалидный name — ошибка", async () => {
    const root = await tmpRoot();
    await writeFile(
      path.join(root, "labs.config.json"),
      JSON.stringify({ clones: [{ path: "../a", name: "mat.lab.proto-1" }] }),
    );
    const cfg = await loadConfig(root);
    expect(cfg.clones).toEqual([{ path: path.resolve(root, "../a"), label: "mat.lab.proto-1" }]);
    await writeFile(
      path.join(root, "labs.config.json"),
      JSON.stringify({ clones: [{ path: "../a", name: "" }] }),
    );
    await expect(loadConfig(root)).rejects.toThrow(/непустой строкой/);
    await writeFile(
      path.join(root, "labs.config.json"),
      JSON.stringify({ clones: [{ wrong: true }] }),
    );
    await expect(loadConfig(root)).rejects.toThrow(/\{path, name\}/);
  });

  it("некорректный JSON — понятная ошибка", async () => {
    const root = await tmpRoot();
    await writeFile(path.join(root, "labs.config.json"), "{ oops");
    await expect(loadConfig(root)).rejects.toThrow(/labs\.config\.json.*некорректный JSON/s);
  });

  it("clones не массив — ошибка; пустая строка — ошибка", async () => {
    const root = await tmpRoot();
    await writeFile(path.join(root, "labs.config.json"), JSON.stringify({ clones: "x" }));
    await expect(loadConfig(root)).rejects.toThrow(/массивом/);
    await writeFile(path.join(root, "labs.config.json"), JSON.stringify({ clones: [""] }));
    await expect(loadConfig(root)).rejects.toThrow(/непустыми строками/);
  });
});
