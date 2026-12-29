module.exports = async ({
  assert,
  page,
  model,
  click,
  fill,
  get,
  shot,
  small,
  large,
  download,
  load,
  file,
}) => {
  page.setDefaultTimeout(60000);
  const packets = [];
  for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
    await model(id);
    await click("nav-metrics");
    await fill("lab-direction", 90);
    await fill("lab-wind", id === "UAV-01" ? 4 : 10);
    await fill("lab-drive", 110);
    await click("nav-handoff");
    assert(await page.isDisabled("#sendFile"));
    await click("toTests");
    await click("startTrials");
    await click("nav-handoff");
    packets.push(await download("sendFile"));
    await click("return3d");
  }
  await click("nav-handoff");
  await shot("v08");
  const open = async (name) => {
    await page.goto(file(name + ".html"));
    await page.waitForSelector("#receive:enabled", { state: "attached" });
  };
  const send = async (n, match = packets[n].scenario_id) => {
    await load("receive", packets[n]);
    await page.waitForFunction(
      (id) => document.getElementById("receipt").textContent.includes(id),
      match,
    );
  };
  const tampered = structuredClone(packets[1]);
  tampered.parameters.inputs.drive = 149;
  if (process.env.PORT === "flight" || !process.env.PORT) {
    await small();
    await open("flight");
    const mission = () =>
      get(() => {
        const ticks = (n) => {
          while (n--) flight04.step(1 / 60);
        };
        const scores = [flight04.score];
        for (const key of "PBM") command(key);
        ticks(75);
        command("T");
        ticks(245);
        scores.push(flight04.score);
        command("N");
        ticks(1300);
        scores.push(flight04.score);
        command("L");
        ticks(730);
        scores.push(flight04.score);
        return {
          scores,
          position: pos.toArray(),
          speed: velocity.length(),
          grounded,
          rpm,
          gear: gears[0],
        };
      });
    await click("formal");
    const baseline = await mission();
    console.log("standard", baseline);
    assert.deepEqual(baseline.scores, [0, 30, 70, 100]);
    await click("free");
    await send(0, "仅接收");
    assert.equal(await get(() => flight04.plane), null);
    await load("receive", tampered);
    await page.waitForFunction(() => $("receipt").textContent.includes("重算"));
    for (const n of [1, 2]) {
      await send(n);
      assert(
        await get(
          () =>
            !aircraft.exterior.eve.visible &&
            aircraft.group.children.includes(flight04.plane.m.root),
        ),
      );
      if (n === 1) await shot("v08-flight-small");
      const data = await get(() => {
        const ticks = (n) => {
          while (n--) flight04.step(1 / 60);
        };
        for (const key of "PM") command(key);
        ticks(80);
        command("T");
        ticks(245);
        keys.add("KeyW");
        keys.add("KeyE");
        mode = "manual";
        ticks(30);
        const v = -velocity.z * 2;
        ticks(450);
        return {
          speed: -velocity.z,
          climb: velocity.y,
          accel: v,
          drift: pos.x - pads[0].x,
          expected: flight04.plane.response,
        };
      });
      console.log(n, data);
      assert(
        Math.abs(data.speed - data.expected.speed) < 0.1 &&
          Math.abs(data.climb - data.expected.vertical) < 0.01 &&
          Math.abs(data.accel - data.expected.accel / data.expected.inertia) < 0.1 &&
          data.drift > 0,
      );
    }
    await large();
    await shot("v08-flight");
    await get(() => {
      bank = 0.2;
      nose = 0.1;
      yaw = 0.5;
      turnRate = 0.9;
    });
    await page.evaluate((p) => {
      const f = new File([JSON.stringify(p)], "delayed.json");
      const text = f.text.bind(f);
      f.text = () => new Promise((resolve) => (window.finish = () => resolve(text())));
      const dt = new DataTransfer();
      dt.items.add(f);
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
      document.getElementById("formal").click();
      window.finish?.();
    }, packets[1]);
    await page.keyboard.press("Shift+o");
    await page.keyboard.press("o");
    await page.evaluate((p) => {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(p)], "plane.json"));
      document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
    }, packets[2]);
    assert(
      await get(
        () =>
          flight04.formal &&
          !flight04.plane &&
          aircraft.exterior.eve.visible &&
          aircraft.exterior.model.name === "EveAir" &&
          $("receive").disabled &&
          grounded &&
          !velocity.length() &&
          !yaw &&
          !turnRate &&
          !nose &&
          !bank &&
          !rpm &&
          !keys.size,
      ),
    );
    assert.deepEqual(await mission(), baseline);
    await page.waitForFunction(() => $("mark").textContent.startsWith("100"));
    await shot("v08-formal");
  }
  if (process.env.PORT === "sensor" || !process.env.PORT) {
    await small();
    await open("sensor");
    for (const n of [0, 1, 2]) {
      await send(n);
      await page.waitForFunction(() => aircraft.group.visible && !aircraft.exterior.eve.visible);
      const extent = await get(() => camera.position.distanceTo(pos) / sense04.plane.m.span);
      assert(Math.abs(extent - Math.max(16, 25 / (await get(() => camera.aspect))) / 12) < 0.01);
      if (n === 0) await shot("v08-sensor-small");
      await page.selectOption("#perspective", "pilot");
      await page.waitForFunction((v) => camera.fov === v, [84, 68, 74][n]);
      const offset = await get(() =>
        camera.position.clone().sub(pos).applyAxisAngle(up, yaw).toArray(),
      );
      console.log("mount", n, extent, offset);
      assert(Math.abs(offset[2] + [0.018, 2.15, 3.25][n]) < 0.001);
      await page.selectOption("#sky", "雨");
      await click("clear");
      const difference = () =>
        get(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => {
                const c = document.createElement("canvas");
                c.width = w * 2;
                c.height = h;
                const ctx = c.getContext("2d");
                ctx.drawImage(renderer.domElement, 0, 0);
                const data = ctx.getImageData(0, 0, w * 2, h).data;
                let total = 0,
                  count = 0;
                for (let y = 0; y < h; y += 12)
                  for (let x = 0; x < w; x += 12) {
                    const i = 4 * (2 * w * y + x);
                    total += Math.abs(data[i] - data[i + w * 4]);
                    count++;
                  }
                resolve(total / count);
              }),
            ),
        );
      const a = await difference();
      await fill("gain", 55);
      const b = await difference();
      console.log("pixel difference", a, b);
      assert(a < 1 && b > 5);
      if (n === 2) {
        await large();
        await shot("v08-sensor");
      }
    }
    await click("eveBack");
    assert(await get(() => !sense04.plane && aircraft.exterior.eve.visible));
  }
  if (process.env.PORT === "planning" || !process.env.PORT) {
    await small();
    await open("planning");
    for (const i of [0, 1, 2]) {
      await page.selectOption("#slot", "F0" + (i + 2));
      await send(i);
    }
    assert(
      await get(
        () =>
          !units[0].plane &&
          units[0].model === eve.group &&
          units.slice(1, 4).every((u) => u.model.children.includes(u.plane.m.root)),
      ),
    );
    const moves = await get(() => {
      advance(1);
      const v = fleet().map((u) => [u.v.distanceTo(u.origin), u.plane?.response.speed || 50]);
      reset();
      return v;
    });
    console.log("distance in 1 s", moves);
    for (const [a, b] of moves) assert(Math.abs(a - b) < 1e-6);
    await shot("v08-planning-small");
    await get(() => choose(points[1]));
    await page.selectOption("#owner", "F02");
    await click("auto");
    const routes = await get(() => fleet().map((u) => route(u).length));
    console.log("routes", routes);
    assert.notDeepEqual(routes, [3, 3, 3, 3, 3]);
    assert(await get(() => points[1].owner === units[1] && points[1].manual));
    await large();
    await click("start");
    await click("pause");
    assert(await get(() => locked && !running && ui("receive").disabled));
    await shot("v08-planning");
    await click("start");
    assert(
      await get(() => {
        advance(1500);
        return !running && done() === 15;
      }),
    );
    await click("reset");
    assert(await get(() => !locked && done() === 0 && elapsed === 0));
  }
  page.setDefaultTimeout(12000);
};
