/** Замер старта: время до Studio, прогресс миниатюр, длинные задачи главного потока. */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chromium, { inflate } from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const alLib = path.join("/tmp", "al2023", "lib");
  if (!existsSync(alLib)) await inflate(path.join(ROOT, "node_modules", "@sparticuz", "chromium", "bin", "al2023.tar.br"));
  process.env.LD_LIBRARY_PATH = [alLib, "/tmp/al2023/nss", process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  const browser = await puppeteer.launch({
    args: [...chromium.args, "--disable-dev-shm-usage"],
    executablePath: await chromium.executablePath(),
    headless: "shell",
    defaultViewport: { width: 1600, height: 1000 },
  });
  const page = await browser.newPage();
  // ХОЛОДНЫЙ кэш миниатюр
  await page.evaluateOnNewDocument(() => {
    try {
      localStorage.clear();
    } catch {}
  });
  await page.evaluateOnNewDocument(() => {
    window.__lt = [];
    window.__t0 = performance.now();
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) window.__lt.push([performance.now() - window.__t0, e.duration]);
    }).observe({ entryTypes: ["longtask"] });
  });
  const t0 = Date.now();
  await page.goto(process.env.BASE_URL, { waitUntil: "domcontentloaded", timeout: 120_000 });

  // опрос состояния
  const timeline = [];
  let studioAt = null;
  for (let i = 0; i < 200; i++) {
    const st = await page.evaluate(() => ({
      studio: typeof window.__studio === "object" && window.__studio !== null,
      thumbs: window.__store ? Object.keys(window.__store.getState().thumbs).length : 0,
      now: performance.now(),
    }));
    if (st.studio && studioAt === null) studioAt = { at: st.now, wall: Date.now() - t0 };
    timeline.push([Math.round(st.now), st.thumbs]);
    if (st.thumbs >= 83) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  const lt = await page.evaluate(() => ({
    count: window.__lt.length,
    total: Math.round(window.__lt.reduce((a, b) => a + b[1], 0)),
    worst: Math.round(Math.max(0, ...window.__lt.map((e) => e[1]))),
    inFirst3s: Math.round(window.__lt.filter((e) => e[0] < 3000).reduce((a, b) => a + b[1], 0)),
  }));
  console.log("studioAt:", JSON.stringify(studioAt));
  console.log("thumbs timeline (ms,count):", JSON.stringify(timeline.filter((_, i) => i % 4 === 0)));
  console.log("longtasks:", JSON.stringify(lt));
  await browser.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
