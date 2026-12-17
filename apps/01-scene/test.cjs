const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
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
      errors.push(e);
    });
    p.on("console", (e) => {
      if (e.type() === "error") errors.push(e.text());
      console.log(e.text().slice(0, 200));
    });
    await p.goto(
      require("node:url").pathToFileURL(__dirname + "/index.html").href +
        "?bay",
    );
    const shot = async (name) => {
      await p.waitForTimeout(400);
      await p.screenshot({ path: "review/" + name + ".jpg", quality: 93 });
      console.log(name);
    };
    const check = async (s) => {
      console.log("check", s);
      await p.waitForFunction(s, null, { timeout: 80000 });
    };
    const press = (k) => p.keyboard.press(k);
    const click = (id) => p.click("#" + id);
    const select = (v) => p.selectOption("#start", v);
    const drag = async (x, y, u, v) => {
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(u, v);
      await p.mouse.up();
    };
    const tap = async (key) => {
      const point = await p.evaluate((key) => {
        const cap = cabin.caps.find((c) => c.cap.userData.code === key).cap;
        const q = cap.getWorldPosition(new THREE.Vector3()).project(cabin.eye);
        return [((1 + q.x) * innerWidth) / 2, ((1 - q.y) * innerHeight) / 2];
      }, key);
      await p.mouse.click(...point);
    };
    await check("inside && power && alt.textContent==='138'");
    await shot("bay");
    await drag(420, 270, 640, 446);
    await check("yaw===0 && look>.6 && pitch<-.45 && pos.equals(origin)");
    await shot("pilot");
    await drag(250, 480, 1190, 110);
    await check("pitch<=rad(18) && look===rad(65)");
    await press("c");
    await check("look===0 && pitch===-.19");
    await press("v");
    await check("!inside && aircraft.group.visible && pos.equals(origin)");
    await check("aircraft.exterior.model?.name==='EveAir'");
    await shot("chase");
    await drag(610, 340, 290, 285);
    await p.mouse.wheel(0, -225);
    await check("orbit>2&&zoom<1 && yaw===0");
    await shot("orbit");
    await p.evaluate(() => {
      orbit = 2.4;
      elevation = 0.22;
      zoom = 0.78;
    });
    await shot("eve");
    await p.mouse.dblclick(800, 400);
    await check("zoom===1");
    await click("inside");
    await select("ground");
    await check("!power && grounded");
    await press("t");
    await check("!motors && grounded && !power");
    await tap("P");
    await check("power");
    await press("b");
    await press("f");
    await press("g");
    await check("navLights && landingLight && fine");
    await tap("M");
    await check("motors && rpm>.95");
    await shot("runway");
    await press("p");
    await check("power && motors");
    await click("outside");
    await check("document.getElementById('notice').hidden");
    await shot("ground-chase");
    await press("t");
    await check("pos.y>11 && !grounded && mode==='H'");
    await press("m");
    await check("motors && power");
    await press("l");
    await check("mode==='L' && pos.y<10");
    await press("h");
    await check("mode==='H' && pos.y>=5");
    await p.keyboard.down("x");
    await check("velocity.length()>3.8 && velocity.length()<=4.01");
    await p.keyboard.up("x");
    await check("velocity.length()===0");

    await press("n");
    await check("mode==='N' && pos.z<218");
    await press("v");
    await check("inside && mode==='N'");
    await shot("route");
    await check("mode==='H' && pos.equals(target)");
    await press("v");
    await press("l");
    await check("grounded && !motors && pos.equals(pads[1])");
    await check("rpm===0");
    await shot("landed");
    await press("p");
    await check("!power && !landingLight && !navLights");
    await click("reset");
    await press("l");
    await check("mode==='H' && !grounded");
    await click("open");
    for (const w of ["雨", "雾", "雪"])
      await p.getByText(w, { exact: true }).click();
    await p.fill("#time", "17.75");
    await p.fill("#vis", "3100");
    await shot("weather");
    await click("cancel");
    await check("weather==='晴' && conditions.textContent.includes('6000')");
    await click("open");
    await p.fill("#time", "21");
    await click("apply");
    await check("conditions.textContent.includes('21:00')");
    await shot("night");
    await press("v");
    await shot("night-chase");
    await p.keyboard.down("e");
    await p.keyboard.down("d");
    await p.keyboard.down("x");
    await check("pos.y>139 && yaw>.05 && pos.x>0 && bank<0");
    for (const k of ["d", "e", "x"]) await p.keyboard.up(k);
    await check("velocity.length()===0");
    await press("v");
    await select("edge");
    await p.keyboard.down("w");
    await check("!document.querySelector('#alert').hidden");
    await p.keyboard.up("w");
    await shot("boundary");
    await p.keyboard.down("s");
    await check("document.querySelector('#alert').hidden");
    await p.keyboard.up("s");
    await click("home");
    await check("mode==='H' && pos.equals(origin)");
    await click("reset");
    await check("power&&inside&&pos.y===138");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await browser.close();
  }
})();
