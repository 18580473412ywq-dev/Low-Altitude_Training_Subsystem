// One short voice at a time. Optional host takes over both cues and cancellation.
function sensorSound(persist = true) {
  const volume = document.getElementById("volume"),
    mute = document.getElementById("mute");
  let muted = false,
    ctx,
    bus,
    voice,
    host,
    last = "",
    when = 0;
  const patterns = {
    fit: [540, 740, 0.12],
    mode: [650, 1040, 0.19],
    alert: [980, 460, 0.47],
    ping: [1450, 1120, 0.24],
  };
  function stop() {
    if (voice) {
      voice.stop();
      voice.disconnect();
      voice = null;
    }
    host?.({ type: "stop" });
    last = "";
  }
  function play(kind) {
    if (
      !Object.hasOwn(patterns, kind) ||
      muted ||
      !+volume.value ||
      document.hidden
    )
      return;
    const now = performance.now();
    if (last === kind && now - when < 170) return;
    stop();
    last = kind;
    when = now;
    if (host)
      return host({ type: Lab.events[kind], level: +volume.value / 100 });
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      bus = ctx.createGain();
      bus.gain.value = +volume.value / 100;
      bus.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    const [start, end, duration] = patterns[kind],
      t = ctx.currentTime;
    const osc = ctx.createOscillator(),
      env = ctx.createGain();
    osc.type = kind === "alert" ? "triangle" : "sine";
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + duration * 0.78);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.22, t + 0.009);
    if (kind === "alert") {
      env.gain.linearRampToValueAtTime(0.001, t + 0.18);
      env.gain.linearRampToValueAtTime(0.22, t + 0.21);
    }
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(env).connect(bus);
    voice = osc;
    osc.onended = () => {
      env.disconnect();
      osc.disconnect();
      if (voice === osc) voice = null;
    };
    osc.start();
    osc.stop(t + duration);
  }
  function store() {
    if (!persist) return;
    try {
      localStorage.setItem(
        "sensors.audio.1",
        JSON.stringify({ muted, volume: volume.value }),
      );
    } catch {}
  }
  try {
    const prefs = JSON.parse(localStorage.getItem("sensors.audio.1"));
    if (prefs) {
      muted = prefs.muted === true;
      volume.value = prefs.volume;
    }
  } catch {}
  function mix() {
    mute.setAttribute("aria-pressed", muted);
    mute.textContent = muted ? "取消静音" : "静音";
    if (muted || !+volume.value) stop();
    if (bus)
      bus.gain.setTargetAtTime(
        muted ? 0 : +volume.value / 100,
        ctx.currentTime,
        0.01,
      );
    volume.title = volume.value + "%";
    document.getElementById("level").textContent = volume.title;
    store();
  }
  mute.onclick = () => {
    muted = !muted;
    mix();
  };
  volume.oninput = mix;
  mix();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  addEventListener("pagehide", stop);
  return {
    play,
    stop,
    setHost(fn) {
      stop();
      host = fn;
    },
    get output() {
      return bus;
    },
    get voice() {
      return voice;
    },
    get context() {
      return ctx;
    },
    get muted() {
      return muted;
    },
  };
}
