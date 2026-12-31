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
        await p.screenshot({ path: "review/v04-" + n + ".jpg", quality: 94 });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    const check = async (s) => assert.ok(await val(s), s);
    const step = async (s) => val("for(let i=0;i<" + s + "*60;i++)move(1/60)");
    await click("open");
    await click("breeze");
    await click("weather button:nth-child(2)");
    await p.fill("#vis", "2400");
    await p.fill("#wind-fog", "50");
    await check(
      "wind.fog===50&&precipitation.visible&&$('conditions').textContent.includes('1200')",
    );
    await p.fill("#wind-drag", "20");
    await p.fill("#wind-assist", "0");
    await wait("wind.speed===4&&weather==='雨'&&pos.x>origin.x+.2");
    await shot("weather");
    await click("cancel");
    await check(
      "weather==='晴'&&wind.fog===0&&wind.speed===0&&wind.drag===8&&wind.assist===50&&pos.x>origin.x",
    );
    const speeds = await p.evaluate(() => {
      function sample(
        direction,
        speed,
        assist = 0,
        rain = false,
        manual = true,
      ) {
        spawn();
        yaw = 0;
        weather = rain ? "雨" : "晴";
        wind.set({ direction, speed, assist, drag: 20, gust: 0 });
        if (manual) {
          keys.add("KeyW");
          mode = "manual";
        }
        for (let i = 0; i < 240; i++) move(1 / 60);
        return [velocity.x, -velocity.z];
      }
      return [
        sample(0, 10),
        sample(180, 10),
        sample(270, 10),
        sample(0, 0, 0, true),
        sample(270, 10, 0, false, false),
        sample(270, 10, 50, false, false),
        sample(270, 10, 100, false, false),
      ];
    });
    console.log("wind measurements", speeds);
    assert.ok(
      Math.abs(speeds[0][1] - 30.4) < 0.001 &&
        Math.abs(speeds[1][1] - 33.6) < 0.001 &&
        speeds[2][0] > 1.59 &&
        Math.abs(speeds[3][1] - 25.6) < 0.001,
    );
    assert.ok(
      speeds[4][0] > 1.59 && speeds[5][0] === 0.8 && speeds[6][0] === 0,
    );
    await click("reset");
    await click("academy");
    const subject = (k) => p.click('[data-subject="' + k + '"]'),
      kind = (k) => p.click('[data-mode="' + k + '"]');
    await subject("wind");
    await click("environment");
    await p.selectOption("#profile", "custom");
    await click("envApply");
    await check("$('begin').disabled");
    await click("environment");
    await p.selectOption("#profile", "west");
    await click("envApply");
    await shot("center");
    await click("begin");
    await wait("flightDeck.lesson?.hover&&!flightDeck.lesson.started");
    await check("wind.assist===50&&wind.speed===4&&$('open').disabled");
    for (const k of ["3", "j", "n", "t", "r", "m", "l"]) await key(k);
    await check(
      "gear===0&&mode==='H'&&motors&&!$('cityMap').open&&!flightDeck.lesson.started",
    );
    await key("v");
    await wait("$('notice').hidden");
    await shot("exterior");
    await key("v");
    await p.keyboard.down("w");
    await wait("flightDeck.lesson.started");
    await p.keyboard.up("w");
    await val("level();pos.copy(pads[0]);pos.y+=15");
    await step(2);
    await wait("$('notice').hidden");
    await shot("hover");
    await check("flightDeck.lesson.stable>0&&pos.x>pads[0].x");
    await val("pos.z+=4;move(1/60)");
    await check("flightDeck.lesson.stable===0&&flightDeck.lesson.breaks>0");
    await step(70);
    await check(
      "!flightDeck.lesson&&center.open&&$('summary').textContent.includes('20 m')&&wind.speed===0",
    );
    await click("retry");
    await check(
      "!flightDeck.lesson.started&&wind.assist===50&&!flightDeck.lesson.breaks",
    );
    // Closed-loop keyboard pulses use only controls and position, with no state teleportation.
    const fly = () =>
      p.evaluate(() => {
        const l = flightDeck.lesson;
        for (let i = 0; i < 7200 && !l.completed && flightDeck.lesson; i++) {
          if (i % 10 === 0) {
            const x = pos.x - pads[0].x,
              z = pos.z - pads[0].z,
              y = pos.y - pads[0].y - 15;
            for (const [error, neg, positive] of [
              [x, "Z", "X"],
              [z, "W", "S"],
              [y, "Q", "E"],
            ]) {
              for (const [k, on] of [
                [neg, error > 0.45],
                [positive, error < -0.45],
              ]) {
                const code = "Key" + k;
                if (keys.has(code) !== on)
                  window.dispatchEvent(
                    new KeyboardEvent(on ? "keydown" : "keyup", { code }),
                  );
              }
            }
          }
          move(1 / 60);
        }
        return [l.completed, l.score, l.stable, l.time, l.maxWind, l.breaks];
      });
    const success = async () => {
      const r = await fly();
      console.log("course", r);
      assert.ok(r[0] && r[1] > 0 && r[1] <= 100 && r[2] === 10);
      await wait("!$('completion').hidden");
      await check(
        "$('station').hidden&&$('scoreboard').querySelectorAll('.points div').length===5",
      );
    };
    await success();
    await shot("complete");
    await click("independent");
    await check(
      "!$('list').hidden&&flightDeck.lesson.kind==='practice'&&wind.assist===50",
    );
    await click("fold");
    await check("$('list').hidden");
    await success();
    await click("returnList");
    await check(
      "center.open&&!flightDeck.lesson&&pos.equals(origin)&&wind.speed===0",
    );
    await subject("hover");
    await click("begin");
    await check("wind.speed===0&&wind.gust===0");
    await success();
    await click("returnList");
    await subject("wind");
    await kind("exam");
    await click("environment");
    await p.selectOption("#profile", "diagonal");
    await click("envApply");
    await check("$('support').disabled");
    await click("begin");
    await check(
      "wind.assist===0&&wind.direction===135&&!flightDeck.lesson.checks().length&&$('fold').hidden&&!flightDeck.highlight",
    );
    await success();
    await click("stay");
    await check(
      "!flightDeck.lesson&&wind.direction===135&&!$('open').disabled",
    );
    await click("open");
    await p.fill("#wind-speed", "5");
    await p.fill("#wind-direction", "40");
    await click("apply");
    await click("academy");
    await click("environment");
    await p.selectOption("#profile", "custom");
    await click("envApply");
    await click("begin");
    await check("wind.speed===5&&wind.direction===40&&wind.assist===0");
    await val(
      "keys.add('KeyE');move(1/60);keys.clear();flightDeck.lesson.time=120;move(1/60)",
    );
    await check(
      "center.open&&$('summary').textContent.includes('120')&&wind.speed===5",
    );
    await click("retry");
    await val("keys.add('KeyQ')");
    await step(5);
    await check(
      "center.open&&$('summary').textContent.includes('离坪高度')&&!flightDeck.lesson",
    );
    await click("retry");
    await click("exitCourse");
    await check("!flightDeck.lesson&&wind.direction===40&&wind.speed===5");
    assert.deepEqual(errors, []);
    console.log(
      "PASS wind, gust, drag, assistance, both courses, locks, breaks, bounds, timeout, retry, scores, snapshots",
    );
  } finally {
    await browser.close();
  }
})();
