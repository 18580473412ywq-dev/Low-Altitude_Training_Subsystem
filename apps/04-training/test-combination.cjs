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

const git = (...args) =>
  execFileSync("git", args, { cwd: path.dirname(source), encoding: "utf8" }).trim();
const actual = path.resolve(process.env.TRAINING_APPS || source);
console.log("Combination:", root, "source:", actual, "04 base", git("rev-parse", "HEAD"));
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
// Copy the delivered documents as-is. Never insert a script or transplant a DOM.
for (const module of ["01-scene", "02-sensors", "03-planning"])
  copy(path.join(actual, module), path.join(apps, module));
for (const entry of [
  "01-scene/index.html",
  "01-scene/retrofit.js",
  "01-scene/sensor-link.js",
  "02-sensors/editor.js",
  "02-sensors/index.html",
  "02-sensors/preview.html",
  "02-sensors/receive-training.js",
  "03-planning/index.html",
  "03-planning/fleet.js",
  "03-planning/plan.js",
  "03-planning/emergency/index.html",
]) {
  if (!fs.readFileSync(path.join(actual, entry)).equals(fs.readFileSync(path.join(apps, entry))))
    throw Error("Entry changed: " + entry);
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
const cases = process.argv.slice(2);
test("test-lab", cases.length ? cases : ["fleet", "flight", "8", "10"], { TRAINING_RECEIVER: "" });
