// Browser check uses an isolated context so language preference does not leak into other smoke tests.
export async function checkLanguage(page, url) {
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
  return {
    en: true,
    ru: true,
    persisted: true,
    nodeSearch: true,
    englishKeyboard: true,
    exportWarnings: true,
    userGraphUnchanged: true,
  };
}
