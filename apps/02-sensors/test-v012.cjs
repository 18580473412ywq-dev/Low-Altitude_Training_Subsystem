const { chromium } = require("../01-scene/node_modules/playwright-core"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  const c = await b.newContext({
    viewport: { width: 1280, height: 720 },
    offline: true,
  });
  c.setDefaultTimeout(12000);
  const errors = [];
  c.on("page", (p) => {
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") {
        console.log(m.text());
        errors.push(m.text());
      }
    });
  });
  const p = await c.newPage();
  let q;
  const shot = async (tab, n) => {
    await tab.waitForTimeout(250);
    await tab.screenshot({
      path: path.join(
        __dirname,
        process.env.REVIEW_DIR || "review",
        "v012-" + n + ".jpg",
      ),
      quality: 93,
    });
  };
  const range = (tab, selector, value) =>
    tab.locator(selector).evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  try {
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await p.waitForFunction("studioView.asset.eve");
    await p.click("#editPod");
    await p.check("#podList [value=A]");
    await p.check("#podList [value=B]");
    await range(p, "#podAxes [data-axis=tilt]", -9);
    await shot(p, "assembly");
    await p.click("#applyPod");
    const download = p.waitForEvent("download");
    await p.click("#more");
    await p.click("#export");
    const saved = await (await download).path();
    const data = JSON.parse(fs.readFileSync(saved, "utf8"));
    assert.equal(data.schema_version, "1.5");
    const L = require("./catalogue.js");
    for (const patch of [
      { pan: 121 },
      { channels: ["C"] },
      { channels: ["A", "A"] },
      { tilt: -81 },
    ]) {
      const bad = structuredClone(data);
      Object.assign(bad.parameters.gimbal, patch);
      assert.throws(() => L.load(bad));
    }
    await p.reload();
    await p.waitForFunction("studioView.asset.eve&&plan.gimbal?.tilt===-9");
    const nav = p.waitForEvent("framenavigated", {
      predicate: (f) => f.url().includes("preview.html"),
    });
    await p.click("#open");
    const f = await nav;
    await f.waitForFunction(
      "typeof last!=='undefined'&&last>0&&city.ready&&!city.pending",
    );
    await p.click("#devicePicker");
    await p.click('[data-id="A"]');
    await f.waitForFunction("feeds.current?.id==='A' && !!feeds.reading");
    await f.click("#parameterButton");
    await range(f, "#podPreview [data-axis=pan]", 100);
    await f.waitForFunction("!feeds.reading.targets.length");
    await shot(p, "preview");
    await f.click("#podPreview button");
    await f.waitForFunction("feeds.reading.targets.length>0");
    await p.click("#assembly");
    const ready = p.waitForEvent("popup");
    await p.click("#enterFlight");
    q = await ready;
    await q.waitForLoadState();
    const val = (s) => q.evaluate(s),
      wait = (s) => q.waitForFunction(s, null, { timeout: 17000 }),
      click = (id) => q.click("#" + id);
    const S = "flightDeck.sensors.state",
      A = S + ".output",
      B = S + ".secondary";
    await wait("flightDeck.sensors?.state.output?.id==='A'");
    await q.waitForTimeout(1500);
    await shot(q, "mfd");
    console.log("SENS", await val("cabin.hit({clientX:820,clientY:430})"));
    await q.mouse.click(1012, 366);
    await wait(A + "?.id==='B'");
    await q.mouse.click(677, 366);
    await wait(A + "?.id==='A'");
    await q.mouse.click(820, 430);
    await click("dualSensor");
    await wait(B + "?.id==='B'");
    await shot(q, "dual");
    console.log(
      "dual samples",
      await q.evaluate(async () => {
        const t = performance.now(),
          samples = new Set();
        while (performance.now() - t < 1800) {
          await new Promise(requestAnimationFrame);
          samples.add(flightDeck.sensors.state.output.time);
        }
        return [samples.size, performance.now() - t];
      }),
    );
    const pose = "JSON.stringify([pos,yaw,bank,nose,look,pitch])",
      before = await val(pose);
    const r = await q.locator("#sensorImage").boundingBox();
    assert((await q.locator("#sensorDock").boundingBox()).x >= 640);
    await q.mouse.move(r.x + 60, r.y + 90);
    await q.mouse.down();
    await q.mouse.move(r.x + 110, r.y + 60, { steps: 4 });
    await q.mouse.up();
    await wait(S + ".pod.pan>0&&" + S + ".pod.tilt>-9");
    assert.equal(await val(pose), before);
    await range(q, "#podSteer [data-axis=tilt]", -100);
    assert.equal(await val(S + ".pod.tilt"), -80);
    await range(q, "#podSteer [data-axis=tilt]", -9);
    await range(q, "#podSteer [data-axis=pan]", 150);
    await wait(A + ".reading.targets.length===0");
    assert.equal(await val(S + ".pod.pan"), 120);
    assert.equal(await val(pose), before);
    assert(
      await val(
        A + ".axis.equals(" + B + ".axis)&&" + A + ".time===" + B + ".time",
      ),
    );
    await shot(q, "turn");
    await q.click("#podSteer button");
    await wait(A + ".reading.targets.length>0");
    await q.keyboard.press("Escape");
    await wait("$('sensorDock').classList.contains('folded')&&!" + B);
    assert.equal(await val(S + ".pod.tilt"), 0);
    for (const k of ["5", "6", "7", "8"]) {
      await q.keyboard.press(k);
      await wait("flightDeck.page==='" + k + "'&&!flightDeck.sensors.active");
    }
    await click("sensorFold");
    await click("sensorTools");
    await click("unloadSensors");
    const custom = L.initial();
    custom.fits.eve.A = "color";
    custom.fits.eve.B = "laser";
    custom.gimbal = { channels: ["A", "B"], pan: 0, tilt: -6 };
    custom.faults = { B: { type: "failed", at_ms: 4000, level: 75 } };
    const sample = L.pack(custom);
    if (process.env.WRITE_SAMPLE)
      fs.writeFileSync(
        "example-v012.json",
        JSON.stringify(sample, null, 2) + "\n",
      );
    const load = async (d) => {
      await click("startPage");
      await q.setInputFiles("#sensorFile", {
        name: "pod.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(d)),
      });
      await wait("flightDeck.sensors?.state.output");
    };
    await click("startPage");
    await q.setInputFiles("#sensorFile", saved);
    await wait("flightDeck.sensors?.state.output");
    assert.deepEqual(await val(S + ".pod"), data.parameters.gimbal);
    await click("sensorFold");
    await click("sensorTools");
    await click("unloadSensors");
    await load(sample);
    await click("sensorFold");
    await click("dualSensor");
    await wait(B + "?.id==='A'");
    const left = () =>
      q.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 332;
        c.getContext("2d").drawImage(
          $("displays"),
          56,
          31,
          640,
          332,
          0,
          0,
          640,
          332,
        );
        return c.toDataURL();
      });
    const primary = await left();
    const origFov = await val(B + ".fov");
    await range(q, "#podMagnification", 3);
    await wait(B + ".fov<" + origFov);
    await wait(S + ".zoom.A===3");
    await shot(q, "zoom");
    await wait("!" + A + "&&" + B + "?.id==='A'");
    await shot(q, "fault");
    assert((await left()) === primary, "left PFD changed");
    assert(
      await val("power&&motors&&" + pose + "===" + JSON.stringify(before)),
    );
    await click("restoreSlot");
    await wait(A + "?.id==='B'");
    await q.keyboard.down("w");
    await q.waitForTimeout(850);
    await q.keyboard.up("w");
    await q.keyboard.press("h");
    assert.notEqual(await val(pose), before);
    await click("pause");
    const t = await val(S + ".time");
    await q.waitForTimeout(350);
    assert.equal(await val(S + ".time"), t);
    await click("resume");
    await q.setViewportSize({ width: 390, height: 844 });
    await shot(q, "mobile");
    assert(
      await val("$('sensorDock').scrollWidth<=$('sensorDock').clientWidth+1"),
    );
    await q.setViewportSize({ width: 1280, height: 720 });
    await click("sensorTools");
    await click("unloadSensors");
    delete custom.faults;
    custom.gimbal.channels = ["A"];
    await load(L.pack(custom));
    await click("sensorFold");
    await click("dualSensor");
    await wait(B + "?.id==='B'");
    const fixed = await val(B + ".axis.toArray()");
    await range(q, "#podSteer [data-axis=pan]", 50);
    await wait(A + ".axis.x>0");
    assert.deepEqual(await val(B + ".axis.toArray()"), fixed);
    await q.keyboard.press("Escape");
    assert.equal(await val(S + ".pod.pan"), 50);
    await click("sensorFold");
    await click("sensorTools");
    await click("unloadSensors");
    custom.fits.eve.B = custom.fits.eve.C = custom.fits.eve.D = null;
    custom.gimbal.channels = ["A"];
    await load(L.pack(custom));
    await click("sensorFold");
    assert(!(await q.isVisible("#dualSensor")));
    assert.deepEqual(errors, []);
    console.log(
      "PASS SENS, controls, pair, handoff, fault isolation, flight and zoom",
    );
  } catch (e) {
    await (q || p).screenshot({
      path: path.join(__dirname, "node_modules", "v012-debug.jpg"),
    });
    throw e;
  } finally {
    await b.close();
  }
})();
