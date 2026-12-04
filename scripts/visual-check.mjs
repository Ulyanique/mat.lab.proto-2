/**
 * Визуальный smoke-тест студии PROCMAT.
 *
 * Использует портативный Chromium от @sparticuz/chromium (библиотеки в комплекте),
 * поэтому работает в любой Linux-песочнице без системных зависимостей.
 * WebGL2 рендерится программно (SwiftShader).
 *
 * Запуск:
 *   npm run visual                     — соберёт dist, поднимет vite preview и проверит
 *   BASE_URL=http://localhost:5173 npm run visual   — проверить уже запущенный dev-сервер
 *
 * Артефакты: screenshots/*.png (в .gitignore), отчёт в stdout.
 * Код выхода: 0 — успех, 1 — ошибка (консольные ошибки, отсутствие canvas/WebGL2, пустой скриншот).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chromium, { inflate } from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(ROOT, "screenshots");
const PORT = 4999;

const BASE_URL = process.env.BASE_URL; // внешний сервер (например, запущенный dev)

function startServer() {
  // detached: true — запуск в отдельной группе процессов, чтобы kill(-pid) убивал
  // и npx, и его ребёнка vite (иначе vite-сирота держит порт и node не завершается)
  const child = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  return new Promise((resolve, reject) => {
    let done = false;
    const kill = () => {
      try {
        if (child.pid) process.kill(-child.pid, "SIGTERM");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          /* уже мёртв */
        }
      }
    };
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        kill();
        reject(new Error("vite preview не поднялся за 30 с"));
      }
    }, 30_000);
    // vite с --host 127.0.0.1 печатает «http://127.0.0.1:PORT/», а не «localhost»
    const onData = (d) => {
      if (!done && String(d).includes(`:${PORT}/`)) {
        done = true;
        clearTimeout(timer);
        resolve(child);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        reject(new Error(`vite preview exited: ${code}`));
      }
    });
  });
}

async function main() {
  let server = null;
  let url = BASE_URL;
  try {
    if (!url) {
      server = await startServer();
      url = `http://127.0.0.1:${PORT}/`;
    }
    // Freeze-режим детерминизма: время анимации остановлено → кадры воспроизводимы (LABS-015)
    url += (url.includes("?") ? "&" : "?") + "freeze=1&t=2";
    console.log(`[visual] target: ${url}`);

    // @sparticuz/chromium извлекает системные библиотеки (al2023.tar.br) только в Lambda/AWS.
    // В обычной Linux-песочнице делаем это сами и прописываем LD_LIBRARY_PATH.
    const alLib = path.join("/tmp", "al2023", "lib");
    if (!existsSync(alLib)) {
      await inflate(path.join(ROOT, "node_modules", "@sparticuz", "chromium", "bin", "al2023.tar.br"));
    }
    process.env.LD_LIBRARY_PATH = [alLib, "/tmp/al2023/nss", process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");

    const executablePath = await chromium.executablePath();
    console.log(`[visual] chromium: ${executablePath}`);
    const browser = await puppeteer.launch({
      args: [...chromium.args, "--disable-dev-shm-usage"],
      executablePath,
      headless: "shell",
      defaultViewport: { width: 1600, height: 1000 },
    });

    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
    });

    await page.goto(url, { waitUntil: "networkidle0", timeout: 120_000 });

    // Студия публикует себя в window.__studio (Viewport.tsx)
    const probe = await page.evaluate(() => {
      const canvas = document.querySelector("canvas");
      let gl2 = false;
      try {
        gl2 = !!document.createElement("canvas").getContext("webgl2");
      } catch {
        gl2 = false;
      }
      return {
        title: document.title,
        hasCanvas: !!canvas,
        canvasSize: canvas ? [canvas.clientWidth, canvas.clientHeight] : null,
        webgl2: gl2,
        studio: typeof window.__studio === "object" && window.__studio !== null,
        materials: document.querySelectorAll("[data-library-item]").length,
        bodyText: document.body.innerText.slice(0, 200),
      };
    });
    console.log("[visual] probe:", JSON.stringify(probe, null, 2));

    // Даём первому бейку материалов отработать
    await new Promise((r) => setTimeout(r, 3000));

    mkdirSync(SHOTS, { recursive: true });
    const shotPath = path.join(SHOTS, "studio.png");
    await page.screenshot({ path: shotPath });
    const shotSize = statSync(shotPath).size;
    console.log(`[visual] screenshot: ${shotPath} (${shotSize} bytes)`);

    // Переключаем пару материалов из библиотеки и снимаем повтор
    const clicked = await page.evaluate(() => {
      const items = [...document.querySelectorAll("[data-library-item]")];
      if (!items.length) return 0;
      items[Math.min(3, items.length - 1)].click();
      return items.length;
    });
    if (clicked > 0) {
      await new Promise((r) => setTimeout(r, 1500));
      await page.screenshot({ path: path.join(SHOTS, "studio-material-2.png") });
      console.log("[visual] second screenshot after switching material");
    }

    // Горящие материалы (LABS-022): тёмный фон + freeze-режим — кадр детерминирован.
    const setDarkBackground = async () => {
      await page.evaluate(() => {
        const selects = [...document.querySelectorAll("select")];
        const bg = selects.find((s) => [...s.options].some((o) => o.value === "dark"));
        if (bg) {
          bg.value = "dark";
          bg.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    };
    const clickByName = async (label) =>
      page.evaluate((name) => {
        const items = [...document.querySelectorAll("[data-library-item]")];
        const el = items.find((x) => x.textContent && x.textContent.includes(name));
        if (!el) return false;
        el.click();
        return true;
      }, label);

    if (await clickByName("текущий поток")) {
      // Подсказка показа (graph.view: aces/dark/bloom) применяется loadMaterial автоматически
      await page.evaluate(() => window.__store.getState().setView({ res: 2048 }));
      await new Promise((r) => setTimeout(r, 3000));
      const fireState = await page.evaluate(() => ({
        frozenTime: window.__studio ? window.__studio.time : null,
        header: document.body.innerText.slice(0, 120),
        view: window.__store ? window.__store.getState().view : null,
      }));
      if (!fireState.header.includes("FIRE.LAVA"))
        console.log(
          `[visual] WARNING: ожидался fire.lava, заголовок: ${fireState.header.split("\n").slice(0, 2).join(" ")}`,
        );
      const v = fireState.view ?? {};
      console.log(`[visual] fire view hint applied: tone=${v.tone} bg=${v.background} bloom=${v.bloom}`);
      if (!(v.tone === "aces" && v.background === "dark" && v.bloom === true)) {
        console.log("[visual] WARNING: view-подсказка огня не применилась");
      }
      console.log(`[visual] fire material loaded, frozen t=${fireState.frozenTime}`);
      await page.screenshot({ path: path.join(SHOTS, "studio-fire-lava.png") });
      console.log("[visual] fire screenshot: studio-fire-lava.png");
    } else {
      console.log('[visual] material "Лава (текущий поток)" not found in library');
    }

    // Газовое пламя (метан, голубое)
    if (await clickByName("метан")) {
      await new Promise((r) => setTimeout(r, 2000));
      await page.screenshot({ path: path.join(SHOTS, "studio-fire-methane.png") });
      console.log("[visual] methane screenshot: studio-fire-methane.png");
    } else {
      console.log('[visual] material "Пламя: метан" not found in library');
    }

    const fail = [];
    if (!probe.hasCanvas) fail.push("нет <canvas> на странице");
    if (!probe.webgl2) fail.push("WebGL2 контекст не создался (SwiftShader)");
    if (!probe.studio) fail.push("window.__studio не найден — Studio не смонтировалась");
    if (shotSize < 20_000) fail.push(`скриншот подозрительно мал: ${shotSize} байт (вероятно пустой экран)`);
    if (errors.length) fail.push(`ошибки консоли: ${errors.slice(0, 5).join(" | ")}`);

    await browser.close();
    if (fail.length) {
      console.error("[visual] FAIL:", fail.join("; "));
      process.exitCode = 1;
    } else {
      console.log("[visual] PASS");
    }
  } catch (e) {
    console.error("[visual] ERROR:", e.message);
    process.exitCode = 1;
  } finally {
    if (server) {
      try {
        if (server.pid) process.kill(-server.pid, "SIGTERM");
      } catch {
        server.kill("SIGTERM");
      }
    }
  }
}

main();
