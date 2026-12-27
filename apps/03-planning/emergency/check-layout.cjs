const assert = require("node:assert/strict");
const path = require("node:path");

module.exports = (p) =>
  async function check(stage, width, height) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(450);
    if (process.argv.includes("--shots"))
      await p.screenshot({
        path: path.join(__dirname, stage + ".jpg"),
        quality: 90,
      });
    const issues = await p.evaluate(() => {
      const sel = document.querySelector("dialog[open]")
        ? "dialog[open],dialog[open] button,dialog[open] .guide,dialog[open] a"
        : "header,header button,#coach,#pairs,#desk,#desk button,.fire span,.pin,.home,.lane,.legend";
      const bad = [];
      for (const n of document.querySelectorAll(sel)) {
        if (!n.getClientRects().length) continue;
        const r = n.getBoundingClientRect();
        if (
          n.scrollWidth > n.clientWidth + 2 ||
          n.scrollHeight > n.clientHeight + 2 ||
          r.left < 0 ||
          r.right > innerWidth ||
          r.top < 0 ||
          r.bottom > innerHeight
        )
          bad.push(n.id || n.textContent);
        if (
          n.matches("button,a") &&
          !n.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        )
          bad.push("covered " + n.textContent);
        if (
          n.matches(".fire span,.pin,.home") &&
          (r.bottom >
            document.querySelector("#desk").getBoundingClientRect().top ||
            r.top <
              document.querySelector("header").getBoundingClientRect().bottom)
        )
          bad.push("map occlusion " + n.innerText);
      }
      if (!document.querySelector("dialog[open]")) {
        for (const label of document.querySelectorAll(".fire span")) {
          const a = label.getBoundingClientRect();
          for (const pin of document.querySelectorAll(".pin")) {
            const b = pin.getBoundingClientRect();
            if (
              a.right > b.left &&
              a.left < b.right &&
              a.bottom > b.top &&
              a.top < b.bottom
            )
              bad.push("label hit " + pin.innerText);
          }
        }
      }
      return bad;
    });
    assert.deepEqual(issues, [], stage + " " + JSON.stringify(issues));
  };
