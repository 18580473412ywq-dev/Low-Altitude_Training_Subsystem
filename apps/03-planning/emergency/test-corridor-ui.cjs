const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const m = require("./corridor.js");
const url = pathToFileURL(
  path.resolve(process.env.PLAN03_APP || __dirname, "index.html"),
).href;
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 960, height: 540 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(14000);
    const click = (s) => p.click(s),
      read = (s) => p.innerText(s),
      get = () => p.evaluate(() => state);
    const check = require("./check-layout.cjs")(p);
    const go = () => click("#go"),
      pick = (k) => click("[data-pass=" + k + "]");
    async function snap(label, w = 960, h = 540) {
      await check(label, w, h);
      const bad = await p.evaluate(() => {
        const root = document.querySelector("dialog[open]") || document;
        return [
          ...root.querySelectorAll(
            ".passLine > *,#restriction,#step,#preview,#message,#passTitle,#events li,#decisions li,#goals li,.passTag",
          ),
        ]
          .filter((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.width &&
              (n.scrollWidth > n.clientWidth + 2 ||
                n.scrollHeight > n.clientHeight + 2 ||
                r.left < 0 ||
                r.right > innerWidth ||
                r.bottom > innerHeight)
            );
          })
          .map((n) => n.innerText);
      });
      assert.deepEqual(bad, [], label);
      if (process.env.PLAN03_SHOTS)
        await p.screenshot({
          path: path.join(process.env.PLAN03_SHOTS, label + ".jpg"),
          quality: 90,
        });
    }
    async function fresh(level, action = "#accept") {
      await click(action);
      const s = m.start(level);
      m.accept(s);
      assert.deepEqual(await get(), s);
      assert.ok(await p.isDisabled("#go"));
      assert.equal(await p.locator(".passPin:visible").count(), 2);
      assert.equal(
        await p
          .locator(".passPin[aria-pressed=true],#events li,#decisions li")
          .count(),
        0,
      );
      assert.doesNotMatch(await read("#restriction"), /关闭/);
    }
    async function result(points, end) {
      for (let i = 0; i < 10 && (await get()).stage === "run"; i++) await go();
      await p.waitForSelector("#review[open]");
      const s = await get();
      assert.equal(s.time, end);
      assert.equal(s.stage, "done");
      assert.equal(m.assess(s).score, points);
      assert.ok((await read("#result")).includes(points + " / 4"));
      assert.equal(await p.locator("#events .ok").count(), points);
      return s;
    }
    async function order(id) {
      await click("[data-aircraft=" + id + "]");
      assert.equal((await get()).choice, id);
      assert.equal((await get()).time, 0);
      await go();
      assert.equal(m.occupied(await get()), id);
    }
    async function bulletin(id, level) {
      await order(id);
      await go();
      const s = await get();
      assert.equal(s.stage, "revise");
      assert.equal(s.time, 20);
      assert.equal(s.choice, null);
      assert.ok(await p.isDisabled("#go"));
      assert.equal(s.flights[0].id, id);
      assert.match(
        await read("#restriction"),
        level === "exam" ? /00:50–01:10/ : /00:40–01:20/,
      );
      await click("#help");
      await click("#params");
      assert.match(
        await read("#passParams"),
        level === "exam" ? /95 秒/ : /75 秒/,
      );
      await click("#assumptions button");
      await click("#accept");
      assert.deepEqual(await get(), s);
    }
    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-module=corridor]");
    await snap("corridor-center", 1366, 768);
    await click("#instructions");
    await snap("corridor-rules");
    await click("#instructions");
    await fresh("basic");
    await pick("both");
    await go();
    await result(1, 0);
    assert.match(await read("#impact"), /冲突/);
    await click("#decisionLog summary");
    assert.doesNotMatch(await read("#decisions"), /实际占用/);
    await snap("corridor-conflict");
    await fresh("basic", "#retry");
    await order("B");
    await result(3, 100);
    await fresh("basic", "#retry");
    await order("A");
    await go();
    assert.equal(m.occupied(await get()), "B");
    assert.match(await read(".passState"), /B 占用/);
    await snap("corridor-reversal");
    await result(4, 100);
    console.log(
      "PASS basic, conflict rejection, simultaneous release and retry",
    );
    await click("#restart");
    await click("[data-level=advanced]");
    await fresh("advanced");
    await click("#help");
    await click("#params");
    assert.doesNotMatch(await read("#passParams"), /01:20|75 秒/);
    await click("#assumptions button");
    await click("#accept");
    await bulletin("A", "advanced");
    await pick("keep");
    await go();
    await result(2, 60);
    assert.match(await read("#impact"), /关闭/);
    await fresh("advanced", "#retry");
    await bulletin("A", "advanced");
    await pick("wait");
    await go();
    await result(3, 140);
    assert.match(await read("#events"), /超时 20 秒/);
    await fresh("advanced", "#retry");
    await bulletin("A", "advanced");
    await pick("wait");
    await pick("bypass");
    assert.match(await read("#reservations"), /01:55/);
    await snap("corridor-replan");
    // Sample the dynamic tags in the most constrained layout, then restore the
    // decision state. Neither the simulation clock nor the committed order changes.
    assert.deepEqual(
      await p.evaluate(() => {
        const original = structuredClone(state),
          collisions = [];
        for (const first of ["A", "B"]) {
          const sim = corridor.start("advanced");
          corridor.accept(sim);
          corridor.select(sim, first);
          corridor.commit(sim);
          corridor.step(sim, 20);
          corridor.select(sim, "bypass");
          corridor.commit(sim);
          for (let t = 20; t <= 115; t += 0.5) {
            sim.time = t;
            view.draw(sim, null);
            const rects = [...document.querySelectorAll(".passOnly")].map((n) =>
              n.getBoundingClientRect(),
            );
            if (
              rects.some((a, i) =>
                rects
                  .slice(i + 1)
                  .some(
                    (b) =>
                      a.left < b.right &&
                      b.left < a.right &&
                      a.top < b.bottom &&
                      b.top < a.bottom,
                  ),
              )
            )
              collisions.push([first, t]);
          }
        }
        view.draw(original, null);
        return collisions;
      }),
      [],
    );
    await snap("corridor-desktop", 1440, 900);
    await go();
    await go();
    assert.ok(m.closed(await get()));
    assert.equal(m.occupied(await get()), null);
    assert.match(await read(".passState"), /关闭中/);
    await snap("corridor-closed", 1280, 720);
    const fast = await result(4, 115);
    await click("#decisionLog summary");
    await snap("corridor-pass");
    assert.match(await read("#fuel"), /02:20 超时.*01:55 达标/);
    console.log("PASS closure, wait, bypass, compact and desktop");
    await p.goto(url + "?exercise=corridor&level=exam");
    await p.waitForSelector("#accept:enabled");
    assert.doesNotMatch(await read("#brief"), /01:10|95 秒|推荐/);
    await fresh("exam");
    await bulletin("B", "exam");
    for (const choice of ["keep", "bypass", "wait"]) {
      await pick(choice);
      assert.doesNotMatch(await read("#desk"), /超时|提前|达标|拦截|建议|推荐/);
      assert.ok(await p.isHidden("#go.caution"));
    }
    await snap("corridor-exam");
    await go();
    await result(4, 130);
    assert.match(await read("#events"), /02:10 .*准时/);
    await fresh("exam", "#retry");
    await bulletin("B", "exam");
    await pick("bypass");
    await go();
    await result(3, 135);
    assert.match(await read("#events"), /超时 5 秒/);
    await fresh("exam", "#retry");
    await bulletin("B", "exam");
    await pick("keep");
    await go();
    await result(2, 60);
    assert.match(await read("#impact"), /拒绝/);
    await click("#restart");
    await click("[data-module=slots]");
    await click("#accept");
    assert.equal(await p.locator(".passOnly:visible").count(), 0);
    assert.equal((await get()).exercise, "slots");
    console.log(
      "PASS exam direct entry, no answer hints, changed constraints, retry and switching",
    );
    if (process.argv.includes("--realtime")) {
      await p.goto(url + "?exercise=corridor&level=advanced");
      await p.waitForSelector("#accept:enabled");
      await fresh("advanced");
      await p.selectOption("#rate", "6");
      await order("A");
      await click("#help");
      const paused = await get();
      await p.waitForTimeout(350);
      assert.deepEqual(await get(), paused);
      await click("#accept");
      await p.waitForFunction(() => state.stage === "revise");
      assert.equal((await get()).time, 20);
      await pick("bypass");
      await go();
      await p.waitForSelector("#review[open]", { timeout: 40000 });
      assert.deepEqual(await get(), fast);
      console.log(
        "PASS real 6x clock, rules pause, exact match with fast-forward",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
