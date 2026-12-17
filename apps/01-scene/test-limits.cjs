const { chromium } = require("playwright-core");
(async () => {
  const b = await chromium.launch({
    channel: "msedge",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await b.newPage({
      offline: true,
      viewport: { width: 1280, height: 720 },
    });
    p.on("pageerror", (e) => console.error(e));
    await p.goto(
      require("node:url").pathToFileURL(
        require("node:path").resolve(
          process.argv[2] || __dirname,
          "index.html",
        ),
      ).href + "?bay",
    );
    await p.waitForFunction(
      "document.getElementById('alt').textContent==='138'",
    );
    const checks = await p.evaluate(() => {
      let results = [];
      const check = (v, name) => {
        if (!v) throw Error(name);
        results.push(name);
      };
      const step = (s) => {
        for (let i = 0; i < s * 60; i++) move(1 / 60);
      };
      for (const { cap } of cabin.caps) {
        const q = cap.getWorldPosition(new THREE.Vector3()).project(cabin.eye);
        check(
          Math.abs(q.x) < 1 &&
            Math.abs(q.y) < 1 &&
            cabin.hit({
              clientX: ((1 + q.x) * innerWidth) / 2,
              clientY: ((1 - q.y) * innerHeight) / 2,
            }) === cap.userData.code,
          cap.userData.code,
        );
      }
      pos.copy(target);
      pos.y = 35.1;
      command("L");
      check(mode !== "L", "above 35 m");
      pos.y = 35;
      velocity.x = 2.1;
      command("L");
      check(mode !== "L", "speed interlock");
      velocity.setScalar(0);
      pos.x = 14.1;
      command("L");
      check(mode !== "L", "outside radius");
      pos.x = 14;
      command("L");
      check(mode === "L", "accepted at 35 m & 14 m");
      step(20);
      check(grounded && pos.equals(pads[1]), "aligned touchdown");
      spawn();
      command("N");
      step(30);
      check(pos.equals(target), "air approach");
      command("L");
      for (let j = 0; j < 900 && pos.y > 4; j++) move(1 / 60);
      check(pos.y <= 4, "low approach");
      command("H");
      step(6);
      check(mode === "H" && pos.y === 12, "low go-around");
      return results;
    });
    console.log(checks);
  } finally {
    await b.close();
  }
})();
