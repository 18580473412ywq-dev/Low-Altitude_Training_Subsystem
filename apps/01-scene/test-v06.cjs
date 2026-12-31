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
        await p.screenshot({ path: "review/v06-" + n + ".jpg", quality: 94 });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    const check = async (s) => assert.ok(await val(s), s);

    await wait("aircraft.exterior.model");
    await val(`
globalThis.runFor=(s)=>{for(let i=0;i<60*s;i++)move(1/60)};
globalThis.pressFor=(k,s)=>{handleKey({code:'Key'+k});runFor(s);keys.clear();runFor(1.4)};
globalThis.coldStart=()=>{command("P");command("U");runFor(2.3);for(const k of "YBIKKM")command(k);runFor(2)};
globalThis.homePosition=pos.clone();
globalThis.identify=()=>{for(const k of "967")command(k)};
`);
    const done = async () => {
      const info = await val(
        "[flightDeck.lesson?.completed,$('summary').textContent,flightDeck.lesson?.time,flightDeck.lesson?.currentLabel?.(),pos.toArray()]",
      );
      assert.ok(info[0], JSON.stringify(info));
      await wait("!$('completion').hidden");
    };
    const select = async (k, v) => p.click("[data-" + k + '="' + v + '"]');
    const ready = async () => wait("flightDeck.lesson&&!city.pending");
    await click("academy");
    for (const i of [2, 3, 4]) {
      const id = "H0" + (i + 1),
        mode = ["teach", "practice", "exam"][i - 2];
      await select("subject", "takeoff");
      await select("site", i);
      await select("mode", mode);
      await click("environment");
      await p.click('[data-for=skyChoice][data-value="晴"]');
      await click("envApply");
      await check("$('objective').textContent.includes('" + id + "')");
      await click("begin");
      await ready();
      await check(
        "!power&&grounded&&pos.equals(pads[" + i + "])&&nearest().index===" + i,
      );
      await val("coldStart()");
      await check("motors&&rpm>.95");
      if (i === 2) await val('command("T");runFor(14)');
      else await val('pressFor("E",5);runFor(6)');
      await done();
      await check(
        "Math.abs(pos.y-flightDeck.lesson.pad.y-15)<.1&&!$('crossTrain').hidden",
      );
      await click("crossTrain");
      await ready();
      await check(
        "flightDeck.lesson.kind==='" +
          mode +
          "'&&flightDeck.lesson.site.id==='" +
          id +
          "'&&flightDeck.lesson.landing&&flightDeck.lesson.offset()===54",
      );
      await val('command("L");identify()');
      await check(
        "mode==='H'&&flightDeck.page==='7'&&flightDeck.lesson.landSeen",
      );
      if (i === 4) await shot("approach");
      await val('pressFor("W",8)');
      await key("v");
      await val("messageEnd=0");
      await shot(["", "", "roof", "sea", "ship"][i]);
      await key("v");
      await val('pressFor("W",10);command("G")');
      await check("flightDeck.lesson.offset()<.1&&fine");
      if (i === 4) {
        await val('pressFor("Q",9);pressFor("E",6)');
        await check("flightDeck.lesson.goArounds===1");
        await shot("land");
      }
      await val('pressFor("Q",19)');
      await check(
        "grounded&&pos.y===flightDeck.lesson.pad.y&&!flightDeck.lesson.contact.hard",
      );
      await val('command("M");runFor(2.5);command("P")');
      await done();
      await check("!power&&!motors&&flightDeck.lesson.score>0");
      if (i === 4) await shot("finish");
      console.log(
        "PASS",
        id,
        mode,
        await val("[flightDeck.lesson.contact,flightDeck.lesson.score]"),
      );
      if (i === 2) {
        await click("crossTrain");
        await check(
          "grounded&&!power&&!flightDeck.lesson.landing&&flightDeck.lesson.site.id==='H03'",
        );
        await val('coldStart();command("T");runFor(14)');
        await done();
        await click("independent");
        await check("flightDeck.lesson.kind==='practice'&&pos.equals(pads[2])");
        await click("exitCourse");
        await check("pos.equals(homePosition)&&center.open");
      } else if (i === 3) {
        await click("returnList");
        await check(
          "pos.equals(homePosition)&&center.open&&siteChoice===3&&subject==='landing'",
        );
      } else {
        await click("stay");
        await check("grounded&&nearest().index===4&&!flightDeck.lesson");
        await val('command("P");command("M");runFor(2);command("T");runFor(7)');
        await check("!grounded&&Math.abs(pos.y-pads[4].y-12)<.1");
        await val('command("L");runFor(10)');
        await check("grounded&&pos.equals(pads[4])");
        await click("reset");
        await click("academy");
      }
    }
    await select("subject", "landing");
    await select("mode", "teach");
    for (let i = 2; i <= 4; i++) {
      await select("site", i);
      if (i === 2) await shot("menu");
      await click("begin");
      await val(
        "identify();globalThis.constSite=flightDeck.lesson.site;pos.copy(constSite.pad);pos.y+=.006;pos.x+=constSite.safe+.02;velocity.y=-.7;move(1/60)",
      );
      await check(
        "!flightDeck.lesson&&$('summary').textContent.includes('边缘')",
      );
      await click("backToCourses");
      await select("site", 0);
      await click("lastTry");
      await check("flightDeck.lesson.pad===pads[" + i + "]");
      await val(
        "identify();pos.copy(constSite.pad);pos.y+=.006;pos.x+=constSite.safe;velocity.y=-.7;move(1/60)",
      );
      await check("grounded&&!flightDeck.lesson.contact.hard");
      await click("exitCourse");
    }
    console.log("PASS edge thresholds, retry, free flight and snapshot");
    await select("site", 4);
    await click("begin");
    await val('pressFor("W",27)');
    await check(
      "!flightDeck.lesson&&$('summary').textContent.includes('船桥')",
    );
    await click("backToCourses");
    await select("site", 3);
    await click("begin");
    await val("pos.copy(pads[3]);pos.x+=20;pos.y+=5;move(1/60)");
    await check(
      "!flightDeck.lesson&&$('summary').textContent.includes('平台设备')",
    );
    await click("backToCourses");
    await select("subject", "takeoff");
    await select("site", 4);
    await click("begin");
    await val(
      'coldStart();command("E");runFor(.4);keys.clear();pressFor("X",2)',
    );
    await check(
      "!flightDeck.lesson&&$('summary').textContent.includes('低空偏移')",
    );
    await click("backToCourses");
    await select("site", 3);
    await click("environment");
    await p.click('[data-for=skyChoice][data-value="雨"]');
    await click("envApply");
    await click("environment");
    await p.click('[data-for=siteWind][data-value="west"]');
    await click("envApply");
    await click("begin");
    await check("wind.speed===4&&weather==='雨'&&wind.assist===80");
    await val('coldStart();command("4");command("T");runFor(3)');
    await shot("rain");
    await val("runFor(11)");

    await done();
    await click("crossTrain");
    await val(
      'identify();command("4");pressFor("W",18/(1-wind.drag/100));command("G");pressFor("Q",19)',
    );
    await check(
      "grounded&&flightDeck.lesson.contact.r>1&&flightDeck.lesson.contact.r<7&&flightDeck.glass",
    );
    await val('command("M");runFor(2.3);command("P")');
    await done();
    await click("returnList");
    await check("weather==='晴'&&wind.speed===0");
    await select("subject", "route");
    await check("$('sitePicker').hidden&&$('siteWeather').hidden");
    console.log("PASS hazards, drift, wind + rain, field restore");
    // Complete every site/mode pair through the regular controls.
    await select("subject", "takeoff");
    await click("environment");
    await p.click('[data-for=skyChoice][data-value="晴"]');
    await click("envApply");
    for (let i = 2; i <= 4; i++)
      for (const kind of ["teach", "practice", "exam"]) {
        await val(`document.querySelector('[data-subject="takeoff"]').click();
      document.querySelector('[data-site="${i}"]').click();
      document.querySelector('[data-mode="${kind}"]').click();
      $("siteWind").value="calm";$("begin").click();
      coldStart();pressFor("E",5);runFor(6)`);
        await done();
        await check(
          "flightDeck.lesson.site===sites[" +
            i +
            "] && flightDeck.lesson.kind==='" +
            kind +
            "'",
        );
        await val(
          '$("crossTrain").click();identify();pressFor("W",18);command("G");pressFor("Q",13);command("M");runFor(2.2);command("P")',
        );
        await done();
        await check(
          "flightDeck.lesson.landing&&flightDeck.lesson.site===sites[" +
            i +
            "]&&flightDeck.lesson.score===100",
        );
        await val(
          '$("stay").click();command("P");command("M");runFor(2.2);command("T");runFor(7)',
        );
        await check("!grounded&&Math.abs(pos.y-pads[" + i + "].y-12)<.1");
        await val('command("L");runFor(10)');
        await check("grounded&&pos.equals(pads[" + i + "])");
        await val('$("reset").click();$("academy").click()');
      }
    console.log(
      "PASS 3 sites x 3 modes x takeoff + landing, T/L at every height",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
