const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const dual = require("./dual.js");
const common = require("./lesson.js");

for (const [fire, road, first, last, score] of [
  ["B", "A", 150, 180, 2],
  ["C", "A", 150, 300, 1],
  ["C", "B", 96, 300, 1],
]) {
  const s = dual.start();
  dual.accept(s);
  assert.equal(dual.execute(s), false);
  assert.match(dual.assign(s, "fire", "A"), /热成像/);
  assert.match(dual.assign(s, "road", "C"), /可见光/);
  assert.equal(dual.assign(s, "road", "B"), "");
  assert.match(dual.assign(s, "fire", "B"), /积水/);
  assert.deepEqual(s.plan, { fire: null, road: "B" });
  assert.equal(dual.execute({ ...s, plan: { fire: "B", road: "B" } }), false);
  dual.assign(s, "road", "B");
  dual.assign(s, "fire", fire);
  dual.assign(s, "road", road);
  assert.ok(dual.valid(s));
  assert.ok(dual.execute(s));
  assert.ok(dual.assign(s, "road", "A"));
  assert.deepEqual(s.plan, { fire, road });
  dual.step(s, first - 1);
  assert.equal(s.reports.length, 0);
  dual.step(s, 1000);
  assert.equal(s.stage, "report");
  assert.equal(s.time, first);
  assert.deepEqual(s.reports, [
    { key: "road", id: road, time: first, onTime: true },
  ]);
  assert.deepEqual(dual.position(s, road), dual.jobs.road.point);
  assert.notDeepEqual(dual.position(s, fire), common.fire);
  const frozen = structuredClone(s);
  dual.step(s, 10);
  assert.deepEqual(s, frozen);
  s.stage = "run";
  dual.step(s, last - first - 1);
  assert.equal(s.reports.length, 1);
  dual.step(s, 1);
  assert.equal(s.time, last);
  assert.equal(s.stage, "done");
  assert.equal(s.reports.length, 2);
  assert.equal(s.reports.filter((r) => r.onTime).length, score);
  assert.deepEqual(dual.position(s, fire), common.fire);
  assert.deepEqual(dual.position(s, road), dual.jobs.road.point);
}
console.log(
  "PASS: all legal plans, both payloads, assignment lock, chronological reports, deadline equality",
);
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
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (s) => p.click(s),
      read = (id) => p.innerText("#" + id),
      go = () => click("#go");
    const choose = (key, id) =>
      click('[data-job="' + key + '"] [data-plane="' + id + '"]');
    const get = () => p.evaluate(() => state);
    async function check(stage, width, height) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(450);
      if (process.argv.includes("--shots"))
        await p.screenshot({
          path: path.join(__dirname, "multi-" + stage + ".jpg"),
          quality: 90,
        });
      const issues = await p.evaluate(() => {
        const sel = document.querySelector("dialog[open]")
          ? "dialog[open],dialog[open] button,dialog[open] .guide,dialog[open] a"
          : "header,header button,#coach,#pairs,#desk,#desk button,.fire span,.pin,.home,.lane,.legend";
        const bad = [];
        for (const n of document.querySelectorAll(sel)) {
          if (!n.getClientRects().length) continue;
          const r = n.getBoundingClientRect();
          if (
            n.scrollWidth > n.clientWidth + 2 ||
            n.scrollHeight > n.clientHeight + 2 ||
            r.left < 0 ||
            r.right > innerWidth ||
            r.top < 0 ||
            r.bottom > innerHeight
          )
            bad.push(n.id || n.textContent);
          if (
            n.matches("button,a") &&
            !n.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          )
            bad.push("covered " + n.textContent);
          if (
            n.matches(".fire span,.pin,.home") &&
            (r.bottom >
              document.querySelector("#desk").getBoundingClientRect().top ||
              r.top <
                document.querySelector("header").getBoundingClientRect().bottom)
          )
            bad.push("map occlusion " + n.innerText);
        }
        if (!document.querySelector("dialog[open]")) {
          for (const label of document.querySelectorAll(".fire span")) {
            const a = label.getBoundingClientRect();
            for (const pin of document.querySelectorAll(".pin")) {
              const b = pin.getBoundingClientRect();
              if (
                a.right > b.left &&
                a.left < b.right &&
                a.bottom > b.top &&
                a.top < b.bottom
              )
                bad.push("label hit " + pin.innerText);
            }
          }
        }
        return bad;
      });
      assert.deepEqual(issues, [], stage + " " + JSON.stringify(issues));
    }
    const url = pathToFileURL(path.join(__dirname, "index.html")).href;
    await p.goto(url);
    await p.waitForSelector("#accept:enabled");
    await click("[data-exercise=multi]");
    await check("brief", 1280, 720);
    await click("#params");
    assert.match(await read("parameters"), /双载荷/);
    await click("#assumptions button");
    await click("#accept");
    assert.equal(await read("phase"), "任务分配");
    assert.match(await p.innerText(".timing div:first-child"), /^时间\s+00:00$/);
    assert.equal(await p.innerText(".pairHead span:first-child"), "任务");
    for (const [key, text] of [
      ["fire", "热成像　截止 04:00"],
      ["road", "可见光　截止 02:30"],
    ]) {
      const title = p.locator(`[data-job=${key}] .jobTitle`);
      assert.equal(await title.locator("span").innerText(), text);
      assert.ok(await title.evaluate((n) => {
        const css = getComputedStyle(n);
        return css.borderLeft === css.borderRight &&
          n.querySelector("span").getClientRects().length === 1 &&
          n.querySelector("span").offsetHeight < parseFloat(css.lineHeight) * 1.5;
      }));
    }
    assert.ok(await p.isDisabled("#go"));
    await choose("fire", "A");
    assert.match(await read("message"), /热成像/);
    await choose("road", "B");
    await choose("fire", "B");
    assert.match(await read("message"), /已分配给积水/);
    assert.ok(await p.isDisabled("#go"));
    await choose("road", "B");
    await choose("fire", "B");
    await click('.pin[aria-label="选择 A 机"]');
    assert.deepEqual((await get()).plan, { fire: "B", road: "A" });
    assert.equal(await p.locator("[data-kind=preview]").count(), 2);
    await choose("road", "B");
    assert.match(await read("message"), /已分配给火情/);
    assert.equal(await read("go"), "返回原方案");
    await go();
    assert.equal((await get()).stage, "pick");
    assert.deepEqual((await get()).plan, { fire: "B", road: "A" });
    await check("compact", 1024, 640);
    assert.equal((await get()).time, 0);
    await check("plan", 1440, 900);
    await p.selectOption("#rate", "12");
    await go();
    assert.equal(await p.locator("[data-kind=active]").count(), 2);
    await click("#help");
    const help = await get();
    await p.waitForTimeout(300);
    assert.deepEqual(await get(), help);
    await click("#accept");
    await p.waitForFunction(() => state.stage === "report", null, {
      timeout: 22000,
    });
    assert.equal((await get()).time, 150);
    assert.match(await read("watch"), /已按时回传/);
    assert.equal(await p.locator(".delivered").count(), 1);
    await check("first", 1366, 768);
    await go();
    await p.waitForSelector("#review[open]");
    assert.match(await read("result"), /2 \/ 2/);
    assert.match(
      await read("events"),
      /02:30[\s\S]*准时[\s\S]*03:00[\s\S]*提前 01:00/,
    );
    await check("pass", 1440, 900);
    await click("#retry");
    assert.equal((await get()).time, 0);
    assert.equal((await get()).reports.length, 0);
    assert.ok(await p.isDisabled("#go"));
    assert.equal(await p.locator("[data-kind=active]").count(), 0);
    await choose("fire", "C");
    await choose("road", "B");
    await go();
    await go();
    assert.equal((await get()).time, 96);
    await go();
    await p.evaluate(() => advance(150));
    assert.match(await read("watch"), /已超时/);
    await go();
    assert.match(await read("result"), /1 \/ 2/);
    assert.match(await read("events"), /01:36[\s\S]*05:00[\s\S]*超时 01:00/);
    await check("partial", 1280, 720);
    await click("#review [data-close]");
    await go();
    await click("#retry");
    await choose("fire", "C");
    await choose("road", "A");
    await go();
    await go();
    await go();
    await go();
    assert.match(await read("impact"), /继续巡检/);
    await click("#restart");
    await click("#accept");
    await choose("fire", "B");
    await choose("road", "A");
    await go();
    await click("#reset");
    assert.deepEqual(await get(), dual.start());
    await click("[data-exercise=standard]");
    await click("#accept");
    assert.ok(await p.isVisible("#comparison"));
    assert.ok(await p.isHidden("#pairs"));
    assert.ok(await p.isHidden(".water"));
    await click("#reset");
    await p.goto(url + "?exercise=multi");
    await p.waitForSelector("#accept:enabled");
    assert.equal((await get()).exercise, "multi");
    await click("#accept");
    await check("empty", 1920, 1080);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: offline Edge, plan, conflict, execution, feedback, retry, reset, old exercise and direct entry",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
