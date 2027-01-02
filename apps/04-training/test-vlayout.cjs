const path = require("node:path");
const fs = require("node:fs");
module.exports = async ({ assert, page, click, get }) => {
  const prefix = process.env.LAYOUT || "after";
  const dir = path.join(__dirname,"outputs","layout",prefix);
  fs.mkdirSync(dir,{recursive:true});
  const issues=[];
  for(const id of ["fleet","experiment","metrics","tests","handoff","scan","wind"]) {
    if (id!=="fleet") await click("nav-"+id);
    if (id==="tests") { await click("startTrials"); await click("trial-2"); }
    if (id==="scan") {
      await click("search");
      await page.waitForSelector("#ranking button");
    }
    for(const [width,height] of [[960,540],[1024,600],[1280,720],[1366,768],[1440,860],[1920,1080]]) {
      await page.setViewportSize({width,height});
      await page.mouse.move(0,0);
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
      const errs = await get(()=>{
        const problems=[];
        if(document.documentElement.scrollWidth>innerWidth+1||document.documentElement.scrollHeight>innerHeight+1)problems.push("root overflow");
        for(const e of document.querySelectorAll("nav a,#labContent,.sheet,#labId,#values,#readout,#plot,#bench,#ranking,.handoff,#testEnv")){
          if(!e.clientWidth)continue;
          if(e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).textOverflow!=="ellipsis")problems.push(e.id||e.textContent.trim().slice(0,6));
        }
        for(const e of document.querySelectorAll("nav a,#startTrials,#search,#toTests,#link-02,#sample,#trial-2,#ranking tr:first-child button")){
          const r = e.getBoundingClientRect();
          if (!r.width)continue;
          if (!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))problems.push("blocked "+(e.id||e.textContent));
        }
        return problems;
      });
      if(errs.length)issues.push([id,width,errs]);
      if (id==="tests" && prefix==="after" && width===960) {
        const y = (await page.locator("#startTrials").boundingBox()).y;
        for(const index of [0,1,3,4,5,2]) {
          await page.locator("#trial-"+index).press("Enter");
          await page.locator("#sample").press("End");
          assert.equal(await page.inputValue("#sample"), "60");
          assert.equal((await page.locator("#startTrials").boundingBox()).y,y);
          assert(await get(()=> {
            const e=document.getElementById("difference"), r=e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) &&
              document.getElementById("sample").getAttribute("aria-valuetext").length>0;
          }));
        }
        await click("trial-2");
      }
      if(width===960||width===1440)
        await page.screenshot({path:path.join(dir,id+"-"+width+".png")});
    }
    if (prefix==="after") {
      const primary = {fleet:"planSaveAs",experiment:"run",metrics:"flyCheck",tests:"startTrials",
        handoff:"toTests",scan:"search",wind:"pauseWind"}[id];
      for (const [width,height] of [[960,540],[1366,768]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(() => document.body.style.zoom = "1.1");
        await page.locator("#"+primary).focus();
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const visible = await page.evaluate(k => {
          const b=document.getElementById(k),r=b.getBoundingClientRect();
          const doc=document.documentElement;
          return doc.scrollWidth<=innerWidth+1 && doc.scrollHeight<=innerHeight+1 &&
            document.activeElement===b && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        },primary);
        if (!visible) {
          console.log(await page.evaluate(k => {
            const e=document.getElementById(k), r=e.getBoundingClientRect();
            return [r.toJSON(),document.activeElement.id,document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.id,
              document.documentElement.scrollWidth,document.documentElement.scrollHeight];
          },primary));
          await page.screenshot({path:path.join(dir,"failure.png")});
        }
        assert(visible,id+" keyboard zoom "+width);
        if(width===960 && id==="experiment") await page.screenshot({path:path.join(dir,"keyboard-110.png")});
        await page.evaluate(() => document.body.style.zoom = "");
      }
    }
    console.log("layout",id,issues.filter(v=>v[0]===id));
    await page.setViewportSize({width:1440,height:860});
  }
  if(prefix==="after")assert.deepEqual(issues,[]);
};
