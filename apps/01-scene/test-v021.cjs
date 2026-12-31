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
      console.error(e);
      errors.push(e.message);
    });
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
    });
    const key = (k) => p.keyboard.press(k),
      click = (id) => p.click("#" + id),
      wait = (s) => p.waitForFunction(s, null, { timeout: 5000 }),
      val = (s) => p.evaluate(s);
    const shot = async (name) => {
      if (!process.argv[2])
        await p.screenshot({
          path: "review/v021-" + name + ".jpg",
          quality: 94,
        });
    };
    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await p.waitForFunction(
      "city.ready&&!city.pending&&aircraft.exterior.model",
    );
    const caps = await val(
      "cabin.caps.map(({cap})=>{const q=cap.getWorldPosition(new T.Vector3()).project(cabin.eye);return [cap.userData.code,(1+q.x)*innerWidth/2,(1-q.y)*innerHeight/2]})",
    );
    assert.equal(caps.length, 20);
    const hover = (k) => p.mouse.move(...caps.find((c) => c[0] === k).slice(1));
    const shown = (k) =>
      wait(
        "!$('controlHint').hidden&&$('hintKey').textContent==='" +
          k +
          "'&&$('hintText').textContent.length>4",
      );
    const hidden = () => wait("$('controlHint').hidden");
    await hover("P");
    await p.waitForTimeout(180);
    assert.ok(await val("$('controlHint').hidden"));
    for (const [k] of caps) {
      await hover(k);
      await shown(k);
      if (k === "4") await shot("hint");
    }
    await hover("5");
    await shown("5");
    await p.mouse.down();
    await p.mouse.up();
    await hidden();
    await wait("flightDeck.page==='5'");
    await hover("P");
    await shown("P");
    await hover("K");
    await hidden();
    await shown("K");
    await p.mouse.move(470, 250);
    await hidden();
    await p.mouse.down();
    await hover("K");
    await p.waitForTimeout(620);
    assert.ok(await val("$('controlHint').hidden"));
    await p.mouse.up();
    await key("c");
    // Move in from empty glass after the new view matrix has been rendered.
    await val(
      "new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",
    );
    await p.mouse.move(470, 250);
    await hover("K");
    await shown("K");
    await key("v");
    await hidden();
    await p.hover('[data-key="G"]');
    await shown("G");
    await p.hover('[data-gear="2"]');
    await shown("3");
    await p.hover("#home");
    await shown("R");
    await p.hover("#fly");
    await shown("N");
    await click("reset");
    console.log("PASS 20 cap hints, timing, drag, view, screen and click");
    const step = (s) =>
      p.evaluate((s) => {
        for (let i = 0; i < s * 60; i++) move(1 / 60);
      }, s);
    const cold = async () => {
      await wait(
        "grounded&&!power&&!flightDeck.alarm&&!flightDeck.lesson.completed&&!flightDeck.lesson.stable&&rpm===0",
      );
      await val('command("P");command("U")');
      await step(2.2);
      await val('for(const k of "YBIKKM")command(k)');
      await step(2);
      assert.ok(await val("motors&&rpm>.95"));
    };
    await val("pos.x+=76;gear=1;look=.38;preview('雾',800,10)");
    await click("academy");
    await click("environment");
    await p.click('[data-for=skyChoice][data-value="雨"]');
    await click("envApply");
    await click("begin");
    await cold();
    await key("t");
    await step(5);
    await key("v");
    await val("orbit=.78");
    const capture =
      await val(`(()=>{for(let i=0;i<600&&!flightDeck.lesson.completed;i++)move(1/60);
window.finishMark=performance.now();
return [flightDeck.lesson.time,pos.toArray(),inside,orbit,$('completion').hidden,center.open,weather,flightDeck.glass.phase]})()`);
    assert.deepEqual(capture.slice(2, 7), [false, 0.78, true, false, "雨"]);
    await p.waitForTimeout(360);
    assert.ok(await val("$('completion').hidden"));
    await wait("!$('completion').hidden");
    assert.ok(await val("performance.now()-finishMark>=930"));
    await shot("complete");
    await key("w");
    await key("Escape");
    await step(60);
    await p.waitForTimeout(1100);
    assert.deepEqual(
      await val(
        "[flightDeck.lesson.time,pos.toArray(),inside,orbit,$('completion').hidden,center.open,weather]",
      ),
      [...capture.slice(0, 4), false, false, "雨"],
    );
    await click("again");
    await cold();
    assert.ok(await val("flightDeck.lesson.kind==='teach'&&weather==='雨'"));
    await key("t");
    await step(12);
    await wait("!$('completion').hidden");
    await click("independent");
    await cold();
    assert.ok(await val("flightDeck.lesson.kind==='practice'&&weather==='雨'"));
    await p.keyboard.down("e");
    await step(4.8);
    await p.keyboard.up("e");
    await step(6);
    await wait("!$('completion').hidden&&$('independent').hidden");
    await shot("practice");
    await click("returnList");
    await wait(
      "center.open&&!flightDeck.lesson&&pos.x===-4954&&gear===1&&look===.38&&weather==='雾'&&+$('time').value===10",
    );
    console.log(
      "PASS delay, held scene, repeat, independent, original snapshot",
    );
    await p.click('[data-mode="exam"]');
    await click("begin");
    // The saved free-flight camera was looking sideways. Wait until the
    // centered cockpit is visible before targeting the physical switch.
    await wait(
      "flightDeck.lesson?.kind==='exam'&&inside&&Math.abs(cabin.eye.quaternion.y)<1e-6",
    );
    await hover("K");
    await shown("K");
    assert.equal(
      await val("$('hintText').textContent"),
      "操作保护盖和动力安全锁。",
    );
    await cold();
    await p.keyboard.down("e");
    await step(4.7);
    await p.keyboard.up("e");
    await step(6);
    await wait("!$('completion').hidden");
    await click("stay");
    await wait(
      "!flightDeck.lesson&&!center.open&&mode==='H'&&Math.abs(pos.y-touch-15)<2",
    );
    await key("3");
    await wait("gear===2");
    assert.deepEqual(errors, []);
    console.log("PASS exam and continue");
  } finally {
    await browser.close();
  }
})();
