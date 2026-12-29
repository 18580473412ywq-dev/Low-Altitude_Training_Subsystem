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
      assert.match(await read("number"), /已分配\s*0\s*\/\s*2/);
      assert.ok(await p.isDisabled("#go"));
      assert.equal(
        await p
          .locator("[data-kind=active], [data-kind=preview], .delivered")
          .count(),
        0,
      );
    }

    async function finish(first, last, score) {
      assert.match(await read("number"), /已分配\s*2\s*\/\s*2/);
      await go(); // Confirm the last outstanding assignment.
      assert.match(await read("number"), /已回传\s*0\s*\/\s*2/);
      assert.equal(await p.locator("[data-kind=active]").count(), 2);
      await go();
      assert.equal((await get()).stage, "report");
      assert.equal((await get()).time, first);
      assert.match(await read("number"), /已回传\s*1\s*\/\s*2/);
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
      assert.ok(await p.isHidden("#decisions"));
      await click("#decisionLog summary");
      assert.match(await read("decisions"), /00:00/);
      assert.match(await read("impact"), /重叠|冲突|占用/);
      if (Object.values(s.plan).includes("B")) {
        assert.match(await read("impact"), /预设/);
        assert.match(await read("impact"), /不计分|未计分|不扣分/);
      }
    }

    async function ungradedPlan() {
      assert.doesNotMatch(await read("desk"), /超时|提前|均可按时|建议|推荐/);
      assert.equal(
        await p.locator("#choices .ok, #choices .warn, #go.caution").count(),
        0,
      );
      assert.equal(await read("go"), "提交方案");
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
      const occupied = await p.innerText(".occupied");
      assert.match(occupied, /释放|可用/);
      assert.match(occupied, road === "B" ? /01:36/ : /02:30/);
      assert.match(await read("preview"), /不(?:能|可|得|允许)?等|不得延后/);
      if (road === "B") {
        await check("advanced-compact", 960, 540);
        assert.ok(await p.isVisible("#phase"));
        await choose("fire", "B");
        assert.match(await read("message"), /占用|积水|执行/);
        assert.deepEqual((await get()).plan, { fire: null, road: "B" });
      }
      await choose("fire", fire);
      if (road === "B") {
        // Also reject a locked choice after a valid second assignment.
        await choose("fire", "B");
        assert.deepEqual((await get()).plan, { fire, road });
        if (/返回|恢复/.test(await read("go"))) await go();
        assert.ok(await p.isEnabled("#go"));
      }
      assert.equal(await p.locator("[data-kind=active]").count(), 1);
      assert.equal(await p.locator("[data-kind=preview]").count(), 1);
      if (road === "A") await check("advanced-pick", 1024, 640);
      assert.equal((await get()).time, 60);
      assert.deepEqual((await get()).flights, arrived.flights);
      await finish(first, last, score);
      assert.match(await read("decisions"), /01:00/);
      if (road === "B") {
        assert.match(await read("events"), /01:36[\s\S]*06:00[\s\S]*超时/);
        const decisions = await p.locator("#decisions li").allInnerTexts();
        assert.match(decisions[0], /A.*02:30/s);
        assert.match(decisions[0], /01:36/);
        assert.doesNotMatch(decisions[0], /火情|06:00|03:30/);
        assert.match(decisions[1], /B/);
        assert.match(decisions[1], /积水|占用|执行/);
        const comparison = await read("fuel");
        for (const fact of [/54\s*秒|00:54/, /06:00/, /03:30/])
          assert.match(comparison, fact);
        await check("advanced-review-compact", 960, 540);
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
    assert.equal((await get()).variant, 1);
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
      await ungradedPlan();
      if (score === 2) await check("exam-plan", 1280, 720);
      await finish(first, last, score);
      if (score < 2) {
        assert.match(await read("events"), /超时/);
        await click("#retry");
      } else {
        assert.doesNotMatch(await read("events"), /超时/);
        await check("exam-pass", 1024, 640);
      }
    }
    assert.match(await read("retry"), /同题/);
    await click("#nextVariant");
    assert.equal((await get()).stage, "brief");
    assert.match(await read("dualGoal"), /02:40[\s\S]*02:10/);
    await click("#accept");
    await fresh("exam");
    assert.equal((await get()).variant, 2);
    assert.match(await read("dualDeadline"), /02:40/);
    assert.match(await read("dualDeadline"), /02:10/);
    assert.doesNotMatch(await read("dualDeadline"), /03:00|01:30/);
    await choose("fire", "B");
    await choose("road", "A");
    await ungradedPlan();
    await check("exam-variant", 1440, 900);
    await finish(120, 150, 2);
    assert.match(await read("events"), /02:00[\s\S]*02:30/);
    await click("#retry");
    await fresh("exam");
    assert.equal((await get()).variant, 2);
    assert.match(await read("dualDeadline"), /02:40/);
    // Copying the optimal plan from the first exam is now one point short.
    await choose("fire", "C");
    await choose("road", "B");
    await ungradedPlan();
    await finish(109, 344, 1);
    await click("#restart");
    assert.equal((await get()).level, "exam");
    assert.equal((await get()).variant, 2);
    assert.equal(await p.locator("#decisions li, #events li").count(), 0);
    await click("#briefVariant");
    assert.equal((await get()).variant, 1);
    assert.match(await read("dualGoal"), /03:00[\s\S]*01:30/);
    await click("button[data-level=basic]");
    await click("#accept");
    await fresh("basic");
    assert.match(await read("dualDeadline"), /04:00/);
    assert.match(await read("dualDeadline"), /02:30/);
    await p.goto(url + "?exercise=multi&level=exam");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await get()).level, "exam");
    assert.equal((await get()).variant, 1);
    await p.goto(url + "?exercise=multi&level=exam&variant=2");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await get()).variant, 2);
    assert.match(await read("dualGoal"), /02:40[\s\S]*02:10/);
    await click("#accept");
    await fresh("exam");
    await click("#help");
    assert.ok(await p.isHidden("#briefVariant"));
    await click("#accept");
    await choose("fire", "C");
    await choose("road", "B");
    await ungradedPlan();
    await click("#reset");
    assert.equal((await get()).variant, 2);
    await click("#accept");
    await fresh("exam");
    assert.deepEqual(errors, []);
    console.log(
      "PASS: both exam variants, conflict, all scores, same-question retry, switch and direct entry",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
