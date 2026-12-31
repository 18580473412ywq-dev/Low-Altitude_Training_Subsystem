const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict"),
  path = require("node:path");
const url = (name) =>
  require("node:url").pathToFileURL(path.join(__dirname, name)).href;
const lab = require("./catalogue.js"),
  find = require("./planner.js"),
  sample = require("./example-v07.json"),
  saved = lab.load(sample);
const clone = (v) => JSON.parse(JSON.stringify(v));
assert.deepEqual(clone(lab.pack(saved)), sample);
assert.equal(find(saved, lab).status, "当前达标");
const reduced = structuredClone(saved);
reduced.frames.frame7.slots.pop();
delete reduced.fits.frame7.E;
assert.equal(find(reduced, lab).status, "现有库无解");
for (const change of [
  (p) => (p.editor.frames.frame7.base = "unregistered"),
  (p) => (p.editor.frames.frame7.slots[1].axis = [0, 0, 0]),
  (p) => (p.editor.frames.frame7.slots[2].id = "A"),
  (p) => (p.editor.frames.frame7.slots[0].accept = ["inertial"]),
  (p) => (p.editor.frames.frame7.slots[0].xyz = [100, 0, 0]),
  (p) => p.mounts[0].xyz[1]++,
  (p) => p.limits.watts++,
  (p) => p.mounts[1].device.biasM++,
  (p) => (p.editor.frames.frame7.slots[0].accept = []),
  (p) => (p.editor.frames.frame7.kg = -1),
]) {
  const doc = structuredClone(sample);
  change(doc.parameters);
  assert.throws(() => lab.load(doc));
}
for (const key of ["color", "laser"]) {
  const d = structuredClone(lab.stock[key]);
  lab.validate(d);
  for (const [k, [, min, max]] of Object.entries(lab.special[d.kind])) {
    assert.throws(() => lab.validate({ ...d, [k]: max + 1 }));
    assert.throws(() => lab.validate({ ...d, [k]: min - 1 }));
  }
}
console.log("PASS 1.3 schema, malformed mounts, planner and physical fields");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
        offline: true,
        viewport: { width: 1440, height: 900 },
      }),
      errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (id) => p.click("#" + id),
      select = (id, value) => p.selectOption("#" + id, String(value)),
      fill = (id, v) => p.fill("#" + id, String(v));
    const value = (id) => p.inputValue("#" + id);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v07-" + name + ".jpg",
        ),
        quality: 91,
      });
    await p.goto(url("index.html"));

    const current = () => p.evaluate(() => JSON.parse(JSON.stringify(plan)));
    const open = async () => {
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
      await p.click("#devicePicker");
      await p.click('[data-id="' + id + '"]');
      await f.waitForFunction(
        (id) => feeds.current?.id === id && !!feeds.reading,
        id,
      );
    };
    const flush = () =>
      p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
    await p.waitForFunction("studioView.asset.eve");
    const before = await current();
    await click("editAir");
    assert(await p.isHidden("#dropAir"));
    await fill("airName", "测试副本");
    await fill("airKg", 0);
    await click("saveAir");
    assert(await p.isVisible("#airBox"));
    await fill("airKg", 11);
    await click("slotTab");
    await click("precision summary");
    await fill("mountX", 200);
    await click("saveAir");
    assert(await p.isVisible("#airBox"));
    await fill("mountX", 1.25);
    await fill("mountYaw", 80);
    await flush();
    assert.equal(
      await p.evaluate(() => studioView.mounts.children[0].position.x),
      1.25,
    );
    await click("mountProps summary");
    await click("accept-night");
    await click("saveAir");
    assert.match(await p.innerText("#detail"), /移除 A/);
    await click("cancel");
    await click("cancelAir");
    assert.deepEqual(await current(), before);
    await click("editAir");
    await fill("airName", "试验飞机");
    await click("slotTab");
    await click("addMount");
    await click("autoMount");
    await click("addMount");
    await click("autoMount");
    assert(await p.isDisabled("#addMount"));
    await click("mountProps summary");
    await click("removeMount");
    await click("saveAir");
    await click("confirm");
    const custom = await value("plane");
    assert.match(custom, /^frame/);
    assert.equal(await p.locator("#slots button").count(), 5);
    await click("editAir");
    await click("copyAir");
    await click("confirm");
    assert.notEqual(await value("plane"), custom);
    await click("editAir");
    await click("dropAir");
    await click("confirm");
    assert.equal(await value("plane"), "eve");
    await select("plane", "kite");
    await click("editAir");
    assert.equal(await p.locator("#airSource").count(), 0);
    await click("slotTab");
    await click("mountProps summary");
    await select("mountType", "in");
    await click("saveAir");
    await click("confirm");
    assert.ok(await p.isEnabled("#open"));
    assert.deepEqual(await p.evaluate(() => previewConfig().items), []);
    assert.equal(await p.evaluate(() => analysis.fit.A), null);
    await select("plane", "eve");
    await select("model", "color");
    await click("editModel");
    await click("advanced");
    await fill("ev", 1.5);
    await click("newModel");
    await click("install");
    await click("confirm");
    await p.reload();
    assert.equal(
      await p.evaluate(() => analysis.library[analysis.fit.A].ev),
      1.5,
    );
    console.log(
      "PASS templates, isolated updates, limits, coordinates, compatibility removal, new model, copy, delete and reload",
    );
    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    assert.deepEqual(await current(), saved);
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    assert.deepEqual(await current(), saved);
    await click("save");
    await fill("schemeName", "机型试验");
    await click("confirm");
    await click("more");
    await click("reset");
    await click("confirm");
    assert.equal(await value("plane"), "eve");
    await select("plane", "frame7");
    assert.equal(await p.evaluate(() => analysis.items.length), 0);
    await click("manage");
    await click("libraryList .saved button");
    await click("confirm");
    assert.deepEqual(await current(), saved);
    await select("plane", "frame8");
    assert.ok(await p.isEnabled("#open"));
    assert.deepEqual(await p.evaluate(() => previewConfig().items), []);
    await select("plane", "frame7");
    await shot("main");
    await click("editAir");
    await shot("profile");
    await click("slotTab");
    await click("slotPicker button:nth-child(5)");
    await flush();
    await shot("mount");
    await p.setViewportSize({ width: 390, height: 844 });
    await flush();
    assert(
      await p
        .locator("#airBox")
        .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    );
    assert(
      await p.evaluate(
        () =>
          byId("placeActions").getBoundingClientRect().bottom <=
          document
            .querySelector("#airBox .dialogActions")
            .getBoundingClientRect().top,
      ),
    );
    assert(
      await p.evaluate(() => {
        const rects = [...document.querySelectorAll("#markers button")].map(
          (e) => e.getBoundingClientRect(),
        );
        return rects.every((r, i) =>
          rects
            .slice(i + 1)
            .every((s) => Math.hypot(r.x - s.x, r.y - s.y) > 30),
        );
      }),
    );
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll("#markers button")].every(
          (e) =>
            e.getBoundingClientRect().top >
            byId("airStats").getBoundingClientRect().bottom,
        ),
      ),
    );
    await shot("mobile");
    await p.keyboard.press("Escape");
    await p.setViewportSize({ width: 1440, height: 900 });
    await click("editScene");
    assert(await p.isChecked("#need-laser"));
    await click("targetTab");
    await select("coverageDevice", "B");
    assert.match(await p.innerText("#coverageResult"), /预计检出/);
    await click("cancelScene");
    let f = await open();
    await mode(f, "A");
    assert((await f.evaluate(() => feeds.reading.targets.length)) > 0);
    await shot("camera");
    await mode(f, "B");
    const hits = await f.evaluate(() => feeds.reading.hits);
    assert.equal(hits.length, 2);
    await shot("laser");
    await f.click("#readings");
    assert.match(await f.innerText("#readRows"), /测距误差/);
    await f.click("#closeReadings");
    await click("assembly");
    const link = await p.locator("#experiment").evaluate((e) => e.href);
    await click("editAir");
    await click("slotTab");
    await click("slotPicker button:nth-child(2)");
    await click("precision summary");
    await fill("mountYaw", 90);
    await click("saveAir");
    await click("confirm");
    f = await open();
    await mode(f, "B");
    assert.equal(await f.evaluate(() => feeds.reading.hits.length), 0);
    await click("assembly");
    console.log(
      "PASS cockpit orientation, laser",
      hits.map((t) => [t.id, t.distance, t.measured]),
    );
    await p.goto(link);
    await p.waitForFunction(
      "typeof bench!=='undefined' && bench.ready && !city.pending && bench.sides[0].time>0",
    );
    await click("reset");
    await click("laser");
    await flush();
    const readings = () => p.evaluate(() => bench.sides.map((s) => s.reading));
    const [a, b] = await readings();
    assert.equal(await value("mountChoice"), "B");
    assert.equal(a.hits.length, 2);
    assert.equal(a.hits[0].distance, hits[0].distance);
    assert(Math.abs(b.hits[0].measured - a.hits[0].measured - 12) < 1e-6);
    assert.equal((await p.innerText("#diff")).split("固定偏差").length, 2);
    await shot("range");
    await click("setup");
    await click("experimentTools summary");
    await click("equal");
    await flush();
    const pair = await readings();
    assert.deepEqual(pair[0], pair[1]);
    await click("setup");
    await select("mountChoice", "E");
    await flush();
    assert.notEqual((await readings())[0].hits[0].distance, a.hits[0].distance);
    await click("rgb");
    await flush();
    const means = () =>
      p.evaluate(() => bench.sides.map((s) => s.values[3][1]));
    const [lo, hi] = await means();
    assert(hi > lo);
    assert(
      await p.evaluate(() =>
        bench.sides.every((s) =>
          s.reading.targets.every((t) => {
            const mark = s.tags[t.index].getBoundingClientRect(),
              r = s.canvas.getBoundingClientRect();
            return (
              Math.abs(
                mark.top + mark.height / 2 - (r.top + (1 - t.v) * r.height),
              ) < 1
            );
          }),
        ),
      ),
    );
    assert.equal((await p.innerText("#diff")).split("曝光补偿").length, 2);
    await shot("rgb");
    await click("setup");
    await click("experimentTools summary");
    await click("equal");
    await flush();
    assert.equal(...(await means()));
    await click("tuneB");
    await fill("param-saturation", 0);
    await click("paramForm .primary");
    await flush();
    assert(
      await p.evaluate(() =>
        bench.sides[0].sample.some((c, i) => c !== bench.sides[1].sample[i]),
      ),
    );
    await p.setViewportSize({ width: 390, height: 844 });
    await flush();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS A/B shared installation, +12 m, EV 0/1",
      lo,
      hi,
      "saturation, mobile",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
