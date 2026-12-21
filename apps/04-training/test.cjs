const { chromium } = require("../01-scene/node_modules/playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 860 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e);
    });
    await page.goto(
      require("url").pathToFileURL(__dirname + "/index.html").href,
    );
    const state = () =>
      page.evaluate(() => [
        craft.children.length,
        craft.children.at(-1).children[5].position.z,
        simulate(p)[0],
        p.area,
      ]);
    const base = await state();
    await page.selectOption("#n", "6");
    assert.equal((await state())[0], base[0] + 2);
    await page.fill("#r", "0.42");
    const six = await state();
    assert.equal(six[1], 0.42);
    await page.fill("#cd", "2");
    assert((await state())[2] < six[2]);
    await page.fill("#area", "0.22");
    const saved = await state();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#save"),
    ]);
    await page.click("#reset");
    assert.deepEqual(await state(), base);
    await page.setInputFiles("#file", await download.path());
    await page.waitForFunction(() => p.n === 6);
    assert.deepEqual(await state(), saved);
    await page.fill("#d", "0.5");
    assert(await page.isDisabled("#run"));
    await page.fill("#d", "0.3");
    await page.fill("#mass", "-2");
    assert(await page.isDisabled("#save"));
    await page.click("#reset");
    await page.fill("#force", "1");
    assert.equal((await state())[2], 0);
    await page.click("#reset");
    for (const key of ["load", "force"]) {
      await page.selectOption("#axis", key);
      await page.click("#run");
      await page.waitForSelector("tbody tr");
      const msg = await page.innerText("#report");
      console.log(msg, base);
      assert.match(msg, /终值一致/);
      assert.equal(await page.locator("tbody tr").count(), 512);
      if (key === "load")
        await page.screenshot({ path: "review.jpg", quality: 90 });
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
