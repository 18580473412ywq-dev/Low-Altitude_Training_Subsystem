const fs = require("node:fs"), path = require("node:path");
const { chromium } = require(require.resolve("playwright-core", {
  paths: [__dirname, path.resolve(__dirname, "../01-scene"), path.dirname(process.execPath)],
}));

// Hash the live vertex arrays independently of the serialized dimensions.
function snapshot() {
  function checksum(mesh) {
    const a = mesh.geometry.attributes.position.array;
    let h = 0;
    for (const v of new Uint32Array(a.buffer, a.byteOffset, a.length))
      h = Math.imul(h ^ v, 16777619);
    return [a.length, h];
  }
  const wing = viewer.model.body.getObjectByName("Wing_1");
  return {
    params: Lab.params(),
    rotors: viewer.model.rotors.map((r) => [r.sweep, ...checksum(r.node)]),
    wing: wing && checksum(wing),
  };
}

module.exports = async ({ assert, page, context, file, large, click, fill, model, get, shot, load, download }) => {
  const enter = async (id, v) => {
    await fill(id, v);
    await page.keyboard.press("Enter");
  };
  const ready = (p) => p.waitForFunction(() => !!window.labState?.drafts);
  const reload = async () => { await page.reload(); await ready(page); };
  const pick = (name) => page.selectOption("#planPick", name);
  const fleet = () => page.click("nav a:first-child");
  const state = () => get(snapshot);
  const confirm = () => click("planConfirm");
  const manage = async (id) => { await click("planManage"); await click(id); };
  const key = await get(() => "04.design.v1:" + location.pathname + ":UAV-01");
  const raw = () => page.evaluate((k) => localStorage.getItem(k), key);
  const saved = () => page.waitForFunction(() => Lab.$("saveState").textContent === "已自动保存");
  const before = await state();
  assert.equal(before.params.id, "UAV-01");
  await click("structure");
  await page.click('[data-key="shield"][data-option="guard"]');
  await click("power");
  await page.click('[data-scope="all"]');
  await enter("diameter", 56);
  const guarded = await state();
  assert.equal(guarded.params.frame.length, 108);
  assert.equal(guarded.params.requested.length, 100);
  await reload();
  assert.deepEqual(await state(), guarded);
  await click("power");
  await fill("diameter", 40);
  await fill("diameter", 77);
  await page.keyboard.press("Tab");
  assert.deepEqual(await state(), guarded);
  await click("baseline");
  await confirm();
  assert.deepEqual(await state(), before);
  await click("power");
  await page.click('[data-shape="swept"]');
  await enter("diameter", 50);
  await click("structure");
  await page.click('[data-key="battery"][data-option="large"]');
  const a = await state();
  assert.notDeepEqual(before.rotors[0], a.rotors[0]);
  assert.deepEqual(before.rotors.slice(1), a.rotors.slice(1));
  await click("planSave");
  await enter("planName", "A");
  await click("nav-experiment");
  await enter("exp-load", 4);
  await enter("exp-drive", 120);
  await click("planSaveAs");
  await enter("planName", "A");
  assert.match(await page.innerText("#planError"), /同名/);
  await enter("planName", "B");
  const b = await state();
  assert.equal(b.params.inputs.load, 0.004);
  await pick("A");
  assert.deepEqual(await state(), a);
  assert.equal(await page.inputValue("#exp-load"), "0");
  await pick("B");
  assert.deepEqual(await state(), b);
  assert.equal(await page.inputValue("#exp-load"), "4");
  await fleet();
  await model("EVT-02");
  const stock = await state();
  await click("structure");
  await page.click('[data-panel="wing"]');
  await enter("span", 119);
  await click("power");
  await page.click('[data-unit="9"]');
  await page.click('[data-shape="wide"]');
  const wing = await state();
  assert.equal(wing.params.frame.span, 119);
  assert.notDeepEqual(wing.wing, stock.wing);
  assert.notDeepEqual(wing.rotors[8], stock.rotors[8]);
  await model("EVT-01");
  await click("nav-experiment");
  await enter("exp-wind", 9);
  await model("UAV-01");
  await get(() => { window.samePlane = viewer.model; });
  await model("UAV-01");
  assert(await get(() => viewer.model === window.samePlane));
  assert.deepEqual(await state(), b);
  await reload();
  assert.deepEqual(await state(), b);
  await model("EVT-02");
  assert.deepEqual(await state(), wing);
  await model("EVT-01");
  assert.equal(await page.inputValue("#exp-wind"), "9");
  await model("UAV-01");
  await saved();
  const old = await raw();
  await fill("exp-load", 7);
  await page.waitForTimeout(300);
  assert.equal(await raw(), old);
  await page.keyboard.press("Escape");
  await fill("exp-load", 9);
  await fill("exp-load", 999);
  await page.keyboard.press("Tab");
  await saved();
  assert.deepEqual(await state(), b);
  assert.equal(await raw(), old);
  await enter("exp-wind", 7);
  await pick("A");
  await click("planCancel");
  assert.equal(await page.inputValue("#exp-wind"), "7");
  await manage("planReload");
  await confirm();
  assert.deepEqual(await state(), b);
  await manage("planCopy");
  await enter("planName", "C");
  await pick("C");
  await enter("exp-load", 5);
  await click("planSave");
  await confirm();
  await manage("planRename");
  const long = "复合工况载荷与验证方案".repeat(3).slice(0,32);
  await enter("planName", long);
  await pick("A");
  await pick(long);
  assert.equal(await page.inputValue("#exp-load"), "5");
  await large();
  await fleet();
  for (const [width, height] of [[960,540],[1024,600],[1280,720],[1366,768],[1440,860],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    for (const name of ["fleet", "experiment", "metrics"]) {
      if (name === "fleet") await fleet();
      else await click("nav-" + name);
      const overflow = await get(() =>
        ["html", ".fleet", "#experiment", "#stage", "#traces", "#labContent", ".sheet"]
          .flatMap((sel) => [...document.querySelectorAll(sel)].filter((el) => el.clientWidth)
            .map((el) => [sel, el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight])));
      assert(overflow.every(([sel, x, y]) => x <= 1 && (y <= 1 || sel === "#labContent")), width + JSON.stringify(overflow));
      if (width === 960 || width === 1440) await shot("v11-after-" + name + "-" + width);
    }
    await fleet();
    await click("planManage");
    if (width === 960) await shot("v11-manage-960");
    await page.keyboard.press("Escape");
  }
  await large();
  await manage("planDelete");
  await click("planCancel");
  assert.equal(await page.inputValue("#planPick"), long);
  await manage("planDelete");
  await confirm();
  assert.equal(await page.inputValue("#planPick"), "");
  assert.equal(await get(() => Lab.inputs.load), 0.005);
  await click("baseline");
  await click("planCancel");
  assert.equal(await get(() => Lab.inputs.load), 0.005);
  await click("baseline");
  await confirm();
  assert.deepEqual(await state(), before);
  await pick("A");
  assert.deepEqual(await state(), a);
  await pick("B");
  await model("EVT-02");
  assert.deepEqual(await state(), wing);
  await model("UAV-01");
  assert.deepEqual(await state(), b);
  await click("nav-tests");
  await click("startTrials");
  assert(await get(() => Lab.proof.validation.datasets.length === 6));
  await fleet();
  await get(() => { window.proofBefore = Lab.proof; });
  await model("UAV-01");
  assert(await get(() => !!Lab.proof && window.proofBefore === Lab.proof));
  await click("nav-tests");
  await fill("lab-direction", 35);
  await page.keyboard.press("Escape");
  assert(await get(() => !!Lab.proof && !Lab.$("saveRun").disabled));
  await click("nav-metrics");
  await fill("lab-wind", 2);
  await page.keyboard.press("Escape");
  assert(await get(() => !!Lab.proof));
  await enter("lab-wind", 3);
  assert.equal(await get(() => Lab.proof), null);
  await enter("lab-drive", 0);
  assert.match(await page.innerText("#labId"), /已改/);
  await reload();
  await click("nav-metrics");
  assert(await page.isDisabled("#flyCheck"));
  assert.equal(await get(() => Lab.inputs.drive), 0);
  const bad = await download("draftSave");
  bad.parameters.rotors[0].width = -1;
  await load("draftLoad", bad);
  await page.waitForFunction(() => Lab.$("draftStatus").textContent.includes("未载入"));
  assert.equal(await get(() => Lab.inputs.drive), 0);
  const legacy = await download("draftSave");
  legacy.parameters = structuredClone(a.params);
  delete legacy.parameters.requested;
  await load("draftLoad", legacy);
  await page.waitForFunction(() => Lab.$("draftStatus").textContent.includes("已重载"));
  assert.deepEqual(await state(), a);
  await fleet();
  await pick("B");
  await confirm();
  assert.deepEqual(await state(), b);
  console.log("A/B and wing mesh", a.rotors[0], wing.wing, wing.rotors[8]);

  for (const mode of ["quota", "disabled"]) {
    const tab = await context.newPage();
    await tab.addInitScript((mode) => {
      if (mode === "disabled") Object.defineProperty(window, "localStorage", {
        get() { throw new DOMException("disabled", "SecurityError"); },
      });
      else Storage.prototype.setItem = () => { throw new DOMException("quota", "QuotaExceededError"); };
    }, mode);
    await tab.goto(file("index.html"));
    await ready(tab);
    await tab.click("#nav-experiment");
    await tab.fill("#exp-load", "8");
    await tab.keyboard.press("Enter");
    await tab.waitForTimeout(300);
    assert.match(await tab.innerText("#saveState"), /未保存.*JSON/);
    const [dl] = await Promise.all([tab.waitForEvent("download"), tab.click("#save")]);
    assert.equal(JSON.parse(fs.readFileSync(await dl.path())).parameters.inputs.load, 0.008);
    if (mode === "disabled") {
      await tab.fill("#exp-drive", "0");
      await tab.fill("#exp-load", "100");
      await tab.click("#nav-metrics");
      await tab.fill("#lab-offset", "100");
      await tab.keyboard.press("Enter");
      for (const [width, height] of [[960,540],[1024,600],[1280,720],[1366,768]]) {
        await tab.setViewportSize({ width, height });
        for (const section of ["experiment","metrics","fleet"]) {
          await tab.evaluate((name) => Lab.open(name), section);
          const ok = await tab.evaluate(() =>
            [...document.querySelectorAll("html,header,#experiment,#labContent,.sheet,#saveState,.fleet")]
              .every((e) => !e.clientWidth || (e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)));
          assert(ok, "storage warning " + section + " " + width);
          if (width === 960)
            await tab.screenshot({ path: path.join(__dirname, "outputs", "v11-block-" + section + ".png") });
        }
      }
    }
    await tab.close();
  }
  const good = await raw();
  assert.deepEqual(JSON.parse(good).draft, b.params);
  for (const bad of ["{", good.replace('"length":100', '"length":103')]) {
    assert.notEqual(bad, good);
    await page.evaluate(([k,v]) => localStorage.setItem(k, v), [key, bad]);
    await reload();
    assert.match(await page.innerText("#saveState"), /未保存.*损坏/);
    await click("nav-experiment");
    await enter("exp-load", 8);
    await model("EVT-02");
    await model("UAV-01");
    assert.equal(await page.inputValue("#exp-load"), "8");
    assert.equal(await raw(), bad);
    await page.evaluate(([k,v]) => {
      localStorage.setItem(k,v);
      localStorage.setItem(k.replace("UAV-01","last"),"UAV-01");
    }, [key, good]);
    await reload();
    assert.deepEqual(await state(), b);
  }
  await restart(assert, file, a, b, ready);
};

async function restart(assert, file, a, b, ready) {
  const out = path.join(__dirname, "outputs");
  const dir = fs.mkdtempSync(path.join(out, "v11-profile-"));
  const errors = [];
  try {
    for (let pass = 0; pass < 2; pass++) {
      const c = await chromium.launchPersistentContext(dir, {
        channel: "msedge", offline: true, args: ["--enable-unsafe-swiftshader"],
      });
      try {
        const p = c.pages()[0];
        p.on("pageerror", (e) => errors.push(e.message));
        p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
        p.on("request", (r) => { if (/^https?:|^wss?:/.test(r.url())) errors.push(r.url()); });
        await p.goto(file("index.html"));
        await ready(p);
        if (!pass) {
          for (const [name, d] of [["A",a],["B",b]]) {
            await p.evaluate((d) => Lab.drafts.importDesign(d), d.params);
            await p.click("#planSaveAs");
            await p.fill("#planName", name);
            await p.keyboard.press("Enter");
          }
          await p.click("#nav-experiment");
          await p.fill("#exp-load", "9");
          await p.keyboard.press("Enter");
          await p.close({ runBeforeUnload: true });
        } else {
          assert.equal(await p.inputValue("#planPick"), "B");
          assert.equal(await p.evaluate(() => Lab.inputs.load), 0.009);
          await p.selectOption("#planPick","A");
          await p.click("#planConfirm");
          assert.deepEqual(await p.evaluate(snapshot), a);
          await p.selectOption("#planPick","B");
          assert.deepEqual(await p.evaluate(snapshot), b);
          console.log("Windows file:// persistent Edge close and restart OK");
        }
      } finally {
        await c.close();
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    if (path.dirname(dir) === out && path.basename(dir).startsWith("v11-profile-"))
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
