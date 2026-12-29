const $ = (id) => document.getElementById(id),
  pos = new T.Vector3(),
  keys = new Set(),
  aircraft = buildAircraft();
const axis = (a, b) => Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
let yaw, origin, bank, nose, azimuth, elev;
function centerView() {
  azimuth = -0.6;
  elev = 0.34;
  look = 0;
}
const flight04 = (() => {
  const standard = gears.map((g) => ({ ...g })),
    wind = new T.Vector3();
  let gust = 0,
    plane = null,
    formal = false,
    score = 0,
    ready = false,
    last = 0;
  const receive = receive04(
    (p) => {
      if (!["EVT-01", "EVT-02"].includes(p.design.id)) throw Error("仅接收两款载人机");
      reset(false, p);
      return p.design.id + " · 已验证，按 P 开始";
    },
    () => !ready || formal,
  );
  function reset(training, next = null) {
    if (!ready) return;
    formal = training;
    receive.cancel();
    if (plane && plane !== next) releaseAirframe(plane.m);
    aircraft.exterior.clear();
    plane = next;
    standard.forEach((g, i) => Object.assign(gears[i], g));
    wind.setScalar(0);
    gust = 0;
    if (plane) {
      const { response: r, m, design: d } = plane;
      aircraft.exterior.eve.visible = false;
      m.root.removeFromParent();
      m.root.position.y = 0;
      m.root.position.y = -1.79 - new T.Box3().setFromObject(m.root, true).min.y;
      aircraft.group.add(m.root);
      const g = gears[0];
      Object.assign(g, {
        forward: r.speed,
        side: 0.44 * r.speed,
        accel: r.accel / r.inertia,
        vertical: r.vertical,
        cruise: r.speed,
      });
      const a = rad(d.inputs.direction);
      wind.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(r.wind);
      $("profile").innerHTML =
        `限速 ${r.speed.toFixed(1)} · 爬升 ${r.vertical.toFixed(1)} m/s<br>加速 ${g.accel.toFixed(2)} m/s² · 惯量比 ${r.inertia.toFixed(2)}<br>风致加速度 ${r.wind.toFixed(3)} m/s²`;
    } else $("profile").textContent = "标准常规档 · 32 m/s · 无风";
    $("craft").textContent = plane?.design.id || "EveAir";
    $("formal").setAttribute("aria-pressed", formal);
    $("free").setAttribute("aria-pressed", !formal);
    receive.report(formal ? "标准 Eve 已锁定 · 04 教学评分" : "自由飞行 · 可载入已验证的 EVT");
    score = 0;
    spawn();
    aircraft.update(pos, yaw, bank, nose, 0, true, rpm, navLights, landingLight);
    hud();
  }
  function step(dt) {
    move(dt);
    // Original horizontal control damps velocity to zero every hover step.
    // Integrate a separate first-order wind response exactly over dt.
    if (plane && !grounded && ["H", "manual"].includes(mode)) {
      const tau = 2,
        increment = (tau - gust) * -Math.expm1(-dt / tau);
      pos.addScaledVector(wind, tau * (dt - increment));
      gust += increment;
      city.constrain(pos, velocity);
    } else gust = 0;
    if (!formal) return;
    if (score === 0 && !grounded && pos.y >= 11.95) score = 30;
    if (
      score === 30 &&
      nearest().index === 1 &&
      nearest().distance <= 14 &&
      pos.y <= 35 &&
      velocity.length() <= 2 &&
      !grounded
    )
      score = 70;
    if (score === 70 && grounded && nearest().index === 1 && !motors && rpm === 0) score = 100;
  }
  function hud() {
    $("notice").hidden = performance.now() >= messageEnd || score === 100;
    $("phase").textContent = phase();
    $("guide").textContent = guide();
    $("telemetry").textContent =
      `高度 ${pos.y.toFixed(1)} m　地速 ${velocity.clone().addScaledVector(wind, gust).length().toFixed(1)} m/s`;
    $("mark").textContent = formal
      ? `${score} / 100　起飞 30 · 到 H02 40 · 落地停桨 30`
      : "教学响应 · 非实机数据";
    const states = activeSwitches();
    for (const b of $("controls").children)
      b.classList.toggle("active", states.includes(b.dataset.key));
  }
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    for (let t = dt; t > 0; t -= 1 / 60) step(Math.min(1 / 60, t));
    aircraft.update(pos, yaw, bank, nose, dt, true, rpm, navLights, landingLight);
    if (plane) turnProps(plane.m, dt * rpm);
    camera.position
      .setFromSphericalCoords(plane ? plane.m.span * 1.18 : 18, Math.PI / 2 - elev, azimuth - yaw)
      .add(pos);
    camera.lookAt(pos);
    render(dt);
    hud();
    requestAnimationFrame(frame);
  }
  for (const [code, label] of switches) {
    const b = document.createElement("button");
    b.dataset.key = code;
    b.textContent = code + " " + label;
    b.onclick = () => {
      if (ready) command(code);
      b.blur();
    };
    $("controls").append(b);
  }
  $("formal").onclick = () => reset(true);
  $("free").onclick = () => reset(false);
  $("restart").onclick = () => reset(formal, plane);
  addEventListener("keydown", (e) => {
    if (!ready || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !e.code.startsWith("Key"))
      return;
    const key = e.code.slice(3);
    if (switches.some(([s]) => s === key)) command(key);
    else if (key === "C") centerView();
    else if ("WSADZXEQ".includes(key) && !grounded && pos.y >= 5) {
      mode = "manual";
      keys.add(e.code);
    }
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  const c = renderer.domElement;
  c.onpointerdown = (e) => c.setPointerCapture(e.pointerId);
  c.onpointermove = (e) => {
    if (c.hasPointerCapture(e.pointerId)) {
      azimuth -= e.movementX * 0.006;
      elev = clamp(elev + e.movementY * 0.005, 0.06, 1.35);
    }
  };
  Promise.all([city.load("../01-scene/assets/shenzhen.js"), aircraft.exterior.ready])
    .then(() => {
      if (!aircraft.exterior.eve) throw Error("缺少标准 Eve");
      climate("晴", 9000, 14);
      ready = true;
      reset(false);
      last = performance.now();
      requestAnimationFrame(frame);
    })
    .catch((e) => receive.report("加载失败 · " + e.message, true));
  return {
    step,
    get score() {
      return score;
    },
    get plane() {
      return plane;
    },
    get formal() {
      return formal;
    },
  };
})();
