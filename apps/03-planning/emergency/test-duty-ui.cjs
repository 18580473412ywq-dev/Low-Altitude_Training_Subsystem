// Drive the offline duty lesson through the visible controls. No clock overrides.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const m = require("./duty.js");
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
      viewport: { width: 1366, height: 768 },
    });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^(https?|wss?):/.test(r.url())) errors.push(r.url());
    });
    const click = (s) => p.click(s);
    const read = (s) => p.innerText(s);
    const get = () => p.evaluate(() => state);
    const go = () => click("#go");
    const pin = (id) => ".dutyPin[data-aircraft=" + id + "]";
    const option = (key) => "#dutyOptions [data-duty=" + key + "]";
    const check = require("./check-layout.cjs")(p);
    async function snap(label, width = 960, height = 540) {
      await check(label, width, height);
      const bad = await p.evaluate(() => {
        const root = document.querySelector("dialog[open]") || document;
        const items = root.querySelectorAll(
          "#goals li,#message,#preview,#step,#dutyDesk,#dutyOptions button,.dutyTag,#events li,#impact,#fuel",
        );
        return [...items]
          .filter((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.width &&
              (n.scrollWidth > n.clientWidth + 2 ||
                n.scrollHeight > n.clientHeight + 2 ||
                r.x < 0 ||
                r.y < 0 ||
                r.right > innerWidth ||
                r.bottom > innerHeight)
            );
          })
          .map((n) => n.id || n.innerText);
      });
      assert.deepEqual(bad, [], label);
      if (process.env.PLAN03_SHOTS)
        await p.screenshot({
          path: path.join(process.env.PLAN03_SHOTS, label + ".jpg"),
          quality: 90,
        });
    }

    const deadlines = { advanced: "02:05", exam: "02:00", exam2: "01:40" };
    async function forecast(s) {
      if (s.level === "basic") return;
      const text = await read("#dutyBulletin");
      assert.match(text, /支援预告.*00:50.*直行 50 秒.*绕行 75 秒.*46 秒/);
      assert.ok(text.includes(deadlines[s.variant === 2 ? "exam2" : s.level]));
    }
    let realtime = false;
    async function reach(stage, time) {
      if (realtime) {
        await p.waitForFunction((key) => state.stage === key, stage, {
          timeout: 30000,
        });
      } else {
        for (let i = 0; i < 12 && (await get()).stage === "run"; i++)
          await go();
      }
      const s = await get();
      assert.deepEqual([s.stage, s.time, s.choice], [stage, time, null]);
      if (stage !== "done") {
        assert.ok(await p.isDisabled("#go"), stage + " requires selection");
        assert.equal(
          await p.locator("#dutyOptions [aria-pressed=true]").count(),
          0,
        );
        assert.equal(
          await p.isVisible("#endDuty"),
          ["relief", "resume"].includes(stage),
        );
        if (!s.alert) {
          assert.ok(await p.isHidden(pin("C")));
          assert.ok(await p.isHidden(".dutyTag[data-point=M]"));
          assert.doesNotMatch(await read("#desk"), /C\s*机|药品|送药/);
        }
      }
      return s;
    }
    async function choose(key, fromMap = false) {
      const before = await get();
      await click(fromMap ? pin(key) : option(key));
      assert.deepEqual(await get(), { ...before, choice: key });
      assert.ok(await p.isEnabled("#go"));
      if (before.level === "exam") {
        assert.doesNotMatch(
          await read("#desk"),
          /超时|提前\s*\d|达标|建议|推荐|正确|将被拒/,
        );
        assert.ok(await p.isHidden("#go.caution"));
      }
    }
    async function start(level, variant = 1, action = "#accept") {
      await click(action);
      if (realtime) {
        await click("#help");
        const paused = await get();
        assert.equal(paused.stage, "run");
        assert.equal(await p.inputValue("#rate"), "12");
        await p.waitForTimeout(250);
        assert.deepEqual(await get(), paused);
        await click("#accept");
      }
      const s = await reach("dispatch", 20);
      await forecast(s);
      assert.match(await read(option("A")), /留 B 接巡需 45 秒/);
      assert.match(await read(option("B")), /留 A 接巡需 95 秒/);
      const expected = m.start(level, variant);
      m.accept(expected);
      m.step(expected, 20);
      assert.deepEqual(s, expected);
      assert.equal(
        await p.locator("#events li,#decisions li,#decisionLog[open]").count(),
        0,
      );
      assert.equal(await p.locator(".dutyPin:visible").count(), 2);
      assert.equal(
        await p.locator(".dutyTag.complete[data-point^=P]").count(),
        1,
      );
    }
    async function route(id, way) {
      await choose(id, id === "B");
      await go();
      const s = await reach("route", id === "B" ? 30 : 40);
      await forecast(s);
      if (s.variant === 2 && way === "bypass") await snap("duty-forecast");
      await choose(way);
      await go();
    }
    async function traffic(key, shot) {
      const s = await reach("traffic", 50);
      assert.ok(s.alert);
      assert.ok(await p.isVisible(pin("C")));
      assert.ok(await p.isVisible(".dutyTag[data-point=M]"));
      assert.equal(await p.isVisible(option("force")), !!m.occupied(s));
      if (shot) {
        await click("#help");
        await click("#params");
        for (const selector of ["#dutyParams", "#dualGoal"]) {
          assert.ok(
            (await read(selector)).includes(
              "药品截止 " + deadlines[s.variant === 2 ? "exam2" : s.level],
            ),
          );
        }
        await click("#assumptions button");
        await click("#accept");
        assert.deepEqual(await get(), s);
      }
      if (s.level === "exam" && !realtime && m.occupied(s))
        await choose("force");
      await choose(key);
      if (shot) await snap(shot, 1366, 768);
      await go();
      assert.deepEqual((await get()).legs.slice(0, s.legs.length), s.legs);
    }
    async function recover(id, fire, join, shot) {
      const s = await reach("relief", fire);
      assert.equal(s.fire, fire);
      assert.ok(await p.isDisabled(pin(s.pilot)));
      if (s.refused) assert.ok(await p.isHidden(option("C")));
      else if (s.alert)
        assert.match(
          await read("#preview"),
          s.med == null ? /允许预约/ : /已释放，可立即出发/,
        );
      await choose(id, id === "C");
      if (shot) await snap(shot);
      await go();
      const joined = await reach("resume", join);
      assert.equal(joined.joined, join);
      assert.equal(joined.resumed, null);
      assert.equal(joined.visits.length, 1);
    }
    async function finish(time, checks, quit = false) {
      if (quit) await click("#endDuty");
      else {
        await choose("continue");
        await go();
      }
      const s = await reach("done", time);
      await p.waitForSelector("#review[open]");
      assert.equal(s.abandoned, quit);
      assert.deepEqual(m.assess(s).checks, checks);
      const score = checks.filter(Boolean).length;
      assert.match(await read("#result"), new RegExp(score + "\\s*/\\s*3"));
      assert.equal(await p.locator("#events li").count(), 3);
      if (quit) {
        assert.equal(s.visits.length, 1);
        assert.equal(s.resumed, null);
        assert.match(await read("#review"), /未确认|未恢复|未续巡|提前交卷/);
      } else {
        assert.deepEqual(
          s.visits.map((v) => v.point),
          ["P1", "P2", "P3", "P4"],
        );
      }
      return s;
    }
    async function examOne() {
      await start("exam");
      await route("B", "direct");
      await traffic("queue");
      if (!realtime) {
        // At 01:10 B releases the shared lane and C immediately takes it.
        await go();
        assert.equal(m.occupied(await get())?.id, "C");
        assert.match(await read(".dutyState"), /C/);
      }
      await recover("C", 80, 130, realtime ? null : "duty-relief");
      const s = await finish(166, [true, true, true]);
      assert.equal(s.med, 120);
      const direct = s.legs.filter((l) => l.kind === "direct");
      assert.equal(direct[0].end, direct[1].start);
      assert.equal(s.legs.find((l) => l.kind === "connect").start, s.med);
      return s;
    }
    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-module=duty]");
    await snap("duty-center", 1366, 768);
    assert.match(await read("#goals"), /完成全部交付且占用合规才得资源分/);
    await click("#instructions");
    await snap("duty-rules");
    await click("#instructions");
    await start("basic");
    await snap("duty-dispatch");
    // Draw separate model instances under the compact desk without changing
    // the active decision, clock or reservations on the trainee's page.
    const collisions = await p.evaluate(() => {
      const hits = [];
      const upper = document
        .querySelector("header")
        .getBoundingClientRect().bottom;
      const lower = document.getElementById("desk").getBoundingClientRect().top;
      for (const [level, variant, choices] of [
        ["basic", 1, ["B", "direct", "A", "continue"]],
        ["advanced", 1, ["A", "direct", "bypass", "B", "continue"]],
        ["exam", 1, ["B", "direct", "queue", "C", "continue"]],
        ["exam", 2, ["B", "bypass", "queue", "C", "continue"]],
      ]) {
        const sim = duty.start(level, variant);
        duty.accept(sim);
        while (sim.time < 300) {
          view.draw(sim, null);
          const rects = [
            ...document.querySelectorAll(".dutyOnly:not([hidden])"),
          ].map((n) => n.getBoundingClientRect());
          if (
            rects.some(
              (r, i) =>
                r.top < upper ||
                r.bottom > lower ||
                r.left < 0 ||
                r.right > innerWidth ||
                rects
                  .slice(i + 1)
                  .some(
                    (b) =>
                      r.left < b.right &&
                      r.right > b.left &&
                      r.top < b.bottom &&
                      r.bottom > b.top,
                  ),
            )
          ) {
            hits.push([level, variant, sim.time]);
            break;
          }
          if (sim.stage === "done") break;
          if (duty.flying(sim)) duty.step(sim, 0.5);
          else if (!duty.select(sim, choices.shift()) || !duty.commit(sim))
            throw new Error(sim.stage);
        }
      }
      view.draw(state, null);
      return hits;
    });
    assert.deepEqual(collisions, []);
    assert.equal((await get()).time, 20);
    console.log("PASS 960 compact map labels, four paths sampled every 0.5s");
    await route("A", "direct");
    await recover("B", 90, 90);
    await finish(135, [true, true, true]);
    await start("basic", 1, "#retry");
    await route("B", "direct");
    await recover("A", 80, 100);
    await finish(175, [true, true, false]);
    assert.match(await read("#fuel"), /A 直行 01:30.*B 接巡 02:15/);
    console.log(
      "PASS basic, first dispatch changes recovery availability and deadline",
    );

    await click("#restart");
    await click("[data-level=advanced]");
    await start("advanced");
    await route("A", "direct");
    await traffic("force");
    assert.deepEqual((await get()).refused, { time: 50, id: "A", until: 80 });
    await recover("B", 90, 90);
    const refused = await finish(135, [false, false, true]);
    assert.equal(refused.med, null);
    assert.ok(!refused.legs.some((leg) => leg.id === "C"));
    assert.match(await p.textContent("#review"), /拒|拦截/);
    await start("advanced", 1, "#retry");
    await route("A", "direct");
    await traffic("bypass", "duty-traffic");
    await recover("B", 90, 90);
    assert.equal((await finish(135, [true, true, true])).med, 125);
    console.log(
      "PASS second alert, blocked preemption, deadline equality, bypass",
    );

    await click("#restart");
    await click("[data-level=exam]");
    await click("#params");
    assert.doesNotMatch(await read("#dutyParams"), /C\s*机|药品|送药/);
    await click("#assumptions button");
    const fast = await examOne();
    await snap("duty-review");
    await click("#decisionLog summary");
    assert.match(await read("#decisions"), /P4/);
    await snap("duty-log");
    await click("#review [data-close]");
    assert.equal(
      await p.locator(".dutyTag.complete[data-point^=P]").count(),
      4,
    );
    await go();
    assert.ok(await p.isVisible("#decisions"));
    assert.deepEqual(await get(), fast);
    assert.equal(await read("#retry"), "同题重试");
    await start("exam", 1, "#retry");
    await route("B", "direct");
    await traffic("queue");
    await recover("A", 80, 100);
    await finish(175, [true, true, false]);
    assert.match(await read("#events"), /超时 8 秒/);
    assert.match(
      await read("#fuel"),
      /首派与通行不变，改由 C 接巡，02:46 巡完，提前 1 秒/,
    );
    await snap("duty-comparison");
    await start("exam", 1, "#retry");
    await route("B", "direct");
    await traffic("queue");
    await reach("relief", 80);
    const waiting = await finish(80, [false, false, false], true);
    assert.equal(waiting.med, null);
    assert.equal(waiting.joined, null);
    await start("exam", 1, "#retry");
    await route("B", "direct");
    await traffic("queue");
    await recover("C", 80, 130);
    await finish(130, [true, true, false], true);
    await snap("duty-unconfirmed", 1280, 720);
    console.log(
      "PASS exam 1, same-second changeover, review map and early exits",
    );

    await click("#nextVariant");
    assert.deepEqual(await get(), m.start("exam", 2));
    await click("[data-module=corridor]");
    await click("[data-module=duty]");
    assert.deepEqual(await get(), m.start("exam", 2));
    await click("#briefVariant");
    assert.deepEqual(await get(), m.start("exam", 1));
    await p.goto(url + "?exercise=duty&level=exam&variant=2");
    await p.waitForSelector("#accept:enabled");
    await start("exam", 2);
    await route("B", "direct");
    await traffic("queue");
    await recover("C", 80, 130);
    await finish(166, [false, true, false]);
    assert.match(
      await read("#fuel"),
      /最早 02:00 交付，晚 20 秒.*B 绕行.*01:40 交付/,
    );
    await snap("duty-route-cost");
    await start("exam", 2, "#retry");
    await route("B", "bypass");
    await traffic("queue", "duty-exam2");
    await recover("C", 105, 115, "duty-released");
    assert.equal((await finish(151, [true, true, true])).med, 100);
    await snap("duty-exam2-pass", 1440, 900);
    await click("#restart");
    await click("[data-module=corridor]");
    await click("#accept");
    assert.equal(await p.locator(".dutyOnly:visible").count(), 0);
    assert.equal((await get()).exercise, "corridor");
    console.log("PASS exam 2, reversed route, retry, direct URL and switch");

    if (process.argv.includes("--realtime")) {
      // Use the shared speed selector before accepting the duty, so the
      // natural run starts at 12× on its very first animation frame.
      realtime = true;
      await p.selectOption("#rate", "12");
      await click("#reset");
      await click("[data-module=duty]");
      assert.deepEqual(await get(), m.start("exam", 2));
      await click("#briefVariant");
      assert.deepEqual(await get(), m.start("exam", 1));
      assert.deepEqual(await examOne(), fast);
      console.log(
        "PASS 12x real clock, pause, decision stops and exact fast-forward parity",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
