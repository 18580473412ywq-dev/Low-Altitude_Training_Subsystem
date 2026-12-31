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
          "v08-review-" + name + ".jpg",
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
    const before = await snapshot();
    await click("editScene");
    await fill("sceneName", "Esc-Test");
    await click("envTab");
    await select("sceneSky", "雨");
    await click("targetTab");
    await click("exactPoint summary");
    await fill("pt-distance", 702);
    await click("assembly");
    await click("editScene");
    await esc();
    await click("editScene");
    assert.equal(await val("sceneName"), "Esc-Test");
    assert.equal(await val("pt-distance"), "702");
    await click("cancelScene");
    await esc();
    assert.ok(await p.isVisible("#sceneBox"));
    assert.equal(await val("pt-distance"), "702");
    await esc();
    await p.waitForSelector("#draftNotice");
    assert.equal(await snapshot(), before);
    const f = await preview();
    assert.equal(await f.inputValue("#sky"), "晴");
    assert.match(await p.innerText("#draftNotice"), /已应用/);
    await f.click("#environmentButton");
    await esc();
    assert.ok(await f.isHidden("#weather"));
    assert.ok(await p.isVisible("#preview"));
    await click("draftNotice");
    await click("cancelScene");
    await click("confirm");
    await click("editScene");
    assert.notEqual(await val("sceneName"), "Esc-Test");
    await esc();
    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    await click("slots button:nth-child(5)");
    await select("model", "pulse");
    await click("install");
    await click("confirm");
    await click("slots button:nth-child(2)");
    const dual = await snapshot();
    let view = await preview();
    await view.waitForFunction("feeds.current?.id==='B'");
    await mode(view, "E");
    await click("experiment");
    const b = await (
      await p.locator("#benchFrame").elementHandle()
    ).contentFrame();
    await b.waitForFunction(
      "typeof bench!=='undefined'&&bench.ready&&bench.kind==='laser'&&!city.pending",
    );
    assert.equal(await b.inputValue("#mountChoice"), "B");
    await b.click("#tuneB");
    await b.fill("#param-biasM", "7");
    await b.click("#paramForm .primary");
    await b.click("#setup");
    assert.ok(await b.isHidden("#equal"));
    await b.selectOption("#mountChoice", "E");
    await shot("setup");
    await esc();
    assert.ok(await p.isVisible("#benchFrame"));
    await click("assembly");
    view = await preview();
    await view.waitForFunction("feeds.current?.id==='E'");
    await click("experiment");
    assert.equal(await b.inputValue("#mountChoice"), "E");
    await click("assembly");
    await click("slots button:nth-child(5)");
    await click("experiment");
    await b.waitForFunction("bench.sides[0].d.range===700");
    assert.equal(await b.evaluate(() => bench.sides[1].d.biasM), 7);
    await click("editScene");
    await fill("sceneName", "未应用的方案");
    await esc();
    await viewport(390, 844);
    await click("experiment");
    await layout(b);
    await shot("mobile");
    await b.selectOption("#compactKind", "radar");
    await b.click("#reset");
    await flush();
    await layout(b);
    assert.equal(await b.evaluate(() => bench.seconds), 0);
    assert.equal(await snapshot(), dual);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Esc retained name, target and weather, discard confirmation, upper layer first, dual lasers, manual mount and B preserved, mobile",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
