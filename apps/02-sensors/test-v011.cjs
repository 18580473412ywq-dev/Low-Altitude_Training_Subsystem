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
    p.setDefaultTimeout(12000);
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
          "v011-" + name + ".jpg",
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

    const L = require("./catalogue.js"),
      F = require("./faults.js");
    for (const device of Object.values(L.stock)) {
      const items = [{ slot: { id: "A" }, device }],
        cfg = { A: { type: "loss", at_ms: 1000, level: 80 } },
        t = F.timeline();
      assert(!t.tick(items, cfg, 999).outputs.A.active);
      assert.equal(t.tick(items, cfg, 1000).alarms.length, 1);
      assert(t.tick(items, cfg, 2999).outputs.A.invalid);
      assert(!t.tick(items, cfg, 3000).outputs.A.invalid);
      assert.equal(t.tick(items, cfg, 5000).alarms.length, 0);
      const degraded = (ms, sky) =>
        F.sample(device, { type: "environment", at_ms: 0, level: 100 }, ms, {
          sky,
        });
      assert(degraded(10000, "雾").severity > degraded(10000, "晴").severity);
      assert(degraded(10000, "雾").severity > degraded(2000, "雾").severity);
      assert.notDeepEqual(degraded(10000, "雾").device, device);
    }
    const set = async (id, kind, delay = 0) => {
      if (await p.isVisible("#devicePicker")) {
        await click("devicePicker");
        await p.click("#modes .configure");
      } else {
        await click("more");
        await click("configureFault");
      }
      await select("faultSlot", id);
      await select("faultKind", kind);
      if (kind) await p.fill("#faultDelay", String(delay));
      await click("armFault");
    };
    await set("C", "failed", 5);
    await click("more");
    const download = p.waitForEvent("download");
    await click("export");
    const file = await download;
    const data = JSON.parse(
      require("fs").readFileSync(await file.path(), "utf8"),
    );
    assert.equal(data.schema_version, "1.4");
    assert.deepEqual(
      L.pack(L.load(data)).parameters.faults,
      data.parameters.faults,
    );
    const bad = structuredClone(data);
    bad.parameters.faults.C.at_ms = -100;
    assert.throws(() => L.load(bad));
    if (process.env.WRITE_SAMPLE)
      await file.saveAs(path.join(__dirname, "example-v011.json"));
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    await p.evaluate(() => {
      window.tones = [];
      sound.play = (name) => tones.push(name);
    });
    const f = await preview();
    await mode(f, "C");
    await f.waitForFunction("feeds.fault.invalid");
    assert(await f.isDisabled("#readings"));
    assert.equal(await f.evaluate(() => feeds.reading), null);
    await shot("failed");
    await set("C", "");
    await f.waitForFunction("!!feeds.reading");
    assert.equal(
      await p.evaluate(() => tones.filter((x) => x === "alert").length),
      1,
    );
    for (const id of ["A", "B", "C", "D"]) {
      await mode(f, id);
      await set(id, "bias");
      await f.waitForFunction("feeds.fault?.active");
      const check = await f.evaluate(() => {
        const r = feeds.reading;
        return {
          night: () => r.grain > 0.25,
          thermal: () => r[0].measured > 60,
          radar: () => r.hits[0].measured > 390,
          inertial: () => r.initial > 4,
        }[feeds.current.device.kind]();
      });
      assert.ok(check, id);
      if (id === "C") {
        await f.click("#readings");
        await shot("bias");
        await f.click("#closeReadings");
      }
      await set(id, "");
      await f.waitForFunction("!feeds.fault.active");
    }
    await set("D", "loss");
    await f.waitForFunction("feeds.fault.invalid");
    await f.waitForFunction("!feeds.fault.invalid&&feeds.reading");
    await f.click("#reset");
    await f.waitForFunction("feeds.fault.invalid");
    await set("D", "environment");
    await f.waitForFunction("feeds.fault.severity>.01&&!feeds.fault.invalid");
    await click("assembly");
    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    const g = await preview();
    for (const id of ["A", "B"]) {
      await mode(g, id);
      await set(id, "bias");
      await g.waitForFunction("feeds.fault.active");
      assert(
        await g.evaluate(() =>
          feeds.fault.device.kind === "rgb"
            ? feeds.fault.device.ev < feeds.current.device.ev
            : feeds.reading.hits[0].measured - feeds.reading.hits[0].distance >
              30,
        ),
      );
    }
    const saved = await p.evaluate(() => JSON.stringify(plan));
    await click("experiment");
    const b = await (
      await p.locator("#benchFrame").elementHandle()
    ).contentFrame();
    await b.waitForFunction(
      "typeof bench!=='undefined'&&bench.ready&&!city.pending",
    );
    for (const kind of Object.keys(L.kinds)) {
      await b.click("#" + kind);
      await b.click("#setup");
      await b.click("#experimentTools summary");
      await b.click("#equal");
      await b.click("#setup");
      await b.selectOption("#benchFault", "bias");
      await b.click("#setup");
      await b.waitForFunction(
        "bench.sides[1].fault?.active&&document.getElementById('diff').textContent.includes('B 偏差')",
      );
      assert(
        await b.evaluate(
          () =>
            JSON.stringify(bench.sides[0].d) ===
              JSON.stringify(bench.sides[1].d) && !bench.sides[0].fault.active,
        ),
      );
      if (kind === "inertial") await shot("pair");
    }
    assert.equal(await p.evaluate(() => JSON.stringify(plan)), saved);
    assert.deepEqual(errors, []);
    console.log(
      "PASS fault timeline, JSON export, restoration, six feeds and isolated B",
    );
  } finally {
    await browser.close();
  }
})();
