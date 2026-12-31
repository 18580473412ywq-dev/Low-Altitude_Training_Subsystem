const { chromium } = require("../01-scene/node_modules/playwright-core");
const path = require("node:path"),
  { pathToFileURL } = require("node:url"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const c = await b.newContext({
      offline: true,
      hasTouch: true,
      viewport: { width: 1280, height: 720 },
    });
    c.setDefaultTimeout(15000);
    const errors = [];
    c.on("page", (p) => {
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.log(e.message);
      });
      p.on("console", (m) => {
        if (m.type() === "error") {
          console.log(m.text());
          errors.push(m.text());
        }
      });
    });
    const p = await c.newPage();
    const shot = async (page, name) => {
      await page.waitForTimeout(180);
      await page.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v011-review-" + name + ".jpg",
        ),
        quality: 92,
      });
    };
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await p.waitForFunction("studioView.asset.eve");
    const enter = async () => {
      const ready = p.waitForEvent("popup");
      await p.click("#enterFlight");
      const tab = await ready;
      await tab.waitForLoadState("load");
      return tab;
    };
    const arm = async (seat, type, seconds) => {
      await p.click("#more");
      await p.click("#configureFault");
      await p.selectOption("#faultSlot", seat);
      await p.selectOption("#faultKind", type);
      await p.fill("#faultDelay", String(seconds));
      await p.click("#armFault");
    };
    await arm("C", "failed", 4);
    await arm("B", "loss", 0);
    await arm("D", "bias", 0);
    await p.waitForFunction("!byId('message').textContent");
    await shot(p, "entry");
    await p.click("#editScene");
    await p.fill("#sceneName", "暂存训练场景");
    await p.click("#assembly");
    await p.waitForSelector("#editScene.pending");
    p.once("dialog", (d) => d.dismiss());
    await p.click("#enterFlight");
    assert.equal(c.pages().length, 1);
    p.once("dialog", (d) => d.accept());
    const q = await enter();
    const click = (id) => q.click("#" + id),
      wait = (s) => q.waitForFunction(s, null, { timeout: 22000 }),
      val = (s) => q.evaluate(s);
    const state = "flightDeck.sensors.state";
    await wait("flightDeck.sensors?.state.output?.id==='C'");
    assert.equal(await val(state + ".plan.scenario"), "routine");
    assert.equal(await val("location.hash"), "");
    assert.equal(await val("window.opener===null"), true);
    assert.deepEqual(
      await val(state + ".plan.faults"),
      await p.evaluate("plan.faults"),
    );
    await click("sensorFold");
    assert(await val("!$('sensorDock').classList.contains('folded')"));
    await q.keyboard.press("Escape");
    await wait("$('sensorDock').classList.contains('folded')");
    await wait("$('sensorRead').textContent==='无有效数据'");
    assert.equal(await val(state + ".output"), null);
    await shot(q, "failure");
    const metrics = await val(
      "['gears','point','sensorDock'].map(id=>$(id).getBoundingClientRect().toJSON())",
    );
    console.log(
      "bounds",
      metrics.map((r) => [r.left, r.top, r.right, r.bottom]),
    );
    const [gear, mark, dock] = metrics;
    assert(
      gear.bottom <= dock.top &&
        dock.bottom <= 323 &&
        (mark.right <= dock.left || mark.top >= dock.bottom),
    );
    await click("sensorFold");
    await click("otherFault");
    await wait(
      "$('sensorSelect').value==='D'&&" + state + ".output?.reading.initial>4",
    );
    await click("otherFault");
    await wait(
      "$('sensorSelect').value==='B'&&$('sensorAlert').textContent.includes('后恢复')",
    );
    await shot(q, "loss");
    await wait(
      "$('sensorAlert').textContent.includes('后丢数')&&" +
        state +
        ".output?.id==='B'",
    );
    await click("restoreSlot");
    await wait("!" + state + ".config.B");
    assert.deepEqual(await val("Object.keys(" + state + ".config)"), [
      "C",
      "D",
    ]);
    await click("otherFault");
    await wait("$('sensorSelect').value==='C'");
    await click("restoreSlot");
    await wait(state + ".output?.id==='C'");
    await click("sensorTools");
    await click("recoverSensors");
    await wait("!$('sensorDock').classList.contains('alarm')");
    await click("sensorTools");
    const original = await val(state + ".targets");
    await shot(q, "compact");
    const startTraining = async (mode) => {
      await click("academy");
      await q.click('[data-subject="takeoff"]');
      await q.click('[data-mode="' + mode + '"]');
      await click("begin");
      await wait(
        "flightDeck.lesson&&$('sensorDock').classList.contains('folded')",
      );
      await click("sensorFold");
      await wait("$('list').hidden");
    };
    await startTraining("practice");
    await wait(state + ".output?.reading.hits?.length===3");
    const targets = await val(state + ".targets");
    assert.notDeepEqual(original, targets);
    assert(
      await val(state + ".targets.every(t=>t.y>=city.height(t.x,t.z)+12)"),
    );
    console.log(
      "course",
      targets.map((t) => [t.id, Math.round(t.y)]),
    );
    await click("sensorTools");
    await click("recoverSensors");
    await q.selectOption("#targetMode", "original");
    await wait(state + ".output?.reading.hits?.length===0");
    assert.deepEqual(await val(state + ".targets"), original);
    await shot(q, "origin");
    await q.selectOption("#targetMode", "course");
    await wait(state + ".output?.reading.hits?.length===3");
    await shot(q, "course");
    await click("resetSensors");
    await click("recoverSensors");
    await click("sensorTools");
    await click("fold");
    await wait(
      "!$('list').hidden&&$('sensorDock').classList.contains('folded')",
    );
    await shot(q, "list");
    await click("sensorFold");
    await q.keyboard.press("p");
    assert.deepEqual(await val(state + ".targets"), targets);
    await click("exitCourse");
    await wait("!flightDeck.lesson&&!" + state + ".anchor");
    if (await q.isVisible("#dismiss")) await click("dismiss");
    assert.deepEqual(await val(state + ".targets"), original);
    await click("sensorFold");
    await click("sensorTools");
    await click("unloadSensors");
    await wait("!flightDeck.sensors");
    assert.equal(await p.evaluate("plan.faults.C.at_ms"), 4000);
    await q.close();
    await p.bringToFront();
    await p.click("#editScene");
    assert.equal(await p.inputValue("#sceneName"), "暂存训练场景");
    await p.click("#assembly");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(300);
    assert(
      await p.evaluate(
        "document.documentElement.scrollWidth<=innerWidth&&byId('enterFlight').scrollWidth<=byId('enterFlight').clientWidth",
      ),
    );
    await p.selectOption("#plane", "kite");
    p.once("dialog", (d) => d.accept());
    const standalone = await enter();
    await standalone.waitForFunction("city.ready&&aircraft.exterior.eve");
    assert(
      await standalone.evaluate("!flightDeck.sensors&&$('sensorDock').hidden"),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS direct offline launch, zoom, fault cycle, individual restore, training targets and list, unload, narrow layout and Kite fallback",
    );
  } finally {
    await b.close();
  }
})();
