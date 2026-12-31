const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict"),
  path = require("node:path");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      offline: true,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e);
      errors.push(e.message);
    });
    p.on("console", (e) => {
      if (e.type() === "error" || /context lost/i.test(e.text())) {
        console.log(e.text());
        errors.push(e.text());
      }
    });
    const key = (k) => p.keyboard.press(k),
      click = (id) => p.click("#" + id),
      wait = (s) => p.waitForFunction(s, null, { timeout: 15000 }),
      val = (s) => p.evaluate(s);
    const shot = async (n) => {
      await p.waitForTimeout(240);
      if (!process.argv[2])
        await p.screenshot({ path: "review/v022-" + n + ".jpg", quality: 94 });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    await click("academy");
    await shot("center");
    await click("dismiss");
    await val("preview('雨',2400,14)");
    await key("4");
    await key("3");
    await p.keyboard.down("w");
    await key("j");
    await wait("$('cityMap').open&&keys.has('KeyW')&&velocity.length()>10");
    const phase0 = await val("flightDeck.glass.phase"),
      left = await val("$('mapPlane').style.left");
    await wait(
      "velocity.length()>299.99&&$('mapStatus').textContent.includes('300')&&$('speed').textContent==='300'",
    );
    assert.notEqual(await val("$('mapPlane').style.left"), left);
    assert.notEqual(await val("flightDeck.glass.phase"), phase0);
    const pick = () =>
      p.locator("#overview").click({ position: { x: 260, y: 190 } });
    await pick();
    assert.ok(
      await val("!$('mapPin').hidden&&!city.starts.point&&origin.x===-5030"),
    );
    await shot("map");
    await click("mapCancel");
    assert.ok(
      await val(
        "$('mapPin').hidden&&$('mapConfirm').disabled&&!city.starts.point",
      ),
    );
    await pick();
    await key("Escape");
    await wait("!$('cityMap').open&&velocity.length()>299&&!city.starts.point");
    await key("j");
    await p.keyboard.up("w");
    await key("h");
    const distance = await val("pos.distanceTo(origin)");
    await wait("!keys.size&&velocity.length()===0");
    assert.ok((await val("pos.distanceTo(origin)")) >= distance);
    await key("r");
    await wait("mode==='R'&&velocity.length()>15");
    await key("j");
    await wait("!$('cityMap').open&&mode==='R'");
    await key("j");
    await pick();
    await click("mapConfirm");
    await wait(
      "!$('cityMap').open&&pos.equals(origin)&&gear===0&&weather==='雨'&&$('start').value==='point'",
    );
    await val(
      "city.starts.point=[50000,680,1000,0,'test'];spawn();selectGear(2);command('N');for(let i=0;i<300;i++)move(1/60)",
    );
    assert.ok(
      await val("Math.abs(Math.hypot(velocity.x,velocity.z)-300)<.001"),
    );
    await click("academy");
    await click("begin");
    await key("j");
    await key("3");
    assert.ok(
      await val(
        "grounded&&gear===0&&!$('cityMap').open&&$('mapOpen').disabled",
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS 300 manual + cruise, live map, wiper, cancel, brake, R, teleport and course locks",
    );
  } finally {
    await browser.close();
  }
})();
