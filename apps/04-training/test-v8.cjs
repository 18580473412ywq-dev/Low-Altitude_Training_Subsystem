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
  await click("return3d");
  await model("EVT-01");
  await get(() => {
    viewer.model.structure.apply({ length: 115, thickness: 110 });
    Lab.sync();
  });
  await click("nav-tests");
  await click("startTrials");
  const extended = await download("saveRun");
  const open = async (name) => {
    if (name === "planning" && process.env.PATROL_8B) {
      const fs = require("node:fs"),
        path = require("node:path");
      const html = fs
        .readFileSync(path.join(__dirname, "planning.html"), "utf8")
        .replace('<meta charset="utf-8" />', '<meta charset="utf-8" /><base href="../">')
        .replace("../03-planning/plan.js", "outputs/plan-8b.js");
      fs.writeFileSync(path.join(__dirname, "outputs", "v8plan.html"), html);
      await page.goto(file("outputs/v8plan.html"));
    } else if (name === "sensor" && (process.env.CHECK_SPLIT || process.env.TRAINING_APPS)) {
      await page.goto(file("../02-sensors/index.html") + "#from04=manual&target=02");
      if (!(await page.locator("#receive").count()))
        throw Error("02 正式页未安装接收接口，请与 02 窗口核对版本");
    } else await page.goto(file(name + ".html") + (name === "sensor" ? "?compat=c054d34" : ""));
    await page.waitForSelector("#receive:enabled", { state: "attached" });
    for (const [width, height] of [
      [1440, 860],
      [1366, 768],
      [960, 540],
    ]) {
      await page.setViewportSize({ width, height });
      const target = { flight: "restart", planning: "unload", sensor: "eveBack" }[name];
      await click(target);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.click("#transfer label"),
      ]);
      await chooser.setFiles([]);
      assert(
        await get(() =>
          [...document.querySelectorAll("#transfer button,#transfer label,#transfer select")].every(
            (b) => {
              const r = b.getBoundingClientRect();
              return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
            },
          ),
        ),
      );
    }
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
  if (process.env.TRAINING_RECEIVER === "flight" || !process.env.TRAINING_RECEIVER) {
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
    await load("receive", { ...packets[1], model_version: "wrong" });
    await page.waitForFunction(() => $("receipt").textContent.includes("未接入"));
    await send(0, "仅接收");
    assert(await get(() => flight04.plane === null));
    await load("receive", extended);
    await page.waitForFunction(() => flight04.plane?.response.inertia > 1);
    const rigid = await get(() => {
      const { response, m } = flight04.plane;
      grounded = false;
      motors = true;
      pos.y = 20;
      keys.add("KeyW");
      mode = "manual";
      for (let i = 0; i < 30; i++) flight04.step(1 / 60);
      return [response.inertia, m.structure.state.length, response.accel, -velocity.z * 2];
    });
    console.log("inertia", rigid);
    assert(rigid[0] > 1.32 && rigid[1] === 115 && Math.abs(rigid[2] / rigid[0] - rigid[3]) < 0.001);
    await click("free");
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
      if (n === 1) {
        await shot("v08-flight-small");
        const drift = await get(() =>
          [30, 60, 120].map((hz) => {
            $("restart").click();
            grounded = false;
            motors = true;
            pos.y = 13;
            const x = pos.x;
            for (let i = 0; i < 10 * hz; i++) flight04.step(1 / hz);
            return pos.x - x;
          }),
        );
        console.log("10s drift", drift);
        assert(drift[0] > 2 && Math.max(...drift) - Math.min(...drift) < 1e-7);
        await click("restart");
      }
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
      File.prototype.text = () => new Promise((resolve) => (window.finish = () => resolve(text())));
      const dt = new DataTransfer();
      dt.items.add(f);
      document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true }));
      delete File.prototype.text;
      document.getElementById("formal").click();
      if (!window.finish) throw Error("延迟读取未触发");
      window.finish();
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
  if (process.env.TRAINING_RECEIVER === "sensor" || !process.env.TRAINING_RECEIVER) {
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
    await page.setViewportSize({ width: 1366, height: 768 });
    await click("eveBack");
    await shot("v08-restore");
    assert(await get(() => !sense04.plane && aircraft.exterior.eve.visible));
  }
  if (process.env.TRAINING_RECEIVER === "planning" || !process.env.TRAINING_RECEIVER) {
    await small();
    await open("planning");
    await click("tips");
    await page.click("#manual button");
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
    if (process.env.PATROL_8B) {
      assert.match(await page.innerText("#report"), /全部航点已完成/);
      await shot("v08-8b");
    }
    await click("reset");
    assert(await get(() => !locked && done() === 0 && elapsed === 0));
    await get(() => {
      points.forEach((p, i) => {
        p.manual = true;
        p.owner = units[1];
        p.v.x = -5030 + (i % 2 ? 2000 : -2000);
      });
      draw();
    });
    assert(await page.isDisabled("#start"));
    assert.match(await page.innerText("#state"), /续航不足/);
  }
  page.setDefaultTimeout(12000);
};
