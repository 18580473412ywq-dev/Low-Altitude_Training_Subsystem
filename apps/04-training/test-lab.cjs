const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs");
const { chromium } = require(
  require.resolve("playwright-core", {
    paths: [__dirname, path.resolve(__dirname, "../01-scene"), path.dirname(process.execPath)],
  }),
);
const file = (name) => require("url").pathToFileURL(path.join(__dirname, name)).href;
async function suite() {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  const failures = [];
  try {
    const args = process.argv.slice(2);
    fs.mkdirSync(path.join(__dirname, "outputs"), { recursive: true });
    for (const name of args.length ? args : ["5", "6", "7", "8", "9", "10", "flight", "fleet", "draft", "polish", "mist", "layout"]) {
      // Each suite gets a new browser profile. Model changes must persist within a suite.
      const context = await browser.newContext({
        offline: true,
        viewport: { width: 1440, height: 860 },
        acceptDownloads: true,
      });
      context.on("request", (req) => {
        if (/^https?:|^wss?:/.test(req.url())) failures.push(req.url());
      });
      context.on("page", (p) => {
        p.on("pageerror", (e) => {
          console.error(e);
          failures.push(e.message);
        });
        p.on("console", (m) => {
          if (m.type() === "error") failures.push(m.text().slice(0, 160));
        });
        p.on("requestfailed", (r) => failures.push(r.url().slice(0, 180)));
      });
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      const small = () => page.setViewportSize({ width: 960, height: 540 });
      const large = () => page.setViewportSize({ width: 1440, height: 860 });
      const click = (id) => page.click("#" + id),
        fill = (id, v) => page.fill("#" + id, "" + v);
      const model = (id) => page.click('[data-id="' + id + '"]');
      const get = (fn) => page.evaluate(fn);
      const shot = async (name) => {
        await page.mouse.move(0, 0);
        const over = await get(() =>
          [document.documentElement, ...document.querySelectorAll("#labContent,.sheet")]
            .filter((e) => e.clientWidth)
            .map((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]),
        );
        console.log(name, over);
        assert(over.every(([x]) => x < 2));
        await page.screenshot({ path: path.join(__dirname, "outputs", name + ".png") });
      };
      const load = async (id, data) =>
        page.setInputFiles("#" + id, {
          name: "data.json",
          mimeType: "application/json",
          buffer: Buffer.from(JSON.stringify(data)),
        });
      const download = async (id) => {
        const [dl] = await Promise.all([page.waitForEvent("download"), click(id)]);
        return JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
      };
      await large();
      await page.goto(file("index.html"));
      await page.waitForFunction(() => window.labState?.design);
      await require("./test-v" + name + ".cjs")({
        assert,
        page,
        context,
        file,
        small,
        large,
        click,
        fill,
        model,
        get,
        shot,
        load,
        download,
      });
      await context.close();
      assert.deepEqual(failures, []);
      console.log("PASS", name, browser.version(), "offline, no console errors");
    }
  } finally {
    await browser.close();
  }
}
suite().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
