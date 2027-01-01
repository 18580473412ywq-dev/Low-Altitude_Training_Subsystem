const path = require("node:path");
const assembly = require("./test-assembly.cjs");
const pilot = require("../01-scene/test-pilot.cjs");

module.exports = async ({ assert, page, click, fill, download, file, shot }) => {
  const take = async (p, name) => {
    await p.mouse.move(0, 0);
    await p.screenshot({ path: path.join(__dirname, "outputs", "p2-" + name + ".png") });
  };
  const popup = async (p, selector, module) => {
    const [tab] = await Promise.all([p.waitForEvent("popup"), p.click(selector)]);
    tab.setDefaultTimeout(30000);
    await tab.waitForLoadState("domcontentloaded");
    assert.equal(tab.url().split("#")[0], file("../" + module + "/index.html"));
    return tab;
  };
  async function open(id, code) {
    const p = await popup(page, "#link-" + code, code === "01" ? "01-scene" : "02-sensors");
    await page.waitForFunction(code =>
      ["ok","error"].includes(document.getElementById("target-" + code).dataset.state),
      code, {timeout: 38000});
    assert.equal(await page.innerText("#target-" + code), "已接收 · " + id);
    return p;
  }
  async function design(id, modified) {
    if (modified) await assembly.modify(page, id);
    else await page.click('[data-id="' + id + '"]');
    await click("nav-metrics");
    await fill("lab-direction", 90);
    await fill("lab-wind", id === "UAV-01" ? 4 : 10);
    await fill("lab-drive", 110);
    await click("nav-tests");
    await click("startTrials");
    await click("nav-handoff");
    const packet = await download("sendFile");
    const source = await page.evaluate(assembly.geometry);
    return { id, packet, source };
  }
  async function check(p, {id, packet, source}, withSensors = false) {
    await p.waitForFunction("city.ready && !city.pending && flightDeck.retrofit?.drawn");
    const state = await p.evaluate(() => {
      const f = flightDeck.retrofit;
      return [urban, f.packet, aircraft.exterior.model === f.m.root, aircraft.exterior.eve.visible,
        f.m.root.parent === aircraft.group, f.pods.length, inside, !!flightDeck.sensors,
        f.template.ground + f.m.root.position.y, wind.speed, wind.direction, f.m.rotors.map(r=>r.angle)];
    });
    assert.deepEqual(state.slice(0,8), [true,packet,true,false,true,withSensors?2:0,withSensors,withSensors]);
    assert(Math.abs(state[8] + 1.79) < 1e-9);
    assert.deepEqual(state.slice(9,11), [10,270]);
    assert(state[11].every(Number.isFinite));
    const geom = await p.evaluate(assembly.geometry);
    assert.deepEqual(geom, source);
    assert.equal(geom.rotors.length, id === "EVT-01" ? 4 : 9);
    await p.waitForFunction("flightDeck.retrofit.m.rotors.every(r=>r.angle!==0)");
  }
  async function measure(p, id, kind) {
    const v = await p.evaluate(() => {
      const f = flightDeck.retrofit, r = f.template.response, dt = 1 / 60;
      function start() {
        spawn();
        pos.y = 1100;
        yaw = 0;
      }
      start();
      wind.set();
      mode = "manual";
      keys.add("KeyW");
      keys.add("KeyE");
      for(let i=0;i<30;i++) move(dt);
      const accel = -2 * velocity.z;
      for(let i=30;i<600;i++) move(dt);
      const speed = -velocity.z, up = velocity.y;
      start();
      wind.set(flightDeck.admission.weatherFor(f));
      const point = pos.clone();
      for(let i=0;i<600;i++) move(dt);
      const east = pos.x-point.x, north = point.z-pos.z;
      start();
      wind.set({...wind.snapshot(), direction:90});
      const x = pos.x;
      for(let i=0;i<600;i++) move(dt);
      const west = pos.x-x;
      $("reset").click();
      setView(false);
      return { accel,speed,up,east,west,north,r };
    });
    const { r } = v;
    console.log("motion", id, kind, JSON.stringify(v));
    assert(Math.abs(v.accel - r.accel / r.inertia) < 1e-7);
    assert(Math.abs(v.speed - r.speed) < 1e-7);
    assert(Math.abs(v.up - r.vertical) < 1e-7);
    assert(Math.abs(v.east - 2 * r.wind * (10 - 2 * (1-Math.exp(-5)))) < 0.01);
    assert(v.east > 0 && Math.abs(v.west + v.east) < 1e-6 && Math.abs(v.north)<1e-7);
    return v;
  }
  async function input(p, obj, error = false) {
    if (!(await p.isVisible("#homePanel"))) await p.click("#startPage");
    await p.setInputFiles("#sensorFile", {
      name: "proof.json", mimeType: "application/json",
      buffer: Buffer.from(typeof obj === "string" ? obj : JSON.stringify(obj)),
    });
    await p.waitForFunction("!$('loadSensors').disabled");
    const message = await p.innerText("#sensorError");
    assert.equal(!!message, error, message);
  }
  async function visible(p, id) {
    for (const [width,height] of [[1440,860],[960,540]]) {
      await p.setViewportSize({width,height});
      await p.waitForTimeout(350);
      const margin = await p.evaluate(() => {
        let gap = Infinity;
        const f = flightDeck.retrofit;
        f.m.root.traverseVisible(o=>{
          if (!o.isMesh) return;
          const a = o.geometry.attributes.position, v = new T.Vector3();
          for(let i=0;i<a.count;i++) {
            v.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld).project(camera);
            gap=Math.min(gap,(1-Math.abs(v.x))*innerWidth/2,(1-Math.abs(v.y))*innerHeight/2);
          }
        });
        return gap;
      });
      console.log("viewport",id,width,margin);
      assert(margin>35);
      await take(p,id+"-"+width);
    }
    await p.setViewportSize({width:1440,height:860});
  }
  const isStandard = () => {
    const d = flightDeck;
    return !d.retrofit && !d.sensors && aircraft.exterior.model === aircraft.exterior.eve &&
      aircraft.exterior.eve.visible && activeGear() === gears[gear] &&
      gears[0].forward === 32 && gears[0].accel === 15 && gears[0].vertical === 9;
  };
  async function locked(p, packet) {
    const key = (s) => p.keyboard.press(s);
    await p.evaluate(() => {
      window.outgoing = flightDeck.retrofit.m.root;
      window.disposed = false;
      outgoing.getObjectByProperty("isMesh",true).geometry.addEventListener("dispose",()=>window.disposed=true);
    });
    await p.click("#academy");
    await p.click("#routeChoice");
    await p.click("#trackPick [data-line=basic]");
    await p.click("#modes [data-mode=exam]");
    await p.click("#begin");
    await p.waitForFunction("flightDeck.lesson?.route && !city.pending");
    assert(await p.evaluate(isStandard));
    assert(await p.evaluate(() => !outgoing.parent && disposed && wind.speed === 0));
    await key("o");
    await key("Shift+o");
    await p.evaluate((packet) => {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(packet)],"forbidden.json"));
      window.dispatchEvent(new DragEvent("drop",{dataTransfer:dt}));
    },packet);
    await p.setInputFiles("#sensorFile",{
      name:"locked.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(packet))
    });
    assert(await p.evaluate(isStandard));
    await take(p, "exam");
    const result = await pilot(p,15);
    assert.equal(result.i,15);
    await p.waitForFunction("!$('completion').hidden");
    assert.deepEqual(await p.evaluate(()=>[flightDeck.lesson.score,flightDeck.lesson.perfect,
      $("scoreboard").querySelectorAll("tr").length]),[100,14,16]);
    await take(p, "score");
    await p.click("#again");
    await p.waitForFunction("flightDeck.lesson?.route && !flightDeck.lesson.completed");
    assert(await p.evaluate(isStandard));
    await p.click("#exitCourse");
    await p.click("#dismiss");
    assert(await p.evaluate(isStandard));
    console.log("Eve locked: O, drop, JSON, 15 gates / 14 perfect / 100 pts, restart and exit");
  }
  async function reject(p, good, uav) {
    const stale = structuredClone(good);
    const packet = stale.module === "04-trials" ? stale : stale.parameters.editor.frames[stale.parameters.model].trials;
    packet.parameters.inputs.drive--;
    await p.evaluate(()=>window.retained=flightDeck.retrofit);
    for (const rejected of [uav, stale, "{"]) {
      await input(p, rejected, true);
      assert(await p.evaluate(()=>flightDeck.retrofit===retained && retained.m.root.parent===aircraft.group));
    }
    await p.click("#homePanel [data-close]");
  }
  async function delayed(p, packet) {
    await p.evaluate((data) => {
      const dt = new DataTransfer(), file = new File([JSON.stringify(data)],"late.json");
      const real = file.arrayBuffer.bind(file);
      file.arrayBuffer = () => new Promise((resolve)=>window.finishRead=()=>real().then(resolve));
      dt.items.add(file);
      window.dispatchEvent(new DragEvent("drop",{dataTransfer:dt}));
    },packet);
    await p.waitForFunction("typeof window.finishRead === 'function'");
    if (packet.scenario_id === "EVT-02") {
      await p.click("#mapOpen");
      await p.getByRole("button", { name: "福田 · 平安中心" }).click();
      await p.click("#mapConfirm");
      assert.equal(await p.evaluate(()=>pos.x),5890);
    } else await p.click("#reset");
    await p.evaluate(()=>finishRead());
    await p.waitForTimeout(250);
    assert(await p.evaluate(isStandard));
    if (packet.scenario_id === "EVT-02") assert.equal(await p.evaluate(()=>pos.x),5890);
    const pick = p.waitForEvent("filechooser");
    await p.bringToFront();
    await p.focus("#outside");
    assert(await p.evaluate(() => document.activeElement === $("outside")));
    await p.keyboard.press("o");
    await (await pick).setFiles({name:"verified.json",mimeType:"application/json",
        buffer:Buffer.from(JSON.stringify(packet))});
    await p.waitForFunction("flightDeck.retrofit?.drawn");
    await p.evaluate(()=>wind.set({...wind.snapshot(),speed:20}));
    await p.click("#academy");
    await p.click('[data-subject="wind"]');
    await p.click("#environment");
    await p.selectOption("#profile","custom");
    await p.click("#envApply");
    assert(await p.isDisabled("#begin"));
    await p.click("#dismiss");
    await p.keyboard.press("Shift+o");
    assert(await p.evaluate(isStandard));
    console.log("late drop ignored, O import, Shift+O restore");
  }
  async function feeds(p, data, saved) {
    const S = "flightDeck.sensors.state";
    await check(p,data,true);
    assert(await p.evaluate(()=>flightDeck.sensors.state.a.frame.slots[0].xyz[0]===0.12));
    assert.deepEqual(await p.evaluate(()=>flightDeck.sensors.state.pod),saved.parameters.gimbal);
    await p.click("#sensorFold");
    await p.click("#dualSensor");
    await p.waitForFunction(S+".secondary?.id==='A' && $('sensorRead').textContent.includes('无有效数据')");
    assert.equal(await p.evaluate(()=>flightDeck.sensors.state.zoom.A),3);
    await take(p, data.id+"-fault");
    await p.click("#restoreSlot");
    await p.waitForFunction(S+".output?.id==='B' && "+S+".output.time==="+S+".secondary.time");
    await p.evaluate(()=>{
      wind.set();
      level();
      const ctrl = document.querySelector("#podSteer [data-axis=pan]");
      ctrl.value=35;
      ctrl.dispatchEvent(new Event("input",{bubbles:true}));
    });
    await p.waitForFunction(S+".pod.pan===35");
    await p.waitForTimeout(400);
    // Compare sampled camera and actual pod matrices in a non-level body pose.
    const diff = await p.evaluate(()=>{
      const f=flightDeck.retrofit, s=flightDeck.sensors.state;
      nose=0.09; yaw=1.2; bank=-0.13;
      setView(false);
      updateView(0);
      s.last=-Infinity;
      flightDeck.sensors.draw();
      setView(true);
      return f.pods.map(({mount})=>{
        const sample = mount.name==="A" ? s.secondary : s.output;
        const point = mount.getWorldPosition(new T.Vector3());
        const dir = new T.Vector3(0,0,-1).applyQuaternion(mount.getWorldQuaternion(new T.Quaternion()));
        return Math.max(dir.distanceTo(sample.axis),point.distanceTo(sample.origin));
      });
    });
    console.log(data.id,"camera errors",diff);
    assert(Math.max(...diff)<1e-6);
    await p.evaluate(()=>{
      spawn();
      const aim = (name,value) => {
        const input = document.querySelector("#podSteer [data-axis="+name+"]");
        input.value=value;
        input.dispatchEvent(new Event("input",{bubbles:true}));
      };
      aim("pan",0);
      aim("tilt",-6);
    });
    await p.waitForTimeout(600);
    await take(p,data.id+"-dual");
    await p.click("#closeSensor");
    await p.click("#outside");
    await p.evaluate(()=>{orbit=2.56;elevation=-0.24;zoom=0.67;});
    await p.waitForTimeout(300);
    await take(p,data.id+"-pods");
    await p.click("#startPage");
    await p.click("#restoreEve");
    assert(await p.evaluate(isStandard));
    await input(p,saved);
    await check(p,data,true);
    await p.waitForFunction("flightDeck.sensors.state.time>220");
    await take(p,data.id+"-cockpit");
    // A gimballed and B fixed. The unnormalised file direction is a ray, not a length.
    const partial = structuredClone(saved);
    partial.parameters.gimbal.channels=["A"];
    await input(p,partial);
    await p.click("#sensorFold");
    await p.click("#dualSensor");
    await p.click("#restoreSlot");
    await p.waitForFunction(S+".output?.id==='B' && "+S+".secondary?.id==='A'");
    assert(await p.evaluate(()=>{
      const s=flightDeck.sensors.state;
      return Math.abs(s.output.axis.length()-1)<1e-8 && s.output.axis.distanceTo(s.secondary.axis)>0.1;
    }));
    await p.click("#closeSensor");
    await p.evaluate(()=>wind.set({...wind.snapshot(),fog:80,drag:30}));
    await input(p,data.packet);
    await p.click("#reset");
    assert(await p.evaluate(()=>!flightDeck.sensors && wind.fog===0 && wind.drag===8 && wind.speed===10));
    await input(p,saved);
    await check(p,data,true);
    console.log(data.id,"02 direct + JSON, edited mounts, 3x zoom, B failure + recovery, pan 22→35");
  }
  page.setDefaultTimeout(30000);
  const uav = (await design("UAV-01",false)).packet;
  assert(await page.isDisabled("#link-01"));
  await click("return3d");
  for (const id of ["EVT-01","EVT-02"]) {
    const raw = await design(id, false);
    const p = await open(id,"01");
    await check(p,raw);
    const baseline = await measure(p,id,"stock");
    await click("return3d");
    const data = await design(id,true);
    await input(p,data.packet);
    await check(p,data);
    await visible(p,id);
    const modified = await measure(p,id,"modified");
    for (const key of ["accel","speed","up","east"]) assert(Math.abs(modified[key]-baseline[key])>1e-4);
    await reject(p,data.packet,uav);
    await p.keyboard.press("Shift+o");
    await delayed(p,data.packet);
    await p.close();
    const q = await open(id,"01");
    await check(q,data);
    await shot("p2-ack-"+id);
    await q.click("#startPage");
    await q.waitForTimeout(250);
    await take(q,id+"-parameters");
    await q.setViewportSize({width:960,height:540});
    assert(await q.evaluate(()=> {
      const panel = $("homePanel");
      return panel.scrollWidth <= panel.clientWidth+1 &&
        $("restoreEve").getBoundingClientRect().bottom < innerHeight &&
        $("fitSummary").childElementCount === 6;
    }));
    await q.setViewportSize({width:1440,height:860});
    await q.click("#homePanel [data-close]");
    if(id==="EVT-01") await locked(q,data.packet);
    await q.close();
    const studio = await open(id,"02");
    const saved = await assembly.exercise(studio,data.packet,data.source,true);
    const linked = await popup(studio,"#enterFlight","01-scene");
    await studio.waitForFunction(()=>byId("message").textContent.includes("01 已接收"),null,{timeout:36000});
    await feeds(linked,data,saved);
    await reject(linked,saved,uav);
    if(id==="EVT-02") await locked(linked,data.packet);
    await linked.close();
    await studio.close();
    await click("return3d");
  }
};
