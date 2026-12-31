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
          "v08-" + name + ".jpg",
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
    await shot("assembly");
    const navX = () =>
      p.locator("#assembly").evaluate((el) => el.getBoundingClientRect().x);
    const navAt = await navX();
    await click("editScene");
    assert.equal(navAt, await navX());
    await click("assembly");
    assert.ok(!(await p.locator("#editScene.pending").count()));
    await click("openPlan");
    await shot("plan");
    await p.keyboard.press("Escape");
    await click("editAir");
    await click("slotTab");
    await flush();
    assert.ok(!(await p.isVisible("#mountX")));
    await shot("mount");
    await click("precision summary");
    await p.fill("#mountX", "1");
    await click("saveAir");
    assert.equal(await p.locator("dialog:modal").count(), 1);
    await p.keyboard.press("Escape");
    assert.equal(await p.inputValue("#mountX"), "1");
    await click("cancelAir");
    await viewport(1280, 720);
    await shot("720");
    await click("editScene");
    await p.fill("#sceneName", "海湾巡检");
    await click("envTab");
    await select("sceneSky", "雨");
    await select("sceneHour", "21");
    await shot("scene");
    await click("targetTab");
    await shot("points");
    await click("exactPoint summary");
    await p.fill("#pt-distance", "310");
    await click("assembly");
    assert.equal(await p.locator("#editScene.pending").count(), 1);
    await click("editScene");
    assert.equal(await p.inputValue("#pt-distance"), "310");
    assert.ok(await p.isVisible("#pt-distance"));
    await click("baseTab");
    assert.equal(await p.inputValue("#sceneName"), "海湾巡检");
    await click("saveScene");
    await p.waitForFunction("analysis.env.name==='海湾巡检'");
    const saved = await snapshot();
    let f = await preview();
    assert.equal(await f.inputValue("#sky"), "雨");
    await mode(f, "A");
    await shot("preview");
    await f.click("#pure");
    await p.waitForSelector("body.clean");
    await shot("pure");
    await p.keyboard.press("Escape");
    await p.waitForSelector("body:not(.clean)");
    assert.ok(await p.isVisible("#preview"));
    await f.click("#pure");
    await f.click("#leavePure");
    await f.click("#environmentButton");
    await f.selectOption("#hour", "12");
    await click("experiment");
    const b = await (
      await p.locator("#benchFrame").elementHandle()
    ).contentFrame();
    await b.waitForFunction(
      "typeof bench!=='undefined'&&bench.ready&&!city.pending&&bench.seconds>0",
    );
    await b.click("#reset");
    assert.equal(await b.inputValue("#hour"), "21");
    assert.equal(await b.inputValue("#sky"), "雨");
    assert.match(await b.innerText("#selectedScene"), /海湾巡检/);
    assert.equal(await b.locator("#scenario option").count(), 2);
    await b.click("#tuneB");
    await b.fill("#param-gainDb", "15");
    await b.click("#paramForm .primary");
    await b.click("#zoom");
    await flush();
    await shot("compare");
    await b.click("#setup");
    await b.selectOption("#hour", "14");
    await b.click("#setup");
    await click("assembly");
    assert.equal(await snapshot(), saved);
    f = await preview();
    await f.waitForFunction("feeds.current?.id==='A'&&hour.value==='12'");
    await viewport(390, 844);
    await layout(f);
    await shot("mobile-preview");
    await click("experiment");
    await b.waitForFunction(
      "bench.sides[1].d.gainDb===15&&bench.paused&&document.getElementById('hour').value==='14'",
    );
    await layout(b);
    await shot("mobile-compare");
    for (const kind of [
      "night",
      "thermal",
      "radar",
      "inertial",
      "rgb",
      "laser",
    ]) {
      await b.selectOption("#compactKind", kind);
      await flush();
      await layout(b);
    }
    await click("editScene");
    await click("taskTab");
    await layout();
    await shot("mobile-scene");
    await click("assembly");
    await select("plane", "kite");
    assert.ok(await p.isEnabled("#open"));
    assert.deepEqual(await p.evaluate(() => previewConfig().items), []);
    assert.ok(await p.isVisible("#noCabin"));
    await select("plane", "eve");
    assert.equal(await snapshot(), saved);
    await viewport(1440, 900);
    await click("experiment");
    await b.click("#radar");
    await b.click("#pause");
    await b.waitForFunction("bench.seconds>.1");
    await click("assembly");
    await p.waitForTimeout(250);
    const now = await b.evaluate(() => bench.seconds);
    await p.waitForTimeout(350);
    assert.equal(await b.evaluate(() => bench.seconds), now);
    assert.ok(await b.evaluate(() => !bench.sound.voice));
    await select("model", "far");
    await click("install");
    await click("confirm");
    await select("mission", "cold");
    await click("experiment");
    await b.click("#night");
    await b.waitForFunction(
      "bench.sides[0].d.range===1200&&document.getElementById('sky').value==='雪'",
    );
    assert.equal(await b.evaluate(() => bench.sides[1].d.gainDb), 15);
    await b.click("#setup");
    await shot("settings");
    await p.keyboard.press("Escape");
    await b.click("#details");
    await p.keyboard.press("Escape");
    assert.ok(await p.isVisible("#benchFrame"));
    await click("assembly");
    await select("plane", "kite");
    await select("mission", "night");
    await viewport(1280, 720);
    assert.ok(await p.isVisible("#quickIssue"));
    await shot("issue");
    await click("openPlan");
    assert.match(await p.innerText("#suggest"), /1.6 kg/);
    await p.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    console.log(
      "PASS shared assembly, scene draft, confirmation, inherited weather, restored preview, clean mode, independent experiment, 6 modes, suspension, 3 layouts",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
