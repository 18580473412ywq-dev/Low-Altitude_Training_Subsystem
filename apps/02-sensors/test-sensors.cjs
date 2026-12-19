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
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    const wait = (expr) => p.waitForFunction(expr, null, { timeout: 20000 });
    await wait(
      "last>0 && city.ready && !city.pending && aircraft.exterior.eve",
    );
    const snap = (name) =>
      p.screenshot({
        path: path.join(__dirname, "review", name + ".jpg"),
        quality: 93,
      });
    await snap("compare");
    const initial = await p.locator("#alt").innerText();
    await p.click("#clear");
    await wait(
      "uniforms.gain.value===1 && !uniforms.noise.value && !uniforms.fog.value",
    );

    // Sample both back buffers inside the same animation frame.
    const difference = () =>
      p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => {
              const canvas = document.createElement("canvas");
              canvas.width = 128;
              canvas.height = 96;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              const [a, b] = [renderer, sensor].map((r) => {
                ctx.drawImage(r.domElement, 0, 0, 128, 96);
                return ctx.getImageData(0, 0, 128, 96).data;
              });
              resolve(
                a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length,
              );
            }),
          ),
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
    await p.selectOption("#site", "futian");
    await wait("pos.y===390 && !city.pending");
    assert.notEqual(await p.locator("#alt").innerText(), initial);
    await p.selectOption("#sky", "雨");
    await p.selectOption("#hour", "21");
    await wait("precipitation.visible");
    await snap("night");
    await p.mouse.move(220, 300);
    await p.mouse.down();
    await p.mouse.move(320, 340);
    await p.mouse.up();
    await p.mouse.wheel(0, 140);
    await wait("zoom>1 && orbit!==-.32");
    await p.click("#reset");
    await wait(
      "pos.y===242 && zoom===1 && orbit===-.32 && !precipitation.visible && hour.value==='14' && uniforms.gain.value===.85 && uniforms.noise.value===.24 && uniforms.fog.value===.18 && !city.pending",
    );
    assert.equal(await p.locator("#alt").innerText(), initial);
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline, effects, viewpoint, weather, time, altitude, camera, reset",
    );
  } finally {
    await browser.close();
  }
})();
