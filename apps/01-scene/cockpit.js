// Two linked simulated avionics displays. Draw in panel coordinates for crisp labels.
function buildDisplays(canvas) {
  const c = canvas.getContext("2d"),
    modern = !!globalThis.flightDeck,
    cyan = modern ? "#56fff8" : "#59e8ff",
    white = "#f1f8ff",
    lime = "#65f2bc",
    amber = "#ffc64b";
  const mono = 'Consolas, "Microsoft YaHei", monospace';
  function rect(x, y, w, h, fill, r = 0) {
    c.fillStyle = fill;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function label(t, x, y, size = 22, color = white, align = "center") {
    c.font = "bold " + size + "px " + mono;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillText(t, x, y);
  }
  function line(x, y, u, v, color, width = 2) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function arc(x, y, r, start, end, color, width = 2) {
    c.beginPath();
    c.arc(x, y, r, start, end);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function gradient(y, h, a, b) {
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    return g;
  }
  function tape(x, value, unit, step) {
    rect(x, 52, 101, 215, modern ? "#061521e0" : "#071522b8", 4);
    for (let i = Math.floor(value / step) - 4; i <= value / step + 4; i++) {
      const y = 167 + (value / step - i) * 38;
      if (y < 85 || y > 256 || Math.abs(y - 167) < 36 || i < 0) continue;
      label(i * step, x + 52, y, modern ? 24 : 20);
      line(x + 5, y, x + 17, y, white);
    }
    rect(x, 141, 101, 52, modern ? cyan : white, 4);
    rect(x + 3, 144, 95, 46, "#060e17", 3);
    label(value, x + 50, 168, modern ? 39 : 35, modern ? white : lime);
    label(unit, x + 50, 65, modern ? 22 : 19, modern ? white : cyan);
  }
  function flightDisplay(speed, alt, heading, bank, nose, automatic) {
    c.save();
    c.beginPath();
    c.rect(0, 40, 640, 245);
    c.clip();
    c.translate(320, 167);
    c.rotate(bank);
    c.translate(0, nose * 350);
    rect(
      -520,
      -400,
      1040,
      400,
      modern
        ? gradient(-137, 137, "#0b2034", "#2b5c80")
        : gradient(-160, 160, "#1663c5", "#61b6f9"),
    );
    rect(
      -520,
      0,
      1040,
      400,
      modern
        ? gradient(0, 150, "#2d3a4a", "#182332")
        : gradient(0, 155, "#916540", "#513621"),
    );
    line(-500, 0, 500, 0, white, 3);
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const w = i % 2 ? 36 : 66;
      line(-w, -i * 34, w, -i * 34, white, 2);
      if (!(i % 2)) label(Math.abs(i) * 5, w + 25, -i * 34, modern ? 22 : 18);
    }
    c.restore();
    arc(320, 164, 107, -Math.PI * 0.77, -Math.PI * 0.23, white);
    for (let a = -4; a <= 4; a++) {
      const t = (a * Math.PI) / 16;
      line(
        320 + Math.sin(t) * 106,
        164 - Math.cos(t) * 106,
        320 + Math.sin(t) * 117,
        164 - Math.cos(t) * 117,
        white,
        3,
      );
    }
    c.save();
    c.translate(320, 164);
    c.rotate(bank);
    label("▲", 0, -93, 23, amber);
    c.restore();
    for (const s of [-1, 1])
      for (const [color, w] of [
        ["#242223", 12],
        [amber, 7],
      ]) {
        line(320 + s * 101, 167, 320 + s * 36, 167, color, w);
        line(320 + s * 36, 164, 320 + s * 36, 181, color, w);
      }
    rect(314, 161, 12, 12, amber);
    tape(12, speed, "m/s", 10);
    tape(527, alt, "m", 20);
    rect(0, 0, 640, 40, modern ? "#071625" : "#112334");
    label("速度", 62, 21, 22);
    label("高度", 577, 21, 22);
    label("航向  " + heading, 320, 21, modern ? 30 : 26, modern ? white : cyan);
    if (modern) {
      for (const x of [205, 435]) line(x, 10, x, 31, cyan, 3);
      line(0, 40, 640, 40, "#39819d", 1);
    }
    rect(0, 284, 640, 48, "#0c1e2c");
    label(automatic, 20, 309, 22, lime, "left");
    label(
      "升降 " + velocity.y.toFixed(1) + " m/s",
      320,
      309,
      modern ? 22 : 20,
      modern ? white : "#97b1c8",
    );
    if (modern) {
      for (const x of [188, 436]) line(x, 296, x, 322, cyan, 1.5);
    }
    if (globalThis.flightDeck)
      flightDeck.pfd({ label, rect, line, cyan, lime, amber });
    else label("eVTOL  01", 620, 309, 22, white, "right");
  }
  function navigation(pos, yaw, distance, limit, conditions) {
    c.save();
    c.beginPath();
    c.rect(0, 40, 640, 244);
    c.clip();
    rect(0, 40, 640, 244, "#0e405e");
    // North-up view, fitted to aircraft and destination.
    const route = globalThis.flightDeck?.lesson?.route
      ? flightDeck.lesson
      : null;
    const site = globalThis.flightDeck?.lesson?.site;
    const destination = route?.gate ?? site?.pad ?? target;
    const title = route ? route.currentLabel() : (site?.id ?? "H02");
    const approach = route || site;
    const scale = approach
      ? 168 /
        Math.max(46, Math.hypot(destination.x - pos.x, destination.z - pos.z))
      : Math.min(
          0.225,
          465 / (Math.abs(destination.x - pos.x) + 300),
          176 / (Math.abs(destination.z - pos.z) + 300),
        );
    const x = (v) => 320 + (v - (pos.x + destination.x) / 2) * scale,
      z = (v) => 162 + (v - (pos.z + destination.z) / 2) * scale;
    const px = x(pos.x),
      pz = z(pos.z),
      tx = x(destination.x),
      tz = z(destination.z);
    if (urban) {
      city.nav(c, x, z, scale);
      if (modern) rect(0, 40, 640, 244, "#000f2b56");
    } else {
      rect(-1000, -1000, x(290) + 1000, 2200, "#224641");
      for (let i = -16; i < 1; i++) {
        const u = x(186 + 186 * i + 86);
        line(u, -100, u, 400, "#4d6767", 2);
      }
      for (let i = -15; i < 16; i++) {
        const v = z(1686 + 186 * i);
        line(0, v, x(290), v, "#4d6767", 2);
      }
      rect(x(-300), z(-935), 590 * scale, 1870 * scale, "#396343");
      line(x(290), 0, x(290), 330, "#69afae", 3);
      line(x(290), z(-995), 750, z(-995), "#7f9aa3", 3);
    }
    for (const pad of pads) {
      arc(x(pad.x), z(pad.z), 8, 0, Math.PI * 2, amber, 2);
    }
    c.setLineDash([7, 6]);
    c.strokeStyle = "#ec945d";
    c.lineWidth = 3;
    if (!urban)
      c.strokeRect(x(-limit), z(-limit), 2 * limit * scale, 2 * limit * scale);
    c.setLineDash([]);
    route?.plot(line, x, z);
    line(px, pz, tx, tz, "#022635", 9);
    line(px, pz, tx, tz, cyan, 4);
    arc(tx, tz, 10, 0, 2 * Math.PI, cyan, 4);
    if (modern && !route) {
      const x = tx < 490 ? tx + 19 : tx - 95;
      rect(x, tz - 16, 76, 32, cyan, 5);
      rect(x + 2, tz - 14, 72, 28, "#06192e", 4);
      label(title, x + 38, tz, 22);
    } else if (tx < 490) label(title, tx + 23, tz, 21, cyan, "left");
    else label(title, tx - 23, tz, 21, cyan, "right");
    c.save();
    c.translate(px, pz);
    c.rotate(yaw);
    c.beginPath();
    if (modern) {
      for (const [x, y] of [
        [0, -23],
        [4, -18],
        [5, -7],
        [21, 5],
        [21, 10],
        [4, 6],
        [3, 16],
        [9, 19],
        [9, 22],
        [0, 20],
        [-9, 22],
        [-9, 19],
        [-3, 16],
        [-4, 6],
        [-21, 10],
        [-21, 5],
        [-5, -7],
        [-4, -18],
      ])
        c.lineTo(x, y);
    } else {
      c.moveTo(0, -21);
      c.lineTo(15, 17);
      c.lineTo(0, 10);
      c.lineTo(-15, 17);
    }
    c.closePath();
    c.strokeStyle = "#051520";
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = white;
    c.fill();
    c.restore();
    label("▲", 38, 66, 20);
    label("N", 38, 89, 19);
    line(20, 262, 20 + (approach ? 20 : 500) * scale, 262, white, 3);
    label(approach ? "20 m" : "500 m", 20, 243, 18, white, "left");
    c.restore();
    rect(0, 0, 640, 40, modern ? "#071625" : "#112334");
    label(
      modern ? "NAV   导航地图" : "航线导航",
      18,
      21,
      modern ? 24 : 22,
      white,
      "left",
    );
    label(
      (route
        ? title + "  "
        : site
          ? title + " 水平距离  "
          : modern
            ? "当前 → H02   "
            : "任务点  ") +
        (urban && distance > 1000
          ? (distance / 1000).toFixed(1) + " km"
          : distance + " m"),
      622,
      21,
      24,
      cyan,
      "right",
    );
    rect(0, 284, 640, 48, "#0c1e2c");
    label(conditions, 18, 309, 22, white, "left");
    const outside = urban
      ? city.margin(pos) < 0
      : Math.max(Math.abs(pos.x), Math.abs(pos.z)) > limit;
    label(
      outside ? "已越界" : "区域内",
      622,
      309,
      22,
      outside ? "#ff5c4e" : lime,
      "right",
    );
  }
  // Static surround and fastening hardware.
  rect(0, 0, 1440, 415, gradient(0, 400, "#59626a", "#11171d"), 35);
  rect(5, 5, 1430, 409, gradient(0, 380, "#242d36", "#080d12"), 32);
  for (const x of [56, 744]) {
    rect(x - 11, 20, 662, 354, "#05090f", 13);
  }
  for (const x of [26, 720, 1414]) {
    for (const y of [27, 358]) {
      arc(x, y, 8, 0, Math.PI * 2, "#090b0e", 4);
      line(x - 4, y + 3, x + 4, y - 3, "#839199", 3);
    }
    for (let i = 0; i < 12; i++) rect(x - 9, 71 + 20 * i, 18, 10, "#090e13", 3);
  }
  let previous;
  return function update(
    pos,
    yaw,
    speed,
    heading,
    bank,
    nose,
    automatic,
    limit,
    conditions,
  ) {
    const landing = globalThis.flightDeck?.lesson?.site;
    const distance = Math.round(
      landing
        ? Math.hypot(pos.x - landing.pad.x, pos.z - landing.pad.z)
        : pos.distanceTo(globalThis.flightDeck?.lesson?.gate ?? target),
    );
    const signature = [
      velocity.y,
      pos.x,
      pos.y,
      pos.z,
      yaw,
      speed,
      bank,
      nose,
      automatic,
      globalThis.flightDeck?.signature(),
      globalThis.flightDeck?.sensors?.signature,
      urban && city.pending,
      conditions,
    ].join("/");
    if (signature === previous) return;
    previous = signature;
    c.save();
    c.translate(56, 31);
    if (modern && !power) {
      rect(0, 0, 640, 332, "#050a11", 7);
      rect(688, 0, 640, 332, "#050a11", 7);
      c.restore();
      return true;
    }
    flightDisplay(
      Math.round(speed),
      Math.round(pos.y),
      heading,
      bank,
      nose,
      automatic,
    );
    c.translate(688, 0);
    const nav = () => navigation(pos, yaw, distance, limit, conditions);
    if (globalThis.flightDeck?.sensors?.active) {
      c.beginPath();
      c.rect(0,0,640,332);
      c.clip();
      flightDeck.sensors.paint(c, label, rect);
    } else if (globalThis.flightDeck)
      flightDeck.paint(
        { rect, label, line, arc, cyan, lime, white, amber },
        nav,
      );
    else nav();
    c.restore();
    return true;
  };
}
