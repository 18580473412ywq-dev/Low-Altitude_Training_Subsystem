const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 810 },
      offline: true,
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => {
      console.log(e);
      errors.push(e);
    });
    page.on("console", (e) => console.log(e.text().slice(0, 150)));
    await page.goto(
      require("node:url").pathToFileURL(__dirname + "/index.html").href,
    );
    const shot = async (name) => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: "review/" + name + ".jpg", quality: 90 });
    };
    const check = async (s) => page.waitForFunction(s);
    const click = (s) => page.click("#" + s);
    await check("alt.textContent==='258'");
    await check(
      "inside && !aircraft.group.visible && camera.position.equals(pos) && canopy.naturalWidth>0",
    );
    const panelPixels = () =>
      page.evaluate(() => document.querySelector("#displays").toDataURL());
    const initialPanel = await panelPixels();
    await shot("bay");
    await click("outside");
    await check(
      "!inside && aircraft.group.visible && pos.equals(origin) && aircraft.group.position.equals(pos) && camera.position.distanceTo(pos)>10 && camera.position.z>pos.z",
    );
    await shot("chase");
    // Orbit and zoom should not steer or translate the vehicle.
    await page.mouse.move(640, 350);
    await page.mouse.down();
    await page.mouse.move(300, 306, { steps: 6 });
    await page.mouse.up();
    await page.mouse.wheel(0, -230);
    await check("orbit>2 && zoom<1 && yaw===0 && pos.equals(origin)");
    await shot("orbit");
    await page.mouse.dblclick(310, 300);
    await check("zoom===1 && orbit===.36");
    await page.keyboard.press("v");
    await check("inside && pos.equals(origin) && camera.position.equals(pos)");
    assert.equal(await panelPixels(), initialPanel);
    await page.selectOption("#start", "ground");
    await check("alt.textContent==='3'");
    await shot("runway");
    assert.notEqual(await panelPixels(), initialPanel);
    await click("outside");
    await check("!inside && pos.y===3 && camera.position.y>3");
    await shot("ground-chase");
    await click("inside");
    await page.selectOption("#start", "air");
    await click("open");
    for (const w of ["雨", "雪", "雾"]) {
      await page.getByText(w, { exact: true }).click();
      await check("conditions.textContent.startsWith('" + w + "')");
    }
    await click("cancel");
    await check("conditions.textContent.includes('6000')");
    await click("open");
    await page.getByText("雪", { exact: true }).click();
    await page.fill("#time", "17.75");
    await page.fill("#vis", "3100");
    await shot("weather");
    await click("apply");
    await check(
      "conditions.textContent.includes('17:45') && conditions.textContent.includes('3100')",
    );
    await click("reset");
    await click("open");
    await page.fill("#time", "21");
    await click("apply");
    await shot("night");
    await page.keyboard.press("v");
    await check("!inside && conditions.textContent.includes('21:00')");
    await shot("night-chase");
    await page.keyboard.down("e");
    await page.keyboard.down("d");
    await check("Number(alt.textContent)>261 && bearing.textContent!=='000°'");
    await check(
      "aircraft.group.visible && aircraft.group.position.equals(pos) && bank<0",
    );
    await page.keyboard.up("e");
    await page.keyboard.up("d");
    await click("reset");
    await click("fly");
    await check(
      "inside && Number(speed.textContent)>0 && pos.distanceTo(target)<1150",
    );
    assert.notEqual(await panelPixels(), initialPanel);
    await page.keyboard.press("v");
    await check(
      "!inside && auto===target && pos.distanceTo(target)<1100 && aircraft.group.position.equals(pos)",
    );
    await click("inside");
    await check("inside && auto===target && pos.distanceTo(target)<1050");
    await click("fly");
    await check("speed.textContent==='0'");
    await click("fly");
    await page.waitForFunction("point.textContent.includes('已到达')", null, {
      timeout: 90000,
    });
    await page.selectOption("#start", "edge");
    await page.keyboard.down("w");
    await check("!document.querySelector('#alert').hidden");
    await page.keyboard.up("w");
    await shot("boundary");
    await page.keyboard.press("v");
    await check("!inside && !document.querySelector('#alert').hidden");
    await page.keyboard.down("s");
    await check("document.querySelector('#alert').hidden");
    await page.keyboard.up("s");
    await page.keyboard.down("w");
    await check("!document.querySelector('#alert').hidden");
    await page.keyboard.up("w");
    await click("home");
    await check(
      "!auto && pos.equals(origin) && document.querySelector('#alert').hidden",
    );
    await click("reset");
    await check("alt.textContent==='258' && speed.textContent==='0'");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await browser.close();
  }
})();
