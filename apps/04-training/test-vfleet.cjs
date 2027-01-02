const path = require("node:path");
const assembly = require("./test-assembly.cjs");
module.exports = async ({ assert, page, context, click, fill, file, download }) => {
  const url = file("../03-planning/index.html");
  const designs = [];
  page.setDefaultTimeout(30000);
  const shot = async (p, name) => {
    await p.mouse.move(0, 0);
    assert(await p.evaluate(() => [document.documentElement, ...document.querySelectorAll("aside")]
      .every((e) => e.scrollWidth <= e.clientWidth + 1)));
    await p.screenshot({path:path.join(__dirname,"outputs","p3-" + name + ".png")});
  };
  const inspect = async (p, index, expected) => {
    const actual = await p.evaluate((i) => {
      const u = units[i], f = u.plane, m = f.m, meshes = [];
      for (const group of [m.body, m.structure.kit]) group.traverseVisible((o) => {
        if (!o.isMesh) return;
        const v = o.geometry.attributes.position;
        let norm = 0;
        for (let j = 0; j < v.array.length; j++) norm += Math.abs(v.array[j]);
        meshes.push([o.name, v.count, Math.round(norm * 1e5)]);
      });
      return {
        id: f.design.id, meshes, settings: m.rotors.map((r) => r.settings),
        native: m.root.scale.toArray(), load: f.design.inputs.load,
        ok: f.drawn && m.root.parent === u.model && u.model.parent === scene &&
          u.model.visible && !u.standard.visible && !units[0].plane && units[0].model === eve.group,
        response: f.response, mass: f.result.mass, endurance: f.result.minutes,
      };
    }, index);
    assert(actual.ok);
    assert.equal(actual.id,expected.id);
    assert.deepEqual(actual.native,[1,1,1]);
    assert.deepEqual(actual.meshes, expected.geometry.meshes);
    assert.deepEqual(actual.settings,expected.packet.parameters.rotors);
    assert.equal(actual.load,expected.load);
    assert.equal(actual.mass,expected.mass);
    assert.equal(actual.endurance,expected.minutes);
    assert.equal(actual.response.minutes,actual.endurance);
    assert(actual.response.speed > 0);
    return actual.response;
  };
  let lastTab;
  for (const [id,load] of [["UAV-01",0.002],["EVT-01",50],["EVT-02",120]]) {
    await assembly.modify(page,id);
    await click("nav-metrics");
    await fill("lab-drive",110);
    await fill("lab-load",load);
    const [mass,minutes] = await page.evaluate(() => [Lab.result.mass,Lab.result.minutes]);
    await click("nav-tests");
    await click("startTrials");
    await click("nav-handoff");
    const packet = await download("sendFile");
    const geometry = await page.evaluate(assembly.geometry);
    const expected = {id,load,mass,minutes,packet,geometry};
    designs.push(expected);
    await click("link-03");
    await page.waitForFunction(() => ["ok","error"].includes(document.getElementById("target-03").dataset.state));
    const message = await page.innerText("#target-03");
    assert(message.includes(id) && await page.getAttribute("#target-03","data-state") === "ok", message);
    const p = context.pages().filter((p) => p.url().split("#")[0] === url).at(-1);
    assert(p,"03 正式入口");
    await p.bringToFront();
    const index = await p.evaluate(id => units.findIndex(u => u.plane?.design.id === id),id);
    assert(index > 0);
    if (lastTab) assert.equal(p,lastTab);
    assert.equal(index,designs.length);
    assert(message.endsWith("F0" + (index + 1)), message);
    const r = await inspect(p,index,expected);
    console.log("direct",id,"F0" + (index + 1),load,minutes,r.speed);
    await p.click("#follow");
    await p.waitForFunction("zoom === 225");
    await shot(p,id);
    await p.click("#home");
    const saved = await p.evaluate(() => fleet().map((u) => u.model.uuid));
    await page.bringToFront();
    await click("link-03");
    await page.waitForFunction(() => document.getElementById("target-03").dataset.state === "ok");
    assert.equal(await page.innerText("#target-03"), message);
    assert.deepEqual(await p.evaluate(() => fleet().map((u) => u.model.uuid)),saved);
    lastTab = p;
    await page.bringToFront();
    if (designs.length < 3) await click("return3d");
  }
  // Locked and full teams must not lose a previous installation.
  const refuse = async (reason) => {
    const occupied = "fleet().map(u=>u.model.uuid)";
    const prev = await lastTab.evaluate(occupied);
    await page.bringToFront();
    await click("link-03");
    await page.waitForFunction(() => document.getElementById("target-03").dataset.state === "error");
    assert.match(await page.innerText("#target-03"),reason);
    assert.deepEqual(await lastTab.evaluate(occupied),prev);
  };
  await lastTab.click("#start");
  await lastTab.click("#pause");
  await refuse(/锁定/);
  await lastTab.click("#reset");
  await lastTab.selectOption("#slot","F05");
  await lastTab.setInputFiles("#receive", {name:"extra.json",mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify(designs[0].packet))});
  await lastTab.waitForFunction("units[4].plane?.drawn");
  await page.bringToFront();
  await click("nav-metrics");
  await fill("lab-drive",111);
  await click("nav-tests");
  await click("startTrials");
  await click("nav-handoff");
  await refuse(/没有可用机位/);
  console.log("direct repeat, locked and fully occupied team PASS");
  await lastTab.close();
  const p = await context.newPage();
  await p.goto(url);
  await p.waitForFunction("ready && eve.exterior.eve");
  await p.setViewportSize({width:960,height:540});
  const ev = (s) => p.evaluate(s);
  const hit = (k) => p.click("#" + k);
  const choose = (slot) => p.selectOption("#slot",slot);
  const read = async (packet,ok = true) => {
    await p.setInputFiles("#receive",{
      name:"trial.json", mimeType:"application/json",
      buffer:Buffer.from(typeof packet === "string" ? packet : JSON.stringify(packet)),
    });
    await p.waitForFunction("ui('stopImport').hidden");
    const result = await p.innerText("#receipt");
    assert.equal(!await ev("ui('receipt').classList.contains('invalid')"),ok,result);
  };
  const owners = "points.map(p=>[p.owner.id,!!p.manual,...p.v.toArray()])";
  await hit("list button:nth-child(2)");
  await p.selectOption("#owner","F02");
  const original = await ev(owners);
  for (const i of [0,1,2]) {
    await choose("F0"+(i+2));
    await read(designs[i].packet);
    await p.waitForFunction("selected.plane?.drawn");
    await inspect(p,i+1,designs[i]);
  }
  assert.deepEqual(await ev(owners),original);
  await shot(p,"mixed-small");
  await p.setViewportSize({width:1440,height:860});
  await shot(p,"mixed");
  const config = "fleet().map(u=>[u.id,u.plane?.design.id,u.model.uuid])";
  const initial = await ev(config);
  for (const mutate of [
    (o)=>o.schema_version="9", (o)=>o.model_version="old",(o)=>o.parameters.inputs.load=0,
    (o)=>o.validation.datasets.pop(),(o)=>o.validation.basis.units.load="g",
    (o)=>o.scenario_id="F01",(o)=>delete o.validation,
  ]) {
    const bad = structuredClone(designs[2].packet);
    mutate(bad);
    await read(bad,false);
  }
  await read("{",false);
  assert.deepEqual(await ev(config),initial);
  p.once("dialog", d => d.dismiss());
  await read(designs[0].packet);
  assert.deepEqual(await ev(config), initial);
  await choose("F05");
  await ev(`window.oldRead = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function() {
      File.prototype.arrayBuffer = oldRead;
      return new Promise(resolve=>window.finishLate=()=>resolve(oldRead.call(this)))
    }`);
  await p.setInputFiles("#receive", {name:"late.json",mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify(designs[1].packet))});
  await p.waitForFunction("typeof finishLate==='function'");
  await hit("stopImport");
  await ev("finishLate()");
  await choose("F02");
  await hit("fleet button:nth-child(2)");
  assert.deepEqual(await ev(config),initial);
  console.log("JSON all three, damaged/obsolete files, cancelled replacement and late read PASS");
  await hit("start");
  await p.waitForFunction("elapsed>0.3");
  await hit("pause");
  assert(await ev("locked&&!running&&ui('receive').disabled&&ui('unload').disabled"));
  const velocities = await ev("fleet().map(u=>[u.v.distanceTo(u.origin)/elapsed,u.plane?.response.speed||50])");
  for (const [v,expected] of velocities) assert(Math.abs(v-expected)<1e-5);
  assert(await ev("fleet().filter(u=>u.plane).every(u=>u.plane.m.rotors.every(r=>r.angle!==0))"));
  const angles = "fleet().filter(u=>u.plane).map(u=>u.plane.m.rotors.map(r=>r.angle))";
  const paused = await ev(angles);
  await p.waitForTimeout(250);
  assert.deepEqual(await ev(angles),paused);
  await shot(p,"flying");
  await hit("start");
  const times = await ev(`(()=>{
    const eta=fleet().map(u=>patrol.eta(u));
    for(let i=0;running&&i<5000;i++) advance(0.37);
    return {eta,flown:fleet().map(u=>u.flown),elapsed,
      done:done(),report:ui('report').textContent,
      arrived:fleet().every(u=>u.v.equals(route(u).at(-1).v))};
  })()`);
  assert(times.arrived && times.done===15);
  assert.match(times.report,/全部航点已完成/);
  assert(Math.abs(times.elapsed - Math.max(...times.eta)) < 1e-6);
  times.eta.forEach((eta,i)=>assert(Math.abs(eta-times.flown[i])<1e-6));
  console.log("mixed speed and task times",velocities,times);
  await shot(p,"complete");
  await hit("reset");
  await hit("auto");
  assert(await ev("points[1].manual && points[1].owner===units[1] && fleet().flatMap(route).length===15"));
  console.log("assigned",await ev("fleet().map(u=>[u.id,route(u).length,patrol.eta(u)])"));
  await hit("start");
  const rerouted = await ev(`(()=>{
    const eta = Math.max(...fleet().map(u=>patrol.eta(u)));
    advance(1500);
    return {eta,elapsed,running,count:done(),ordered:fleet().every(u=>
      route(u).every((p,i,r)=>p.done&&p.arrival>=(i?r[i-1].arrival:0)))};
  })()`);
  assert(rerouted.ordered && rerouted.count === 15 && !rerouted.running);
  assert(Math.abs(rerouted.elapsed-rerouted.eta)<1e-6);
  console.log("reassigned actual",rerouted);
  await hit("reset");
  await ev(`points.forEach((p,i)=>{p.manual=true;p.owner=units[1];p.v.x=-5030+(i%2?2000:-2000)});home();draw()`);
  assert(await p.isDisabled("#start"));
  assert.match(await p.innerText("#state"), /续航不足/);
  assert(!await ev("ui('start').onclick();running"));
  assert.equal(await p.locator("#unload").count(),1);
  await shot(p,"range");
  await hit("unload");
  assert(await ev("!units[1].plane && units[1].model.visible && units[2].plane && units[3].plane && !ui('start').disabled"));
  await hit("add");
  await choose("F06");
  await read(designs[2].packet);
  await p.waitForFunction("units[5].plane?.drawn");
  await inspect(p,5,designs[2]);
  p.once("dialog",d=>d.accept());
  await hit("preset");
  assert(await ev("n===5 && units.every(u=>!u.plane) && points.length===15 && !locked"));
  await hit("centerLink");
  await p.waitForURL(/emergency\/index.html/);
  await p.close();
  console.log("range guard, slot 06, restore and emergency link PASS");
};
