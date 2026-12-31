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
        await p.screenshot({
          path: "review/v051-baseline-" + n + ".jpg",
          quality: 94,
        });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    const check = async (s) => assert.ok(await val(s), s);
    const geometry = await p.evaluate(() => {
      const v = (x, y, z) => new T.Vector3(x, y, z),
        q = new T.Quaternion(),
        scan = (points, h = 100) => buildingField([{ points, base: 0, h }]),
        wall = scan([
          [-2, 0],
          [2, 0],
          [2, 0.1],
          [-2, 0.1],
        ]),
        skim = scan([
          [5.92, -5],
          [15, -5],
          [15, -2],
          [5.92, -2],
        ]),
        wing = scan([
          [5.7, -0.05],
          [15, -0.05],
          [15, 0.05],
          [5.7, 0.05],
        ]),
        roof = scan([
          [-10, -10],
          [10, -10],
          [10, 10],
          [-10, 10],
        ]),
        a = v(0, 60, 0),
        b = v(0, 60, 30),
        g = tracks05.basic.legs[0],
        before = v(5272, 100, 2243),
        after = v(5272, 100, 2238);
      return [
        wall(b, v(0, 60, -30), q).hit,
        wall(v(0, 103, 30), v(0, 103, -30), q).gap,
        skim(a, a, q).hit,
        wing(a, a, q).hit,
        roof(v(0, 105, 0), v(0, 101, 0), q).hit,
        sweptDistance(8, 8, 9, 9, [
          [0, 0],
          [10, 0],
          [10, 2],
          [2, 2],
          [2, 10],
          [0, 10],
        ]),
        gateCrossing(g, before, after, 0).valid,
        gateCrossing(g, before, after, Math.PI).valid,
        gateCrossing(g, after, before, 0),
        gateCrossing(g, v(5272, 115, 2243), v(5272, 115, 2238), 0).valid,
        gateCrossing(g, v(5291, 100, 2243), v(5291, 100, 2238), 0).valid,
      ];
    });
    console.log("contact and direction", geometry);
    assert.ok(geometry[0] && geometry[1] > 0);
    assert.deepEqual(geometry.slice(2), [
      "右旋翼",
      "右机翼",
      "机身",
      6,
      true,
      false,
      null,
      false,
      false,
    ]);
    await click("academy");
    await click("routeChoice");
    await shot("center");
    await click("begin");
    await wait("flightDeck.lesson?.route&&!city.pending");
    await check(
      "weather==='晴'&&wind.speed===0&&pos.equals(tracks05.basic.staging)&&flightDeck.lesson.time===0",
    );
    await shot("staging");
    await key("v");
    await shot("outside");
    const fly = (until) => require("./test-pilot.cjs")(p, until);
    console.log(await fly(4));
    await shot("towers");
    console.log(await fly(15));
    await wait("!$('completion').hidden");
    await p.waitForTimeout(350);
    await shot("finish");
    await check(
      "flightDeck.lesson.passed.length===15&&flightDeck.lesson.score>=90&&flightDeck.lesson.minGap>20&&$('scoreboard').querySelectorAll('.points div').length===5",
    );
    await click("independent");
    await check(
      "flightDeck.lesson.kind==='practice'&&!$('list').hidden&&$('list').children.length===15",
    );
    await click("fold");
    await click("open");
    await click("weather button:nth-child(2)");
    await click("breeze");
    await p.fill("#wind-fog", "30");
    await click("apply");
    await check(
      "pos.equals(tracks05.basic.staging)&&weather==='雨'&&wind.speed===4&&wind.fog===30",
    );
    await key("3");
    await key("j");
    await key("n");
    await key("9");
    await check(
      "!flightDeck.alarm&&flightDeck.lesson.gear===2&&gear===0&&!$('cityMap').open&&mode==='H'&&flightDeck.lesson.errors===1",
    );
    await click("open");
    await val(
      "handleKey({code:'KeyW'});for(let i=0;i<360;i++)move(1/60);command('H')",
    );
    await wait("flightDeck.lesson.started&&$('open').disabled&&!panel.open");
    await key("Space");
    const time = await val("flightDeck.lesson.time");
    await p.waitForTimeout(220);
    assert.equal(await val("flightDeck.lesson.time"), time);
    await key("Space");
    await check(
      "weather==='雨'&&wind.speed===4&&wind.fog===30&&flightDeck.lesson.index===1",
    );
    await shot("rain");
    await click("exitCourse");
    await check(
      "!flightDeck.lesson&&weather==='晴'&&pos.x===-5030&&wind.speed===0",
    );
    await click("lastTry");
    await check(
      "flightDeck.lesson.time===0&&weather==='雨'&&wind.fog===30&&wind.speed===4",
    );
    console.log("wind and rain", await fly(15));
    await wait("!$('completion').hidden");
    await check(
      "flightDeck.lesson.passed.length===15&&$('independent').hidden&&weather==='雨'&&wind.fog===30",
    );
    await click("returnList");
    await check("center.open&&pos.x===-5030&&wind.speed===0&&weather==='晴'");
    await click("modes [data-mode=exam]");
    await click("begin");
    await check(
      "$('locate').hidden&&$('fold').hidden&&flightDeck.lesson.checks().length===0&&wind.assist===0",
    );
    await key("v");
    // Fly through two gates, brake alongside a real building, and move left into it.
    const impact = await p.evaluate(() => {
      const l = flightDeck.lesson;
      const drive = (key, seconds) => {
        if (key) handleKey({ code: "Key" + key });
        else command("H");
        for (
          let i = 0;
          i < seconds * 60 && !l.crash && flightDeck.lesson;
          i++
        ) {
          move(1 / 60);
          if (flightDeck.alarm.includes("建筑")) alerted = true;
        }
      };
      let alerted = false;
      selectGear(1);
      drive("W", 26);
      drive("", 2.3);
      drive("Z", 9);
      return [
        alerted,
        l.crash,
        l.index,
        motors,
        flightDeck.fc,
        flightDeck.alarm,
        pos.toArray(),
      ];
    });
    console.log("real impact", impact);
    assert.ok(
      impact[0] &&
        impact[1] &&
        impact[2] === 2 &&
        !impact[3] &&
        !impact[4] &&
        impact[5].includes("动力故障"),
    );
    await shot("impact");
    await wait("center.open&&!flightDeck.lesson");
    await check(
      "$('result').classList.contains('failed')&&$('summary').textContent.includes('碰撞')&&$('summary').textContent.includes('X ')&&motors&&flightDeck.fc&&pos.x===-5030",
    );
    await shot("retry");
    await click("retry");
    await val(
      "handleKey({code:'KeyE'});handleKey({code:'KeyW'});for(let i=0;i<600&&flightDeck.lesson;i++)move(1/60)",
    );
    await check(
      "center.open&&$('summary').textContent.includes('偏离')&&!flightDeck.lesson",
    );
    await click("retry");
    await check(
      "flightDeck.lesson.kind==='exam'&&!flightDeck.lesson.crash&&motors&&pos.equals(tracks05.basic.staging)&&!flightDeck.alarm",
    );
    // Cross above start, return, then pass the same gate twice. Only the first valid pass counts.
    const attempts = await p.evaluate(() => {
      const l = flightDeck.lesson;
      function drive(k, t) {
        keys.clear();
        handleKey({ code: "Key" + k });
        for (let i = 0; i < t * 60 && flightDeck.lesson; i++) move(1 / 60);
        command("H");
        for (let i = 0; i < 135 && flightDeck.lesson; i++) move(1 / 60);
      }
      selectGear(1);
      drive("E", 3);
      drive("W", 5.3);
      const list = [l.misses, l.index, l.time];
      drive("S", 2);
      drive("Q", 3);
      drive("W", 2);
      list.push(l.index);
      drive("S", 2);
      drive("W", 2);
      list.push(l.index);
      return list;
    });
    console.log("miss and recross", attempts);
    assert.deepEqual(attempts, [1, 0, 0, 1, 1]);
    console.log(await fly(15));
    await wait("!$('completion').hidden");
    await click("stay");
    await check(
      "!flightDeck.lesson&&$('start').value==='routeEnd'&&origin.equals(pos)&&!$('open').disabled&&$('gateGuide').hidden",
    );
    console.log("PASS V0.5");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
