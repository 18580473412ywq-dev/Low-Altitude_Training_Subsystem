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
        await p.screenshot({ path: "review/v03-" + n + ".jpg", quality: 94 });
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
    await val("preview('雾',900,14);selectGear(2);setView(false)");
    await click("academy");
    await p.click('[data-subject="landing"]');
    await click("environment");
    await p.click('[data-for=skyChoice][data-value="晴"]');
    await click("envApply");
    await shot("center");
    await click("begin");
    const ready =
      "flightDeck.lesson?.landing && !grounded && motors && power && !flightDeck.ack && gear===0 && inside";
    await wait(ready);
    await shot("fault");
    const step = (seconds) =>
      p.evaluate((seconds) => {
        for (let i = 0; i < 60 * seconds && flightDeck.lesson; i++)
          move(1 / 60);
      }, seconds);
    const check = async (s) => assert.ok(await val(s), s);
    const hit = async (k) => {
      await tap(k);
      await check("pressed==='" + k + "'");
    };
    await key("n");
    await key("r");
    await hit("L");
    await check("mode==='H'&&!flightDeck.ack&&flightDeck.lesson.errors===3");
    await click("warning");
    await wait("flightDeck.ack&&flightDeck.highlight==='6'");
    await key("v");
    await p.click('[data-key="N"]');
    await key("j");
    await key("3");
    await check(
      "mode==='H'&&gear===0&&!$('cityMap').open&&flightDeck.lesson.errors===4",
    );
    await key("v");
    await key("t");
    await key("m");
    await key("p");
    await key("l");
    await check(
      "mode==='H'&&power&&motors&&flightDeck.ack&&flightDeck.alarm.includes('失效')",
    );
    await key("6");
    await wait("flightDeck.lesson.identified&&flightDeck.page==='6'");
    await shot("nav");
    await key("7");
    await p.keyboard.down("w");
    await wait("velocity.z<-1");
    await val(
      "for(let i=0;i<700&&flightDeck.lesson.offset()>1.6;i++)move(1/60)",
    );
    await p.keyboard.up("w");
    await step(2);
    await key("g");
    await wait("fine&&flightDeck.highlight==='ALT'");
    await shot("land");
    await p.keyboard.down("q");
    await step(14);
    await p.keyboard.up("q");
    await step(1);
    await check("pos.y<5&&!grounded");
    await p.keyboard.down("e");
    await step(6);
    await p.keyboard.up("e");
    await step(1);
    await check("flightDeck.lesson.goArounds===1&&!grounded");
    await p.keyboard.down("q");
    await step(12);
    await p.keyboard.up("q");
    await check(
      "grounded&&motors&&rpm===1&&!flightDeck.lesson.contact.hard&&pos.y===pads[1].y&&flightDeck.lesson.offset()>0.01",
    );
    await key("v");
    await shot("touch");
    await key("p");
    await check("power&&motors");
    const stop = async () => {
      await key("m");
      await key("p");
      await check("!motors&&rpm>0&&power");
      await step(2.5);
      await key("p");
      await check(
        "grounded&&!power&&flightDeck.lesson.completed&&$('completion').hidden",
      );
      await wait("!$('completion').hidden");
      await check(
        "flightDeck.lesson.score>=0&&flightDeck.lesson.score<=100&&$('scoreboard').querySelectorAll('.points div').length===6",
      );
    };
    await stop();
    await shot("complete");
    await click("again");
    await wait(ready);
    await check("flightDeck.lesson.kind==='teach'&&!flightDeck.lesson.errors");
    console.log(
      "PASS cockpit, keyboard and exterior locks, NAV/LAND, manual approach, go-around, shutdown, score and repeat",
    );
    // Inject repeatable initial states immediately before touchdown to isolate each threshold.
    const fixture = async (r = 0, v = 0, sink = 0.7, ack = true) =>
      p.evaluate(
        ({ r, v, sink, ack }) => {
          if (ack) {
            command("9");
            command("6");
            command("7");
          }
          pos.copy(pads[1]);
          pos.y += 0.004;
          pos.z += r;
          velocity.set(v, -sink, 0);
          move(1 / 60);
        },
        { r, v, sink, ack },
      );
    await fixture(2, 0, 1.5);
    await check("grounded&&flightDeck.lesson.contact.hard");
    await stop();
    await check(
      "$('completedStats').textContent.includes('硬着陆')&&flightDeck.lesson.score<90",
    );
    await click("independent");
    await wait(ready);
    await check(
      "flightDeck.lesson.kind==='practice'&&$('list').children.length===9&&!$('list').hidden",
    );
    await click("fold");
    await check("$('list').hidden");
    await click("fold");
    await fixture(17);
    await check("grounded");
    await stop();
    await check("$('independent').hidden");
    await click("returnList");
    await check(
      "center.open&&weather==='雾'&&gear===2&&pos.equals(origin)&&!inside&&!flightDeck.lesson",
    );
    await p.click('[data-mode="exam"]');
    await click("begin");
    await wait(ready);
    await key("8");
    await check(
      "!flightDeck.lesson.checks().length&&!flightDeck.highlight&&$('fold').hidden&&$('list').hidden&&!$('list').children.length&&$('locate').hidden",
    );
    for (const [r, v, sink, ack, reason] of [
      [17.1, 0, 0.7, true, "边缘"],
      [0, 0, 3, true, "下沉"],
      [0, 2, 0.7, true, "水平"],
      [0, 0, 0.7, false, "程序"],
    ]) {
      await fixture(r, v, sink, ack);
      await check(
        "!flightDeck.lesson&&center.open&&$('summary').textContent.includes('" +
          reason +
          "')&&gear===2",
      );
      if (reason === "边缘") await shot("failed");
      await click("retry");
      await wait(ready);
      await check(
        "flightDeck.lesson.kind==='exam'&&!flightDeck.lesson.contact",
      );
    }
    await val("pads[1].y+=12;pos.y+=12");
    await fixture(1);
    await check("grounded&&pos.y===pads[1].y&&pos.y>14");
    await val("pads[1].y-=12;pos.y-=12");
    await click("exitCourse");
    await check("!flightDeck.lesson&&center.open&&!flightDeck.alarm");
    await click("dismiss");
    await key("n");
    await wait("mode==='N'");
    await key("r");
    await wait("mode==='R'||mode==='H'");
    await click("reset");
    await click("academy");
    await click("begin");
    await wait(ready);
    await fixture();
    await stop();
    await click("stay");
    await check(
      "!flightDeck.lesson&&!power&&grounded&&!flightDeck.alarm&&pos.equals(pads[1])&&$('start').value==='landed'",
    );
    await key("p");
    await key("m");
    await wait("rpm>.95");
    await key("t");
    await wait("mode==='T'&&!grounded");
    await key("j");
    await wait("$('cityMap').open");
    await key("j");
    assert.deepEqual(errors, []);
    console.log(
      "PASS hard, offset, speed and height fixtures, modes, retry, snapshot, stay and automatic recovery",
    );
  } finally {
    await browser.close();
  }
})();
