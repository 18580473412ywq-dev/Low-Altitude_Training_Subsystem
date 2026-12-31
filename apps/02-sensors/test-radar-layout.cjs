const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1280, height: 720 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const wait = (s) => page.waitForFunction(s);
    const click = (id) => page.click("#" + id);
    const shot = async (name) => {
      await page.waitForTimeout(240);
      const capture = ["single", "settings"].includes(name)
        ? page.locator("#sensorDock")
        : page;
      await capture.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v012-radar-" + name + ".jpg",
        ),
        quality: 96,
      });
    };
    const check = async (id = "sensorRead") => {
      const rows = page.locator("#" + id + " .radarMetrics");
      await rows.locator("span").nth(3).waitFor();
      assert.deepEqual(await rows.locator("span").allTextContents(), [
        "回波",
        "T1 方位",
        "参考斜距",
        "设备测量",
      ]);
      assert(
        await rows.evaluate((el) => {
          const [count, angle, ref, measured] = el.querySelectorAll("b");
          return (
            count.textContent === "3 个" &&
            angle.textContent.endsWith("°") &&
            ref.textContent.endsWith(" m") &&
            measured.textContent !== ref.textContent &&
            Array.from(el.querySelectorAll("div")).every(
              (section) => section.scrollWidth <= section.clientWidth + 1,
            ) &&
            el.scrollWidth <= el.clientWidth + 1 &&
            document.querySelector("#sensorDock").scrollWidth <=
              document.querySelector("#sensorDock").clientWidth + 1
          );
        }),
      );
    };
    await page.goto(
      pathToFileURL(path.resolve(__dirname, "../01-scene/index.html")).href,
    );
    await wait("city.ready&&aircraft.exterior.eve");
    await click("startPage");
    await page.setInputFiles(
      "#sensorFile",
      path.join(__dirname, "example-v011.json"),
    );
    await wait("flightDeck.sensors?.state.output?.id==='C'");
    await click("sensorFold");
    await click("sensorTools");
    await click("recoverSensors");
    await check();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await shot("mfd");
    await click("sensorFold");
    await check();
    await shot("single");
    await click("dualSensor");
    await page.selectOption("#sensorSelect", "A");
    await page.selectOption("#secondSelect", "C");
    await check("secondRead");
    await shot("pair");
    await page.setViewportSize({ width: 390, height: 844 });
    await check("secondRead");
    await shot("narrow");
    await page.setViewportSize({ width: 1280, height: 720 });
    await click("dualSensor");
    await page.selectOption("#sensorSelect", "C");
    await check();
    await click("academy");
    await page.click('[data-subject="takeoff"]');
    await page.click('[data-mode="practice"]');
    await click("begin");
    await wait(
      "flightDeck.lesson&&$('sensorDock').classList.contains('folded')",
    );
    await click("sensorFold");
    await click("sensorTools");
    await click("recoverSensors");
    await check();
    await shot("settings");
    await page.selectOption("#targetMode", "original");
    await page.waitForSelector("#sensorRead .radarMiss");
    assert.equal(await page.locator("#sensorRead span").count(), 1);
    await page.selectOption("#targetMode", "course");
    await check();
    await click("resetSensors");
    await wait("$('sensorRead').textContent==='无有效数据'");
    assert.equal(await page.locator(".radarMetrics").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS radar display, single, dual, narrow, training placement, no hits and signal loss",
    );
  } finally {
    await browser.close();
  }
})();
