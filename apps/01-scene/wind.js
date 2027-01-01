// Meteorological bearings point into the wind. World X is east, Z is south.
function createWind() {
  const calm = {
    direction: 270,
    speed: 0,
    gust: 0,
    fog: 0,
    drag: 8,
    assist: 50,
  };
  const profiles = {
    west: { direction: 270, speed: 4, gust: 2 },
    north: { direction: 0, speed: 6, gust: 3 },
    diagonal: { direction: 135, speed: 8, gust: 4 },
  };
  const w = { ...calm, t: 0, x: 0, z: 0, instant: 0 };
  const fields = ["direction", "speed", "gust", "fog", "drag", "assist"];
  const name = (a) =>
    ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][
      Math.round(a / 45) % 8
    ];
  function snapshot() {
    return Object.fromEntries([...fields, "t"].map((k) => [k, w[k]]));
  }
  function roundConfig(subject, kind) {
    const cfg = { ...snapshot(), t: 0 };
    // A verified design allows one-degree input. Course controls use 5° bearings.
    if (flightDeck.retrofit) cfg.direction = Math.round(cfg.direction / 5) * 5 % 360;
    if (subject !== "wind") return { ...cfg, speed: 0, gust: 0, assist: 0 };
    const p = profiles[$("profile").value];
    Object.assign(cfg, p);
    cfg.assist = kind === "exam" ? 0 : +$("support").value;
    return cfg;
  }
  function tick(dt) {
    w.t += dt;
    const a = rad(w.direction);
    // Two repeatable gust cycles, with a slowly varying phase across the city.
    const phase = (pos.x - pads[0].x) * 0.002 + (pos.z - pads[0].z) * 0.001;
    const gust =
      0.68 * Math.sin(1.1 * w.t + phase) + 0.32 * Math.sin(2.34 * w.t - phase);
    w.instant = Math.max(0, w.speed + w.gust * gust);
    w.x = -Math.sin(a) * w.instant;
    w.z = Math.cos(a) * w.instant;
  }
  function set(cfg = calm) {
    Object.assign(w, { t: 0 }, cfg);
    tick(0);
    for (const k of fields) $("wind-" + k).value = w[k];
    $("windFrom").textContent = name(w.direction) + "风 " + w.direction + "°";
    $("windRate").textContent = w.speed + " m/s";
    $("windPulse").textContent = "±" + w.gust + " m/s";
    $("fogLoss").textContent = w.fog + "%";
    $("rainLoss").textContent = w.drag + "%";
    $("assistance").textContent = w.assist + "%";
    paintTracks();
  }
  function apply(v, training = false, dt = 0) {
    const fit = !training && !flightDeck.lesson && flightDeck.retrofit;
    if (!training && (gear === 2 || !["manual", "H"].includes(mode))) {
      if (fit) fit.drift.setScalar(0);
      return;
    }
    const rain = weather === "雨" ? 1 - w.drag / 100 : 1;
    if (fit && gear === 0) {
      // Wind vector in world axes, a = 0.5 ρ Cd A |u| u / m.
      // First-order residual drift with a 2 s time constant. Integrate only once.
      const gain = 2 * fit.template.dragPerMass * w.instant *
        (mode === "H" ? 1 - w.assist / 100 : 1);
      const k = -Math.expm1(-dt / 2);
      for (const axis of ["x", "z"]) {
        fit.drift[axis] += (gain * w[axis] - fit.drift[axis]) * k;
        v[axis] = rain * v[axis] + fit.drift[axis];
      }
      return;
    }
    if (fit) fit.drift.setScalar(0);
    // The controller damps most of the crosswind. Assistance cancels the residual drift.
    const residual =
      0.16 * (1 - (training || mode === "H" ? w.assist / 100 : 0));
    v.x = v.x * rain + w.x * residual;
    v.z = v.z * rain + w.z * residual;
  }
  function draw() {
    const active = w.speed + w.gust > 0;
    const box = $("windBadge");
    box.hidden = !active || !!flightDeck.lesson || !!flightDeck.alarm;
    if (!box.hidden) {
      $("windNeedle").style.transform =
        "rotate(" + (180 + w.direction) + "deg)";
      $("windLive").textContent =
        name(w.direction) + "风 " + w.instant.toFixed(1) + " m/s";
      $("windHelp").textContent =
        gear === 2
          ? "巡图免风"
          : mode === "H"
            ? "辅助 " + w.assist + "%"
            : mode === "manual"
              ? "手动"
              : "自动补偿";
    }
    for (const parts of windSocks) {
      const a = rad(w.direction);
      for (const [i, m] of parts.entries()) {
        const tilt =
          0.12 +
          1.32 * Math.exp(-w.instant * 0.48) +
          0.05 * Math.sin(5 * w.t + i * 0.8);
        const d = 0.81 * i;
        m.position
          .set(
            -Math.sin(a) * Math.cos(tilt) * d,
            -Math.sin(tilt) * d,
            Math.cos(a) * Math.cos(tilt) * d,
          )
          .add(m.userData.pole);
        m.quaternion.setFromUnitVectors(
          up,
          m.userData.axis
            .set(
              -Math.sin(a) * Math.cos(tilt),
              -Math.sin(tilt),
              Math.cos(a) * Math.cos(tilt),
            )
            .negate(),
        );
      }
    }
  }
  for (const k of fields)
    $("wind-" + k).oninput = (e) => {
      set({ ...snapshot(), [k]: Number(e.target.value) });
      if (k === "fog") preview();
    };
  $("calm").onclick = () => set({ ...snapshot(), speed: 0, gust: 0 });
  $("breeze").onclick = () => set({ ...snapshot(), ...profiles.west });
  return Object.assign(w, {
    set,
    snapshot,
    tick,
    draw,
    apply,
    roundConfig,
    name,
  });
}
