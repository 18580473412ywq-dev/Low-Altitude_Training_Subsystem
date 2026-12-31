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
          "v010-mount-" + name + ".jpg",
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

    const lab = require("./catalogue.js");
    const sample = require("./example-v07.json");
    const legacy = lab.load(sample);
    assert.throws(() =>
      lab.validateFrame({ ...legacy.frames.frame7, origin: "bad" }),
    );
    const ready = async () => {
      await p.reload();
      await p.waitForFunction("studioView.asset.eve");
      await flush();
    };
    const current = () =>
      p.evaluate(() => structuredClone(plan.frames[plan.airframe]));
    const checkLabels = async () => {
      assert.equal(await p.locator("#airSource").count(), 0);
      assert.doesNotMatch(
        await p.locator("dialog[open]").textContent(),
        /设计来源|实机参考|虚构/,
      );
    };
    const save = async (button = "saveAir") => {
      await click(button);
      await checkLabels();
      await click("confirm");
      await flush();
    };
    const count = () => p.locator("#slotPicker button").count();
    const xyz = () =>
      p.evaluate(() => ["X", "Y", "Z"].map((k) => +byId("mount" + k).value));
    const active = () => p.innerText('#slotPicker [aria-pressed="true"]');
    const hide = async () => assert(await p.isHidden("#landing"));
    const esc = () => p.keyboard.press("Escape");
    const position = () =>
      p.evaluate(() => {
        const r = byId("stage").getBoundingClientRect();
        for (const dy of [-0.02, 0.05, -0.08, 0, -0.1, 0.1])
          for (const dx of [0, 0.08, -0.08, 0.15, -0.15]) {
            const x = Math.round(r.left + r.width * (0.5 + dx)),
              y = Math.round(r.top + r.height * (0.5 + dy));
            const point = studioView.surface(x, y);
            if (point && document.elementFromPoint(x, y)?.tagName === "CANVAS")
              return { x, y, point, left: r.left };
          }
        throw Error("template surface unavailable");
      });
    const hover = async ({ x, y }) => {
      await p.mouse.move(x, y);
      const marker = await p.locator("#landing").boundingBox();
      assert(
        marker &&
          Math.hypot(
            marker.x + marker.width / 2 - x,
            marker.y + marker.height / 2 - y,
          ) < 1,
      );
      assert(await p.isHidden("#gizmo"));
      assert(await p.isHidden("#markers"));
      assert(!(await p.evaluate(() => studioView.mounts.visible)));
    };
    const checkLayout = async () => {
      await flush();
      await layout();
      assert(
        await p.evaluate(() => {
          const b = byId("airBox"),
            foot = b.querySelector(".dialogActions").getBoundingClientRect();
          return (
            b.scrollWidth <= b.clientWidth + 1 &&
            ["addMount", "relocate", "coverageBar"].every((k) => {
              const r = byId(k).getBoundingClientRect();
              return (
                r.top > 0 &&
                r.bottom < foot.top &&
                document
                  .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
                  ?.closest("#" + k)
              );
            })
          );
        }),
      );
    };
    await click("editAir");
    await checkLabels();
    await shot("profile");
    await p.fill("#airName", "表面选点测试");
    await click("slotTab");
    await checkLayout();
    await shot("tools");
    await click("addMount");
    await flush();
    const at = await position();
    await hover(at);
    await shot("hover");
    assert.match(await p.innerText("#mountReadout"), /新增安装点/);
    await p.mouse.move(at.left + 8, at.y);
    await hide();
    await hover(at);
    await p.mouse.move(at.left - 8, at.y);
    await hide();
    await hover(at);
    await esc();
    await hide();
    assert.equal(await count(), 4);
    assert(await p.isVisible("#airBox"));
    await click("addMount");
    await flush();
    await hover(at);
    await p.mouse.down();
    await p.mouse.move(at.x + 32, at.y);
    await p.mouse.move(at.x, at.y);
    await p.mouse.up();
    assert.equal(await count(), 4);
    await hide();
    await click("airHome");
    await hover(at);
    await p.mouse.click(at.x, at.y);
    await flush();
    await hide();
    assert.equal(await active(), "E");
    assert.deepEqual(await xyz(), at.point);
    await save();
    await ready();
    assert(!Object.hasOwn(await current(), "origin"));
    assert.deepEqual((await current()).slots.at(-1).xyz, at.point);
    await click("editAir");
    await p.fill("#airName", "虚构是我的机型名");
    await click("saveAir");
    await click("confirm");
    await ready();
    assert.equal((await current()).name, "虚构是我的机型名");
    assert(!Object.hasOwn(await current(), "origin"));
    await click("editAir");
    await p.fill("#airName", "自定义机型副本");
    await save("copyAir");
    await ready();
    assert(!Object.hasOwn(await current(), "origin"));
    const exported = await p.evaluate(() =>
      JSON.parse(JSON.stringify(Lab.pack(plan))),
    );
    assert.deepEqual(
      lab.load(exported).frames[exported.parameters.aircraft_id],
      await current(),
    );
    console.log(
      "PASS creation, names, copy, no inferred origin, hover hit, miss, leave, cancel, drag-back, persistence",
    );

    await p.setInputFiles("#file", path.join(__dirname, "example-v07.json"));
    await click("confirm");
    await ready();
    assert.deepEqual(await current(), legacy.frames.frame7);
    await p.setViewportSize({ width: 1280, height: 720 });
    await click("editAir");
    await checkLabels();
    await click("slotTab");
    await click("slotPicker button:nth-child(2)");
    await checkLayout();
    const orig = await xyz();
    const note = () => p.textContent("#coverageNote");
    const previousNote = await note();
    await click("relocate");
    await flush();
    const newPos = await position();
    await hover(newPos);
    assert.match(await p.innerText("#mountReadout"), /重选 B/);
    const previewNote = await note();
    assert.notEqual(previousNote, previewNote);
    assert.deepEqual(await xyz(), orig);
    await p.mouse.move(newPos.left + 6, newPos.y);
    await hide();
    assert.equal(await note(), previousNote);
    await hover(newPos);
    await shot("relocate");
    await p.mouse.click(newPos.x, newPos.y);
    await flush();
    assert.equal(await active(), "B");
    assert.equal(await note(), previewNote);
    assert.deepEqual(await xyz(), newPos.point);
    assert.equal(await count(), 5);
    assert.match(await p.innerText("#mountCoverage"), /激光/);
    await click("undoMount");
    assert.deepEqual(await xyz(), orig);
    await click("relocate");
    await flush();
    await p.mouse.click(newPos.x, newPos.y);
    await save();
    await ready();
    const updated = await current();
    assert.equal(updated.origin, legacy.frames.frame7.origin);
    assert.deepEqual(updated.slots[1], {
      ...legacy.frames.frame7.slots[1],
      xyz: newPos.point,
    });
    assert.equal(await p.evaluate(() => analysis.fit.B), "laser");
    await select("plane", "frame8");
    await click("editAir");
    await checkLabels();
    await p.fill("#airKg", "2.4");
    await save();
    await ready();
    assert.equal((await current()).origin, "实机参考");
    await click("editAir");
    await save("copyAir");
    await ready();
    assert.equal((await current()).origin, "实机参考");
    console.log(
      "PASS old JSON, slot B reseat, undo, ID, angles, device and both legacy metadata values",
    );

    await select("plane", "kite");
    await p.setViewportSize({ width: 390, height: 844 });
    await click("editAir");
    await click("slotTab");
    await p.tap("#addMount");
    await flush();
    const touch = await position();
    const cdp = await p.context().newCDPSession(p);
    const dispatch = (type, points = []) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const finger = { x: touch.x, y: touch.y };
    await dispatch("touchStart", [finger]);
    await flush();
    assert(await p.isVisible("#landing.touch"));
    assert.match(await p.innerText("#mountReadout"), /松手/);
    await shot("touch");
    await dispatch("touchCancel");
    await hide();
    assert.equal(await count(), 3);
    await dispatch("touchStart", [finger]);
    await dispatch("touchEnd");
    await flush();
    await hide();
    assert.equal(await active(), "D");
    assert.deepEqual(await xyz(), touch.point);
    await select("trial", "laser");
    await p.tap("#coverageInfo summary");
    await checkLayout();
    await shot("mobile");
    assert(await p.isHidden("#removeMount"));
    await p.tap("#relocate");
    await flush();
    assert.match(await p.innerText("#mountReadout"), /重选 D/);
    const spot = await position();
    await p.touchscreen.tap(spot.x, spot.y);
    await flush();
    assert.deepEqual(await xyz(), spot.point);
    assert.equal(await active(), "D");
    assert.equal(await p.inputValue("#trial"), "laser");
    await p.tap("#undoMount");
    assert.deepEqual(await xyz(), touch.point);
    await p.tap("#mountProps summary");
    await p.fill("#mountName", "");
    await p.tap("#mountProps summary");
    await click("saveAir");
    assert(await p.isVisible("#mountName"));
    await p.fill("#mountName", "侧位");
    await p.tap("#mountProps summary");
    await save();
    assert.equal(await p.evaluate(() => analysis.fit.D), null);
    assert.deepEqual(errors, []);
    console.log(
      "PASS narrow touch preview, cancel and tap, reselect, trial and coverage visible, invalid field, no trial persisted",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
