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
    p.setDefaultNavigationTimeout(30000);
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
      pin = (id) => click(`.pin[aria-label="选择 ${id} 机"]`),
      relief = (id) => click(`[data-relief="${id}"]`);

    async function stage(expected, time) {
      const s = await get();
      assert.equal(s.exercise, "recovery");
      assert.equal(s.stage, expected);
      if (time !== undefined) assert.equal(s.time, time, expected);
      return s;
    }
    async function go(expected, time) {
      await click("#go");
      return stage(expected, time);
    }
    async function start(level, retry = false, variant = 1) {
      if (retry && level === "exam")
        assert.match(await read("retry"), /同题重试/);
      await click(retry ? "#retry" : "#accept");
      // The clock advances immediately. Check that no previous run survived.
      const s = await stage("patrol");
      assert.equal(s.level, level);
      if (level === "exam") assert.equal(s.variant, variant);
      assert.ok(s.time < 30);
      assert.equal(s.stop, null);
      assert.equal(s.report, null);
      assert.equal(s.replacement, null);
      assert.deepEqual(s.visits, []);
      assert.equal(await p.locator("#events li, #decisions li").count(), 0);
      assert.equal(await p.locator("#reliefPlans tr").count(), 0);
      const stopped = await go("dispatch", 60);
      assert.ok(await p.isDisabled("#go"));
      assert.ok(await p.isHidden("#compareRelief"));
      assert.ok(await p.isHidden("#briefVariant"));
      assert.equal(
        await p.locator('[data-response][aria-pressed="true"]').count(),
        0,
      );
      assert.deepEqual(stopped.stop.point, [-600, -450]);
      assert.equal(stopped.stop.time, 60);
      assert.equal(stopped.stop.id, "B");
      assert.equal(stopped.stop.next, 2);
      assert.equal(stopped.stop.remaining, 660);
      assert.deepEqual(
        stopped.visits.map((v) => v.index),
        [1],
      );
      assert.equal(stopped.visits[0].time, 30);
      assert.ok(await p.isVisible(".breakpoint"));
      assert.equal(await p.locator(".patrol-point.visited").count(), 1);
      assert.equal(await p.locator("[data-kind=pending]").count(), 1);
    }
    async function respond(delay = 0, useMap = false) {
      if (useMap) await pin("B");
      else await click(`[data-response="${delay}"]`);
      const s = await stage("dispatch", 60);
      const exam = s.level === "exam";
      assert.equal(s.delay, delay);
      assert.match(await read("go"), delay ? /核实\s*60\s*秒/ : /立即/);
      if (exam && delay) {
        // Clicking B again on the map must not undo an explicit 60-second check.
        await pin("B");
        assert.equal((await stage("dispatch", 60)).delay, delay);
        assert.match(await read("go"), /核实\s*60\s*秒/);
        assert.match(await read("desk"), /04:45/);
        assert.ok(
          await p.isVisible('[data-response="60"][aria-pressed="true"]'),
        );
        await check("recovery-delay", 960, 540);
      }
      if (exam) assert.doesNotMatch(await read("desk"), /建议|推荐|超时|提前/);
      await go("emergency");
      const time = (exam ? 225 : 210) + delay;
      const reported = await go("recover", time);
      assert.equal(reported.report.time, time);
      assert.equal(reported.report.id, "B");
      assert.deepEqual(reported.visits, s.visits);
      assert.equal(reported.replacement, null);
      assert.ok(await p.isHidden("#review"));
    }
    async function waitForA(release, screenshot = false) {
      const before = await stage("recover");
      assert.ok(before.time < release);
      await relief("A");
      const [readyAt, reserve] = {
        270: ["04:30", "04:30"],
        360: ["06:00", "02:45"],
        450: ["07:30", "01:15"],
      }[release];
      assert.ok((await read("desk")).includes(readyAt));
      assert.match(await read("preview"), new RegExp("直返余 " + reserve));
      if (before.level === "exam")
        assert.doesNotMatch(
          await read("desk"),
          /建议|推荐|最优|超时|提前|按时/,
        );
      assert.equal(await p.locator("[data-kind=preview]").count(), 0);
      if (screenshot) await check("recovery-wait", 1366, 768);
      const waiting = await go("waiting");
      assert.equal(waiting.replacement, null);
      const ready = await go("recover", release);
      assert.equal(ready.replacement, null);
      assert.deepEqual(ready.visits, before.visits);
      assert.deepEqual(ready.stop, before.stop);
    }
    async function complete(id, arrival, end, score, useMap = false) {
      const before = await stage("recover");
      if (useMap) await pin(id);
      else await relief(id);
      assert.equal(
        await p.locator(`[data-kind=preview][data-id=${id}]`).count(),
        1,
      );
      if (before.level === "exam")
        assert.doesNotMatch(
          await read("desk"),
          /建议|推荐|最优|预计超时|可按时/,
        );
      const joining = await go("joining");
      assert.equal(joining.replacement, id);
      const atStop = await go("handover", arrival);
      assert.deepEqual(atStop.stop, before.stop);
      assert.deepEqual(atStop.visits, before.visits);
      assert.deepEqual(
        await p.evaluate(() => recovery.position(state, state.replacement)),
        before.stop.point,
      );
      if (useMap) await check("recovery-join", 1280, 720);
      await go("resuming");
      assert.equal(
        await p.locator(`[data-kind=active][data-id=${id}]`).count(),
        1,
      );
      const done = await go("done", end);
      assert.equal(await p.locator(".patrol-point.visited").count(), 4);
      assert.deepEqual(
        done.visits.map((v) => [v.index, v.id, v.time]),
        [
          [1, "B", 30],
          [2, id, arrival + 120],
          [3, id, arrival + 228],
          [4, id, end],
        ],
      );
      await p.waitForSelector("#review[open]");
      assert.match(await read("result"), new RegExp(`${score}\\s*/\\s*4`));
      assert.match(await read("events"), /巡检|续巡/);
      assert.ok(await p.isHidden("#decisions"));
      await click("#decisionLog summary");
      assert.match(await read("decisions"), /01:00/);
      const last = await p.locator("#decisions li").last().innerText();
      assert.match(last, /P4/);
      assert.match(last, /巡完|完成/);
      assert.ok(last.includes(await read("clock")));
    }
    async function compare(delta, times, shot) {
      const done = await stage("done");
      await click("#compareRelief");
      await p.waitForSelector("#reliefDialog[open]");
      const summary = await read("reliefDialog");
      assert.match(summary, delta);
      for (const value of times) assert.ok(summary.includes(value), summary);
      if (shot) await check(shot, 960, 540);
      await click("#closeRelief");
      await p.waitForSelector("#review[open]");
      assert.deepEqual(await get(), done);
    }

    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-exercise=recovery]");
    await click("button[data-level=basic]");
    await check("recovery-brief", 1280, 720);
    await start("basic");
    await check("recovery-stop", 960, 540);
    await respond(0, true);
    await relief("B");
    assert.match(await read("desk"), /00:12|12\s*秒/);
    assert.ok(await p.isDisabled("#go"));
    await check("recovery-battery", 960, 540);
    await complete("A", 330, 702, 4, true);
    const fast = await get();
    assert.match(await read("fuel"), /B 返航后余 05:30/);
    await check("recovery-pass", 1440, 900);
    await start("basic", true);
    await respond();
    await click("#abandon");
    await p.waitForSelector("#review[open]");
    const abandoned = await stage("done");
    assert.deepEqual(
      abandoned.visits.map((v) => v.index),
      [1],
    );
    assert.doesNotMatch(await read("result"), /4\s*\/\s*4/);
    assert.match(await read("review"), /未恢复|未续巡|遗漏|未完成|漏巡/);
    assert.ok(await p.isHidden("#compareRelief"));
    assert.doesNotMatch(await read("decisions"), /P4/);
    await check("recovery-incomplete", 960, 540);
    await start("basic", true);
    await respond();
    await relief("A");
    await go("joining");
    await go("handover", 330);
    await click("#abandon");
    await p.waitForSelector("#review[open]");
    assert.match(await read("fuel"), /已到断点，未确认续巡/);
    assert.doesNotMatch(await read("review"), /从断点续巡并返航|已续巡/);
    assert.equal((await get()).restored, null);
    assert.ok(await p.isHidden("#compareRelief"));
    assert.doesNotMatch(await read("decisions"), /P4/);
    await check("recovery-unconfirmed", 960, 540);
    console.log(
      "PASS: interruption, energy rejection, map selection, recovery and early exit",
    );

    await click("#restart");
    assert.equal((await stage("brief")).level, "basic");
    await click("button[data-level=advanced]");
    await start("advanced");
    await respond();
    await waitForA(270, true);
    await complete("A", 390, 762, 4);
    assert.match(await read("fuel"), /悬停 01:00，返航后余 04:30/);
    await check("recovery-wait-review", 1280, 720);
    await compare(
      /早\s*120\s*秒/,
      ["12:42", "14:42", "04:30", "05:30"],
      "recovery-comparison",
    );
    await start("advanced", true);
    await respond();
    await complete("C", 510, 882, 3);
    await start("advanced", true);
    // Delayed emergency report and the prior assignment end at the same instant.
    await respond(60);
    await complete("A", 390, 762, 3);
    assert.match(await read("review"), /超时|逾期|迟到|未按时/);
    console.log(
      "PASS: wait or send immediately, late report, release at dispatch boundary",
    );

    await click("#restart");
    await click("button[data-level=exam]");
    await check("recovery-exam-brief", 960, 540);
    await start("exam");
    // An explicit click on the immediate response must still change the choice.
    await click('[data-response="60"]');
    assert.equal((await stage("dispatch", 60)).delay, 60);
    await respond();
    await check("recovery-exam", 960, 540);
    await complete("C", 525, 897, 4);
    assert.match(await read("events"), /提前\s*3\s*秒/);
    await check("recovery-exam-pass", 960, 540);
    await compare(/晚\s*45\s*秒/, ["15:42", "14:57", "01:15", "05:00"]);
    await start("exam", true);
    await respond();
    await waitForA(450);
    await complete("A", 570, 942, 3);
    assert.match(await read("fuel"), /悬停 03:45，返航后余 01:15/);
    await check("recovery-exam-wait", 960, 540);
    await start("exam", true);
    await respond(60);
    await complete("C", 585, 957, 2);
    assert.match(await read("events"), /04:45/);
    await compare(/早\s*15\s*秒/, ["15:42", "15:57", "01:15", "04:00"]);

    await click("#nextVariant");
    const next = await stage("brief", 0);
    assert.equal(next.variant, 2);
    assert.deepEqual([next.visits, next.events, next.legs], [[], [], []]);
    assert.equal(next.report, null);
    assert.match(await read("brief"), /14:30/);
    assert.match(await read("brief"), /06:00/);
    assert.doesNotMatch(await read("brief"), /建议|推荐|最优|14:12|14:57/);
    await start("exam", false, 2);
    await respond();
    await complete("C", 525, 897, 3);
    await start("exam", true, 2);
    await respond();
    await waitForA(360);
    await complete("A", 480, 852, 4);
    assert.match(await read("fuel"), /悬停 02:15，返航后余 02:45/);
    await check("recovery-variant", 1440, 900);
    await compare(/早\s*45\s*秒/, ["14:12", "14:57", "02:45", "05:00"]);
    await click("#restart");
    assert.equal((await stage("brief")).level, "exam");
    assert.equal((await get()).variant, 2);
    await click("#briefVariant");
    assert.equal((await stage("brief", 0)).variant, 1);
    assert.match(await read("brief"), /15:00/);
    await p.goto(url + "?exercise=recovery&level=exam&variant=2");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await stage("brief", 0)).variant, 2);
    assert.match(await read("brief"), /14:30/);
    console.log(
      "PASS: map respects delay, explicit override, both exam variants, conditional finish and comparison",
    );
    await click("[data-exercise=multi]");
    await click("button[data-level=basic]");
    await click("#accept");
    assert.equal((await get()).exercise, "multi");
    assert.ok(await p.isVisible("#choices"));
    assert.ok(await p.isHidden("#abandon"));
    assert.ok(await p.isHidden(".breakpoint"));
    assert.equal(await p.locator(".patrol-point:visible").count(), 0);
    await p.goto(url + "?exercise=recovery&level=advanced");
    await p.waitForSelector("#accept:enabled");
    await start("advanced");
    await respond();
    await relief("A");
    await go("waiting");
    await click("#help");
    const frozen = await stage("waiting");
    await p.waitForTimeout(300);
    assert.deepEqual(await get(), frozen);
    assert.ok(await p.isHidden("#levels"));
    await click("#accept");
    await click("#reset");
    assert.equal((await stage("brief", 0)).level, "advanced");
    await start("advanced");
    if (process.argv.includes("--realtime")) {
      await click("#reset");
      await click("[data-level=basic]");
      await click("#accept");
      await p.selectOption("#rate", "12");
      const until = (stage) =>
        p.waitForFunction((expected) => state.stage === expected, stage, {
          timeout: 65000,
        });
      await until("dispatch");
      await pin("B");
      await click("#go");
      await until("recover");
      await relief("A");
      await click("#go");
      await until("handover");
      await click("#go");
      await p.waitForFunction(() => state.visits.length === 2, null, {
        timeout: 30000,
      });
      await check("recovery-resuming", 1280, 720);
      await until("done");
      assert.deepEqual(await get(), fast);
      console.log(
        "PASS: 12x animation clock matches the full fast-forwarded basic state",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS: independent exam, direct entry, retry, help pause, reset and switch",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
