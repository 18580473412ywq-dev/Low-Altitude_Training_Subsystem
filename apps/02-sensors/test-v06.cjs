const { chromium } = require("../01-scene/node_modules/playwright-core");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const url = (name) =>
  require("node:url").pathToFileURL(path.join(__dirname, name)).href;
const lab = require("./catalogue.js"),
  P = require("./perception.js"),
  find = require("./planner.js");
const sample = require("./example-v06.json"),
  state = lab.load(sample),
  env = lab.environment(state);
assert.deepEqual(JSON.parse(JSON.stringify(lab.pack(state))), sample);
assert.equal(find(state, lab).status, "调整可达标");
assert.equal(find({ ...state, airframe: "kite" }, lab).status, "现有库无解");
const [first] = P.targets([20, 300, 4, 0], 2, false, env.targets);
assert(Math.abs(first.x - 20 - 340 * Math.sin((-14 * Math.PI) / 180)) < 1e-6);
assert.equal(first.y, 242);
for (const change of [
  { name: " " },
  { targets: [] },
  { needs: {} },
  { needs: { radar: 0 } },
  { needs: { inertial: 1 } },
  { hour: 8 },
  { sky: "风" },
  { site: "constructor" },
  { fog: 101 },
  { temp: -101 },
  { targets: [...env.targets, ...env.targets] },
  ...Object.keys(lab.targetFields).map((k) => ({
    targets: [{ ...env.targets[0], [k]: 99999 }],
  })),
]) {
  assert.throws(() => lab.validateScene({ ...env, ...change }));
}
for (const change of [
  (d) => d.parameters.environment.targets[0].temp++,
  (d) => (d.parameters.editor.scenes.scene7 = env),
  (d) => (d.scenario_id = "scene123"),
  (d) => (d.schema_version = "1.1"),
]) {
  const copy = structuredClone(sample);
  change(copy);
  assert.throws(() => lab.load(copy));
}
console.log("PASS schema, custom geometry, planner and invalid data");
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await browser.newPage({
        offline: true,
        viewport: { width: 1440, height: 900 },
      }),
      errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (id) => p.click("#" + id),
      select = (id, value) => p.selectOption("#" + id, String(value)),
      fill = (id, v) => p.fill("#" + id, String(v));
    const scene = () => p.evaluate(() => Lab.environment(plan)),
      value = (id) => p.inputValue("#" + id);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v06-" + name + ".jpg",
        ),
        quality: 91,
      });
    await p.goto(url("index.html"));
    await click("editScene");
    assert(await p.isHidden("#dropScene"));
    await click("taskTab");
    await click("need-radar");
    await click("need-inertial");
    await click("saveScene");
    assert.match(await p.innerText("#sceneError"), /至少/);
    await click("cancelScene");
    await click("confirm");
    assert.equal(await value("mission"), "routine");
    await click("editScene");
    await fill("sceneName", env.name);
    await fill("sceneTask", env.task);
    await select("sceneSite", env.site);
    await click("envTab");
    await select("sceneSky", env.sky);
    await select("sceneHour", env.hour);
    await fill("sceneTemp", env.temp);
    await p.locator("#sceneFog").evaluate((e, v) => {
      e.value = v;
      e.dispatchEvent(new Event("input", { bubbles: true }));
    }, env.fog);
    await click("taskTab");
    await click("need-thermal");
    await fill("range-radar", 600);
    await fill("range-thermal", 900);
    assert.match(await p.innerText("#sceneCheck"), /热成像 ≥ 900/);
    await p.locator("#range-thermal").blur();
    assert(await p.locator("#envTab").evaluate((el) => el.offsetHeight < 50));
    await shot("environment");
    await click("targetTab");
    assert(await p.isDisabled("#addPoint"));
    await click("removePoint");
    await click("removePoint");
    await click("addPoint");
    const plot = await p.locator("#plot").boundingBox();
    const move = (x, y) =>
      p.mouse.move(plot.x + plot.width * x, plot.y + plot.height * y);
    await move(0.7, 0.35);
    await p.mouse.down();
    await move(0.3, 0.3);
    await p.mouse.up();
    assert(+(await value("pt-bearing")) < 0);
    await click("exactPoint summary");
    await fill("pt-distance", 6);
    await click("envTab");
    await click("saveScene");
    assert(await p.isVisible("#targetPage"));
    await fill("pt-distance", 340);
    for (let i = 2; i >= 0; i--) {
      await p.locator("#pointList button").nth(i).click();
      for (const [key, v] of Object.entries(env.targets[i]))
        await fill("pt-" + key, v);
    }
    await p.locator("#pt-temp").blur();
    assert.equal(await value("coverageDevice"), "C");
    await select("coverageDevice", "B");
    assert.match(await p.innerText("#coverageResult"), /超过上限/);
    await fill("pt-temp", 120);
    assert.match(await p.innerText("#coverageResult"), /预计检出/);
    await fill("pt-up", 500);
    assert.match(await p.innerText("#coverageResult"), /视场外/);
    await fill("pt-up", -58);
    await fill("pt-distance", 1550);
    assert.match(await p.innerText("#coverageResult"), /超出量程/);
    await fill("pt-distance", 340);
    await fill("pt-temp", 710);
    await p.locator("#pt-temp").blur();
    await shot("targets");
    await click("saveScene");
    assert.deepEqual(await scene(), env);
    const id = await value("mission");
    assert.match(await p.innerText("#feasible"), /调整可达标/);
    assert.match(await p.innerText("#env"), /17:45/);
    await shot("assembly");
    await select("mission", "fire");
    await select("mission", id);
    await p.reload();
    await p.waitForSelector("#editScene");
    assert.deepEqual(await scene(), env);
    await click("editScene");
    await click("envTab");
    await fill("sceneTemp", 130);
    await click("saveScene");
    await click("cancel");
    await p.keyboard.press("Escape");
    assert.deepEqual(await scene(), env);
    await click("editScene");
    await click("envTab");
    await fill("sceneTemp", 130);
    await click("copyScene");
    assert.match(await p.innerText("#feasible"), /现有库无解/);
    await click("editScene");
    await fill("sceneName", env.name);
    await click("saveScene");
    assert.match(await p.innerText("#sceneError"), /已存在/);
    await fill("sceneName", "高温测试");
    await click("envTab");
    await fill("sceneTemp", 18);
    await click("taskTab");
    await fill("range-thermal", 500);
    await click("saveScene");
    await click("confirm");
    assert.match(await p.innerText("#feasible"), /当前达标/);
    await click("editScene");
    await click("dropScene");
    await click("cancel");
    await click("dropScene");
    await click("confirm");
    assert.equal(await value("mission"), "routine");
    await select("mission", id);
    await click("save");
    await fill("schemeName", "福田方案");
    await click("confirm");
    await click("more");
    const download = p.waitForEvent("download");
    await click("export");
    const doc = JSON.parse(
      fs.readFileSync(await (await download).path(), "utf8"),
    );
    assert.deepEqual(lab.environment(lab.load(doc)), env);
    await p.setInputFiles("#file", path.join(__dirname, "example-v06.json"));
    await click("confirm");
    assert.deepEqual(await scene(), env);
    await click("manage");
    await p.locator("#libraryList .saved button").first().click();
    await click("confirm");
    assert.equal(await value("mission"), id);
    console.log(
      "PASS scene editing, pointer, validation, restore, copy, delete, named plan and JSON",
    );
    await p.setViewportSize({ width: 390, height: 844 });
    await click("editScene");
    for (const tab of ["envTab", "targetTab"]) {
      await click(tab);
      assert(
        await p
          .locator("#sceneBox")
          .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      );
    }
    assert(
      await p.evaluate(
        () =>
          byId("removePoint").getBoundingClientRect().bottom <
          document
            .querySelector("#sceneForm .dialogActions")
            .getBoundingClientRect().top,
      ),
    );
    await shot("mobile");
    await click("cancelScene");
    await p.setViewportSize({ width: 1440, height: 900 });
    const nav = p.waitForEvent("framenavigated", {
      predicate: (f) => f.url().includes("preview.html"),
    });
    await click("open");
    const f = await nav;
    await f.waitForFunction(
      "typeof last!=='undefined'&&last>0&&city.ready&&!city.pending",
    );
    await p.click("#devicePicker");
    await p.click('[data-id="B"]');
    await f.waitForFunction(
      "feeds.current?.id==='B' && feeds.reading?.length>0",
    );
    assert.deepEqual(
      await f.evaluate(() => [
        site.value,
        sky.value,
        +hour.value,
        +el("fog").value,
      ]),
      ["futian", "雨", 17.75, 22],
    );
    const heat = await f.evaluate(() => feeds.reading);
    console.log(
      "Cockpit",
      heat.map((t) => [t.id, t.temp, t.measured, t.limit]),
    );
    assert.equal(heat[0].limit, "超过上限");
    assert.equal(heat[0].temp, 710);
    if (!(await f.isVisible("#site"))) await f.click("#environmentButton");
    await f.selectOption("#site", "air");
    await f.click("#reset");
    assert.equal(await f.inputValue("#site"), "futian");
    await f.waitForFunction("feeds.reading?.[0]?.temp===710");
    await shot("cockpit");
    await f.click("#readings");
    assert.match(await f.innerText("#readRows"), /任务 ≥ 900 m[\s\S]+量程不足/);
    assert.match(await f.innerText("#readRows"), /T3[\s\S]+超距/);
    await shot("inspection");
    await f.click("#closeReadings");
    const link = await p.locator("#experiment").evaluate((e) => e.href);
    assert(link.includes("#"));
    await p.evaluate(() => localStorage.clear());
    await p.goto(link);
    await p.waitForFunction(
      "typeof bench!=='undefined' && bench.ready && !city.pending && bench.sides[0].time>0",
    );
    await click("reset");
    await click("thermal");
    await p.waitForFunction("bench.sides[0].reading?.[0]?.temp===710");
    const pair = await p.evaluate(() => bench.sides.map((s) => s.reading));
    assert.equal(pair[0][0].limit, "超过上限");
    assert.equal(pair[1][0].measured, 708.7);
    assert.deepEqual(
      pair[0].map((t) => t.distance),
      heat.map((t) => t.distance),
    );
    assert.match(await p.innerText("#hint"), /两侧量程不足/);
    await shot("compare");
    await click("details");
    assert.match(await p.innerText("#rows"), /超距且在视场外/);
    await click("close");
    await click("tuneB");
    await fill("param-range", 1100);
    await click("paramForm .primary");
    await p.waitForFunction(
      "document.getElementById('hint').textContent.includes('B 符合')",
    );
    await click("details");
    assert.match(await p.innerText("#rows"), /视场外/);
    await shot("result");
    await click("close");
    await p.setViewportSize({ width: 390, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.setViewportSize({ width: 1440, height: 900 });
    await click("setup");
    await select("sky", "雪");
    await click("restoreEnv");
    assert.equal(await value("sky"), "雨");
    await click("radar");
    await p.waitForFunction("bench.sides[0].reading.hits?.length===3");
    await click("setup");
    await select("scenario", "");
    await p.waitForFunction("bench.sides[0].reading.hits?.[0]?.temp===46");
    await click("night");
    assert.equal(await value("hour"), "21");
    await p.setInputFiles("#file", path.join(__dirname, "example-v06.json"));
    await p.waitForFunction('document.getElementById("site").value==="futian"');
    assert.equal(await value("fog"), "22");
    assert.equal(await p.locator("#scenario option").count(), 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS mobile, cockpit, isolated A/B, scene switching, environment reset, thermal and radar",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
