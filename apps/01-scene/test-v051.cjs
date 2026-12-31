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
        await p.screenshot({ path: "review/v051-" + n + ".jpg", quality: 94 });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    const check = async (s) => assert.ok(await val(s), s);
    const boundary = await p.evaluate(() => {
      const bands = [15, 25, 40].map((limit) =>
        [1, 1.001, 1.04, 1.041, 1.2, 1.201, 1.4, 1.401, 1.6].map((v) =>
          speedBand(v * limit, limit),
        ),
      );
      const run = (v, frames) => {
        const s = speedAccount();
        let fail = "";
        for (let i = 0; i < frames && !fail; i++) fail = s.tick(1 / 60, v, 25);
        return [Math.round(s.loss * 100) / 100, fail || "", s.extra > 0];
      };
      return {
        bands,
        runs: [
          [26, 60],
          [26, 120],
          [30, 60],
          [35, 60],
          [35.1, 59],
          [35.1, 60],
          [40, 1],
          [29, 1500],
        ].map(([v, f]) => run(v, f)),
        grades: [95, 90, 80, 70, 69.99].map(grade05),
        hits: [
          [2, 0],
          [0, 1.5],
          [2, 1.5],
          [6.1, 0],
          [16, 0],
        ].map((v) => hitBand(...v).points),
        km: Object.values(tracks05).map((t) => [t.km, t.legs.length]),
      };
    });
    console.log(boundary);
    for (const b of boundary.bands)
      assert.deepEqual(b, [0, 1, 1, 2, 2, 3, 3, 4, 5]);
    assert.deepEqual(boundary.km, [
      ["3.36", 15],
      ["5.67", 24],
    ]);
    assert.deepEqual(boundary.grades, ["S", "A", "B", "C", "不合格"]);
    assert.deepEqual(boundary.hits, [100, 100, 90, 75, 60]);
    assert.deepEqual(
      boundary.runs.map((a) => a[0]),
      [0, 1, 1, 3, 2.95, 3, 0.05, 25],
    );
    assert.deepEqual(
      boundary.runs.map((a) => !!a[1]),
      [false, false, false, false, false, true, true, true],
    );
    assert.ok(boundary.runs.every((a) => a[2]));
    const pilot = require("./test-pilot.cjs");
    await click("academy");
    await click("routeChoice");
    await click("trackPick [data-line=advanced]");
    await shot("select");
    await click("begin");
    await wait("flightDeck.lesson?.route&&!city.pending");
    await key("j");
    await shot("start");
    console.log(await pilot(p, 24, true));
    await wait("flightDeck.lesson?.teaching===1");
    await shot("lesson");
    const snap =
      "JSON.stringify([pos.toArray(),velocity.toArray(),flightDeck.lesson.time,wind.t,flightDeck.lesson.speed.loss])";
    const frozen = await val(snap);
    await key("3");
    await check("$('continueDrive').disabled");
    await key("2");
    await check("!$('continueDrive').disabled");
    assert.equal(await val(snap), frozen);
    await click("continueDrive");
    await check("flightDeck.lesson.gear===1&&velocity.length()>24");
    await key("v");
    console.log(await pilot(p, 5));
    await shot("towers");
    console.log(await pilot(p, 24, true));
    await wait("flightDeck.lesson?.teaching===2");
    await shot("exit");
    await click("continueDrive");
    await check("flightDeck.lesson.gear===1");
    console.log(await pilot(p, 24));
    await wait("!$('completion').hidden");
    await p.waitForTimeout(400);
    await check(
      "flightDeck.lesson.taught===2&&flightDeck.lesson.perfect===23&&flightDeck.lesson.speed.loss===0&&flightDeck.lesson.grade==='S'",
    );
    await check(
      "flightDeck.lesson.passed[0].points===null&&flightDeck.lesson.best===23&&document.querySelectorAll('#scoreboard tr').length===25",
    );
    await shot("finish");
    await click("scoreboard summary");
    await shot("detail");
    await click("returnList");
    await click("trackPick [data-line=basic]");
    await click("modes [data-mode=exam]");
    await click("begin");
    console.log(await pilot(p, 15));
    await wait("!$('completion').hidden");
    await check(
      "flightDeck.lesson.taught===0&&flightDeck.lesson.score===100&&flightDeck.lesson.perfect===14",
    );
    await click("returnList");
    await click("trackPick [data-line=advanced]");
    await click("modes [data-mode=practice]");
    await click("begin");
    await check(
      "flightDeck.lesson.track.id==='advanced'&&$('list').children.length===24",
    );
    await click("fold");
    await click("gearStrip button:first-child");
    await val("handleKey({code:'KeyW'});for(let i=0;i<120;i++)move(1/60)");
    await check("Math.abs(velocity.length()-12)<.01");
    await key("g");
    await val("for(let i=0;i<60;i++)move(1/60)");
    await check("fine&&velocity.length()<=4.01");
    await key("3");
    await val("for(let i=0;i<1100&&flightDeck.lesson;i++)move(1/60)");
    await wait("center.open");
    await check(
      "$('summary').textContent.includes('极端超速')&&$('summary').textContent.includes('40.0 / 25')&&$('summary').textContent.includes('04 号门')",
    );
    await shot("failed");
    // Exercise a missed scoring gate and a real re-entry with the controls.
    await click("retry");
    const recovery = await p.evaluate(() => {
      const l = flightDeck.lesson;
      selectGear(1);
      function drive(k, t) {
        handleKey({ code: "Key" + k });
        for (let i = 0; i < t * 60 && flightDeck.lesson; i++) move(1 / 60);
        command("H");
        for (let i = 0; i < 110 && flightDeck.lesson; i++) move(1 / 60);
      }
      drive("W", 7);
      drive("E", 3);
      drive("W", 9);
      const miss = [l.index, l.misses];
      drive("S", 3);
      drive("Q", 3.6);
      drive("W", 3);
      return [...miss, l.index, l.passed[1]?.points, l.perfect, l.streak];
    });
    assert.deepEqual(recovery, [1, 1, 2, 80, 0, 0]);
    await click("exitCourse");
    await click("trackPick [data-line=basic]");
    await click("lastTry");
    await check(
      "flightDeck.lesson.track.id==='advanced'&&flightDeck.lesson.speed.loss===0&&flightDeck.lesson.kind==='practice'",
    );
    await click("open");
    await click("weather button:nth-child(2)");
    await click("breeze");
    await click("apply");
    const rainy = await pilot(p, 24);
    console.log("practice", rainy);
    assert.equal(rainy.i, 24);
    assert.equal(rainy.taught, 0);
    await wait("!$('completion').hidden");
    await check(
      "Object.keys(localStorage).filter(k=>k.startsWith('scene.051.')).length===3",
    );
    await click("again");
    await check(
      "weather==='雨'&&wind.speed===4&&flightDeck.lesson.track.id==='advanced'",
    );
    await click("exitCourse");
    await click("modes [data-mode=exam]");
    await click("begin");
    const result = await pilot(p, 24);
    console.log("exam", result);
    assert.equal(result.i, 24);
    assert.equal(result.taught, 0);
    await check(
      "flightDeck.lesson.score>=95&&flightDeck.lesson.speed.over===0",
    );
    await wait("!$('completion').hidden");
    await click("returnList");
    await check(
      "center.open&&!flightDeck.lesson&&pos.x===-5030&&weather==='晴'",
    );
    await p.reload();
    await wait("city.ready");
    await check(
      "Object.keys(localStorage).filter(k=>k.startsWith('scene.051.')).length===4",
    );
    assert.deepEqual(errors, []);
    console.log("PASS 051");
  } finally {
    await browser.close();
  }
})();
