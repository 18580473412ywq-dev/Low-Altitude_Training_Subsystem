module.exports = async ({ assert, page, small, large, click, fill, model, get, shot }) => {
  const run = async () => {
    await click("search");
    await page.waitForSelector("#search:enabled");
    const info = await page.innerText("#countGrid");
    console.log(info, await page.innerText("#bench"), await page.innerText("#scanStatus"));
    assert.match(info, /串并行校验一致/);
  };
  const apply = () => page.locator("#ranking button").first().click();
  const open = () => click("nav-scan");
  await click("nav-tests");
  await click("startTrials");
  await open();
  await fill("low", -2);
  assert(await page.isDisabled("#search"));
  await fill("low", 150);
  assert(await page.isDisabled("#search"));
  await fill("low", "");
  assert(await page.isDisabled("#search"));
  await fill("low", 0);
  await fill("high", 0);
  await run();
  assert.equal(await page.locator("#ranking button").count(), 0);
  assert.match(await page.innerText("#scanStatus"), /无可行/);
  await fill("low", 50);
  await fill("high", 130);
  await get(() => {
    Lab.$("search").click();
    Lab.$("stopSearch").click();
  });
  await page.waitForSelector("#search:enabled");
  assert.match(await page.innerText("#scanStatus"), /取消/);
  await run();
  assert.match(await page.innerText("#bench"), /11107 \/ 13923/);
  await page.click("#exclusions summary");
  assert.match(await page.innerText("#explanation"), /结构限位 819.*升力裕量不足 1997/);
  await page.click("#exclusions summary");
  await shot("v09-optimized");
  const start = await get(() => Lab.params());
  const pos = await get(() => viewer.model.rotors[0].node.position.toArray());
  await page.selectOption("#goal", "height");
  const top = await page.locator("#ranking tr").nth(1).locator("td").allInnerTexts();
  await apply();
  const changed = await get(() => ({
    p: Lab.params(),
    proof: Lab.proof,
    position: viewer.model.rotors[0].node.position.toArray(),
    result: Lab.result,
    height: runTrials(aero, Lab.base, Lab.design).datasets[2].values[1],
  }));
  console.log("model", pos, changed.position, top, changed.height);
  assert.equal(changed.proof, null);
  assert.notDeepEqual(pos, changed.position);
  assert.deepEqual(changed.result.issues, []);
  assert(
    Math.abs(+top[4] - changed.height) < 0.03 && Math.abs(+top[2] - changed.result.minutes) < 0.01,
  );
  await open();
  assert.equal(await page.locator("#ranking button").count(), 0);
  await click("undoScan");
  assert.deepEqual(await get(() => Lab.params()), start);
  assert.deepEqual(await get(() => viewer.model.rotors[0].node.position.toArray()), pos);
  await click("power");
  await page.click('[data-scope="all"]');
  await fill("diameter", 56);
  await page.keyboard.press("Enter");
  await click("structure");
  await page.click('[data-key="shield"][data-option="guard"]');
  await open();
  assert.deepEqual(
    await get(() => [Lab.design.requested.length, Lab.design.frame.length]),
    [100, 108],
  );
  await run();
  await apply();
  assert(
    await get(
      () =>
        Lab.design.frame.length >= 108 &&
        !Lab.result.issues.length &&
        Lab.design.frame.length === Lab.design.requested.length,
    ),
  );
  await shot("v09-applied");
  await click("quickUndo");
  assert.deepEqual(
    await get(() => [Lab.design.requested.length, Lab.design.frame.length]),
    [100, 108],
  );
  await open();
  await click("resetScan");
  await click("planConfirm");
  assert.deepEqual(await get(() => Lab.params()), start);
  await small();
  for (const id of ["EVT-01", "EVT-02"]) {
    await model(id);
    await open();
    await page.selectOption("#density", id === "EVT-02" ? "2" : "0");
    await run();
    assert.equal(await page.locator("#ranking button").count(), 5);
    if (id === "EVT-02") {
      assert.match(await page.innerText("#bench"), /53266 \/ 76725/);
      await shot("v09-optimized-small");
    }
    await page.selectOption("#goal", "power");
    await apply();
    assert(await get(() => Lab.result.issues.length === 0 && Lab.inputs.drive === 130));
    await click("nav-metrics");
    await fill("lab-wind", 5);
    await open();
    assert(await page.isDisabled("#undoScan"));
    assert.equal(await page.locator("#ranking button").count(), 0);
    await get(() => {
      Lab.$("search").click();
      Lab.open("fleet");
    });
  }
  await large();
  await open();
  await get(() => {
    window.originalWorker = window.Worker;
    window.Worker = class {
      constructor() {
        throw Error("Worker 不可用");
      }
    };
    Lab.$("search").click();
    window.Worker = window.originalWorker;
  });
  await page.waitForSelector("#search:enabled");
  assert.match(await page.innerText("#scanStatus"), /不可用/);
  await get(() => {
    let created = 0;
    window.Worker = class extends window.originalWorker {
      constructor(url) {
        super(url);
        if (++created === 2)
          this.addEventListener("message", (e) => {
            e.data.data[1] += 1;
          });
      }
    };
    Lab.$("search").click();
  });
  await page.waitForSelector("#search:enabled");
  await get(() => {
    window.Worker = window.originalWorker;
  });
  assert.match(await page.innerText("#scanStatus"), /校验未通过/);
  assert.equal(await page.locator("#ranking button").count(), 0);
  await run();
};
