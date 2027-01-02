module.exports = async ({ assert, page, model, click, fill, get, shot, small, download, load }) => {
  await click("nav-metrics");
  await fill("lab-drive", 120);
  await fill("lab-load", 0.002);
  await click("nav-tests");
  await click("startTrials");
  const p = await download("saveRun");
  await click("nav-metrics");
  await click("flyCheck");
  assert.match(await page.innerText("#draftStatus"), /六项已验证/);
  await click("nav-tests");
  const ds = p.validation.datasets;
  assert.equal(ds.length, 6);
  for (const d of ds) {
    assert.equal(d.samples.length, 61);
    for (const row of d.samples) assert(row.every(Number.isFinite));
    for (let i = 1; i <= 60; i++)
      for (let j = 1; j <= 2; j++)
        assert(
          d.name === "续航"
            ? d.samples[i][j] <= d.samples[i - 1][j]
            : d.samples[i][j] >= d.samples[i - 1][j],
        );
  }
  console.log(ds.map((d) => [d.name, d.unit, ...d.values]));
  assert(ds[0].values[1] > ds[0].values[0] && ds[2].values[1] > ds[2].values[0]);
  assert(ds[5].values[1] < ds[5].values[0]);
  assert(Math.abs(ds[3].values[1] - (await get(() => Lab.result.drag))) < 1e-10);
  await page.locator("#trial-2").press("Enter");
  assert.equal(await get(() => document.activeElement.id), "trial-2");
  assert.equal(await page.innerText("#values .delta"),
    "差值 +" + await get(() => {
      const { values } = Lab.proof.validation.datasets[2];
      return Lab.fmt(values[1] - values[0]);
    }) + " " + ds[2].unit);
  await page.locator("#sample").press("ArrowLeft");
  assert.equal(await page.inputValue("#sample"), "29");
  const box = await page.locator("#plot svg").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  assert.equal(await page.inputValue("#sample"), "28");
  console.log("cursor", await page.innerText("#readout"));
  await shot("v07-cursor");
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"), page.locator("#reviewRun").press("Enter"),
  ]);
  await picker.setFiles([]);
  assert.deepEqual(await download("saveRun"), p);
  await fill("lab-wind", 0);
  assert(await page.isDisabled("#saveRun"));
  assert.equal(await get(() => Lab.proof), null);
  await click("startTrials");
  assert(
    await get(() =>
      Lab.proof.validation.datasets
        .slice(3, 5)
        .every((d) => d.samples.every((a) => a[1] === 0 && a[2] === 0)),
    ),
  );
  await fill("lab-wind", 4);
  await load("importRun", p);
  await page.waitForFunction(() => !!Lab.proof);
  const old = structuredClone(p);
  delete old.validation.basis;
  delete old.model_version;
  await fill("lab-wind", 3);
  await fill("lab-wind", 4);
  await load("importRun", old);
  await page.waitForFunction(() => Lab.proof?.validation?.basis?.units?.diameter === "mm");
  assert.deepEqual(await download("saveRun"), p);
  await click("nav-metrics");
  await fill("lab-drive", 119);
  await click("nav-tests");
  await load("importRun", p);
  await page.waitForSelector("#testMsg.bad");
  assert(await page.isDisabled("#saveRun"));
  await click("nav-metrics");
  await fill("lab-drive", 0);
  await click("nav-tests");
  assert(await page.isDisabled("#startTrials"));
  await small();
  for (const id of ["EVT-01", "EVT-02"]) {
    await click("return3d");
    await model(id);
    await click("nav-tests");
    assert(await page.isDisabled("#saveRun"));
    await click("startTrials");
    await click("trial-5");
    assert.equal(
      await get(() => Lab.result.minutes),
      await get(() => Lab.proof.validation.datasets[5].values[1]),
    );
    const record = await download("saveRun");
    record.validation.datasets[0].samples[0][1] = 15;
    await load("importRun", record);
    await page.waitForSelector("#testMsg.bad");
    await click("trial-3");
  }
  assert.match(await page.innerText("#difference"), /0$/);
  await shot("v07-cursor-small");
};
