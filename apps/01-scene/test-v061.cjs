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
    let width = 1280;
    const shot = async (n) => {
      await p.waitForTimeout(240);
      if (!process.argv[2])
        await p.screenshot({
          path: "review/v061-" + width + "-" + n + ".jpg",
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

    await wait("aircraft.exterior.model");

    const pilot = require("./test-pilot.cjs");
    const choose = (type, key) => p.click("[data-" + type + '="' + key + '"]');
    const weatherKey = (k) =>
      p.click('[data-for="skyChoice"][data-value="' + k + '"]');
    const fit = async (id) => {
      const box = await p.locator("#" + id).boundingBox();
      assert.ok(
        box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width + 1 &&
          box.y + box.height <= (width * 9) / 16 + 1,
        id + " bounds " + JSON.stringify(box),
      );
      await check(
        "$('" + id + "').scrollHeight <= $('" + id + "').clientHeight+1",
      );
    };
    const positions = () =>
      val(
        "cabin.caps.map(({cap})=>{const q=cap.getWorldPosition(new T.Vector3()).project(cabin.eye);const x=(1+q.x)*innerWidth/2,y=(1-q.y)*innerHeight/2;return [cap.userData.code,x,y,document.elementFromPoint(x,y)===view,cabin.hit({clientX:x,clientY:y})]})",
      );
    for (width of [1280, 1920]) {
      await p.setViewportSize({ width, height: (width * 9) / 16 });
      await click("reset");
      await p.mouse.move(width * 0.5, 180);
      await val('preview("晴",6000,11.5)');
      await shot("nav");
      const c = await positions();
      assert.equal(c.length, 20);
      assert.ok(
        c.every(([k, x, y, free, hit]) => free && hit === k),
        JSON.stringify(c.filter(([k, x, y, free, hit]) => !free || hit !== k)),
      );
      for (const [k, name] of [
        ["8", "chk"],
        ["5", "sys"],
        ["7", "land"],
      ]) {
        await key(k);
        await wait("flightDeck.page==='" + k + "'");
        await shot(name);
        if (k === "8" && !process.argv[2]) {
          await p.screenshot({
            path: "review/v061-" + width + "-detail.jpg",
            clip: {
              x: Math.round(width * 0.03),
              y: Math.round(width * 0.232),
              width: Math.round(width * 0.94),
              height: Math.round(width * 0.278),
            },
            quality: 96,
          });
        }
      }
      await key("6");
      await click("academy");
      await choose("subject", "takeoff");
      await choose("mode", "teach");
      for (const i of [0, 2, 3, 4]) {
        await choose("site", i);
        await wait("$('siteImage').complete&&$('siteImage').naturalWidth>0");
      }
      await check(
        "!flightDeck.lesson&&$('siteInfo').textContent.includes('8 m')&&!$('siteInfo').textContent.includes('0000')&&$('objective').children.length===3",
      );
      await fit("center");
      await shot("center");
      await click("environment");
      await weatherKey("雨");
      await key("Escape");
      await check(
        "center.open&&$('envPanel').hidden&&$('skyChoice').value==='沿用当前'",
      );
      await click("environment");
      await weatherKey("晴");
      await fit("center");
      await shot("environment");
      await click("envApply");
      await click("begin");
      await wait("!city.pending&&flightDeck.highlight==='P'");
      await shot("teach");
      const powerKey = (await positions()).find((a) => a[0] === "P");
      assert.ok(powerKey[3], JSON.stringify(powerKey));
      await p.mouse.click(powerKey[1], powerKey[2]);
      await wait("power&&flightDeck.highlight==='U'");
      await click("exitCourse");
      await choose("subject", "landing");
      await choose("mode", "exam");
      await click("environment");
      await weatherKey("阴");
      await click("envApply");
      await click("begin");
      await key("8");
      await check(
        "weather==='阴'&&$('tutorial').hidden&&$('stepKey').hidden&&!flightDeck.highlight&&!flightDeck.lesson.checks().length",
      );
      await click("exitCourse");
      await click("environment");
      await click("defaults");
      await click("envApply");
      await choose("subject", "route");
      await choose("line", "advanced");
      await shot("route");
      await click("begin");
      await val(
        'selectGear(2);handleKey({code:"KeyW"});for(let j=0;j<1800&&flightDeck.lesson;j++)move(1/60);keys.clear()',
      );
      await wait("!$('result').hidden");
      await fit("center");
      await check(
        "$('completion').hidden&&$('failureRows').textContent.includes('25 m/s')&&$('failureCause').textContent.includes('超速')",
      );
      await shot("failed");
      await click("backToCourses");
      await choose("line", "basic");
      await click("begin");
      const result = await pilot(p, 15);
      assert.equal(result.i, 15);
      await wait("!$('completion').hidden");
      await check(
        "$('result').hidden&&$('markValue').textContent==flightDeck.lesson.score&&$('scoreboard').querySelectorAll('progress').length===5",
      );
      await fit("completion");
      await shot("success");
      await click("scoreboard summary");
      await check("$('scoreboard').querySelectorAll('tr').length===16");
      await click("returnList");
      await click("dismiss");
      console.log(
        "PASS",
        width,
        "menus, keys, teach, exam, failure, score, details",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})();
