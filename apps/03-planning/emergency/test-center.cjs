// Exercise the shared launcher, return paths and compact desktop layout offline.
const assert = require("node:assert/strict");
const { chromium } = require("../../01-scene/node_modules/playwright-core");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const url = pathToFileURL(
  path.resolve(process.env.PLAN03_APP || __dirname, "index.html"),
).href;
const output = process.env.PLAN03_SHOTS;
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({ offline: true });
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const check = require("./check-layout.cjs")(p);
    const click = (s) => p.click(s);
    const go = async (n) => {
      for (let i = 0; i < n; i++) await click("#go");
    };
    const read = (s) => p.innerText(s);
    const sizes = [
      [960, 540],
      [1366, 768],
    ];
    for (const [width, height] of sizes) {
      const snap = async (label, patrol = false) => {
        if (output)
          await p.screenshot({
            path: path.join(output, width + "-" + label + ".jpg"),
            quality: 89,
          });
        if (!patrol) await check(label, width, height);
        const bad = await p.evaluate(() => {
          const root = document.querySelector("dialog[open]") || document;
          return [
            ...root.querySelectorAll(
              "button,a,summary,#goals li,.slotGrid span,.bar,.timing,#message,#preview,#events li,#decisions li,input,select",
            ),
          ]
            .filter(
              (n) => n.getClientRects().length && !n.closest("#list,#tags"),
            )
            .filter((n) => {
              const r = n.getBoundingClientRect();
              return (
                r.left < 0 ||
                r.top < 0 ||
                r.right > innerWidth + 1 ||
                r.bottom > innerHeight + 1 ||
                n.scrollWidth > n.clientWidth + 2 ||
                n.scrollHeight > n.clientHeight + 2
              );
            })
            .map((n) => n.id || n.innerText);
        });
        assert.deepEqual(bad, [], label + " " + JSON.stringify(bad));
      };
      await p.setViewportSize({ width, height });
      await p.goto(url);
      await p.waitForSelector("#accept:enabled");
      await snap("center");
      await click("#back");
      assert.ok(await p.isHidden("#chapter"));
      await click("[data-module=multi]");
      await click("[data-level=exam]");
      await click("#briefVariant");
      await click("[data-module=slots]");
      await click("[data-module=multi]");
      assert.deepEqual(await p.evaluate(() => [state.level, state.variant]), [
        "exam",
        2,
      ]);
      await click("[data-module=single]");
      for (const key of [
        "standard",
        "endurance",
        "multi",
        "recovery",
        "slots",
        "corridor",
      ]) {
        const single = key === "standard" || key === "endurance";
        await click("[data-module=" + (single ? "single" : key) + "]");
        if (single) await click("[data-exercise=" + key + "]");
        else {
          for (const level of ["advanced", "exam", "basic"]) {
            await click("[data-level=" + level + "]");
            assert.equal(await p.evaluate(() => state.level), level);
            await snap(key + "-" + level);
          }
        }
        await click("#instructions");
        await snap(key + "-rules");
        await click("#instructions");
        await click("#accept");
        assert.equal(await p.evaluate(() => state.exercise), key);
        assert.ok(await p.isVisible("#scenario"));
        if (single) {
          await click("[data-unit=C]");
          await snap(key + "-plan");
          await go(2);
          await click("[data-unit=B]");
          await snap(key + "-update");
          await go(2);
        } else if (key === "multi") {
          await click("[data-job=fire] [data-plane=B]");
          await click("[data-job=road] [data-plane=A]");
          await snap(key + "-plan");
          await go(4);
        } else if (key === "recovery") {
          await go(1);
          await click('[data-response="0"]');
          await go(2);
          await click("[data-relief=A]");
          await snap(key + "-plan");
          await go(4);
        } else if (key === "corridor") {
          await click("[data-pass=A]");
          await snap(key + "-plan");
          await go(5);
        } else {
          await click("[data-request=B]");
          assert.deepEqual(
            await p
              .locator("[data-request=B] > span")
              .allInnerTexts()
              .then((a) => a.slice(1)),
            ["0 秒", "30 秒", "01:20", "110 秒"],
          );
          await snap(key + "-plan");
          await go(2);
        }
        await p.waitForSelector("#review[open]");
        await snap(key + "-review");
        if (!single) {
          await click("#decisionLog summary");
          await snap(key + "-detail");
          await click("#review [data-close]");
          await go(1);
          assert.ok(await p.isVisible("#decisions"));
        }
        await click("#restart");
        assert.equal(
          await p.locator("#decisionLog").getAttribute("open"),
          null,
        );
        assert.equal(await p.evaluate(() => state.exercise), key);
        assert.ok(await p.isVisible("#exercises"));
        console.log(width, key, "PASS");
      }
      await click("[data-module=patrol]");
      await click('[data-fleet="10"]');
      await click("#launchPatrol");
      await p.waitForFunction("typeof ready!=='undefined' && ready && n===10");
      assert.equal(
        await p.evaluate(() => fleet().filter((u) => route(u).length).length),
        10,
      );
      await click("#list button");
      await snap("patrol-edit", true);
      await click("#fleet button");
      await click("#start");
      await click("#tips");
      const frozen = await p.evaluate(() => elapsed);
      await p.waitForTimeout(300);
      assert.equal(await p.evaluate(() => elapsed), frozen);
      await click("#manual button");
      await p.waitForFunction("done()===15 && !running");
      await snap("patrol-review", true);
      assert.equal(await read("#progressName"), "巡检复盘");
      await click("#reset");
      await click("#remove");
      await click("#preset");
      assert.equal(await p.evaluate(() => n), 10);
      await click("#centerLink");
      await p.waitForSelector('[data-fleet="10"][aria-pressed=true]');
      await snap("patrol-entry");
      console.log(width, "patrol PASS");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
