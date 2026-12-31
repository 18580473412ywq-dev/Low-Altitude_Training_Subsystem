// 05 uses its own command speeds. Free-flight gear and inspection mode stay untouched.
const speeds05 = [12, 24, 40],
  zones05 = { 15: "狭窄", 25: "楼间", 40: "开阔" };
function speedBand(v, limit) {
  // Ignore sub-nanometre drift after rotating a full-scale command.
  const r = Math.round((v / limit) * 1e9) / 1e9;
  return r >= 1.6
    ? 5
    : r > 1.4
      ? 4
      : r > 1.2
        ? 3
        : r > 1.04
          ? 2
          : r > 1
            ? 1
            : 0;
}
function speedAccount() {
  const s = { loss: 0, over: 0, extra: 0, severe: 0, grace: 0, band: 0 };
  s.tick = (dt, v, limit) => {
    let level = speedBand(v, limit);
    // One short allowance per excursion. Never grant time credit for excess speed.
    if (level) {
      s.over += dt;
      s.extra += dt * (v / limit - 1);
      s.grace += dt;
      if (level === 1 && s.grace > 1 + 1e-9) level = 2;
    } else s.grace = 0;
    s.band = level;
    s.severe = level >= 4 ? s.severe + dt : 0;
    s.loss = Math.min(25, s.loss + dt * (level >= 3 ? 3 : level === 2 ? 1 : 0));
    if (level === 5) return "极端超速";
    if (s.severe >= 1 - 1e-8) return "严重超速持续 1 秒";
    if (s.loss >= 25 - 1e-8) return "速度规范分耗尽";
  };
  return s;
}
const aimBands = [
  { radius: 1, points: 100, label: "完美", color: 0xffcf55 },
  { radius: 3, points: 90, label: "优秀", color: 0x68fff1 },
  { radius: 5.5, points: 75, label: "良好", color: 0xc2edff },
  { radius: Infinity, points: 60, label: "通过" },
];
function hitBand(x, y) {
  return aimBands.find((b) => Math.hypot(x / 2, y / 1.5) <= b.radius);
}
function grade05(n) {
  return n >= 95
    ? "S"
    : n >= 90
      ? "A"
      : n >= 80
        ? "B"
        : n >= 70
          ? "C"
          : "不合格";
}
function routeScores(l) {
  const accuracy =
    l.passed.slice(1).reduce((sum, p) => sum + p.points, 0) /
    (l.passed.length - 1);
  const rows = [
    [
      "靶门精度",
      35,
      35 - accuracy * 0.35,
      "先稳住高度，再小幅横移对准金色内环。",
    ],
    ["速度规范", 25, l.speed.loss, "留意减速预告，进区前按实际地速降档。"],
    [
      "通关时间",
      20,
      Math.max(0, (l.time + l.speed.extra) / l.track.par - 1) * 24,
      "开阔区提前对准下一门，减少停顿。",
    ],
    [
      "平稳",
      10,
      Math.max(0, l.rough - l.track.par * 0.055) * 0.7,
      "转弯前减速，减少急转和反复升降。",
    ],
    ["建筑净距", 10, 10 * (1 - l.clearance), "远离楼体，保持在航线中央。"],
  ];
  let total = 0,
    loss = 0,
    tip = "保持当前节奏，尝试改变天气。";
  for (const row of rows) {
    const deduction = clamp(row[2], 0, row[1]);
    total += row[1] - deduction;
    row[2] = row[1] - deduction;
    if (deduction > loss) {
      loss = deduction;
      tip = row[3];
    }
  }
  const score = Math.floor((total + 1e-8) * 100) / 100;
  return { rows, score, tip, grade: grade05(score) };
}
function personalBest(l) {
  const [sky, vis, time, w] = l.env;
  const key =
    "scene.051." +
    JSON.stringify([
      l.track.id,
      l.kind,
      sky,
      vis,
      time,
      w.direction,
      w.speed,
      w.gust,
      w.fog,
      w.drag,
    ]);
  try {
    const old = JSON.parse(localStorage.getItem(key));
    const adjusted = l.time + l.speed.extra;
    const best =
      !old ||
      l.score > old.score ||
      (l.score === old.score && adjusted < old.adjusted);
    if (best)
      localStorage.setItem(
        key,
        JSON.stringify({ score: l.score, time: l.time, adjusted }),
      );
    return best
      ? "本组新最佳"
      : "本组最佳 " + old.score + " 分 · " + old.time.toFixed(1) + " s";
  } catch {
    return "本机记录不可用";
  }
}
function routeReport(l) {
  const { rows, score, grade, tip } = routeScores(l);
  l.score = score;
  l.grade = grade;
  $("completionTitle").textContent =
    grade === "不合格" ? "航线结束 · 不合格" : "训练完成 · " + grade;
  $("completion").scrollTop = 0;
  const root = $("scoreboard");
  root.replaceChildren();
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  add(root, "b", score + " 分　·　" + l.env[0] + "　·　" + personalBest(l));
  const grid = add(root, "div", "");
  grid.className = "points";
  for (const [name, max, value] of rows)
    add(add(grid, "div", name), "span", +value.toFixed(2) + "/" + max);
  add(root, "small", tip);
  const details = add(root, "details", "");
  add(details, "summary", "逐门详情 · 偏差与地速");
  const table = add(details, "table", "");
  const header = add(table, "tr", "");
  for (const h of ["门", "横向 m", "高度 m", "地速 m/s", "精度"])
    add(header, "th", h);
  for (const [i, p] of l.passed.entries()) {
    const tr = add(table, "tr", "");
    for (const item of [
      pad(i + 1),
      p.x.toFixed(1),
      p.y.toFixed(1),
      p.speed.toFixed(1),
      i ? (p.retries ? "补穿 " : p.label + " ") + p.points : "起始",
    ])
      add(tr, "td", item);
  }
}
function drawTrack(l) {
  const c = $("trackCanvas").getContext("2d"),
    { legs } = l.track;
  const xs = legs.map((g) => g.end.x),
    zs = legs.map((g) => g.end.z);
  const scale = Math.min(
    450 / (Math.max(...xs) - Math.min(...xs)),
    238 / (Math.max(...zs) - Math.min(...zs)),
  );
  const x = (u) => 260 + (u - (Math.max(...xs) + Math.min(...xs)) / 2) * scale,
    z = (v) => 155 + (v - (Math.max(...zs) + Math.min(...zs)) / 2) * scale;
  c.fillStyle = "#0c3045";
  c.fillRect(0, 0, 520, 310);
  city.nav(c, x, z, scale);
  c.fillStyle = "#00193285";
  c.fillRect(0, 0, 520, 310);
  c.lineCap = "round";
  for (const [i, g] of legs.entries()) {
    c.beginPath();
    c.moveTo(x(g.start.x), z(g.start.z));
    c.lineTo(x(g.end.x), z(g.end.z));
    c.lineWidth = 7;
    c.strokeStyle =
      i < l.index
        ? "#97adbf"
        : { 40: "#55eee1", 25: "#ffca66", 15: "#ff9079" }[g.limit];
    c.stroke();
    c.beginPath();
    c.arc(x(g.end.x), z(g.end.z), i === l.index ? 12 : 5, 0, 2 * Math.PI);
    c.fillStyle = i === l.index ? "white" : "#092b43";
    c.fill();
  }
  c.save();
  c.translate(x(pos.x), z(pos.z));
  c.rotate(yaw);
  c.fillStyle = "#fff";
  c.strokeStyle = "#122633";
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(0, -17);
  c.lineTo(13, 13);
  c.lineTo(0, 7);
  c.lineTo(-13, 13);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}
function installDrive(l) {
  const dialog = $("shiftLesson");
  $("drive").hidden = $("overviewKey").hidden = false;
  $("overviewKey").onclick = () => {
    $("trackMap").hidden = !$("trackMap").hidden;
    if (!$("trackMap").hidden) $("list").hidden = true;
  };
  $("fold").onclick = () => {
    $("trackMap").hidden = true;
    $("list").hidden = !$("list").hidden;
  };
  function shift(i) {
    if (l.crash || l.completed) return;
    fine = false;
    l.gear = i;
    l.commandSpeed = speeds05[i];
    sync();
  }
  function sync() {
    for (const id of ["gearStrip", "lessonGears"])
      for (const [j, b] of [...$(id).children].entries()) {
        b.classList.toggle("active", !fine && l.gear === j);
        b.classList.toggle(
          "required",
          id === "lessonGears" && l.teaching === 1 && j === 1,
        );
      }
    $("continueDrive").disabled = l.teaching === 1 && (l.gear !== 1 || fine);
  }
  for (const id of ["gearStrip", "lessonGears"]) {
    $(id).replaceChildren(
      ...speeds05.map((speed, i) => {
        const b = document.createElement("button");
        b.textContent = i + 1 + " " + ["精细", "常规", "快速"][i] + " " + speed;
        b.onclick = () => shift(i);
        return b;
      }),
    );
  }
  function teach(stage) {
    closeExtras();
    l.teaching = stage;
    l.taught = stage;
    $("shiftStep").textContent = "换档教学　0" + stage + " / 02　·　已暂停";
    $("shiftTitle").textContent =
      stage === 1 ? "前方楼间 · 限速 25 m/s" : "进入开阔区 · 限速 40 m/s";
    $("shiftNote").textContent =
      stage === 1
        ? "按 2 或点击常规档，再继续飞行。换档有惯性，请观察实际地速。"
        : "可按 3 加速，也可保持当前档位。后续请根据限速预告自行换档。";
    drag = null;
    sync();
    dialog.showModal();
    if (stage === 1) $("lessonGears").children[1].focus();
    audio.cue("panel");
  }
  dialog.oncancel = (e) => e.preventDefault();
  $("continueDrive").onclick = () => {
    dialog.close();
    l.teaching = 0;
    last = performance.now();
    audio.cue("panel");
  };
  $("stopDrive").onclick = () => {
    dialog.close();
    l.teaching = 0;
    $("exitCourse").click();
  };
  Object.assign(l, { shift, teach, teaching: 0, taught: 0, gear: 2, sync });
  shift(2);
}
