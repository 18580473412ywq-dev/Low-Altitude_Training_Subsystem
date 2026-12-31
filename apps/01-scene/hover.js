// H01 station keeping. North-up scope and LAND use the same measured position.
function createHover(l, finish) {
  const d = flightDeck,
    pad = pads[0],
    exam = l.kind === "exam",
    teach = l.kind === "teach";
  const windy = l.subject === "wind";
  const height = () => pos.y - pad.y;
  const radius = () => Math.hypot(pos.x - pad.x, pos.z - pad.z);
  const onHeight = () => Math.abs(height() - 15) <= 1.5;
  const insideCircle = () => radius() <= 2.5;
  const slow = () => velocity.length() <= 1.6;
  const checks = [
    ["接管操纵", () => l.started],
    ["高度合格", onHeight],
    ["进入目标圈", insideCircle],
    ["合速度合格", slow],
    ["连续保持 10 秒", () => l.stable >= 10],
  ];
  pos.copy(pad);
  pos.y += windy ? 15 : 12;
  pos.z += windy ? 4 : 6;
  grounded = false;
  power = motors = navLights = true;
  rpm = 1;
  d.reset(true);
  d.page = "7";
  $("open").disabled = true;
  $("station").hidden = false;
  $("steady").max = 10;
  Object.assign(l, {
    hover: true,
    pad,
    started: false,
    stable: 0,
    best: 0,
    breaks: 0,
    maxWind: 0,
    radiusSum: 0,
    heightSum: 0,
    speedSum: 0,
    peak: 0,
    trail: [],
  });
  function intercept(k) {
    if ("456789BFG".includes(k)) return false;
    if (k === "H") {
      keys.clear();
      mode = "H";
      notice("制动 · 保留当前抗风辅助");
      return true;
    }
    l.errors++;
    notice("悬停训练 · 自动程序和动力开关已锁定");
    return true;
  }
  function step(dt) {
    if (l.completed) return;
    if (!l.started) {
      if (!keys.size) return;
      l.started = true;
      wind.t = 0;
      wind.tick(0);
    }
    l.time += dt;
    flyManually(dt, axis("E", "Q") * (fine ? 1 : 3));
    const r = radius(),
      h = height();
    l.maxWind = Math.max(l.maxWind, wind.instant);
    l.peak = Math.max(l.peak, r);
    if (r > 20) return finish("偏离 H01 超过 20 m");
    if (h < 5 || h > 30) return finish("离坪高度超出 5–30 m");
    if (Math.floor(l.time * 6) !== Math.floor((l.time - dt) * 6)) {
      l.trail.push([pos.x - pad.x, pos.z - pad.z]);
      if (l.trail.length > 30) l.trail.shift();
    }
    if (insideCircle() && onHeight() && slow()) {
      l.stable += dt;
      l.radiusSum += r * dt;
      l.heightSum += Math.abs(h - 15) * dt;
      l.speedSum += velocity.length() * dt;
      l.best = Math.max(l.best, l.stable);
      if (l.stable >= 10 - 1e-8) {
        l.stable = 10;
        return finish("");
      }
    } else {
      if (l.stable >= 0.5) l.breaks++;
      l.stable = l.radiusSum = l.heightSum = l.speedSum = 0;
    }
    if (l.time >= 120)
      finish("超过 120 秒 · 最长连续 " + l.best.toFixed(1) + " 秒");
  }
  function draw() {
    if (l.completed) return;
    const active = l.stable > 0;
    const i = !l.started
      ? 0
      : !onHeight()
        ? 1
        : !insideCircle()
          ? 2
          : !slow()
            ? 3
            : 4;
    const local = pos.clone().sub(pad).applyAxisAngle(up, yaw);
    const correction =
      Math.abs(local.z) > Math.abs(local.x)
        ? local.z > 0
          ? "W 前进"
          : "S 后退"
        : local.x > 0
          ? "Z 左移"
          : "X 右移";
    const tip = [
      "按 W 接管，向北靠近 H01",
      height() < 15 ? "按 E 上升至 15 m" : "按 Q 降至 15 m",
      "短按 " + correction + "，让白色机标进入绿圈",
      wind.instant * (1 - wind.assist / 100) > 10
        ? "逆风修正，合速度降至 1.6 m/s 内"
        : "松开平移键，合速度降至 1.6 m/s 内",
      radius() > 1.25
        ? "轻点 " + correction + "，防止出圈"
        : "保持在圈内，观察拖尾判断漂移方向",
    ][i];
    d.highlight = teach ? (i === 1 ? "ALT" : d.page !== "7" ? "7" : "") : "";
    $("focus").textContent =
      (windy ? "抗风悬停" : "定点悬停") +
      "　" +
      (!l.started ? "待接管" : active ? "保持中" : "调整中");
    $("instruction").textContent = teach
      ? tip
      : (!l.started ? "W/S 等飞行键接管 · " : "") +
        "15 ± 1.5 m · 半径 2.5 m · 合速度 ≤ 1.6 m/s";
    if (teach) {
      const key =
        i === 0
          ? "W"
          : i === 1
            ? height() < 15
              ? "E"
              : "Q"
            : i === 2
              ? correction[0]
              : "";
      tutorial(
        i,
        checks.length,
        checks[i][0],
        key,
        i === 1 ? "升降" : i === 2 ? correction.slice(2) : "前进",
      );
    }
    $("readings").textContent =
      "离坪 " + height().toFixed(1) + " m　偏移 " + radius().toFixed(1) + " m";
    $("readings").classList.toggle("caution", l.started && !active);
    $("steady").value = l.stable;
    $("elapsed").textContent = l.stable.toFixed(1) + " / 10 s";
    $("fold").textContent = $("list").hidden ? "展开清单" : "收起清单";
    if (!$("list").hidden)
      for (const [j, b] of [...$("list").children].entries()) {
        const [label, done] = checks[j];
        b.className = done() ? "done" : teach && j === i ? "next" : "";
        b.textContent = (done() ? "✓ " : "○ ") + label;
      }
    $("stationWind").textContent = windy
      ? wind.name(wind.direction) + "风  " + wind.instant.toFixed(1) + " m/s"
      : "静风 · H01";
    $("stationAssist").textContent =
      (windy ? "辅助 " + wind.assist + "%" : "定点") +
      "  ·  " +
      (120 - Math.floor(l.time)) +
      " s";
    $("stationSpeed").textContent =
      "合速度  " + velocity.length().toFixed(1) + " m/s";
    drawScope(l, active);
  }
  return Object.assign(l, {
    step,
    draw,
    intercept,
    currentLabel: () => checks.find((c) => !c[1]())?.[0] || "悬停",
    checks: () => (exam ? [] : checks.map(([label, test]) => [label, test()])),
  });
}
function drawScope(l, active) {
  const c = $("drift").getContext("2d"),
    pad = l.pad;
  c.clearRect(0, 0, 300, 300);
  c.save();
  c.translate(150, 150);
  function ring(r, col, bg) {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = bg;
    c.fill();
    c.strokeStyle = col;
    c.lineWidth = 3;
    c.stroke();
  }
  const x = pos.x - pad.x,
    z = pos.z - pad.z,
    s = 112 / Math.max(7, Math.hypot(x, z));
  ring(123, "#5a88a7", "#091e32");
  ring(s * 2.5, active ? "#57ffd2" : "#65dca6", "#11d89d30");
  c.strokeStyle = "#58809b";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-114, 0);
  c.lineTo(114, 0);
  c.moveTo(0, -114);
  c.lineTo(0, 114);
  c.stroke();
  c.fillStyle = "#b9e1fa";
  c.font = "bold 23px Consolas";
  c.textAlign = "center";
  c.fillText("N", 0, -129);
  c.fillStyle = "#70efff";
  l.trail.forEach(([u, v], i) => {
    if (Math.hypot(u, v) * s < 120) {
      c.globalAlpha = (i + 1) / l.trail.length;
      c.fillRect(s * u - 3, s * v - 3, 6, 6);
    }
  });
  c.globalAlpha = 1;
  if (wind.instant > 0.01) {
    c.save();
    c.rotate(rad(wind.direction));
    c.fillStyle = "#ffbd58";
    for (const y of [-116, -98]) {
      c.beginPath();
      c.moveTo(-17, y);
      c.lineTo(0, y + 12);
      c.lineTo(17, y);
      c.lineTo(17, y + 8);
      c.lineTo(0, y + 20);
      c.lineTo(-17, y + 8);
      c.fill();
    }
    c.restore();
  }
  c.translate(x * s, z * s);
  c.rotate(yaw);
  c.beginPath();
  c.moveTo(0, -21);
  c.lineTo(15, 16);
  c.lineTo(0, 10);
  c.lineTo(-15, 16);
  c.closePath();
  c.strokeStyle = "#041523";
  c.lineWidth = 5;
  c.stroke();
  c.fillStyle = "white";
  c.fill();
  c.restore();
}
