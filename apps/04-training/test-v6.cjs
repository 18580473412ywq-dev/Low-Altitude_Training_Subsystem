module.exports = async ({ assert, page, click, model, small, large, shot, get, fill }) => {
  for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
    await large();
    await model(id);
    await click("structure");
    await page.click('[data-option="guard"]');
    await click("nav-wind");
    await page.waitForFunction(() => Lab.wind?.frames > 4);
    await click("pauseWind");
    const frames = await get(() => Lab.wind.frames);
    await page.waitForTimeout(120);
    assert.equal(await get(() => Lab.wind.frames), frames);
    const state = () =>
      get(() =>
        Lab.wind.rigs.map((r) => ({
          points: r.cloud.geometry.drawRange.count,
          lines: r.lines.visible,
          visible: r.arrows.map((o) => o.visible),
          slope: r.m.root.rotation.x,
          axis: r.arrows[1].quaternion.toArray(),
          guard: r.m.structure.state.shield,
        })),
      );
    const original = await state();
    assert.equal(original[0].guard, "none");
    assert.equal(original[1].guard, "guard");
    await fill("lab-direction", 35);
    await fill("lab-alpha", 9);
    await fill("lab-wind", 6);
    const adjusted = await state();
    assert.notDeepEqual(original[0].axis, adjusted[0].axis);
    assert.deepEqual(adjusted[1].axis, adjusted[0].axis);
    assert(Math.abs(adjusted[1].slope - Math.PI / 20) < 1e-5);
    if (id === "UAV-01") await shot("v06-new");
    await fill("lab-wind", 0);
    const zero = await state();
    assert(!zero[0].lines && zero[0].points > 0 && !zero[0].visible[2]);
    await click("jets");
    assert.equal((await state())[0].points, 0);
    await click("jets");
    await fill("lab-wind", 9);
    await click("forces");
    assert(!(await state())[0].visible.some(Boolean));
    await click("forces");
    await small();
    await page.waitForTimeout(160);
    if (id === "EVT-02") {
      await shot("v06-clear");
      await fill("lab-alpha", 25);
      const residual = await get(() =>
        Math.max(
          ...Lab.wind.rigs.flatMap((r) =>
            r.jets.map((j) => Math.max(Math.abs(j.axis.dot(j.u)), Math.abs(j.axis.dot(j.v)))),
          ),
        ),
      );
      console.log("Jet plane residual", residual);
      assert(residual < 1e-8);
      assert(
        await get(() =>
          Lab.wind.rigs.every((r) => r.arrows.every((a) => !a.cone.material.depthTest)),
        ),
      );
      await page.locator("#density").press("Home");
      assert.equal((await state())[0].points, 0);
      await page.locator("#density").press("End");
      assert.equal((await state())[0].points, 4400);
    }
    await click("both");
    await click("pauseWind");
    await page.waitForFunction((f) => Lab.wind.frames > f, await get(() => Lab.wind.frames));
    await get(() => {
      window.lastWind = Lab.wind.renderer;
    });
    await click("return3d");
    const memory = await get(() => [
      Lab.wind,
      window.lastWind.info.memory.geometries,
      window.lastWind.info.memory.textures,
    ]);
    assert.deepEqual(memory, [null, 0, 0]);
    console.log(id, original[0].points, zero[0].points, "wind disposed", memory);
  }
};
