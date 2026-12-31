// Exercise isolated copies. Never patch the three sibling worktrees.
const fs = require("node:fs"),
  path = require("node:path");
const { execFileSync } = require("node:child_process");
const source = path.resolve(__dirname, ".."),
  out = path.join(__dirname, "outputs");
fs.mkdirSync(out, { recursive: true });
const root = fs.mkdtempSync(path.join(out, "v10-"));
const dir = path.join(root, "apps", "04-training");
const apps = path.dirname(dir);
const read = (file) => fs.readFileSync(file, "utf8");
const git = (...args) =>
  execFileSync("git", args, { cwd: path.dirname(source), encoding: "utf8" }).trim();
const actual = process.env.TRAINING_APPS;
console.log("Combination:", root, "04", git("rev-parse", "HEAD"));
function copy(from, to) {
  fs.cpSync(from, to, {
    recursive: true,
    filter: (f) =>
      !["outputs", "node_modules", "review", "tools", ".git"].includes(path.basename(f)),
  });
}
fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(__dirname))
  if (/\.(c?js|css|html)$/.test(f) || f === "models")
    copy(path.join(__dirname, f), path.join(dir, f));
for (const module of ["01-scene", "02-sensors", "03-planning"]) {
  if (!actual && module === "03-planning") continue;
  copy(path.join(actual || source, module), path.join(apps, module));
}
if (!actual) {
  const tip = "8b1cf9b",
    tar = path.join(root, "patrol.tar");
  git(
    "archive",
    "--format=tar",
    "--output=" + tar,
    tip + ":apps/03-planning",
    "--",
    "*.js",
    "*.html",
    "*.css",
    "emergency/shenzhen-bay.jpg",
  );
  const patrol = path.join(apps, "03-planning");
  fs.mkdirSync(patrol);
  execFileSync("tar", ["-xf", tar, "-C", patrol]);
  for (const name of ["index.html", "plan.js", "emergency/index.html", "emergency/center.js"]) {
    if (
      read(path.join(patrol, name)).replaceAll("\r\n", "\n").trim() !==
      git("show", tip + ":apps/03-planning/" + name).replaceAll("\r\n", "\n")
    )
      throw Error("03 version mismatch: " + name);
  }
  console.log("01/02 as shipped, patrol", git("rev-parse", tip));
}
function test(name, args = [], env = {}) {
  execFileSync(process.execPath, [path.join(dir, name + ".cjs"), ...args], {
    cwd: dir,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_PATH: path.dirname(
        path.dirname(
          require.resolve("playwright-core", {
            paths: [
              __dirname,
              path.resolve(__dirname, "../01-scene"),
              path.dirname(process.execPath),
            ],
          }),
        ),
      ),
      ...env,
    },
  });
}
function splitHelper() {
  // Controlled fault, not the unavailable V0.11. Move the real el definition unchanged.
  const sensor = path.join(apps, "02-sensors"),
    file = path.join(sensor, "sensor.js"),
    html = path.join(sensor, "index.html");
  const js = read(file),
    cut = js.indexOf("// Adapter for the shared 01");
  if (cut < 0 || fs.existsSync(path.join(sensor, "feeds.js")))
    throw Error("Use TRAINING_APPS for another sensor version");
  fs.writeFileSync(path.join(sensor, "feeds.js"), js.slice(0, cut));
  fs.writeFileSync(file, js.slice(cut));
  fs.writeFileSync(
    html,
    read(html).replace(
      '<script src="sensor.js">',
      '<script src="feeds.js"></script><script src="sensor.js">',
    ),
  );
}
if (process.argv.includes("--before") && !actual) {
  splitHelper();
  for (const f of ["sensor.html", "sense.js", "receiver.js"])
    fs.writeFileSync(path.join(dir, f), git("show", "2bbe76a:apps/04-training/" + f));
  const { chromium } = require(
    require.resolve("playwright-core", {
      paths: [__dirname, path.resolve(__dirname, "../01-scene"), path.dirname(process.execPath)],
    }),
  );
  (async () => {
    const b = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader"] });
    try {
      const p = await b.newPage({ offline: true, viewport: { width: 1440, height: 860 } }),
        errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(require("node:url").pathToFileURL(path.join(dir, "sensor.html")).href);
      console.log(
        "SPLIT dependency fixture, before",
        errors,
        "disabled",
        await p.isDisabled("#receive"),
      );
      require("node:assert/strict")(
        errors[0]?.includes("el") &&
          errors[1]?.includes("cabin") &&
          (await p.isDisabled("#receive")),
      );
      await p.screenshot({ path: path.join(out, "v10-before-split.png") });
    } finally {
      await b.close();
    }
  })();
} else {
  if (!actual && !process.argv.includes("--split-only")) test("test-lab", ["8"]);
  if (!process.argv.includes("--split-only")) test("test-lab", ["10"], { CHECK_FORMAL: "1" });
  if (!actual) {
    splitHelper();
    const html = path.join(apps, "02-sensors", "index.html");
    fs.writeFileSync(
      html,
      read(html).replace("</body>", '<script src="../04-training/connect02.js"></script></body>'),
    );
    test("test-lab", ["8", "10"], { CHECK_SPLIT: "1", TRAINING_RECEIVER: "sensor" });
  } else {
    test("test-lab", ["8", "10"], { CHECK_02: "1", TRAINING_RECEIVER: "sensor" });
  }
}
