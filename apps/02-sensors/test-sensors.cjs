const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 810 },
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") {
        console.error(m.text());
        errors.push(m.text());
      }
    });
    await p.goto(pathToFileURL(path.join(__dirname, "preview.html")).href);
    const wait = (expr) => p.waitForFunction(expr, null, { timeout: 20000 });
    await wait(
      "last>0 && city.ready && !city.pending && aircraft.exterior.eve",
    );
    const snap = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          name + ".jpg",
        ),
        quality: 93,
      });
    const checkFrame = () =>
      p.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
      );
    const physics = await p.evaluate(() => {
      const noLoss = { index: 1.5, thickness: 0.01, absorption: [0, 0, 0] };
      let valid = true;
      for (const pane of [noLoss, panes.clear, panes.blue]) {
        for (let i = 0; i <= 1024; i++) {
          const { reflect, transmit } = slab(i / 1024, pane);
          for (let j = 0; j < 3; j++) {
            const total = reflect[j] + transmit[j];
            if (!(reflect[j] >= 0 && transmit[j] >= 0 && total <= 1 + 1e-10))
              valid = false;
            if (pane === noLoss && Math.abs(total - 1) > 1e-10) valid = false;
          }
        }
      }
      const rgb = slab(1, panes.blue).transmit;
      return [
        valid,
        slab(1, noLoss).reflect[1],
        slab(0, noLoss).reflect[1],
        slab(0.25, panes.blue).transmit[1] < rgb[1],
        rgb[0] < rgb[1] && rgb[1] < rgb[2],
      ];
    });
    assert.ok(Math.abs(physics[1] - 1 / 13) < 1e-9);
    assert.deepEqual([physics[0], ...physics.slice(2)], [true, 1, true, true]);
    await wait(
      "uniforms.inCabin.value && uniforms.glazed.value && !aircraft.group.visible",
    );
    await snap("compare");
    const initial = await p.locator("#alt").innerText();
    // Only sample the rendered buffers in the animation frame that produced them.
    const sample = (start = 0, end = 1) =>
      p.evaluate(
        ([start, end]) =>
          new Promise((resolve) =>
            requestAnimationFrame(() => {
              const canvas = document.createElement("canvas");
              canvas.width = 160;
              canvas.height = 100;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              const [a, b] = [0, 1].map((i) => {
                ctx.drawImage(
                  renderer.domElement,
                  i * w,
                  start * h,
                  w,
                  (end - start) * h,
                  0,
                  0,
                  160,
                  100,
                );
                return ctx.getImageData(0, 0, 160, 100).data;
              });
              resolve({
                delta:
                  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) /
                  a.length,
                mean: b.reduce((sum, v) => sum + v, 0) / b.length,
              });
            }),
          ),
        [start, end],
      );
    const difference = async () => (await sample()).delta;
    const day = await sample(0, 0.54);
    const dashboard = await sample(0.63, 0.98);
    assert.ok(day.delta > 5 && dashboard.delta < 1, "glass incorrectly masked");
    await p.click("#parameterButton");
    await p.locator("#glare").press("Home");
    const dark = await sample(0, 0.54);
    console.log("day, dashboard, glare off", day, dashboard, dark);
    assert.ok(day.mean > dark.mean + 1, "sun glare missing");
    const blue = await p.locator("#transmission").innerText();
    await p.selectOption("#glass", "clear");
    await checkFrame();
    assert.ok(
      parseFloat(await p.locator("#transmission").innerText()) >
        parseFloat(blue),
    );
    await p.click("#face");
    await wait("Math.abs(uniforms.sunEye.value.x)<.001");
    const before = await p.locator("#incidence").innerText();
    await p.mouse.move(260, 300);
    await p.mouse.down();
    await p.mouse.move(420, 230);
    await p.mouse.up();
    await wait("look>.3 && pitch>-.15");
    assert.notEqual(await p.locator("#incidence").innerText(), before);
    await p.mouse.dblclick(370, 300);
    await wait("look===0 && pitch===-.19");
    await p.click("#reset");
    await p.click("#environmentButton");
    await p.selectOption("#hour", "21");
    await wait("uniforms.exposure.value===0 && el('face').disabled");
    await snap("reflection");
    const reflected = await sample(0.23, 0.31);
    await p.evaluate(() => {
      uniforms.panel.value = new T.Texture();
    });
    const blank = await sample(0.23, 0.31);
    await p.evaluate(() => {
      uniforms.panel.value = displayTexture;
    });
    console.log("night screen reflection, blank", reflected, blank);
    assert.ok(
      reflected.mean > blank.mean + 0.3,
      "instrument reflection missing",
    );
    await p.click("#reset");
    await p.click("#parameterButton");
    await p.click("#clear");
    await wait(
      "!uniforms.glazed.value && !uniforms.glare.value && uniforms.gain.value===1 && !uniforms.noise.value && !uniforms.fog.value",
    );
    assert.ok((await difference()) < 1, "neutral image mismatch");
    await snap("neutral");
    for (const key of ["gain", "noise", "fog"]) {
      await p.click("#clear");
      await p.locator("#" + key).press("End");
      await wait("uniforms." + key + ".value===" + (key === "gain" ? 1.7 : 1));
      assert.ok((await difference()) > 4, key + " has no visible effect");
    }
    await p.click("#clear");
    await p.click("#reset");
    for (const sky of ["雪", "雾", "雨"]) {
      if (!(await p.isVisible("#sky"))) await p.click("#environmentButton");
      await p.selectOption("#sky", sky);
      await wait(
        "uniforms.exposure.value<.1 && precipitation.visible===" +
          (sky !== "雾"),
      );
    }
    await snap("rain");
    await p.selectOption("#site", "futian");
    await wait("pos.y===390 && !city.pending");
    assert.notEqual(await p.locator("#alt").innerText(), initial);
    await p.selectOption("#sky", "雨");
    await p.selectOption("#hour", "21");
    await wait("precipitation.visible");
    await snap("night");
    await p.click("#viewButton");
    await p.selectOption("#perspective", "chase");
    await wait("aircraft.group.visible && el('optics').hidden");
    await snap("chase");
    await p.mouse.move(220, 300);
    await p.mouse.down();
    await p.mouse.move(320, 340);
    await p.mouse.up();
    await p.mouse.wheel(0, 140);
    await wait("zoom>1 && orbit!==-.32");
    await p.click("#reset");
    await wait(
      "pos.y===242 && zoom===1 && orbit===-.32 && !precipitation.visible && hour.value==='16.5' && uniforms.inCabin.value && uniforms.glazed.value && uniforms.glare.value===.65 && uniforms.gain.value===1 && !uniforms.noise.value && !uniforms.fog.value && !city.pending",
    );
    assert.equal(await p.locator("#alt").innerText(), initial);
    for (const [width, height] of [
      [1280, 720],
      [390, 844],
      [1440, 810],
    ]) {
      await p.setViewportSize({ width, height });
      await wait("w===" + (width === 390 ? 390 : width / 2));
      assert.ok(
        await p.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            renderer.domElement.clientHeight === view.clientHeight &&
            h > 130,
        ),
        "layout " + width,
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline, effects, viewpoint, weather, time, altitude, camera, reset",
    );
  } finally {
    await browser.close();
  }
})();
