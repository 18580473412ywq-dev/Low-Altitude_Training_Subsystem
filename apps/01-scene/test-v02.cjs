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
        await p.screenshot({ path: "review/v02-" + n + ".jpg", quality: 94 });
    };
    const tap = async (code) => {
      const [x, y] = await p.evaluate((code) => {
        const q = cabin.caps
          .find((i) => i.cap.userData.code === code)
          .cap.getWorldPosition(new T.Vector3())
          .project(cabin.eye);
        return [((1 + q.x) * innerWidth) / 2, ((1 - q.y) * innerHeight) / 2];
      }, code);
      await p.mouse.click(x, y);
    };
    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending&&aircraft.exterior.model");
    await p.keyboard.down("w");
    await wait("velocity.length()>8");
    await click("academy");
    const distance = await val("pos.distanceTo(origin)");
    await wait("center.open&&pos.distanceTo(origin)>" + (distance + 4));
    await shot("center");
    await click("open");
    await click("weather button:nth-child(2)");
    await wait("weather==='雨'&&velocity.length()>15");
    const before = await val("pos.distanceTo(origin)");
    await p.fill("#time", "21");
    await wait("pos.distanceTo(origin)>" + (before + 4));
    await click("cancel");
    await wait("weather==='晴'&&+$('time').value===14&&keys.has('KeyW')");
    await p.keyboard.up("w");
    await wait("velocity.length()===0&&!keys.size");
    await p.keyboard.down("w");
    await wait("keys.size>0");
    await val("window.dispatchEvent(new Event('blur'))");
    await wait("!keys.size");
    await p.keyboard.up("w");
    await click("reset");
    console.log("PASS live panels");
    await tap("5");
    await wait("flightDeck.page==='5'");
    await shot("sys");
    await key("7");
    await wait("flightDeck.page==='7'");
    await shot("land");
    await key("8");
    await wait("flightDeck.page==='8'");
    await key("6");
    await key("m");
    await wait("motors&&flightDeck.alarm");
    await key("9");
    await wait("flightDeck.ack&&!!flightDeck.alarm");
    await click("reset");
    await val("pitch=rad(-34)");
    for (const k of ["e", "x", "w"]) await p.keyboard.down(k);
    await wait(
      "cabin.sticks[0].position.y>-.85&&cabin.sticks[1].rotation.x<0&&cabin.sticks[1].rotation.z<0",
    );
    await shot("handles");
    for (const k of ["e", "x", "w"]) await p.keyboard.up(k);
    await click("reset");
    console.log("PASS deck");
    await val('preview("雨",2400,14)');
    await wait("flightDeck.glass.count>1400");
    await shot("rain");
    await tap("4");
    await wait("flightDeck.wipe&&flightDeck.glass.cleared>360");
    await shot("wipe");
    await key("4");
    await wait("!flightDeck.glass.phase");
    const count = await val("flightDeck.glass.count");
    await wait(
      "flightDeck.glass.count>" + count + "||flightDeck.glass.count===2050",
    );
    await val("look=rad(-52)");
    await shot("side");
    await key("v");
    await shot("exterior");
    await key("v");
    await key("c");
    for (const [type, vis, t, file] of [
      ["雪", 1800, 14, "snow"],
      ["雾", 900, 14, "fog"],
      ["晴", 6000, 21, "night"],
    ]) {
      await p.evaluate(([a, b, c]) => preview(a, b, c), [type, vis, t]);
      await shot(file);
    }
    await click("reset");
    console.log("PASS glass");
    const step = (s) =>
      p.evaluate((s) => {
        for (let i = 0; i < s * 60 && flightDeck.lesson; i++) move(1 / 60);
      }, s);
    const start = async (kind) => {
      if (!(await val("center.open"))) await click("academy");
      await p.click('[data-mode="' + kind + '"]');
      await click("begin");
      await wait("flightDeck.lesson&&grounded&&!power&&!motors&&!rpm");
    };
    const cold = async (useMouse) => {
      const press = useMouse ? tap : key;
      await press("P");
      await wait("power&&!flightDeck.av");
      await press("U");
      await wait("flightDeck.av");
      await step(2.2);
      await press("Y");
      await wait("flightDeck.checked");
      await press("B");
      await press("I");
      await press("K");
      await wait("flightDeck.cover&&!flightDeck.armed");
      if (useMouse) await shot("unlock");
      await press("K");
      await wait("flightDeck.armed&&!flightDeck.cover");
      await press("M");
      await step(2);
      await wait("rpm>.95");
    };
    await start("teach");
    await shot("cold");
    await key("m");
    await wait("!!flightDeck.alarm&&!motors");
    await click("fold");
    await click("locate");
    await cold(true);
    await key("t");
    await wait("mode==='T'");
    await step(4.5);
    await shot("hover");
    await step(8);
    await wait(
      "!$('completion').hidden&&flightDeck.lesson.completed&&!center.open",
    );
    assert.ok(
      await val(
        "flightDeck.lesson.score>0&&flightDeck.lesson.score<100&&$('scoreboard').querySelectorAll('.points div').length===5",
      ),
    );
    await click("returnList");
    console.log("PASS teaching");
    await start("practice");
    await click("fold");
    await wait("$('list').hidden");
    await click("fold");
    await wait("!$('list').hidden");
    await cold(false);
    await key("t");
    await key("3");
    await key("n");
    await wait("grounded&&gear===0&&mode==='H'");
    await p.keyboard.down("e");
    await step(4.7);
    await p.keyboard.up("e");
    await step(6);
    await wait("!$('completion').hidden&&$('independent').hidden");
    await click("returnList");
    console.log("PASS manual");
    await start("exam");
    await key("m");
    await key("8");
    await wait(
      "!flightDeck.lesson.checks().length&&!flightDeck.highlight&&$('list').hidden&&$('fold').hidden",
    );
    await cold(false);
    await key("8");
    await shot("exam");
    await key("t");
    assert.ok(await val("grounded"));
    await key("j");
    await key("l");
    await key("r");
    assert.ok(
      await val("grounded&&!$('cityMap').open&&!$('list').children.length"),
    );
    await p.keyboard.down("e");
    await step(4.7);
    await p.keyboard.up("e");
    await step(7);
    await wait("!$('completion').hidden&&flightDeck.lesson.completed");
    await click("returnList");
    console.log("PASS exam locks");

    await click("dismiss");
    await key("v");
    await key("2");
    await key("7");
    await val("preview('雾',800,16);orbit=.61;pos.x+=37;yaw=.55");
    await click("academy");
    await click("environment");
    await p.click('[data-for=skyChoice][data-value="雨"]');
    await click("envApply");
    await start("practice");
    await wait("weather==='雨'&&inside");
    await cold(false);
    await p.keyboard.down("e");
    await step(4.8);
    await p.keyboard.up("e");
    await step(2);
    assert.ok(await val("flightDeck.lesson.stable>0"));
    await p.keyboard.down("x");
    await step(2);
    assert.ok(await val("flightDeck.lesson.stable===0"));
    await step(6);
    await p.keyboard.up("x");
    await wait(
      "center.open&&$('outcome').textContent.includes('未通过')&&$('completion').hidden",
    );
    const restored =
      "!inside&&gear===1&&pos.x===-4993&&yaw===.55&&orbit===.61&&weather==='雾'&&flightDeck.page==='7'&&+$('vis').value===800";
    assert.ok(await val(restored));
    await shot("failed");
    await click("retry");
    await wait(
      "!power&&rpm===0&&grounded&&!keys.size&&!flightDeck.alarm&&!flightDeck.lesson.stable&&flightDeck.lesson.time<2&&weather==='雨'",
    );
    await click("exitCourse");
    await wait(restored);
    await click("lastTry");
    await cold(false);
    await p.keyboard.down("e");
    await step(4.8);
    await p.keyboard.up("e");
    await step(7);
    await wait("!$('completion').hidden&&flightDeck.lesson.completed");
    await shot("result");
    await click("stay");
    await wait(
      "!flightDeck.lesson&&inside&&weather==='雨'&&Math.abs(pos.y-touch-15)<=2&&velocity.length()===0",
    );
    await key("3");
    await wait("gear===2");
    console.log("PASS failure, restore, retry, continue");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
