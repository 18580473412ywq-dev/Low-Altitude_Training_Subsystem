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
          "v07-review-" + name + ".jpg",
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
    async function tune(key, value) {
      await click("tuneB");
      const input = p.locator("#param-" + key);
      if (key === "resolution") await input.selectOption(value);
      else await input.fill(String(value));
      await click("paramForm .primary");
      await flush();
    }
    await p.goto(url("compare.html"));
    await p.waitForFunction(
      "typeof bench!=='undefined' && bench.ready && !city.pending && bench.sides[0].time>0",
    );
    await click("reset");
    await flush();
    assert.equal(await p.evaluate(() => bench.seconds), 0);

    const fit = () =>
      p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".metrics b")].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      );
    for (const mode of [
      "night",
      "thermal",
      "radar",
      "rgb",
      "laser",
      "inertial",
    ]) {
      await click(mode);
      await flush();
      assert.ok(await fit(), mode);
      const result = await p.innerText("#diff");
      console.log(mode, result);
      assert.ok(result.length <= 42);
      if (mode === "thermal" || mode === "laser")
        assert.ok(await p.locator(".marks .emphasis:visible").count());
      if (mode === "radar" || mode === "thermal") await shot(mode);
      await click("details");
      assert.equal(
        await p.innerText("#allTitle"),
        (await p.innerText("#" + mode)) + "对比",
      );
      assert.equal(await p.innerText("#stamp"), "深圳湾 · 0.00 s");
      assert.ok((await p.innerText("#notes")).length <= 20);
      assert.equal(await p.isVisible("#rows .same"), false);
      if (mode === "night") {
        assert.equal(await p.locator("#rows tr.changed").count(), 2);
        await shot("snapshot");
        await click("toggleRows");
        assert.ok(await p.isVisible("#rows .same"));
      }
      await click("close");
    }
    async function stability(width, height) {
      await p.setViewportSize({ width, height });
      await flush();
      assert.ok(await fit());
      await click("pause");
      const samples = await p.evaluate(async () => {
        const list = [];
        for (let i = 0; i < 50; i++) {
          await new Promise(requestAnimationFrame);
          const boxes = Array.from(
            document.querySelectorAll(".metrics span,.metrics b"),
            (el) => {
              const { x, y } = el.getBoundingClientRect();
              return [x, y];
            },
          );
          list.push({
            boxes,
            value: document.querySelector(".metrics span:last-child b")
              .textContent,
          });
        }
        return {
          count: list[0].boxes.length,
          changed: list[0].value !== list.at(-1).value,
          shift: Math.max(
            ...list.flatMap((s) =>
              s.boxes.flatMap(([x, y], j) => [
                Math.abs(x - list[0].boxes[j][0]),
                Math.abs(y - list[0].boxes[j][1]),
              ]),
            ),
          ),
        };
      });
      console.log(width, height, samples);
      assert.deepEqual(samples, { count: 16, changed: true, shift: 0 });
      await click("pause");
      await flush();
      if (width === 1662) await shot("inertial");
      const rows = await p.evaluate(
        () =>
          new Set(
            [
              ...document.querySelectorAll(".panel:first-child .metrics span"),
            ].map((x) => x.offsetTop),
          ).size,
      );
      assert.equal(rows, width === 1662 ? 1 : 2);
    }
    await stability(1662, 944);
    await stability(1024, 768);
    await stability(390, 844);
    await p.setViewportSize({ width: 1440, height: 900 });
    await click("night");
    await click("reset");
    await select("modelB", "far");
    await flush();
    const box = await p.evaluate(() => {
      const rect = document.querySelector(".fovBox:not([hidden])");
      const [a, b] = bench.sides.map((s) =>
        Math.tan((s.d.fov * Math.PI) / 360),
      );
      return {
        name: rect.dataset.label,
        ratio: b / a,
        actual:
          rect.getBoundingClientRect().width /
          rect.parentNode.getBoundingClientRect().width,
      };
    });
    assert.equal(box.name, "B 视场");
    assert.ok(Math.abs(box.ratio - box.actual) < 0.001);
    await click("zoom");
    await flush();
    const aim = async () =>
      p.evaluate(() =>
        Array.from(document.querySelectorAll(".reticle"), (el) => {
          const area = el.parentNode.getBoundingClientRect(),
            mark = el.getBoundingClientRect();
          return [
            (mark.left + mark.width / 2 - area.left) / area.width - 0.5,
            mark.width / area.width,
          ];
        }),
      );
    const frame = await p.locator(".screen").last().boundingBox();
    await p.mouse.move(
      frame.x + frame.width * 0.67,
      frame.y + frame.height * 0.46,
    );
    const [left, right] = await aim();
    assert.ok(right[0] > 0.15);
    left.forEach((v, i) =>
      assert.ok(Math.abs(v - box.ratio * right[i]) < 0.001),
    );
    await shot("field");
    const pixelDifference = () =>
      p.evaluate(() => {
        const [a, b] = Array.from(
          document.querySelectorAll(".loupe canvas"),
          (c) => c.getContext("2d").getImageData(0, 0, 200, 132).data,
        );
        return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
      });
    await click("setup");
    await click("experimentTools summary");
    await click("equal");
    await flush();
    assert.equal(await pixelDifference(), 0);
    assert.equal(await p.locator(".fovBox:visible").count(), 0);
    await tune("noisePct", 38);
    const dist = await pixelDifference();
    console.log("Loupe mean absolute difference", dist);
    assert.ok(dist > 1);
    await shot("noise");
    assert.match(await p.innerText("#diff"), /B 颗粒更明显/);
    await click("details");
    assert.match(await p.innerText("#notes"), /像素均差/);
    await click("close");
    await click("setup");
    await click("experimentTools summary");
    await click("equal");
    await tune("resolution", "640×480");
    assert.match(await p.innerText("#diff"), /A 采样更细/);
    assert.ok((await pixelDifference()) > 0);
    await p.setViewportSize({ width: 390, height: 844 });
    for (const mode of [
      "night",
      "thermal",
      "rgb",
      "laser",
      "radar",
      "inertial",
    ]) {
      await select("compactKind", mode);
      await flush();
      assert.ok(await fit());
      if (mode !== "night")
        assert.equal(await p.locator(".loupe:visible").count(), 0);
      assert.equal(
        await p.isVisible("#zoom"),
        !["radar", "inertial"].includes(mode),
      );
      await click("details");
      assert.ok(await fit());
      await click("close");
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS six modes, snapshots, fixed grid, shared FOV, magnification, mobile",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
