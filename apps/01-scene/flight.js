const $ = (id) => document.getElementById(id),
  panel = document.querySelector("dialog");
const pos = new T.Vector3(),
  keys = new Set(),
  limit = 1500;
let yaw, pitch, auto, origin, weather, saved, drag;
const aircraft = buildAircraft();
const drawDisplays = buildDisplays($("displays"));
const chaseOffset = new T.Vector3();
let inside = true,
  orbit,
  elevation,
  zoom,
  bank = 0,
  nose = 0;
function centerView() {
  orbit = 0.36;
  elevation = 0.44;
  zoom = 1;
}
function setView(cabin) {
  inside = cabin;
  drag = null;
  document.body.classList.toggle("inside", inside);
  for (const id of ["inside", "outside"]) {
    const selected = inside === (id === "inside");
    $(id).classList.toggle("active", selected);
    $(id).setAttribute("aria-pressed", selected);
  }
}
$("inside").onclick = () => setView(true);
$("outside").onclick = () => setView(false);
function updateView(dt) {
  const turn = auto || panel.open ? 0 : axis("D", "A");
  const desiredNose = auto ? -0.07 : panel.open ? 0 : -axis("W", "S") * 0.085;
  bank = T.MathUtils.damp(bank, -turn * 0.24, 6, dt);
  nose = T.MathUtils.damp(nose, desiredNose, 6, dt);
  aircraft.update(pos, yaw, bank, nose, dt, !inside);
  if (inside) {
    camera.position.copy(pos);
    camera.rotation.set(pitch + nose * 0.48, -yaw, bank, "YXZ");
  } else {
    const radius = zoom * Math.max(15, 25 / camera.aspect);
    const tilt = Math.max(
      elevation,
      Math.asin((1.8 - pos.y) / Math.max(radius, pos.y)),
    );
    chaseOffset.setFromSphericalCoords(radius, Math.PI / 2 - tilt, orbit - yaw);
    camera.position.copy(pos).add(chaseOffset);
    // Aim above the aircraft to leave the runway and waypoint visible.
    camera.rotation.set(-tilt + 0.157, orbit - yaw, 0, "YXZ");
  }
}
const pad = (n) => String(n).padStart(2, "0");
function preview(
  type = weather,
  vis = +$("vis").value,
  time = +$("time").value,
) {
  weather = type;
  $("vis").value = vis;
  $("time").value = time;
  for (const b of $("weather").children)
    b.classList.toggle("active", b.textContent === type);
  $("distance").value = vis + " m";
  $("clock").value = pad(Math.floor(time)) + ":" + pad((time % 1) * 60);
  $("conditions").textContent =
    type + "　" + $("clock").value + "　" + vis + " m";
  climate(type, vis, time);
}
$("open").onclick = () => {
  keys.clear();
  saved = [weather, +$("vis").value, +$("time").value];
  panel.showModal();
};
$("vis").oninput = $("time").oninput = () => preview();
for (const b of $("weather").children)
  b.onclick = () =>
    preview(
      b.textContent,
      { 晴: 6000, 雨: 2400, 雪: 1800, 雾: 850 }[b.textContent],
    );
$("apply").onclick = () => panel.close();
panel.oncancel = $("cancel").onclick = () => {
  preview(...saved);
  panel.close();
};
function mode(value) {
  auto = value;
  $("fly").textContent = value ? "Ⅱ 暂停飞行" : "▶ 飞向任务点";
  $("fly").classList.toggle("active", !!value);
}
function spawn() {
  keys.clear();
  mode(null);
  const start = $("start").value;
  pos.set(
    ...{ air: [118, 258, 620], ground: [0, 3, 680], edge: [400, 160, -1450] }[
      start
    ],
  );
  origin = pos.clone();
  yaw = 0;
  pitch = start === "air" ? -0.31 : start === "ground" ? 0 : -0.15;
  bank = nose = 0;
  $("start").blur();
}
$("start").onchange = spawn;
$("reset").onclick = () => {
  centerView();
  setView(true);
  $("start").value = "air";
  spawn();
  preview("晴", 6000, 14);
};
$("reset").click();
$("fly").onclick = () => mode(auto ? null : target);
$("home").onclick = () => mode(origin);
onkeydown = (e) => {
  if (
    e.code === "KeyV" &&
    !panel.open &&
    !e.repeat &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey
  ) {
    setView(!inside);
    return;
  }
  if (
    panel.open ||
    !["KeyW", "KeyS", "KeyA", "KeyD", "KeyQ", "KeyE"].includes(e.code)
  )
    return;
  mode(null);
  keys.add(e.code);
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => {
  keys.clear();
  drag = null;
};
renderer.domElement.onpointerdown = (e) => {
  if (inside) mode(null);
  drag = [e.clientX, e.clientY];
};
renderer.domElement.ondblclick = () => {
  if (!inside) centerView();
};
renderer.domElement.onwheel = (e) => {
  if (!inside)
    zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.66, 2);
};
onpointerup = () => (drag = null);
onpointermove = (e) => {
  if (drag) {
    if (!inside) {
      orbit -= (e.clientX - drag[0]) * 0.006;
      elevation = T.MathUtils.clamp(
        elevation + (e.clientY - drag[1]) * 0.005,
        -0.35,
        1.25,
      );
    } else {
      yaw += (e.clientX - drag[0]) * 0.004;
      pitch = T.MathUtils.clamp(
        pitch - (e.clientY - drag[1]) * 0.004,
        -1.4,
        1.2,
      );
    }
    drag = [e.clientX, e.clientY];
  }
};
const axis = (a, b) =>
  Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
function move(dt) {
  const old = pos.clone();
  if (auto) {
    const v = auto.clone().sub(pos);
    yaw = Math.atan2(v.x, -v.z);
    pitch = Math.max(
      -0.55,
      Math.min(0.25, Math.atan2(v.y, Math.hypot(v.x, v.z)) - 0.16),
    );
    if (v.length() <= dt * 95) {
      pos.copy(auto);
      if (auto === origin) spawn();
      else mode(null);
    } else pos.addScaledVector(v.normalize(), dt * 95);
  } else {
    yaw += axis("D", "A") * dt * 1.05;
    const step = axis("W", "S") * dt * 78;
    pos.x += Math.sin(yaw) * step;
    pos.z -= Math.cos(yaw) * step;
    pos.y = T.MathUtils.clamp(pos.y + axis("E", "Q") * dt * 35, 3, 800);
    pos.x = T.MathUtils.clamp(pos.x, -2300, 2300);
    pos.z = T.MathUtils.clamp(pos.z, -2300, 2300);
  }
  return dt ? old.distanceTo(pos) / dt : 0;
}
const tape = $("tape");
for (let i = 0; i < 9; i++) tape.append(document.createElement("span"));
function instruments(speed) {
  const deg = ((Math.round(T.MathUtils.radToDeg(yaw)) % 360) + 360) % 360;
  $("bearing").textContent = String(deg).padStart(3, "0") + "°";
  Array.from(tape.children).forEach((el, i) => {
    const tick = deg - (deg % 10) + (i - 4) * 10;
    el.style.left = 88 + (tick - deg) * 3.4 + "px";
    el.textContent =
      { 0: "N", 90: "E", 180: "S", 270: "W" }[(tick + 360) % 360] ||
      pad(((tick + 360) % 360) / 10);
  });
  $("alt").textContent = Math.round(pos.y);
  $("speed").textContent = Math.round(speed);
  if (inside)
    drawDisplays(
      pos,
      yaw,
      speed,
      $("bearing").textContent,
      bank,
      nose,
      !!auto,
      limit,
      $("conditions").textContent,
    );
  const margin = limit - Math.max(Math.abs(pos.x), Math.abs(pos.z));
  $("alert").hidden = margin >= 0;
  $("back").textContent =
    "越界 " + Math.ceil(-margin) + " m　请返回起点或飞回区域内";
  $("boundary").hidden = margin > 100 || margin < 0;
  $("boundary").textContent =
    "距边界 " + Math.ceil(margin) + " m　·　W 前进 / S 后退";
  const p = $("point"),
    distance = pos.distanceTo(target);
  const projected = ring.position.clone().project(camera);
  let x = ((1 + projected.x) * innerWidth) / 2,
    y = ((1 - projected.y) * innerHeight) / 2;
  const behind = projected.z > 1 || projected.z < -1;
  // Keep mission labels off the panel and the centre of the chase view.
  const bottom = inside
    ? innerHeight * 0.67
    : Math.abs(x - innerWidth / 2) < innerWidth * 0.24
      ? innerHeight * 0.48
      : innerHeight - 105;
  const off =
    behind || x < 100 || x > innerWidth - 100 || y < 200 || y > bottom;
  if (behind) {
    x = x > innerWidth / 2 ? 0 : innerWidth;
    y = innerHeight * 0.55;
  }
  p.classList.toggle("off", off);
  p.style.left = T.MathUtils.clamp(x, 105, innerWidth - 105) + "px";
  p.style.top = T.MathUtils.clamp(y, 200, bottom) + "px";
  p.firstChild.textContent =
    distance < 5
      ? "✓ 已到达任务点"
      : (off
          ? x < 110
            ? "◀ "
            : x > innerWidth - 110
              ? "▶ "
              : y < 200
                ? "▲ "
                : "▼ "
          : "") +
        "任务点　" +
        Math.round(distance) +
        " m";
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.15, (now - last) / 1000);
  last = now;
  const speed = panel.open ? 0 : move(dt);
  updateView(dt);
  render(dt);
  instruments(speed);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
