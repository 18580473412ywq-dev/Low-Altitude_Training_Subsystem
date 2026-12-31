// Adapter for the shared 01 instruments in a stationary hover.
const pos = new T.Vector3(),
  bank = 0,
  nose = 0,
  limit = 1500,
  axis = () => 0;
mode = "H";
power = motors = navLights = true;
const aircraft = buildAircraft();
const training = payload?.frame?.trials
  ? trainingPreview(payload.frame, payload.items, aircraft)
  : null;
const instruments = buildDisplays(el("displays"));
function drawDisplays(...args) {
  const changed = instruments(...args);
  const updated = feeds.paint(changed) || changed;
  if (updated) displayTexture.needsUpdate = true;
  return updated;
}
const cabin = buildCabin();
const view = document.querySelector("main");
view.prepend(renderer.domElement);
renderer.domElement.style.width = renderer.domElement.style.height = "100%";
const site = el("site"),
  sky = el("sky"),
  hour = el("hour"),
  glass = el("glass"),
  perspective = el("perspective");
for (const key of ["air", "futian", "luohu", "park", "bayview"])
  site.add(new Option(city.starts[key][4], key));

// Draw the outdoor world once, then composite the same transparent cockpit
// over both views. The optics shader can only affect rays through a window.
const cabinTarget = new T.WebGLRenderTarget(1, 1, { samples: 4 });
const displayTexture = new T.CanvasTexture(el("displays"));
const uniforms = {
  frame: { value: null },
  sensorImage: { value: null },
  ...Sight.uniforms(),
  deviceMap: { value: feeds.texture },
  deviceMode: { value: 0 },
  nightSettings: { value: new T.Vector4() },
  sources: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
  imageAspect: { value: 1 },
  cabinLayer: { value: cabinTarget.texture },
  panel: { value: displayTexture },
  coefficients: { value: tables.blue },
  toCabin: { value: new T.Matrix3() },
  front: { value: front },
  side: { value: side },
  frontDistance: { value: frontDistance },
  divider: { value: divider },
  sunEye: { value: new T.Vector3() },
  sunTint: { value: sun.color },
  halfFov: { value: new T.Vector2() },
  exposure: { value: 0 },
  glare: { value: 0 },
  simulate: { value: false },
  inCabin: { value: true },
  glazed: { value: true },
  gain: { value: 1 },
  noise: { value: 0 },
  fog: { value: 0 },
  tick: { value: 0 },
};
const quad = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 st;
 void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: opticsShader,
  }),
);
const screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
screenCamera.position.z = 1;
let w, h, stacked;
onresize = () => {
  stacked = matchMedia("(max-width:760px)").matches;
  w = Math.max(1, Math.floor(view.clientWidth / (stacked ? 1 : 2)));
  h = Math.max(1, Math.floor(view.clientHeight / (stacked ? 2 : 1)));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(stacked ? w : w * 2, stacked ? h * 2 : h, false);
  cabinTarget.setSize(w, h);
  uniforms.frame.value?.dispose();
  uniforms.frame.value = new T.FramebufferTexture(w, h);
  uniforms.sensorImage.value?.dispose();
  uniforms.sensorImage.value = new T.FramebufferTexture(w, h);
};
new ResizeObserver(onresize).observe(view);
onresize();

let yaw, orbit, tilt, zoom, pitch;
function center() {
  orbit = -0.32;
  tilt = 0.36;
  zoom = 1;
  look = 0;
  pitch = -0.19;
}
function heading(angle) {
  yaw = angle;
  el("bearing").textContent =
    String((Math.round(T.MathUtils.radToDeg(yaw)) + 360) % 360).padStart(
      3,
      "0",
    ) + "°";
  center();
}
function locate() {
  const [x, y, z, degrees] = city.starts[site.value];
  pos.set(x, y, z);
  heading(rad(degrees));
  feeds.locate(city.starts[site.value], site.selectedIndex);
  el("alt").value = (y - city.height(x, z)).toFixed(1);
}
function conditions() {
  const vis = { 晴: 6000, 雨: 2400, 雪: 1800, 雾: 900 }[sky.value];
  climate(sky.value, vis, +hour.value);
  el("conditions").textContent =
    sky.value +
    "  " +
    hour.selectedOptions[0].text +
    "  能见度 " +
    vis.toLocaleString("zh-CN") +
    " m";
  uniforms.exposure.value = Math.max(0, (sun.intensity - 0.035) / 3.65);
  el("elevation").value =
    uniforms.exposure.value > 0
      ? T.MathUtils.radToDeg(Math.asin(lighting.direction.y)).toFixed(1) + "°"
      : "夜间";
  el("face").disabled = uniforms.exposure.value === 0;
}
el("face").onclick = () =>
  heading(Math.atan2(lighting.direction.x, -lighting.direction.z));
site.onchange = locate;
sky.onchange = hour.onchange = conditions;
function changeView() {
  const pilot = perspective.value === "pilot";
  uniforms.inCabin.value = pilot;
  el("optics").hidden = !pilot;
  el("hint").textContent = pilot
    ? "拖动转头 · 双击回正 ｜ 视线中心按绿光估算，材料、眩光与高度均未标定。"
    : "拖动环绕 · 滚轮缩放 ｜ 舱外不应用舱窗模型。";
  feeds.sync();
  camera.fov = pilot ? (training?.template.fov ?? 66) : 60;
  if (training)
    camera.near = pilot ? 0.6 : Math.min(0.6, training.template.span / 50);
  camera.updateProjectionMatrix();
  center();
}
perspective.onchange = changeView;
const sliders = [...document.querySelectorAll('input[type="range"][id]')];
function effects() {
  uniforms.glazed.value = glass.value !== "off";
  uniforms.coefficients.value = tables[glass.value] || tables.clear;
  el("glare").disabled = !uniforms.glazed.value;
  for (const input of sliders) {
    uniforms[input.id].value = input.valueAsNumber / 100;
    input.previousElementSibling.value = input.value + "%";
  }
}
glass.onchange = effects;
for (const input of sliders) input.oninput = effects;
el("clear").onclick = () => {
  for (const input of sliders) input.value = input.id === "gain" ? 100 : 0;
  glass.value = "off";
  effects();
};
function reset() {
  site.selectedIndex =
    sky.selectedIndex =
    hour.selectedIndex =
    glass.selectedIndex =
    perspective.selectedIndex =
      0;
  for (const input of sliders) input.value = input.defaultValue;
  feeds.settings();
  feeds.resetFaults(true);
  feeds.restart();
  locate();
  conditions();
  changeView();
  effects();
}
el("reset").onclick = reset;
view.ondblclick = center;
view.onpointerdown = (e) => view.setPointerCapture(e.pointerId);
view.onpointermove = (e) => {
  if (!view.hasPointerCapture(e.pointerId)) return;
  if (uniforms.inCabin.value) {
    look = clamp(look + e.movementX * 0.003, -rad(65), rad(65));
    pitch = clamp(pitch - e.movementY * 0.002, -rad(34), rad(18));
  } else {
    orbit -= e.movementX * 0.006;
    tilt = clamp(tilt + e.movementY * 0.004, 0.04, 1.25);
  }
};
view.onwheel = (e) => {
  if (uniforms.inCabin.value) return;
  e.preventDefault();
  zoom = clamp(zoom * Math.exp(e.deltaY * 0.001), 0.75, 2);
};
const rotation = new T.Matrix4(),
  centerRay = new T.Vector3(),
  inverseEye = new T.Quaternion();
let readoutKey;
function updateOptics() {
  uniforms.toCabin.value.setFromMatrix4(
    rotation.makeRotationFromQuaternion(head),
  );
  uniforms.sunEye.value
    .copy(lighting.direction)
    .applyQuaternion(inverseEye.copy(camera.quaternion).invert());
  const slope = Math.tan(rad(camera.fov / 2));
  uniforms.halfFov.value.set(camera.aspect * slope, slope);
  const c = clamp(
    incidence(centerRay.set(0, 0, -1).applyQuaternion(head)),
    0,
    1,
  );
  const key = glass.value + "/" + c;
  if (key === readoutKey) return;
  readoutKey = key;
  const response = panes[glass.value] && slab(c, panes[glass.value]);
  el("incidence").value = T.MathUtils.radToDeg(Math.acos(c)).toFixed(1) + "°";
  el("reflectance").value = response
    ? (response.reflect[1] * 100).toFixed(1) + "%"
    : "—";
  el("transmission").value = response
    ? (response.transmit[1] * 100).toFixed(1) + "%"
    : "—";
}
const originPixel = new T.Vector2();
let last = 0;
function animate(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const pilot = uniforms.inCabin.value;
  aircraft.update(pos, yaw, 0, 0, dt, !pilot, 1, !training, false);
  training?.update(dt);
  if (pilot) {
    head.setFromEuler(new T.Euler(pitch, -look, 0, "YXZ"));
    camera.rotation.set(0, -yaw, 0, "YXZ");
    camera.position
      .fromArray(training?.template.eye ?? [0, 0.52, -1.5])
      .applyQuaternion(camera.quaternion)
      .add(pos);
    camera.quaternion.multiply(head);
    updateOptics();
  } else {
    camera.position
      .setFromSphericalCoords(
        zoom *
          (training
            ? training.template.span * Math.max(1.45, 1.36 / camera.aspect)
            : Math.max(16, 25 / camera.aspect)),
        Math.PI / 2 - tilt,
        orbit - yaw,
      )
      .add(pos);
    camera.rotation.set(
      -tilt + (training ? 0.035 : 0.13),
      orbit - yaw,
      0,
      "YXZ",
    );
  }
  renderer.setViewport(0, 0, w, h);
  render(dt);
  renderer.copyFramebufferToTexture(originPixel, uniforms.frame.value);
  uniforms.deviceMode.value = 0;
  feeds.capture(now, dt);

  if (pilot) {
    renderer.setRenderTarget(cabinTarget);
    renderer.setClearColor(0, 0);
    renderer.clear();
    cabin.renderCabin(head, activeSwitches(), null, true);
    renderer.setRenderTarget(null);
  }
  uniforms.tick.value = (uniforms.tick.value + 1) % 4096;
  renderer.autoClear = false;
  for (const right of [false, true]) {
    uniforms.simulate.value = right;
    renderer.setViewport(
      !stacked && right ? w : 0,
      stacked && !right ? h : 0,
      w,
      h,
    );
    renderer.render(quad, screenCamera);
  }
  renderer.autoClear = true;
  el("state").hidden = !!aircraft.exterior.eve;
  requestAnimationFrame(animate);
}
Promise.all([
  city.load("../01-scene/assets/shenzhen.js"),
  aircraft.exterior.ready,
])
  .then(() => {
    if (!training && !payload && location.hash.includes("04-trials"))
      throw Error("改装验证失败，请在装配页重新导入");
    reset();
    if (parent !== window) parent.postMessage({ type: "previewReady" }, "*");
    requestAnimationFrame(animate);
  })
  .catch((error) => {
    console.error(error);
    notice("加载失败，请检查 01-scene 离线资源和浏览器版本");
  });
