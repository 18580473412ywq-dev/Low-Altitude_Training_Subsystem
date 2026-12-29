const assert = require("node:assert/strict");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const m = require("./lesson.js");
assert.ok(m.timely(240, 240));
assert.equal(m.timely(241, 240), false);
for (const exercise of ["standard", "endurance"])
  for (const [first, second, due] of [
    ["C", "B", 210],
    ["C", "C", 300],
    ["B", "B", 180],
    ["B", "C", 360],
  ]) {
    const s = m.start(exercise);
    const extra = exercise === "endurance";
    assert.equal(m.unit(s, "A").thermal, extra);
    assert.equal(m.estimate(s, "A").reserve, extra ? -30 : 240);
    assert.equal(m.estimate(s, "B").reserve, extra ? 30 : 360);
    assert.equal(m.estimate(s, "C").reserve, extra ? 0 : 360);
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
    if (extra)
      assert.equal(
        m.estimate(s, second).reserve,
        first === "B" && second === "B" ? 30 : 0,
      );
    assert.equal(s.events.length, 5);
    assert.equal(s.events[0].note, "接受任务，截止 06:00");
    assert.ok(s.events.every(({ note }) => note.length <= 24));
    assert.ok(
      s.events
        .at(-1)
        .note.startsWith((first === second ? "维持 " : "改派 ") + second),
    );
    assert.deepEqual(m.position(s, second), m.fire);
  }
console.log(
  "PASS: two exercises x four branches, exact deadline, range and continuous positions",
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

    const shot = async (name) => {
      if (process.argv.includes("--shots"))
        await p.screenshot({
          path: path.join(__dirname, name + ".jpg"),
          quality: 91,
        });
    };

    const sizes = [
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2457, 1378],
    ];
    async function checkLayout(stage) {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        // Wait for the resize observer to project pins with the new camera.
        await p.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        const issues = await p.evaluate(() => {
          const bad = [];
          const selectors = document.querySelector("dialog[open]")
            ? "dialog[open],dialog[open] button,dialog[open] .guide,dialog[open] a"
            : "header,#desk,#coach,header button,.columns, #go, .pin,.fire,.home,.legend";
          for (const n of document.querySelectorAll(selectors)) {
            if (!n.getClientRects().length) continue;
            const r = n.getBoundingClientRect();
            if (
              (!n.matches(".fire") && n.scrollWidth > n.clientWidth + 2) ||
              n.scrollHeight > n.clientHeight + 2 ||
              r.left < 0 ||
              r.top < 0 ||
              r.bottom > innerHeight ||
              r.right > innerWidth
            )
              bad.push([
                n.id || n.className,
                n.scrollWidth - n.clientWidth,
                n.scrollHeight - n.clientHeight,
                r.top,
                r.bottom,
              ]);
            if (
              n.matches(".pin,.home,.fire") &&
              (r.top <
                document.querySelector("header").getBoundingClientRect()
                  .bottom ||
                r.bottom >
                  document.querySelector("#desk").getBoundingClientRect().top)
            )
              bad.push([
                "map overlaps panel",
                n.className,
                n.innerText,
                r.top,
                r.bottom,
              ]);
            if (
              n.matches("button,a") &&
              !n.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              )
            )
              bad.push("covered " + n.outerHTML.slice(0, 70));
          }
          return bad;
        });
        if (
          (width === 1280 && stage === "brief") ||
          (width === 1920 && stage === "pick") ||
          (width === 1440 && stage === "update") ||
          (width === 1366 && stage === "review") ||
          (width === 1280 && stage === "endurance") ||
          (width === 1440 && stage === "reserve")
        )
          await shot(stage);
        if (issues.length) console.log(stage, width, height, issues);
        assert.deepEqual(issues, []);
      }
      console.log(stage, "layout OK");
    }
    const fs = require("node:fs");
    const target = path.join(__dirname, "index.html");
    for (const name of ["启动应急.cmd", "启动规划.cmd"]) {
      const command = fs
        .readFileSync(path.join(__dirname, "..", name), "ascii")
        .trim();
      const relative = command.match(/^@start "" "%~dp0([^"]+)"$/)[1];
      const file = path.resolve(__dirname, "..", relative);
      assert.equal(file, target);
      await p.goto(pathToFileURL(file).href);
      await p.waitForFunction(
        () => typeof ready !== "undefined" && ready && city.pending === 0,
      );
      assert.ok(await p.isVisible("#brief"));
      assert.ok(await p.evaluate(() => document.activeElement.id === "accept"));
      console.log(name, "->", relative);
    }
    assert.equal(await read("accept"), "接受任务");
    assert.equal(await read("restart"), "返回选关");
    await click("#instructions");
    assert.deepEqual(await p.locator("#brief dt:visible").allTextContents(), [
      "载荷",
      "续航",
      "回传时限",
      "巡检影响",
    ]);
    await checkLayout("rules");
    await click("#instructions");
    await checkLayout("brief");
    await p.setViewportSize({ width: 1366, height: 768 });
    await click("#params");
    await click("#assumptions button");
    await click("#accept");
    await checkLayout("pick");
    assert.equal(await read("help"), "操作规则");
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.selectOption("#rate", "12");
    await click('.pin[aria-label="选择 A 机"]');
    assert.match(await read("message"), /02:00/);
    await go();
    assert.match(await read("message"), /缺少热成像/);
    assert.equal((await data()).state.time, 0);
    assert.equal((await data()).state.first, null);
    await unit("C");
    assert.equal(await p.locator("[data-kind=preview]").count(), 1);
    assert.match(await read("message"), /05:00/);
    await go();
    await click("#help");
    const paused = await data();
    await p.waitForTimeout(450);
    assert.deepEqual(await data(), paused);
    await click("#accept");
    await p.waitForFunction(() => state.stage === "update");
    const checkpoint = await data();
    assert.equal(checkpoint.state.time, 60);
    assert.match(await read("message"), /超时 01:00/);
    await click("#help");
    assert.match(await read("introTitle"), /操作规则/);
    assert.equal(await read("goal"), "04:00");
    await p.keyboard.press("Escape");
    await unit("B");
    assert.equal(await p.locator("[data-kind=preview]").count(), 2);
    assert.match(await read("message"), /03:30/);
    assert.match(await read("cards"), /05:30/);
    await checkLayout("update");
    assert.deepEqual(await data(), checkpoint);
    await p.setViewportSize({ width: 1440, height: 900 });
    await go();
    assert.match(await read("message"), /巡检暂停/);
    assert.match(await read("message"), /返回待命点/);
    assert.equal(await p.locator("[data-kind=return][data-id=C]").count(), 1);
    assert.equal(await p.locator("[data-kind=active][data-id=B]").count(), 1);
    await p.waitForTimeout(850);
    await shot("flight");
    await p.waitForSelector("#review[open]", { timeout: 22000 });
    assert.equal(await p.locator("#events time").count(), 2);
    assert.match(await read("result"), /提前 00:30/);
    assert.match(await read("impact"), /03:30.*延误 3/);
    assert.match(await read("events"), /派出 C，预计 05:00，巡检继续/);
    await checkLayout("review");
    await p.setViewportSize({ width: 1366, height: 768 });
    await click("#retry");
    assert.deepEqual(await data(), checkpoint);
    assert.equal(await p.locator("[data-kind=return]").count(), 0);
    assert.match(await read("go"), /维持 C/);
    await go();
    await go();
    assert.match(await read("result"), /超时 01:00/);
    assert.match(await read("impact"), /05:00.*未延误/);
    assert.match(await read("events"), /派出 C，预计 05:00，巡检继续/);
    assert.match(await read("events"), /维持 C，备选 B/);
    assert.doesNotMatch(await read("events"), /改派 B|巡检暂停/);
    await click("#restart");
    await click("#accept");
    await unit("B");
    await go();
    await go();
    assert.match(await read("message"), /03:00/);
    await go();
    await go();
    assert.match(await read("result"), /提前 01:00/);
    assert.match(await read("impact"), /03:00.*延误 3/);
    assert.match(await read("events"), /C 也能按时/);
    await click("#retry");
    await unit("C");
    await go();
    await go();
    assert.match(await read("result"), /超时 02:00/);
    await click("#retry");
    await click("#reset");
    assert.deepEqual((await data()).state, m.start());
    await click("#accept");
    await unit("C");
    await go();
    await click("#reset");
    assert.deepEqual((await data()).state, m.start());
    await click("[data-module=patrol]");
    await click('a[href="../index.html"]');
    await p.waitForFunction(
      () =>
        typeof ready !== "undefined" &&
        ready &&
        n === 5 &&
        points.length === 15,
    );
    await click("#centerLink");
    await p.waitForSelector("#brief[open]");
    await p.waitForSelector("#launchPatrol:visible");
    await click("[data-module=single]");
    await p.waitForSelector("#accept:enabled");
    await click('[data-exercise="endurance"]');
    await click("#params");
    assert.match(await read("parameters"), /03:30[\s\S]*06:30[\s\S]*10:00/);
    await click("#assumptions button");
    await click("#accept");
    await unit("A");
    assert.match(
      await read("cards"),
      /热成像[\s\S]*03:30 \/ 04:00[\s\S]*续航不足/,
    );
    assert.match(await read("message"), /02:00.*返航缺 30 秒/);
    await go();
    assert.equal((await data()).state.time, 0);
    assert.equal((await data()).state.first, null);
    assert.match(await read("message"), /未派出/);
    await checkLayout("endurance");
    await p.setViewportSize({ width: 1280, height: 720 });
    await unit("C");
    assert.match(await read("preview"), /刚好够往返/);
    await go();
    await go();
    const saved = await data();
    await click("#help");
    assert.ok(await p.isHidden("#exercises"));
    await click("#accept");
    await unit("A");
    await go();
    assert.equal((await data()).state.time, 60);
    assert.equal((await data()).state.first, "C");
    await unit("B");
    assert.match(await read("preview"), /刚好够往返/);
    await checkLayout("reserve");
    await p.setViewportSize({ width: 1366, height: 768 });
    await go();
    await go();
    assert.match(await read("events"), /A 未派出，往返缺 30 秒/);
    assert.match(await read("fuel"), /余量 00:00.*剩余 03:00.*需 03:00/);
    assert.equal(await p.locator("#events time").count(), 2);
    assert.match(await read("result"), /提前 00:30/);
    await click("#retry");
    assert.deepEqual(await data(), saved);
    await go();
    await go();
    assert.match(await read("fuel"), /余量 00:00.*剩余 05:00.*需 05:00/);
    await click("#restart");
    assert.ok(
      await p.isVisible("[data-exercise=endurance][aria-pressed=true]"),
    );
    await click("#accept");
    await unit("B");
    await go();
    await go();
    await go();
    await go();
    assert.match(await read("fuel"), /余量 00:30/);
    await shot("fuel");
    await click("#retry");
    await unit("C");
    await go();
    await go();
    assert.match(await read("result"), /超时 02:00/);
    await click("#restart");
    await click('[data-exercise="standard"]');
    await click("#accept");
    await unit("A");
    assert.match(await read("message"), /可见光/);
    assert.equal((await data()).state.events.length, 1);
    await p.goto(pathToFileURL(target).href + "?exercise=endurance");
    await p.waitForSelector("#accept:enabled");
    assert.ok(
      await p.isVisible("[data-exercise=endurance][aria-pressed=true]"),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: offline Edge, both launch targets, guide and pause, A rejection, all decisions, retry, reset, original patrol round trip",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
