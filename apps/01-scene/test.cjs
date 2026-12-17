const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      offline: true,
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    page.on("console", (e) => console.log(e.text().slice(0, 150)));
    await page.goto(
      require("node:url").pathToFileURL(__dirname + "/index.html").href,
    );
    const shot = async (name) => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: "review/" + name + ".jpg", quality: 90 });
    };
    const check = async (s) => page.waitForFunction(s);
    const click = (s) => page.click("#" + s);
    await check("alt.textContent==='258'");
    await shot("bay");
    await page.selectOption("#start", "ground");
    await check("alt.textContent==='3'");
    await shot("runway");
    await page.selectOption("#start", "air");
    await click("open");
    for (const w of ["雨", "雪", "雾"]) {
      await page.getByText(w, { exact: true }).click();
      await check("conditions.textContent.startsWith('" + w + "')");
    }
    await click("cancel");
    await check("conditions.textContent.includes('6000')");
    await click("open");
    await page.getByText("雪", { exact: true }).click();
    await page.fill("#time", "17.75");
    await page.fill("#vis", "3100");
    await shot("weather");
    await click("apply");
    await check(
      "conditions.textContent.includes('17:45') && conditions.textContent.includes('3100')",
    );
    await click("reset");
    await click("open");
    await page.fill("#time", "21");
    await click("apply");
    await shot("night");
    await page.keyboard.down("e");
    await page.keyboard.down("d");
    await check("Number(alt.textContent)>261 && bearing.textContent!=='000°'");
    await page.keyboard.up("e");
    await page.keyboard.up("d");
    await click("reset");
    await click("fly");
    await check("Number(speed.textContent)>0 && pos.distanceTo(target)<1150");
    await click("fly");
    await check("speed.textContent==='0'");
    await click("fly");
    await page.waitForFunction("point.textContent.includes('已到达')", null, {
      timeout: 90000,
    });
    await page.selectOption("#start", "edge");
    await page.keyboard.down("w");
    await check("!document.querySelector('#alert').hidden");
    await page.keyboard.up("w");
    await shot("boundary");
    await page.keyboard.down("s");
    await check("document.querySelector('#alert').hidden");
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await check("!document.querySelector('#alert').hidden");
    await page.keyboard.up("w");
    await click("home");
    await check(
      "!auto && pos.equals(origin) && document.querySelector('#alert').hidden",
    );
    await click("reset");
    await check("alt.textContent==='258' && speed.textContent==='0'");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await browser.close();
  }
})();
