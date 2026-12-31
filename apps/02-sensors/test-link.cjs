const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path"),
  { pathToFileURL } = require("node:url");

const url = (name) => pathToFileURL(path.join(__dirname, name)).href;
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      hasTouch: true,
      viewport: { width: 1440, height: 900 },
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = async (id) => {
        if (
          ["unloadSensors", "recoverSensors", "resetSensors"].includes(id) &&
          (await p.isVisible("#sensorFold"))
        )
          await p.click("#sensorFold");
        if (
          ["unloadSensors", "recoverSensors", "resetSensors"].includes(id) &&
          !(await p.isVisible("#" + id))
        )
          await p.click("#sensorTools");
        return p.click("#" + id);
      },
      select = (id, value) => p.selectOption("#" + id, value);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "link-" + name + ".jpg",
        ),
        quality: 91,
      });

    const wait = (s) => p.waitForFunction(s, null, { timeout: 18000 }),
      val = (s) => p.evaluate(s);
    p.on("console", (m) => {
      if (m.type() === "error") console.error(m.text());
    });
    await p.goto(url("index.html"));
    await wait("studioView.asset.eve");
    await click("more");
    await click("configureFault");
    await select("faultSlot", "C");
    await select("faultKind", "failed");
    await p.fill("#faultDelay", "5");
    await click("armFault");
    await click("more");
    const dl = p.waitForEvent("download");
    await click("export");
    const file = await dl;
    const data = JSON.parse(
      require("fs").readFileSync(await file.path(), "utf8"),
    );
    await p.goto(url("../01-scene/index.html"));
    await wait("city.ready&&!city.pending&&aircraft.exterior.eve");
    const initial = await val("[pos.toArray(),weather,$('time').value]");
    const load = async (source, ok = true) => {
      if (!(await p.isVisible("#homePanel"))) await click("startPage");
      const input =
        typeof source === "string"
          ? source
          : {
              name: "test.json",
              mimeType: "application/json",
              buffer: Buffer.from(JSON.stringify(source)),
            };
      await p.setInputFiles("#sensorFile", input);
      await wait("!$('loadSensors').disabled");
      const error = await p.innerText("#sensorError");
      if (ok) {
        assert.equal(error, "");
        await wait(
          "flightDeck.sensors?.state.output||$('sensorRead').textContent.includes('采样失败')",
        );
        assert(
          !(await val("$('sensorRead').textContent.includes('采样失败')")),
        );
      } else {
        assert(error);
        console.log("rejected", error);
        await click("homePanel [data-close]");
      }
    };
    await val(
      "window.cues=[];window.realCue=audio.cue;audio.cue=k=>{cues.push(k);realCue(k)}",
    );
    await click("startPage");
    await shot("load");
    await load(await file.path());
    const S = "flightDeck.sensors.state";
    const output = () => val(S + ".output");
    const choose = async (id) => {
      if (await p.isVisible("#sensorFold")) await click("sensorFold");
      if (await p.isVisible("#sensorOptions")) await click("sensorTools");
      await select("sensorSelect", id);
      await wait(S + ".output?.id==='" + id + "'");
    };
    const start = await output();
    assert.equal(start.id, "C");
    await shot("radar");
    await p.keyboard.down("w");
    await p.waitForTimeout(1050);
    await p.keyboard.up("w");
    await p.keyboard.press("h");
    const flown = await output();
    console.log(
      "m",
      start.reading.hits[0].distance,
      flown.reading.hits[0].distance,
    );
    assert(
      Math.abs(
        start.reading.hits[0].distance - flown.reading.hits[0].distance,
      ) > 0.2,
    );
    await click("pause");
    const time = await val(S + ".time");
    await p.waitForTimeout(450);
    assert.equal(await val(S + ".time"), time);
    await click("resume");
    await wait("$('sensorRead').textContent==='无有效数据'");
    assert.equal(await output(), null);
    await shot("failed");
    assert.equal(await val("cues.filter(s=>s==='alert').length"), 1);
    await click("recoverSensors");
    await wait(S + ".output?.id==='C'");
    await click("resetSensors");
    await wait(S + ".time<1000&&" + S + ".output?.id==='C'");
    await click("recoverSensors");
    for (const id of ["D", "B", "A"]) {
      await choose(id);
      await wait("!city.pending");
      console.log(id, await p.innerText("#sensorRead"));
      await shot("seat" + id);
    }
    await click("academy");
    await p.click('[data-subject="takeoff"]');
    await p.click('[data-mode="teach"]');
    await click("begin");
    await wait("flightDeck.lesson && flightDeck.highlight==='P'");
    await click("sensorFold");
    await choose("D");
    await p.keyboard.press("p");
    await wait("flightDeck.highlight==='U'");
    await shot("training");
    await click("exitCourse");
    await wait("!flightDeck.lesson");
    if (await p.isVisible("#dismiss")) await click("dismiss");
    if (await p.isVisible("#sensorFold")) await click("sensorFold");
    await click("unloadSensors");
    assert.equal(await val("!!flightDeck.sensors"), false);
    assert.deepEqual(
      await val("[pos.toArray(),weather,$('time').value]"),
      initial,
    );
    await load(path.join(__dirname, "example.json"));
    assert.equal(await val("$('time').value"), "21");
    const L = require("./catalogue.js"),
      old = L.initial();
    old.fits.eve.A = null;
    await load(L.pack(old));
    assert.deepEqual(
      await val("[...$('sensorSelect').options].map(o=>o.value)"),
      ["B", "C", "D"],
    );
    for (const type of ["seat", "air", "scenario", "fault", "page", "event"]) {
      const d = structuredClone(data);
      if (type === "page") d.parameters.display.pages[0].mode = "radar";
      if (type === "event") d.parameters.sound_events.mode = "unknown";
      if (type === "seat") d.parameters.mounts[0].axis[1] = 1;
      if (type === "air") d.parameters.aircraft_id = "kite";
      if (type === "scenario") d.scenario_id = "unknown";
      if (type === "fault") d.parameters.faults.C.level = -1;
      await load(d, false);
      assert.equal(await val(S + ".a.items.length"), 3);
    }
    await load(L.pack({ ...L.initial(), airframe: "kite" }), false);
    const custom = L.load(require("./example-v06.json"));
    await load(L.pack(custom));
    custom.scenes[custom.scenario].fog = 81;
    await load(L.pack(custom), false);
    await load(path.join(__dirname, "example-v07.json"));
    for (const id of ["A", "B"]) {
      await choose(id);
      await wait("!city.pending");
      await p.waitForTimeout(300);
      await shot(id === "A" ? "rgb" : "laser");
      console.log(id, await p.innerText("#sensorRead"));
    }
    const axis = (await output()).axis.x;
    await p.keyboard.down("d");
    await wait("Math.abs(" + S + ".output.axis.x-(" + axis + "))>.05");
    await p.keyboard.up("d");
    await p.keyboard.press("h");
    await p.setViewportSize({ width: 1280, height: 720 });
    const multi = structuredClone(data);
    multi.parameters.faults = {
      A: { type: "environment", level: 100, at_ms: 0 },
      B: { type: "loss", level: 100, at_ms: 0 },
      D: { type: "bias", level: 100, at_ms: 0 },
    };
    await click("audioOpen");
    await click("mute");
    await click("soundPanel [data-close]");
    await load(multi);
    await wait("audio.master.gain.value<.001");
    assert(
      await val(
        "$('gears').getBoundingClientRect().bottom <= $('sensorDock').getBoundingClientRect().top",
      ),
    );
    await choose("D");
    assert((await output()).reading.initial > 6);
    await select("sensorSelect", "B");
    await wait("$('sensorRead').textContent==='无有效数据'");
    assert.equal(await output(), null);
    await wait(S + ".output?.id==='B'");
    await choose("A");
    const label = await p.innerText("#sensorAlert");
    assert(label.includes("环境退化"));
    await wait(
      "!$('sensorAlert').textContent.includes(" + JSON.stringify(label) + ")",
    );
    await shot("720");
    await click("closeSensor");
    await p.keyboard.press("6");
    await wait(S + ".output===null");
    await click("sensorFold");
    await wait(S + ".output?.id==='A'");
    await click("unloadSensors");
    assert.deepEqual(errors, []);
    console.log(
      "PASS flight, timing, failure, recovery, lesson, restore, legacy, validation and custom mounts",
    );
  } finally {
    await browser.close();
  }
})();
