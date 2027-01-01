const $ = (id) => document.getElementById(id),
  panel = document.querySelector("#training");
const pos = new T.Vector3(),
  keys = new Set(),
  limit = 1500;
const view = renderer.domElement;
const wind = (flightDeck.wind = createWind());
let yaw, pitch, origin, weather, saved, drag;
const aircraft = buildAircraft();
const drawDisplays = buildDisplays($("displays"));
const cabin = buildCabin();
const clearHint = installHints(view, cabin);
const chaseOffset = new T.Vector3(), zeroOffset = new T.Vector3();
let inside = true,
  orbit,
  elevation,
  zoom,
  bank = 0,
  nose = 0;
function centerView() {
  look = 0;
  pitch = urban ? -0.327 : -0.19;
  orbit = flightDeck.lesson?.route ? 0 : urban ? -0.32 : 0.51;
  elevation = flightDeck.lesson?.route ? 0.23 : urban ? 0.36 : 0.44;
  zoom = 1;
  if (flightDeck.retrofit) {
    orbit = 0.14;
    elevation = 0.47;
  }
  if (flightDeck.lesson?.site?.elevated) {
    orbit = flightDeck.lesson.landing ? 0.54 : 0.22;
    zoom = flightDeck.lesson.landing ? 2 : 1.4;
    elevation = 0.49;
    if (flightDeck.lesson.landing) elevation = 0.4;
  }
}
function setView(cabin) {
  clearHint();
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
  const fit = flightDeck.retrofit;
  fit?.update(dt);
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
  camera.fov = inside ? (fit?.template.fov ?? 66) : 60;
  camera.updateProjectionMatrix();
  if (inside) {
    head.setFromEuler(new T.Euler(pitch, -look, 0, "YXZ"));
    camera.rotation.set(nose, -yaw, bank, "YXZ");
    camera.position
      .fromArray(fit?.template.eye ?? [0, 0.52, -1.5])
      .add(fit?.m.root.position ?? zeroOffset)
      .applyQuaternion(camera.quaternion)
      .add(pos);
    camera.quaternion.multiply(head);
  } else {
    const radius = zoom * (fit
      ? fit.template.span * Math.max(1.27, 1.29 / camera.aspect)
      : Math.max(15, 25 / camera.aspect));
    const nearby = sites[nearest().index];
    const tilt = Math.max(
      nearby.elevated &&
        nearest().distance < nearby.radius + 10 &&
        pos.y >= nearby.pad.y
        ? Math.asin(clamp((nearby.pad.y - pos.y) / radius, -1, 0))
        : -1,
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
      -tilt + (fit ? 0.045 : 0.13) * Math.min(zoom, 1),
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
  field,
) {
  if (field) wind.set(field);
  weather = type;
  $("vis").value = vis;
  $("time").value = time;
  for (const b of $("weather").children)
    b.classList.toggle("active", b.textContent === type);
  const effective = Math.round(vis * (1 - wind.fog / 100));
  $("distance").value = wind.fog ? vis + " → " + effective + " m" : vis + " m";
  $("clock").value = pad(Math.floor(time)) + ":" + pad((time % 1) * 60);
  $("conditions").textContent =
    type +
    (wind.fog ? " · 加雾" : "") +
    "　" +
    $("clock").value +
    "　" +
    effective +
    " m";
  climate(type, effective, time);
  paintTracks();
}
const center = $("center");
const audio = (flightDeck.audio = createFlightAudio());
const pausePanel = $("pausePanel");
const extras = [$("homePanel"), $("soundPanel")];
function closeExtras() {
  for (const d of extras) d.close();
}
function closeSettings() {
  closeExtras();
  if (panel.open) $("cancel").click();
  center.close();
}
$("frost").onclick = closeSettings;
for (const [i, id] of ["startPage", "audioOpen"].entries()) {
  $(id).onclick = () => {
    const show = !extras[i].open;
    closeSettings();
    if (show) extras[i].show();
  };
}
for (const b of document.querySelectorAll("[data-close]"))
  b.onclick = closeExtras;
for (const b of document.querySelectorAll("[data-launch]")) {
  if (b.dataset.launch === "mapOpen" && !urban) b.hidden = true;
  b.onclick = () => {
    closeExtras();
    $(b.dataset.launch).click();
  };
}
function togglePause() {
  if (flightDeck.lesson?.completed) return;
  keys.clear();
  drag = null;
  clearHint();
  if (pausePanel.open) {
    pausePanel.close();
    last = performance.now();
  } else pausePanel.showModal();
  audio.cue("panel");
}
$("pause").onclick = $("resume").onclick = togglePause;
pausePanel.oncancel = (e) => {
  e.preventDefault();
  togglePause();
};
function paintTrack(el) {
  el.style.setProperty(
    "--fill",
    (100 * (+el.value - +el.min)) / (el.max - el.min) + "%",
  );
}
const tracks = document.querySelectorAll('input[type="range"]');
for (const el of tracks) el.addEventListener("input", () => paintTrack(el));
function paintTracks() {
  tracks.forEach(paintTrack);
}

let siteChoice = 0;
function siteFor(selected = subject) {
  if (!["takeoff", "landing"].includes(selected)) return null;
  return sites[siteChoice || Number(selected === "landing")];
}
function selectSite(index) {
  siteChoice = index;
  const site = siteFor();
  $("sitePicker").hidden = !urban || !site;
  $("siteWeather").hidden = !site?.elevated;
  for (const b of $("sitePicker").children) {
    const active = +b.dataset.site === index;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", active);
  }
  showBrief();
}
if (urban)
  for (const index of [0, 2, 3, 4]) {
    const button = document.createElement("button");
    button.dataset.site = index;
    button.textContent = index === 3 ? "海上平台" : sites[index].name;
    button.onclick = () => selectSite(index);
    $("sitePicker").append(button);
  }
$("siteWind").onchange = () => $("siteWind").blur();
let trackId = "basic";
function selectTrack(id) {
  trackId = id;
  for (const b of $("trackPick").children)
    b.classList.toggle("active", b.dataset.line === id);
  if (subject === "route") showBrief();
}
for (const b of $("trackPick").children)
  b.onclick = () => selectTrack(b.dataset.line);
let courseMode = "teach",
  subject = "takeoff";

$("routeChoice").hidden = !urban;
for (const button of $("subjects").children)
  button.onclick = () => {
    subject = button.dataset.subject;
    for (const b of $("subjects").querySelectorAll("button"))
      b.classList.toggle("active", b === button);
    $("windOptions").hidden = subject !== "wind";
    $("trackPick").hidden = subject !== "route";
    selectSite(siteChoice);
    if (subject === "route") selectTrack(trackId);
    $("modes").querySelector(".active").click();
  };
for (const button of $("modes").children) {
  button.onclick = () => {
    courseMode = button.dataset.mode;
    for (const b of $("modes").children)
      b.classList.toggle("active", b === button);
    syncProfile();
    updateEnvironment();
    button.title =
      subject === "route"
        ? {
            teach: "首次进出楼间会暂停，演示手动换档。",
            practice: "自主飞行，可查看航门清单。",
            exam: "独立完成航线，无步骤提示或风补偿。",
          }[courseMode]
        : isHover()
          ? {
              teach: "跟随提示修正位置，观察风向和地速。",
              practice: "自主修正，可展开清单。",
              exam: "无辅助补偿，无步骤提示。",
            }[courseMode]
          : subject === "landing"
            ? {
                teach: "跟随提示进近、对中和接地。",
                practice: "手动降落，可查看清单。",
                exam: "独立降落，无步骤提示。",
              }[courseMode]
            : {
                teach: "跟随高亮操作，可按 T 看起飞示范。",
                practice: "手动起飞，可查看清单。",
                exam: "手动起飞，无步骤提示。",
              }[courseMode];
  };
}
function isHover() {
  return subject === "hover" || subject === "wind";
}
let manualSupport = $("support").value;
function syncProfile() {
  const exam = courseMode === "exam",
    cfg = wind.roundConfig(subject, courseMode);
  $("support").disabled = exam;
  if (subject === "wind") $("support").value = exam ? "0" : manualSupport;
  const invalid = subject === "wind" && (cfg.speed < 2 || cfg.speed > 12);
  $("windChoice").textContent = invalid
    ? "训练风速限 2–12 m/s，请调整天气或选预设"
    : wind.name(cfg.direction) +
      "风 " +
      cfg.speed +
      " ± " +
      cfg.gust +
      " m/s · 开始后锁定";
  $("begin").disabled = invalid;
}
for (const id of ["profile", "support"])
  $(id).onchange = () => {
    if (id === "support") manualSupport = $("support").value;
    $(id).blur();
    syncProfile();
    updateEnvironment();
  };
$("modes").firstElementChild.click();
$("academy").onclick = () => {
  closeExtras();
  if (panel.open) $("cancel").click();
  if (center.open) center.close();
  else {
    syncProfile();
    showBrief();
    center.show();
  }
};
$("dismiss").onclick = () => center.close();
$("open").onclick = () => {
  closeExtras();
  if (panel.open) return $("cancel").click();
  center.close();
  saved = [weather, +$("vis").value, +$("time").value, wind.snapshot()];
  panel.show();
  paintTracks();
};
$("vis").oninput = $("time").oninput = () => preview();
for (const b of $("weather").children)
  b.onclick = () =>
    preview(
      b.textContent,
      { 晴: 6000, 阴: 4800, 雨: 2400, 雪: 1800, 雾: 900 }[b.textContent],
    );
$("apply").onclick = () => panel.close();
panel.oncancel = $("cancel").onclick = () => {
  preview(...saved);
  panel.close();
};

$("warning").onclick = () => command("9");
for (const [code, label] of switches) {
  const b = document.createElement("button");
  b.textContent = code + " " + label;
  b.dataset.key = code;
  b.onclick = () => command(code);
  $("controls").append(b);
}
$("controls").append($("moreKeys"));
$("moreKeys").onclick = () => {
  const expanded = $("controls").classList.toggle("expanded");
  $("moreKeys").setAttribute("aria-expanded", expanded);
  $("moreKeys").textContent = expanded ? "收起操纵键 ⌃" : "全部操纵键 ⌄";
};
if (urban) city.setup();
$("start").onchange = () => {
  flightDeck.admission?.cancel();
  if ($("start").value === "bay" || $("start").value === "shenzhen")
    location.search = urban ? "?bay" : "";
  else spawn();
};
$("reset").onclick = () => {
  if (flightDeck.lesson) return;
  flightDeck.admission?.cancel();
  closeExtras();
  center.close();
  panel.close();
  $("result").hidden = true;
  setView(true);
  $("start").value = "air";
  spawn();
  wind.set(flightDeck.retrofit ? flightDeck.admission.weatherFor(flightDeck.retrofit) : undefined);
  preview("晴", 6000, 14);
  flightDeck.sensors?.restartFlight();
};
$("reset").click();
$("fly").onclick = () => command(["N", "R", "L"].includes(mode) ? "H" : "N");
$("home").onclick = () => command("R");
// File input is local-only. Loading a new exterior never changes the aircraft pose.
const importFile = $("airframe-file");
let importing = false;
async function previewModel(file) {
  if (flightDeck.lesson) return notice("训练锁定标准 Eve");
  if (file && /\.json$/i.test(file.name)) return flightDeck.readPlan(file);
  if (flightDeck.retrofit || flightDeck.sensors) return notice("更换外观前请先卸载改装或感知方案");
  if (
    flightDeck.lesson ||
    !file ||
    importing ||
    panel.open ||
    $("cityMap").open
  )
    return;
  if (!/\.glb$/i.test(file.name)) return notice("请选择带内嵌贴图的 .glb 文件");
  const valid = flightDeck.admission.ticket();
  importing = true;
  notice("正在读取本地机模…");
  try {
    const data = await file.arrayBuffer();
    if (!valid() || !(await aircraft.exterior.load(data, Math.PI, valid)) || !valid()) return;
    setView(false);
    centerView();
    notice("已载入 " + file.name + " · Shift + O 还原", 3500);
  } catch (error) {
    if (!valid()) return;
    notice("无法载入，请检查 GLB 格式与内嵌贴图", 4500);
    console.warn(error);
  } finally {
    if (valid()) importing = false;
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
  const lesson = flightDeck.lesson;
  if (lesson?.teaching) {
    if (/^(Digit|Numpad)[123]$/.test(e.code)) {
      e.preventDefault();
      if (!e.repeat) lesson.shift(+e.code.at(-1) - 1);
    }
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) $("continueDrive").click();
    }
    return;
  }
  if (
    lesson?.route &&
    !lesson.completed &&
    !pausePanel.open &&
    e.code === "KeyJ" &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey
  ) {
    if (!e.repeat && !panel.open) $("overviewKey").click();
    return;
  }
  if (
    e.code === "Space" &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey &&
    !$("cityMap").open &&
    e.target.tagName !== "SELECT"
  ) {
    e.preventDefault();
    if (!e.repeat) togglePause();
    return;
  }
  if (pausePanel.open) return;
  if (e.code === "KeyJ" && !e.repeat && urban) closeExtras();
  if (!e.repeat && /^(Digit[123]|Numpad[123]|Key[VCJ])$/.test(e.code))
    audio.cue("click");
  if (flightDeck.lesson?.completed && !["KeyV", "KeyC"].includes(e.code))
    return;
  if (e.code === "Escape" && !$("cityMap").open) {
    if (!document.querySelector("dialog[open]") && flightDeck.sensors?.dismiss()) return;
    if (center.open && !$("envPanel").hidden) return $("envCancel").click();
    if (center.open && !$("result").hidden) return $("backToCourses").click();
    closeSettings();
    return;
  }
  if (e.target.tagName === "SELECT") return;
  if (e.code === "KeyO" && flightDeck.lesson) return;
  if (e.code !== "KeyO" || e.altKey || e.ctrlKey || e.metaKey)
    return handleKey(e);
  if (e.repeat || panel.open || $("cityMap").open) return;
  if (e.shiftKey && flightDeck.retrofit) return flightDeck.unloadPlan();
  if (flightDeck.sensors && e.shiftKey) return notice("更换外观前请卸载感知方案");
  flightDeck.admission.cancel();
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

view.onpointerdown = (e) => {
  const button = inside && cabin.hit(e);
  if (button && button.startsWith("SENS")) return flightDeck.sensors.tap(button);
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
  if (!drag) return;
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
    ? innerHeight *
      (urban
        ? clamp(0.64 + pitch * 0.8, 0.19, 0.54)
        : clamp(0.41 - pitch, 0.37, 0.55))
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
  const px = T.MathUtils.clamp(x, inside ? 105 : 265, innerWidth - 105),
    py = T.MathUtils.clamp(y, 200, bottom);
  p.style.left = (off ? (flightDeck.sensors?.markerX(px, py) ?? px) : px) + "px";
  p.style.top = py + "px";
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

  if (pausePanel.open || flightDeck.lesson?.teaching) {
    audio.update(0, true);
    requestAnimationFrame(frame);
    return;
  }
  let remaining = dt;
  while (remaining > 0) {
    const step = Math.min(1 / 60, remaining);
    move(step);
    flightDeck.sensors?.step(step);
    remaining -= step;
  }
  updateView(dt);
  flightDeck.lesson?.shake?.();
  wind.draw();
  flightDeck.glass.animate(dt);
  if (urban && $("cityMap").open) city.track();
  flightDeck.sensors?.draw();
  render(dt);
  if (flightDeck.retrofit) flightDeck.retrofit.drawn = true;
  instruments(velocity.length());
  flightDeck.lesson?.draw();
  updateConsole();
  audio.update(dt, !!flightDeck.lesson?.teaching);
  requestAnimationFrame(frame);
}
setupAcademy();
selectSite(0);
setupCourses();
if (urban) {
  city.start().then(() => {
    requestAnimationFrame(frame);
    // Only the unified launcher's embedded view waits for the first cockpit draw.
    if (window.parent !== window && window.name === "flight-launcher") {
      requestAnimationFrame(() => window.parent.postMessage("scene:first-frame", "*"));
    }
  });
} else requestAnimationFrame(frame);
