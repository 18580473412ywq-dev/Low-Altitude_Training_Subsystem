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
  const assembly = require("./test-assembly.cjs");
  async function verified(id) {
    // Begin an independent verification run even after revisiting a saved retrofit.
    await model(id);
    await require("./test-reset.cjs")(page);
    await assembly.modify(page, id);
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
    await child.waitForURL(
      (url) =>
        url.protocol === "file:" && new URLSearchParams(url.hash.slice(1)).get("target") === id,
    );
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
  for (const packet of packets) {
    const id = packet.scenario_id;
    assert.deepEqual(await verified(id), packet);
    const p = await openTarget("02");
    await waitStatus("02", "已接收 · " + id);
    if (id === "UAV-01") await shot("p1-receipt");
    const saved = await assembly.exercise(p, packet, await page.evaluate(assembly.geometry));
    await p.close();
    if (id === "UAV-01") {
      // Unnamed 02 assembly must survive closing, a different trial and resending.
      const again = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      assert.deepEqual(
        await again.evaluate(() => JSON.parse(JSON.stringify(Lab.pack(plan)))),
        saved,
      );
      await again.close();
      await click("nav-metrics");
      await fill("lab-drive", 111);
      await click("nav-tests");
      await click("startTrials");
      await click("nav-handoff");
      const other = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      assert(
        await other.evaluate(
          () => !plan.gimbal && analysis.frame.trials.parameters.inputs.drive === 111,
        ),
      );
      await other.close();
      await click("nav-metrics");
      await fill("lab-drive", 110);
      await click("nav-tests");
      await click("startTrials");
      await click("nav-handoff");
      const back = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      assert.deepEqual(
        await back.evaluate(() => JSON.parse(JSON.stringify(Lab.pack(plan)))),
        saved,
      );
      await back.close();
      console.log("02 unsaved assembly recovered across 110→111→110");
    }
    if (id === "EVT-01") {
      const alt = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      const drafts = () =>
        alt.evaluate(() => {
          const marker = "02.sensors.plans.3";
          return [
            localStorage.getItem(marker),
            localStorage.getItem(marker + ".draft"),
            ...Object.keys(localStorage)
              .filter((k) => k.startsWith(marker + ".training."))
              .sort()
              .map((k) => localStorage.getItem(k)),
          ];
        });
      const original = await drafts();
      await alt.setInputFiles("#file", path.resolve(__dirname, "../02-sensors/example-v012.json"));
      await alt.click("#confirm");
      await alt.reload();
      await alt.waitForFunction(() => typeof studioView !== "undefined" && studioView.asset.eve);
      assert.equal(await alt.inputValue("#plane"), "eve");
      await alt.click("#manage");
      await alt.locator(".saved").filter({ hasText: "装配复核 UAV-01" }).getByText("重载").click();
      await alt.click("#confirm");
      assert.equal(await alt.inputValue("#plane"), "UAV-01");
      assert.deepEqual(await drafts(), original);
      await alt.close();
      const previous = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      assert.deepEqual(
        await previous.evaluate(() => JSON.parse(JSON.stringify(Lab.pack(plan)))),
        saved,
      );
      await previous.close();
      console.log("Eve file and unrelated named plan isolated from EVT-01 draft");
    }
    if (id === "EVT-02") {
      const bad = await openTarget("02");
      await waitStatus("02", "已接收 · " + id);
      const [key, raw] = await bad.evaluate(() => {
        const k = sessionStorage.getItem(
          "02.sensors.plans.3.request." + new URLSearchParams(location.hash.slice(1)).get("from04"),
        );
        const item = JSON.parse(localStorage.getItem(k));
        item.document.parameters.editor.frames["EVT-02"].trials.model_version = "old";
        const raw = JSON.stringify(item);
        localStorage.setItem(k, raw);
        return [k, raw];
      });
      await bad.reload();
      await bad.waitForFunction(() => typeof studioView !== "undefined" && studioView.asset.eve);
      assert.equal(await bad.evaluate((k) => localStorage.getItem(k), key), raw);
      assert.equal(await bad.inputValue("#plane"), "eve");
      await bad.close();
      console.log("Invalid draft left intact after reload");
    }
    await click("return3d");
  }
  await verified("EVT-02");
  await click("nav-handoff");
  for (const code of ["01", "03"]) {
    const p = await openTarget(code);
    if (code === "01") {
      await waitStatus("01", "已接收 · EVT-02");
      assert(await p.evaluate(() => city.ready && flightDeck.retrofit?.drawn &&
        aircraft.exterior.model === flightDeck.retrofit.m.root));
    }
    if (code === "03") {
      await waitStatus("03", "已接收 · EVT-02 · F02");
      assert(await p.evaluate(() => units[1].plane.drawn && units[1].plane.design.id === "EVT-02"));
      await p.waitForFunction(
        () =>
          typeof ready !== "undefined" &&
          ready &&
          document.querySelector("#fleet").children.length >= 5,
      );
      {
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
    console.log("Official entry", code, p.url().split("#")[0], state);
    assert(state.includes("已接收"));
    await snap(p, "v10-entry-" + code);
    await p.close();
  }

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
  await page.goto(file("sensor.html"));
  await page.waitForURL("**/02-sensors/index.html");
  await page.waitForFunction(() => typeof studioView !== "undefined" && studioView.asset.eve);
  await assembly.files(page, packets, true);
};
