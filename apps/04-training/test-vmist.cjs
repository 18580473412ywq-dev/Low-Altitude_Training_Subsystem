// node test-lab.cjs mist — official offline UI, no timing mocks or external assets.
module.exports = async ({ assert, page, model, click, get, fill, shot, large }) => {
  page.setDefaultTimeout(30000);
  const sizes = [[960, 540], [1024, 600], [1280, 720], [1366, 768], [1440, 860], [1920, 1080]];
  const fog = value => page.locator("#density").evaluate((el, n) => {
    el.value = n;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  const sample = () => get(() => {
    const wind = Lab.wind;
    return wind.rigs.map((r, i) => {
      const { centres, steps, streams, uniforms }=r.mist;
      const angle = THREE.MathUtils.degToRad(Lab.inputs.direction);
      const forward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const side = new THREE.Vector3(forward.z, 0, -forward.x);
      const vector = new THREE.Vector3(0, 1, 0).applyQuaternion(r.arrows[1].quaternion);
      const result = i ? Lab.result: Lab.original;
      const recomputed = aero.evaluate(i ? Lab.design : Lab.base, Lab.inputs);
      const jetErrors = r.jets.map((j, k) => {
        const hub = j.r.node.getWorldPosition(new THREE.Vector3());
        const start = centres[(streams + 4 * k) * (steps + 1)].clone().sub(hub);
        const end = centres[(streams + 4 * k + 3) * (steps + 1) + steps].clone().sub(hub);
        end.addScaledVector(forward, -Lab.inputs.wind * 0.011);
        return [
          hub.distanceTo(j.center), Math.abs(j.radius - j.r.sweep / 2 / viewer.model.span),
          Math.abs(start.length() - j.radius * 0.54), Math.abs(start.dot(j.axis)),
          Math.abs(end.dot(j.axis) - (0.19 + 1.12 * j.radius) * Math.sqrt((i ? Lab.inputs : Lab.base.inputs).drive / 100))
        ];
      });
      const air = centres.slice(0, (steps + 1) * streams);
      const left = centres.slice(0, steps + 1), right = centres.slice(steps + 1, 2 * (steps + 1));
      const gap = (k) => right[k].clone().sub(left[k]).dot(side);
      const width = r.mist.sheet.geometry.attributes.spec;
      return {
        clock: uniforms.clock.value, motor: uniforms.motor.value, flow: uniforms.flow.value,
        sampleCount: r.cloud.geometry.drawRange.count, mist: r.mist.sheet.visible,
        lines: r.lines.visible, arrows: r.arrows.map(a => a.visible),
        direction: vector.distanceTo(forward), wind: Lab.inputs.wind,
        maxJetError: Math.max(...jetErrors.flat()), radius: r.jets[0].radius,
        jets: r.jets.length, penetrations: air.filter(p => r.bounds.containsPoint(p)).length,
        split: gap(steps / 2) - gap(0), wake: Math.abs(width.getY(steps * 2)) - Math.abs(width.getY(0)),
        drag: result.drag, valid: JSON.stringify(recomputed) === JSON.stringify(result),
        axial: air.every((p, j) => j % (steps + 1) === 0 || p.dot(forward) > air[j - 1].dot(forward)),
        label: document.getElementById(i ? "adaptedTag" : "originalTag").textContent,
        expected: Lab.fmt(result.drag),
      };
    });
  });
  function verify(pair) {
    const [a, b] = pair;
    assert.equal(a.clock, b.clock);
    assert.equal(a.flow, b.flow);
    assert.equal(a.sampleCount, b.sampleCount);
    assert.equal(a.jets, b.jets);
    assert.notEqual(a.radius, b.radius);
    assert(b.motor > a.motor);
    assert(a.label.includes("原厂") && b.label.includes("当前"));
    for (const r of pair) {
      assert(r.valid && r.label.includes(r.expected));
      assert(r.direction < 1e-7 && r.maxJetError < 1e-7);
      assert.equal(r.penetrations, 0);
      assert(r.split > 0.05 && r.wake > 0.02 && r.axial);
      assert.equal(r.lines, !!r.wind);
      assert.equal(r.arrows[1], !!r.wind);
      assert.equal(r.arrows[2], !!r.wind);
    }
  }
  for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
    await large();
    await model(id);
    await get(() => {
      const m = viewer.model, id = m.root.name;
      const diameter={ "UAV-01": 50, "EVT-01": 9950, "EVT-02": 2850 }[id];
      for (const r of m.rotors) if (r.number !== 9) installBlades(r, {...r.defaults, diameter });
      m.structure.apply({ length: 110, span: id === "EVT-02" ? 115 : 100, support: "brace" });
      Object.assign(Lab.inputs, { drive: 110, wind: 9, direction: 0, alpha: 0 });
      Lab.sync();
    });
    await click("nav-wind");
    await page.waitForFunction(() => Lab.wind?.frames > 4);
    await click("pauseWind");
    const [first] = await sample();
    await page.waitForTimeout(100);
    assert.equal((await sample())[0].clock, first.clock);
    for (const angle of [0, 90]) {
      await fill("lab-direction", angle);
      for (const density of [25, 90]) {
        await fog(density);
        const pair = await sample();
        verify(pair);
        assert.equal(pair[0].clock, first.clock);
        assert.equal(pair[0].sampleCount, 44 * density);
        await shot("mist-" + id + "-" + angle + "-" + density);
      }
    }
    for (const angle of [-180, -90, 35, 180]) {
      await fill("lab-direction", angle);
      await fill("lab-alpha", angle > 0 ? 25 : -25);
      verify(await sample());
    }
    await fill("lab-direction", 0);
    await fill("lab-alpha", 0);
    await fill("lab-wind", 0);
    const still = await sample();
    verify(still);
    assert(still.every(r => r.mist && r.motor > 0 && !r.flow && r.drag === 0));
    await shot("mist-" + id + "-still");
    await click("jets");
    assert((await sample()).every(r => !r.mist && !r.sampleCount && !r.motor));
    await click("jets");
    await fill("lab-wind", 9);
    await fog(64);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const c = document.getElementById("windCanvas");
        return c.width === c.clientWidth && c.height === c.clientHeight;
      });
      const metrics = await get(() => {
        const { camera, rigs }=Lab.wind;
        const rect = (id) => document.getElementById(id).getBoundingClientRect();
        const c = rect("windCanvas"), a = rect("originalTag"), b = rect("adaptedTag");
        const tools = rect("tunnelTools");
        const clear = [
          "lab-wind", "lab-direction", "lab-alpha", "density", "pauseWind",
          "resetWind", "both", "jets", "paths", "forces",
        ].every(id => {
          const r = rect(id);
          return r.bottom <= tools.bottom + 1 && r.top >= tools.top &&
            document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === document.getElementById(id);
        });
        const v = new THREE.Vector3(), mat = new THREE.Matrix4(), vp = new THREE.Matrix4();
        vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        let extent = 0;
        for (const r of rigs) r.m.root.traverseVisible(o => {
          if (!o.isMesh) return;
          const p = o.geometry.attributes.position;
          mat.multiplyMatrices(vp, o.matrixWorld);
          for (let j = 0; j < p.count; j++) {
            v.fromBufferAttribute(p, j).applyMatrix4(mat);
            extent = Math.max(extent, Math.abs(v.x), Math.abs(v.y));
          }
        });
        return { clear, extent, equal: Math.abs(a.width - b.width) < 1,
          overlap: a.bottom > c.top + 1 || b.bottom > c.top + 1 || c.bottom > document.querySelector(".tunnelKey").getBoundingClientRect().top + 1,
          overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert(metrics.clear && metrics.equal && !metrics.overlap && metrics.overflow < 2 && metrics.extent < 1,
        JSON.stringify({ id, width, height, metrics }));
      if (id === "EVT-02") await shot("mist-layout-" + width);
    }
    await large();
    await click("pauseWind");
    await page.waitForFunction(t => Lab.wind.rigs.every(r => r.mist.uniforms.clock.value > t), first.clock);
    verify(await sample());
    await click("both");
    assert(await page.isHidden("#originalTag"));
    await click("both");
    const c = await page.locator("#windCanvas").boundingBox();
    const view = () => get(() => [Lab.wind.camera.position.toArray(), Lab.wind.camera.top]);
    const initial = await view();
    await page.mouse.move(c.x + 140, c.y + 135);
    await page.mouse.down();
    await page.mouse.move(c.x + 200, c.y + 175);
    await page.mouse.up();
    await page.mouse.wheel(0, -110);
    await page.waitForFunction(a => Lab.wind.camera.top < a, initial[1]);
    assert.notDeepEqual(initial[0], (await view())[0]);
    await click("resetWind");
    assert.deepEqual(initial, await view());
    await click("return3d");
    assert(await get(() => Lab.wind === null));
    await get(() => { Object.assign(Lab.inputs, { wind: 0, drive: 0 }); Lab.sync() });
    await click("nav-wind");
    await page.waitForFunction(() => Lab.wind.frames > 2);
    const [factory, idle] = await sample();
    assert(factory.motor > 0 && factory.mist && idle.motor === 0 && !idle.mist && idle.sampleCount === 0);
    await click("return3d");
    console.log(id, "same camera, time, samples and numbers / split, wake, jets / 6 viewports", still[1].maxJetError);
  }
};
