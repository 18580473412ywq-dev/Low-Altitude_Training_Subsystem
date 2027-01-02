// Sweep endpoint combinations in the actual viewer, then restore the original
// references. This checks joints and discrete samples, not a collision solver.
function stressAssembly(inspectJoints) {
  const T = THREE,
    V = T.Vector3;
  const m = viewer.model,
    a = m.structure,
    id = m.root.name;
  const micro = id === "UAV-01",
    lift = id === "EVT-02";
  const orig = m.body.children.map((n) => [
    n,
    n.geometry,
    n.position.clone(),
    n.geometry.attributes.position.array.slice(),
    n.geometry.attributes.normal.array.slice(),
  ]);
  const mounts = m.body.children.filter((n) => !m.links.includes(n) && !/blade/i.test(n.name));
  const inside = (o, p) => {
    const ray = new T.Raycaster(p, new V(0.381, 0.619, 0.743).normalize());
    return ray.intersectObject(o, false).length % 2 === 1;
  };
  const initial = viewer.renderer.info.memory.geometries;
  let cases = 0,
    ends = 0,
    joints = 0;
  const both = (x, y) => (lift ? [x, y] : [x]);
  for (const length of [micro ? 92 : 90, 125])
    for (const thickness of [75, lift ? 110 : 135])
      for (const span of both(95, 125))
        for (const chord of both(80, 125))
          for (const foil of both("thin", "camber")) {
            a.apply({ length, thickness, span, chord, foil, support: "brace", tip: "raised" });
            const checks = inspectJoints(m, T);
            joints += checks.length;
            // Each brace has two bearing centres. Exclude its elbow, which meets
            // the neighbouring brace rather than the original vehicle.
            const brace = a.kit.getObjectByName("机臂斜撑");
            const pos = brace.geometry.attributes.position;
            const braceCount = lift ? 16 : 8;
            if (pos.count !== braceCount * 417) throw Error("Brace geometry changed");
            for (let j = 0; j < braceCount; j++)
              for (const end of [0, 1]) {
                if (!micro && ((lift && end !== j % 2) || (!lift && end === 0 && j % 2))) continue;
                const p = new V()
                  .fromBufferAttribute(pos, 417 * j + (end ? 34 : 67))
                  .applyMatrix4(brace.matrixWorld);
                if (!mounts.some((o) => inside(o, p)))
                  throw Error("Detached brace " + [id, length, thickness, j, end]);
                ends++;
              }
            if (lift) {
              const wing = m.body.getObjectByName("Wing_1");
              for (const support of mounts.filter((o) => /Support/.test(o.name))) {
                const pts = support.geometry.attributes.position;
                let hit = false;
                for (let i = 0; i < pts.count && !hit; i++)
                  hit = inside(
                    wing,
                    new V().fromBufferAttribute(pts, i).applyMatrix4(support.matrixWorld),
                  );
                if (!hit) throw Error("Wing detached " + support.name);
              }
            }
            cases++;
          }
  a.reset();
  for (const [n, g, p, xyz, normal] of orig) {
    if (
      g !== n.geometry ||
      !p.equals(n.position) ||
      !g.attributes.position.array.every((v, i) => v === xyz[i]) ||
      !g.attributes.normal.array.every((v, i) => v === normal[i])
    )
      throw Error("Structure reset drift " + n.name);
  }
  return { cases, ends, joints, initial };
}
const { join } = require("node:path"),
  assert = require("node:assert/strict");
module.exports = async function assemblyTest(page) {
  const click = (id) => page.click("#" + id);
  const model = (id) => page.click('[data-id="' + id + '"]');
  const option = (k, v) => page.click('[data-key="' + k + '"][data-option="' + v + '"]');
  const set = async (k, v) => {
    await page.fill("#" + k, "" + v);
    await page.press("#" + k, "Enter");
  };
  const shot = async (name) => {
    await page.mouse.move(1, 1);
    await page.screenshot({ path: join(__dirname, "outputs/test/" + name + ".png") });
  };
  const status = () =>
    page.evaluate(() => {
      const { body, structure: a, rotors } = viewer.model;
      const rings = a.kit.children.filter((o) => o.userData.inner);
      const q = new THREE.Vector3();
      const geometries = [...body.children, ...a.kit.children, ...a.reference.children];
      let extent = 0;
      for (const node of geometries) {
        const pos = node.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          q.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld).project(viewer.camera);
          extent = Math.max(extent, Math.abs(q.x), Math.abs(q.y));
        }
      }
      const ref = a.reference.children;
      return {
        ...a.state,
        extent,
        centers: rotors.map((r) => r.node.position.toArray()),
        axes: rotors.map((r) => r.axis.toArray()),
        changed: rotors.map((r) => r.settings.style),
        parts: a.kit.children.map((m) => m.name),
        rings: rings.map((o) => [o.userData.inner, o.userData.outer]),
        staticRings: rings.every((o) => o.parent === a.kit),
        reference: ref.length,
        selected: document.querySelector("#currentUnit").textContent,
        memory: { ...viewer.renderer.info.memory },
        overflow: [document.documentElement, ...document.querySelectorAll(".profile,.fleet")].map(
          (el) => Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight),
        ),
      };
    });
  const sizes = [
    [1366, 768],
    [1280, 720],
    [960, 540],
    [1920, 1080],
    [1440, 860],
  ];
  async function layout() {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
      const state = await status();
      assert.deepEqual(state.overflow, [0, 0, 0], width + "×" + height);
      assert(state.extent < 0.91, "auto fit " + state.extent);
    }
  }
  for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
    const micro = id === "UAV-01",
      lift = id === "EVT-02";
    await model(id);
    await require("./test-reset.cjs")(page);
    const base = await status();
    const counts = await page.evaluate(
      "(" + stressAssembly.toString() + ")(" + require("./test-joints.cjs").toString() + ")",
    );
    console.log(id, "structure", counts);
    assert.equal(counts.cases, lift ? 32 : 4);
    await click("structure");
    assert.equal(await page.isVisible("#sectionTabs"), lift);
    await set("length", 999);
    assert.equal((await status()).length, base.length);
    await set("length", micro ? 130 : 125);
    assert.equal((await status()).length, micro ? 130 : 125);
    await set("length", 113);
    await set("thickness", lift ? 108 : 117);
    await option("support", "brace");
    await option("payload", "cargo");
    await option("battery", "standard");
    await option("shield", "guard");
    const mod = await status();
    assert.equal(mod.rings.length, lift ? 8 : 4);
    assert.deepEqual(mod.axes, base.axes);
    assert.notDeepEqual(mod.centers, base.centers);
    assert(
      mod.staticRings &&
        mod.parts.includes("机臂斜撑") &&
        mod.parts.includes("机腹挂载") &&
        mod.parts.includes("外挂电池"),
    );
    await option("payload", "camera");
    await option("battery", "large");
    await option("shield", "duct");
    const duct = await status();
    assert(duct.rings.every(([r, outer], i) => r > 0 && outer > mod.rings[i][1]));
    if (lift) assert(duct.span > 100);
    await layout();
    await shot(id + "-frame");
    await click("belly");
    assert(parseInt(await page.innerText("#percent")) > 150);
    await shot(id + "-mount");
    await click("resetView");
    if (lift) {
      await page.click('[data-panel="wing"]');
      {
        await page.click('[data-panel="frame"]');
        await option("shield", "none");
        await page.click('[data-panel="wing"]');
        const at100 = await status();
        await set("span", 95);
        const reduced = await status();
        assert.equal(reduced.span, 95);
        assert.deepEqual(reduced.centers, at100.centers);
        await page.click('[data-panel="frame"]');
        await option("shield", "duct");
        await page.click('[data-panel="wing"]');
      }
      await set("span", 119);
      await set("chord", 118);
      await option("foil", "camber");
      await option("tip", "raised");
      await set("extension", 300);
      const wing = await status();
      assert.equal(wing.span, 119);
      assert.equal(wing.chord, 118);
      assert(Math.abs(wing.centers[8][0] - base.centers[8][0] - 0.3) < 1e-6);
      assert(Math.abs(wing.centers[2][1] + wing.centers[4][1] - 0.32 * 0.3048) < 1e-6);
      assert(wing.parts.includes("巡航推进器延长座"));
      const xyz = () =>
        page.evaluate(() =>
          Array.from(
            viewer.model.body.getObjectByName("Wing_1").geometry.attributes.position.array,
          ),
        );
      const raised = await xyz();
      await option("tip", "swept");
      assert.notDeepEqual(await xyz(), raised);
      await option("tip", "raised");
      assert.deepEqual(await xyz(), raised);
      await layout();
      await shot("EVT-02-wing");
      await click("tailEdit");
      assert.match((await status()).selected, /09/);
      await page.click('[data-shape="swept"]');
      await set("count", 5);
      assert.deepEqual((await status()).changed, [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        "swept",
      ]);
      await click("structure");
    }
    await click("reference");
    const over = await status();
    assert.equal(over.reference, micro ? 10 : lift ? 37 : 16);
    assert(over.extent < 0.91);
    await shot(id + "-compare");
    await click("reference");
    await click("spin");
    await page.waitForFunction(() => viewer.model.rotors[0].angle !== 0);
    await click("exploded");
    assert(await page.isDisabled("#spin"));
    const separated = await status();
    assert(separated.exploded && separated.extent < 0.91);
    await shot(id + "-explode");
    await page.setViewportSize({ width: 960, height: 540 });
    await page.evaluate(
      () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))),
    );
    await shot(id + "-structure-small");
    assert.deepEqual((await status()).overflow, [0, 0, 0]);
    await click("exploded");
    assert(!(await page.isDisabled("#spin")));
    const back = await status();
    assert.deepEqual(back.centers, over.centers);
    assert.deepEqual(back.axes, base.axes);
    await click("stockFrame");
    const stock = await status();
    assert.deepEqual(stock.centers, base.centers);
    assert.deepEqual(stock.parts, []);
    assert.equal(stock.reference, 0);
    if (lift) assert.equal(stock.changed[8], "swept");
    else assert.deepEqual(stock.memory, base.memory);
    // Ensure a change of diameter refreshes stationary fittings and
    // that discarded meshes and the comparison layer leave no residue.
    if (lift) await page.click('[data-panel="frame"]');
    await option("shield", "guard");
    const before = (await status()).rings[0][0];
    await click("power");
    await page.click('[data-unit="1"]');
    await set("diameter", micro ? 56 : lift ? 2300 : 12000);
    const after = await status();
    assert.notEqual(after.rings[0][0], before);
    assert(after.rings[0][0] > (micro ? 0.028 : lift ? 1.15 : 6));
    if (micro) assert(after.length > 100);
    await click("structure");
    await set("length", 115);
    await click("reference");
    await page.evaluate(() => {
      window.live = new Set();
      viewer.model.root.traverse((o) => {
        if (!o.isMesh) return;
        for (const resource of [o.geometry, o.material]) {
          window.live.add(resource);
          resource.addEventListener("dispose", () => window.live.delete(resource));
        }
      });
    });
    await model("UAV-01");
    await require("./test-reset.cjs")(page);
    assert.equal(await page.evaluate(() => window.live.size), 0);
    const clean = await status();
    assert.deepEqual(clean.memory, { geometries: 16, textures: 2 });
    assert(!clean.exploded && !clean.overlay && clean.parts.length === 0);
    await page.setViewportSize({ width: 1440, height: 860 });
  }
  console.log("Structure, mounts, guards, wing and tail, exploded and reference views passed");
};
