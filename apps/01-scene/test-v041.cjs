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
        await p.screenshot({ path: "review/v041-" + n + ".jpg", quality: 94 });
    };

    await p.goto(
      require("node:url").pathToFileURL(
        path.resolve(process.argv[2] || ".", "index.html"),
      ).href,
    );
    await wait("city.ready&&!city.pending");
    const check = async (s) => assert.ok(await val(s), s);
    const centerCheck = async (id) => {
      await p.waitForTimeout(280);
      const q = await p.locator("#" + id).boundingBox();
      assert.ok(
        q &&
          Math.abs(q.x + q.width / 2 - 640) < 2 &&
          Math.abs(q.y + q.height / 2 - 360) < 2,
        id + " centered " + JSON.stringify(q),
      );
    };
    await shot("flight");
    await click("startPage");
    await wait("audio.context?.state==='running'");
    await centerCheck("homePanel");
    await shot("home");
    await p.click('[data-launch="open"]');
    await centerCheck("training");
    await shot("weather");
    await val(`window.analyser=audio.context.createAnalyser();audio.master.connect(analyser);
    window.peak=()=>{const buf=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(buf);return Math.max(...buf.map(Math.abs))}`);
    await wait("peak()>.001&&audio.pitch>59");
    console.log("hover Hz and peak", await val("[audio.pitch,peak()]"));
    await click("weather button:nth-child(2)");
    await wait("audio.wet>.13&&weather==='雨'");
    await click("cancel");
    await wait("audio.wet<.001");
    await click("audioOpen");
    await centerCheck("soundPanel");
    await shot("audio");
    await p.fill("#vol-ambient", "40");
    await click("mute");
    await wait("peak()<.00001");
    await click("mute");
    await wait("peak()>.001");
    await key("Escape");
    await p.keyboard.down("w");
    await wait("audio.pitch>66");
    console.log("accelerating Hz", await val("audio.pitch"));
    await val(
      "window.pauseSounds=[]; window.origCue=audio.cue; audio.cue=k=>{pauseSounds.push(k);origCue(k)}",
    );
    await key("Space");
    await wait("pausePanel.open&&audio.rotor<.001");
    const frozen = await val("pos.toArray()");
    await p.keyboard.up("w");
    await key("r");
    await p.waitForTimeout(400);
    await shot("pause");
    assert.deepEqual(await val("pos.toArray()"), frozen);
    await key("Escape");
    await wait("!pausePanel.open&&audio.rotor>.3&&!keys.size");
    assert.deepEqual(await val("pauseSounds"), ["panel", "panel"]);
    await click("reset");
    await click("outside");
    await shot("external");
    await click("moreKeys");
    await check("$('controls').classList.contains('expanded')");
    await p.click("[data-key='4']");
    await check("flightDeck.wipe");
    await click("reset");
    await click("academy");
    await p.click('[data-subject="wind"]');
    await centerCheck("center");
    await shot("center");
    await click("begin");
    await p.keyboard.down("w");
    await wait("flightDeck.lesson.started");
    await val("pauseSounds.length=0");
    await click("pause");
    await p.keyboard.up("w");
    const time = await val("flightDeck.lesson.time");
    await p.waitForTimeout(500);
    assert.equal(await val("flightDeck.lesson.time"), time);
    await click("resume");
    assert.deepEqual(await val("pauseSounds"), ["panel", "panel"]);
    await wait("flightDeck.lesson.time>" + time);
    await click("exitCourse");
    await click("dismiss");
    await p.selectOption("#start", "ground");
    await wait("audio.rotor<.001&&peak()<.0001");
    // Isolate warning and switching transients from continuous sounds in a cold cabin.
    await key("m");
    await wait("!!flightDeck.alarm&&peak()>.01");
    await key("9");
    await wait("flightDeck.ack&&peak()<.0001");
    await key("p");
    await key("m");
    await wait("rpm>.95&&audio.rotor>.45");
    await key("m");
    await wait("rpm===0&&audio.rotor<.001");
    await p.reload();
    await wait("city.ready&&$('vol-ambient').value==='40'");
    assert.deepEqual(errors, []);
    console.log(
      "PASS Web Audio output, rain, switches, alarm, mute, persistent settings, pause, centered panels",
    );
  } finally {
    await browser.close();
  }
})();
