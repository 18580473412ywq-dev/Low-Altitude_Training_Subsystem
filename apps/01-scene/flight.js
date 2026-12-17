const $ = (id) => document.getElementById(id),
  panel = document.querySelector("#training");
const pos = new T.Vector3(),
  keys = new Set(),
  limit = 1500;
let yaw, pitch, origin, weather, saved, drag;
const aircraft = buildAircraft();
const drawDisplays = buildDisplays($("displays"));
const cabin = buildCabin();
const chaseOffset = new T.Vector3();
let inside = true,
  orbit,
  elevation,
  zoom,
  bank = 0,
  nose = 0;
function centerView() {
  look = 0;
  pitch = -0.19;
  orbit = urban ? -0.32 : 0.51;
  elevation = urban ? 0.36 : 0.44;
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
  aircraft.update(
    pos,
    yaw,
    bank,
    nose,
    dt,
    !inside,
    rpm,
    navLights,
    landingLight,
  );
  camera.fov = inside ? 66 : 60;
  camera.updateProjectionMatrix();
  if (inside) {
    head.setFromEuler(new T.Euler(pitch, -look, 0, "YXZ"));
    camera.rotation.set(nose, -yaw, bank, "YXZ");
    camera.position
      .set(0, 0.52, -1.5)
      .applyQuaternion(camera.quaternion)
      .add(pos);
    camera.quaternion.multiply(head);
  } else {
    const radius = zoom * Math.max(15, 25 / camera.aspect);
    const tilt = Math.max(
      elevation,
      Math.asin(
        ((urban ? city.height(pos.x, pos.z) : 0) + 1.8 - pos.y) /
          Math.max(radius, pos.y),
      ),
    );
    chaseOffset.setFromSphericalCoords(radius, Math.PI / 2 - tilt, orbit - yaw);
    camera.position.copy(pos).add(chaseOffset);
    if (urban)
      camera.position.y = Math.max(
        camera.position.y,
        city.height(camera.position.x, camera.position.z) + 1.6,
      );
    // Aim above the aircraft to leave the runway and waypoint visible.
    camera.rotation.set(
      -tilt + 0.13 * Math.min(zoom, 1),
      orbit - yaw,
      0,
      "YXZ",
    );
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
      { 晴: 6000, 雨: 2400, 雪: 1800, 雾: 900 }[b.textContent],
    );
$("apply").onclick = () => panel.close();
panel.oncancel = $("cancel").onclick = () => {
  preview(...saved);
  panel.close();
};

for (const [code, label] of switches) {
  const b = document.createElement("button");
  b.textContent = code + " " + label;
  b.dataset.key = code;
  b.onclick = () => command(code);
  $("controls").append(b);
}
if (urban) city.setup();
$("start").onchange = () => {
  if ($("start").value === "bay" || $("start").value === "shenzhen")
    location.search = urban ? "?bay" : "";
  else spawn();
};
$("reset").onclick = () => {
  setView(true);
  $("start").value = "air";
  spawn();
  preview("晴", 6000, 14);
};
$("reset").click();
$("fly").onclick = () => command(["N", "R", "L"].includes(mode) ? "H" : "N");
$("home").onclick = () => command("R");
// File input is local-only. Loading a new exterior never changes the aircraft pose.
const importFile = $("airframe-file");
let importing = false;
async function previewModel(file) {
  if (!file || importing || panel.open || $("cityMap").open) return;
  if (!/\.glb$/i.test(file.name)) return notice("请选择带内嵌贴图的 .glb 文件");
  importing = true;
  notice("正在读取本地机模…");
  try {
    await aircraft.exterior.load(await file.arrayBuffer());
    setView(false);
    centerView();
    notice("已载入 " + file.name + " · Shift + O 还原", 3500);
  } catch (error) {
    notice("无法载入，请检查 GLB 格式与内嵌贴图", 4500);
    console.warn(error);
  } finally {
    importing = false;
  }
}
importFile.onchange = () => {
  const file = importFile.files[0];
  importFile.value = "";
  previewModel(file);
};
window.ondragover = (e) => {
  if (e.dataTransfer.types.includes("Files")) e.preventDefault();
};
window.ondrop = (e) => {
  if (!e.dataTransfer.types.includes("Files")) return;
  e.preventDefault();
  previewModel(e.dataTransfer.files[0]);
};
onkeydown = (e) => {
  if (e.code !== "KeyO" || e.altKey || e.ctrlKey || e.metaKey)
    return handleKey(e);
  if (e.repeat || panel.open || $("cityMap").open || importing) return;
  if (e.shiftKey) {
    aircraft.exterior.clear();
    notice("已还原内置机型");
  } else {
    keys.clear();
    if (importFile.showPicker) importFile.showPicker();
    else importFile.click();
  }
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => {
  keys.clear();
  drag = null;
};
const view = renderer.domElement;
view.onpointerdown = (e) => {
  const button = inside && cabin.hit(e);
  if (button) return command(button);
  drag = [e.clientX, e.clientY];
};
view.ondblclick = (e) => {
  if (!inside || !cabin.hit(e)) centerView();
};
view.onwheel = (e) => {
  if (!inside) zoom = clamp(zoom * Math.exp(e.deltaY * 0.001), 0.66, 2);
};
onpointerup = () => (drag = null);
onpointermove = (e) => {
  if (!drag) {
    view.style.cursor = inside && cabin.hit(e) ? "pointer" : "grab";
    return;
  }
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  if (inside) {
    look = clamp(look + dx * 0.003, -rad(65), rad(65));
    pitch = clamp(pitch - dy * 0.002, -rad(34), rad(18));
  } else {
    orbit -= dx * 0.006;
    elevation = clamp(elevation + dy * 0.005, -0.35, 1.25);
  }
  drag = [e.clientX, e.clientY];
};
const axis = (a, b) =>
  Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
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
  const margin = urban
    ? city.margin(pos)
    : limit - Math.max(Math.abs(pos.x), Math.abs(pos.z));
  $("alert").hidden = margin >= 0;
  $("back").textContent =
    "越界 " + Math.ceil(-margin) + " m　请返回起点或飞回区域内";
  $("boundary").hidden = margin > 100 || margin < 0;
  $("boundary").textContent =
    "距边界 " + Math.ceil(margin) + " m　·　W 前进 / S 后退";
  const p = $("point"),
    distance = pos.distanceTo(target);
  if (nearest().index === 1 && nearest().distance <= 14 && pos.y <= 35) {
    p.classList.add("off");
    p.style.left = "50%";
    p.style.top = "21%";
    p.firstChild.textContent = grounded
      ? "H02 已着陆"
      : mode === "L"
        ? "H02 · 离坪 " + (pos.y - touch).toFixed(1) + " m"
        : velocity.length() > 2
          ? "H02 · 减速中"
          : "H02 已到达 · L 降落";
    return;
  }
  const projected = ring.position.clone().project(camera);
  let x = ((1 + projected.x) * innerWidth) / 2,
    y = ((1 - projected.y) * innerHeight) / 2;
  const behind = projected.z > 1 || projected.z < -1;
  // Keep mission labels off the panel and the centre of the chase view.
  const bottom = inside
    ? innerHeight * clamp(0.41 - pitch, 0.37, 0.55)
    : urban && x > innerWidth - 285
      ? innerHeight - 226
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
  p.style.left =
    T.MathUtils.clamp(x, inside ? 105 : 265, innerWidth - 105) + "px";
  p.style.top = T.MathUtils.clamp(y, 200, bottom) + "px";
  p.firstChild.textContent =
    (off
      ? x < 110
        ? "◀ "
        : x > innerWidth - 110
          ? "▶ "
          : y < 200
            ? "▲ "
            : "▼ "
      : "") +
    "H02　" +
    (urban && distance >= 1000
      ? (distance / 1000).toFixed(1) + " km"
      : Math.round(distance) + " m");
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;

  if (!panel.open && !$("cityMap").open) {
    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(1 / 60, remaining);
      move(step);
      remaining -= step;
    }
  }
  updateView(panel.open || $("cityMap").open ? 0 : dt);
  render(dt);
  instruments(velocity.length());
  updateConsole();
  requestAnimationFrame(frame);
}
if (urban) city.start().then(() => requestAnimationFrame(frame));
else requestAnimationFrame(frame);
