const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
module.exports = async function testExperiment(page) {
  const click = (id) => page.click("#" + id),
    fill = (k, v) => page.fill("#" + k, String(v)),
    get = (fn) => page.evaluate(fn),
    select = (id) => page.click('[data-id="' + id + '"]'),
    fleet = () => page.click("nav a:first-child"),
    packet = () => get(() => Lab.packet()),
    shot = async (name) => {
      await page.mouse.move(0, 0);
      await page.screenshot({ path: path.join(__dirname, "outputs", name + ".png") });
    },
    load = async (data) =>
      page.setInputFiles("#file", {
        name: "design.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      }),
    download = async (id) => {
      const [dl] = await Promise.all([page.waitForEvent("download"), click(id)]);
      return JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    };
  const layout = async () => {
    const over = await get(() =>
      ["html", ".fleet", "#experiment", "#stage", "#traces", ".expStats"].map((s) => {
        const el = document.querySelector(s);
        return [s, el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight];
      }),
    );
    assert(
      over.every(([, x, y]) => x <= 1 && y <= 1),
      JSON.stringify(over),
    );
  };
  const clear = async () =>
    get(
      () =>
        !viewer.model.body.children.some((o) => /^cf2_[1235]$/.test(o.name)) &&
        viewer.model.body.getObjectByName("上壳").visible,
    );
  const same = () => get(() => viewer.model === window.livePlane);
  await page.setViewportSize({ width: 1440, height: 860 });
  await select("UAV-01");
  assert(await clear());
  await shot("shared-library");
  await click("inspect");
  await shot("shared-shell");
  await click("resetView");
  await page.uncheck("#links");
  assert(await clear());
  await page.check("#links");
  await click("structure");
  await page.check("#reference");
  await page.check("#exploded");
  assert(await clear());
  await get(() => {
    window.livePlane = viewer.model;
  });
  await click("nav-experiment");
  assert(await same());
  assert(await clear());
  assert(
    !(await get(
      () => viewer.model.structure.state.exploded || viewer.model.structure.state.overlay,
    )),
  );
  await layout();
  for (const [id, z, number] of [
    ["UAV-01", 160.02, 4],
    ["EVT-01", 315.08, 4],
    ["EVT-02", 288.7, 9],
  ]) {
    await select(id);
    assert.equal(await get(() => Lab.design.id), id);
    assert.equal(await get(() => viewer.model.rotors.length), number);
    const altitude = parseFloat(await page.innerText("#altitude b"));
    console.log("Experiment stock 10s", id, altitude);
    assert.equal(altitude, z);
    await layout();
    if (id === "EVT-01") await shot("shared-quad");
  }
  const tail = await get(() => Lab.design.rotors[8]);
  await fill("exp-diameter", 2900);
  assert.deepEqual(await get(() => Lab.design.rotors[8]), tail);
  assert(await get(() => Lab.design.rotors.slice(0, 8).every((s) => s.diameter === 2900)));
  await fill("exp-length", 108);
  await fill("exp-load", 110);
  await page.keyboard.press("Enter");
  await get(() => {
    window.livePlane = viewer.model;
  });
  const wing = await packet();
  await fleet();
  assert(await same());
  assert.equal(await page.innerText("#code"), "EVT-02");
  await click("structure");
  assert.equal(await page.inputValue("#length"), "108");
  await click("power");
  assert.equal(await page.inputValue("#diameter"), "2900");
  await click("nav-experiment");
  assert.deepEqual(await packet(), wing);
  for (const [width, height] of [
    [1920, 1080],
    [1440, 860],
    [1366, 768],
    [1280, 720],
    [1024, 600],
    [960, 540],
  ]) {
    await page.setViewportSize({ width, height });
    await layout();
  }
  await shot("shared-small");
  await select("UAV-01");
  await page.setViewportSize({ width: 1440, height: 860 });
  await fleet();
  await click("structure");
  await fill("length", 112);
  await click("power");
  await fill("diameter", 48);
  await page.keyboard.press("Enter");
  await get(() => {
    window.livePlane = viewer.model;
  });
  const mixed = await packet();
  await click("nav-experiment");
  assert(await same());
  assert.deepEqual(await packet(), mixed);
  assert.match(await page.innerText("#expHint"), /不同/);
  assert.equal(await page.inputValue("#exp-length"), "112");
  await page.focus("#exp-diameter");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("48");
  await page.keyboard.press("Enter");
  assert(await get(() => Lab.design.rotors.every((r) => r.diameter === 48)));
  await click("editRotor");
  await click("undo");
  assert.deepEqual(await packet(), mixed);
  await click("nav-experiment");
  await fill("exp-diameter", 51);
  assert(
    await get(() =>
      viewer.model.rotors.every(
        (r) => r.settings.diameter === 51 && r.sweep > 0.0509 && r.sweep < 0.0511,
      ),
    ),
  );
  await page.keyboard.press("Escape");
  assert.deepEqual(await packet(), mixed);
  const slider = await page.locator("#expShape input[type=range]").last().boundingBox();
  await page.mouse.move(slider.x + slider.width * 0.62, slider.y + slider.height / 2);
  await page.mouse.down();
  await page.mouse.move(slider.x + slider.width * 0.83, slider.y + slider.height / 2);
  assert(await get(() => viewer.model.rotors.every((r) => r.settings.diameter > 50)));
  await page.mouse.up();
  await fill("exp-diameter", 50);
  const height = async () => parseFloat(await page.innerText("#altitude b"));
  const before = await height();
  await fill("exp-load", 8);
  assert((await height()) < before);
  assert.equal(await get(() => Lab.inputs.load), 0.008);
  const drag = await page.innerText("#drag b");
  await fill("exp-cd", 1.35);
  assert.notEqual(await page.innerText("#drag b"), drag);
  assert.equal(await get(() => Lab.inputs.source), "manual");
  await click("auto");
  assert.equal(await get(() => Lab.inputs.source), "estimate");
  await fill("exp-wind", 9);
  await page.keyboard.press("Enter");
  await page.hover("#altitude svg");
  assert.match(await page.innerText("#traceCaption"), /5\.0 s.*基准.*差/);
  await shot("shared-experiment");
  const saved = await download("save");
  assert.deepEqual(saved, await packet());
  await select("EVT-02");
  assert.deepEqual(await packet(), wing);
  await fleet();
  await select("UAV-01");
  await click("nav-experiment");
  assert.deepEqual(await packet(), saved);
  await fill("exp-drive", "-8");
  assert.equal(await page.getAttribute("#exp-drive", "aria-invalid"), "true");
  await page.keyboard.press("Escape");
  assert.deepEqual(await packet(), saved);
  await fill("exp-drive", 0);
  assert(await page.isDisabled("#run"));
  assert.match(await page.innerText("#notice"), /禁止试飞/);
  assert.match(await page.innerText("#altitude b"), /—/);
  await click("reset");
  await click("planConfirm");
  assert.equal(await height(), 160.02);
  await select("EVT-02");
  await fill("exp-length", 117);
  await load(saved);
  await page.waitForFunction(() => Lab.inputs.load === 0.008);
  assert.deepEqual(await packet(), saved);
  await select("EVT-02");
  assert.equal(await page.inputValue("#exp-length"), "117");
  await select("UAV-01");
  assert.deepEqual(await packet(), saved);
  await load({ ...saved, parameters: { ...saved.parameters, rotors: [] } });
  await page.waitForFunction(() =>
    document.querySelector("#notice").textContent.includes("未载入"),
  );
  assert.deepEqual(await packet(), saved);
  await click("nav-metrics");
  assert.equal(await page.inputValue("#lab-load"), "0.008");
  await fill("lab-drive", 120);
  await click("nav-experiment");
  assert.equal(await page.inputValue("#exp-drive"), "120");
  await click("reset");
  await click("planConfirm");
  for (const key of ["load", "drive"]) {
    await page.selectOption("#axis", key);
    await click("run");
    await page.waitForSelector("#rows tbody tr");
    const report = await page.innerText("#report");
    console.log(key, report);
    assert.match(report, /终值一致/);
    assert.equal(await page.locator("#rows tbody tr").count(), 512);
    assert.equal(await page.innerText("#rows tbody tr:first-child td:nth-child(4)"), "160.02");
    if (key === "drive") await shot("shared-batch");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("#rows").childElementCount);
  }
  const base = await packet();
  const legacy = {
    schema_version: 1,
    module: "04-training",
    scenario_id: "vertical",
    seed: 42,
    parameters: {
      n: 4,
      r: 0.32,
      d: 0.28,
      mass: 2,
      load: 0.5,
      force: 8,
      cd: 1,
      area: 0.116,
      manual: false,
    },
  };
  await load(legacy);
  await page.waitForSelector("#archive[open]");
  assert.match(await page.innerText("#legacyResult"), /78.293/);
  assert.equal(await page.inputValue("#old-area"), "0.116");
  await fill("old-force", 1);
  assert.match(await page.innerText("#legacyResult"), /高度 0.000/);
  await page.keyboard.press("Escape");
  await load({ ...legacy, parameters: { ...legacy.parameters, n: 6, r: 0.42, mass: 3 } });
  await page.waitForSelector("#archive[open]");
  const value = await page.innerText("#legacyResult");
  await fill("old-cd", 2);
  assert.notEqual(await page.innerText("#legacyResult"), value);
  await fill("old-area", 0.22);
  const old = await download("oldSave");
  assert.equal(old.parameters.manual, true);
  assert.equal(old.parameters.area, 0.22);
  await fill("old-d", 0.5);
  assert(await page.isDisabled("#oldSave"));
  await fill("old-d", 0.3);
  await fill("old-mass", -2);
  assert(await page.isDisabled("#oldSave"));
  await page.keyboard.press("Escape");
  await load(old);
  await page.waitForSelector("#archive[open]");
  assert.equal(await page.inputValue("#old-area"), "0.22");
  await page.keyboard.press("Escape");
  assert.deepEqual(await packet(), base);
  await page.goto(require("url").pathToFileURL(path.join(__dirname, "experiment.html")).href);
  await page.waitForSelector("#exp-length");
  assert.equal(await get(() => Lab.page), "experiment");
  await layout();
  await fleet();
  assert.equal(await page.innerText("#code"), "UAV-01");
  console.log(
    "Shared aircraft, current designs, 6 viewports, JSON and legacy numeric replay passed",
  );
};
