// Browser check uses an isolated context so language preference does not leak into other smoke tests.
export async function checkLanguage(page, url, assets = null) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__store && window.__studio, { timeout: 60000 });
  await page.evaluate(() => {
    const store = window.__store.getState();
    store.setUi({ graphOpen: true });
    store.loadMaterial({
      schema: "procmat/1",
      id: "i18n-test",
      name: "Название пользователя",
      category: "__proto__",
      nodes: [
        { id: "n1", type: "input.value", pos: [50, 50] },
        { id: "out", type: "output", pos: [350, 50] },
      ],
    });
    store.select("n1");
  });
  const before = await page.evaluate(() => JSON.stringify(window.__store.getState().currentGraph()));
  await page.select("[data-language]", "en");
  await page.waitForFunction(() => document.documentElement.lang === "en");
  const result = await page.evaluate(() => ({
    title: document.title,
    node: document.querySelector('[data-node-head="n1"]')?.getAttribute("aria-label"),
    port: document.querySelector('[data-port="out"][data-node="n1"]')?.getAttribute("aria-label"),
    input: !!document.querySelector('input[aria-label="Value, number"]'),
    name: [...document.querySelectorAll('input[type="text"]')].some((el) => el.value === "Название пользователя"),
    add: document.querySelector("[data-add-node]")?.textContent.trim(),
    graph: JSON.stringify(window.__store.getState().currentGraph()),
  }));
  if (
    !result.title.includes("procedural PBR") ||
    result.node !== "Node Value, n1" ||
    !result.port?.includes("Output Value") ||
    !result.input ||
    !result.name ||
    result.add !== "+ Node" ||
    result.graph !== before
  )
    throw new Error(`переключение EN: ${JSON.stringify(result)}`);
  await page.focus("[data-add-node]");
  await page.keyboard.press("Enter");
  await page.waitForSelector('[data-menu] input[aria-label="Search nodes…"]');
  await page.keyboard.type("cellular");
  if (!(await page.$eval("[data-menu]", (el) => el.textContent.includes("Cellular (Voronoi)"))))
    throw new Error("поиск узла на английском не работает");
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.__store.getState().setUi({ rightTab: "export" }));
  await page.waitForFunction(
    () =>
      document.body.textContent.includes("HDR emission is clipped") &&
      document.body.textContent.includes("preview micro detail is not exported"),
  );
  await page.evaluate(() => window.__store.getState().setUi({ rightTab: "material" }));
  await page.waitForFunction(() =>
    [...document.querySelectorAll("select option")].some(
      (o) => o.value === "__proto__" && o.textContent === "__proto__",
    ),
  );
  // Check English preset names, English library search, keyboard selection and validation notice
  const libraryPresetsOk = await page.evaluate(() => {
    const oak = document.querySelector('[data-library-item="wood.oak"]')?.textContent ?? "";
    const galv = document.querySelector('[data-library-item="metal.galvanized"]')?.textContent ?? "";
    return oak.includes("Oak") && galv.includes("Galvanized steel");
  });
  if (!libraryPresetsOk) throw new Error("названия пресетов библиотеки не переведены на EN");
  const searchInput = await page.$('aside[aria-label="Library"] input[aria-label="Search…"]');
  await searchInput.click({ clickCount: 3 });
  await searchInput.type("stainless");
  await page.waitForFunction(() => Boolean(document.querySelector('[data-library-item="metal.steel"]')));
  await page.focus('[data-library-item="metal.steel"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      window.__store.getState().graph.id === "metal.steel" && document.body.textContent.includes("Brushed titanium"),
  );
  await searchInput.click({ clickCount: 3 });
  await page.keyboard.press("Backspace");
  await page.evaluate(() => {
    const store = window.__store.getState();
    store.importText('{"schema":"procmat/1","id":"bad","name":"x","category":"Мои","nodes":[]}');
  });
  await page.waitForFunction(() =>
    document
      .querySelector("[data-notice]")
      ?.textContent?.includes("Import failed: Exactly one output node is required (found 0)"),
  );
  await page.evaluate(() => {
    const store = window.__store.getState();
    store.loadMaterial({
      schema: "procmat/1",
      id: "i18n-test",
      name: "Название пользователя",
      category: "__proto__",
      nodes: [
        { id: "n1", type: "input.value", pos: [50, 50] },
        { id: "out", type: "output", pos: [350, 50] },
      ],
    });
  });
  await page.focus('[data-port="out"][data-node="n1"]');
  await page.keyboard.press("Enter");
  for (let i = 0; i < 200; i++) {
    if (
      await page.evaluate(() =>
        document.activeElement?.matches('[data-port="in"][data-node="out"][data-sock="baseColor"]'),
      )
    )
      break;
    await page.keyboard.press("Tab");
  }
  if (
    !(await page.evaluate(() =>
      document.activeElement?.matches('[data-port="in"][data-node="out"][data-sock="baseColor"]'),
    ))
  )
    throw new Error("English graph input was not reachable by Tab");
  await page.keyboard.press("Enter");
  if (!(await page.$eval('[role="status"]', (el) => el.textContent.includes("Connected"))))
    throw new Error("нет англоязычного объявления связи");
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () => document.documentElement.lang === "en" && document.querySelector("[data-language]")?.value === "en",
  );
  await page.select("[data-language]", "ru");
  await page.waitForFunction(
    () =>
      document.documentElement.lang === "ru" && document.querySelector("[data-add-node]")?.textContent.includes("Узел"),
  );
  await page.select("[data-language]", "en");
  await page.goto(new URL("gallery.html?only=%D0%9E%D0%B3%D0%BE%D0%BD%D1%8C&limit=2&freeze=1&t=2", url).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForFunction(
    () => document.documentElement.lang === "en" && document.title === "LABS — Material gallery",
  );
  await page.waitForSelector("[data-gallery-item]");
  const galleryOk = await page.evaluate(() => {
    const text = document.body.textContent ?? "";
    const badges = [...document.querySelectorAll("[data-gallery-item] .text-amber-300")].map((b) => b.textContent);
    return (
      text.includes("LABS · GALLERY") &&
      text.includes("Fire and emission ·") &&
      text.includes("Lava (flowing stream)") &&
      badges.some((b) => b?.includes("ACES · dark background · bloom"))
    );
  });
  if (!galleryOk) throw new Error("gallery UI or view-hint badges not localized");
  await page.evaluate(() => {
    const wood = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Wood ·"));
    wood?.click();
  });
  await page.waitForFunction(() => document.querySelectorAll("[data-gallery-item]").length === 0);
  await page.evaluate(() => {
    const all = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("All ·"));
    all?.click();
  });
  await page.waitForFunction(() => document.querySelectorAll("[data-gallery-item]").length === 2);
  await page.focus("[data-gallery-item]");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      document.querySelector('[role="dialog"][aria-modal="true"]') &&
      document.activeElement?.textContent.trim() === "Close",
    { timeout: 60000 },
  );
  if (!(await page.$('[role="dialog"] input[aria-label="Tiling"]')))
    throw new Error("gallery dialog controls not localized");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  if (!(await page.evaluate(() => !!document.querySelector('[role="dialog"]')?.contains(document.activeElement))))
    throw new Error("gallery dialog Tab escaped modal");
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => !document.querySelector('[role="dialog"]') && document.activeElement?.matches("[data-gallery-item]"),
  );
  await page.goto(new URL("part-viewer.html", url).toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(
    () => document.documentElement.lang === "en" && document.title === "LABS — Part and material",
  );
  await page.waitForFunction(
    () =>
      document.querySelector("[data-part-name]")?.textContent.includes("No part loaded") &&
      document.querySelector("[data-maps-name]")?.textContent.includes("No material loaded"),
  );
  if (assets?.invalidStl) {
    await (await page.$("[data-part-input]")).uploadFile(assets.invalidStl);
    await page.waitForFunction(() =>
      /Invalid binary STL|Part must be a binary STL/.test(document.querySelector('[role="alert"]')?.textContent ?? ""),
    );
    await page.select("[data-language]", "ru");
    await page.waitForFunction(() =>
      /Некорректный бинарный STL|Деталь должна быть бинарным STL/.test(
        document.querySelector('[role="alert"]')?.textContent ?? "",
      ),
    );
    await page.select("[data-language]", "en");
    await page.waitForFunction(() =>
      /Invalid binary STL|Part must be a binary STL/.test(document.querySelector('[role="alert"]')?.textContent ?? ""),
    );
  }
  if (assets) {
    await (await page.$("[data-part-input]")).uploadFile(assets.stl);
    await page.waitForFunction(
      () =>
        !document.querySelector('[role="alert"]') &&
        document.querySelector("[data-part-name]")?.textContent.includes("parts4-iso7089-m8.stl") &&
        document.querySelector("[data-part-name]")?.textContent.includes("16.0 × 16.0 × 1.6 mm"),
    );
    await (await page.$("[data-maps-input]")).uploadFile(assets.zip);
    await page.waitForFunction(
      () =>
        document.querySelector("[data-maps-name]")?.textContent.includes("Galvanized steel · 25 mm/tile") &&
        document.querySelector("[data-part-mass]")?.textContent.includes("1.825 g (0.232 cm³ × 7.85 g/cm³)"),
      { timeout: 60000 },
    );
    await page.select("[data-language]", "ru");
    await page.waitForFunction(
      () =>
        document.documentElement.lang === "ru" &&
        document.querySelector("[data-part-name]")?.textContent.includes("16.0 × 16.0 × 1.6 мм") &&
        document.querySelector("[data-maps-name]")?.textContent.includes("Оцинкованная сталь · 25 мм/тайл") &&
        document.querySelector("[data-part-mass]")?.textContent.includes("1.825 г (0.232 см³ × 7.85 г/см³)"),
    );
    await page.select("[data-language]", "en");
    await page.waitForFunction(
      () =>
        document.documentElement.lang === "en" &&
        document.querySelector("[data-maps-name]")?.textContent.includes("Galvanized steel · 25 mm/tile") &&
        document.querySelector("[data-part-mass]")?.textContent.includes("1.825 g"),
    );
  }
  return {
    en: true,
    ru: true,
    persisted: true,
    presetsAndVariants: true,
    validationDiagnostics: true,
    nodeSearch: true,
    englishKeyboard: true,
    exportWarnings: true,
    userGraphUnchanged: true,
    gallery: true,
    galleryFilter: true,
    dialogKeyboard: true,
    partViewer: true,
    viewerInvalidStl: !!assets?.invalidStl,
    loadedAssetsLanguageSwitch: !!assets,
  };
}
