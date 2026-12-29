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
};
