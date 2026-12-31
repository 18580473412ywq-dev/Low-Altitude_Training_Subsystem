const assert = require("node:assert/strict");
const { chromium } = require("../01-scene/node_modules/playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const Lab = require("./catalogue.js"),
  findPlans = require("./planner.js");
const unpack = (data) => Lab.load(JSON.parse(JSON.stringify(data)));
const load = (state) => unpack(Lab.pack(state));
const sample = require("./example.json");
// Independent exhaustive search including optional units and empty slots.
function baseline(state) {
  const frame = Lab.airframes[state.airframe];
  const lib = { ...Lab.stock, ...state.custom };
  const current = state.fits[state.airframe],
    fit = {};
  const min = { changes: Infinity, kg: Infinity, watts: Infinity };
  function visit(i) {
    if (i === frame.slots.length) {
      const env = Lab.missions[state.scenario];
      const devices = Object.values(fit)
        .filter(Boolean)
        .map((id) => lib[id]);
      if (devices.some((d) => d.low > env.temp || d.high < env.temp)) return;
      if (
        !Object.entries(env.needs).every(([k, r]) =>
          devices.some((d) => d.kind === k && d.range >= r),
        )
      )
        return;
      const sum = (k) => +devices.reduce((n, d) => n + d[k], 0).toFixed(8);
      if (sum("kg") > frame.kg || sum("watts") > frame.watts) return;
      min.changes = Math.min(
        min.changes,
        Object.keys(fit).filter((k) => fit[k] !== current[k]).length,
      );
      for (const key of ["kg", "watts"])
        min[key] = Math.min(min[key], sum(key));
      return;
    }
    const slot = frame.slots[i];
    for (const key of [null, ...Object.keys(lib)]) {
      if (key && !slot.accept.includes(lib[key].kind)) continue;
      fit[slot.id] = key;
      visit(i + 1);
    }
  }
  visit(0);
  return min;
}
function check(state) {
  const answer = findPlans(state, Lab),
    min = baseline(state);
  for (const [goal, field] of [
    ["fewest", "changes"],
    ["light", "kg"],
    ["power", "watts"],
  ]) {
    const p = answer.best[goal];
    assert.equal(p?.[field] ?? Infinity, min[field]);
    if (p) {
      const next = structuredClone(state);
      next.fits[state.airframe] = p.fit;
      assert.deepEqual(Lab.evaluate(load(next)).issues, []);
    }
  }
  return answer;
}
for (const airframe of ["eve", "kite"])
  for (const scenario of Object.keys(Lab.missions)) {
    const state = { ...Lab.initial(), airframe, scenario };
    const result = check(state);
    const impossible =
      airframe === "kite" && ["night", "cold", "fog"].includes(scenario);
    assert.equal(
      result.status,
      impossible
        ? "现有库无解"
        : airframe === "eve" && scenario === "routine"
          ? "当前达标"
          : "调整可达标",
    );
    if (impossible) {
      assert.ok(!result.reasons.join().includes("机型安装位限制"));
      if (scenario === "night")
        assert.match(result.reasons.join(), /NV-9.*2.1 kg.*1.6 kg/);
      const night = scenario === "night";
      state.custom.user1 = {
        ...Lab.stock[night ? "far" : "wide"],
        name: "定制",
        kg: 0.78,
        watts: 14,
      };
      assert.equal(check(state).status, "调整可达标");
    }
  }
const wrong = Lab.initial();
wrong.fits.eve.A = "rd";
assert.match(Lab.evaluate(wrong).issues.join(), /不兼容/);
const tradeoff = { ...Lab.initial(), airframe: "kite", scenario: "night" };
tradeoff.custom.user1 = { ...Lab.stock.far, kg: 1.5, watts: 9 };
assert.equal(check(tradeoff).status, "现有库无解"); // fits alone but not with IMU
tradeoff.custom.user1.kg = 0.65;
tradeoff.custom.user2 = { ...Lab.stock.far, kg: 0.45, watts: 16 };
const options = check(tradeoff).best;
assert.equal(options.light.fit.A, "user2");
assert.equal(options.power.fit.A, "user1");
const legacy = structuredClone(sample);
const m = legacy.parameters.mounts[0];
legacy.parameters.editor.custom.user2 = { ...m.device, name: "历史微光" };
legacy.parameters.editor.fits.eve.A = m.model_id = "user2";
m.device = legacy.parameters.editor.custom.user2;
assert.equal(unpack(legacy).custom.user2.gainDb, 28);
const invalid = Lab.pack(unpack(legacy));
delete invalid.parameters.editor.custom.user2.gainDb;
assert.throws(() => unpack(invalid));
for (const d of [Lab.stock.nv, Lab.stock.ir, Lab.stock.rd, Lab.stock.imu]) {
  const state = Lab.initial();
  state.custom.user3 = { ...d, name: "自定义" };
  assert.deepEqual(load(state), state);
  for (const [key, [, low, high]] of Object.entries(Lab.special[d.kind])) {
    for (const v of [
      NaN,
      Infinity,
      null,
      Array.isArray(low) ? "x" : low - 0.01,
      high + 0.01,
    ])
      assert.throws(() => Lab.validate({ ...d, [key]: v }));
  }
}
assert.throws(() => Lab.validate({ ...Lab.stock.ir, targetMax: -21 }));
assert.throws(() => Lab.validate({ ...Lab.stock.rd, alertM: 1250 }));
console.log(
  "PASS 10 default combinations vs exhaustive search, 3 custom recoveries, competing strategies, 1.0 migration and validation",
);
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1440, height: 900 },
    });
    p.setDefaultTimeout(7000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const click = (k) => p.click("#" + k);
    const select = (k, v) => p.selectOption("#" + k, v);
    const fill = (k, v) => p.fill("#" + k, String(v));
    const text = (k) => p.locator("#" + k).innerText();
    const state = () => p.evaluate(() => plan);
    const shot = (name) =>
      p.screenshot({
        path: path.join(
          __dirname,
          process.env.REVIEW_DIR || "review",
          "v03-" + name + ".jpg",
        ),
        quality: 92,
      });
    await p.goto(pathToFileURL(path.join(__dirname, "index.html")).href);
    await p.waitForFunction("studioView.asset.eve");
    assert.equal(await text("feasible"), "当前达标");
    await shot("main");
    assert.ok(await p.isVisible("#installed"));
    await select("model", "ir");
    await click("install");
    assert.match(await text("detail"), /失去能力\s+夜视/);
    assert.match(await text("detail"), /类别.*夜视.*热成像/);
    await click("cancel");
    await select("model", "nv");
    await click("editModel");
    await fill("name", "同值夜视");
    await click("newModel");
    await click("install");
    assert.match(await text("detail"), /仅型号变化/);
    await click("allRows");
    assert.equal(await p.locator(".deviceDiff tr:visible").count(), 11);
    await click("cancel");
    await select("model", "far");
    assert.match(await text("coneInfo"), /已装夜视\s+量程\s+650 m/);
    assert.match(await text("deviceIntro"), /量程\s+1,200 m/);
    await select("model", "nv");
    await click("openPlan");
    assert.equal(await p.isVisible("#propose"), false);
    await select("strategy", "power");
    assert.equal(await p.isVisible("#propose"), true);
    await p.keyboard.press("Escape");
    await click("more");
    await click("help");
    assert.equal(await p.isVisible("#tools"), false);
    await click("closeHelp");
    const original = await state();
    await click("editModel");
    await fill("range", 0);
    await click("advanced");
    await click("newModel");
    assert.equal(await p.evaluate(() => document.activeElement.id), "range");
    assert.equal(await p.isVisible("#range-hint"), true);
    await fill("range", 1000);
    await click("notes summary");
    assert.equal(await p.isVisible("#effect"), true);
    await click("cancelModel");
    await click("editModel");
    assert.equal(await p.inputValue("#range"), "650");
    assert.equal(await p.isVisible("#effect"), false);
    await p.keyboard.press("Escape");
    assert.deepEqual(await state(), original);

    const sizes = [
      [1920, 1080],
      [1662, 944],
      [1440, 900],
      [1366, 768],
      [1280, 720],
      [1024, 768],
      [768, 1024],
      [390, 844],
    ];
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await select("mission", "cold");
      assert.equal(await text("feasible"), "调整可达标");
      assert.equal(await p.isVisible("#quickIssue"), true);
      for (const key of [
        "custom",
        "requirements",
        "suggest",
        "strategy",
        "capabilities",
        "solutions",
      ])
        assert.equal(await p.isVisible("#" + key), false);
      assert.ok(
        await p.evaluate(() => {
          const within = (el) =>
            el.clientWidth >= el.scrollWidth &&
            el.clientHeight >= el.scrollHeight;
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            (innerWidth <= 900 ||
              document.documentElement.scrollHeight <= innerHeight) &&
            [...document.querySelectorAll("aside,.rack")].every(within)
          );
        }),
        "main layout " + width,
      );
      for (const [entry, modal] of [
        ["openPlan", "planBox"],
        ["editModel", "modelBox"],
      ]) {
        await click(entry);
        assert.ok(
          await p.locator("#" + modal).evaluate((el) => {
            const r = el.getBoundingClientRect();
            return (
              el.open &&
              el.scrollWidth <= el.clientWidth &&
              r.top >= 0 &&
              r.bottom <= innerHeight
            );
          }),
          modal + " at " + width,
        );
        await p.keyboard.press("Escape");
        assert.equal(await p.isVisible("#" + modal), false);
      }
      await select("plane", "kite");
      await select("mission", "night");
      assert.equal(await text("feasible"), "现有库无解");
      await click("openPlan");
      assert.equal(await p.isVisible("#strategy"), false);
      await click("closePlan");
      await select("plane", "eve");
    }
    console.log(
      "PASS 8 layouts, compact view, dialogs, invalid tab focus, help, cancel and Esc",
    );
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.evaluate((data) => {
      localStorage.clear();
      localStorage.setItem("02.sensors.scheme.1", JSON.stringify(data));
    }, legacy);
    await p.reload();
    await p.waitForFunction("studioView.asset.eve");
    assert.match(await text("scheme"), /旧版方案/);
    assert.equal((await state()).custom.user2.gainDb, 28);
    await select("plane", "kite");
    await p.setViewportSize({ width: 390, height: 844 });
    await select("model", "far");
    await click("install");
    assert.match(await text("detail"), /载荷超限/);
    assert.ok(
      await p
        .locator("#confirmBox")
        .evaluate((el) => el.clientWidth >= el.scrollWidth),
    );
    await click("cancel");
    await click("remove");
    await click("confirm");
    await select("model", "mini");
    await click("install");
    assert.match(await text("detail"), /安装\s+A\s+空位 → NV-S/);
    await click("confirm");
    await p.setViewportSize({ width: 1440, height: 900 });
    assert.equal(await text("feasible"), "现有库无解");
    await click("openPlan");
    assert.equal(await p.isVisible("#solutions"), false);
    assert.match(await text("suggest"), /2.1 kg.*1.6 kg/);
    await shot("kite");
    await click("closePlan");
    await click("editModel");
    await click("advanced");
    await fill("gainDb", 45);
    await fill("noisePct", 3);
    await select("resolution", "1920×1080");
    await click("basic");
    await fill("range", 1100);
    await fill("name", "轻型夜视 1100");
    await click("newModel");
    assert.equal(await text("feasible"), "调整可达标");
    const custom = Object.values((await state()).custom).at(-1);
    assert.equal(custom.gainDb, 45);
    assert.equal(custom.resolution, "1920×1080");
    const before = await state();
    await click("install");
    assert.match(await text("detail"), /解决告警/);
    assert.match(await text("detail"), /增益 dB/);
    assert.equal(await p.locator(".deviceDiff .changed:visible").count(), 4);
    assert.equal(await p.locator(".deviceDiff .unchanged:visible").count(), 0);
    await shot("compare");
    await click("allRows");
    assert.equal(await p.locator(".deviceDiff .unchanged:visible").count(), 6);
    await click("allRows");
    await click("cancel");
    assert.deepEqual(await state(), before);
    await click("openPlan");
    await click("propose");
    await click("confirm");
    assert.equal(await text("feasible"), "当前达标");
    await click("more");
    await click("saveAs");
    await fill("schemeName", "夜巡");
    await click("confirm");
    const night = await state();
    await click("remove");
    assert.match(await text("detail"), /新增告警/);
    assert.match(await text("detail"), /待拆卸/);
    await click("cancel");
    await select("mission", "cold");
    await p.reload();
    assert.equal((await state()).scenario, "cold");
    await click("save");
    await click("cancel");
    await click("more");
    await click("saveAs");
    await fill("schemeName", "夜巡");
    await click("confirm");
    assert.match(await text("detail"), /名称已存在/);
    await fill("schemeName", "极寒");
    await click("confirm");
    await click("manage");
    await click("libraryList .saved:last-child button:nth-of-type(2)");
    await fill("schemeName", "低温测试");
    await click("confirm");
    assert.match(await text("libraryList"), /低温测试/);
    await shot("plans");
    await click("libraryList .saved:last-child button:nth-of-type(3)");
    await click("cancel");
    assert.equal(await p.locator(".saved").count(), 3);
    await click("libraryList .saved:last-child button:nth-of-type(3)");
    await click("confirm");
    assert.equal(await p.locator(".saved").count(), 2);
    await click("libraryList .saved:last-child button:first-of-type");
    await click("confirm");
    assert.deepEqual(await state(), night);
    await select("plane", "eve");
    await select("mission", "cold");
    await click("slots button:nth-child(2)");
    await click("editModel");
    await click("advanced");
    await fill("targetMin", 100);
    await fill("targetMax", 100);
    await click("newModel");
    assert.match(await text("customError"), /目标测温/);
    await fill("targetMax", 650);
    await fill("errorC", 1.5);
    await click("newModel");
    await click("slots button:nth-child(3)");
    await click("editModel");
    await click("advanced");
    await fill("alertM", 1300);
    await click("newModel");
    assert.match(await text("customError"), /告警距离/);
    await fill("alertM", 500);
    await fill("scanHz", 1.5);
    await fill("name", "R-12 快扫");
    await click("newModel");
    await click("slots button:nth-child(4)");
    await click("editModel");
    await click("advanced");
    await fill("bias", 0.2);
    await fill("drift", 7);
    await click("newModel");
    await click("slots button:nth-child(3)");
    const radarId = await p.evaluate(() =>
      Object.keys(plan.custom).find((k) => plan.custom[k].scanHz === 1.5),
    );
    await select("model", radarId);
    await click("install");
    await click("confirm");
    const navigation = p.waitForEvent("framenavigated", {
      predicate: (f) => f.url().includes("preview.html"),
    });
    await click("open");
    const frame = await navigation;
    await frame.waitForLoadState("load");
    await frame.waitForFunction("last>0&&city.ready");
    await p.click("#devicePicker");
    await p.click('[data-id="C"]');
    await frame.waitForFunction(
      "feeds.current?.device.scanHz===1.5 && uniforms.deviceMode.value===3",
    );
    assert.equal(await frame.evaluate(() => feeds.current.device.alertM), 500);
    await click("assembly");
    const edited = await state();
    assert.deepEqual(load(edited), edited);
    await p.reload();
    assert.deepEqual(await state(), edited);
    await p.waitForFunction("studioView.asset.eve");
    await click("slots button:nth-child(3)");
    await click("editModel");
    await click("advanced");
    await p.focus("#scanHz");
    await shot("editor");
    await click("cancelModel");
    await click("openPlan");
    assert.equal(await p.isVisible("#suggest button"), false);
    await shot("solution");
    assert.match(await text("issues"), /3 台设备温度越界（A、B、D）/);
    await click("issues summary");
    assert.match(await text("issues"), /IR-6.*超出/);
    await click("suggest summary");
    await click("suggest button:first-of-type");
    assert.match(await text("detail"), /仍需处理/);
    await click("cancel");
    assert.equal(await p.isVisible("#planBox"), true);
    await select("strategy", "light");
    await click("propose");
    await click("confirm");
    assert.equal(await text("feasible"), "当前达标");
    await click("save");
    await click("confirm");
    const saved = await state();
    await click("more");
    await click("reset");
    await click("confirm");
    await click("manage");
    await click("libraryList .saved:last-child button:first-of-type");
    await click("confirm");
    assert.deepEqual(await state(), saved);
    await p.setInputFiles("#file", path.join(__dirname, "example.json"));
    await click("cancel");
    assert.deepEqual(await state(), saved);
    await p.setInputFiles("#file", path.join(__dirname, "example.json"));
    await click("confirm");
    assert.deepEqual(await state(), Lab.load(sample));
    assert.deepEqual(errors, []);
    console.log(
      "PASS UI legacy, 4 specialized forms, draft, compare/cancel, atomic fit, named copies, conflicts, rename/delete, reload and import",
    );
  } finally {
    await b.close();
  }
})();
