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
    // The experiment stock checks start after three dirty structure sessions.
    for (const id of ["EVT-01", "EVT-02", "UAV-01"]) {
      await page.click('[data-id="' + id + '"]');
      await require("./test-reset.cjs")(page);
    }
    await require("./test-experiment.cjs")(page);
    console.log("External requests", network, "errors", errors, "warnings", [
      ...new Set(warnings),
    ]);
    assert.deepEqual(network, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
