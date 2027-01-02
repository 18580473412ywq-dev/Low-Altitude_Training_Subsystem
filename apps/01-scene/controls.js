// All speeds, thresholds and interlocks are for this demonstration only.
const switches = [
  ["P", "电源"],
  ["M", "旋翼"],
  ["B", "航灯"],
  ["F", "着陆灯"],
  ["G", "精调"],
  ["T", "起飞"],
  ["H", "悬停"],
  ["N", "航线"],
  ["R", "返航"],
  ["L", "降落"],
  ...(globalThis.flightDeck?.equipment ?? []),
];
// Faster travel is a map inspection aid. Keep takeoff/landing rates unchanged.
const gears = [
  { name: "常规", forward: 32, side: 14, vertical: 9, cruise: 54, accel: 15 },
  { name: "快速", forward: 80, side: 45, vertical: 18, cruise: 90, accel: 42 },
  {
    name: "巡图",
    forward: 300,
    side: 100,
    vertical: 32,
    cruise: 300,
    accel: 88,
  },
];
let gear = 0;
const gearButtons = document.querySelectorAll("[data-gear]");
function selectGear(index) {
  if (globalThis.flightDeck?.lesson?.route)
    return flightDeck.lesson.shift(index);
  if (globalThis.flightDeck?.lesson) return notice("训练期间锁定常规档");
  if (!power) return notice("请先按 P 接通电源");
  gear = index;
  fine = false;
  syncGear();
}
// Only conventional free-flight uses the verified design. The two map aids
// and all course profiles retain their original values.
function activeGear() {
  const d = globalThis.flightDeck;
  return (!d?.lesson && gear === 0 && d?.retrofit?.gear) || gears[gear];
}
function syncGear() {
  const automatic = mode === "N" || mode === "R";
  gearButtons.forEach((button, i) => {
    const selected = i === gear && (!fine || automatic);
    button.classList.toggle("active", selected);
    if (button.getAttribute("aria-pressed") !== String(selected))
      button.setAttribute("aria-pressed", String(selected));
  });
  const prefix = automatic
    ? "自动"
    : fine
      ? "精调"
      : pos.y < 10
        ? "低空"
        : gear !== 2 && globalThis.flightDeck?.wind?.instant > 0
          ? "指令"
          : "上限";
  const max = +(automatic ? activeGear().cruise : manualLimit()).toFixed(1);
  const status = power ? prefix + " " + max + " m/s" : "未通电";
  if ($("cap").textContent !== status) $("cap").textContent = status;
}
gearButtons.forEach((button, i) => (button.onclick = () => selectGear(i)));
function manualLimit() {
  if (globalThis.flightDeck?.lesson?.route)
    return fine ? 4 : flightDeck.lesson.commandSpeed;
  if (globalThis.flightDeck?.lesson) return fine ? 1 : 3;
  return Math.min(activeGear().forward, fine ? 4 : pos.y < 10 ? 8 : Infinity);
}
const velocity = new T.Vector3(),
  desired = new T.Vector3(),
  head = new T.Quaternion();
const clamp = T.MathUtils.clamp,
  rad = T.MathUtils.degToRad;
let power,
  motors,
  grounded,
  navLights,
  landingLight,
  fine,
  mode,
  goal,
  look,
  turnRate,
  rpm,
  pressed,
  pressEnd,
  messageEnd;
function notice(text, duration = 2200) {
  $("notice").textContent = text;
  messageEnd = performance.now() + duration;
}
function nearest() {
  const d = pads.map((p) => Math.hypot(pos.x - p.x, pos.z - p.z));
  const distance = Math.min(...d),
    index = d.lastIndexOf(distance);
  const site = globalThis.flightDeck?.sites?.[index];
  const elevated = site?.elevated,
    pad = pads[index];
  return {
    index,
    distance,
    range: elevated ? site.safe : 14,
    ceiling: elevated ? pad.y + 32 : 35,
    top: elevated ? pad.y + 12 : 12,
    floor:
      elevated && distance <= site.radius && pos.y >= pad.y
        ? pad.y + (5 - touch)
        : 5,
  };
}
function phase() {
  if (globalThis.flightDeck?.lesson?.route)
    return motors ? (fine ? "精调飞行" : "楼间航线") : "动力故障";
  if (globalThis.flightDeck?.lesson?.hover) return "悬停训练";
  if (globalThis.flightDeck?.lesson?.landing)
    return grounded
      ? motors
        ? "已接地"
        : rpm > 0
          ? "停转中"
          : "已停机"
      : fine
        ? "精调进近"
        : "手动进近";
  if (grounded)
    return !power
      ? "冷舱"
      : !motors
        ? "已通电"
        : rpm < 0.95
          ? "旋翼启动"
          : "待起飞";
  if (
    mode === "H" &&
    globalThis.flightDeck?.wind?.instant > 0 &&
    gear !== 2 &&
    velocity.length() > 0.15
  )
    return "风中漂移";
  return {
    T: "垂直起飞",
    H: velocity.length() > 0.15 ? "减速中" : "定点悬停",
    N: "飞向 H02",
    R: "返回起点",
    L: "自动降落",
    manual: fine ? "精细操纵" : "手动飞行",
  }[mode];
}
function guide() {
  if (grounded)
    return !power
      ? "按 P 接通电源"
      : !motors
        ? "按 M 启动旋翼"
        : rpm < 0.95
          ? "等待旋翼就绪"
          : "按 T 垂直起飞";
  if (mode === "L")
    return "离坪 " + (pos.y - goal.y).toFixed(1) + " m · H 中止";
  if (mode === "T") return "爬升至 12 m 悬停";
  if (mode === "N" || mode === "R") return "按 H 减速悬停";
  const { index, distance, range, ceiling } = nearest();
  if (distance <= range && pos.y >= pads[index].y) {
    if (pos.y > ceiling)
      return index > 1 ? "按 Q 降至离坪 32 m 内" : "按 Q 下降至 35 m 内";
    if (velocity.length() > 2) return "按 H 减速后降落";
    return index === 0 ? "N 去 H02 · L 原地降落" : "按 L 对准平台降落";
  }
  return "按 N 前往 H02";
}
function activeSwitches() {
  return [
    ...(globalThis.flightDeck?.active() ?? []),
    power && "P",
    motors && "M",
    navLights && "B",
    landingLight && "F",
    fine && "G",
    !grounded && mode,
  ];
}
function level() {
  globalThis.flightDeck?.retrofit?.drift.setScalar(0);
  keys.clear();
  velocity.setScalar(0);
  turnRate = 0;
  bank = nose = 0;
}
function spawn() {
  level();
  centerView();
  const start = $("start").value;
  grounded = start === "ground";
  power = motors = navLights = !grounded;
  globalThis.flightDeck?.reset(power);
  fine = landingLight = false;
  gear = 0;
  rpm = motors ? 1 : 0;
  if (grounded) pos.copy(pads[0]);
  else if (urban) {
    pos.set(...city.starts[start].slice(0, 3));
    pos.y = Math.max(pos.y, city.height(pos.x, pos.z) + 100);
  } else pos.set(...(start === "air" ? [88, 138, 598] : [400, 160, -1480]));
  origin = pos.clone();
  if (grounded) origin.y = 12;
  goal = target;
  mode = "H";
  yaw = urban && !grounded ? rad(city.starts[start][3]) : 0;
  messageEnd = 0;
  pressEnd = 0;
  $("start").blur();
}
function command(code) {
  pressed = code;
  pressEnd = performance.now() + 180;
  messageEnd = 0;
  if (globalThis.flightDeck?.handle(code)) return;
  if (code === "P") {
    if (motors) return notice("请先在平台停稳并关闭旋翼");
    power = !power;
    if (!power) fine = landingLight = navLights = false;
    return;
  }
  if (!power) return notice("请先按 P 接通电源");
  if (code === "M") {
    if (!grounded) return notice("飞行中禁止关闭旋翼");
    motors = !motors;
    return;
  }
  if (code === "B") {
    navLights = !navLights;
    return;
  }
  if (code === "F") {
    landingLight = !landingLight;
    return;
  }
  if (code === "G") {
    fine = !fine;
    notice(
      fine
        ? "手动精调 · 水平限速 " + manualLimit() + " m/s"
        : globalThis.flightDeck?.lesson?.route
          ? "恢复训练档"
          : "恢复" + gears[gear].name + "档",
    );
    return;
  }
  if (code === "T") {
    if (!grounded) return notice("已离地");
    if (!motors || rpm < 0.95) return notice(guide());
    grounded = false;
    mode = "T";
    keys.clear();
    return;
  }
  if (grounded) return notice(guide());
  if (mode === "T" && pos.y < nearest().floor)
    return notice("离地保护 · 请稍候");
  if (code === "L") {
    const { index, distance, ceiling, range } = nearest();
    if (
      distance > range ||
      pos.y < pads[index].y ||
      pos.y > ceiling ||
      velocity.length() > 2
    )
      return notice(
        index > 1
          ? "降落要求 · 在坪面上方 32 m 内，偏移 ≤" + range + " m，速度 ≤2 m/s"
          : "降落要求 · 距平台中心 ≤14 m，高度 ≤35 m，速度 ≤2 m/s",
        4200,
      );
    goal = pads[index];
    landingLight = true;
  }
  if (code === "N") goal = target;
  if (code === "R") goal = origin;
  if (mode === "L" && pos.y < nearest().floor && code !== "L") {
    code = "T";
    velocity.y = 0;
    notice("低空中止降落 · 重新爬升至 12 m");
  }
  mode = code;
  keys.clear();
}
function handleKey(e) {
  if (
    urban &&
    e.code === "KeyJ" &&
    !e.repeat &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !panel.open
  )
    return globalThis.flightDeck?.lesson
      ? notice("训练期间锁定起点")
      : city.toggleMap();
  if (
    e.target?.tagName === "SELECT" ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.repeat
  )
    return;
  if (/^(Digit|Numpad)[123]$/.test(e.code))
    return selectGear(Number(e.code.at(-1)) - 1);
  if (globalThis.flightDeck && /^(Digit|Numpad)[4-9]$/.test(e.code))
    return command(e.code.at(-1));
  if (!e.code.startsWith("Key")) return;
  const code = e.code.slice(3);
  if (code === "V") return setView(!inside);
  if (code === "C") return centerView();
  if (switches.some(([key]) => key === code)) return command(code);
  if (
    !["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE", "KeyZ", "KeyX"].includes(
      e.code,
    )
  )
    return;
  if (globalThis.flightDeck?.lesson) {
    if (flightDeck.lesson.landing && grounded)
      return flightDeck.lesson.reject();
    if (grounded)
      return code === "E" ? command("E") : flightDeck.lesson.reject();
    mode = "manual";
    keys.add(e.code);
    return;
  }
  if (grounded) return notice(guide());
  if (mode === "T" && pos.y < nearest().floor)
    return notice("离地保护 · 请稍候");
  if (mode === "L" && pos.y < nearest().floor) {
    command("H");
    return;
  }
  mode = "manual";
  keys.add(e.code);
}
function move(dt) {
  if (globalThis.flightDeck?.lesson?.teaching) return;
  globalThis.flightDeck?.wind?.tick(dt);
  globalThis.flightDeck?.tick(dt);
  rpm = T.MathUtils.damp(rpm, motors ? 1 : 0, 2.5, dt);
  if (!motors && rpm < 0.01) rpm = 0;
  if (globalThis.flightDeck?.lesson) return flightDeck.lesson.step(dt);
  if (grounded) return;
  const { floor, top } = nearest();
  desired.setScalar(0);
  let turn = 0;
  if (mode === "manual") {
    const side = axis("X", "Z"),
      forward = axis("W", "S");
    const max = manualLimit();
    desired
      .set(side * (fine ? 4 : activeGear().side), 0, -forward * max)
      .clampLength(0, max);
    desired.applyAxisAngle(up, -yaw);
    desired.y = axis("E", "Q") * (fine ? 2 : activeGear().vertical);
    // Ease off the vertical command before reaching either manual altitude limit.
    desired.y = clamp(
      desired.y,
      -Math.sqrt(Math.max(0, 16 * (pos.y - floor))),
      Math.sqrt(Math.max(0, 16 * ((urban ? 1400 : 500) - pos.y))),
    );

    turn = axis("D", "A") * (fine ? 0.32 : 0.89);
    if (!keys.size) mode = "H";
  } else if (mode === "T") {
    desired.y = clamp((top - pos.y) * 2, 0, 4);
    if (pos.y >= top - 0.05) {
      pos.y = top;
      level();
      mode = "H";
      return;
    }
  } else if (mode === "L") {
    desired.subVectors(goal, pos);
    desired.y = 0;
    if (desired.length() > 0.08) desired.multiplyScalar(1.5).clampLength(0, 3);
    else {
      pos.x = goal.x;
      pos.z = goal.z;
      desired.set(0, -clamp((pos.y - goal.y) * 0.9, 0.45, 4), 0);
      if (pos.y <= goal.y + 0.04) {
        pos.copy(goal);
        grounded = true;
        level();
        motors = false;
        landingLight = false;
        mode = "H";
        return notice("已着陆 · 旋翼停转中");
      }
    }
  } else if (mode === "N" || mode === "R") {
    const delta = goal.clone().sub(pos);
    const dist = Math.hypot(delta.x, delta.z);
    if (dist > 0.3) {
      const a = Math.atan2(delta.x, -delta.z) - yaw;
      turn = clamp(Math.atan2(Math.sin(a), Math.cos(a)) * 2, -1, 1);
      const cruise = Math.min(
        activeGear().cruise,
        dist * 1.45,
        Math.sqrt(dist * activeGear().accel * 1.65),
      );
      desired.set(delta.x, 0, delta.z).setLength(cruise);
      if (pos.y < 11) desired.setScalar(0);
    }
    if (urban && dist > 1000) delta.y = Math.max(0, 680 - pos.y);
    // Navigation shares the retrofit's simulated climb limit in conventional
    // gear. The map aids and the original Eve autopilot keep their own caps.
    const climb = gear === 0 && globalThis.flightDeck?.retrofit
      ? Math.min(14, activeGear().vertical)
      : 14;
    desired.y = clamp(delta.y * 1.4, -14, climb);
    desired.y = clamp(
      desired.y,
      -Math.sqrt(16 * Math.abs(delta.y)),
      Math.sqrt(16 * Math.abs(delta.y)),
    );
    if (delta.length() < 0.32 && velocity.length() < 1) {
      pos.copy(goal);
      level();
      mode = "H";
      return;
    }
  }
  turnRate = T.MathUtils.damp(turnRate, turn, 6, dt);
  yaw += turnRate * dt;
  globalThis.flightDeck?.wind?.apply(desired, false, dt);
  const change = desired.sub(velocity);
  const verticalStep = dt * Math.max(10, Math.abs(velocity.y) * 2);
  velocity.y += clamp(change.y, -verticalStep, verticalStep);
  change.y = 0;
  // Retain enough braking authority when downshifting from a high map speed.
  const speed = Math.hypot(velocity.x, velocity.z);
  const accel = fine && mode === "manual" ? 15 : activeGear().accel;
  const threshold = gear === 0 && globalThis.flightDeck?.retrofit ? activeGear().forward : 32;
  velocity.add(
    change.clampLength(0, dt * Math.max(accel, (speed - threshold) * 1.25)),
  );
  pos.addScaledVector(velocity, dt);
  if (mode !== "T" && mode !== "L" && pos.y < floor) {
    pos.y = floor;
    velocity.y = 0;
  }
  if (pos.y > (urban ? 1400 : 500)) {
    pos.y = urban ? 1400 : 500;
    velocity.y = 0;
  }
  if (urban) city.constrain(pos, velocity);
  else
    for (const a of ["x", "z"])
      if (Math.abs(pos[a]) > 2100) {
        pos[a] = Math.sign(pos[a]) * 2100;
        velocity[a] = 0;
      }
  const local = velocity.clone().applyAxisAngle(up, yaw);
  bank = T.MathUtils.damp(
    bank,
    clamp(-local.x * 0.009 - turnRate * 0.12, -0.24, 0.24),
    5,
    dt,
  );
  nose = T.MathUtils.damp(nose, clamp(local.z * 0.004, -0.12, 0.12), 5, dt);
}
const up = new T.Vector3(0, 1, 0);
function updateConsole() {
  syncGear();
  const now = performance.now(),
    state = activeSwitches();
  const d = globalThis.flightDeck;
  if (d) {
    const b = $("warning");
    b.hidden = !d.alarm;
    b.textContent =
      (d.ack ? "已读 · " : "⚠ ") + d.alarm + (d.ack ? "" : "　9 确认");
  }
  $("notice").hidden = now >= messageEnd;
  $("phase").textContent = phase();
  $("guide").textContent = guide();
  $("fly").textContent = ["N", "R", "L"].includes(mode)
    ? "H  悬停"
    : "N  飞向 H02";
  for (const b of $("controls").children)
    b.classList.toggle("active", state.includes(b.dataset.key));
  if (inside)
    cabin.renderCabin(head, state, now < pressEnd ? pressed : null, power);
}
