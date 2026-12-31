const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path"),
  { pathToFileURL } = require("node:url");

const url = (name) => pathToFileURL(path.join(__dirname, name)).href;
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      hasTouch: true,
      viewport: { width: 1440, height: 900 },
    });
    p.setDefaultTimeout(16000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (id) => p.click("#" + id),
      select = (id, value) => p.selectOption("#" + id, value);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v09-review-" + name + ".jpg",
        ),
        quality: 91,
      });
    const flush = () =>
      p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );

    await p.goto(url("index.html"));
    await p.waitForFunction("studioView.asset.eve");
    await flush();

    const layout = async (frame = p) =>
      assert.ok(
        await frame.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "width " + frame.url().slice(-30),
      );
    const preview = async () => {
      const nav = p.waitForEvent("framenavigated", {
        predicate: (f) => f.url().includes("preview.html"),
      });
      await click("open");
      const f = await nav;
      await f.waitForFunction(
        "typeof last!=='undefined'&&last>0&&city.ready&&!city.pending",
      );
      return f;
    };
    const mode = async (f, id) => {
      await click("devicePicker");
      await p.click('[data-id="' + id + '"]');
      await f.waitForFunction(
        (id) => feeds.current?.id === id && !!feeds.reading,
        id,
      );
    };
    const snapshot = () => p.evaluate(() => JSON.stringify(plan));
    const viewport = async (width, height) => {
      await p.setViewportSize({ width, height });
      await flush();
      await layout();
    };

    const esc = () => p.keyboard.press("Escape");
    const fill = (id, value) => p.fill("#" + id, String(value));
    const val = (id) => p.inputValue("#" + id);

    const edit = async () => {
      await click("editAir");
      await click("slotTab");
      await flush();
    };
    const camera = () => p.evaluate(() => studioView.camera.position.toArray());
    const read = () => p.innerText("#mountCoverage");
    const coord = () =>
      p.evaluate(() => ["X", "Y", "Z"].map((k) => +byId("mount" + k).value));
    const count = () => p.locator("#slotPicker button").count();
    async function drag(start, dx, dy, abort = false) {
      await p.mouse.move(start.x, start.y);
      await p.mouse.down();
      await p.mouse.move(start.x + dx, start.y + dy, { steps: 5 });
      if (abort) await esc();
      await p.mouse.up();
      await flush();
    }
    async function handle(axis, dx, dy, cancel) {
      const { x, y, width, height } = await p
        .locator("#handle-mount" + axis)
        .boundingBox();
      await drag({ x: x + width / 2, y: y + height / 2 }, dx, dy, cancel);
    }
    async function surface(touch = false) {
      const before = await count();
      const view = await camera();
      await click("addMount");
      const { x, y, width, height } = await p.locator("#stage").boundingBox();
      const blank = { x: x + 12, y: y + height * 0.6 };
      await p.mouse.click(blank.x, blank.y);
      assert.match(await p.innerText("#mountReadout"), /未选中/);
      assert.equal(await count(), before);
      await esc();
      assert(await p.isVisible("#airBox"));
      assert(await p.isHidden("#autoMount"));
      await click("addMount");
      const hit = await p.evaluate(() => {
        const rect = byId("stage").getBoundingClientRect();
        for (let i = 0; i < 20; i++)
          for (let j = -6; j <= 6; j++) {
            const x = Math.round(rect.left + rect.width * (0.5 + j * 0.04));
            const y = Math.round(
              rect.top + rect.height * (0.5 + (i % 2 ? 1 : -1) * i * 0.02),
            );
            if (document.elementFromPoint(x, y)?.tagName !== "CANVAS") continue;
            const xyz = studioView.surface(x, y);
            if (xyz) return { x, y, xyz };
          }
      });
      assert(hit);
      await drag(hit, 20, 0);
      assert.notDeepEqual(await camera(), view);
      await click("airHome");
      assert.equal(await count(), before);
      if (touch) await p.touchscreen.tap(hit.x, hit.y);
      else await p.mouse.click(hit.x, hit.y);
      await flush();
      assert.equal(await count(), before + 1);
      assert.deepEqual(await coord(), hit.xyz);
      assert.deepEqual(await camera(), view);
      assert.match(await read(), /空位/);
      assert(await p.isVisible("#handle-mountX"));
      return blank;
    }
    const original = await snapshot();
    await edit();
    const view = await camera();
    const blank = await surface();
    const pos = await coord();
    await click("relocate");
    const pt = await p.evaluate(() => {
      const r = byId("stage").getBoundingClientRect();
      for (let i = 0; i < 80; i++) {
        const x = Math.round(r.left + r.width * 0.54),
          y = Math.round(r.top + r.height * 0.4 + i);
        if (studioView.surface(x, y)) return { x, y };
      }
    });
    await p.mouse.click(pt.x, pt.y);
    assert.notDeepEqual(await coord(), pos);
    assert.equal(await count(), 5);
    await click("undoMount");
    assert.deepEqual(await coord(), pos);
    await click("moveTool");
    await click("turnTool");
    await p.keyboard.down("Shift");
    await handle("Yaw", 30, 0);
    await p.keyboard.up("Shift");
    assert.equal(+(await val("mountYaw")), 3);
    await click("undoMount");
    await click("moveTool");
    await handle("X", 32, 0);
    const changed = await coord();
    assert.notEqual(changed[0], pos[0]);
    assert.deepEqual(changed.slice(1), pos.slice(1));
    assert.deepEqual(await camera(), view);
    assert.deepEqual(
      await p.evaluate(() =>
        studioView.mounts.children.at(-1).position.toArray(),
      ),
      changed,
    );

    await click("undoMount");
    assert.deepEqual(await coord(), pos);
    await click("moveTool");
    await handle("Y", 0, -23, true);
    assert.deepEqual(await coord(), pos);
    assert(await p.isVisible("#airBox"));
    await click("moveTool");
    await handle("Z", 21, 10);
    assert.notEqual((await coord())[2], pos[2]);
    await p.keyboard.press("Control+z");
    assert.deepEqual(await coord(), pos);
    await drag(blank, 65, 14);
    assert.notDeepEqual(await camera(), view);
    assert.deepEqual(await coord(), pos);
    await click("airHome");
    await click("precision summary");
    await fill("mountX", "1.125");
    assert.equal(
      await p.evaluate(() => studioView.mounts.children.at(-1).position.x),
      1.125,
    );
    await click("turnTool");
    await fill("mountPitch", "5");
    assert.match(await p.innerText("#mountReadout"), /俯仰 5°/);
    await handle("Pitch", 0, -10);
    assert.equal(+(await val("mountPitch")), 15);
    await click("mountProps summary");
    await select("mountType", "in");
    assert(await p.isDisabled("#turnTool"));
    await click("undoMount");
    assert.equal(await val("mountType"), "out");
    await click("precision summary");
    await click("addMount");
    await click("autoMount");
    assert(await p.isDisabled("#addMount"));
    await click("mountProps summary");
    for (let i = 0; i < 5; i++) await click("removeMount");
    assert(await p.isDisabled("#removeMount"));
    await click("undoMount");
    assert.equal(await count(), 2);
    await click("cancelAir");
    assert.equal(await snapshot(), original);
    console.log(
      "PASS Eve surface, miss, drag exclusion, axes, pitch, cancel drag, undo, precision, limits, rollback",
    );

    await viewport(390, 844);
    await select("plane", "kite");
    await edit();
    await surface(true);
    await layout();
    assert(
      await p
        .locator("#airBox")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );

    await select("trial", "laser");
    assert.match(await read(), /激光/);
    await p.tap("#coverageInfo summary");
    assert.match(await p.innerText("#coverageNote"), /3:2/);
    await shot("trial");
    const kite = await coord();
    await click("saveAir");
    await click("confirm");
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    assert.deepEqual(
      await p.evaluate(() => analysis.frame.slots.at(-1).xyz),
      kite,
    );
    assert.ok(await p.isEnabled("#open"));
    assert.deepEqual(await p.evaluate(() => previewConfig().items), []);
    assert.equal(
      await p.evaluate(() => analysis.fit[analysis.frame.slots.at(-1).id]),
      null,
    );
    console.log("PASS Kite surface, 390px layout, saved custom mount", kite);

    await viewport(1280, 720);
    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    await edit();
    const pick = (n) => click("slotPicker button:nth-child(" + n + ")");
    await pick(4);
    assert.match(await read(), /无定向/);
    await pick(2);
    assert.match(await read(), /2 \/ 3/);
    await click("turnTool");

    const start = await camera();
    await handle("Yaw", 90, 0);
    assert.equal(+(await val("mountYaw")), 90);
    assert.match(await read(), /0 \/ 3/);
    await click("coverageInfo summary");
    assert.match(await p.innerText("#coverageNote"), /视场外/);
    assert.deepEqual(await camera(), start);
    await shot("yaw");
    await click("undoMount");
    assert.match(await read(), /2 \/ 3/);
    await click("turnTool");
    await handle("Yaw", 90, 0);
    await pick(1);
    await click("saveAir");
    assert.match(
      await p.innerText("dialog[open]"),
      /B 位 · 激光测距 2\/3 → 0\/3/,
    );
    await esc();
    await pick(4);
    await click("saveAir");
    assert.match(
      await p.innerText("dialog[open]"),
      /B 位 · 激光测距 2\/3 → 0\/3/,
    );
    await p.click(".coverageWarning summary");
    assert.match(await p.innerText("dialog[open]"), /视场外/);
    await shot("warning");
    await click("confirm");
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    await edit();
    await pick(2);
    assert.equal(+(await val("mountYaw")), 90);
    assert.match(await read(), /0 \/ 3/);
    await esc();
    const f = await preview();
    await mode(f, "B");
    assert.equal(await f.evaluate(() => feeds.reading.hits.length), 0);

    await click("assembly");
    await p.evaluate(() => {
      plan.scenes[plan.scenario].targets = [];
      update();
    });
    await edit();
    await pick(2);
    assert.match(await read(), /场景无目标/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS custom laser 2/3 -> 0/3 after 90 deg yaw, undo, reload, cockpit 0, inertial and no targets",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
