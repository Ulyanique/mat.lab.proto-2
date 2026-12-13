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
  const child = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("vite preview не поднялся за 30 с")), 30_000);
    const onData = (d) => {
      if (String(d).includes("localhost")) {
        clearTimeout(timer);
        resolve(child);
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("exit", (code) => reject(new Error(`vite preview exited: ${code}`)));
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
    if (server) server.kill("SIGTERM");
  }
}

main();
