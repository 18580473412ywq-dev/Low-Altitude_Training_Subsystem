const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 1660, height: 944 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(
      pathToFileURL(path.resolve(process.argv[2] || __dirname, "index.html"))
        .href + "?bay",
    );
    await p.waitForFunction(
      "document.getElementById('alt').textContent==='138'",
    );
    const shot = async (name) => {
      await p.waitForTimeout(320);
      await p.screenshot({ path: "review/" + name + ".jpg", quality: 92 });
    };
    for (const sign of [-1, 1]) {
      await p.keyboard.press("c");
      await p.mouse.move(830, 370);
      await p.mouse.down();
      await p.mouse.move(830 + sign * 540, 470);
      await p.mouse.up();
      await p.waitForFunction((s) => look === s * rad(65), sign);
      await shot(sign < 0 ? "port" : "starboard");
    }
    await p.keyboard.press("c");
    await p.click('[data-gear="1"]');
    await p.waitForFunction("gear===1");
    await p.keyboard.press("3");
    await p.waitForFunction(
      "gear===2 && document.querySelector('#cap').textContent.includes('160')",
    );
    await p.keyboard.down("w");
    await p.waitForFunction("velocity.length()>159");
    await shot("tour");
    await p.keyboard.up("w");
    await p.keyboard.press("g");
    await p.waitForFunction("fine && manualLimit()===4");
    await p.keyboard.press("g");
    await p.waitForFunction("!fine && gear===2");
    await p.keyboard.press("v");
    await p.waitForFunction("!inside && gear===2");
    await p.keyboard.press("1");
    await p.waitForFunction("gear===0");
    await p.click("#reset");
    const results = await p.evaluate(() => {
      const requireCheck = (condition, label) => {
        if (!condition) throw Error(label);
      };
      const step = (s) => {
        for (let i = 0; i < s * 60; i++) move(1 / 60);
      };
      // Sample all downward directions that must be below a window sill, plus rear quarters.
      const ray = new THREE.Raycaster(),
        results = [];
      let samples = 0;
      const cabinScene = cabin.caps[0].cap.parent.parent.parent;
      for (let az = -180; az <= 180; az += 2) {
        for (let el = -88; el <= 74; el += 2) {
          if (el > -23 && el < 35 && Math.abs(az) < 125) continue;
          const direction = new THREE.Vector3().setFromSphericalCoords(
            1,
            rad(90 - el),
            rad(180 - az),
          );
          ray.set(cabin.eye.position, direction);
          requireCheck(
            ray.intersectObjects(cabinScene.children, true).length > 0,
            "Gap at " + az + ", " + el,
          );
          samples++;
        }
      }
      for (let i = 0; i < 3; i++) {
        spawn();
        selectGear(i);
        mode = "manual";
        keys.add("KeyW");
        let frames = 0;
        while (pos.z > origin.z - 1000 && frames++ < 2400) move(1 / 60);
        const peak = velocity.length();
        requireCheck(Math.abs(peak - [32, 80, 160][i]) < 0.01, "speed " + i);
        results.push({ peak, seconds: frames / 60 });
        command("H");
        step(4);
        requireCheck(velocity.length() === 0, "braking");
        spawn();
        selectGear(i);
        command("N");
        step(30);
        requireCheck(pos.equals(target), "N " + i);
        command("R");
        step(30);
        requireCheck(pos.equals(origin), "R " + i);
        selectGear(i);
        pos.y = 8;
        mode = "manual";
        keys.add("KeyW");
        step(1);
        requireCheck(
          Math.abs(velocity.length() - 8) < 1e-8,
          "low-altitude cap " + velocity.length(),
        );
      }
      spawn();
      selectGear(2);
      mode = "manual";
      keys.add("KeyW");
      step(2);
      selectGear(0);
      step(4);
      requireCheck(velocity.length() === 32, "downshift");
      spawn();
      requireCheck(gear === 0, "reset");
      return { samples, results };
    });
    assert.deepEqual(errors, []);
    console.log("PASS", results);
  } finally {
    await browser.close();
  }
})();
