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
    p.setDefaultTimeout(35000);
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
          "v010-" + name + ".jpg",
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
    const capture = async (name) => {
      await flush();
      await shot((name.startsWith("review-")||name==="picker"?"finish-":"layout-") + name);
    };
    const fit = async (selector, frame = p) => {
      await layout(frame);
      const overflow = await frame
        .locator(selector)
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 1,
            )
            .map((n) => n.id || n.className),
        );
      assert.deepEqual(overflow, [], selector);
    };
    const at = async (width, height) => {
      await p.setViewportSize({ width, height });
      await flush();
    };
    const targets = (i) =>
      p
        .locator("#pointList button")
        .nth(i - 1)
        .click();
    const value = (id) => p.innerText("#" + id);
    const operationList = () =>
      p.locator("#bestPlan .operation").allTextContents();
    await capture("assembly");
    await click("more");
    assert.equal(await p.locator("a[href^='preview.html']").count(), 0);
    assert.doesNotMatch(await value("tools"), /光学/);
    await p.keyboard.press("Escape");
    const base = await snapshot();
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
    ]) {
      await at(width, height);
      await click("openPlan");
      await select("strategy", "fewest");
      assert.match(await value("bestPlan"), /无需改装/);
      assert.deepEqual(await operationList(), []);
      assert(!(await p.isVisible("#propose")));
      await select("strategy", "light");
      assert.deepEqual(await operationList(), [
        "拆卸AB",
        "替换CR-S 近距",
        "替换DIM-S 轻型",
      ]);
      assert.deepEqual(await p.locator("#bestPlan .metric").allTextContents(), [
        "调整后载荷1 kg",
        "功耗24 W",
      ]);
      await fit("#planBox,#bestPlan,.operation");
      if (width === 1440) await capture("plan");
      if (width === 390) await capture("plan-mobile");
      await click("propose");
      assert.match(await value("detail"), /待拆卸\s+A\s+NV-4/);
      assert.match(await value("detail"), /失去能力\s+夜视、热成像/);
      await fit("#confirmBox,#detail,.operation");
      if (width === 1440) await capture("review-confirm");
      assert.equal(await p.locator(".singleSide:visible").count(), 0);
      await click("allRows");
      assert.equal(await p.locator(".singleSide:visible").count(), 2);
      assert.equal(await p.locator(".singleSide tr:first-child th").count(), 4);
      await click("cancel");
      await click("closePlan");
      assert.equal(await snapshot(), base);
      await select("mission", "night");
      await click("openPlan");
      await select("strategy", "fewest");
      assert.deepEqual(await operationList(), ["替换ANV-9 远距"]);
      await fit("#planBox,.operation");
      await click("closePlan");
      await select("mission", "routine");
      await click("editScene");
      await click("targetTab");
      await select("coverageDevice", "C");
      await targets(3);
      if (!(await p.isVisible("#pt-bearing")))
        await p.click("#exactPoint summary");
      assert.equal(await value("slant"), "斜距 582.8 m");
      assert.equal(await value("detection"), "✓ 预计检出");
      assert.equal(
        await p.locator("#coverageDevice option:checked").textContent(),
        "C 位 · R-12 扫描",
      );
      assert.deepEqual(
        await p.locator("#coverageSpecs .metric").allTextContents(),
        ["量程1,200 m", "水平视场92°"],
      );
      await fit(
        "#sceneBox,#plotSpecs,#targetPage,#coverageResult,#pointFields",
      );
      if (width === 1440) await capture("target");
      if (width === 1280) await capture("target-720");
      if (width === 390) {
        await p.click("#exactPoint summary");
        await capture("target-mobile");
      }
      await p.tap("#plotHelp summary");
      assert.match(await value("plotNote"), /水平扇区/);
      assert.doesNotMatch(await value("plotNote"), /3:2|遮挡/);
      await select("coverageDevice", "B");
      assert.match(await value("plotNote"), /3:2/);
      assert.match(await value("detection"), /测温超过上限/);
      await targets(1);
      assert.match(await value("targetId"), /T1/);
      assert.match(await value("detection"), /预计检出/);
      await p.tap("#plotHelp summary");
      await select("coverageDevice", "C");
      await targets(3);
      const position = async () =>
        p
          .locator("#targetId,#slant,#detection")
          .evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().left));
      const before = await position();
      const r = await p.locator("#plot").boundingBox();
      const move = (x, y) =>
        p.mouse.move(r.x + x * r.width, r.y + y * r.height);
      await move(0.517, 0.385);
      await p.mouse.down();
      await move(0.5, 0.145);
      assert.match(await value("detection"), /超出量程/);
      assert.deepEqual(await position(), before);
      await move(0.66, 0.5);
      assert.match(await value("detection"), /视场外/);
      await move(0.5, 0.36);
      await p.mouse.up();
      assert.match(await value("detection"), /预计检出/);
      assert.notEqual(await value("slant"), "斜距 582.8 m");
      await click("assembly");
      assert.equal(await snapshot(), base);
      await p.evaluate(() => apply(Lab.initial(), ""));
      console.log(
        "PASS",
        width,
        "plan 0/1/4, retained risks, thermal/radar, drag, fixed columns, draft isolation",
      );
    }
    await at(1440, 900);
    const f = await preview();
    await mode(f, "C");
    await f.click("#readings");
    assert.match(await f.innerText("#readRows"), /参考斜距.*测量/s);
    await capture("review-readings");
    await fit("#inspection,#readRows,.readTarget", f);
    await f.click("#closeReadings");
    await click("devicePicker");
    await p.click('[data-id=""]');
    await f.waitForFunction("!feeds.current&&!el('optics').hidden");
    await f.click("#parameterButton");
    await f.selectOption("#glass", "clear");
    await f.click("#viewButton");
    await f.selectOption("#perspective", "chase");
    await f.evaluate(() => {
      el("gain").value = 137;
      el("gain").dispatchEvent(new Event("input", { bubbles: true }));
      orbit = 1.21;
      zoom = 1.36;
    });
    await f.click("#viewButton");
    await mode(f, "A");
    await click("devicePicker");
    await p.click('[data-id=""]');
    await f.waitForFunction("!feeds.current&&el('glass').value==='clear'");
    await click("assembly");
    assert.equal(await snapshot(), base);
    await click("mute");
    const restored = await preview();
    await restored.waitForFunction(
      "glass.value==='clear' && perspective.value==='chase' && zoom===1.36 && orbit===1.21 && el('gain').value==='137'",
    );
    await click("devicePicker");
    await capture("picker");
    await p.keyboard.press("Escape");
    assert(await p.evaluate(() => sound.muted));
    await restored.click("#pure");
    await restored.click("#leavePure");
    await click("assembly");
    await select("mission", "fire");
    await click("editScene");
    await click("targetTab");
    await select("coverageDevice", "B");
    assert.match(await value("rating"), /68 °C 超出设备工作温度/);
    await click("assembly");
    await p.evaluate(() => {
      const a = Lab.initial();
      a.fits.eve = { A: "color", B: "laser", C: null, D: "imu" };
      apply(a, "");
    });
    await click("editScene");
    await click("targetTab");
    await p.tap("#plotHelp summary");
    for (const id of ["A", "B"]) {
      await select("coverageDevice", id);
      assert.match(await value("plotNote"), /3:2.*未计遮挡/);
    }
    await p.tap("#plotHelp summary");
    await click("assembly");
    await p.evaluate(() => {
      const a = Lab.initial();
      a.fits.eve = { A: null, B: null, C: null, D: "imu" };
      apply(a, "");
    });
    await click("editScene");
    await click("targetTab");
    assert.match(await value("detection"), /无外部设备/);
    assert(!(await p.isVisible("#coverageSpecs")));
    await click("assembly");
    const longName = "LongRangeRadarModelName12345";
    await p.evaluate((name) => {
      const state = Lab.initial();
      state.custom.user1 = { ...Lab.stock.short, name, kg: 0.2 };
      state.fits.eve.C = null;
      apply(Lab.load(Lab.pack(state)), "");
    }, longName);
    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [390, 844],
    ]) {
      await at(width, height);
      await click("openPlan");
      await select("strategy", "light");
      assert((await operationList()).includes("安装C" + longName));
      await fit("#planBox,.operation,.operation span");
      if (width === 390) await capture("install-mobile");
      await click("closePlan");
    }
    await p.evaluate(() => apply(Lab.initial(), ""));
    await select("plane", "kite");
    await select("mission", "night");
    const kite = await snapshot();
    const general = await preview();
    assert.equal(await general.inputValue("#hour"), "21");
    assert.deepEqual(
      await general.evaluate(() => [
        payload.airframe,
        payload.items.length,
        feeds.current,
      ]),
      ["kite", 0, null],
    );
    await click("devicePicker");
    assert.equal(await p.locator("#modes button").count(), 0);
    assert.match(await value("modes"), /无座舱.*Eve/);
    await capture("kite");
    await p.keyboard.press("Escape");
    await general.click("#parameterButton");
    assert(await general.isVisible("#glass"));
    await fit("header,#parameters", general);
    await click("assembly");
    assert.equal(await snapshot(), kite);
    console.log(
      "PASS long model, empty mount installation, one optics entry, parameters, pilot/exterior, Eve devices and Kite optics only",
    );
    await click("save");
    await p.fill("#schemeName", "夜间方案演示名称长度与换行测试");
    await click("confirm");
    await click("manage");
    assert.deepEqual(
      await p.locator("#libraryList .metric b").allTextContents(),
      await p.evaluate(() => [analysis.frame.name, analysis.env.name]),
    );
    await fit("#libraryBox,.saved,.savedContext");
    await click("closeLibrary");
    await p.goto(url("compare.html"));
    await p.waitForFunction(
      "typeof bench!=='undefined'&&bench.ready&&!city.pending&&bench.seconds>0",
    );
    for (const k of ["night", "radar"]) {
      await select("compactKind", k);
      await click("reset");
      await flush();
      await click("details");
      assert(!(await p.isVisible("#snapshotInfo")));
      await p.tap("#stamp");
      const info = await value("snapshotInfo");
      assert.match(info, /Eve/);
      assert.equal(info.includes("雾强"), k === "night");
      await fit("#all,#snapshotInfo,#rows");
      await click("close");
    }
    console.log(
      "PASS narrow library and touch snapshot details, mode-specific conditions",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
