const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const P = require("./perception.js"),
  L = require("./catalogue.js");
const example = require("./example-v04.json");
const preset = L.load(example);
assert.equal(L.evaluate(preset).issues.length, 0);
const { rd, imu, ir, nv } = L.stock;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);
const origin = { x: 0, y: 0, z: 0 },
  axis = { x: 0, z: -1 };
const left = P.relative({ x: -300, y: 0, z: -400, index: 0 }, origin, axis);
close(left.distance, 500);
close(left.bearing, -36.869897646);
const ahead = P.relative({ x: 0, y: 0, z: -300, index: 1 }, origin, axis);
const points = [left, ahead];
const edge = { ...rd, fov: 90, range: 1000, errorM: 0, alertM: 500, scanHz: 1 };
function sweep(bearing, times, scanHz = 1) {
  let last = -1;
  const seen = [];
  for (const time of times) {
    const r = P.radar(
      { ...edge, scanHz },
      [{ bearing, distance: 300, index: 0 }],
      time,
      last,
    );
    if (r.cue) {
      assert.equal(r.cue, "alert");
      last = r.cueScan;
      seen.push(last);
    }
  }
  return seen;
}
assert.deepEqual(sweep(45, [0, 0.99, 1, 1.01, 1.02, 2.1, 8.1]), [0, 1, 7]);
assert.deepEqual(sweep(-45, [0, 0.1, 0.999, 1, 1.01, 2.01]), [0, 1, 2]);
assert.deepEqual(sweep(45.001, [0, 1, 2]), []);
assert.deepEqual(sweep(-45.1, [0, 1, 2]), []);
assert.deepEqual(sweep(44, [0.96, 1.03, 1.06, 2.03]), [0, 1]);
assert.deepEqual(
  sweep(45, [0.19, 0.201, 0.205, 0.41, 0.58, 1.01], 5),
  [0, 1, 4],
);
assert.equal(P.radar({ ...rd, fov: 45 }, points, 0).hits.length, 1);
assert.equal(P.radar({ ...rd, range: 499 }, points, 0).hits.length, 1);
assert.equal(P.radar(rd, points, 1).cue, null);
assert.equal(P.radar(rd, points, 1.3).cue, "alert");
assert.equal(P.radar({ ...rd, scanHz: 0.8 }, points, 0.65).cue, "alert");
assert.equal(P.radar({ ...rd, alertM: 299, errorM: 0 }, points, 1).cue, "ping");
assert.equal(
  P.radar({ ...rd, alertM: 299, errorM: 2 }, points, 1.3).cue,
  "alert",
);
assert.equal(P.radar(rd, [], 5).cue, null);
assert.equal(
  P.radar({ ...rd, range: 300, errorM: 0 }, points, 1).hits[0].measured,
  300,
);
const d = { ...imu, bias: -0.2, drift: 360, headingError: 1 };
close(P.inertial(d, 1, 20).measured, 359.6);
close(P.inertial(d, 1, 0).measured, 1.6);
close(
  P.inertial({ ...imu, bias: 0, headingError: 0.5, drift: 0 }, 359.9, 5)
    .measured,
  0.2,
);
assert.equal(P.thermal(ir, { index: 0, temp: -30 }).limit, "低于下限");
assert.equal(P.thermal(ir, { index: 0, temp: 600 }).measured, null);
assert.equal(
  P.thermal({ ...ir, high: 30 }, { index: 0, temp: 46 }).measured,
  44.7,
);
assert.equal(P.thermal(ir, { index: 1, temp: 550 }).measured, 550);
assert.equal(P.targets([0, 0, 0, 0], 0, true)[1].temp, 740);
assert.ok(P.night(nv, 0, "雾").light < P.night(nv, 0, "晴").light);
console.log(
  "PASS synthetic geometry, range/FOV, sweep, error and alert, thermal bounds, heading wrap",
);
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1440, height: 900 },
    });
    p.setDefaultTimeout(14000);
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (id) => p.click("#" + id);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v04-" + name + ".jpg",
        ),
        quality: 90,
      });
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await p.selectOption("#mission", "night");
    await p.evaluate(() => {
      window.cues = [];
      sound.setHost((e) => cues.push(e.type));
    });
    async function enter() {
      const nav = p.waitForEvent("framenavigated", {
        predicate: (f) => f.url().includes("preview.html"),
      });
      await click("open");
      const f = await nav;
      await f.waitForFunction(
        "typeof last!=='undefined'&&last>0&&city.ready&&!city.pending",
      );
      return f;
    }
    let f = await enter();
    const mode = async (id) => {
      await p.click("#devicePicker");
      await p.click('[data-id="' + id + '"]');
      await f.waitForFunction(
        (id) =>
          feeds.current?.id === id && feeds.reading && !el("readings").disabled,
        id,
      );
    };
    const reading = () => f.evaluate(() => feeds.reading);
    async function inspect(regex) {
      await f.click("#readings");
      assert.match(await f.innerText("#readRows"), regex);
      await p.keyboard.press("Escape");
      await f.waitForSelector("#inspection", { state: "hidden" });
      assert.ok(await p.isVisible("#preview"));
    }
    // Change one variable per render, keeping the same frame, pose and display settings.
    await mode("A");
    await shot("A");
    const targetCount = await f.evaluate(async () => {
      const d = feeds.current.device,
        original = { ...d };
      const result = [];
      for (const opts of [{}, { range: 320 }, { fov: 10, range: 650 }]) {
        Object.assign(d, opts);
        feeds.capture(last);
        result.push(feeds.reading.targets.length);
      }
      Object.assign(d, original);
      return result;
    });
    assert.deepEqual(targetCount, [3, 0, 1]);
    const metrics = await f.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            const d = feeds.current.device;
            const initial = { ...d };
            function renderDevice(opts) {
              Object.assign(d, initial, { noisePct: 0 }, opts);
              renderer.setViewport(0, 0, w, h);
              feeds.capture(last);
              uniforms.simulate.value = true;
              renderer.render(quad, screenCamera);
              ctx.drawImage(renderer.domElement, 0, 0, w, h, 0, 0, w, h);
              return ctx
                .getImageData(0, 0, w, h)
                .data.filter((_, i) => i % 4 === 1);
            }
            const mean = (a) => a.reduce((sum, v) => sum + v, 0) / a.length;
            const diff = (a, b) =>
              a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
            const ref = renderDevice({}),
              low = renderDevice({ gainDb: 5 }),
              high = renderDevice({ gainDb: 42 });
            const noise = renderDevice({ noisePct: 40 }),
              coarse = renderDevice({ resolution: "640×480" });
            const repeat = renderDevice({});
            Object.assign(d, initial);
            resolve({
              low: mean(low),
              high: mean(high),
              noise: diff(ref, noise),
              grid: diff(ref, coarse),
              repeat: diff(ref, repeat),
            });
          }),
        ),
    );
    console.log("Night green channel", metrics);
    assert.ok(
      metrics.high > metrics.low + 15 &&
        metrics.noise > 10 &&
        metrics.grid > 1 &&
        metrics.repeat < 0.1,
    );
    await inspect(/28 dB/);
    if (!(await f.isVisible("#hour"))) await f.click("#environmentButton");
    await f.selectOption("#hour", "14");
    await f.waitForFunction("feeds.reading.light>.3");
    await mode("B");
    const thermal = await reading();
    assert.equal(thermal.length, 3);
    assert.equal(thermal[0].measured, 44.7);
    assert.equal(thermal[2].limit, "超过上限");
    assert.ok(await f.isVisible("#legend"));
    await shot("B");
    await inspect(/620 °C.*超过上限/s);
    await mode("C");
    await p.waitForFunction("cues.includes('sensor.echo')");
    const radar = await reading();
    assert.equal(radar.hits.length, 3);
    assert.ok(
      radar.hits.every((t) => Math.abs(t.distance - t.measured) <= rd.errorM),
    );
    assert.equal(await f.isVisible("#gain"), false);
    assert.equal(await f.isVisible("#legend"), false);
    await shot("C");
    await inspect(/T1/);
    if (!(await f.isVisible("#site"))) await f.click("#environmentButton");
    await f.selectOption("#site", "futian");
    await f.waitForFunction(
      (x) =>
        feeds.reading?.hits?.[0]?.x !== undefined &&
        feeds.reading.hits[0].x !== x,
      radar.hits[0].x,
    );
    assert.notEqual((await reading()).hits[0].bearing, radar.hits[0].bearing);
    if (!(await f.isVisible("#site"))) await f.click("#environmentButton");
    await f.selectOption("#site", "air");
    await mode("D");
    await f.waitForFunction("feeds.reading.seconds>1");
    const ref = await reading();
    close(ref.reference, 314);
    close(ref.error, 0.3 + ref.seconds * (0.01 + 1 / 3600));
    assert.equal(await f.isVisible("#noise"), false);
    await shot("D");
    await f.click("#zero");
    await f.waitForFunction("feeds.reading?.seconds<.9");
    assert.ok((await reading()).error < ref.error);
    await inspect(/漂移累积/);
    await f.click("#readings");
    await f.click("#forecast summary");
    assert.deepEqual(
      await f.locator("#trend tr:last-child td").allTextContents(),
      ["60", "0.3000", "36.0000", "1.0000", "37.3000"],
    );
    await f.click("#closeReadings");
    await click("assembly");
    await p.setInputFiles("#file", path.join(__dirname, "example-v04.json"));
    await click("confirm");
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    assert.deepEqual(await p.evaluate(() => plan), preset);
    await p.evaluate(() => {
      window.cues = [];
      sound.setHost((e) => cues.push(e.type));
    });
    f = await enter();
    await mode("A");
    assert.equal((await reading()).width, 640);
    await shot("custom-A");
    if (!(await f.isVisible("#hour"))) await f.click("#environmentButton");
    await f.selectOption("#hour", "14");
    await mode("B");
    const wide = await reading();
    assert.equal(wide[2].limit, "");
    close(wide[2].measured, 620.24);
    assert.ok(wide.every((t, i) => t.distance === thermal[i].distance));
    await shot("custom-B");
    await mode("C");
    await p.waitForFunction("cues.includes('sensor.warning')");
    const warning = await reading();
    assert.equal(warning.hits.filter((t) => t.alert).length, 2);
    close(warning.hits[0].measured, radar.hits[0].distance + 0.68 * 15);
    await shot("custom-C");
    await click("mute");
    await p.evaluate(() => (window.cues = []));
    const startScan = (await reading()).scan;
    await f.waitForFunction((s) => feeds.reading.scan >= s + 2, startScan);
    assert.deepEqual(await p.evaluate(() => cues), []);
    await click("mute");
    await p.waitForFunction("cues.includes('sensor.warning')");
    await mode("D");
    await f.waitForFunction("feeds.reading.seconds>1");
    const drift = await reading();
    close(drift.error, 1.2 + drift.seconds * 0.4);
    await shot("custom-D");
    await f.click("#reset");
    await f.waitForFunction("feeds.reading?.seconds<.9 && hour.value==='21'");
    await p.setViewportSize({ width: 390, height: 844 });
    await mode("B");
    await f.click("#readings");
    assert.ok(
      await f.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          el("inspection").scrollWidth <= el("inspection").clientWidth,
      ),
    );
    await f.click("#closeReadings");
    await f.evaluate(() => {
      feeds.current.device.fov = 150;
      feeds.current.device.range = 2000;
    });
    await f.waitForFunction("feeds.reading.length===4");
    assert.ok(
      await f.evaluate(() => {
        const tags = [
          ...document.querySelectorAll("#hotspots span:not([hidden])"),
        ].map((t) => t.getBoundingClientRect());
        return (
          tags.length === 4 &&
          tags.every((a, i) =>
            tags
              .slice(i + 1)
              .every(
                (b) =>
                  a.right <= b.left ||
                  b.right <= a.left ||
                  a.bottom <= b.top ||
                  b.bottom <= a.top,
              ),
          )
        );
      }),
      "overlapping temperature labels",
    );
    await p.click("#devicePicker");
    await p.click('[data-id=""]');
    await f.waitForFunction(
      "!feeds.current && !el('optics').hidden && el('readings').hidden && !document.querySelector('#hotspots span:not([hidden])')",
    );
    await f.click("#parameterButton");
    assert.ok(await f.isVisible("#gain"));
    await click("assembly");
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline 4 feeds, snapshots, alerts, site changes, reset, JSON reload, mobile, optical return",
    );
  } finally {
    await b.close();
  }
})();
