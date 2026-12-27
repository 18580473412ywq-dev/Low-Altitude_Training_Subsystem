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
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const check = require("./check-layout.cjs")(p);
    const url = pathToFileURL(path.join(__dirname, "index.html")).href;
    const click = (selector) => p.click(selector),
      read = (id) => p.innerText("#" + id),
      get = () => p.evaluate(() => state),
      go = () => click("#go"),
      choose = (key, id) => click(`[data-job=${key}] [data-plane=${id}]`);

    async function fresh(level) {
      const s = await get();
      assert.equal(s.level, level);
      assert.equal(s.stage, "pick");
      assert.equal(s.time, 0);
      assert.deepEqual(s.plan, { fire: null, road: null });
      assert.deepEqual(s.flights, []);
      assert.deepEqual(s.reports, []);
      assert.equal(
        await p.locator("#events li, #decisions li, #watch .lane").count(),
        0,
      );
      assert.equal(await read("clock"), "00:00");
      assert.ok(await p.isDisabled("#go"));
      assert.equal(
        await p
          .locator("[data-kind=active], [data-kind=preview], .delivered")
          .count(),
        0,
      );
    }

    async function finish(first, last, score) {
      await go(); // Confirm the last outstanding assignment.
      assert.equal(await p.locator("[data-kind=active]").count(), 2);
      await go();
      assert.equal((await get()).stage, "report");
      assert.equal((await get()).time, first);
      await go();
      await go();
      await p.waitForSelector("#review[open]");
      const s = await get();
      assert.equal(s.stage, "done");
      assert.deepEqual(
        s.reports.map((r) => r.time),
        [first, last],
      );
      assert.match(await read("result"), new RegExp(`${score}\\s*/\\s*2`));
      assert.equal(await p.locator("#events li").count(), 2);
      assert.equal(await p.locator("#events .ok").count(), score);
      assert.equal(await p.locator("#events .bad").count(), 2 - score);
      assert.equal(await p.locator("#decisions li").count(), 2);
      if (s.level === "exam") {
        assert.match(await read("result"), score === 2 ? /两项达标/ : /未达标/);
      }
      assert.match(await read("decisions"), /00:00/);
      assert.match(await read("impact"), /重叠|冲突|占用/);
    }

    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-exercise=multi]");
    await click("button[data-level=advanced]");
    await click("#accept");
    for (const [road, fire, first, last, score] of [
      ["B", "C", 96, 360, 1],
      ["A", "B", 150, 210, 2],
    ]) {
      await fresh("advanced");
      assert.ok(await p.isHidden(".fire:not(.water)"));
      assert.ok(await p.isHidden("[data-job=fire]"));
      assert.doesNotMatch(await read("dualDeadline"), /火情|04:00/);
      await choose("road", road);
      await go();
      assert.equal((await get()).stage, "run");
      await click("#help");
      const paused = await get();
      assert.ok(await p.isHidden("button[data-level=advanced]"));
      assert.doesNotMatch(await read("brief"), /04:00/);
      await click("#params");
      assert.doesNotMatch(await read("distanceLabel"), /火情/);
      await click("#assumptions button");
      assert.deepEqual(await get(), paused);
      await click("#accept");
      await go();
      const arrived = await get();
      assert.equal(arrived.time, 60);
      assert.equal(arrived.stage, "pick");
      assert.equal(arrived.flights.length, 1);
      assert.ok(await p.isVisible(".fire:not(.water)"));
      assert.match(await read("dualDeadline"), /04:00/);
      assert.ok(await p.isDisabled("#go"));
      if (road === "B") {
        await check("advanced-compact", 960, 540);
        assert.ok(await p.isVisible("#phase"));
        await choose("fire", "B");
        assert.match(await read("message"), /占用|积水|执行/);
        assert.deepEqual((await get()).plan, { fire: null, road: "B" });
      }
      await choose("fire", fire);
      assert.equal(await p.locator("[data-kind=active]").count(), 1);
      assert.equal(await p.locator("[data-kind=preview]").count(), 1);
      if (road === "A") await check("advanced-pick", 1024, 640);
      assert.equal((await get()).time, 60);
      assert.deepEqual((await get()).flights, arrived.flights);
      await finish(first, last, score);
      assert.match(await read("decisions"), /01:00/);
      if (road === "B") {
        assert.match(await read("events"), /01:36[\s\S]*06:00[\s\S]*超时/);
        assert.match(
          await read("decisions"),
          /备选 A 机 02:30[\s\S]*占用至 01:36[\s\S]*无其他可用机/,
        );
        assert.match(await read("fuel"), /54 秒[\s\S]*只能派 C/);
        await check("advanced-review", 1280, 720);
        await click("#retry");
      } else {
        assert.match(await read("events"), /02:30[\s\S]*准时[\s\S]*03:30/);
      }
    }
    console.log(
      "PASS: staggered release, help, locked flight, both choices and retry",
    );

    await click("#restart");
    await click("button[data-level=exam]");
    await check("exam-brief", 1024, 640);
    const brief = await read("brief");
    for (const criterion of [/03:00/, /01:30/, /载荷/, /重叠|冲突|占用/])
      assert.match(brief, criterion);
    await click("#accept");
    for (const [fire, road, first, last, score] of [
      ["B", "A", 174, 268, 0],
      ["C", "A", 170, 174, 1],
      ["C", "B", 72, 170, 2],
    ]) {
      await fresh("exam");
      await choose("fire", fire);
      if (fire === "B") {
        await choose("road", "B");
        assert.ok(await p.isDisabled("#go"));
        assert.deepEqual((await get()).plan, { fire: "B", road: null });
        assert.match(await read("message"), /占用|火情|执行/);
      }
      await choose("road", road);
      // Show estimated times without grading the plan before submission.
      assert.match(await read("choices"), /02:50|04:28/);
      assert.doesNotMatch(await read("desk"), /超时|提前|均可按时|建议/);
      assert.equal(
        await p.locator("#choices .ok, #choices .warn, #go.caution").count(),
        0,
      );
      if (score === 2) await check("exam-plan", 1280, 720);
      assert.equal(await read("go"), "提交方案");
      await finish(first, last, score);
      if (score < 2) {
        assert.match(await read("events"), /超时/);
        await click("#retry");
      } else {
        assert.doesNotMatch(await read("events"), /超时/);
        await check("exam-pass", 1024, 640);
      }
    }
    await click("#restart");
    assert.equal((await get()).level, "exam");
    assert.equal(await p.locator("#decisions li, #events li").count(), 0);
    await click("button[data-level=basic]");
    await click("#accept");
    await fresh("basic");
    assert.match(await read("dualDeadline"), /04:00/);
    assert.match(await read("dualDeadline"), /02:30/);
    await p.goto(url + "?exercise=multi&level=exam");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await get()).level, "exam");
    assert.deepEqual(errors, []);
    console.log(
      "PASS: independent exam, conflict, all scores, retry and level switch",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
