const assert = require("node:assert/strict");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const m = require("./lesson.js");
assert.ok(m.timely(240, 240));
assert.equal(m.timely(241, 240), false);
for (const [first, second, due] of [
  ["C", "B", 210],
  ["C", "C", 300],
  ["B", "B", 180],
  ["B", "C", 360],
]) {
  const s = m.start();
  m.accept(s);
  assert.equal(m.confirm(s, "A"), false);
  assert.equal(m.estimate(s, "A").arrival, 120);
  assert.equal(m.estimate(s, "B").needed, 360);
  assert.equal(m.estimate(s, "C").needed, 600);
  assert.ok(m.confirm(s, first));
  m.step(s, 600);
  assert.equal(s.time, 60);
  assert.equal(s.deadline, 240);
  assert.equal(m.estimate(s, second).eta, due);
  const before = m.ids.map((id) => m.position(s, id));
  m.confirm(s, second);
  assert.deepEqual(
    m.ids.map((id) => m.position(s, id)),
    before,
  );
  m.step(s, 60);
  if (first !== second)
    assert.deepEqual(m.position(s, first), m.units[first].home);
  m.step(s, 600);
  assert.equal(s.time, due);
  assert.deepEqual(m.position(s, second), m.fire);
}
console.log(
  "PASS: four branches, exact deadline, range and continuous positions",
);
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1366, height: 768 },
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    p.setDefaultTimeout(12000);
    const click = (selector) => p.click(selector);
    const unit = (id) => click('[data-unit="' + id + '"]');
    const go = () => click("#go");
    const read = (id) => p.innerText("#" + id);
    const data = () =>
      p.evaluate(() => ({
        state,
        positions: mission.ids.map((id) => mission.position(state, id)),
      }));
    const skip = () => p.evaluate(() => advance(600));
    const shot = async (name) => {
      if (process.argv.includes("--shots"))
        await p.screenshot({
          path: path.join(__dirname, name + ".jpg"),
          quality: 91,
        });
    };
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await p.waitForFunction(() => ready && city.pending === 0);
    await shot("brief");
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(300);
      const overflow = await p.evaluate(() =>
        [...document.querySelectorAll("body,aside")].map((n) => [
          n.scrollWidth - n.clientWidth,
          n.scrollHeight - n.clientHeight,
        ]),
      );
      console.log(width, height, overflow);
      assert.ok(overflow.flat().every((x) => x <= 1));
    }
    await click("#params");
    await click("#assumptions button");
    await p.selectOption("#rate", "12");
    await go();
    await click('.pin[aria-label="选择 A 机"]');
    assert.match(await read("cards"), /02:00/);
    await go();
    assert.match(await read("message"), /缺少热成像/);
    assert.equal((await data()).state.time, 0);
    assert.equal((await data()).state.first, null);
    await unit("C");
    assert.equal(await p.locator("[data-kind=preview]").count(), 1);
    assert.match(await read("preview"), /05:00/);
    await go();
    await p.waitForFunction(() => state.stage === "update");
    const checkpoint = await data();
    assert.equal(checkpoint.state.time, 60);
    assert.match(await read("preview"), /超时 01:00/);
    await unit("B");
    assert.equal(await p.locator("[data-kind=preview]").count(), 2);
    assert.match(await read("preview"), /03:30/);
    assert.match(await read("cards"), /05:30/);
    await p.waitForTimeout(400);
    assert.deepEqual(await data(), checkpoint);
    await shot("update");
    await p.setViewportSize({ width: 1280, height: 720 });
    assert.ok(
      await p.evaluate(() =>
        [...document.querySelectorAll("aside")].every(
          (n) => n.scrollHeight <= n.clientHeight,
        ),
      ),
    );
    await p.setViewportSize({ width: 1440, height: 900 });
    await go();
    assert.match(await read("patrol"), /暂停/);
    assert.match(await read("cards"), /返回待命点[\s\S]*若现在派出/);
    assert.equal(await p.locator("[data-kind=return][data-id=C]").count(), 1);
    assert.equal(await p.locator("[data-kind=active][data-id=B]").count(), 1);
    await p.waitForTimeout(900);
    await shot("flight");
    await p.waitForSelector("#review[open]", { timeout: 20000 });
    assert.match(await read("result"), /提前 00:30/);
    assert.match(await read("impact"), /03:30.*延误 3/);
    assert.match(await read("events"), /优先方案/);
    await shot("review");
    await click("#retry");
    assert.deepEqual(await data(), checkpoint);
    assert.equal(await p.locator("[data-kind=return]").count(), 0);
    assert.match(await read("go"), /维持 C/);
    await go();
    await skip();
    assert.match(await read("result"), /超时 01:00/);
    assert.match(await read("impact"), /05:00.*未延误/);
    assert.match(await read("events"), /优先方案/);
    assert.doesNotMatch(await read("events"), /暂停巡检/);
    await click("#restart");
    await go();
    await unit("B");
    await go();
    await skip();
    assert.match(await read("preview"), /03:00/);
    await go();
    await skip();
    assert.match(await read("result"), /提前 01:00/);
    assert.match(await read("impact"), /03:00.*延误 3/);
    assert.match(await read("events"), /C 也能按时/);
    await click("#retry");
    await click("#reset");
    assert.deepEqual((await data()).state, m.start());
    await go();
    await unit("C");
    await go();
    await click("#reset");
    assert.deepEqual((await data()).state, m.start());
    await click('a[href="../index.html"]');
    await p.waitForFunction(
      () =>
        typeof ready !== "undefined" &&
        ready &&
        n === 5 &&
        points.length === 15,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: offline Edge, A rejection, C to B, retry, keep C, keep B, reset, original patrol",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
