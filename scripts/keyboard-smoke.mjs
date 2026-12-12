// End-to-end graph interaction: after loading a minimal fixture, every edit uses keyboard events.
export async function checkKeyboardGraph(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__store && window.__studio, { timeout: 60000 });
  await page.evaluate(() => {
    const store = window.__store.getState();
    store.setUi({ graphOpen: true });
    store.loadMaterial({
      schema: "procmat/1",
      id: "keyboard-test",
      name: "Keyboard test",
      category: "Test",
      nodes: [{ id: "out", type: "output", pos: [400, 40] }],
    });
  });
  await page.waitForSelector("[data-add-node]");
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const tabTo = async (selector) => {
    for (let i = 0; i < 200; i++) {
      if (await page.evaluate((s) => document.activeElement?.matches(s), selector)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Tab не достигает ${selector}`);
  };
  const graph = () => page.evaluate(() => window.__store.getState().graph);
  await page.focus("[data-add-node]");
  await page.keyboard.press("Enter");
  await page.waitForSelector("[data-menu] input");
  await page.keyboard.type("input.value");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches('[data-node-head="n1"]'));
  let g = await graph();
  assert(g.nodes.find((n) => n.id === "n1")?.type === "input.value", "узел не добавлен");
  const x = g.nodes.find((n) => n.id === "n1").pos[0];
  await page.keyboard.press("ArrowRight");
  g = await graph();
  assert(g.nodes.find((n) => n.id === "n1").pos[0] === x + 10, "узел не перемещён");
  await page.keyboard.down("Control");
  await page.keyboard.press("z");
  await page.keyboard.up("Control");
  assert((await graph()).nodes.find((n) => n.id === "n1").pos[0] === x, "Ctrl+Z не отменяет перемещение");
  await page.keyboard.down("Control");
  await page.keyboard.down("Shift");
  await page.keyboard.press("z");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
  assert((await graph()).nodes.find((n) => n.id === "n1").pos[0] === x + 10, "Ctrl+Shift+Z не повторяет перемещение");
  await tabTo('input[aria-label="Значение, число"]');
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.type("0.7");
  assert((await graph()).nodes.find((n) => n.id === "n1").params?.value === 0.7, "параметр не изменён с клавиатуры");
  await tabTo('[data-port="out"][data-node="n1"]');
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  assert((await graph()).nodes.find((n) => n.id === "out").in?.baseColor === undefined, "Escape изменил граф");
  await page.keyboard.press("Enter");
  await tabTo('[data-port="in"][data-node="out"][data-sock="baseColor"]');
  await page.keyboard.press("Enter");
  g = await graph();
  const source = g.nodes.find((n) => n.id === "out").in?.baseColor;
  assert(source?.startsWith("n1."), `связь не создана: ${source}`);
  await page.keyboard.press("Delete");
  assert((await graph()).nodes.find((n) => n.id === "out").in?.baseColor === undefined, "вход не отсоединён");
  // Start at the input this time and replace it from the output.
  await page.keyboard.press("Enter");
  await tabTo('[data-port="out"][data-node="n1"]');
  await page.keyboard.press(" ");
  assert(
    (await graph()).nodes.find((n) => n.id === "out").in?.baseColor === source,
    "обратное направление связи не работает",
  );
  await tabTo("[data-add-node]");
  await page.keyboard.press("Enter");
  await page.keyboard.type("math.op");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.matches('[data-node-head="n2"]'));
  await tabTo('[data-port="out"][data-node="n2"]');
  await page.keyboard.press("Enter");
  await tabTo('[data-port="in"][data-node="n2"][data-sock="a"]');
  await page.keyboard.press("Enter");
  const msg = await page.$eval('[role="status"]', (el) => el.textContent);
  assert(msg.includes("цикл"), `цикл не отклонён: ${msg}`);
  assert(!(await graph()).nodes.find((n) => n.id === "n2").in?.a, "циклическая связь создана");
  await page.keyboard.press("Escape");
  await tabTo('[data-node-head="n1"]');
  await page.keyboard.press("Delete");
  g = await graph();
  assert(
    !g.nodes.find((n) => n.id === "n1") && !g.nodes.find((n) => n.id === "out").in?.baseColor,
    "удаление узла не удалило связи",
  );
  await page.waitForFunction(() => document.activeElement?.matches("[data-add-node]"));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.matches("[data-add-node]"));
  return {
    added: true,
    moved: true,
    connected: true,
    disconnected: true,
    canceled: true,
    cycleRejected: true,
    deleted: true,
    focusRestored: true,
    undoRedo: true,
    parameter: true,
  };
}

export async function checkPointerGraph(page) {
  await page.evaluate(() =>
    window.__store.getState().loadMaterial({
      schema: "procmat/1",
      id: "pointer-test",
      name: "Pointer test",
      category: "Test",
      nodes: [
        { id: "n1", type: "math.op", pos: [40, 40] },
        { id: "n2", type: "math.op", pos: [280, 40], in: { a: "n1.value" } },
        { id: "out", type: "output", pos: [520, 40] },
      ],
    }),
  );
  await page.waitForSelector('[data-node-head="n2"]');
  await new Promise((r) => setTimeout(r, 300));
  const drag = async (from, to) => {
    const a = await (await page.$(from)).boundingBox(),
      b = await (await page.$(to)).boundingBox();
    if (!a || !b) throw new Error("мышь: порт не виден");
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
  };
  await drag('[data-port="out"][data-node="n2"]', '[data-port="in"][data-node="out"][data-sock="baseColor"]');
  let graph = await page.evaluate(() => window.__store.getState().graph);
  if (!graph.nodes.find((n) => n.id === "out").in?.baseColor?.startsWith("n2."))
    throw new Error("мышь: связь не создана");
  await drag('[data-port="in"][data-node="n2"][data-sock="a"]', '[data-port="in"][data-node="n1"][data-sock="a"]');
  graph = await page.evaluate(() => window.__store.getState().graph);
  if (graph.nodes.find((n) => n.id === "n2").in?.a !== "n1.value")
    throw new Error("мышь: потеряна связь после отказа цикла");
  return { dragConnect: true, invalidRelinkPreserved: true };
}
