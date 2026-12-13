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
import { existsSync, mkdirSync, statSync, readFileSync } from "node:fs";
import JSZip from "jszip";
import { build } from "esbuild";
import { validateBytes } from "gltf-validator";
import { checkKeyboardGraph, checkPointerGraph } from "./keyboard-smoke.mjs";
import { checkLanguage } from "./i18n-smoke.mjs";
import { checkAccessibility, checkThemeContract } from "./axe-smoke.mjs";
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
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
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

    // И-14: одни и те же запечённые карты с микрорельефом и без него.
    const failMicro = [];
    try {
      const result = await page.evaluate(async () => {
        const store = window.__store;
        const studio = window.__studio;
        const graphBefore = JSON.stringify(store.getState().currentGraph());
        document.querySelector("[data-micro-toggle]").click();
        const view = (patch) => store.getState().setView(patch);
        const pixels = async () => {
          const blob = await studio.screenshot();
          const image = await createImageBitmap(blob);
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0);
          image.close();
          return context.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const changed = (a, b) => {
          if (a.length !== b.length) throw new Error("изменился размер холста");
          let count = 0;
          for (let i = 0; i < a.length; i += 4)
            if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) count++;
          return count;
        };
        // Даём новой панели закончить layout/resize, прежде чем сравнивать пиксели.
        await new Promise((r) => setTimeout(r, 400));
        view({ microMmPerUnit: 100, microPeriodMm: 3, microBumpMm: 0, microRoughness: 0 });
        const base = await pixels();
        const version = studio.material.version;
        view({ microBumpMm: 0.4, microRoughness: 0.4 });
        const withMicro = await pixels();
        const versionAfter = studio.material.version;
        view({ microEnabled: false });
        await pixels(); // compile/render the disabled variant
        view({ microEnabled: true });
        await new Promise((r) => setTimeout(r, 400));
        const reenabled = await pixels(); // reuse the enabled program
        view({ microMmPerUnit: 200 });
        const scaled = await pixels();
        view({ microBumpMm: 0, microRoughness: 0 });
        const restored = await pixels();
        view({ channel: "normal", microBumpMm: 0.4, microRoughness: 0.4 });
        const channelOn = await pixels();
        view({ microEnabled: false });
        const channelOff = await pixels();
        view({ channel: "render" });
        return {
          overlay: changed(base, withMicro),
          scale: changed(withMicro, scaled),
          reenabled: changed(withMicro, reenabled),
          restored: changed(base, restored),
          channel: changed(channelOn, channelOff),
          sameGraph: graphBefore === JSON.stringify(store.getState().currentGraph()),
          uniformOnly: version === versionAfter,
        };
      });
      if (
        result.overlay < 500 ||
        result.scale < 500 ||
        result.reenabled > 20 ||
        result.restored > 20 ||
        result.channel > 20 ||
        !result.sameGraph ||
        !result.uniformOnly
      )
        throw new Error(`неверное поведение ${JSON.stringify(result)}`);
      console.log(`[visual] micro overlay: ${JSON.stringify(result)}`);
    } catch (e) {
      failMicro.push(e.message);
    }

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
        materialId: window.__store?.getState().graph.id,
        view: window.__store ? window.__store.getState().view : null,
      }));
      if (fireState.materialId !== "fire.lava")
        console.log(`[visual] WARNING: ожидался fire.lava, получен ${fireState.materialId}`);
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

    // ZIP: настоящий GPU-бейк, загрузка в браузер и повторный импорт графа.
    const failPackage = [];
    let viewerZipPath = null;
    let steelZipPath = null;
    try {
      await page.evaluate(() => window.__store.getState().setUi({ rightTab: "export" }));
      await page.waitForSelector("[data-package-export]");
      await page.evaluate(() => {
        const select = [...document.querySelectorAll("select")].find((s) =>
          [...s.options].some((o) => o.value === "512"),
        );
        select.value = "512";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        const scale = document.querySelector("[data-package-scale]");
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(scale, "25");
        scale.dispatchEvent(new Event("input", { bubbles: true }));
        const checks = [...document.querySelectorAll('input[type="checkbox"]')];
        const base = checks.find((el) => el.parentElement.textContent.includes("Base Color"));
        for (const el of checks)
          if (
            el !== base &&
            el.checked &&
            el
              .closest("label")
              ?.textContent.match(
                /Normal|Roughness|Metalness|Ambient|Height|ORM|Emission|Opacity|Transmission|Thickness|Clearcoat/,
              )
          )
            el.click();
      });
      const cdp = await page.createCDPSession();
      await cdp.send("Browser.setDownloadBehavior", {
        behavior: "allowAndName",
        downloadPath: SHOTS,
        eventsEnabled: true,
      });
      const completed = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("таймаут скачивания ZIP")), 120000);
        cdp.on("Browser.downloadProgress", (event) => {
          if (event.state === "completed") {
            clearTimeout(timer);
            resolve(event.guid);
          }
          if (event.state === "canceled") {
            clearTimeout(timer);
            reject(new Error("скачивание отменено"));
          }
        });
      });
      await page.click("[data-package-export]");
      const guid = await completed;
      const zipPath = path.join(SHOTS, guid);
      viewerZipPath = zipPath;
      const zip = await JSZip.loadAsync(readFileSync(zipPath));
      const manifest = JSON.parse(await zip.file("material.json").async("string"));
      if (
        manifest.schema !== "appearance/1" ||
        manifest.scaleMm !== 25 ||
        !zip.file("graph.json") ||
        !zip.file("maps/basecolor.png") ||
        !/^#[0-9a-f]{6}$/i.test(manifest.mapMeans?.baseColor ?? "")
      )
        throw new Error("некорректное содержимое ZIP или отсутствует mapMeans.baseColor");
      const importedId = manifest.id;
      const labCompleted = new Promise((resolve, reject) => {
        const finish = (event) => {
          if (event.state !== "completed" && event.state !== "canceled") return;
          clearTimeout(timer);
          cdp.off("Browser.downloadProgress", finish);
          if (event.state === "completed") resolve(event.guid);
          else reject(new Error("скачивание lab.material/1 отменено"));
        };
        const timer = setTimeout(() => {
          cdp.off("Browser.downloadProgress", finish);
          reject(new Error("таймаут скачивания lab.material/1"));
        }, 30000);
        cdp.on("Browser.downloadProgress", finish);
      });
      await page.click("[data-lab-material-export]");
      const labGuid = await labCompleted;
      const labText = readFileSync(path.join(SHOTS, labGuid), "utf8");
      const labJson = JSON.parse(labText);
      if (
        labJson.schema !== "lab.material/1" ||
        labJson.native?.dialect !== "procmat/graph" ||
        !/^#[0-9a-f]{6}$/i.test(labJson.appearance?.baseColor ?? "")
      )
        throw new Error("некорректный экспорт lab.material/1");
      await page.evaluate(() => window.__store.getState().rename("temporary-lab"));
      await page.evaluate((raw) => window.__store.getState().importText(raw), labText);
      await page.waitForFunction(
        (id) => window.__store.getState().graph.id === id && window.__store.getState().graph.name !== "temporary-lab",
        { timeout: 15000 },
        importedId,
      );
      await page.evaluate(() => window.__store.getState().rename("temporary"));
      page.once("dialog", (dialog) => dialog.accept());
      const upload = await page.$("[data-package-import]");
      await upload.uploadFile(zipPath);
      await page.waitForFunction(
        (id) => window.__store.getState().graph.id === id && window.__store.getState().graph.name !== "temporary",
        { timeout: 30000 },
        importedId,
      );
      console.log(
        `[visual] ZIP + lab.material/1 export/import: ${manifest.id}, scaleMm=${manifest.scaleMm}, baseColor=${manifest.mapMeans.baseColor}`,
      );
      await cdp.detach();
    } catch (e) {
      failPackage.push(e.message);
    }

    // И-13: GLB содержит PNG и заново открывается отдельным GLTFLoader.
    const failGlb = [];
    try {
      await page.evaluate(() => {
        const store = window.__store.getState();
        const out = store.graph.nodes.find((n) => n.type === "output");
        store.setParam(out.id, "alphaMode", "blend");
        store.setParam(out.id, "opacity", 0.4);
        store.setParam(out.id, "emissionStrength", 0.3);
        store.setParam(out.id, "normalStrength", 1.6);
        store.setParam(out.id, "doubleSided", true);
        store.setView({ tiling: 2 });
      });
      const cdp = await page.createCDPSession();
      await cdp.send("Browser.setDownloadBehavior", {
        behavior: "allowAndName",
        downloadPath: SHOTS,
        eventsEnabled: true,
      });
      const downloadGlb = async () => {
        const completed = new Promise((resolve, reject) => {
          const finish = (event) => {
            if (event.state !== "completed" && event.state !== "canceled") return;
            clearTimeout(timer);
            cdp.off("Browser.downloadProgress", finish);
            if (event.state === "completed") resolve(event.guid);
            else reject(new Error("скачивание GLB отменено"));
          };
          const timer = setTimeout(() => {
            cdp.off("Browser.downloadProgress", finish);
            reject(new Error("таймаут скачивания GLB"));
          }, 120000);
          cdp.on("Browser.downloadProgress", finish);
        });
        await page.click("[data-glb-export]");
        return readFileSync(path.join(SHOTS, await completed));
      };
      const bytes = await downloadGlb();
      if (bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)
        throw new Error("некорректный заголовок GLB");
      const jsonSize = bytes.readUInt32LE(12);
      if (bytes.readUInt32LE(16) !== 0x4e4f534a) throw new Error("нет JSON чанка");
      const json = JSON.parse(bytes.subarray(20, 20 + jsonSize).toString("utf8"));
      const material = json.materials[0];
      if (
        material.alphaMode !== "BLEND" ||
        !material.doubleSided ||
        Math.abs(material.normalTexture?.scale - 1.6) > 1e-5 ||
        !material.emissiveFactor?.every((v) => Math.abs(v - 0.3) < 1e-5)
      )
        throw new Error(`GLB: неверные параметры материала ${JSON.stringify(material)}`);
      const binOffset = 20 + jsonSize + 8;
      if (bytes.readUInt32LE(20 + jsonSize + 4) !== 0x004e4942) throw new Error("нет BIN чанка");
      if (
        !json.images?.length ||
        json.images.some((im) => im.mimeType !== "image/png" || im.uri || im.bufferView === undefined)
      )
        throw new Error("изображения не встроены в GLB");
      for (const image of json.images) {
        const view = json.bufferViews[image.bufferView],
          start = binOffset + (view.byteOffset || 0);
        if (bytes.subarray(start, start + 8).toString("hex") !== "89504e470d0a1a0a")
          throw new Error("встроенная карта не PNG");
      }
      const glbValidation = await validateBytes(new Uint8Array(bytes));
      if (glbValidation.issues.numErrors > 0 || glbValidation.issues.numWarnings > 0) {
        throw new Error(`gltf-validator (BLEND): ${JSON.stringify(glbValidation.issues)}`);
      }
      const bundle = await build({
        entryPoints: [path.join(ROOT, "scripts/glb-loader-smoke.js")],
        bundle: true,
        format: "iife",
        platform: "browser",
        write: false,
      });
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const loaded = await page.evaluate((base64) => window.__checkGlb(base64), bytes.toString("base64"));
      if (
        !loaded.transparent ||
        loaded.alpha < 100 ||
        loaded.alpha > 104 ||
        loaded.uvMax < 1.99 ||
        loaded.id !== "fire.methane" ||
        loaded.scaleMm !== 25
      )
        throw new Error(`GLTFLoader: неверный результат ${JSON.stringify(loaded)}`);
      await page.waitForFunction(() => !document.querySelector("[data-glb-export]").disabled);
      await page.evaluate(() => {
        const store = window.__store.getState();
        const out = store.graph.nodes.find((n) => n.type === "output");
        store.setParam(out.id, "alphaMode", "mask");
        store.setParam(out.id, "alphaCutoff", 0);
      });
      const maskBytes = await downloadGlb();
      const maskJson = JSON.parse(maskBytes.subarray(20, 20 + maskBytes.readUInt32LE(12)).toString("utf8"));
      if (maskJson.materials[0].alphaMode !== "MASK" || maskJson.materials[0].alphaCutoff !== 0)
        throw new Error("GLB: MASK с нулевым cutoff потерян");
      const maskValidation = await validateBytes(new Uint8Array(maskBytes));
      if (maskValidation.issues.numErrors > 0 || maskValidation.issues.numWarnings > 0) {
        throw new Error(`gltf-validator (MASK): ${JSON.stringify(maskValidation.issues)}`);
      }
      console.log(
        `[visual] GLB embedded=${json.images.length}, MASK cutoff=0, gltf-validator=${glbValidation.validatorVersion} (0 errors, 0 warnings), GLTFLoader ${JSON.stringify(loaded)}`,
      );
      await cdp.detach();
    } catch (e) {
      failGlb.push(e.message);
    }

    // И-12 + И-8: настоящая шайба из parts.proto-4, запечённые карты и расчёт массы по density (кг/м³).
    const failPartViewer = [];
    try {
      if (!viewerZipPath) throw new Error("нет экспортированного ZIP");
      const cdpSteel = await page.createCDPSession();
      await cdpSteel.send("Browser.setDownloadBehavior", {
        behavior: "allowAndName",
        downloadPath: SHOTS,
        eventsEnabled: true,
      });
      await page.evaluate(() => {
        const el = document.querySelector('[data-library-item="metal.galvanized"]');
        if (!el) throw new Error("нет metal.galvanized в библиотеке");
        el.click();
      });
      await page.waitForFunction(() => window.__store.getState().graph.id === "metal.galvanized", { timeout: 15000 });
      await page.evaluate(() => {
        window.__store.getState().setUi({ rightTab: "export" });
      });
      await page.waitForSelector("[data-package-export]");
      await page.evaluate(() => {
        const scale = document.querySelector("[data-package-scale]");
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(scale, "25");
        scale.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const steelDone = new Promise((resolve, reject) => {
        const finish = (event) => {
          if (event.state !== "completed" && event.state !== "canceled") return;
          clearTimeout(timer);
          cdpSteel.off("Browser.downloadProgress", finish);
          if (event.state === "completed") resolve(event.guid);
          else reject(new Error("скачивание стального ZIP отменено"));
        };
        const timer = setTimeout(() => {
          cdpSteel.off("Browser.downloadProgress", finish);
          reject(new Error("таймаут скачивания стального ZIP"));
        }, 120000);
        cdpSteel.on("Browser.downloadProgress", finish);
      });
      await page.click("[data-package-export]");
      steelZipPath = path.join(SHOTS, await steelDone);
      await cdpSteel.detach();
      const steelZip = await JSZip.loadAsync(readFileSync(steelZipPath));
      const steelManifest = JSON.parse(await steelZip.file("material.json").async("string"));
      if (steelManifest.density !== 7850 || steelManifest.scaleMm !== 25)
        throw new Error(`ожидалась плотность 7850 в ZIP: ${JSON.stringify(steelManifest)}`);
      await page.goto(new URL("part-viewer.html", url).toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForSelector("[data-part-input]");
      await (
        await page.$("[data-part-input]")
      ).uploadFile(path.join(ROOT, "src/part-viewer/fixtures/parts4-iso7089-m8.stl"));
      await page.waitForFunction(
        () => {
          const text = document.querySelector("[data-part-name]")?.textContent ?? "";
          return text.includes("16.0 × 16.0 × 1.6") && text.includes("0.232 см³");
        },
        { timeout: 30000 },
      );
      const canvas = await page.$("[data-part-viewer] canvas");
      const before = await canvas.screenshot({ encoding: "base64" });
      await (await page.$("[data-maps-input]")).uploadFile(viewerZipPath);
      await page.waitForFunction(
        () =>
          document.querySelector("[data-maps-name]")?.textContent?.includes("25 мм/тайл") &&
          document.querySelector("[data-part-mass]")?.textContent?.includes("Плотность материала не задана"),
        { timeout: 30000 },
      );
      await new Promise((r) => setTimeout(r, 1500));
      const after = await canvas.screenshot({ encoding: "base64" });
      const diff = await page.evaluate(
        async (a, b) => {
          async function pixels(base64) {
            const image = new Image();
            image.src = "data:image/png;base64," + base64;
            await image.decode();
            const c = document.createElement("canvas");
            c.width = image.width;
            c.height = image.height;
            const ctx = c.getContext("2d");
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, c.width, c.height).data;
          }
          const x = await pixels(a),
            y = await pixels(b);
          let changed = 0;
          for (let i = 0; i < x.length; i += 4)
            if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) changed++;
          return changed;
        },
        before,
        after,
      );
      if (diff < 1000) throw new Error(`материал не изменил изображение детали: ${diff} пикселей`);
      await (await page.$("[data-maps-input]")).uploadFile(steelZipPath);
      await page.waitForFunction(
        () =>
          document.querySelector("[data-maps-name]")?.textContent?.includes("7850 кг/м³") &&
          document.querySelector("[data-part-mass]")?.textContent?.includes("1.825 г (0.232 см³ × 7.85 г/см³)"),
        { timeout: 30000 },
      );
      await page.screenshot({ path: path.join(SHOTS, "part-viewer.png") });
      await (
        await page.$("[data-maps-input]")
      ).uploadFile(path.join(ROOT, "standards/conformance/material-v1/parts3-zinc.json"));
      await page.waitForFunction(
        () =>
          document.querySelector("[data-maps-name]")?.textContent?.includes("lab.material/1 · 7850 кг/м³") &&
          document.querySelector("[data-part-mass]")?.textContent?.includes("1.825 г (0.232 см³ × 7.85 г/см³)"),
        { timeout: 30000 },
      );
      console.log(
        `[visual] part viewer: ISO 7089 M8 + baked ZIP + parts3-zinc.json (lab.material/1), changed pixels=${diff}, mass=1.825 g`,
      );
    } catch (e) {
      failPartViewer.push(e.message);
    }

    // —— ГАЛЕРЕЯ (И-5): фильтр «Огонь» — подсказка показа применяется в карточках и просмотре
    const failGallery = [];
    try {
      const gal = new URL("gallery.html?only=" + encodeURIComponent("Огонь"), url).toString();
      console.log(`[visual] gallery target: ${gal}`);
      await page.goto(gal, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForFunction(
        () => document.querySelector("[data-gallery-state]")?.getAttribute("data-gallery-state") === "ready",
        { timeout: 90000, polling: 400 },
      );
      const fire = await page.evaluate(() => {
        const cards = [...document.querySelectorAll("[data-gallery-item]")];
        const imgs = cards.filter((c) => c.querySelector("img")?.src.startsWith("data:image"));
        const lava = document.querySelector('[data-gallery-item="fire.lava"] img');
        return {
          cards: cards.length,
          baked: imgs.length,
          lavaBaked: !!lava,
          badges: [...document.querySelectorAll("[data-gallery-item] .text-amber-300")].map((b) => b.textContent),
        };
      });
      console.log(`[visual] gallery fire: ${JSON.stringify(fire)}`);
      if (fire.cards < 4 || fire.baked < fire.cards || !fire.lavaBaked)
        failGallery.push(`огневой фильтр: карточек ${fire.cards}, испечено ${fire.baked}, лава ${fire.lavaBaked}`);
      if (!fire.badges.some((b) => b?.includes("ACES")))
        failGallery.push(`бейдж подсказки без ACES: ${fire.badges.join("; ")}`);
      await page.screenshot({ path: path.join(SHOTS, "gallery-fire.png") });
      console.log("[visual] gallery screenshot: gallery-fire.png");

      // живой просмотр лавы: форма/тайлинг/подсказка показа
      await page.click('[data-gallery-item="fire.lava"]');
      await page.waitForSelector("[data-gallery-viewer] canvas", { timeout: 30000 });
      await new Promise((r) => setTimeout(r, 1500));
      const viewer = await page.evaluate(() => {
        const host = document.querySelector("[data-gallery-viewer]");
        const canvas = host?.querySelector("canvas");
        if (!canvas) return { ok: false };
        // Canvas 2D-копия WebGL-канваса: замер перепада яркости центра (не пустой ли кадр)
        const c = document.createElement("canvas");
        c.width = canvas.width;
        c.height = canvas.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(canvas, 0, 0);
        const d = ctx.getImageData(
          (c.width / 10) | 0,
          (c.height / 10) | 0,
          ((c.width * 4) / 5) | 0,
          ((c.height * 4) / 5) | 0,
        ).data;
        let min = 255,
          max = 0;
        for (let i = 0; i < d.length; i += 400) {
          const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
          if (l < min) min = l;
          if (l > max) max = l;
        }
        return { ok: true, contrast: Math.round(max - min), text: host.textContent };
      });
      console.log(`[visual] gallery viewer: ok=${viewer.ok} contrast=${viewer.contrast}`);
      if (!viewer.ok) failGallery.push("просмотр без canvas");
      else if (viewer.contrast < 30) failGallery.push(`кадр просмотрщика подозрительно однотонный: ${viewer.contrast}`);
      if (!viewer.text?.includes("ACES")) failGallery.push("в просмотре нет строки показа ACES");
      const studioHref = await page.$eval(
        "[data-gallery-viewer] [data-open-in-studio]",
        (el) => el.getAttribute("href") ?? "",
      );
      if (!studioHref.startsWith("./index.html#"))
        failGallery.push(`нет ссылки В студию в модалке галереи: ${studioHref}`);
      await page.screenshot({ path: path.join(SHOTS, "gallery-lava-viewer.png") });
      console.log("[visual] gallery screenshot: gallery-lava-viewer.png");

      // сетка с лимитом (тест-крючок limit): детерминированная готовность
      await page.goto(new URL("gallery.html?limit=12&freeze=1&t=2", url).toString(), {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForFunction(
        () => document.querySelector("[data-gallery-state]")?.getAttribute("data-gallery-state") === "ready",
        { timeout: 120000, polling: 400 },
      );
      const grid = await page.evaluate(() => ({
        cards: document.querySelectorAll("[data-gallery-item]").length,
        baked: [...document.querySelectorAll("[data-gallery-item] img")].filter((i) => i.src.startsWith("data:image"))
          .length,
        thumbH: Math.round(document.querySelector("[data-gallery-item] > div")?.getBoundingClientRect().height ?? 0),
        cardH: Math.round(document.querySelector("[data-gallery-item]")?.getBoundingClientRect().height ?? 0),
      }));
      console.log(`[visual] gallery grid: ${JSON.stringify(grid)}`);
      if (grid.cards !== 12 || grid.baked !== 12) failGallery.push(`сетка limit=12: ${JSON.stringify(grid)}`);
      if (grid.thumbH < 150 || grid.cardH < 200)
        failGallery.push(`карточка/миниатюра схлопнулись: ${grid.cardH}/${grid.thumbH}px`);
      await page.screenshot({ path: path.join(SHOTS, "gallery-grid.png") });
      console.log("[visual] gallery screenshot: gallery-grid.png");
    } catch (e) {
      failGallery.push(`галерея: ${e.message}`);
    }

    const failKeyboard = [];
    try {
      const keyboardPage = await browser.newPage();
      try {
        keyboardPage.on("pageerror", (e) => errors.push(`keyboard pageerror: ${e.message}`));
        keyboardPage.on("console", (m) => {
          if (m.type() === "error") errors.push(`keyboard console.error: ${m.text()}`);
        });
        const result = await checkKeyboardGraph(keyboardPage, new URL("/?freeze=1&t=2", url).toString());
        console.log(`[visual] graph keyboard: ${JSON.stringify(result)}`);
        console.log(`[visual] graph pointer: ${JSON.stringify(await checkPointerGraph(keyboardPage))}`);
      } finally {
        await keyboardPage.close();
      }
    } catch (e) {
      failKeyboard.push(e.message);
    }

    const failI18n = [];
    try {
      const context = await browser.createBrowserContext();
      try {
        if (!viewerZipPath || !steelZipPath) throw new Error("нет экспортированного ZIP для языкового теста");
        const languagePage = await context.newPage();
        languagePage.on("pageerror", (e) => errors.push(`i18n pageerror: ${e.message}`));
        languagePage.on("console", (m) => {
          if (m.type() === "error") errors.push(`i18n console.error: ${m.text()}`);
        });
        console.log(
          `[visual] language: ${JSON.stringify(
            await checkLanguage(languagePage, new URL("/?freeze=1&t=2", url).toString(), {
              stl: path.join(ROOT, "src/part-viewer/fixtures/parts4-iso7089-m8.stl"),
              zip: steelZipPath,
              invalidStl: path.join(ROOT, "package.json"),
            }),
          )}`,
        );
      } finally {
        await context.close();
      }
    } catch (e) {
      failI18n.push(e.message);
    }

    const failAxe = [];
    try {
      const context = await browser.createBrowserContext();
      try {
        const axePage = await context.newPage();
        axePage.on("pageerror", (e) => errors.push(`axe pageerror: ${e.message}`));
        axePage.on("console", (m) => {
          if (m.type() === "error") errors.push(`axe console.error: ${m.text()}`);
        });
        console.log(
          `[visual] theme (DECISIONS D-5): ${JSON.stringify(
            await checkThemeContract(axePage, new URL("/?freeze=1&t=2", url).toString(), SHOTS),
          )}`,
        );
        console.log(
          `[visual] axe (WCAG 2.1 A/AA + best-practice + LABS-018 + dark/light): ${JSON.stringify(
            await checkAccessibility(axePage, new URL("/?freeze=1&t=2", url).toString(), {
              stl: path.join(ROOT, "src/part-viewer/fixtures/parts4-iso7089-m8.stl"),
              zip: steelZipPath,
              invalidStl: path.join(ROOT, "package.json"),
            }),
          )}`,
        );
      } finally {
        await context.close();
      }
    } catch (e) {
      failAxe.push(e.message);
    }

    const failUrlKeymap = [];
    try {
      const context = await browser.createBrowserContext();
      try {
        const uPage = await context.newPage();
        uPage.on("pageerror", (e) => errors.push(`url-keymap pageerror: ${e.message}`));
        uPage.on("console", (m) => {
          if (m.type() === "error") errors.push(`url-keymap console.error: ${m.text()}`);
        });

        // 1. Записываем черновик в localStorage, затем в новой вкладке открываем валидную hash-ссылку (ST-04: холодный старт со ссылкой побеждает черновик, не затирая его)
        const seedPage = await context.newPage();
        await seedPage.goto(new URL("/?freeze=1&t=2", url).toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
        await seedPage.waitForFunction(() => Boolean(window.__store), { timeout: 60000 });
        await seedPage.evaluate(() => {
          const oak = window.__store.getState().graph;
          localStorage.setItem(
            "procmat.draft.v1",
            JSON.stringify({
              graph: { ...oak, name: "Черновик пользователя" },
              view: window.__store.getState().view,
              at: Date.now(),
            }),
          );
        });
        await seedPage.close();

        const deepUrl = new URL("/?freeze=1&t=2#metal.steel?tiling=2.5&out.density=8050", url).toString();
        await uPage.goto(deepUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
        await uPage.waitForFunction(
          () =>
            window.__store &&
            document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
          { timeout: 60000 },
        );
        const linkState = await uPage.evaluate(() => {
          const s = window.__store.getState();
          const out = s.graph.nodes.find((n) => n.id === "out");
          const draftRaw = JSON.parse(localStorage.getItem("procmat.draft.v1") || "null");
          return {
            id: s.graph.id,
            tiling: s.view.tiling,
            density: out?.params?.density,
            draftPreserved: draftRaw?.graph?.name === "Черновик пользователя",
          };
        });
        if (
          linkState.id !== "metal.steel" ||
          linkState.tiling !== 2.5 ||
          linkState.density !== 8050 ||
          !linkState.draftPreserved
        ) {
          throw new Error(`ST-01/ST-04 нарушение при открытии ссылки: ${JSON.stringify(linkState)}`);
        }

        // 2. Кнопка «Ссылка» (ST-07) + переход на покрытие parts.lab + реальный Back/Forward (ST-03)
        await uPage.click("[data-share-link]");
        await uPage.waitForSelector("[data-notice]", { timeout: 10000 });
        await uPage.evaluate(() => {
          window.location.hash = "#parts.black_oxide";
        });
        await uPage.waitForFunction(() => window.__store.getState().graph.id === "parts.black_oxide", {
          timeout: 15000,
        });
        await uPage.goBack();
        await uPage.waitForFunction(
          () =>
            window.__store.getState().graph.id === "metal.steel" &&
            window.__store.getState().view.tiling === 2.5,
          { timeout: 15000 },
        );

        // 3. Раскладка ЙЦУКЕН (D-9 / LABS-013): Shift+Digit7 ('?'), KeyW ('ц'), KeyG ('п')
        await uPage.evaluate(() => {
          (document.activeElement instanceof HTMLElement ? document.activeElement : document.body).blur();
          window.dispatchEvent(
            new KeyboardEvent("keydown", { key: "?", code: "Digit7", shiftKey: true, bubbles: true, cancelable: true }),
          );
        });
        await uPage.waitForSelector("[data-keymap-dialog]", { timeout: 10000 });
        const keymapRows = await uPage.$$eval("[data-keymap-row]", (els) => els.length);
        if (keymapRows !== 11) throw new Error(`ожидалось 11 строк раскладки студии, получено ${keymapRows}`);
        await uPage.keyboard.press("Escape");
        await uPage.waitForFunction(() => !document.querySelector("[data-keymap-dialog]"), { timeout: 10000 });

        const cyrillicToggles = await uPage.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "ц", code: "KeyW", bubbles: true, cancelable: true }));
          const wireOn = window.__store.getState().view.wireframe;
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "ц", code: "KeyW", bubbles: true, cancelable: true }));
          const wireOff = window.__store.getState().view.wireframe;
          const gBefore = window.__store.getState().graphOpen;
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "п", code: "KeyG", bubbles: true, cancelable: true }));
          const gAfter = window.__store.getState().graphOpen;
          window.dispatchEvent(new KeyboardEvent("keydown", { key: "п", code: "KeyG", bubbles: true, cancelable: true }));
          const touchVar = getComputedStyle(document.documentElement).getPropertyValue("--size-touch").trim();
          return { wireOn, wireOff, gToggled: gBefore !== gAfter, touchVar };
        });
        if (!cyrillicToggles.wireOn || cyrillicToggles.wireOff || !cyrillicToggles.gToggled || cyrillicToggles.touchVar !== "44px") {
          throw new Error(`нарушение раскладки ЙЦУКЕН или токена D-2: ${JSON.stringify(cyrillicToggles)}`);
        }

        // 4. Реальный холодный старт при невалидном hash без падения и без перезаписи URL (ST-05)
        const badPage = await context.newPage();
        badPage.on("pageerror", (e) => errors.push(`url-bad pageerror: ${e.message}`));
        badPage.on("console", (m) => {
          if (m.type() === "error") errors.push(`url-bad console.error: ${m.text()}`);
        });
        const badUrl = new URL("/?freeze=1&t=2#unknown.material", url).toString();
        await badPage.goto(badUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
        await badPage.waitForFunction(() => Boolean(window.__store), { timeout: 30000 });
        const afterBad = await badPage.evaluate(() => ({
          hash: window.location.hash,
          graphName: window.__store.getState().graph.name,
        }));
        await badPage.close();
        if (afterBad.hash !== "#unknown.material" || afterBad.graphName !== "Черновик пользователя") {
          throw new Error(`неверное восстановление при битой ссылке: ${JSON.stringify(afterBad)}`);
        }

        console.log(
          `[visual] url-state & keymap (ST-01..08, D-9, D-2): rows=${keymapRows}, link=${linkState.id}@${linkState.tiling}x, backForward=true, cyrillic=true, touch=${cyrillicToggles.touchVar}`,
        );
      } finally {
        await context.close();
      }
    } catch (e) {
      failUrlKeymap.push(e.message);
    }

    const fail = [];
    if (!probe.hasCanvas) fail.push("нет <canvas> на странице");
    if (!probe.webgl2) fail.push("WebGL2 контекст не создался (SwiftShader)");
    if (!probe.studio) fail.push("window.__studio не найден — Studio не смонтировалась");
    if (shotSize < 20_000) fail.push(`скриншот подозрительно мал: ${shotSize} байт (вероятно пустой экран)`);
    if (failAxe.length) fail.push(`доступность (axe): ${failAxe.join("; ")}`);
    if (failUrlKeymap.length) fail.push(`URL-state / раскладка: ${failUrlKeymap.join("; ")}`);
    if (failI18n.length) fail.push(`локализация: ${failI18n.join("; ")}`);
    if (failKeyboard.length) fail.push(`клавиатура графа: ${failKeyboard.join("; ")}`);
    if (failMicro.length) fail.push(`микрорельеф: ${failMicro.join("; ")}`);
    if (failGlb.length) fail.push(`GLB: ${failGlb.join("; ")}`);
    if (failPartViewer.length) fail.push(`просмотрщик детали: ${failPartViewer.join("; ")}`);
    if (failPackage.length) fail.push(`ZIP: ${failPackage.join("; ")}`);
    if (failGallery.length) fail.push(`галерея: ${failGallery.join("; ")}`);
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
