const assert = require("node:assert/strict");
const { join } = require("node:path");
module.exports = async function testEditor(page) {
  const click = (s) => page.click(s);
  const model = (id) => click('[data-id="' + id + '"]');
  const choose = (n) => click('[data-unit="' + n + '"]');
  const shape = (name) => click('[data-shape="' + name + '"]');
  const scope = (name) => click('[data-scope="' + name + '"]');
  const selected = async () =>
    Number(await page.getAttribute("#tree [aria-pressed=true]", "data-unit"));
  const enter = async (k, v) => {
    await page.fill("#" + k, String(v));
    await page.press("#" + k, "Enter");
  };
  const state = () =>
    page.evaluate(() =>
      viewer.model.rotors.map((r) => ({
        ...r.settings,
        position: r.node.position.toArray(),
        axis: r.axis.toArray(),
        sign: r.sign,
        highlighted: r.node.material.emissive.getHex() !== 0,
        original: r.node.geometry === r.stock.geometry && r.node.material === r.stock.material,
        links: r.node.children.filter((c) => c.visible).length,
        mirror: r.mirror,
      })),
    );
  const shot = async (name) => {
    await page.mouse.move(1, 1);
    await page.screenshot({ path: join(__dirname, "outputs/test/" + name + ".png") });
  };
  async function layout() {
    const over = await page.evaluate(() =>
      [document.documentElement, ...document.querySelectorAll(".profile,.fleet,#editor")].map(
        (el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight],
      ),
    );
    assert.deepEqual(
      over,
      Array.from({ length: 4 }, () => [0, 0]),
      JSON.stringify([page.viewportSize(), over]),
    );
  }
  // Project real mesh points into the viewport. Playwright dispatches mouse
  // events on the page, with no direct call to the selection handler.
  async function target(n, where = "hub") {
    return page.evaluate(
      ([n, where]) => {
        const r = viewer.model.rotors[n - 1],
          node = r.node;
        const box = document.getElementById("viewport").getBoundingClientRect();
        const p = new THREE.Vector3();
        if (where === "blade") {
          const pos = node.geometry.attributes.position;
          let best = Infinity,
            ix;
          for (let j = 0; j < pos.count; j++) {
            p.fromBufferAttribute(pos, j);
            const score = Math.abs(p.length() / r.sweep - 0.36) + Math.abs(p.y / r.sweep - 0.36);
            if (score < best) {
              best = score;
              ix = j;
            }
          }
          // Use the centre of a triangle rather than the silhouette.
          const idx = node.geometry.index.array;
          const start = Math.floor(idx.indexOf(ix) / 3) * 3;
          p.set(0, 0, 0);
          for (let k = 0; k < 3; k++)
            p.add(new THREE.Vector3().fromBufferAttribute(pos, idx[start + k]));
          node.localToWorld(p.divideScalar(3));
        } else {
          node.getWorldPosition(p);
          if (where === "arm") p.z += 0.75;
        }
        p.project(viewer.camera);
        return [box.x + ((1 + p.x) * box.width) / 2, box.y + ((1 - p.y) * box.height) / 2];
      },
      [n, where],
    );
  }
  const clickPoint = async (n, where) => page.mouse.click(...(await target(n, where)));
  async function track() {
    await page.evaluate(() => {
      const resources = new Set();
      viewer.model.root.traverse((obj) => {
        if (obj.geometry) {
          resources.add(obj.geometry);
          resources.add(obj.material);
        }
      });
      for (const r of viewer.model.rotors) {
        resources.add(r.stock.geometry);
        resources.add(r.stock.material);
      }
      window.toDispose = resources.size;
      for (const res of resources) res.addEventListener("dispose", () => window.toDispose--);
    });
  }
  for (const [id, pairs] of [
    ["UAV-01", [4, 3, 2, 1]],
    ["EVT-01", [2, 1, 4, 3]],
    ["EVT-02", [7, 8, 5, 6, 3, 4, 1, 2, null]],
  ]) {
    await model(id);
    if (id !== "UAV-01") assert.equal(await page.evaluate(() => window.toDispose), 0);
    const original = await state();
    assert.deepEqual(
      original.map((r) => r.mirror),
      pairs,
    );
    assert(original.every((r) => r.original && !r.highlighted && r.rpm === 24));
    const memory = await page.evaluate(() => ({ ...viewer.renderer.info.memory }));
    await click('[data-view="top"]');
    await clickPoint(2);
    assert.equal(await selected(), 2, id + " hub");
    await layout();
    const [x, y] = await target(1);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 25, y + 8, { steps: 3 });
    await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.up();
    assert.equal(await selected(), 2, "drag returned to start");
    await click('[data-view="top"]');
    await choose(1);
    assert((await state()).every((r, i) => r.highlighted === (i === 0)));
    await scope("pair");
    for (let n = 1; n <= pairs.length; n++) {
      if (!pairs[n - 1] || pairs[n - 1] < n) continue;
      await choose(n);
      await shape("wide");
      const units = await state();
      assert.deepEqual(
        units.map((r) => r.style),
        units.map((_, i) => ([n, pairs[n - 1]].includes(i + 1) ? "wide" : null)),
      );
      await click("#factory");
      assert((await state()).every((r) => r.original));
    }
    await choose(1);
    await scope("one");
    assert(!(await page.isDisabled("#undo")));
    await page.fill("#width", "8");
    await page.press("#width", "Escape");
    assert((await state())[0].original);
    await enter("rpm", 0);
    assert((await state())[0].original);
    await click("#spin");
    await page.waitForFunction(() => viewer.model.rotors[1].angle > 0.15);
    assert.equal(await page.evaluate(() => viewer.model.rotors[0].angle), 0);
    await shape("straight");
    await enter("count", 3);
    const identity = () => page.evaluate(() => viewer.model.rotors[0].node.geometry.uuid);
    const idBefore = await identity();
    await enter("pitch", 13);
    assert.equal(await identity(), idBefore);
    const s = await state();
    assert.equal(s[0].count, 3);
    assert.equal(s[0].pitch, 13);
    assert(s[0].links === 0 && !s[0].original && s.slice(1).every((r) => r.original));
    await enter("rpm", 32);
    await page.waitForFunction(() => viewer.model.rotors[0].angle > 0.1);
    await click("#spin");
    await click("#near");
    await layout();
    if (id === "UAV-01") {
      const previous = await state();
      await enter("diameter", -3);
      await enter("count", 88);
      await enter("width", 1000);
      await enter("pitch", -1);
      await enter("rpm", 800);
      assert.deepEqual(await state(), previous);
      await enter("diameter", 33);
      await enter("count", 6);
      await enter("width", 7.2);
      await enter("pitch", 0);
      await enter("rpm", 120);
      await enter("diameter", "");
      const u = (await state())[0];
      assert.deepEqual([u.diameter, u.width, u.count, u.pitch, u.rpm], [33, 7.2, 6, 0, 120]);
      assert.equal(await page.inputValue("#diameter"), "33");
      await click("#factory");
      await shape("slim");
      await page.locator("#fields input[type=range]").first().press("ArrowRight");
      assert.equal((await state())[0].count, 3);
      await shot("UAV-01-edit");
      await click("#overview");
      await click("#inspect");
      const zoom = await page.innerText("#percent");
      await click("#power");
      assert.equal(await page.innerText("#percent"), zoom);
    }
    if (id === "EVT-01") {
      await scope("pair");
      await shape("wide");
      await enter("count", 5);
      await enter("diameter", 10200);
      await shot("EVT-01-edit");
      await enter("count", 6);
      await enter("diameter", 12000);
      assert(
        await page.evaluate(() => {
          const r = viewer.model.rotors[0],
            p = new THREE.Vector3();
          const pos = r.node.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            p.fromBufferAttribute(pos, i).applyMatrix4(r.node.matrixWorld).project(viewer.camera);
            if (Math.abs(p.y) > 0.74) return false;
          }
          return true;
        }),
      );
    }
    if (id === "EVT-02") {
      await choose(5);
      await scope("pair");
      await shape("swept");
      await enter("count", 4);
      await enter("width", 305);
      await shot("EVT-02-edit");
      assert.notEqual(Math.abs(original[4].position[1]), Math.abs(original[2].position[1]));
      await choose(9);
      assert(await page.isDisabled('[data-scope="pair"]'));
      assert.equal(await page.getAttribute('[data-scope="one"]', "aria-pressed"), "true");
      await shape("wide");
      await shot("EVT-02-tail");
      await scope("all");
      await choose(1);
      await enter("diameter", 3053);
      await enter("width", 240);
      await choose(9);
      await enter("pitch", 11);
      const after = await state();
      assert(
        after.slice(0, 8).every((r) => r.diameter === 3053 && r.width === 240 && r.pitch === 11),
      );
      assert.deepEqual(
        [after[8].diameter, after[8].width, after[8].count, after[8].style],
        [2747, 170, 6, "wide"],
      );
    }
    await scope("all");
    const prior = await state();
    await shape("swept");
    await click("#undo");
    assert.deepEqual(await state(), prior);
    await shape("swept");
    const slider = await page
      .locator("#fields .field")
      .nth(3)
      .locator("input[type=range]")
      .boundingBox();
    const groupBefore = await state();
    await page.mouse.move(slider.x + 5, slider.y + slider.height / 2);
    await page.mouse.down();
    await page.mouse.move(slider.x + slider.width - 6, slider.y + slider.height / 2, { steps: 6 });
    await page.mouse.up();
    assert((await state()).every((u) => u.pitch === 15));
    await click("#undo");
    assert.deepEqual(await state(), groupBefore);
    await enter("rpm", 0);
    await click("#spin");
    assert.equal(await page.getAttribute("#spin", "aria-pressed"), "false");
    assert.match(await page.innerText("#motion"), /调高转速/);
    const frame = await page.evaluate(() => viewer.renderer.info.render.frame);
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => viewer.renderer.info.render.frame), frame);
    await enter("rpm", 48);
    await click("#spin");
    const before = await page.evaluate(() => viewer.model.rotors.map((r) => r.angle));
    await page.waitForFunction(
      (a) => viewer.model.rotors.every((r, i) => r.angle !== a[i]),
      before,
    );
    assert(
      await page.evaluate(() =>
        viewer.model.rotors.every((r) => {
          const expected = new THREE.Quaternion().setFromAxisAngle(r.axis, r.sign * r.angle);
          return r.node.quaternion.angleTo(expected) < 1e-6 && r.settings.rpm === 48;
        }),
      ),
    );
    const full = await state();
    assert(
      full.every(
        (r, i) =>
          !r.original && r.style === "swept" && r.links === 0 && r.sign === original[i].sign,
      ),
    );
    for (const k of ["axis", "position"])
      assert.deepEqual(
        full.map((r) => r[k]),
        original.map((r) => r[k]),
      );
    await click("#factory");
    assert.equal(await page.getAttribute("#spin", "aria-pressed"), "false");
    await click("#overview");
    assert.deepEqual(await state(), original);
    assert.deepEqual(await page.evaluate(() => ({ ...viewer.renderer.info.memory })), memory);
    await click("#power");
    await scope("all");
    await shape("wide");
    const stable = await page.evaluate(() => viewer.renderer.info.memory.geometries);
    await page.evaluate(() => {
      for (let i = 0; i < 12; i++)
        document.querySelector('[data-shape="' + (i % 2 ? "slim" : "straight") + '"]').click();
    });
    assert.equal(await page.evaluate(() => viewer.renderer.info.memory.geometries), stable);
    for (const [width, height] of [
      [1366, 768],
      [1280, 720],
      [960, 540],
    ]) {
      await page.setViewportSize({ width, height });
      await layout();
    }
    await click("#resetView");
    await layout();
    if (id === "EVT-02") {
      await click("#factory");
      await scope("one");
      await click('[data-view="top"]');
      for (const n of [1, 3, 5, 7]) {
        await clickPoint(n);
        assert.equal(await selected(), n, "forward support " + n);
      }
      await clickPoint(1, "arm");
      assert.equal(await selected(), 7, "distant arm must not select");
      await choose(5);
      await scope("pair");
      await shape("swept");
      await enter("count", 4);
      await click("#near");
    }
    if (id === "UAV-01") {
      await choose(1);
      await click('[data-view="top"]');
      await clickPoint(3, "blade");
      assert.equal(await selected(), 3);
    }
    await layout();
    await shot(id + "-edit-small");
    await page.setViewportSize({ width: 1440, height: 860 });
    await click("#spin");
    await track();
    console.log(
      id,
      "picking, mirror, spin edits, stock recovery, replacement memory",
      stable,
      "layouts passed",
    );
  }
  await model("UAV-01");
  assert.equal(await page.evaluate(() => window.toDispose), 0);
  await require("./test-reset.cjs")(page);
  assert.equal(await page.getAttribute("#spin", "aria-pressed"), "false");
  assert.deepEqual(await page.evaluate(() => ({ ...viewer.renderer.info.memory })), {
    geometries: 16,
    textures: 2,
  });
};
