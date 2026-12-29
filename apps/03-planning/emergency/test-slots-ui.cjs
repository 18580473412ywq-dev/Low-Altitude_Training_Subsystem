const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("../../01-scene/node_modules/playwright-core");

(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1280, height: 720 },
    });
    p.setDefaultTimeout(15000);
    p.setDefaultNavigationTimeout(30000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const check = require("./check-layout.cjs")(p);
    const url = pathToFileURL(path.join(__dirname, "index.html")).href;
    const click = (selector) => p.click(selector);
    const read = (selector) => p.innerText(selector);
    const get = () => p.evaluate(() => state);
    const plan = () => p.evaluate(() => slots.plan(state));
    const pin = (id) => `.slot-pin[aria-label="选择 ${id} 机"]`;

    async function stage(expected, time) {
      const s = await get();
      assert.equal(s.exercise, "slots");
      assert.equal(s.stage, expected);
      if (time !== undefined) assert.equal(s.time, time, expected);
      return s;
    }
    async function board(shot, width, height) {
      await check(shot, width, height);
      assert.ok(await p.isVisible(".slot-pad"));
      const collisions = await p.evaluate(() => {
        const labels = [
          ...document.querySelectorAll(".slot-pad,.slot-pin"),
        ].filter((n) => n.getClientRects().length);
        return labels.flatMap((a, i) => {
          const x = a.getBoundingClientRect();
          return labels
            .slice(i + 1)
            .filter((b) => {
              const y = b.getBoundingClientRect();
              return (
                x.left < y.right &&
                x.right > y.left &&
                x.top < y.bottom &&
                x.bottom > y.top
              );
            })
            .map((b) => [a.innerText, b.innerText]);
        });
      });
      assert.deepEqual(collisions, [], shot);
    }
    async function order(ids) {
      assert.equal((await get()).order.join(""), ids);
      for (const key of ["request", "slot"]) {
        const visible = await p
          .locator(`[data-${key}]:visible`)
          .evaluateAll(
            (nodes, k) => nodes.map((n) => n.dataset[k]).join(""),
            key,
          );
        assert.equal(visible, ids, key);
      }
    }
    async function select(id, via = pin(id)) {
      await click(via);
      const selected = await get();
      if (selected.level === "exam") assert.equal(selected.nextId, id);
      assert.ok(await p.isEnabled("#go"));
      assert.equal(await p.getAttribute(pin(id), "aria-pressed"), "true");
      for (const key of ["request", "slot"])
        assert.ok(await p.isVisible(`[data-${key}=${id}][aria-pressed=true]`));
    }
    async function independent() {
      assert.doesNotMatch(
        await read("#desk"),
        /建议|推荐|最优|应先|预计超时|预计不足/,
      );
      assert.ok(await p.isHidden("#go.caution"));
    }
    async function needsChoice() {
      await independent();
      const before = await get();
      assert.equal(before.nextId, null);
      assert.ok(await p.isDisabled("#go"));
      assert.equal(
        await p
          .locator(
            "#slotDesk [aria-pressed=true], .slot-pin[aria-pressed=true]",
          )
          .count(),
        0,
      );
      // The displayed order must not count as a submitted answer in either round.
      await p.locator("#go").click({ force: true });
      assert.deepEqual(await get(), before);
    }
    async function rules(count) {
      await click("#help");
      const paused = await get();
      assert.ok(await p.isHidden("#levels"));
      await click("#params");
      assert.equal(await p.locator("#slotParams tr:visible").count(), count);
      assert.doesNotMatch(await read("#assumptions"), /首帧|热成像|侦察/);
      if (count === 2) assert.doesNotMatch(await read("#slotParams"), /C/);
      await click("#assumptions button[data-close]");
      assert.deepEqual(await get(), paused);
      await click("#accept");
    }
    async function start(level, retry = false) {
      if (!retry) await click(`[data-level=${level}]`);
      await click(retry ? "#retry" : "#accept");
      const s = await stage("plan", 0);
      assert.equal(s.level, level);
      assert.equal(s.blocked, null);
      assert.deepEqual(s.plans, []);
      assert.equal(s.requests.C, undefined);
      assert.ok(await p.isHidden(pin("C")));
      assert.ok(await p.isVisible("#slotDesk"));
      assert.ok(await p.isHidden("#review"));
      assert.equal(await read("#clock"), "00:00");
      await order("AB");
      if (level === "exam") await needsChoice();
    }
    async function run() {
      await click("#go");
      await stage("run");
    }
    async function insert(level, first = "A", natural = false) {
      await run();
      if (natural) await p.waitForFunction(() => state.stage === "plan");
      else await click("#go");
      const s = await stage("plan", 20);
      assert.equal(s.level, level);
      assert.equal(await read("#clock"), "00:20");
      assert.ok(await p.isVisible(pin("C")));
      await order(first === "A" ? "ABC" : "BAC");
      assert.equal(s.requests[first].entered, 0);
      assert.ok(await p.isDisabled(pin(first)));
      assert.equal(
        await p.getAttribute(pin(first), "data-phase"),
        s.requests[first].released === null ? "active" : "completed",
      );
      assert.equal(await p.getAttribute(pin("C"), "data-phase"), "waiting");
      for (const selector of [
        `[data-down=${first}]`,
        `[data-up=${s.order[1]}]`,
      ])
        assert.ok(
          (await p.isHidden(selector)) || (await p.isDisabled(selector)),
        );
      if (first === "A") {
        const [, b, c] = await plan();
        assert.deepEqual(
          [b.actualWait, b.remaining, c.actualWait, c.remaining],
          [20, level === "exam" ? 60 : 90, 0, level === "exam" ? 85 : 50],
        );
      }
      if (level === "exam") await needsChoice();
      await p.waitForTimeout(250);
      assert.deepEqual(await get(), s);
      return s;
    }
    async function finish(time, points) {
      await run();
      await click("#go");
      await p.waitForSelector("#review[open]");
      const s = await stage("done", time);
      const max = s.level === "basic" ? 3 : 4;
      assert.match(
        await read("#result"),
        new RegExp(`${points}\\s*/\\s*${max}`),
      );
      assert.match(await read("#review"), /等待|已等|实等/);
      assert.ok(await p.isHidden("#decisions"));
      await click("#decisionLog summary");
      assert.equal(await p.locator("#decisions li:visible").count(),s.plans.length);
      await click("#decisionLog summary");
      return s;
    }
    async function stop(id, deficit) {
      const s = await finish(40, 1);
      assert.equal(s.blocked.id, id);
      assert.equal(s.blocked.deficit, deficit);
      const review = await read("#review");
      assert.match(review, /预计|预测|预估|推算|计划/);
      assert.match(review, new RegExp(`${deficit}\\s*秒`));
      for (const r of (await plan()).slice(1)) {
        assert.equal(r.entered, null);
        assert.equal(r.released, null);
        assert.ok(r.remaining >= 0);
      }
    }

    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-exercise=slots]");
    await check("slots-brief", 1280, 720);
    await start("basic");
    await select("B");
    await board("slots-plan", 960, 540);
    await click("[data-up=B]");
    await order("BA");
    await finish(70, 2);
    assert.match(await read("#review"), /迟|超时|超限|晚/);
    assert.equal((await get()).requests.A.entered, 30);
    await check("slots-late", 960, 540);
    await start("basic", true);
    await finish(70, 3);
    console.log(
      "PASS: map and queue selection, timeline order, ground delay and retry",
    );

    await click("#restart");
    await start("advanced");
    await insert("advanced");
    await stop("C", 30);
    await check("slots-stop", 960, 540);
    await start("advanced", true);
    await insert("advanced");
    await rules(3);
    await select("C");
    await click("[data-up=C]");
    await order("ACB");
    await board("slots-insert", 1366, 768);
    const [, c, b] = await plan();
    assert.deepEqual(
      [c.start, c.end, b.start, b.actualWait, b.remaining],
      [40, 70, 70, 20, 90],
    );
    const fast = await finish(100, 4);
    assert.deepEqual(
      (await plan()).map((r) => r.remaining),
      [null, 0, 10],
    );
    await check("slots-pass", 1440, 900);
    console.log(
      "PASS: non-preemption, stop before unsafe admission, insertion, zero reserve",
    );

    await click("#restart");
    await start("exam");
    await select("A");
    await order("AB");
    await insert("exam");
    await board("slots-exam", 960, 540);
    await select("C");
    await order("ACB");
    await independent();
    await stop("B", 20);
    await start("exam", true);
    await select("A", "[data-slot=A]");
    await insert("exam");
    await select("B", "[data-request=B]");
    await order("ABC");
    await finish(100, 4);
    assert.match(await read("#impact"),/B 已等 20 秒，还可等 40 秒。C 还可等 45 秒/);
    assert.deepEqual(
      (await plan()).map((r) => r.remaining),
      [null, 20, 5],
    );
    await check("slots-exam-pass", 960, 540);
    await start("exam", true);
    await select("B", "[data-down=A]");
    await order("BA");
    const boundary = await insert("exam", "B");
    assert.equal(boundary.requests.B.released, 20);
    assert.equal(boundary.requests.A.entered, null);
    await select("A");
    await order("BAC");
    await finish(100, 3);
    console.log(
      "PASS: explicit decisions in both exam rounds, reversed order, simultaneous release",
    );

    await click("#restart");
    await click("[data-exercise=recovery]");
    await click("#accept");
    assert.equal((await get()).exercise, "recovery");
    assert.ok(await p.isHidden("#slotDesk"));
    assert.ok(await p.isHidden(".slot-pad"));
    assert.equal(await p.locator(".slot-pin:visible").count(), 0);
    assert.equal(await p.locator(".pin:visible").count(), 3);
    await p.goto(url + "?exercise=slots&level=advanced");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await stage("brief", 0)).level, "advanced");
    await click("#accept");
    await run();
    await rules(2);
    await click("#reset");
    assert.deepEqual((await stage("brief", 0)).order, []);
    console.log("PASS: switch exercises, direct link, rules pause and reset");
    if (process.argv.includes("--realtime")) {
      await start("advanced");
      await p.selectOption("#rate", "6");
      await insert("advanced", "A", true);
      await click("[data-up=C]");
      await run();
      await p.waitForFunction(() => state.time >= 42);
      await board("slots-running", 1280, 720);
      await p.waitForSelector("#review[open]", { timeout: 30000 });
      assert.deepEqual(await get(), fast);
      console.log(
        "PASS: real animation clock at 6x equals complete fast-forwarded state",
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
