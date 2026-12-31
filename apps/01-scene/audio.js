// Local Web Audio effects. No service, samples, or system volume changes.
function createFlightAudio() {
  const levels = { master: 55, rotor: 60, ambient: 55, signals: 70 };
  let muted = false,
    ctx,
    bus = {},
    engine,
    air,
    rain,
    splashes,
    blade,
    pulse,
    whine;
  let previousSpeed = 0,
    lastAlarm = "",
    nextAlert = 0,
    lastState = "";
  const storageKey = "scene.audio.1";
  try {
    const prefs = JSON.parse(localStorage.getItem(storageKey));
    if (prefs) {
      for (const key of Object.keys(levels))
        if (Number.isFinite(prefs[key]))
          levels[key] = clamp(prefs[key], 0, 100);
      muted = prefs.muted === true;
    }
  } catch {}
  function store() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ ...levels, muted }));
    } catch {}
  }
  const fade = (param, value, delay = 0.055) =>
    param.setTargetAtTime(value, ctx.currentTime, delay);
  function gain(parent, value = 0) {
    const out = ctx.createGain();
    out.gain.value = value;
    out.connect(parent);
    return out;
  }
  function osc(parent, hz, level, shape = "sine") {
    const source = ctx.createOscillator();
    source.type = shape;
    source.frequency.value = hz;
    source.connect(gain(parent, level));
    source.start();
    return source.frequency;
  }
  // Stereo random grain plus short, irregular impacts on the canopy.
  function texture(impact) {
    const buffer = ctx.createBuffer(2, ctx.sampleRate * 5, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const samples = buffer.getChannelData(ch);
      if (!impact) {
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
        continue;
      }
      for (let n = 0; n < 350; n++) {
        const start = Math.floor(
          Math.random() * (samples.length - ctx.sampleRate * 0.05),
        );
        const pitch = 450 + Math.random() * 2100,
          level = 0.12 + Math.random() * 0.42;
        for (let j = 0; j < ctx.sampleRate * 0.045; j++) {
          const t = j / ctx.sampleRate;
          samples[start + j] +=
            level *
            Math.exp(-235 * t) *
            (0.27 * Math.sin(6.283 * pitch * t) + 2.1 * (Math.random() - 0.5));
        }
      }
    }
    return buffer;
  }
  function noise(parent, buffer, hz, rate) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      out = gain(parent);
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    filter.type = "bandpass";
    filter.frequency.value = hz;
    filter.Q.value = 0.72;
    source.connect(filter);
    filter.connect(out);
    source.start();
    return { level: out.gain, hz: filter.frequency };
  }
  function init() {
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 6;
      limiter.connect(ctx.destination);
      bus.master = gain(limiter);
      bus.bed = gain(bus.master, 1);
      bus.rotor = gain(bus.bed);
      bus.ambient = gain(bus.bed);
      bus.signals = gain(bus.master);
      const grain = texture(false);
      engine = gain(bus.rotor);
      const chop = gain(engine, 0.74);
      pulse = osc(chop.gain, 29, 0.24);
      blade = [
        osc(chop, 60, 0.18),
        osc(chop, 61, 0.1),
        osc(chop, 120, 0.065),
        osc(chop, 180, 0.035),
      ];
      whine = osc(engine, 360, 0.031, "triangle");
      const wash = noise(chop, grain, 240, 0.87);
      wash.level.value = 0.59;
      air = noise(bus.ambient, grain, 400, 1.07);
      rain = noise(bus.ambient, grain, 2050, 1);
      splashes = noise(bus.ambient, texture(true), 1700, 0.97);
      mix();
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
  }
  function mix() {
    if (ctx)
      for (const [k, v] of Object.entries(levels))
        fade(
          bus[k].gain,
          k === "master" && (muted || document.hidden) ? 0 : v / 100,
          0.018,
        );
    $("mute").textContent = muted ? "开启声音" : "全部静音";
    $("mute").setAttribute("aria-pressed", String(muted));
    $("audioOpen").classList.toggle("silent", muted || !levels.master);
    $("audioOpen").setAttribute(
      "aria-label",
      muted ? "声音设置，已静音" : "声音设置",
    );
  }
  function ping(
    freq,
    duration,
    level,
    at = 0,
    end = freq,
    shape = "sine",
    hold = 0,
  ) {
    const t = ctx.currentTime + at,
      voice = ctx.createOscillator(),
      v = gain(bus.signals);
    voice.type = shape;
    voice.frequency.setValueAtTime(freq, t);
    voice.frequency.exponentialRampToValueAtTime(end, t + duration);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(level, t + 0.006);
    if (hold) v.gain.linearRampToValueAtTime(level * 0.84, t + hold);
    v.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    voice.connect(v);
    voice.start(t);
    voice.stop(t + duration + 0.01);
    voice.onended = () => v.disconnect();
  }
  function cue(kind) {
    if (!ctx || muted || document.hidden) return;
    if (kind === "alert" && levels.signals) {
      const envelope = bus.bed.gain,
        t = ctx.currentTime;
      envelope.cancelScheduledValues(t);
      envelope.setTargetAtTime(0.39, t, 0.018);
      envelope.setTargetAtTime(1, t + 0.52, 0.17);
    }
    if (kind === "alert") {
      for (const t of [0, 0.17, 0.34])
        ping(1040, 0.14, 0.26, t, 960, "triangle", 0.082);
    } else if (kind === "complete") {
      ping(510, 0.29, 0.2, 0, 590);
      ping(810, 0.43, 0.18, 0.14, 880);
    } else if (kind === "panel") {
      ping(420, 0.135, 0.19, 0, 690);
      ping(820, 0.12, 0.075, 0.035, 620);
    } else if (kind === "switch") {
      ping(310, 0.09, 0.24, 0, 105, "triangle");
      ping(1250, 0.04, 0.055, 0, 580);
    } else ping(610, 0.084, 0.18, 0, 315);
  }
  function update(dt, paused) {
    if (!ctx) return;
    const speed = velocity.length(),
      drive = Math.min(1, Math.log1p(speed / 15) / 2.65);
    const load = dt > 0 ? clamp((speed - previousSpeed) / dt / 14, 0, 1) : 0;
    previousSpeed = speed;
    const base = Math.max(6, 60 * rpm * (1 + drive * 0.32 + load * 0.11));
    fade(pulse, base * 0.49);
    for (let i = 0; i < 4; i++) fade(blade[i], base * [1, 1.018, 2, 3][i]);
    fade(whine, base * (6 + drive * 2.6 + load));
    fade(
      engine.gain,
      paused
        ? 0
        : rpm * (inside ? 0.52 : 0.95) * (1 + drive * 0.35 + load * 0.32),
    );
    fade(air.hz, 240 + drive * 740 + wind.instant * 13);
    fade(
      air.level,
      paused
        ? 0
        : (inside ? 0.54 : 1) *
            Math.min(0.85, speed * 0.008 + wind.instant * 0.022),
    );
    const wet = !paused && weather === "雨";
    fade(rain.level, wet ? (inside ? 0.14 : 0.22) : 0, 0.14);
    fade(splashes.level, wet ? (inside ? 1.05 : 0.6) : 0, 0.14);
    const state = flightDeck.lesson?.completed
      ? flightDeck.lesson.grade === "不合格"
        ? "failed"
        : "complete"
      : !$("result").hidden && $("result").classList.contains("failed")
        ? "failed"
        : "";
    if (state !== lastState && state)
      cue(state === "failed" ? "alert" : "complete");
    lastState = state;
    const alarm =
      (!$("alert").hidden ? "outside" : "") +
      (flightDeck.ack ? "" : flightDeck.alarm);
    if (
      !paused &&
      alarm &&
      (alarm !== lastAlarm || ctx.currentTime >= nextAlert)
    ) {
      cue("alert");
      nextAlert = ctx.currentTime + 4;
    }
    lastAlarm = alarm;
  }
  for (const [k, value] of Object.entries(levels)) {
    const input = $("vol-" + k),
      out = $("level-" + k);
    input.value = value;
    out.value = value + "%";
    input.oninput = () => {
      levels[k] = +input.value;
      out.value = input.value + "%";
      mix();
      store();
    };
    input.onchange = () => cue("click");
  }
  $("mute").onclick = () => {
    muted = !muted;
    mix();
    store();
    if (!muted) cue("panel");
  };
  $("listen").onclick = () => cue("alert");
  mix();
  for (const event of ["pointerdown", "keydown"])
    addEventListener(
      event,
      (e) => {
        if (e.isTrusted && !e.repeat) init();
      },
      true,
    );
  document.addEventListener("visibilitychange", mix);
  document.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("button,select");
      if (
        !e.isTrusted ||
        !b ||
        b.matches(
          "[data-key],#fly,#home,#warning,#mute,#listen,#pause,#resume,#continueDrive,#sensorSelect,#secondSelect",
        )
      )
        return;
      cue(
        b.matches("#academy,#open,#audioOpen,#startPage,#mapOpen,#begin")
          ? "panel"
          : "click",
      );
    },
    true,
  );
  return {
    cue,
    update,
    get context() {
      return ctx;
    },
    get master() {
      return bus.master;
    },
    get pitch() {
      return blade?.[0].value;
    },
    get wet() {
      return rain?.level.value;
    },
    get rotor() {
      return engine?.gain.value;
    },
  };
}
