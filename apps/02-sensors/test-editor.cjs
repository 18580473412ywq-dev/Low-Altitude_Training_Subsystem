const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs"),
  path = require("node:path");
const lab = require("./catalogue.js");
for (const airframe in lab.airframes)
  for (const scenario in lab.missions) {
    const s = { ...lab.initial(), airframe, scenario };
    assert.deepEqual(lab.load(JSON.parse(JSON.stringify(lab.pack(s)))), s);
  }
const sample = JSON.parse(
  fs.readFileSync(path.join(__dirname, "example.json"), "utf8"),
);
const upgraded = lab.pack(lab.load(sample));
assert.equal(upgraded.schema_version, "1.1");
assert.deepEqual(lab.load(upgraded), lab.load(sample));
sample.parameters.mounts[0].device.range = 999;
assert.throws(() => lab.load(sample));
sample.parameters.mounts[0].device.range = 650;
sample.parameters.editor.fits.eve.A = "rd";
assert.throws(() => lab.load(sample));
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 860 },
    });
    p.setDefaultTimeout(13000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error" || /context lost/i.test(m.text())) {
        console.log(m.text());
        errors.push(m.text());
      }
    });
    const ready = () =>
      p.waitForFunction(
        "studioView.asset.eve && !byId('loading').offsetHeight",
      );
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          name + ".jpg",
        ),
        quality: 91,
      });
    const choose = (id, v) => p.selectOption("#" + id, v);
    const inspect = (fn) => p.evaluate(fn);
    const click = (key) => p.click("#" + key);
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await ready();
    assert.deepEqual(
      await inspect(() => [
        analysis.issues.length,
        analysis.items.length,
        studioView.mounts.children[0].children.length > 1,
      ]),
      [0, 4, true],
    );
    await shot("assembly");
    const cam = () => inspect(() => studioView.camera.position.toArray());
    const start = await cam();
    await p.mouse.move(610, 305);
    await p.mouse.down();
    await p.mouse.move(720, 390);
    await p.mouse.up();
    assert.notDeepEqual(await cam(), start);
    const length = () => inspect(() => studioView.camera.position.length());
    const before = await length();
    await p.mouse.wheel(0, -175);
    await p.waitForFunction("studioView.camera.position.length()<" + before);
    await click("home");
    await choose("mission", "fire");
    assert.deepEqual(
      await inspect(() => [analysis.fit.B, analysis.missing[0][0]]),
      ["ir", "thermal"],
    );
    await shot("fire");
    await click("openPlan");
    await p.click("#suggest summary");
    await p.click("#suggest button");
    await click("cancel");
    await click("closePlan");
    await click("slots button:nth-child(2)");
    await choose("model", "hot");
    await click("install");
    await click("confirm");
    assert.equal(await inspect(() => analysis.issues.length), 0);
    await choose("mission", "cold");
    assert.ok(await inspect(() => analysis.issues.length >= 2));
    await choose("mission", "fog");
    await click("markers button:nth-child(3)");
    await choose("model", "wide");
    await click("install");
    await click("confirm");
    assert.ok(
      await inspect(
        () => analysis.over && analysis.issues.some((t) => t.includes("供电")),
      ),
    );
    await choose("plane", "kite");
    assert.equal(await inspect(() => byId("open").disabled), false);
    assert.deepEqual(await inspect(() => previewConfig().items), []);
    await click("slots button:nth-child(2)");
    await choose("model", "wide");
    await click("install");
    await click("confirm");
    assert.ok(
      await inspect(
        () =>
          analysis.kg > analysis.frame.kg &&
          analysis.watts > analysis.frame.watts,
      ),
    );
    await shot("kite");
    await choose("plane", "eve");
    assert.equal(await inspect(() => analysis.fit.C), "wide");
    await click("more");
    await click("reset");
    await click("confirm");
    await choose("mission", "night");
    await click("editModel");
    await p.fill("#name", "NV 定制");
    await p.fill("#range", "1300");
    await p.fill("#low", "90");
    await click("newModel");
    assert.equal(await inspect(() => Object.keys(plan.custom).length), 0);
    await p.fill("#low", "-40");
    await click("newModel");
    await click("install");
    await click("confirm");
    assert.equal(await inspect(() => analysis.issues.length), 0);
    await click("save");
    await p.fill("#schemeName", "飞行测试");
    await click("confirm");
    const saved = await inspect(() => plan);
    const downloading = p.waitForEvent("download");
    await click("more");
    await click("export");
    const data = JSON.parse(
      fs.readFileSync(await (await downloading).path(), "utf8"),
    );
    assert.deepEqual(lab.load(data), saved);
    assert.equal(data.parameters.mounts[0].device.range, 1300);
    await p.reload();
    await ready();
    await click("manage");
    await p.click("#libraryList .saved button:first-of-type");
    await click("confirm");
    assert.deepEqual(await inspect(() => plan), saved);
    await click("more");
    await click("reset");
    await click("confirm");
    const upload = (text) =>
      p.setInputFiles("#file", {
        name: "plan.json",
        mimeType: "application/json",
        buffer: Buffer.from(text),
      });
    await upload(JSON.stringify(data));
    await click("confirm");
    await p.waitForFunction("plan.scenario==='night'");
    assert.deepEqual(await inspect(() => plan), saved);
    await upload('{"schema_version":"2"}');
    await p.waitForFunction("byId('message').textContent.includes('无效')");
    assert.deepEqual(await inspect(() => plan), saved);
    console.log(
      "PASS 5 missions, 2 airframes, fit, loads, custom device, save, download, import validation",
    );
    await click("audioSettings");
    await click("listen");
    await p.waitForFunction("sound.context?.state==='running'");
    const audio = await inspect(async () => {
      const meter = sound.context.createAnalyser();
      sound.output.connect(meter);
      let values = [];
      for (const k of ["fit", "mode", "ping", "alert"]) {
        sound.play(k);
        const prev = sound.voice;
        sound.play(k);
        if (!prev || prev !== sound.voice) throw Error("duplicate cue");
        await new Promise((r) => setTimeout(r, 65));
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        values.push(Math.max(...data.map(Math.abs)));
      }
      sound.output.disconnect(meter);
      return values;
    });
    console.log("cue peaks", audio);
    assert.ok(audio.every((v) => v > 0.0001));
    await click("closeAudio");
    await click("mute");
    await click("audioSettings");
    await click("listen");
    assert.equal(await inspect(() => sound.voice), null);
    await click("closeAudio");
    await click("mute");
    await click("audioSettings");
    await p.locator("#volume").press("Home");
    await click("listen");
    assert.equal(await inspect(() => sound.voice), null);
    await p.locator("#volume").press("PageUp");
    await p.keyboard.press("Escape");
    await inspect(() => {
      window.cues = [];
      sound.setHost((e) => cues.push(e.type));
    });
    const enter = async () => {
      const navigation = p.waitForEvent("framenavigated", {
        predicate: (f) => f.url().includes("preview.html"),
      });
      await click("open");
      const frame = await navigation;
      await frame.waitForLoadState("load");
      await frame.waitForFunction(
        "typeof last!=='undefined'&&last>0&&city.ready&&!city.pending",
      );
      return frame;
    };
    const selectMode = async (frame, id) => {
      await p.click("#devicePicker");
      await p.click('[data-id="' + id + '"]');
      await frame.waitForFunction(
        "feeds.current?.id==='" +
          id +
          "' && el('feedInfo').textContent.length>0",
      );
    };
    let f = await enter();
    assert.equal(await f.evaluate(() => hour.value), "21");
    await selectMode(f, "A");
    await click("audioSettings");
    await p.keyboard.press("Escape");
    assert.equal(await p.isVisible("#preview"), true);
    await shot("night-vision");
    assert.ok(
      await f.evaluate(
        () =>
          uniforms.deviceMode.value === 1 &&
          el("feedInfo").textContent.includes("1300"),
      ),
    );
    await selectMode(f, "B");
    if (!(await f.isVisible("#hour"))) await f.click("#environmentButton");
    await f.selectOption("#hour", "14");
    await f.waitForTimeout(350);
    await shot("thermal");
    assert.equal(await f.evaluate(() => uniforms.deviceMode.value), 2);
    await selectMode(f, "C");
    await shot("radar");
    await p.waitForFunction("cues.includes('sensor.echo')");
    assert.equal(
      await inspect(() => cues.filter((x) => x === "sensor.echo").length),
      1,
    );
    assert.equal(
      await f.evaluate(() => el("feedInfo").textContent),
      "3 个模拟回波",
    );
    await selectMode(f, "D");
    assert.equal(await inspect(() => cues.at(-1)), "sensor.mode");
    await p.click("#devicePicker");
    await p.click('[data-id=""]');
    await f.waitForFunction(
      "!feeds.current && !el('optics').hidden && !uniforms.deviceMode.value",
    );
    await selectMode(f, "C");
    await click("assembly");
    assert.ok(await inspect(() => cues.at(-1) === "stop" && !sound.voice));
    await inspect(() => sound.setHost(null));
    await click("slots button:nth-child(3)");
    await click("remove");
    await click("confirm");
    assert.equal(
      await inspect(() => studioView.mounts.children[2].children.length),
      1,
    );
    f = await enter();
    assert.equal(await p.locator('[data-id="C"]').count(), 0);
    assert.ok(
      await f.evaluate(
        () => !payload.items.some((i) => i.device.kind === "radar"),
      ),
    );
    await click("assembly");
    await click("more");
    await click("reset");
    await click("confirm");
    for (const [width, height] of [
      [1280, 720],
      [390, 844],
      [1440, 860],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(150);
      assert.ok(
        await inspect(
          () =>
            document.body.scrollWidth <= innerWidth &&
            byId("stage").clientHeight > 200,
        ),
        "layout " + width,
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS signal output, dedup, mute, volume, MFD modes, radar teardown, removal, layouts",
    );
  } finally {
    await browser.close();
  }
})();
