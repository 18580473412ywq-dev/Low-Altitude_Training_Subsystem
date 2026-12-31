// Schematic lane over the same map. Dots are aircraft positions; tags sit on
// opposite sides so that a same-second release and admission stay legible.
function createPassMap({ marker }) {
  const tag = (name, text) => marker("div", "passOnly passTag " + name, text);
  const west = tag("gate", "西口"),
    east = tag("gate", "东口");
  const hub = tag("passState", "");
  const pins = {};
  for (const id of ["A", "B"]) {
    const pin = marker(
      "button",
      "passOnly pin passPin",
      id === "A" ? "A → 东" : "西 ← B",
    );
    pin.dataset.aircraft = id;
    pin.setAttribute("aria-label", "选择 " + id + " 先行");
    pin.onclick = () => corridorUI.select(id);
    pins[id] = pin;
  }
  function locate(node, [x, y]) {
    node.style.left = x + "px";
    node.style.top = y + "px";
  }
  function along(path, t) {
    const n = path.length - 1,
      i = Math.min(n - 1, Math.floor(t * n));
    return mission.interpolate(path[i], path[i + 1], t * n - i);
  }
  return (s, paths) => {
    const width = innerWidth,
      cx = width / 2;
    const dx = width * 0.225,
      x1 = cx - dx,
      x2 = cx + dx;
    const top = document.querySelector("header").getBoundingClientRect().bottom;
    const bottom = document.getElementById("desk").getBoundingClientRect().top;
    const h = Math.max(210, bottom - top),
      y = top + h * 0.56,
      high = top + Math.max(h * 0.2, pins.A.offsetHeight + 20);
    const left = [x1, y],
      right = [x2, y],
      main = [left, right];
    const bypass = [
      left,
      [cx - dx * 0.53, high],
      [cx + dx * 0.53, high],
      right,
    ];
    const occupied = corridor.occupied(s),
      closed = corridor.closed(s);
    const tone = closed ? "#ff8d70" : occupied ? "#67ffdd" : "#cae4ff";
    const active = s.flights.find((f) => f.id === occupied);
    hub.textContent = closed
      ? "关闭中 · " + clock(s.closure[1]) + " 开放"
      : occupied
        ? occupied + " 占用 · " + clock(active.end) + " 释放"
        : s.flights.some((f) => !f.refused && s.time >= f.end)
          ? "共享段 · 已释放"
          : "共享段 · 空闲";
    hub.style.color = tone;
    locate(hub, [cx, top + h * 0.83]);
    locate(west, [x1 - width * 0.067, y]);
    locate(east, [x2 + width * 0.067, y]);
    function stroke(pts, color, size, dash = "") {
      paths.push(
        `<polyline fill="none" stroke="${color}" stroke-width="${size}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${dash}" points="${pts.join(" ")}"/>`,
      );
    }
    function dot(point, color, r) {
      paths.push(
        `<circle cx="${point[0]}" cy="${point[1]}" r="${r}" fill="${color}" stroke="#07213c" stroke-width="3"/>`,
      );
    }
    const preview = corridor.preview(s);
    const detour = preview.find((f) => f.via === "bypass");
    if (s.closure) {
      stroke(bypass, "#0a2743", 7);
      stroke(
        bypass,
        detour ? "#ffd675" : "#adbbc8",
        3,
        detour && s.stage !== "revise" ? "" : "7 6",
      );
      if (detour) {
        const dir = detour.id === "A" ? 1 : -1;
        stroke(
          [
            [cx - 8 * dir, high - 6],
            [cx, high],
            [cx - 8 * dir, high + 6],
          ],
          "#0a2743",
          7,
        );
        stroke(
          [
            [cx - 8 * dir, high - 6],
            [cx, high],
            [cx - 8 * dir, high + 6],
          ],
          "#ffd675",
          3,
        );
      }
    }
    for (const dir of [-1, 1]) {
      const tail = [
        [cx + dir * dx, y],
        [cx + dir * width * 0.345, y - dir * h * 0.2],
      ];
      stroke(tail, "#0a2743", 6);
      stroke(tail, "#b8e1ff", 2, "6 6");
      dot(tail[1], "#fff", 5);
    }
    stroke(main, "#082139", 16);
    stroke(main, tone, closed ? 6 : 4, closed ? "5 9" : "");
    const first =
      occupied ||
      (s.stage === "order" && s.choice !== "both" ? s.choice : null);
    if (first)
      for (const f of [-0.55, 0, 0.55]) {
        const x = cx + dx * f,
          d = first === "A" ? 1 : -1;
        stroke(
          [
            [x - 7 * d, y - 6],
            [x, y],
            [x - 7 * d, y + 6],
          ],
          "#091f36",
          7,
        );
        stroke(
          [
            [x - 7 * d, y - 6],
            [x, y],
            [x - 7 * d, y + 6],
          ],
          tone,
          3,
        );
      }
    for (const p of main) dot(p, "#fff", 8);
    for (const id of ["A", "B"]) {
      const a = id === "A",
        d = a ? 1 : -1,
        pin = pins[id];
      const f = s.flights.find((r) => r.id === id);
      const phase = f ? corridor.phase(f, s.time) : "waiting";
      let here = a ? left : right;
      if (phase === "direct" || phase === "bypass") {
        const pts = phase === "direct" ? main : bypass;
        here = along(
          a ? pts : [...pts].reverse(),
          (s.time - f.entry) / (f.end - f.entry),
        );
      } else if (phase === "last" || phase === "delivered") {
        here = along(
          [a ? right : left, [cx + d * width * 0.345, y - d * h * 0.2]],
          Math.min(1, (s.time - f.end) / corridor.handoff),
        );
      }
      pin.disabled = s.stage !== "order";
      pin.dataset.phase = phase;
      pin.setAttribute("aria-pressed", s.choice === id || s.choice === "both");
      const offset = pin.offsetHeight / 2 + 13;
      const py = phase === "bypass" ? here[1] - offset : here[1] - d * offset;
      locate(pin, [here[0], py]);
      const color = a ? "#72eaff" : "#ffd582";
      stroke([here, [here[0], py]], color, 2);
      dot(here, color, 6);
    }
  };
}
