const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      offline: true,
    });
    const errors = [];
    p.on("pageerror", (e) => {
      console.error(e);
      errors.push(e.message);
    });
    p.on("console", (e) => {
      if (e.type() === "error" || /context lost/i.test(e.text())) {
        console.log(e.text());
        errors.push(e.text());
      }
    });
    const dir = path.resolve(process.argv[2] || __dirname);
    await p.goto(pathToFileURL(path.join(dir, "index.html")).href);
    const wait = (expr) => p.waitForFunction(expr, null, { timeout: 22000 });
    const press = (k) => p.keyboard.press(k);
    const settled = async () => {
      // The new tile queue is created by the first frame after a jump.
      // The previous queue may already be empty when the change event returns.
      await p.evaluate(() => new Promise(requestAnimationFrame));
      await wait(
        "city.ready && !city.pending && aircraft.exterior.model?.name==='EveAir' && !renderer.getContext().isContextLost()",
      );
    };
    const shot = async (name) => {
      await p.waitForTimeout(250);
      if (!process.argv[2])
        await p.screenshot({
          path: path.join(dir, "review/sz-" + name + ".jpg"),
          quality: 93,
        });
      console.log(
        name,
        await p.evaluate(() => [
          pos.toArray(),
          city.live.size,
          renderer.info.memory,
        ]),
      );
    };
    await settled();
    await wait(
      "sun.shadow.map && camera.layers.isEnabled(1) && lighting.direction.x < 0",
    );
    const initialLight = await p.evaluate(() => lighting.cabinDir.toArray());
    await p.evaluate(() => (look = 0.67));
    await wait("Math.abs(head.y)>.2");
    assert.ok(
      await p.evaluate(
        (v) => lighting.cabinDir.distanceTo(new T.Vector3(...v)) < 1e-5,
        initialLight,
      ),
    );
    await press("c");
    await shot("pilot");
    await press("v");
    await wait("!inside && aircraft.group.visible");
    await shot("bay");
    // Reproducible three-quarter view over the water, at normal flight scale.
    await p.evaluate(() => {
      pos.set(-5360, 242, 4290);
      yaw = rad(74);
      orbit = 2.28;
      elevation = 0.36;
      zoom = 0.91;
    });
    await settled();
    await shot("sun");
    await p.click("#open");
    await p.fill("#time", "9");
    await wait(
      "lighting.direction.x > 0 && sun.position.x > sun.target.position.x",
    );
    await p.fill("#time", "17.75");
    await p.click("#apply");
    await shot("sunset");
    await p.click("#reset");
    await wait("inside && pos.x===-5030 && lighting.direction.x < 0");
    await press("v");
    await settled();
    await press("j");
    await wait("document.getElementById('cityMap').open");
    await shot("map");
    await p.getByRole("button", { name: "福田 · 平安中心" }).click();
    await p.click("#mapConfirm");
    await wait("pos.x===5890 && pos.equals(origin)");
    await settled();
    await shot("futian");
    await p.click("#open");
    await p.fill("#time", "21");
    await p.click("#apply");
    await wait("sun.intensity < .1 && wall.emissiveIntensity > .5");
    await shot("night");
    await p.click("#open");
    await p.fill("#time", "14");
    await p.getByText("雨", { exact: true }).click();
    await wait("precipitation.visible && sun.intensity < .5");
    await p.click("#cancel");
    await wait("!precipitation.visible && sun.intensity < .1");
    await p.click("#mapOpen");
    await p.locator("#overview").click({ position: { x: 384, y: 210 } });
    await p.click("#mapConfirm");
    await wait(
      "document.getElementById('start').value==='point' && pos.equals(origin)",
    );
    await settled();
    await p.click("#reset");
    await wait("inside && pos.x===-5030");
    await press("v");
    const starts = await p.evaluate(() => Object.keys(city.starts));
    for (const k of starts.filter((k) => k !== "point")) {
      await p.selectOption("#start", k);
      await settled();
      assert.ok(
        await p.evaluate(
          () =>
            city.live.size < 90 &&
            pos.y > city.height(pos.x, pos.z) &&
            city.live.has(
              Math.floor(pos.x / 2000) + "," + Math.floor(pos.z / 2000),
            ),
        ),
        k,
      );
      if (["ground", "luohu", "bayview"].includes(k)) await shot(k);
    }
    await p.keyboard.down("w");
    await wait("!document.getElementById('alert').hidden");
    await p.keyboard.up("w");
    await press("r");
    await wait("mode==='H' && pos.equals(origin)");
    await p.selectOption("#start", "ground");
    for (const k of ["p", "b", "m"]) await press(k);
    await wait("rpm>.95");
    await press("t");
    await wait("mode==='H' && !grounded");
    await press("3");
    await press("n");
    await wait("mode==='N'");
    // Advance at the same 60 Hz physics step used by the simulator.
    const step = async (n) =>
      p.evaluate((seconds) => {
        for (let j = 0; j < seconds * 60; j++) move(1 / 60);
      }, n);
    await step(18);
    await wait("pos.equals(target) && mode==='H'");
    await press("l");
    await step(15);
    await wait("grounded && !motors && pos.equals(pads[1])");
    await p.selectOption("#start", "futian");
    await press("3");
    await p.keyboard.down("w");
    await wait("velocity.length()>299");
    for (let i = 0; i < 5; i++) {
      await step(7);
      await settled();
    }
    await p.keyboard.up("w");
    await press("h");
    await step(4);
    await wait("velocity.length()===0 && pos.distanceTo(origin)>10000");
    await press("r");
    await step(130);
    await wait("mode==='H' && pos.equals(origin)");
    await settled();
    await p.selectOption("#start", "bay");
    await wait("typeof pos!=='undefined' && !urban && pos.y===138");
    await p.selectOption("#start", "shenzhen");
    await wait("typeof pos!=='undefined' && urban && city.ready && pos.x===-5030");
    await settled();
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      starts.length - 1,
      "presets, flight, map, return, landing and scene switch",
    );
  } finally {
    await browser.close();
  }
})();
