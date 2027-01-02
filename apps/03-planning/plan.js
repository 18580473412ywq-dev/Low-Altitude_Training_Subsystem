const ui = (id) => document.getElementById(id),
  map = document.querySelector("main"),
  svg = map.querySelector("svg"),
  patrol = window.PatrolFleet;
map.prepend(renderer.domElement);
const pos = new T.Vector3(),
  velocity = new T.Vector3(),
  eve = buildAircraft();
const colors = [
  "#54efff",
  "#ffb642",
  "#a7ff58",
  "#ff87d6",
  "#bba2ff",
  "#fff374",
  "#ff745c",
  "#66acff",
  "#40ffc0",
  "#fff",
];
function drone() {
  const group = new T.Group();
  function part(geometry, x, y, z, color) {
    const m = new T.Mesh(geometry, new T.MeshStandardMaterial({ color }));
    group.add(m);
    m.position.set(x, y, z);
    return m;
  }
  part(new T.BoxGeometry(0.56, 0.34, 0.98), 0, 0, 0, 0xffffff);
  for (const a of [-1, 1]) {
    part(new T.BoxGeometry(0.12, 0.14, 2.45), 0, 0, 0, 0x192532).rotation.y =
      (a * Math.PI) / 4;
    for (const b of [-1, 1]) {
      part(
        new T.CylinderGeometry(0.14, 0.14, 0.29),
        a * 0.83,
        0.1,
        b * 0.83,
        0xff8833,
      );
      part(
        new T.CylinderGeometry(0.64, 0.64, 0.045, 24),
        a * 0.83,
        0.26,
        b * 0.83,
        0x172b40,
      );
    }
  }
  scene.add(group);
  return group;
}
const units = colors.map((color, i) => ({
  color,
  id: "F" + String(i + 1).padStart(2, "0"),
  model: i ? drone() : eve.group,
  origin: new T.Vector3(
    -5030 + ((i % 5) - 2) * 330 + (i >= 5 ? 145 : 0),
    200,
    4860 + Math.floor(i / 5) * 200,
  ),
}));
let n,
  points,
  selected,
  running,
  elapsed,
  locked,
  zoom,
  w,
  h,
  ready = false;
const fleet = () => units.slice(0, n || 5),
  route = (u) => points.filter((p) => p.owner === u),
  done = () => points.filter((p) => p.done).length;
const initialFleet =
  new URLSearchParams(location.search).get("fleet") === "10" ? 10 : 5;
if (initialFleet === 10) ui("centerLink").href += "&fleet=10";
ui("tips").onclick = () => ui("manual").showModal();
ui("manual").onclose = () => {
  last = performance.now();
};
function preset() {
  if (patrol && !patrol.clear()) return;
  n = initialFleet;
  points = [];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 5; i++)
      points.push({
        v: new T.Vector3(
          -5030 + (i - 2) * 330 + [95, -60, 45][j],
          220 + j * 45,
          4480 - j * 360,
        ),
        owner: units[points.length % n],
      });
  selected = units[0];
  home();
  reset();
}
function reset() {
  patrol?.cancel();
  running = locked = false;
  elapsed = 0;
  points.forEach((p) => {
    p.done = false;
    delete p.arrival;
  });
  units.forEach((u, i) => {
    u.v = u.origin.clone();
    u.flown = 0;
    u.finished = null;
    u.model.visible = i < n;
  });
  draw();
}
function assign() {
  if (patrol && fleet().some((u) => u.plane)) {
    patrol.distribute();
    return reset();
  }
  let i = 0;
  for (const p of points) if (!p.manual) p.owner = units[i++ % n];
  reset();
}
function choose(item) {
  patrol?.select(item);
  selected = item;
  draw();
}
function draw() {
  ui("count").textContent = n + " 架";
  ui("fleet").classList.toggle("expanded", n > 5);
  ui("total").textContent = points.length + " 个";
  for (const [key, data] of [
    ["fleet", fleet()],
    ["list", points],
  ]) {
    ui(key).innerHTML = data
      .map(
        (a, i) =>
          `<button data-id="${a.id || ""}" class="${selected === a ? "active" : ""}" style="--c:${(a.owner || a).color}"><span></span>${a.id ? a.id + "　" + (i ? "四旋翼" : "EveAir") : "P" + (i + 1) + "　" + a.owner.id + (a.manual ? " · 手动" : "")}</button>`,
      )
      .join("");
    Array.from(ui(key).children).forEach(
      (b, i) => (b.onclick = () => choose(data[i])),
    );
  }
  const p = selected,
    k = points.indexOf(p);
  ui("detail").innerHTML =
    k < 0
      ? `<h3>${p.id} · ${p === units[0] ? "EveAir eVTOL" : "四旋翼"}</h3><p id="route"></p><details><summary>位置详情</summary><div id="telemetry"></div></details>`
      : `<h3>航点 P${k + 1}</h3><label>执行机</label><select id="owner"><option value="">自动 · 当前 ${p.owner.id}</option>${fleet()
          .map(
            (u) =>
              "<option " +
              (p.manual && u === p.owner ? "selected" : "") +
              ">" +
              u.id +
              "</option>",
          )
          .join("")}</select>
 ${["东向偏移 m", "北向偏移 m", "海拔 m"].map((l, i) => "<label>" + l + '</label><input type="number" value="' + Math.round([p.v.x + 5030, 4300 - p.v.z, p.v.y][i]) + '">').join("")}<button id="delete">删除航点</button>`;
  if (k >= 0) {
    ui("owner").onchange = (e) => {
      p.manual = !!e.target.value;
      if (!p.manual) return assign();
      p.owner = fleet().find((u) => u.id === e.target.value);
      draw();
    };
    ui("delete").onclick = () => {
      points.splice(k, 1);
      choose(p.owner);
    };
    ui("detail")
      .querySelectorAll("input")
      .forEach(
        (a, i) =>
          (a.onchange = () => {
            const v = T.MathUtils.clamp(
              Math.round(+a.value),
              i === 2 ? 50 : -2000,
              i === 2 ? 700 : 2000,
            );
            a.value = v;
            if (i === 0) p.v.x = v - 5030;
            if (i === 1) p.v.z = 4300 - v;
            if (i === 2) p.v.y = v;
            patrol?.refresh();
          }),
      );
  }
  ui("detail")
    .querySelectorAll("button,input,select")
    .forEach((a) => (a.disabled = locked));
  ui("add").disabled = locked || n === 10;
  ui("remove").disabled = locked || n === 5;
  ui("auto").disabled = locked;
  ui("start").disabled = !ready || running || done() === points.length;
  ui("pause").disabled = !running;
  ui("start").textContent =
    locked && done() === points.length
      ? "已完成"
      : locked && !running
        ? "▶ 继续"
        : "▶ 开始";
  ui("tags").replaceChildren();
  for (const [i, a] of [...points, ...fleet()].entries()) {
    const b = document.createElement("button");
    a.tag = b;
    b.onclick = () => choose(a);
    b.className = (a.id ? "unit " : "") + (a === selected ? "active" : "");
    b.style.color = (a.owner || a).color;
    b.textContent = a.id || (a.done ? "✓" : i + 1);
    ui("tags").append(b);
  }
  progressUI();
  patrol?.refresh();
}
function progressUI() {
  const d = done(),
    ratio = d / (points.length || 1);
  ui("state").textContent = !ready
    ? "加载中"
    : running
      ? "巡检中"
      : !locked
        ? "规划中"
        : ratio === 1
          ? "已完成"
          : "已暂停";
  ui("pct").textContent = Math.floor(100 * ratio) + "%";
  ui("bar").value = ratio;
  ui("summary").textContent = d + " / " + points.length + " 个航点";
  const finished = locked && ratio === 1;
  ui("progressName").textContent = finished ? "巡检复盘" : "巡检进度";
  ui("report").hidden = !finished;
  ui("auto").hidden = ui("assignmentHint").hidden = locked;
  if (finished) {
    const active = fleet().filter((u) => route(u).length);
    ui("report").textContent =
      active.length +
      " 架执行，" +
      (n - active.length) +
      " 架空闲。全部航点已完成。";
  }
  ui("clock").textContent = [elapsed / 60, elapsed % 60]
    .map((x) => String(Math.floor(x)).padStart(2, "0"))
    .join(":");
  fleet().forEach((u, i) => {
    const r = route(u),
      c = r.filter((p) => p.done).length;
    ui("fleet").children[i].firstChild.textContent = !r.length
      ? "空闲"
      : c === r.length
        ? "完成"
        : c + "/" + r.length;
    if (selected === u) {
      ui("route").textContent =
        r.map((p) => "P" + (points.indexOf(p) + 1)).join(" → ") || "暂无航点";
      ui("telemetry").innerHTML =
        "东向 " +
        Math.round(u.v.x + 5030) +
        " m<br>北向 " +
        Math.round(4300 - u.v.z) +
        " m<br>海拔 " +
        Math.round(u.v.y) +
        " m";
    }
  });
  points.forEach((p, i) => {
    ui("list").children[i].firstChild.textContent = p.done
      ? "✓"
      : Math.round(p.v.y) + " m";
    if (p.done) p.tag.textContent = "✓";
  });
  patrol?.progress();
}
ui("add").onclick = () => {
  selected = units[n++];
  assign();
  home();
};
ui("remove").onclick = () => {
  if (patrol && !patrol.remove(units[n - 1])) return;
  const removed = units[--n];
  for (const p of points) if (p.owner === removed) p.manual = false;
  selected = units[0];
  assign();
};
ui("auto").onclick = assign;
ui("reset").onclick = reset;
ui("preset").onclick = preset;
ui("start").onclick = () => {
  if (patrol && !patrol.start()) return;
  running = locked = true;
  last = performance.now();
  draw();
};
ui("pause").onclick = () => {
  running = false;
  draw();
};
function advance(dt) {
  if (patrol) return patrol.advance(dt);
  elapsed += dt;
  for (const u of fleet()) {
    let budget = dt * 50;
    for (const p of route(u)) {
      if (p.done) continue;
      const dist = u.v.distanceTo(p.v);
      if (dist > budget) {
        u.v.lerp(p.v, budget / dist);
        break;
      }
      u.v.copy(p.v);
      budget -= dist;
      p.done = true;
    }
  }
  if (done() === points.length) {
    running = false;
    draw();
  } else progressUI();
}
function home() {
  patrol?.stopFollow();
  pos.set(-5030, 230, 4300);
  zoom = Math.max(1550, 2000 / camera.aspect);
  for (const v of [
    ...fleet().map((u) => u.origin),
    ...(points || []).map((p) => p.v),
  ]) {
    const { x, y, z } = v.clone().sub(pos);
    zoom = Math.max(
      zoom,
      0.84 * y +
        0.543 * z +
        Math.max(
          (Math.abs(x) * 2.1) / camera.aspect,
          Math.abs(0.84 * z - 0.543 * y) * 2.42,
        ),
    );
  }
}
onresize = () => {
  w = map.clientWidth;
  h = map.clientHeight;
  resizeScene(w, h);
  home();
};
onresize();
ui("home").onclick = home;
function scale(f) {
  zoom = T.MathUtils.clamp(zoom * f, 120, 4700);
}
ui("plus").onclick = () => scale(0.8);
ui("minus").onclick = () => scale(1.25);
map.onwheel = (e) => scale(Math.exp(e.deltaY * 0.001));
let drag;
map.onpointerdown = (e) => {
  if (e.target !== map) return;
  map.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, pos.clone()];
};
map.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1],
    s = (zoom * 1.155) / h;
  if (Math.hypot(dx, dy) > 4) drag.moved = true;
  if (drag.moved) {
    patrol?.stopFollow();
    pos.x = T.MathUtils.clamp(drag[2].x - dx * s, -7030, -3030);
    pos.z = T.MathUtils.clamp(drag[2].z - (dy * s) / 0.84, 2300, 6300);
  }
};
map.onpointerup = (e) => {
  const click = drag && !drag.moved;
  drag = null;
  if (!click || locked) return;
  const r = new T.Raycaster();
  r.setFromCamera(
    { x: (e.offsetX / w) * 2 - 1, y: 1 - (e.offsetY / h) * 2 },
    camera,
  );
  const v = r.ray.intersectPlane(
    new T.Plane(new T.Vector3(0, 1, 0), -230),
    new T.Vector3(),
  );
  if (Math.abs(v.x + 5030) > 2000 || Math.abs(v.z - 4300) > 2000) return;
  const p = { v, owner: units[points.length % n] };
  points.push(p);
  choose(p);
  ui("list").scrollTop = ui("list").scrollHeight;
};
function screen(v) {
  const a = v.clone().project(camera);
  return [((1 + a.x) * w) / 2, ((1 - a.y) * h) / 2, a.z];
}
function overlay() {
  let html = "";
  for (const u of fleet()) {
    const path = [u.origin, ...route(u).map((p) => p.v)].map((v) => screen(v));
    for (let i = 1; i < path.length; i++) {
      const [x, y, z] = path[i - 1],
        [a, b, c] = path[i];
      if (z > 1 || c > 1) continue;
      html += `<path d="M${x} ${y}L${a} ${b}" stroke="#072038" stroke-width="5"/><path d="M${x} ${y}L${a} ${b}" stroke="${u.color}" stroke-width="3"/>`;
    }
  }
  svg.innerHTML = html;
  for (const a of [...points, ...fleet()]) {
    const [x, y, z] = screen(a.v);
    a.tag.hidden = z > 1;
    a.tag.style.left = x + "px";
    a.tag.style.top = y + "px";
  }
}
let last = 0;
function frame(now) {
  const dt = Math.max(0, Math.min(0.5, (now - last) / 1000));
  last = now;
  if (running && !ui("manual").open) advance(dt * 4);
  patrol?.track();
  camera.position.set(0, 0.84 * zoom, 0.543 * zoom).add(pos);
  camera.lookAt(pos);
  fleet().forEach((u, i) => {
    const next = route(u).find((p) => !p.done)?.v;
    const yaw = next ? Math.atan2(next.x - u.v.x, u.v.z - next.z) : 0;
    u.model.scale.setScalar(Math.max(1, zoom / (i ? 80 : 235)));
    if (patrol && u.plane) patrol.scaleModel(u);
    if (i) {
      u.model.position.copy(u.v);
      u.model.rotation.y = -yaw;
    } else eve.update(u.v, yaw, 0, 0, dt, true, 1, true, false);
  });
  render(dt);
  patrol?.rendered();
  overlay();
  requestAnimationFrame(frame);
}
ring.visible = false;
patrol?.init();
preset();
patrol?.connect();
Promise.all([city.load("../01-scene/assets/shenzhen.js"), eve.exterior.ready])
  .then(() => {
    climate("晴", 10000, 14);
    ready = true;
    draw();
    requestAnimationFrame(frame);
  })
  .catch((e) => {
    ui("state").textContent = "资源加载失败";
    console.error(e);
  });
const aircraft = eve;
