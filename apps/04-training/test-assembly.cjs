const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const take = async (p, name) => {
  await p.mouse.move(0, 0);
  await p.screenshot({ path: path.join(__dirname, "outputs", "p1-" + name + ".png") });
};
const setRange = (p, selector, v) =>
  p.locator(selector).evaluate((el, n) => {
    el.value = n;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, v);
async function modify(page, id) {
  const click = (k) => page.click("#" + k),
    set = async (k, v) => {
      await page.fill("#" + k, String(v));
      await page.press("#" + k, "Enter");
    };
  await page.click('[data-id="' + id + '"]');
  await click("structure");
  await page.click(
    '[data-key="shield"][data-option="' + (id === "UAV-01" ? "guard" : "duct") + '"]',
  );
  if (id !== "UAV-01") await set("length", 114);
  if (id === "EVT-02") {
    await page.click('[data-panel="wing"]');
    await set("span", 118);
    await set("chord", 110);
  }
  await click("power");
  if (id === "UAV-01") {
    await page.click('[data-scope="all"]');
    await set("diameter", 56);
  }
  await page.click('[data-scope="one"]');
  await page.click('[data-unit="1"]');
  await page.click('[data-shape="swept"]');
  if (id === "UAV-01") await set("count", 3);
  if (id === "EVT-02") {
    await page.click('[data-unit="9"]');
    await page.click('[data-shape="wide"]');
  }

  console.log(
    id,
    await page.evaluate(() => [
      Lab.result.issues,
      Lab.params().requested,
      Lab.params().frame.length,
      Lab.params().frame.span,
      Lab.params().frame.shield,
      Lab.params().rotors.map((r) => r.style),
    ]),
  );
}

// Compare actual geometry and per-rotor hardware in the two documents.
function geometry() {
  const m =
    globalThis.flightDeck?.retrofit ? flightDeck.retrofit.m :
    typeof viewer !== "undefined" && viewer.model
      ? viewer.model
      : typeof studioView === "undefined"
        ? training.m
        : studioView.training.m;
  const meshes = [];
  for (const group of [m.body, m.structure.kit])
    group.traverseVisible((o) => {
      if (!o.isMesh) return;
      const v = o.geometry.attributes.position;
      let norm = 0;
      for (let i = 0; i < v.array.length; i++) norm += Math.abs(v.array[i]);
      meshes.push([o.name, v.count, Math.round(norm * 1e5)]);
    });
  return {
    name: m.root.name,
    scale: m.root.scale.toArray(),
    meshes,
    rotors: m.rotors.map((r) => ({ ...r.settings })),
    axes: m.rotors.map((r) => [r.node.position.toArray(), r.axis.toArray(), r.sign]),
    state: m.structure.state,
    requested: m.structure.requested,
  };
}
async function verify(p, packet) {
  const id = packet.scenario_id,
    d = packet.parameters;
  assert.equal(await p.inputValue("#plane"), id);
  assert.equal(await p.isDisabled("#enterFlight"), id === "UAV-01");
  assert(
    await p.evaluate(
      () =>
        studioView.training.m.root.visible &&
        studioView.training.m.root.parent.isScene &&
        !studioView.asset.eve.parent.visible &&
        studioView.mounts.children.length === analysis.frame.slots.length,
    ),
  );
  const data = await p.evaluate(() => analysis.frame.trials);
  assert.deepEqual(data, packet);
  const g = await p.evaluate(geometry);
  assert.deepEqual(g.rotors, d.rotors);
  assert.equal(g.name, id);
  assert.deepEqual(g.scale, [1, 1, 1]);
  assert(g.meshes.length > 4);
  if (d.frame.shield !== "none")
    assert.equal(
      g.meshes.filter(([name]) => name.startsWith(d.frame.shield === "guard" ? "保护罩 " : "涵道 "))
        .length,
      id === "EVT-02" ? 8 : 4,
    );
  for (const [k, v] of Object.entries(d.frame)) assert.deepEqual(g.state[k], v, k);
  for (const [k, v] of Object.entries(d.requested)) assert.deepEqual(g.requested[k], v, k);
  if (id === "EVT-02") assert.equal(g.rotors.length, 9);
  return g;
}
async function importFile(p, data, confirm = "confirm") {
  await p.evaluate(() => (byId("message").textContent = ""));
  await p.setInputFiles("#file", {
    name: "trial.json",
    mimeType: "application/json",
    buffer: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)),
  });
  if (confirm) await p.click("#" + confirm);
  else await p.waitForFunction(() => byId("message").textContent.includes("未变"));
}

async function openPreview(p) {
  const nav = p.waitForEvent("framenavigated", {
    predicate: (f) => f.url().includes("preview.html"),
  });
  await p.click("#open");
  const f = await nav;
  await f.waitForFunction("typeof last!=='undefined' && last>0 && city.ready && !city.pending");
  assert(
    await f.evaluate(
      () =>
        !!training &&
        !!payload &&
        training.m.root.parent === aircraft.group &&
        !aircraft.exterior.eve.visible,
    ),
  );
  return f;
}
async function files(p, packets, deep = false) {
  assert.equal(await p.inputValue("#plane"), "eve");
  assert.equal(await p.locator("#transfer").count(), 0);
  for (const packet of packets) {
    await importFile(p, packet);
    const g = await verify(p, packet);
    console.log("file assembled", g.name, g.meshes.length);
    if (deep) {
      const f = await openPreview(p);
      assert.deepEqual(await f.evaluate(geometry), g);
      await p.click("#devicePicker");
      await p.click('#modes [data-id="A"]');
      await f.waitForFunction("feeds.current?.id==='A' && !!feeds.reading");
      await p.click("#assembly");
    }
  }
  await importFile(p, packets[2]);
  await p.evaluate(() => {
    window.oldRig = studioView.training;
    window.oldState = JSON.stringify(plan);
  });
  const same = async () =>
    assert(
      await p.evaluate(
        () =>
          window.oldRig === studioView.training &&
          JSON.stringify(plan) === window.oldState &&
          !byId("confirmBox").open,
      ),
    );
  await importFile(p, packets[0], "cancel");
  await same();
  for (const patch of [
    (x) => (x.module = "04-design"),
    (x) => (x.scenario_id = "UAV-01"),
    (x) => delete x.model_version,
    (x) => (x.validation.basis.units.diameter = "m"),
    (x) => (x.parameters.inputs.direction = -45),
    (x) => (x.parameters.rotors[0].rpm = 0),
    (x) => x.validation.datasets.pop(),
    (x) => (x.parameters.frame.length = 120),
    (x) => (x.parameters.inputs.wind += 1),
    (x) => (x.draft = true),
    (x) => (x.parameters.requested.length = 123),
    (x) => (x.validation.datasets[0].samples[0][1] += 1),
  ]) {
    const bad = structuredClone(packets[1]);
    patch(bad);
    await importFile(p, bad, null);
    await same();
  }
  await importFile(p, "{", null);
  await same();
  await take(p, "reject");
  // Register before focus changes, including after navigation from the preview iframe.
  const chooser = p.waitForEvent("filechooser");
  await p.bringToFront();
  await p.focus("#home");
  assert(await p.evaluate(() => document.activeElement === byId("home")));
  await p.keyboard.press("o");
  await (await chooser).setFiles([]);
  await same();
  await p.evaluate((data) => {
    const dt = new DataTransfer(),
      f = new File([JSON.stringify(data)], "late.json");
    const text = f.text.bind(f);
    f.text = () => new Promise((resolve) => (window.late = () => text().then(resolve)));
    dt.items.add(f);
    document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt }));
  }, packets[0]);
  await p.selectOption("#plane", "eve");
  await p.evaluate(() => window.late());
  assert(
    await p.evaluate(
      () =>
        !byId("confirmBox").open &&
        !studioView.training &&
        plan.airframe === "eve" &&
        studioView.asset.eve.parent.visible,
    ),
  );
  await p.selectOption("#plane", "kite");
  assert(await p.isVisible("#noCabin"));
  await p.selectOption("#plane", "eve");
  console.log(
    "reject 12 corrupt/expired + malformed, repeat, confirmation and picker cancel, late drop, restore Eve/Kite passed",
  );
}
async function viewMargin(p) {
  await p.click("#home");
  return p.evaluate(() => {
    const { camera, training } = studioView,
      r = byId("stage").getBoundingClientRect(),
      left = byId("task").getBoundingClientRect().right,
      right = byId("catalog").getBoundingClientRect().left;
    let gap = Infinity;
    training.m.root.traverseVisible((o) => {
      if (!o.isMesh) return;
      const v = new THREE.Vector3(),
        pts = o.geometry.attributes.position;
      for (let i = 0; i < pts.count; i++) {
        v.fromBufferAttribute(pts, i).applyMatrix4(o.matrixWorld).project(camera);
        const x = r.left + ((1 + v.x) * r.width) / 2;
        gap = Math.min(gap, x - left, right - x);
      }
    });
    return gap;
  });
}
async function exercise(p, packet, source, forFlight = false) {
  const id = packet.scenario_id,
    micro = id === "UAV-01",
    click = (k) => p.click("#" + k);
  await p.waitForFunction(() => studioView.asset.eve);
  const g = await verify(p, packet);
  assert.deepEqual(g.meshes, source.meshes);
  assert.deepEqual(g.axes, source.axes);
  console.log("direct assembled", id, g.meshes.length, await p.evaluate(() => analysis.frame.span));
  assert.equal(g.rotors[0].style, "swept");
  assert.equal(g.rotors[1].style, null);
  if (micro) {
    assert.equal(g.requested.length, 100);
    assert.equal(g.state.length, 108);
  }
  if (id === "EVT-02") {
    assert.equal(g.rotors[8].style, "wide");
    assert.equal(g.state.span, 118);
  }
  for (const [width, height] of [
    [960, 540],
    [1024, 600],
    [1280, 720],
    [1366, 768],
    [1920, 1080],
    [1440, 860],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(160);
    const gap = await viewMargin(p);
    console.log("panel clearance px", width, gap);
    assert(gap > 1);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width === 960) await take(p, id + "-small");
  }
  await take(p, id + "-assembly");
  await click("editModel");
  await p.fill("#name", id + " 彩色镜头");
  await click("advanced");
  await p.fill("#opticalZoom", "3");
  await click("newModel");
  await click("install");
  await click("confirm");
  await click("editPod");
  await p.check("#podList [value=A]");
  await p.check("#podList [value=B]");
  await setRange(p, "#podAxes [data-axis=pan]", 22);
  await setRange(p, "#podAxes [data-axis=tilt]", -19);
  await click("applyPod");
  await click("more");
  await click("configureFault");
  await p.selectOption("#faultSlot", "B");
  await p.selectOption("#faultKind", "failed");
  await p.fill("#faultDelay", "0");
  await click("armFault");
  const before = await p.evaluate(() => ({ faults: plan.faults, gimbal: plan.gimbal }));
  assert.equal(before.gimbal.pan, 22);
  assert.equal(before.faults.B.type, "failed");
  await click("editAir");
  await click("slotTab");
  await p.click("#precision summary");
  const x = micro ? 0.0012 : 0.12;
  await p.fill("#mountX", String(x));
  await p.fill("#mountYaw", "7");
  await take(p, id + "-mount");
  await click("saveAir");
  await click("confirm");
  assert.deepEqual(await p.evaluate(() => ({ faults: plan.faults, gimbal: plan.gimbal })), before);
  assert.equal(await p.evaluate(() => studioView.mounts.children[0].position.x), x);
  // Repeating a verified 04 JSON must not destroy the active 02 plan.
  const assembled = await p.evaluate(() => Lab.pack(plan));
  await importFile(p, packet);
  assert.deepEqual(await p.evaluate(() => Lab.pack(plan)), assembled);
  assert.equal(await p.evaluate(() => studioView.mounts.children[0].position.x), x);
  if (micro) {
    await click("editAir");
    await click("slotTab");
    await p.click("#slotPicker button:nth-child(2)");
    if (!(await p.isVisible("#removeMount"))) await p.click("#mountProps summary");
    await click("removeMount");
    await click("saveAir");
    const warnings = await p.innerText("#detail");
    assert.match(warnings, /B 位吊舱通道/);
    assert.match(warnings, /B 位故障设置/);
    await click("cancel");
    await click("cancelAir");
  }
  await click("save");
  // Both suites exercise the same persistent library in a single offline session.
  await p.fill("#schemeName", (forFlight ? "飞行复核 " : "装配复核 ") + id);
  await click("confirm");
  assert(!(await p.isVisible("#confirmBox")), "named save rejected for " + id);
  await click("more");
  const [download] = await Promise.all([p.waitForEvent("download"), click("export")]);
  const saved = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
  assert.equal(saved.schema_version, "1.6");
  assert.deepEqual(saved.parameters.editor.frames[id].trials, packet);
  assert.equal(saved.parameters.mounts[0].device.opticalZoom, 3);
  if (forFlight) return saved;
  await p.reload();
  await p.waitForFunction(() => typeof studioView !== "undefined" && studioView.asset.eve);
  await verify(p, packet);
  await p.selectOption("#plane", "eve");
  if (micro) {
    await click("more");
    const [dl] = await Promise.all([p.waitForEvent("download"), click("export")]);
    const eve = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.notEqual(eve.schema_version, "1.6");
    assert.equal(eve.parameters.model, "eve");
    assert(!JSON.stringify(eve).includes("04-trials"));
    assert(await p.evaluate(() => plan.frames["UAV-01"].trials.module === "04-trials"));
    const q = await p.context().newPage();
    await q.goto(new URL("../01-scene/index.html", p.url()).href);
    await q.waitForFunction("city.ready && !city.pending && aircraft.exterior.eve");
    for (const file of [saved, eve]) {
      if (!(await q.isVisible("#homePanel"))) await q.click("#startPage");
      await q.setInputFiles("#sensorFile", {
        name: "sensors.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(file)),
      });
      await q.waitForFunction("!$('loadSensors').disabled");
      if (file === saved) assert(await q.innerText("#sensorError"));
      else {
        assert.equal(await q.innerText("#sensorError"), "");
        await q.waitForFunction("flightDeck.sensors?.state.output");
      }
    }
    await q.close();
    console.log("01 rejects modified UAV, ordinary Eve export accepted", eve.schema_version);
  }
  await click("manage");
  await p
    .locator(".saved")
    .filter({ hasText: "装配复核 " + id })
    .getByText("重载")
    .click();
  await click("confirm");
  const snapshot = () => p.evaluate(() => JSON.parse(JSON.stringify(Lab.pack(plan))));
  assert.deepEqual(await snapshot(), saved);
  const bad = structuredClone(saved);
  bad.parameters.editor.frames[id].trials.parameters.inputs.drive = 0;
  await importFile(p, bad, null);
  assert.deepEqual(await snapshot(), saved);
  await p.selectOption("#plane", "eve");
  await importFile(p, saved);
  assert.deepEqual(await snapshot(), saved);
  const f = await openPreview(p);
  assert.deepEqual(await f.evaluate(geometry), g);
  await f.click("#viewButton");
  await f.selectOption("#perspective", "chase");
  await f.click("#viewButton");
  await f.waitForFunction("aircraft.group.visible && !aircraft.exterior.eve.visible");
  await take(p, id + "-preview");
  await f.click("#viewButton");
  await f.selectOption("#perspective", "pilot");
  await f.click("#viewButton");
  await click("devicePicker");
  await p.click('#modes [data-id="A"]');
  await f.waitForFunction("feeds.current?.id==='A' && !!feeds.reading");
  assert.equal(await f.evaluate(() => feeds.current.slot.xyz[0]), x);
  assert.equal(await f.evaluate(() => feeds.current.device.opticalZoom), 3);
  await f.click("#parameterButton");
  await f.evaluate(() => {
    const aim = DeviceScreen.aim;
    DeviceScreen.aim = (probe, ...args) => {
      aim(probe, ...args);
      window.lastMount = {
        xyz: probe.position.toArray(),
        axis: probe.getWorldDirection(new THREE.Vector3()).toArray(),
        fov: probe.fov,
      };
    };
  });
  await setRange(f, "#podPreview [data-axis=pan]", 35);
  await f.waitForFunction("feeds.pod.pan===35 && window.lastMount");
  await f.waitForFunction(() => {
    const slot = Lab.aimed(feeds.current.slot, feeds.pod);
    const dir = new THREE.Vector3(...slot.axis)
      .normalize()
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    const origin = new THREE.Vector3(...slot.xyz)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw)
      .add(pos);
    return (
      dir.distanceTo(new THREE.Vector3(...lastMount.axis)) < 1e-6 &&
      origin.distanceTo(new THREE.Vector3(...lastMount.xyz)) < 1e-6
    );
  });
  await take(p, id + "-device");
  await click("devicePicker");
  await p.click('#modes [data-id="B"]');
  await f.waitForFunction("feeds.current?.id==='B' && feeds.fault?.invalid");
  await click("assembly");
  assert.deepEqual(await snapshot(), saved);
  console.log("save/reload/library/1.6 JSON, A 3x, B failure, pod 22→35, edited mount", id, x);
  return saved;
}
module.exports = { modify, exercise, files, geometry };
