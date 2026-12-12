import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectStandardVersion, inspectRepo } from "./src/inspect.js";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

async function makeRepo(overrides: Record<string, string> = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "labs-cli-inspect-"));
  dirs.push(dir);
  await mkdir(path.join(dir, "docs", "labs"), { recursive: true });
  await mkdir(path.join(dir, "packages", "labs-rng"), { recursive: true });
  await mkdir(path.join(dir, "exchange"), { recursive: true });
  await mkdir(path.join(dir, "materials"), { recursive: true });
  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "demo.lab",
      scripts: {
        dev: "vite",
        test: "vitest run",
        "test:visual": "node visual.mjs",
        "convert:parts": "tsx c.mjs",
        ...overrides,
      },
    }),
  );
  await writeFile(path.join(dir, "docs", "labs.md"), "# устав\n");
  await writeFile(
    path.join(dir, "docs", "lab-standards.md"),
    "# LABS Standards\n\n**Версия:** 0.1-draft · **Дата:** 2026-12-04\n",
  );
  await writeFile(path.join(dir, "docs", "labs", "README.md"), "—\n");
  await writeFile(path.join(dir, "docs", "labs", "PRACTICES.md"), "—\n");
  await writeFile(path.join(dir, "docs", "labs", "SYNC.md"), "—\n");
  await writeFile(path.join(dir, "packages", "labs-rng", "README.md"), "—\n");
  return dir;
}

describe("labs-cli: сбор фактов о репозитории", () => {
  it("полный набор фактов фикстурного репо", async () => {
    const dir = await makeRepo();
    const f = await inspectRepo(dir);
    expect(f.reachable).toBe(true);
    expect(f.name).toBe("demo.lab");
    expect(f.head).toBeNull(); // tmp-каталог — не git
    expect(f.commands.verify).toBeNull();
    expect(f.commands.dev).toBe("dev");
    expect(f.commands.test).toBe("test");
    expect(f.commands.visual).toBe("test:visual"); // алиас
    expect(f.commands["export:library"]).toBeNull();
    expect(f.docs.labs).toBe(true);
    expect(f.docs.standards).toBe(true);
    expect(f.docs.standardsVersion).toBe("0.1-draft");
    expect(f.docs.labsCopies).toBe(3);
    expect(f.packages).toEqual(["labs-rng"]);
    expect(f.exchange.exchange).toBe(true);
    expect(f.exchange.materials).toBe(true);
    expect(f.exchange.converts).toEqual(["convert:parts"]);
  });

  it("недостижимый путь: reachable=false, остальные факты пустые", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "labs-cli-miss-"));
    dirs.push(dir);
    const f = await inspectRepo(path.join(dir, "nope"));
    expect(f.reachable).toBe(false);
    expect(f.head).toBeNull();
    expect(f.commands.build).toBeNull();
    expect(f.docs.labsCopies).toBe(0);
  });

  it("package.json без scripts — команды все null, но репо доступен", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "labs-cli-noscripts-"));
    dirs.push(dir);
    await writeFile(path.join(dir, "package.json"), JSON.stringify({ name: "n" }));
    const f = await inspectRepo(dir);
    expect(f.reachable).toBe(true);
    expect(f.commands.test).toBeNull();
  });

  it("label из конфига перекрывает имя каталога и pkg.name", async () => {
    const dir = await makeRepo();
    const f = await inspectRepo(dir, "mat.lab.proto-9");
    expect(f.name).toBe("mat.lab.proto-9");
    expect(f.pkgName).toBe("demo.lab");
  });

  it("detectStandardVersion: заголовок mat-диалекта, fallback и отсутствие", () => {
    expect(detectStandardVersion("**Версия:** 0.1-draft · **Дата:** x")).toBe("0.1-draft");
    expect(detectStandardVersion("стандарт lab-standards 1.4.0")).toBe("1.4.0");
    expect(detectStandardVersion("без версии")).toBeNull();
    expect(detectStandardVersion(null)).toBeNull();
  });
});
