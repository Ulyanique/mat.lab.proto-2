/**
 * Автоматизированный аудит доступности по WCAG 2.1 A/AA и best-practice (LABS-007, И-15),
 * проверка контракта готовности вьюпорта data-viewport-state (LABS-018),
 * проверка переключения тем auto -> dark -> light + prefers-color-scheme (DECISIONS D-5)
 * и негативный контроль мутации (PRACTICES.md).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];

async function runAxe(page, label) {
  const hasAxe = await page.evaluate(() => typeof window.axe === "object" && window.axe !== null);
  if (!hasAxe) await page.evaluate(AXE_SOURCE);
  const res = await page.evaluate(async (tags) => {
    return await window.axe.run(document, { runOnly: { type: "tag", values: tags } });
  }, AXE_TAGS);
  if (res.violations.length > 0) {
    const details = res.violations
      .map(
        (v) =>
          `[${v.impact}] ${v.id} (${v.nodes.length}): ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(" "))
            .join(", ")}`,
      )
      .join(" | ");
    throw new Error(`${label}: ${details}`);
  }
}

async function runNegativeControl(page) {
  const hasAxe = await page.evaluate(() => typeof window.axe === "object" && window.axe !== null);
  if (!hasAxe) await page.evaluate(AXE_SOURCE);
  const caught = await page.evaluate(async (tags) => {
    const host = document.createElement("div");
    host.id = "__axe_neg_probe";
    const input = document.createElement("input");
    input.type = "text";
    host.appendChild(input);
    document.body.appendChild(host);
    try {
      const res = await window.axe.run("#__axe_neg_probe", { runOnly: { type: "tag", values: tags } });
      return res.violations.some((v) => v.id === "label" && v.impact === "critical");
    } finally {
      host.remove();
    }
  }, AXE_TAGS);
  if (!caught) throw new Error("негативный контроль axe не поймал немаркированный <input>");
  return true;
}

export async function checkThemeContract(page, studioUrl, shotsDir) {
  // 1. В режиме auto (ключа lab.theme нет) страница следует prefers-color-scheme до первой отрисовки
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.goto(studioUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(() => localStorage.removeItem("lab.theme"));

  for (const rel of ["", "gallery.html?limit=4&freeze=1&t=2", "part-viewer.html"]) {
    const target = rel ? new URL(rel, studioUrl).toString() : studioUrl;
    await page.goto(target, { waitUntil: "domcontentloaded", timeout: 60000 });
    const state = await page.evaluate(() => ({
      stored: localStorage.getItem("lab.theme"),
      dataset: document.documentElement.dataset.theme,
      colorScheme: getComputedStyle(document.documentElement).colorScheme,
    }));
    if (state.stored !== null || state.dataset !== "light" || state.colorScheme !== "light") {
      throw new Error(`D-5 auto(light) нарушен на ${rel || "index.html"}: ${JSON.stringify(state)}`);
    }
  }

  // 2. Живая реакция на смену системной prefers-color-scheme без перезагрузки
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === "dark" &&
      getComputedStyle(document.documentElement).colorScheme === "dark",
    { timeout: 10000 },
  );

  // 3. Цикл кнопки auto -> dark -> light -> auto + межстраничное сохранение lab.theme
  await page.goto(studioUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () =>
      window.__store &&
      window.__studio &&
      document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
    { timeout: 60000 },
  );
  await page.waitForSelector('[data-theme-toggle="auto"]');

  await page.click("[data-theme-toggle]");
  const afterDark = await page.evaluate(() => ({
    toggle: document.querySelector("[data-theme-toggle]")?.getAttribute("data-theme-toggle"),
    stored: localStorage.getItem("lab.theme"),
    dataset: document.documentElement.dataset.theme,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
  }));
  if (
    afterDark.toggle !== "dark" ||
    afterDark.stored !== "dark" ||
    afterDark.dataset !== "dark" ||
    afterDark.colorScheme !== "dark"
  ) {
    throw new Error(`D-5 переход auto->dark нарушен: ${JSON.stringify(afterDark)}`);
  }

  await page.click("[data-theme-toggle]");
  const afterLight = await page.evaluate(() => ({
    toggle: document.querySelector("[data-theme-toggle]")?.getAttribute("data-theme-toggle"),
    stored: localStorage.getItem("lab.theme"),
    dataset: document.documentElement.dataset.theme,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
  }));
  if (
    afterLight.toggle !== "light" ||
    afterLight.stored !== "light" ||
    afterLight.dataset !== "light" ||
    afterLight.colorScheme !== "light"
  ) {
    throw new Error(`D-5 переход dark->light нарушен: ${JSON.stringify(afterLight)}`);
  }
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, "studio-light.png") });

  // Переход на gallery.html и part-viewer.html сохраняет выбранную светлую тему даже при системной dark
  await page.goto(new URL("gallery.html?limit=6&freeze=1&t=2", studioUrl).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === "light" &&
      getComputedStyle(document.documentElement).colorScheme === "light" &&
      document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
    { timeout: 60000 },
  );
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, "gallery-light.png") });

  await page.goto(new URL("part-viewer.html", studioUrl).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === "light" &&
      getComputedStyle(document.documentElement).colorScheme === "light" &&
      document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
    { timeout: 60000 },
  );
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, "part-viewer-light.png") });

  // Замыкаем цикл light -> auto (ключ lab.theme удаляется)
  await page.click("[data-theme-toggle]");
  const afterAuto = await page.evaluate(() => ({
    toggle: document.querySelector("[data-theme-toggle]")?.getAttribute("data-theme-toggle"),
    stored: localStorage.getItem("lab.theme"),
    dataset: document.documentElement.dataset.theme,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
  }));
  if (
    afterAuto.toggle !== "auto" ||
    afterAuto.stored !== null ||
    afterAuto.dataset !== "dark" ||
    afterAuto.colorScheme !== "dark"
  ) {
    throw new Error(`D-5 переход light->auto нарушен: ${JSON.stringify(afterAuto)}`);
  }

  return {
    autoSystemLight: true,
    liveSystemSwitch: true,
    cycleAutoDarkLightAuto: true,
    crossPagePersistence: true,
  };
}

export async function checkAccessibility(page, studioUrl, assets) {
  let scanned = 0;
  let negControl = false;

  for (const theme of ["dark", "light"]) {
    for (const lang of ["ru", "en"]) {
      await page.goto(studioUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForFunction(
        () =>
          window.__store &&
          window.__studio &&
          document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
        { timeout: 60000 },
      );
      await page.evaluate((t) => {
        localStorage.setItem("lab.theme", t);
        window.dispatchEvent(new StorageEvent("storage", { key: "lab.theme", newValue: t }));
      }, theme);
      await page.waitForFunction(
        (t) =>
          document.documentElement.dataset.theme === t &&
          getComputedStyle(document.documentElement).colorScheme === t,
        { timeout: 15000 },
        theme,
      );
      await page.select("[data-language]", lang);
      await page.waitForFunction((l) => document.documentElement.lang === l, { timeout: 15000 }, lang);

      if (!negControl) negControl = await runNegativeControl(page);

      await runAxe(page, `studio:${theme}:${lang}:material`);
      scanned++;

      // Убеждаемся, что микрорельеф открыт (на втором проходе мог остаться открытым в памяти или сброситься после goto)
      const microPressed = await page.$eval("[data-micro-toggle]", (el) => el.getAttribute("aria-pressed") === "true");
      if (!microPressed) await page.click("[data-micro-toggle]");
      await page.click("[data-add-node]");
      await page.waitForSelector("[data-menu]");
      await runAxe(page, `studio:${theme}:${lang}:micro+node-menu`);
      scanned++;
      await page.keyboard.press("Escape");

      await page.evaluate(() => {
        const st = window.__store.getState();
        const ramp = st.graph.nodes.find((n) => n.type === "color.ramp") ?? st.graph.nodes[0];
        st.select(ramp.id);
        st.setUi({ rightTab: "node" });
      });
      await runAxe(page, `studio:${theme}:${lang}:node-tab`);
      scanned++;

      await page.evaluate(() => window.__store.getState().setUi({ rightTab: "export" }));
      await runAxe(page, `studio:${theme}:${lang}:export-tab`);
      scanned++;

      await page.click("[data-keymap-help]");
      await page.waitForSelector("[data-keymap-dialog]");
      await runAxe(page, `studio:${theme}:${lang}:keymap-dialog`);
      scanned++;
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("[data-keymap-dialog]"), { timeout: 10000 });

      const galleryUrl = new URL("gallery.html?limit=2&freeze=1&t=2", studioUrl).toString();
      await page.goto(galleryUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForFunction(
        (t) =>
          document.documentElement.dataset.theme === t &&
          document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
        { timeout: 60000 },
        theme,
      );
      await runAxe(page, `gallery:${theme}:${lang}:grid`);
      scanned++;

      await page.click("[data-gallery-item]");
      await page.waitForSelector("[data-gallery-viewer]");
      await runAxe(page, `gallery:${theme}:${lang}:dialog`);
      scanned++;
      await page.keyboard.press("Escape");

      const viewerUrl = new URL("part-viewer.html", studioUrl).toString();
      await page.goto(viewerUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForFunction(
        (t) =>
          document.documentElement.dataset.theme === t &&
          document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
        { timeout: 60000 },
        theme,
      );
      if (assets?.stl && assets?.zip) {
        await (await page.$("[data-part-input]")).uploadFile(assets.stl);
        await (await page.$("[data-maps-input]")).uploadFile(assets.zip);
        await page.waitForFunction(
          () =>
            document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready" &&
            /\b1\.825\b/.test(document.querySelector("[data-part-mass]")?.textContent ?? ""),
          { timeout: 60000 },
        );
      }
      await runAxe(page, `part-viewer:${theme}:${lang}:ready`);
      scanned++;

      if (assets?.invalidStl) {
        await (await page.$("[data-part-input]")).uploadFile(assets.invalidStl);
        await page.waitForFunction(
          () =>
            document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "error" &&
            Boolean(document.querySelector('[role="alert"]')?.textContent?.trim()),
          { timeout: 15000 },
        );
        await runAxe(page, `part-viewer:${theme}:${lang}:error-alert`);
        scanned++;
      }
    }
  }

  return { screens: scanned, themes: ["dark", "light"], violations: 0, viewportState: true, negControl };
}
