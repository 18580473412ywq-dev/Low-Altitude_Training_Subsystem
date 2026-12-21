const { chromium } = require("../01-scene/node_modules/playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1440, height: 810 },
    });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e);
      console.log(e.message);
    });
    await p.goto(require("url").pathToFileURL(__dirname + "/index.html").href);
    const ev = (s) => p.evaluate(s);
    await p.waitForTimeout(3000);
    await p.screenshot({ path: "bay.jpg" });
    console.log(await ev("[ready,n,!!eve.exterior.eve]"));
    assert.ok(await ev("ready&&n===5&&!!eve.exterior.eve"));
    const click = (id) => p.click("#" + id, { timeout: 5000 });
    await p.mouse.click(620, 300);
    assert.equal(await ev("points.length"), 16);
    await p.selectOption("#owner", "F03");
    await p.locator("input").last().fill("380");
    await p.locator("input").last().press("Tab");
    assert.equal(await ev("points.at(-1).v.y"), 380);
    await click("auto");
    assert.ok(await ev("points.at(-1).owner===units[2]"));
    await click("delete");
    await ev('for(let i=0;i<5;i++)ui("add").click();home()');
    const valid =
      "fleet().flatMap(route).length===points.length&&new Set(fleet().flatMap(route)).size===points.length";
    assert.ok(await ev('n===10&&ui("add").disabled&&' + valid));
    await p.waitForTimeout(450);
    assert.ok(
      await ev(
        "fleet().every(u=>{const [x,y]=screen(u.v);return x>0&&x<w&&y>0&&y<h-30})",
      ),
    );
    await click("list button");
    await p.selectOption("#owner", "F10");
    await click("remove");
    assert.ok(await ev("n===9&&!points[0].manual&&" + valid));
    await click("preset");
    await click("start");
    await p.waitForFunction("done()>=5", null, { timeout: 20000 });
    await click("pause");
    const loc = "units.map(u=>u.v.toArray())",
      frozen = await ev(loc);
    await p.waitForTimeout(450);
    assert.deepEqual(await ev(loc), frozen);
    await p.screenshot({ path: "flight.jpg" });
    await click("start");
    await p.waitForFunction("done()===15&&!running");
    await click("reset");
    assert.ok(
      await ev(
        '!locked&&!elapsed&&!done()&&fleet().every(u=>u.v.equals(u.origin))&&ui("remove").disabled',
      ),
    );
    assert.equal(errors.length, 0);
    console.log("PASS");
  } finally {
    await browser.close();
  }
})();
