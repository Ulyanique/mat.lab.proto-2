/**
 * Автоматизированный аудит доступности по WCAG 2.1 A/AA и best-practice (LABS-007, И-15)
 * + проверка контракта готовности вьюпорта data-viewport-state (LABS-018)
 * + негативный контроль мутации (PRACTICES.md: проверка, что axe реально ловит нарушение).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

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

export async function checkAccessibility(page, studioUrl, assets) {
  let scanned = 0;
  let negControl = false;

  for (const lang of ["ru", "en"]) {
    await page.goto(studioUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () =>
        window.__store &&
        window.__studio &&
        document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
      { timeout: 60000 },
    );
    await page.select("[data-language]", lang);
    await page.waitForFunction((l) => document.documentElement.lang === l, { timeout: 15000 }, lang);

    if (!negControl) negControl = await runNegativeControl(page);

    await runAxe(page, `studio:${lang}:material`);
    scanned++;

    await page.click("[data-micro-toggle]");
    await page.click("[data-add-node]");
    await page.waitForSelector("[data-menu]");
    await runAxe(page, `studio:${lang}:micro+node-menu`);
    scanned++;
    await page.keyboard.press("Escape");

    await page.evaluate(() => {
      const st = window.__store.getState();
      const ramp = st.graph.nodes.find((n) => n.type === "color.ramp") ?? st.graph.nodes[0];
      st.select(ramp.id);
      st.setUi({ rightTab: "node" });
    });
    await runAxe(page, `studio:${lang}:node-tab`);
    scanned++;

    await page.evaluate(() => window.__store.getState().setUi({ rightTab: "export" }));
    await runAxe(page, `studio:${lang}:export-tab`);
    scanned++;

    const galleryUrl = new URL("gallery.html?limit=6&freeze=1&t=2", studioUrl).toString();
    await page.goto(galleryUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () => document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
      { timeout: 60000 },
    );
    await runAxe(page, `gallery:${lang}:grid`);
    scanned++;

    await page.click("[data-gallery-item]");
    await page.waitForSelector("[data-gallery-viewer]");
    await runAxe(page, `gallery:${lang}:dialog`);
    scanned++;
    await page.keyboard.press("Escape");

    const viewerUrl = new URL("part-viewer.html", studioUrl).toString();
    await page.goto(viewerUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForFunction(
      () => document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "ready",
      { timeout: 60000 },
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
    await runAxe(page, `part-viewer:${lang}:ready`);
    scanned++;

    if (assets?.invalidStl) {
      await (await page.$("[data-part-input]")).uploadFile(assets.invalidStl);
      await page.waitForFunction(
        () =>
          document.querySelector("[data-viewport-state]")?.getAttribute("data-viewport-state") === "error" &&
          Boolean(document.querySelector('[role="alert"]')?.textContent?.trim()),
        { timeout: 15000 },
      );
      await runAxe(page, `part-viewer:${lang}:error-alert`);
      scanned++;
    }
  }

  return { screens: scanned, violations: 0, viewportState: true, negControl };
}
