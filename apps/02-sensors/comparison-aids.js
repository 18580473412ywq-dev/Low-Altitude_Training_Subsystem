// Compare the same angular patch without rescaling either sensor's output.
function comparisonAids(sides, toggle) {
  let zoom = false,
    focus = [0.5, 0.5],
    current;
  const views = sides.map((s) => {
    const screen = s.canvas.parentElement,
      loupe = screen.querySelector(".loupe");
    const context = loupe.querySelector("canvas").getContext("2d");
    context.imageSmoothingEnabled = false;
    const view = {
      s,
      screen,
      loupe,
      context,
      box: screen.querySelector(".fovBox"),
      reticle: screen.querySelector(".reticle"),
      ratio: 1,
    };
    const point = (e) => {
      if (!zoom) return;
      const rect = screen.getBoundingClientRect();
      focus = [
        (e.clientX - rect.left) / rect.width,
        (e.clientY - rect.top) / rect.height,
      ].map((n) => 0.5 + (n - 0.5) / view.ratio);
      magnify();
    };
    screen.onpointermove = screen.onpointerdown = point;
    return view;
  });
  function magnify() {
    toggle.setAttribute("aria-pressed", zoom);
    for (const { s, screen, loupe, reticle, context, ratio } of views) {
      screen.classList.toggle("inspect", zoom);
      loupe.hidden = reticle.hidden = !zoom;
      if (!zoom) continue;
      const { width: w, height: h } = s.canvas;
      const width = Math.min(w * 0.1, h * 0.12);
      // Clamp in the common (narrowest) view before mapping into each panel.
      const size = [width / w, (width * 0.66) / h];
      const [x, y] = focus.map(
        (v, i) =>
          0.5 +
          ratio * (Math.max(size[i] / 2, Math.min(1 - size[i] / 2, v)) - 0.5),
      );
      const sw = width * ratio,
        sh = sw * 0.66;
      Object.assign(reticle.style, {
        left: 100 * x + "%",
        top: 100 * y + "%",
        width: (100 * sw) / w + "%",
        height: (100 * sh) / h + "%",
      });
      loupe.classList.toggle("left", x > 0.55);
      context.drawImage(
        s.canvas,
        x * w - sw / 2,
        y * h - sh / 2,
        sw,
        sh,
        0,
        0,
        200,
        132,
      );
    }
  }
  toggle.onclick = () => {
    zoom = !zoom;
    focus = [0.5, 0.5];
    magnify();
  };
  function update(kind, imageMode) {
    if (current !== kind) {
      zoom = false;
      current = kind;
      toggle.hidden = !imageMode;
      magnify();
    }
    if (!imageMode) return;
    const spans = sides.map((s) => Math.tan((Lab.fov(s.d) * Math.PI) / 360));
    for (const [i, view] of views.entries()) {
      const { s, box } = view,
        other = sides[1 - i];
      view.ratio = Math.min(...spans) / spans[i];
      box.hidden = view.ratio === 1;
      if (!box.hidden) {
        box.style.width = box.style.height = 100 * view.ratio + "%";
        box.dataset.label = other.id + " 视场";
      }
      const outcomes = (side) =>
        kind === "thermal"
          ? side.reading
          : kind === "laser"
            ? side.reading.hits
            : side.reading.targets;
      for (const tag of s.tags) tag.classList.remove("emphasis");
      for (const t of outcomes(s)) {
        const peer = outcomes(other).find((p) => p.id === t.id);
        const changed =
          !peer ||
          t.resolved !== peer.resolved ||
          t.limit !== peer.limit ||
          (Number.isFinite(t.measured) &&
            t.measured.toFixed(1) !== peer.measured.toFixed(1));
        if (changed) s.tags[t.index].classList.add("emphasis");
      }
    }
    if (zoom) magnify();
  }
  return update;
}

function pixelDistance(a, b) {
  let sum = 0;
  for (let i = 1; i < a.sample.length; i += 4)
    sum += Math.abs(a.sample[i] - b.sample[i]);
  return (sum / (a.sample.length / 4)).toFixed(2);
}

// Keep the live strip to one parameter and one observed consequence.
function benchSummary(kind, sides, parameters, delta) {
  const [a, b] = sides,
    changes = parameters.filter(([, x, y]) => x !== y);
  if (!changes.length) return ["参数一致"];
  const [label, x, y] = changes[0],
    [name, unit = ""] = label.split(" ");
  const variable =
    changes.length > 1 && a.d.fov !== b.d.fov
      ? "视场 " + a.d.fov + "° → " + b.d.fov + "°"
      : changes.length === 1
        ? name + " " + x + " → " + y + (unit ? " " + unit.replace("±", "") : "")
        : changes.length + " 项参数不同";
  const diff = (x, y, n = 2) => delta(x, y, n);
  if (kind === "inertial") {
    return ["累计误差 " + diff(a.reading.error, b.reading.error, 4) + "°"];
  }
  if (kind === "laser" && a.reading.active && b.reading.active) {
    const l = a.reading.active,
      r = b.reading.active;
    if (l.state !== r.state)
      return [variable, "点测 " + l.state + " → " + r.state];
    if (l.state === "命中")
      return [variable, "点测 " + diff(l.measured, r.measured) + " m"];
    return [variable, "点测 " + l.state];
  }
  const hits = (s) =>
    kind === "thermal" ? s.reading : s.reading.targets || s.reading.hits;
  const left = hits(a),
    right = hits(b);
  const added = right.filter((t) => !left.some((p) => p.id === t.id)),
    lost = left.filter((t) => !right.some((p) => p.id === t.id));
  const ids = (ts) => ts.map((t) => t.id).join("、");
  if (added.length || lost.length) {
    const change = [
      added.length ? "B 新增 " + ids(added) : "",
      lost.length ? "B 少检 " + ids(lost) : "",
    ]
      .filter(Boolean)
      .join("，");
    return [variable, change];
  }
  if (kind === "radar") {
    const alarms = (hits) => hits.filter((t) => t.alert);
    const count = alarms(right).length - alarms(left).length;
    if (count) return [variable, "告警 " + (count > 0 ? "+" : "") + count];
    if (a.d.scanHz !== b.d.scanHz)
      return [variable, b.d.scanHz > a.d.scanHz ? "B 扫描更快" : "A 扫描更快"];
  }
  if (kind === "thermal") {
    const changed = right.find(
      (t) => t.limit !== left.find((p) => p.id === t.id).limit,
    );
    if (changed) {
      const prev = left.find((t) => t.id === changed.id);
      return [
        variable,
        changed.id +
          " " +
          (prev.limit || "可测") +
          " → " +
          (changed.limit || "可测"),
      ];
    }
  }
  if (kind === "thermal" || kind === "radar" || kind === "laser") {
    const offsets = right
      .flatMap((t) => {
        const p = left.find((l) => l.id === t.id);
        return t.limit || p.limit
          ? []
          : [{ id: t.id, d: Number(diff(p.measured, t.measured)) }];
      })
      .sort((u, v) => Math.abs(v.d) - Math.abs(u.d));
    if (offsets.length && Math.abs(offsets[0].d) >= 0.005) {
      const same = offsets.every((t) => Math.abs(t.d - offsets[0].d) < 1e-6);
      const prefix = same && offsets.length > 1 ? "各目标" : offsets[0].id;
      return [
        variable,
        prefix +
          " " +
          diff(0, offsets[0].d) +
          (kind === "thermal" ? " °C" : " m"),
      ];
    }
    if (!right.length) return [variable, "均未检出"];
    if (kind === "thermal" && changes.some(([k]) => k.startsWith("目标")))
      return [variable, "温标变化"];
    return [variable, kind === "radar" ? "回波数相同" : "读数相同"];
  }
  if (kind === "rgb") {
    if (Lab.fov(a.d) !== Lab.fov(b.d))
      return [
        variable,
        "视场 " +
          Lab.fov(a.d).toFixed(1) +
          "° → " +
          Lab.fov(b.d).toFixed(1) +
          "°",
      ];
    const detail = left.find(
      (t) => t.resolved !== right.find((u) => u.id === t.id)?.resolved,
    );
    if (detail)
      return [
        variable,
        detail.id + (detail.resolved ? " 仅 A 可辨" : " 仅 B 可辨"),
      ];
    if (a.d.focusM !== b.d.focusM) return [variable, "焦平面改变"];
    if (a.d.resolution !== b.d.resolution) return [variable, "可辨数量相同"];
  }
  if (a.d.fov !== b.d.fov)
    return [variable, (a.d.fov > b.d.fov ? "A" : "B") + " 视野更宽"];
  if (a.d.range !== b.d.range && changes.length === 1)
    return [variable, "检出相同"];
  if (
    kind === "night" &&
    (a.d.noisePct !== b.d.noisePct || a.d.resolution !== b.d.resolution)
  ) {
    if (a.d.resolution !== b.d.resolution)
      return [
        variable,
        (a.reading.width > b.reading.width ? "A" : "B") + " 采样更细",
      ];
    return [
      variable,
      (a.d.noisePct > b.d.noisePct ? "A" : "B") + " 颗粒更明显",
    ];
  }
  if (
    kind === "rgb" &&
    a.d.saturation !== b.d.saturation &&
    changes.length === 1
  )
    return [
      variable,
      (a.d.saturation > b.d.saturation ? "A" : "B") + " 色彩更浓",
    ];
  const change = diff(a.values[3][1], b.values[3][1], 1);
  return [
    variable,
    Number(change) === 0
      ? "绿通道均值相同"
      : (Number(change) > 0 ? "B" : "A") + " 更亮",
  ];
}
