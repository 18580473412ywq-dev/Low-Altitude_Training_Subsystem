module.exports = async ({
  assert,
  page,
  small,
  large,
  click,
  fill,
  model,
  get,
  shot,
  load,
  download,
}) => {
  await click("power");
  await page.click('[data-scope="all"]');
  await fill("diameter", 51);
  const disk = await get(() => Lab.result.disk);
  assert(disk > 0.008);
  await click("structure");
  await page.click('[data-key="battery"][data-option="large"]');
  await click("nav-metrics");
  assert.equal(await page.locator("#metricsRows tr").count(), 7);
  await fill("lab-wind", 0);
  assert.equal(await get(() => Lab.result.drag), 0);
  assert.match(await page.innerText("#metricsRows"), /—/);
  await fill("lab-wind", 4);
  await fill("lab-load", 0.002);
  await shot("v05");
  await fill("lab-offset", 100);
  await fill("lab-load", 0.03);
  await fill("lab-drive", 25);
  assert(await page.isDisabled("#flyCheck"));
  assert.match(await page.innerText("#safety"), /重心.*升力/);
  const draft = await download("draftSave");
  await small();
  await shot("v05-small");
  await click("return3d");
  await model("EVT-01");
  await click("nav-metrics");
  await load("draftLoad", draft);
  await page.waitForFunction(() => Lab.design.id === "UAV-01");
  assert.deepEqual(await get(() => Lab.params()), draft.parameters);
  assert(await page.isDisabled("#flyCheck"));
  assert.equal(await get(() => Lab.result.disk), disk);
  const bad = structuredClone(draft);
  bad.parameters.rotors[0].width = -1;
  await load("draftLoad", bad);
  await page.waitForFunction(() =>
    document.getElementById("draftStatus").textContent.includes("未载入"),
  );
  assert.deepEqual(await get(() => Lab.params()), draft.parameters);
  await large();
  await click("return3d");
  await model("UAV-01");
  await require("./test-reset.cjs")(page);
  await click("power");
  await fill("diameter", 56);
  assert.match(await get(() => Lab.result.issues.join("")), /净距/);
  for (const id of ["EVT-01", "EVT-02"]) {
    await model(id);
    await click("nav-metrics");
    assert(!(await page.isDisabled("#flyCheck")));
    await page.selectOption("#originCd", "solver");
    assert(await page.isDisabled("#flyCheck"));
    await fill("solverRef", "Demo 04");
    await fill("lab-cd", 0.65);
    assert(!(await page.isDisabled("#flyCheck")));
    await fill("lab-drive", 999);
    assert.equal(await get(() => Lab.inputs.drive), 100);
    await click("return3d");
  }

  await model("UAV-01");
  await require("./test-reset.cjs")(page);
  await click("structure");
  await page.click('[data-key="shield"][data-option="guard"]');
  await click("power");
  await page.click('[data-scope="all"]');
  await fill("diameter", 56);
  await click("nav-metrics");
  const guarded = await download("draftSave");
  assert.equal(guarded.parameters.requested.length, 100);
  assert.equal(guarded.parameters.frame.length, 108);
  await shot("v05-limit");
  await load("draftLoad", guarded);
  await page.waitForFunction(() =>
    document.getElementById("draftStatus").textContent.startsWith("已重载"),
  );
  await click("return3d");
  await click("power");
  await page.click('[data-scope="all"]');
  await page.click('[data-shape="straight"]');
  await fill("diameter", 40);
  assert.equal(await get(() => Lab.design.frame.length), 100);
  const disk1 = await get(() => Lab.result.disk * 1e4);
  await page.click('[data-scope="pair"]');
  await fill("diameter", 50);
  const disk2 = await get(() => Lab.result.disk * 1e4);
  await page.keyboard.press("Escape");
  assert(Math.abs(disk1 - 50.27) < 0.01 && Math.abs(disk2 - 64.4) < 0.01);
  assert.equal(await get(() => Lab.result.disk * 1e4), disk1);
  console.log("Disks cm²", disk1, disk2, "arm 100→108→100");
  const legacy = structuredClone(guarded);
  delete legacy.parameters.requested;
  assert.equal(await page.evaluate((p) => Lab.check(p).requested.length, legacy.parameters), 108);
  legacy.parameters.inputs.cd = 2.9;
  await click("nav-metrics");
  await load("draftLoad", legacy);
  await page.waitForFunction(() =>
    document.getElementById("draftStatus").textContent.includes("未载入"),
  );
  await click("return3d");
  await model("EVT-02");
  await click("structure");
  await page.click('[data-key="shield"][data-option="guard"]');
  const d = await get(() => Lab.params());
  assert(d.frame.span > 100 && d.requested.span === 100);
  await page.evaluate((p) => Lab.apply(p), d);
  await click("power");
  await page.click('[data-unit="9"]');
  const prior = await get(() => Lab.result.disk);
  await fill("diameter", 2300);
  assert.equal(await get(() => Lab.result.disk), prior);
  await page.click('[data-unit="1"]');
  await page.click('[data-scope="all"]');
  await fill("diameter", 2300);
  assert.equal(await get(() => Lab.design.frame.span), 100);
};
