const path = require("node:path");
const viewports = [
  [960, 540],
  [1024, 600],
  [1280, 720],
  [1366, 768],
  [1440, 860],
  [1920, 1080],
];
module.exports = async ({ assert, page, click, fill, get, model, large, download, shot, file }) => {
  const split = !!process.env.CHECK_SPLIT,
    formal = !!process.env.CHECK_FORMAL;
  async function verified(id) {
    await model(id);
    await click("nav-metrics");
    await fill("lab-direction", 30);
    await fill("lab-drive", 110);
    await click("nav-handoff");
    assert(await page.isDisabled("#sendFile"));
    for (const code of ["01", "02", "03"]) assert(await page.isDisabled("#link-" + code));
    await click("toTests");
    await click("startTrials");
    await click("nav-handoff");
    assert.equal(await page.innerText("#safety"), "6 / 6 已验证");
    return download("sendFile");
  }
  const packets = [];
  for (const id of ["UAV-01", "EVT-01", "EVT-02"]) {
    packets.push(await verified(id));
    if (id === "UAV-01") assert(await page.isDisabled("#link-01"));
    await click("return3d");
  }
  async function openTarget(id) {
    const [child] = await Promise.all([page.waitForEvent("popup"), click("link-" + id)]);
    child.setDefaultTimeout(23000);
    await child.waitForLoadState("domcontentloaded");
    const url = new URL(child.url());
    assert.equal(url.protocol, "file:");
    assert.equal(
      url.pathname,
      new URL(
        file(
          "../" + { "01": "01-scene", "02": "02-sensors", "03": "03-planning" }[id] + "/index.html",
        ),
      ).pathname,
    );
    assert(!url.hash.includes("parameters"));
    assert.equal(new URLSearchParams(url.hash.slice(1)).get("target"), id);
    return child;
  }
  const snap = async (p, name) =>
    p.screenshot({ path: path.join(__dirname, "outputs", name + ".png") });
  const waitStatus = (id, text) =>
    page.waitForFunction(
      ([id, text]) => document.getElementById("target-" + id)?.textContent.includes(text),
      [id, text],
    );
  if (split || process.env.CHECK_02) {
    // Run in the split-dependency fixture or an externally supplied partner build.
    // The normal home page must remain independent of the optional receiver.
    await page.goto(file("../02-sensors/index.html"));
    await page.waitForFunction(() => last > 0 && aircraft.exterior.eve);
    assert.equal(await page.locator("#transfer").count(), 0);
    await page.goto(file("index.html"));
    for (const [i, packet] of packets.entries()) {
      const id = packet.scenario_id;
      await verified(id);
      const p = await openTarget("02");
      await p.waitForFunction(() => window.sense04?.plane && aircraft.group.visible);
      await waitStatus("02", "已接收 · " + id);
      assert.equal(await p.evaluate(() => sense04.plane.design.id), id);
      assert(
        await p.evaluate(
          () =>
            [...document.scripts].some((s) => s.src.endsWith("/feeds.js")) &&
            [...document.scripts].findIndex((s) => s.src.endsWith("/feeds.js")) <
              [...document.scripts].findIndex((s) => s.src.endsWith("/sensor.js")) &&
            typeof el === "function" &&
            cabin.renderCabin !== undefined,
        ),
      );
      console.log(split ? "split helper, direct" : "partner 02, direct", id);
      if (!i) await snap(p, split ? "v10-after-split" : "v10-partner-02");
      await p.selectOption("#perspective", "pilot");
      await p.waitForFunction((f) => camera.fov === f, [84, 68, 74][i]);
      assert(
        await p.evaluate(
          () =>
            Math.abs(camera.position.distanceTo(pos)) > 0 &&
            !renderer.getContext().isContextLost() &&
            uniforms.inCabin.value,
        ),
      );
      if (i === 2) await checkFiles(p, packets);
      await p.close();
      await click("return3d");
    }
    return;
  }
  await click("nav-handoff");
  for (const code of ["01", "02", "03"]) {
    const p = await openTarget(code);
    if (code === "01") await p.waitForFunction(() => city.ready && aircraft.exterior.eve);
    if (code === "02") {
      await p.waitForFunction(() => last > 0 && aircraft.exterior.eve);
      await p.selectOption("#perspective", "chase");
      await p.click("#reset");
      assert.equal(await p.inputValue("#perspective"), "pilot");
    }
    if (code === "03") {
      await p.waitForFunction(
        () =>
          typeof ready !== "undefined" &&
          ready &&
          document.querySelector("#fleet").children.length >= 5,
      );
      if (formal && !process.env.TRAINING_APPS) {
        await p.goto(file("../03-planning/emergency/index.html") + "?exercise=patrol");
        await Promise.all([
          p.waitForURL(
            (url) => url.pathname === new URL(file("../03-planning/index.html")).pathname,
          ),
          p.click("#launchPatrol"),
        ]);
        await p.waitForFunction(
          () =>
            typeof ready !== "undefined" &&
            ready &&
            document.querySelector("#fleet").children.length >= 5,
        );
      }
    }
    const state = await page.innerText("#target-" + code);
    console.log("Unmodified entry", code, p.url().split("#")[0], state);
    if (!process.env.TRAINING_APPS) assert(!state.includes("已接收"));
    await snap(p, "v10-entry-" + code);
    await p.close();
  }
  if (formal) return;
  // A pending receiver must not follow the operator to another design.
  await click("nav-metrics");
  await fill("lab-drive", 115);
  await click("nav-handoff");
  assert(await page.isDisabled("#sendFile"));
  await shot("v10-pending");
  await click("return3d");
  await verified("UAV-01");
  await page.evaluate(() => {
    window.savedOpen = window.open;
    window.open = () => null;
  });
  await click("link-02");
  await waitStatus("02", "阻止");
  await page.evaluate(() => {
    window.open = window.savedOpen;
  });
  await click("nav-tests");
  await click("nav-handoff");
  await page.keyboard.press("Tab");
  // A long identifier must not push actions outside the viewport.
  await get(() => {
    const tag = document.getElementById("labId");
    tag.textContent = "EVT-02 / " + "长名称演练".repeat(22);
  });
  await page.setViewportSize({ width: 960, height: 540 });
  assert(
    await get(
      () =>
        document.documentElement.scrollWidth === innerWidth &&
        document.getElementById("labId").scrollWidth > document.getElementById("labId").clientWidth,
    ),
  );
  await get(() => {
    const tag = document.getElementById("labId");
    tag.textContent = tag.title;
  });
  await click("nav-tests");
  await click("nav-handoff");
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    const overflow = await get(() =>
      ["html", "header", "nav", "#labContent", ".handoff"].map((k) => {
        const e = document.querySelector(k);
        return [k, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight];
      }),
    );
    console.log("handoff", width, height, overflow);
    assert(overflow.every(([, x, y]) => x < 2 && y < 2));
    assert(
      await get(() =>
        ["link-02", "link-03", "sendFile", "toTests", "guide"].every((k) => {
          const b = document.getElementById(k),
            r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      ),
    );
    if ([960, 1440].includes(width)) {
      await shot("v10-after-" + width);
      await click("return3d");
      await page.waitForTimeout(300);
      await shot("v10-frame-after-" + width);
      await click("nav-handoff");
    }
  }
  await page.setViewportSize({ width: 960, height: 540 });
  await page.evaluate(() => {
    document.body.style.zoom = "1.1";
  });
  assert(await get(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("#link-03").focus();
  await page.keyboard.press("Tab");
  assert.equal(await get(() => document.activeElement.id), "sendFile");
  await page.evaluate(() => {
    document.body.style.zoom = "";
  });
  await page.locator(".reserve summary").focus();
  await page.keyboard.press("Enter");
  assert(await page.locator(".oldLinks a").last().isVisible());
  await page.locator(".oldLinks a").last().focus();
  assert(await get(() => document.activeElement.getBoundingClientRect().bottom < innerHeight));
  await click("guide");
  await page.keyboard.press("Escape");
  await large();
  // A legacy bookmark uses 02's own index. No 04 scripts on its default route.
  await page.goto(file("sensor.html"));
  await page.waitForURL("**/02-sensors/index.html");
  await page.waitForFunction(() => last > 0 && aircraft.exterior.eve);
  await page.goto(file("sensor.html") + "?compat=c054d34");
  await page.waitForFunction(() => window.sense04);
  await checkFiles(page, packets);

  async function checkFiles(p, packets) {
    const send = async (data, match) => {
      await p.evaluate(() => (document.getElementById("receipt").textContent = ""));
      await p.setInputFiles("#receive", {
        name: "trial.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      });
      await p.waitForFunction(
        (text) => document.getElementById("receipt").textContent.includes(text),
        match,
      );
    };
    await p.selectOption("#sky", "雨");
    for (const [i, packet] of packets.entries()) {
      await send(packet, packet.scenario_id);
      await p.waitForFunction(() => aircraft.group.visible);
      assert.equal(await p.inputValue("#sky"), "雨");
      await p.selectOption("#perspective", "pilot");
      await p.waitForFunction((v) => camera.fov === v, [84, 68, 74][i]);
      const xyz = await p.evaluate(() =>
        camera.position.clone().sub(pos).applyAxisAngle(up, yaw).toArray(),
      );
      assert(Math.abs(xyz[2] + [0.018, 2.15, 3.25][i]) < 1e-4);
      console.log("file", packet.scenario_id, xyz);
    }
    await send(packets[2], "EVT-02");
    await p.evaluate(() => {
      window.saved = sense04.plane;
    });
    const previous = () =>
      p.evaluate(
        () =>
          sense04.plane === window.saved &&
          aircraft.group.children.includes(window.saved.m.root) &&
          !aircraft.exterior.eve.visible,
      );
    for (const mutate of [
      (x) => (x.module = "04-design"),
      (x) => (x.scenario_id = "UAV-01"),
      (x) => delete x.model_version,
      (x) => (x.validation.basis.units.diameter = "m"),
      (x) => (x.parameters.inputs.direction = -30),
      (x) => (x.parameters.rotors[0].rpm = 0),
      (x) => x.validation.datasets.pop(),
      (x) => (x.parameters.frame.length = 120),
      (x) => (x.parameters.inputs.wind += 1),
      (x) => (x.draft = true),
    ]) {
      const bad = structuredClone(packets[1]);
      mutate(bad);
      await send(bad, "未接入");
      assert(await previous());
    }
    await p.setInputFiles("#receive", {
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from("{"),
    });
    await p.waitForFunction(() =>
      document.getElementById("receipt").textContent.includes("格式错误"),
    );
    assert(await previous());
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      (async () => {
        await p.focus("#eveBack");
        await p.keyboard.press("o");
      })(),
    ]);
    await chooser.setFiles([]);
    assert(await previous());
    // Inject a failure before swapping the currently displayed aircraft.
    await p.evaluate(() => {
      window.nativeView = changeView;
      changeView = () => {
        throw Error("视角切换失败");
      };
    });
    await send(packets[0], "视角切换失败");
    assert(await previous());
    await p.evaluate(() => {
      changeView = window.nativeView;
    });
    await p.evaluate((packet) => {
      const f = new File([JSON.stringify(packet)], "late.json");
      const reader = f.text.bind(f);
      f.text = () =>
        new Promise((resolve) => {
          window.late = () => reader().then(resolve);
        });
      const list = new DataTransfer();
      list.items.add(f);
      document.dispatchEvent(new DragEvent("drop", { dataTransfer: list }));
    }, packets[0]);
    await p.click("#eveBack");
    await p.evaluate(() => window.late());
    assert(
      await p.evaluate(
        () => !sense04.plane && aircraft.exterior.eve.visible && camera.near === 0.6,
      ),
    );
    assert.equal(await p.inputValue("#sky"), "雨");
    await p.click("#reset");
    assert.equal(await p.inputValue("#sky"), "晴");
    console.log("bad files, repeat, cancel, late drop, rollback and Eve passed");
  }
};
