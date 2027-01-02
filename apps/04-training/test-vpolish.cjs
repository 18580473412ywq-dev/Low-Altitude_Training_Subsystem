const { modify } = require("./test-assembly.cjs");
module.exports = async ({ assert, page, click, download, fill }) => {
  page.setDefaultTimeout(45000);
  const failed = [];
  for (const id of ["EVT-01","EVT-02","UAV-01"]) {
    await modify(page, id);
    await click("nav-metrics");
    await fill("lab-drive",110);
    await click("nav-tests");
    await click("startTrials");
    await click("nav-handoff");
    const packet = await download("sendFile");
    async function send(code) {
      const [p] = await Promise.all([page.waitForEvent("popup"), click("link-" + code)]);
      await page.waitForFunction(code => document.querySelector("#target-" + code).dataset.state==="ok",code);
      return p;
    }
    if (id !== "UAV-01") {
      const f = await send("01");
      const v = await f.evaluate(() => {
        const run = (kind, g) => {
          spawn();
          wind.set();
          gear = g;
          pos.y = 300;
          mode = kind;
          goal = pos.clone().add(new T.Vector3(0,200,-2500));
          for(let i=0;i<180;i++) move(1/60);
          return velocity.y;
        };
        return {cap:flightDeck.retrofit.gear.vertical, N:run("N",0), R:run("R",0), fast:run("N",1)};
      });
      console.log(id,v);
      if(v.N!==Math.min(v.cap,14) || v.N!==v.R || v.fast!==14) failed.push(id+" climb");
      await f.close();
    }
    const p = await send("02");
    await p.click("#editAir");
    await p.click("#slotTab");
    await p.click("#precision summary");
    const x = id==="UAV-01" ? 0.0012 : 0.12;
    await p.fill("#mountX",String(x));
    await p.fill("#mountYaw","7");
    await p.click("#saveAir");
    await p.click("#confirm");
    const read = () => p.evaluate(() => ({ data:Lab.pack(plan), x:studioView.mounts.children[0].position.x }));
    const before = await read();
    assert.equal(before.x,x);
    for(const button of ["cancel","confirm"]){
      await p.setInputFiles("#file",{name:"04.json", mimeType:"application/json",buffer: Buffer.from(JSON.stringify(packet))});
      await p.click("#"+button);
      const after = await read();
      console.log(id,button,before.x,after.x);
      if(after.x!==x) failed.push(id+" "+button);
      else assert.deepEqual(after,before);
    }
    await p.screenshot({path:require("path").join(__dirname,"outputs","repeat-"+id+".png")});
    await p.close();
    await click("return3d");
  }
  assert.deepEqual(failed,[]);
};
