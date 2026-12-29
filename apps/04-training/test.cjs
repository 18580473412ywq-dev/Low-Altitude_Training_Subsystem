const { chromium } = require(
    require.resolve("playwright-core", {
      paths: [
        __dirname,
        require("node:path").resolve(__dirname, "../01-scene"),
        require("node:path").dirname(process.execPath),
      ],
    }),
  ),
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
    console.log("Edge", browser.version());
    page.setDefaultTimeout(12000);
    const errors = [],
      warnings = [],
      network = [];
    page.on("request", (req) => {
      if (/^(https?|wss?):/.test(req.url())) network.push(req.url());
    });
    page.on("requestfailed", (req) => errors.push(req.url()));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
      if (msg.type() === "warning") warnings.push(msg.text());
    });
    page.on("pageerror", (e) => {
      console.error(e);
      errors.push(e);
    });
    await page.goto(
      require("url").pathToFileURL(__dirname + "/index.html").href,
    );
    await require("./test-library.cjs")(page);
    await require("./test-micro.cjs")(page);
    await require("./test-editor.cjs")(page);
    await require("./test-live.cjs")(page);
    await require("./test-structure.cjs")(page);
    await page.click('a[href="experiment.html"]');
    await page.waitForURL("**/experiment.html");
    const state = () =>
      page.evaluate(() => [
        craft.children.length,
        craft.children.at(-1).children[5].position.z,
        simulate(p)[0],
        p.area,
      ]);
    const base = await state();
    assert(Math.abs(base[2] - 78.2926394992) < 1e-8);
    assert.equal(base[3], 0.116);
    await page.selectOption("#n", "6");
    assert.equal((await state())[0], base[0] + 2);
    await page.fill("#r", "0.42");
    const six = await state();
    assert.equal(six[1], 0.42);
    const dragBefore = await page.innerHTML("#drag");
    await page.fill("#cd", "2");
    assert.notEqual(await page.innerHTML("#drag"), dragBefore);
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
    await page.setInputFiles("#file", {
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from("{}"),
    });
    await page.waitForFunction(() => notice.textContent.includes("载入失败"));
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
        await page.screenshot({
          path: __dirname + "/outputs/test/experiment.jpg",
          quality: 90,
        });
    }
    await page.click('a[href="index.html"]');
    await page.waitForURL("**/index.html");
    assert.equal(await page.innerText("#code"), "UAV-01");
    console.log("External requests", network, "errors", errors, "warnings", [
      ...new Set(warnings),
    ]);
    assert.deepEqual(network, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
