const assert = require("node:assert/strict");
const { join } = require("node:path");

// Read the rendered triangles, independent of UI labels, cached sweep and
// helper rings. Project a full orbit at the outermost vertex's radius.
function inspect() {
  const { camera, model, renderer } = viewer,
    V = THREE.Vector3;
  const units = model.rotors.map((r) => {
    const node = r.node,
      g = node.geometry,
      p = g.attributes.position,
      idx = g.index.array;
    const a = new V(),
      b = new V(),
      axis = r.axis;
    let radius = 0,
      sum = 0;
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      sum += (i + 1) * (a.x + 3 * a.y - 2 * a.z);
      radius = Math.max(radius, a.cross(axis).length());
    }
    const center = node.getWorldPosition(new V());
    const u = r.radial.clone().transformDirection(model.body.matrixWorld);
    const n = axis.clone().transformDirection(model.body.matrixWorld);
    const x = [];
    for (let j = 0; j < 360; j++)
      x.push(
        a
          .copy(u)
          .applyAxisAngle(n, (j * Math.PI) / 180)
          .multiplyScalar(radius)
          .add(center)
          .project(camera).x,
      );
    const pixels = ((Math.max(...x) - Math.min(...x)) * renderer.domElement.clientWidth) / 2;
    const cuts = [];
    if (r.kind === "micro" && !r.settings.style && r.settings.count === 2) {
      for (const side of [1, -1]) {
        const radial = r.radial.clone().multiplyScalar(side);
        const t = new V().crossVectors(axis, radial).multiplyScalar(r.sign);
        const plane = (0.75 * r.settings.diameter) / 2000,
          points = [];
        for (let i = 0; i < idx.length; i += 3)
          for (let k = 0; k < 3; k++) {
            a.fromBufferAttribute(p, idx[i + k]);
            b.fromBufferAttribute(p, idx[i + ((k + 1) % 3)]);
            const da = a.dot(radial) - plane,
              db = b.dot(radial) - plane;
            if ((da <= 0 && db > 0) || (db <= 0 && da > 0)) {
              a.lerp(b, da / (da - db));
              points.push([a.dot(t), a.dot(axis)]);
            }
          }
        points.sort((p, q) => p[0] - q[0]);
        const [y, z] = points[0],
          [y1, z1] = points.at(-1);
        cuts.push([
          Math.hypot(y1 - y, z1 - z) * 1000,
          (Math.atan2(z1 - z, y1 - y) * 180) / Math.PI,
        ]);
      }
    }
    return {
      mm: radius * 2000,
      pixels,
      sum,
      cuts,
      pivot: center.project(camera).toArray(),
      q: node.quaternion.toArray(),
      angle: r.angle,
      style: r.settings.style,
      stock: g === r.stock.geometry,
    };
  });
  return {
    units,
    camera: [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements],
    focus: document.activeElement.id,
    frame: renderer.info.render.frame,
  };
}
module.exports = async function live(page) {
  const click = (s) => page.click(s),
    read = () => page.evaluate(inspect);
  const scope = (s) => click('[data-scope="' + s + '"]');
  const shot = (s) => page.screenshot({ path: join(__dirname, "outputs/test/live-" + s + ".png") });
  const enter = async (k, v) => {
    await page.fill("#" + k, String(v));
    await page.press("#" + k, "Enter");
  };
  const near = (v, e, t = 0.01) => assert(Math.abs(v - e) < t, v + " != " + e);
  const summary = (u) => [+u.mm.toFixed(3), +u.pixels.toFixed(2)];
  const same = (a, b) => {
    assert.deepEqual(b.camera, a.camera);
    assert.deepEqual(b.units, a.units);
  };
  const pair = (before, after, d) => {
    assert.deepEqual(after.camera, before.camera);
    for (const i of [0, 3]) {
      near(after.units[i].mm, d);
      assert.deepEqual(after.units[i].pivot, before.units[i].pivot);
      assert.deepEqual(after.units[i].q, before.units[i].q);
    }
    for (const i of [1, 2]) assert.deepEqual(after.units[i], before.units[i]);
  };
  await page.setViewportSize({ width: 1440, height: 860 });
  await click('[data-id="UAV-01"]');
  await click("#power");
  await click("#near");
  const base = await read();
  await page.fill("#diameter", "40");
  const mid = await read();
  assert.equal(mid.focus, "diameter");
  assert(mid.frame > base.frame && mid.units[0].style === null);
  near(mid.units[0].mm, 40);
  assert.deepEqual(mid.camera, base.camera);
  for (const i of [0, 1]) mid.units[0].cuts[i].forEach((x, k) => near(x, base.units[0].cuts[i][k]));
  await shot("input");
  await page.keyboard.press("Escape");
  same(base, await read());
  assert(await page.isDisabled("#undo"));
  await click('[data-view="top"]');
  await click("#plus");
  await shot("top");
  await click('[data-view="side"]');
  await click("#plus");
  await shot("side");
  await click("#near");
  await scope("pair");
  const original = await read();
  await page.fill("#diameter", "40");
  await page.keyboard.type(".2");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.type("1");
  assert.equal(await page.inputValue("#diameter"), "40.12");
  const draft = await read();
  pair(original, draft, 40.12);
  await page.fill("#diameter", "65");
  assert.equal(await page.getAttribute("#diameter", "aria-invalid"), "true");
  same(draft, await read());
  await page.keyboard.press("Escape");
  same(original, await read());
  assert(await page.isDisabled("#undo"));
  await enter("diameter", 40);
  await click('[data-shape="straight"]');
  const small = await read();
  await page.fill("#diameter", "50");
  const big = await read();
  pair(small, big, 50);
  assert.equal(big.focus, "diameter");
  near(big.units[0].pixels / small.units[0].pixels, 1.25, 0.005);
  console.log(
    "Uncommitted mm / px",
    summary(mid.units[0]),
    "Straight",
    summary(small.units[0]),
    summary(big.units[0]),
  );
  await page.keyboard.press("Enter");
  await click("#undo");
  same(small, await read());
  await enter("diameter", 46.22);
  await click("#plus");
  const zoomed = await read();
  const slider = await page.locator("#fields input[type=range]").nth(1).boundingBox();
  const dragX = (d) => slider.x + 6 + ((d - 33) / 23) * (slider.width - 12);
  const y = slider.y + slider.height / 2;
  await page.mouse.move(dragX(39.93), y);
  await page.mouse.down();
  const lo = await read();
  assert(lo.frame > zoomed.frame);
  await page.mouse.move(dragX(51.6), y, { steps: 8 });
  const hi = await read();
  pair(zoomed, lo, lo.units[0].mm);
  pair(zoomed, hi, hi.units[0].mm);
  near(lo.units[0].mm, 39.93, 0.3);
  near(hi.units[0].mm, 51.6, 0.3);
  near(hi.units[0].pixels / lo.units[0].pixels, hi.units[0].mm / lo.units[0].mm, 0.006);
  assert(hi.frame > lo.frame && hi.units[0].pixels > lo.units[0].pixels + 90);
  await shot("drag");
  console.log("Held drag mm / px", summary(lo.units[0]), summary(hi.units[0]));
  await page.mouse.up();
  await click("#undo");
  same(zoomed, await read());
  await scope("all");
  await click("#factory");
  await click("#resetView");
  const clean = await read();
  await page.fill("#width", "5");
  await page.keyboard.type(".2");
  await page.keyboard.press("Enter");
  const narrow = await read();
  for (const angle of [6, 0]) {
    await page.fill("#pitch", String(angle));
    const frame = await read();
    assert.equal(frame.focus, "pitch");
    for (const u of frame.units) {
      assert.equal(u.cuts.length, 2);
      for (const [w, p] of u.cuts) {
        near(w, 5.2, 0.001);
        near(p, angle, 0.001);
      }
    }
    console.log(
      "All eight cuts at",
      angle,
      "deg",
      frame.units.flatMap((u) => u.cuts.map((a) => a.map((x) => +x.toFixed(5)))),
    );
    if (angle) await shot("pitch");
    await page.keyboard.press("Enter");
    await click("#undo");
    same(narrow, await read());
  }
  await click("#undo");
  same(clean, await read());
  await click("#spin");
  await page.waitForFunction(() => viewer.model.rotors[0].angle > 0.35);
  await click("#spin");
  const frozen = await read();
  await page.fill("#diameter", "50");
  const changed = await read();
  assert.deepEqual(frozen.camera, changed.camera);
  for (const [i, u] of changed.units.entries()) {
    assert.deepEqual(u.q, frozen.units[i].q);
    assert.equal(u.angle, frozen.units[i].angle);
    near(u.mm, 50);
  }
  await page.keyboard.press("Escape");
  same(frozen, await read());
  await click("#spin");
  await page.fill("#rpm", "36");
  await page.waitForFunction(
    (a) => viewer.model.rotors.every((r) => r.angle !== a && r.settings.rpm === 36),
    frozen.units[0].angle,
  );
  await page.keyboard.press("Escape");
  await click("#spin");
  await click('[data-id="UAV-01"]');
  await require("./test-reset.cjs")(page);
  assert.deepEqual(await page.evaluate(() => ({ ...viewer.renderer.info.memory })), {
    geometries: 16,
    textures: 2,
  });
  // An enlarged guarded rotor moves its own support. Observe the change
  // before blur, then verify that Escape restores the geometry and view.
  await click("#structure");
  await click('[data-key="shield"][data-option="guard"]');
  await click("#power");
  await click("#near");
  const guarded = await read();
  const ring = () =>
    page.evaluate(() => {
      const a = viewer.model.structure;
      return [a.state.length, a.kit.children.find((c) => c.userData.unit === 1).userData.inner];
    });
  const start = await ring();
  await page.fill("#diameter", "56");
  const guardChange = await ring(),
    enlarged = await read();
  assert(guardChange[0] > start[0] && guardChange[1] > 0.028 && guardChange[1] > start[1]);
  near(enlarged.units[0].pivot[0], 0, 1e-6);
  near(enlarged.units[0].pivot[1], 0, 1e-6);
  await page.keyboard.press("Escape");
  assert.deepEqual(await ring(), start);
  same(guarded, await read());
  console.log(
    "Guard [length %, inner m] before / during / Escape",
    start,
    guardChange,
    await ring(),
  );
  for (const id of ["EVT-01", "EVT-02"]) {
    await click('[data-id="' + id + '"]');
    await require("./test-reset.cjs")(page);
    await click("#power");
    await scope("all");
    await click("#near");
    const original = await read();
    await page.fill("#diameter", id === "EVT-01" ? "8500" : "2350");
    const partial = await read();
    assert.equal(partial.focus, "diameter");
    assert.deepEqual(partial.camera, original.camera);
    for (const [i, u] of partial.units.entries()) {
      assert(!u.stock && !u.style && u.mm < original.units[i].mm);
      assert.deepEqual(u.q, original.units[i].q);
    }
    await page.keyboard.press("Escape");
    same(original, await read());
    await enter("count", 6);
    await enter("pitch", 10);
    await page.mouse.move(0, 0);
    assert(
      await page.evaluate(() =>
        viewer.model.rotors.every(
          (u) =>
            u.settings.count === 6 &&
            !u.settings.style &&
            (u.kind === "lift" || u.node.children.filter((c) => c.visible).length === 6),
        ),
      ),
    );
    await shot(id + "-source");
    await click("#factory");
    same(original, await read());
    await enter("diameter", id === "EVT-01" ? 7500 : 2850);
  }
  await click('[data-id="UAV-01"]');
  await require("./test-reset.cjs")(page);
  assert.deepEqual(await page.evaluate(() => ({ ...viewer.renderer.info.memory })), {
    geometries: 16,
    textures: 2,
  });
  console.log("Original form, both leaves, draft, Escape, phase, group undo and live orbit passed");
};
