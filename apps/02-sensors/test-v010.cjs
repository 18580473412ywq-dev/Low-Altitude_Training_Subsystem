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
    const viewport = async (width, height) => {
      await p.setViewportSize({ width, height });
      await flush();
      await layout();
    };

    const esc = () => p.keyboard.press("Escape");
    const fill = (id, value) => p.fill("#" + id, String(value));
    const val = (id) => p.inputValue("#" + id);

    const Lab = require("./catalogue.js"),
      sample = require("./example-v07.json");
    const st = Lab.load(sample);
    assert.equal(Lab.fov(Lab.stock.color), 68);
    assert.deepEqual(Lab.load(structuredClone(Lab.pack(st))), st);
    const lens = {
      ...Lab.stock.color,
      name: "深度测试",
      focusM: 220,
      opticalZoom: 2,
      resolution: "640×360",
    };
    st.custom["user101"] = lens;
    st.fits.frame7.A = "user101";
    assert.deepEqual(
      Lab.load(JSON.parse(JSON.stringify(Lab.pack(st)))).custom.user101,
      lens,
    );
    assert.throws(() => Lab.validate({ ...lens, focusM: -10 }));
    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    const original = await snapshot();
    let f = await preview();
    const wait = async () =>
      f.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    const reading = () => f.evaluate(() => feeds.reading);
    await mode(f, "A");
    const base = await reading();
    console.log(
      "rgb",
      base.targets.map((t) => [t.id, t.depth, t.pixels, t.detail]),
    );
    assert(base.targets.some((t) => t.resolved));
    await f.click("#parameterButton");
    await f.selectOption("#lockFocus", "T1");
    await wait();
    assert.equal(
      +(await f.inputValue("#focusM")),
      Math.round(base.targets[0].depth),
    );
    await f.selectOption("#lockFocus", "T2");
    await wait();
    await shot("before");
    await f.fill("#opticalZoom", "3");
    await wait();
    assert((await reading()).targets.length < base.targets.length);
    await shot("zoom");
    await click("assembly");
    f = await preview();
    await f.waitForFunction("feeds.current?.id==='A'&&!!feeds.reading");
    assert.equal(+(await f.inputValue("#opticalZoom")), 3);
    assert.equal(await f.inputValue("#lockFocus"), "T2");
    await f.click("#parameterButton");
    await f.click("#reset");
    await wait();
    assert.equal(+(await f.inputValue("#opticalZoom")), 1);
    await f.click("#blockTarget");
    await wait();
    assert(!(await reading()).targets.some((t) => t.id === "T1"));
    await shot("board");
    await f.click("#readings");
    assert.match(await f.innerText("#readRows"), /挡板遮挡/);
    await shot("blocked");
    await f.click("#closeReadings");
    await f.click("#blockTarget");
    await wait();
    assert((await reading()).targets.some((t) => t.id === "T1"));
    await f.selectOption("#resolution", "320×180");
    await wait();
    assert((await reading()).targets.some((t) => !t.resolved));
    await f.click("#parameterButton");
    await mode(f, "B");
    const beam = async (u, v) => {
      const r = await f.locator("#right").boundingBox();
      await p.mouse.click(r.x + r.width * u, r.y + r.height * v);
      await wait();
      return (await reading()).active;
    };
    const near = await beam(0.5, 0.84);
    console.log("active", near);
    assert(await f.isVisible("#beam"));
    assert.equal(
      await f.locator("#beam").evaluate((e) => getComputedStyle(e).position),
      "absolute",
    );
    assert.equal(near.state, "命中");
    assert(near.distance > 0);
    // Use the actual loaded tiles. Place test points just in front of and behind a surface.
    const surfaces = await f.evaluate(() => {
      const found = {};
      for (let i = 0; i < 24 && Object.keys(found).length < 2; i++) {
        const dir = new T.Vector3(
          0.75 * Math.sin(i),
          -1,
          0.75 * Math.cos(i),
        ).normalize();
        const hit = Sight.nearest(pos, dir);
        if (!hit.label || found[hit.label]) continue;
        const pair = [-1, 1].map((offset) => {
          const distance = hit.distance + offset;
          const p = pos.clone().addScaledVector(dir, distance);
          return { x: p.x, y: p.y, z: p.z, distance, miss: "" };
        });
        Sight.visibility(pair, { position: pos });
        found[hit.label] = pair.map((t) => t.miss);
      }
      return found;
    });
    console.log("city surfaces", surfaces);
    assert.deepEqual(surfaces, {
      建筑: ["", "建筑遮挡"],
      地面: ["", "地面遮挡"],
    });
    await shot("laser");
    const sky = await beam(0.5, 0.02);
    console.log("sky", sky);
    assert.equal(sky.state, "无命中");
    const test = await f.evaluate(() =>
      [999.99, 1000, 1000.01].map(
        (distance) =>
          Sight.reading(
            { distance, state: "命中" },
            { range: 1000, errorM: 0, biasM: 0 },
          ).state,
      ),
    );
    assert.deepEqual(test, ["命中", "命中", "超量程"]);
    await f.click("#reset");
    await wait();
    assert.equal((await reading()).active, undefined);
    await f.click("#pure");
    await f.click("#leavePure");
    await mode(f, "A");
    await viewport(390, 844);
    await f.click("#parameterButton");
    await wait();
    await layout(f);
    await shot("mobile");
    await click("assembly");
    assert.equal(await snapshot(), original);
    console.log(
      "PASS preview zoom, lock, resolution, board, surface beam, sky, bounds, reset, isolation",
    );
    await viewport(1440, 900);
    await p.goto(url("compare.html"));
    await p.waitForFunction(
      "bench.ready&&!city.pending&&bench.sides[0].time>0",
    );
    await click("reset");
    await click("rgb");
    await flush();
    const equal = async () => {
      await click("setup");
      await click("experimentTools summary");
      await click("equal");
      await flush();
    };
    const tune = async (k, v) => {
      await click("tuneB");
      if (k === "resolution") await select("param-" + k, v);
      else await fill("param-" + k, v);
      await click("paramForm .primary");
      await flush();
    };
    const difference = () =>
      p.evaluate(() => {
        const [a, b] = bench.sides;
        const img = (s) =>
          s.g.getImageData(0, 0, s.canvas.width, s.canvas.height).data;
        const x = img(a),
          y = img(b);
        let sum = 0;
        for (let i = 1; i < x.length; i += 4) sum += Math.abs(x[i] - y[i]);
        return (sum * 4) / x.length;
      });
    await equal();
    assert.equal(await difference(), 0);
    for (const [k, v] of [
      ["resolution", "320×180"],
      ["focusM", 90],
      ["opticalZoom", 3],
    ]) {
      await tune(k, v);
      const diff = await difference();
      console.log(k, diff, await p.innerText("#diff"));
      assert(diff > 0.05);
      await shot(k);
      if (k === "opticalZoom")
        assert(await p.isVisible(".fovBox:not([hidden])"));
      await equal();
      assert.equal(await difference(), 0);
    }
    await click("setup");
    await click("blockTarget");
    await click("setup");
    await flush();
    assert(
      await p.evaluate(() =>
        bench.sides.every((s) => s.check[0].miss === "挡板遮挡"),
      ),
    );
    await click("reset");
    await flush();
    assert(await p.evaluate(() => bench.sides.every((s) => !s.check[0].miss)));
    await click("laser");
    await flush();
    const r = await p.locator(".screen").first().boundingBox();
    await p.mouse.click(r.x + r.width * 0.5, r.y + r.height * 0.87);
    await flush();
    const pair = await p.evaluate(() =>
      bench.sides.map((s) => s.reading.active),
    );
    console.log("pair", pair);
    assert.equal(pair[0].distance, pair[1].distance);
    assert(Math.abs(pair[1].measured - pair[0].measured - 12) < 0.001);
    await shot("active");
    await tune("range", 500);
    assert.equal(
      await p.evaluate(() => bench.sides[1].reading.active.state),
      "超量程",
    );
    assert.match(await p.innerText("#diff"), /超量程/);
    await click("reset");
    await flush();
    assert(await p.evaluate(() => bench.sides.every((s) => !s.reading.active)));
    await click("setup");
    await click("blockTarget");
    await click("setup");
    await flush();
    assert(
      await p.evaluate(() =>
        bench.sides.every((s) => s.check[0].miss === "挡板遮挡"),
      ),
    );
    const t1 = await p.evaluate(() => bench.sides[0].check[0]);
    await p.mouse.click(r.x + r.width * t1.u, r.y + r.height * (1 - t1.v));
    await flush();
    assert.equal(
      await p.evaluate(() => bench.sides[0].reading.active.label),
      "挡板",
    );
    await shot("beam-board");
    assert.deepEqual(errors, []);
    console.log(
      "PASS A/B equivalent, depth, FOV, resolution, occlusion, common laser ray",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
