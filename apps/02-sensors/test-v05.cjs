const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path"),
  { pathToFileURL } = require("node:url");
const sample = require("./example-v04.json");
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
          "v05-" + name + ".jpg",
        ),
        quality: 91,
        fullPage: name === "mobile",
      });
    const storage = () => p.evaluate(() => JSON.stringify({ ...localStorage }));
    const flush = () =>
      p.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    const state = () =>
      p.evaluate(() =>
        bench.sides.map((s) => ({
          reading: s.reading,
          device: s.d,
          values: s.values,
          time: s.time,
        })),
      );
    const pixels = () =>
      p.evaluate(() => {
        const [a, b] = bench.sides.map(
          (s) => s.g.getImageData(0, 0, s.canvas.width, s.canvas.height).data,
        );
        return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
      });
    const hash = () =>
      p.evaluate(() =>
        bench.sides.map((s) => {
          const rgba = s.g.getImageData(
            0,
            0,
            s.canvas.width,
            s.canvas.height,
          ).data;
          let sum = 0;
          for (const value of rgba) sum = (Math.imul(sum, 31) + value) >>> 0;
          return sum;
        }),
      );
    async function equal() {
      await click("setup");
      await click("experimentTools summary");
      await click("equal");
      await flush();
      const [a, b] = await state();
      assert.deepEqual(a, b);
      assert.equal(await pixels(), 0);
      assert.match(await p.innerText("#diff"), /参数一致/);
    }
    async function tune(key, value) {
      await click("tuneB");
      const input = p.locator("#param-" + key);
      if (key === "resolution") await input.selectOption(value);
      else await input.fill(String(value));
      await click("paramForm .primary");
      await flush();
    }
    await p.goto(url("index.html"));
    await p.setInputFiles("#file", path.join(__dirname, "example-v04.json"));
    await click("confirm");
    await p.waitForFunction(
      "typeof plan!=='undefined' && plan.scenario==='night'",
    );
    const original = await storage();
    assert.equal(
      await p.locator("#experiment").getAttribute("href"),
      "compare.html",
    );
    await p.goto(url("compare.html"));
    await p.waitForFunction(
      "typeof bench!=='undefined' && bench.ready && !city.pending && bench.sides[0].time>0",
    );
    await click("reset");
    await flush();
    assert.equal((await state())[0].time, 0);
    const baseline = await hash();
    await shot("night");
    await click("tuneB");
    await p.fill("#param-gainDb", "12");
    await flush();
    assert.equal((await state())[1].device.gainDb, 12);
    assert.notDeepEqual(await hash(), baseline);
    await shot("live");
    await p.fill("#param-gainDb", "120");
    assert.equal((await state())[1].device.gainDb, 12);
    await p.keyboard.press("Escape");
    await flush();
    assert.deepEqual(await hash(), baseline);

    const [a, b] = await state();
    assert.equal(a.device.gainDb, 28);
    assert.equal(b.device.gainDb, 40);
    assert.ok(b.values[3][1] > a.values[3][1] + 15);
    console.log("Night 28 vs 40 dB", a.values[3][1], b.values[3][1]);
    await click("pause");
    await p.waitForFunction("bench.seconds>.3");
    await click("pause");
    await flush();
    const frozen = await hash();
    await p.waitForTimeout(200);
    assert.deepEqual(await hash(), frozen);
    await click("reset");
    await flush();
    assert.deepEqual(await hash(), baseline, "rewind replay");
    await equal();
    for (const [key, value] of [
      ["noisePct", 36],
      ["resolution", "640×480"],
      ["gainDb", 12],
      ["fov", 36],
    ]) {
      await tune(key, value);
      assert.ok((await pixels()) > 0.5, key + " no visible effect");
      await equal();
    }
    await tune("range", 320);
    assert.deepEqual(
      (await state()).map((t) => t.reading.targets.length),
      [3, 0],
    );
    await equal();
    await click("setup");
    await select("hour", "14");
    await flush();
    const daylight = await state();
    assert.ok(daylight[0].reading.light > a.reading.light);
    assert.equal(await pixels(), 0);
    await select("sky", "雨");
    await flush();
    assert.ok((await state())[0].reading.light < daylight[0].reading.light);
    const noFog = await hash();
    await p.locator("#fog").press("PageUp");
    await flush();
    assert.notDeepEqual(await hash(), noFog);
    assert.equal(await pixels(), 0);
    await click("restoreEnv");
    await flush();
    assert.equal(await p.inputValue("#fog"), "0");
    assert.equal(await p.inputValue("#hour"), "21");
    assert.equal(await p.inputValue("#sky"), "晴");
    assert.equal((await state())[0].time, 0);
    await select("hour", "14");
    await select("modelB", "far");
    await flush();
    assert.equal((await state())[1].device.range, 1200);
    const customs = await p.locator("#modelA option").allTextContents();
    console.log("Draft models visible", customs.includes("NV-4 高增益"));
    await p.setInputFiles("#file", path.join(__dirname, "example-v04.json"));
    await p.waitForFunction(
      "Array.from(document.querySelector('#modelB').options).some(o=>o.text==='NV-4 高增益')",
    );
    await p.selectOption("#modelB", { label: "NV-4 高增益" });
    await flush();
    assert.equal((await state())[1].device.resolution, "640×480");
    await p.setInputFiles("#file", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await p.waitForFunction(
      "document.querySelector('#status').textContent.includes('无效')",
    );
    assert.equal((await state())[1].device.range, 1100);
    await click("thermal");
    await flush();
    await p.waitForFunction("!document.querySelector('#status').textContent");
    const thermal = await state();
    assert.equal(thermal[0].reading[2].limit, "超过上限");
    assert.ok(!thermal[1].reading[2].limit);
    assert.equal(thermal[1].reading[2].measured, 620.96);
    assert.equal(
      thermal[0].reading[2].distance,
      thermal[1].reading[2].distance,
    );
    await shot("thermal");
    await click("details");
    assert.match(await p.innerText("#rows"), /620.96/);
    assert.equal(await p.isVisible("#rows .same"), false);
    await shot("details");
    await click("toggleRows");
    assert.ok(await p.isVisible("#rows .same"));
    await click("close");
    await equal();
    await tune("errorC", 0.5);
    assert.notEqual(
      (await state())[1].reading[0].measured,
      thermal[0].reading[0].measured,
    );
    await click("tuneB");
    await shot("tune");
    await p.fill("#param-targetMax", "-20");
    await click("paramForm .primary");
    assert.match(await p.innerText("#error"), /下限/);
    await click("cancel");
    await click("radar");
    await flush();
    assert.equal(await p.isVisible("#environment"), false);
    assert.ok(await p.isVisible("#listen"));
    const radar = await state();
    assert.deepEqual(
      radar.map((s) => s.reading.hits.filter((t) => t.alert).length),
      [0, 2],
    );
    await p.evaluate(() => {
      window.log = [];
      bench.sound.setHost((e) => {
        if (e.type !== "stop") log.push(e.type);
      });
    });
    await click("pause");
    await p.waitForFunction("log.length>0");
    assert.deepEqual(await p.evaluate(() => log), ["sensor.echo"]);
    assert.match(await p.innerText("#diff"), /告警 \+2/);
    await shot("radar");
    await click("listen");
    await select("channel", "1");
    await p.waitForFunction("log.includes('sensor.warning')");
    assert.deepEqual(await p.evaluate(() => log), [
      "sensor.echo",
      "sensor.warning",
    ]);
    await click("reset");
    await equal();
    await tune("scanHz", 5);
    await click("listen");
    await click("mute");
    await click("pause");
    await p.waitForFunction("bench.seconds>.45");
    assert.equal(await p.evaluate(() => log.length), 2);
    await click("listen");
    await click("mute");
    await p.waitForFunction("log.length>2");
    await click("inertial");
    await p.waitForFunction("bench.seconds>1");
    await click("pause");
    await flush();
    assert.equal(await p.isVisible("#listen"), false);
    const drift = await state();
    assert.equal(drift[0].time, drift[1].time);
    assert.ok(
      Math.abs(
        drift[1].reading.error -
          drift[0].reading.error -
          (179 * drift[0].time) / 3600,
      ) < 1e-8,
    );
    await shot("inertial");
    const count = await p.evaluate(() => log.length);
    await p.waitForTimeout(350);
    assert.equal(await p.evaluate(() => log.length), count);
    await equal();
    await tune("bias", 0.8);
    assert.ok((await pixels()) > 0);
    await click("reset");
    await flush();
    assert.deepEqual(
      (await state()).map((s) => s.reading.error),
      [0.3, 0.3],
    );
    await click("setup");
    await select("site", "futian");
    await flush();
    assert.deepEqual(
      (await state()).map((s) => s.reading.reference),
      [333, 333],
    );
    await click("night");
    assert.equal((await state())[1].device.name, "NV-4 高增益");
    await equal();
    for (const [width, height] of [
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      await flush();
      assert.equal(await pixels(), 0);
      assert.ok(
        await p.evaluate(
          () =>
            document.body.scrollWidth <= innerWidth &&
            bench.sides.every(
              (s) => s.panel.scrollWidth <= s.panel.clientWidth,
            ),
        ),
        "overflow at " + width,
      );
      await click("tuneB");
      assert.ok(
        await p.evaluate(
          () =>
            document.querySelector("#edit").scrollWidth <=
            document.querySelector("#edit").clientWidth,
        ),
      );
      await p.keyboard.press("Escape");
    }
    await click("setup");
    await click("experimentTools summary");
    await click("demo");
    await flush();
    await click("setup");
    await select("hour", "21");
    await click("setup");
    await flush();
    await shot("mobile");
    assert.deepEqual(await storage(), original);
    await click("back");
    await p.waitForFunction(
      "typeof plan!=='undefined' && plan.scenario==='night'",
    );
    assert.deepEqual(
      await p.evaluate(() => JSON.parse(JSON.stringify(Lab.pack(plan)))),
      sample,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS offline A/B pixels, controls, snapshot, synchronized time, alarm routing, storage isolation and narrow layouts",
    );
  } finally {
    await browser.close();
  }
})();
