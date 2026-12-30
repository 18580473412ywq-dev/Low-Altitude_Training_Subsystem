const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { join } = require("node:path");

// Independent expectations in source frames, before camera / root transforms.
const ft = 0.3048,
  mm = 0.001;
const expected = {
  "UAV-01": {
    name: "Crazyflie 2",
    origin: "MuJoCo Menagerie",
    unit: mm,
    parts: 10,
    triangles: 11086,
    size: [0.099378, 0.028367, 0.106735],
    blades: [2, 2, 2, 2],
    centers: [
      [32.0171, 31.954, 12.953],
      [-33.2985, 31.954, 12.953],
      [-33.2986, -33.3619, 12.953],
      [32.0171, -33.3619, 12.953],
    ],
  },
  "EVT-01": {
    name: "Quadrotor",
    origin: "NASA UAM",
    unit: ft,
    parts: 16,
    triangles: 17040,
    size: [22.195507, 5.432086, 22.195507],
    blades: [4, 4, 4, 4],
    centers: [
      [-20.894, 20.894, 3.87],
      [-20.894, -20.894, 3.87],
      [20.894, 20.894, 9.286],
      [20.894, -20.894, 9.286],
    ],
  },
  "EVT-02": {
    name: "Lift + Cruise",
    origin: "NASA UAM",
    unit: ft,
    parts: 37,
    triangles: 29600,
    size: [15.392162, 4.278131, 10.084711],
    blades: [2, 2, 2, 2, 2, 2, 2, 2, 6],
    centers: [
      [5.07, -18.75, 6.73],
      [19.2, -18.75, 9.01],
      [4.63, -8.13, 7.04],
      [18.76, -8.45, 9.3],
      [4.63, 8.45, 7.04],
      [18.76, 8.45, 9.3],
      [5.07, 18.75, 6.73],
      [19.2, 18.75, 9.01],
      [31.94, 0, 7.79],
    ],
  },
};
function close(a, b, tolerance = 0.000002) {
  assert.equal(a.length, b.length);
  assert(
    a.every((v, i) => Math.abs(v - b[i]) < tolerance),
    JSON.stringify({ a, b }),
  );
}
function state(page) {
  return page.evaluate(() => {
    const { model, renderer, camera, scene } = viewer;
    const { body, rotors, size, root, links } = model;
    root.updateMatrixWorld();
    const fixed = body.children.filter(
      (n) => !rotors.some((r) => r.node === n) && !links.includes(n),
    );
    const p = new THREE.Vector3();
    let extent = 0,
      triangles = 0;
    for (const node of body.children) {
      if (links.includes(node)) continue;
      triangles += node.geometry.index.count / 3;
      const points = node.geometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        p.fromBufferAttribute(points, i).applyMatrix4(node.matrixWorld).project(camera);
        extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y));
        if (Math.abs(p.z) > 1) extent = Infinity;
      }
    }
    return {
      ids: scene.children.filter((n) => n.name).map((n) => n.name),
      parts: fixed.length + rotors.length,
      triangles,
      size: size.toArray(),
      extent,
      fixed: fixed.map((n) => n.matrixWorld.toArray()),
      centers: rotors.map((r) => r.node.position.toArray()),
      world: rotors.map((r) => r.node.getWorldPosition(p).toArray()),
      axes: rotors.map((r) => r.axis.clone().applyQuaternion(r.node.quaternion).toArray()),
      rotations: rotors.map((r) => r.node.quaternion.toArray()),
      blades: airframes[root.name].parts.filter((p) => p.rotor).map((p) => p.rotor.blades),
      camera: camera.matrixWorld.toArray(),
      links: links.filter((l) => l.visible).length,
      memory: { ...renderer.info.memory },
      programs: renderer.info.programs.length,
      layout: [".profile", ".fleet"].map((s) => {
        const e = document.querySelector(s);
        return e.scrollHeight - e.clientHeight;
      }),
    };
  });
}

async function interact(page, base) {
  const box = await page.locator("#viewport").boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  async function drag(button) {
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + 62, y + 38, { steps: 4 });
    await page.mouse.up({ button });
    return (await state(page)).camera;
  }
  const rotated = await drag("left");
  assert.notDeepEqual(rotated.slice(0, 12), base.camera.slice(0, 12));
  const panned = await drag("right");
  close(rotated.slice(0, 12), panned.slice(0, 12));
  assert.notDeepEqual(rotated.slice(12), panned.slice(12));
  await page.mouse.wheel(0, -200);
  await page.waitForFunction(() => parseInt(document.querySelector("#percent").textContent) > 100);
  assert.notDeepEqual((await state(page)).camera, panned);
  await page.click("#resetView");
  close((await state(page)).camera, base.camera);
  for (const preset of ["top", "front", "side", "free"]) {
    await page.click('[data-view="' + preset + '"]');
    const pose = await state(page);
    assert(pose.extent <= 0.89);
    if (preset === "free") close(pose.camera, base.camera);
    else assert.notDeepEqual(pose.camera, base.camera);
  }
  await page.click("#plus");
  assert.equal(await page.innerText("#percent"), "120%");
  await page.click("#minus");
  close((await state(page)).camera, base.camera);
  if (base.links) {
    await page.uncheck("#links");
    assert.equal((await state(page)).links, 0);
    await page.check("#links");
    assert.equal((await state(page)).links, base.links);
  }
  await page.click("#spin");
  await page.waitForFunction(() =>
    viewer.model.rotors.every((r) => Math.abs(r.node.quaternion.w) < 0.99),
  );
  const moving = await state(page);
  assert(moving.extent < 1);
  assert.deepEqual(moving.world, base.world);
  assert.deepEqual(moving.fixed, base.fixed);
  moving.axes.forEach((axis, i) => close(axis, base.axes[i]));
  moving.rotations.forEach((q, i) => assert.notDeepEqual(q, base.rotations[i]));
  await page.click("#spin");
  const stopped = await state(page);
  await page.waitForTimeout(180);
  assert.deepEqual((await state(page)).rotations, stopped.rotations);
  assert.deepEqual(stopped.fixed, base.fixed);
  // Switch during a second run. Verify old mesh resources are actually released.
  if (base.links) await page.uncheck("#links");
  await page.click("#spin");
  await page.evaluate(() => {
    window.undisposed = 0;
    viewer.model.root.traverse((node) => {
      if (!node.isMesh) return;
      for (const resource of [node.geometry, node.material]) {
        window.undisposed++;
        resource.addEventListener("dispose", () => window.undisposed--);
      }
    });
  });
}

module.exports = async function library(page) {
  const out = join(__dirname, "outputs", "test");
  mkdirSync(out, { recursive: true });
  assert.equal(await page.locator(".card").count(), 3);
  assert.equal(await page.innerText("#code"), "UAV-01");
  await page.click("#guide");
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.mouse.click(1, 1);
  let initial;
  for (const [i, id] of ["UAV-01", "EVT-01", "EVT-02", "UAV-01"].entries()) {
    if (i) {
      await page.click('[data-id="' + id + '"]');
      assert.equal(await page.evaluate(() => window.undisposed), 0);
    }
    const exp = expected[id],
      base = await state(page);
    console.log(id, base.size, "m", base.parts, "parts", base.triangles, "triangles", base.memory);
    assert.deepEqual(base.ids, [id]);
    assert.deepEqual(base.layout, [0, 0]);
    assert.equal(await page.innerText("#code"), id);
    assert.equal(await page.innerText("#name"), exp.name);
    assert.equal(await page.locator(".card[aria-pressed=true]").getAttribute("data-id"), id);
    assert.equal(await page.getAttribute("#spin", "aria-pressed"), "false");
    assert.equal(base.parts, exp.parts);
    assert.equal(base.triangles, exp.triangles);
    assert.equal(base.links, [5, 18, 12, 5][i]);
    assert.equal(base.memory.geometries, base.parts + base.links + 1);
    close(base.size, exp.size);
    assert(base.extent > 0.5 && base.extent < 0.89);
    assert.deepEqual(base.blades, exp.blades);
    assert.equal(base.centers.length, exp.centers.length);
    exp.centers.forEach((center, j) => {
      close(
        base.centers[j],
        center.map((v) => v * exp.unit),
      );
      const tilt = id === "EVT-02" ? ([0, 0, -8, -8, 8, 8, 0, 0, 0][j] * Math.PI) / 180 : 0;
      close(base.axes[j], j === 8 ? [-1, 0, 0] : [0, Math.sin(tilt), Math.cos(tilt)]);
      close(base.rotations[j], [0, 0, 0, 1]);
    });
    if (i === 0) initial = base;
    if (i === 3) {
      assert.deepEqual(base, initial);
      break;
    }
    // A stationary pivot alone cannot detect a missing mesh recentering.
    const offsets = await page.evaluate(() => {
      const data = airframes[viewer.model.root.name].parts.filter((p) => p.rotor);
      return viewer.model.rotors.map(({ node, axis }, j) => {
        const raw = new Float32Array(
          Uint8Array.from(atob(data[j].xyz), (c) => c.charCodeAt(0)).buffer,
        );
        const positions = node.geometry.attributes.position;
        const p = new THREE.Vector3(),
          original = new THREE.Vector3();
        let radius = 0,
          shift = 0;
        for (let k = 0; k < positions.count; k++) {
          p.fromBufferAttribute(positions, k);
          original.fromArray(raw, 3 * k).sub(node.position);
          if (viewer.model.root.name === "UAV-01" && j % 2 === 0) {
            const a = ([-36.70565, 0, -44.56027, 0][j] * Math.PI) / 90;
            const { x, y } = original;
            original.x = x * Math.cos(a) + y * Math.sin(a);
            original.y = x * Math.sin(a) - y * Math.cos(a);
          }
          shift = Math.max(shift, p.distanceTo(original));
          radius = Math.max(radius, p.cross(axis).length());
        }
        return [shift, 2 * radius - data[j].rotor.sweep];
      });
    });
    offsets.forEach((pair) => close(pair, [0, 0]));
    await page.mouse.move(1, 1);
    await page.screenshot({ path: join(out, id + ".png") });
    await page.click("#credits");
    assert.equal(await page.innerText("#origin"), exp.origin);
    assert((await page.innerText("#copy")).includes(exp.origin));
    await page.click("#info button");
    const joints = await page.evaluate(
      "(" + require("./test-joints.cjs").toString() + ")(viewer.model,THREE)",
    );
    assert.equal(joints.length, [4, 20, 34][i]);
    const rings = joints.filter((j) => j[4]);
    console.log(
      id,
      "joints",
      joints.length,
      "end rings",
      rings.length,
      "min samples",
      rings.length ? Math.min(...rings.map((j) => j[4])) : "n/a",
    );
    await page.click("#inspect");
    assert(parseInt(await page.innerText("#percent")) >= 300);
    await page.mouse.move(1, 1);
    await page.screenshot({ path: join(out, id + "-detail.png") });
    await page.click("#resetView");
    await interact(page, base);
  }
  for (const [width, height] of [
    [1366, 768],
    [1280, 720],
    [960, 540],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const id of Object.keys(expected)) {
      await page.click('[data-id="' + id + '"]');
      const check = await state(page);
      assert(check.extent < 0.89);
      assert.deepEqual(check.layout, [0, 0], id + " " + width + "x" + height);
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollHeight <= innerHeight &&
            document.documentElement.scrollWidth <= innerWidth &&
            !scrollY,
        ),
      );
      if (width === 960) {
        await page.mouse.move(1, 1);
        await page.screenshot({ path: join(out, id + "-small.png") });
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 860 });
  console.log("Offline model switch, pivots, motion, camera, disposal and desktop layouts passed");
};
