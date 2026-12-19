const el = (id) => document.getElementById(id);
const pos = new T.Vector3(),
  velocity = new T.Vector3();
function notice(text) {
  el("state").textContent = text;
}
const aircraft = buildAircraft();
const view = document.querySelector("main");
el("left").append(renderer.domElement);

// Sample the completed frame directly, before the browser discards its back buffer.
const sensor = new T.WebGLRenderer();
el("right").append(sensor.domElement);
const source = new T.CanvasTexture(renderer.domElement);
source.generateMipmaps = false;
source.minFilter = T.NearestFilter;
source.magFilter = T.NearestFilter;
const uniforms = {
  frame: { value: source },
  gain: { value: 1 },
  noise: { value: 0 },
  fog: { value: 0 },
  tick: { value: 0 },
};
const quad = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 st;
 void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 st;
 uniform sampler2D frame;
 uniform float gain,noise,fog,tick;
 void main(){
   vec3 color=texture2D(frame,st).rgb*gain;
   color=mix(color,vec3(.84,.9,.95),fog);
   vec3 p=fract(vec3(gl_FragCoord.xy,tick)*.1031);
   p+=dot(p,p.yzx+33.33);
   float grain=fract((p.x+p.y)*p.z)-.5;
   gl_FragColor=vec4(color+grain*noise*.65,1.);
 }`,
  }),
);
const screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
screenCamera.position.z = 1;
onresize = () => {
  const { clientWidth: w, clientHeight: h } = el("left");
  resizeScene(w, h);
  sensor.setSize(w, h);
};
new ResizeObserver(onresize).observe(el("left"));
onresize();

const site = el("site"),
  sky = el("sky"),
  hour = el("hour");
for (const key of ["air", "futian", "luohu", "park", "bayview"])
  site.add(new Option(city.starts[key][4], key));
let yaw, orbit, tilt, zoom;
function locate() {
  const [x, y, z, degrees] = city.starts[site.value];
  pos.set(x, y, z);
  yaw = T.MathUtils.degToRad(degrees);
  orbit = -0.32;
  tilt = 0.36;
  zoom = 1;
  el("alt").value = (y - city.height(x, z)).toFixed(1);
}
function conditions() {
  climate(
    sky.value,
    { 晴: 6000, 雨: 2400, 雪: 1800, 雾: 900 }[sky.value],
    +hour.value,
  );
}
site.onchange = locate;
sky.onchange = hour.onchange = conditions;
const sliders = [...document.querySelectorAll("input")];
function effects() {
  for (const input of sliders) {
    uniforms[input.id].value = input.valueAsNumber / 100;
    input.previousElementSibling.value = input.value + "%";
  }
}
for (const input of sliders) input.oninput = effects;
el("clear").onclick = () => {
  for (const input of sliders) input.value = input.id === "gain" ? 100 : 0;
  effects();
};
function reset() {
  site.selectedIndex = sky.selectedIndex = hour.selectedIndex = 0;
  for (const input of sliders) input.value = input.defaultValue;
  locate();
  conditions();
  effects();
}
el("reset").onclick = reset;
view.onpointerdown = (e) => view.setPointerCapture(e.pointerId);
view.onpointermove = (e) => {
  if (!view.hasPointerCapture(e.pointerId)) return;
  orbit -= e.movementX * 0.006;
  tilt = T.MathUtils.clamp(tilt + e.movementY * 0.004, 0.04, 1.25);
};
view.onwheel = (e) => {
  e.preventDefault();
  zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.75, 2);
};
let last = 0;
function animate(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  aircraft.update(pos, yaw, 0, 0, dt, true, 1, true, false);
  camera.position
    .setFromSphericalCoords(
      zoom * Math.max(16, 25 / camera.aspect),
      Math.PI / 2 - tilt,
      orbit - yaw,
    )
    .add(pos);
  camera.rotation.set(-tilt + 0.13, orbit - yaw, 0, "YXZ");
  render(dt);
  source.needsUpdate = true;
  uniforms.tick.value = (uniforms.tick.value + 1) % 4096;
  sensor.render(quad, screenCamera);
  el("state").hidden = !!aircraft.exterior.eve;
  requestAnimationFrame(animate);
}
Promise.all([
  city.load("../01-scene/assets/shenzhen.js"),
  aircraft.exterior.ready,
])
  .then(() => {
    reset();
    requestAnimationFrame(animate);
  })
  .catch((error) => {
    console.error(error);
    notice("加载失败，请检查 01-scene 离线资源和浏览器版本");
  });
