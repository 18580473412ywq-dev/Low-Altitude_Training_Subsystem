// Shared range / direct-entry controls. A drag counts as one change.
function numericControl(parent, key, title, unit, read, change, hint, rollback, mixed) {
  const row = document.createElement("div");
  row.className = "field";
  row.innerHTML =
    '<label for="' +
    key +
    '">' +
    title +
    '</label><input type="range" aria-label="' +
    title +
    '滑块"><input type="number" id="' +
    key +
    '"><span>' +
    unit +
    "</span>";
  const [slider, entry] = row.querySelectorAll("input");
  let moving = false,
    editing = false,
    dirty = false;
  function warn(invalid) {
    entry.setAttribute("aria-invalid", invalid);
    if (hint) {
      hint.classList.toggle("invalid", invalid);
      hint.textContent = invalid
        ? "范围 " + entry.min + " – " + entry.max + " " + unit
        : entry.title;
    }
  }
  function apply(value) {
    if (value === read() && !mixed?.()) return;
    change(value, moving);
    moving = true;
  }
  slider.oninput = () => {
    apply(slider.valueAsNumber);
    if (hint) hint.textContent = entry.title;
  };
  slider.onchange = slider.onblur = () => {
    moving = false;
  };
  entry.onfocus = () => {
    editing = true;
    dirty = moving = false;
    entry.select();
  };
  entry.oninput = () => {
    dirty = true;
    const value = entry.valueAsNumber;
    const valid = Number.isFinite(value) && entry.validity.valid;
    if (valid) apply(value);
    warn(!valid);
  };
  function cancel() {
    if (moving) rollback();
    dirty = moving = false;
    entry.value = read();
  }
  entry.onkeydown = slider.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
      e.target.blur();
    }
    if (e.key === "Enter") e.target.blur();
  };
  entry.onblur = () => {
    if (dirty) {
      const value = entry.valueAsNumber;
      if (Number.isFinite(value) && entry.validity.valid) apply(value);
      else cancel();
    }
    dirty = moving = editing = false;
    entry.value = read();
    warn(false);
    if (hint) hint.textContent = hint.dataset.text;
  };
  if (hint) {
    row.onfocusin = row.onmouseenter = () => {
      if (!editing) hint.textContent = entry.title;
    };
    row.onfocusout = row.onmouseleave = () => {
      if (!editing) hint.textContent = hint.dataset.text;
    };
  }
  parent.append(row);
  return (value, min, max, step) => {
    entry.title = slider.title = title + " " + min + " – " + max + " " + unit;
    Object.assign(slider, { min, max, step, value });
    if (!editing) Object.assign(entry, { min, max, step, value });
    slider.style.setProperty("--fill", (100 * (value - min)) / (max - min) + "%");
  };
}

// Show a physical slice of the selected mesh, independent of its spin phase.
function sectionReadout(r) {
  const s = r.settings,
    micro = r.kind === "micro";
  const mm = (x) => x.toFixed(micro ? 2 : 0);
  const $ = (id) => document.getElementById(id);
  $("diamRead").textContent = "扫掠 Ø " + mm(r.sweep * 1000) + " mm";
  const d = (r.sweep - r.stock.sweep) * 1000;
  $("deltaRead").textContent =
    Math.abs(d) < 0.005 ? "原径" : (d > 0 ? "+" : "−") + mm(Math.abs(d)) + " mm";
  const { axis, radial } = r,
    g = r.node.geometry;
  const pos = g.attributes.position,
    idx = g.index.array;
  const V = THREE.Vector3,
    t = new V().crossVectors(axis, radial).multiplyScalar(r.sign);
  const a = new V(),
    b = new V(),
    lines = [],
    points = [];
  const section = (p) => [p.dot(t) * 1000, p.dot(axis) * 1000];
  if (s.style) {
    // The 31st ring is at 75% of the length from neck to tip.
    const start = (30 + (micro ? 7 : 0)) * 24;
    for (let j = 0; j < 24; j++) points.push(section(a.fromBufferAttribute(pos, start + j)));
    points.forEach((p, i) => lines.push([p, points[(i + 1) % 24]]));
  } else {
    const plane = (0.75 * s.diameter) / 2000;
    for (let i = 0; i < (g.userData.first || idx.length); i += 3) {
      const edge = [];
      for (let k = 0; k < 3; k++) {
        a.fromBufferAttribute(pos, idx[i + k]);
        b.fromBufferAttribute(pos, idx[i + ((k + 1) % 3)]);
        const da = a.dot(radial) - plane,
          db = b.dot(radial) - plane;
        if ((da <= 0 && db > 0) || (db <= 0 && da > 0))
          edge.push(section(a.lerp(b, da / (da - db))));
      }
      if (edge.length === 2) {
        lines.push(edge);
        points.push(...edge);
      }
    }
  }
  if (!points.length) return;
  const ends = s.style ? [points[0], points[12]] : points;
  const first = ends.reduce((p, q) => (p[0] < q[0] ? p : q)),
    last = ends.reduce((p, q) => (p[0] > q[0] ? p : q));
  const width = Math.hypot(first[0] - last[0], first[1] - last[1]);
  const cx = (first[0] + last[0]) / 2,
    cy = (first[1] + last[1]) / 2;
  const scale = 68 / Math.max(width, r.defaults.width);
  const xy = ([x, y]) =>
    (39 + (x - cx) * scale).toFixed(2) + " " + (14 - (y - cy) * scale).toFixed(2);
  $("sectionLine").setAttribute("d", lines.map(([p, q]) => "M" + xy(p) + "L" + xy(q)).join(""));
  $("chordLine").setAttribute("d", "M" + xy(first) + "L" + xy(last));
  $("sectionRead").textContent = mm(width) + " mm · " + s.pitch + "°";
}

function createEditor(viewer) {
  const $ = (id) => document.getElementById(id);
  const overview = document.querySelector(".profile article");
  let number, scope;
  const history = [];
  function remember(group = targets()) {
    history.push({ number, scope, items: group.map((u) => [u.number, { ...u.settings }]) });
    if (history.length > 24) history.shift();
  }
  function restore() {
    const last = history.pop();
    if (!last) return;
    for (const [n, settings] of last.items) {
      const u = units()[n - 1];
      installBlades(u, settings);
    }
    scope = last.scope;
    number = last.number;
  }
  $("undo").onclick = () => {
    restore();
    open(number);
  };
  const units = () => viewer.model.rotors;
  const active = () => units()[number - 1];
  function targets() {
    const r = active();
    if (scope === "all") return units();
    if (scope === "pair" && r.mirror) return [r, units()[r.mirror - 1]];
    return [r];
  }
  const inputs = new Map();
  const pad = (n) => String(n).padStart(2, "0");
  function refresh() {
    const r = active(),
      s = r.settings;
    const group = targets();
    $("currentUnit").textContent =
      (r.kind === "tail" ? "尾推桨 " : "升力桨 ") +
      pad(number) +
      (r.motor ? " · M" + r.motor + " " + (r.sign > 0 ? "↺" : "↻") : "");
    for (const button of $("tree").querySelectorAll("button")) {
      const u = units()[Number(button.dataset.unit) - 1];
      const dirty = u.node.geometry !== u.stock.geometry || u.settings.rpm !== u.defaults.rpm;
      button.classList.toggle("changed", !!dirty);
      button.classList.toggle("paired", group.includes(u));
      button.setAttribute("aria-pressed", u === r);
      button.title =
        (u.kind === "tail" ? "尾推" : "升力") +
        u.number +
        " · " +
        (u.settings.style
          ? bladeStyles[u.settings.style][0]
          : u.node.geometry === u.stock.geometry
            ? "原厂"
            : "原型调节") +
        " · " +
        u.settings.rpm +
        " rpm";
    }
    for (const b of $("scope").children) {
      b.disabled = b.dataset.scope === "pair" && !r.mirror;
      b.setAttribute("aria-pressed", scope === b.dataset.scope);
    }
    $("targets").textContent =
      scope === "all"
        ? units().length === 9
          ? "8 升力 + 1 尾推"
          : "全部 4 组"
        : group.map((u) => pad(u.number)).join(" ↔ ");
    const status = $("installed");
    status.dataset.text = s.style
      ? "教学桨 · " + s.count + " 叶"
      : r.node.geometry === r.stock.geometry
        ? "原厂桨"
        : "原型调节";
    status.textContent = status.dataset.text;
    $("undo").disabled = !history.length;
    for (const b of $("shapes").children)
      b.setAttribute("aria-pressed", s.style === b.dataset.shape);
    for (const [key, [name, unit, min, max, step]] of Object.entries(fieldsFor(r))) {
      inputs.get(key)(s[key], min, max, step);
    }
    $("factory").textContent =
      "恢复" + (scope === "all" ? "全机" : scope === "pair" ? "两组" : "本组") + "原厂";
    $("diameter").labels[0].textContent = !s.style && r.kind !== "micro" ? "标称径" : "直径";
    $("editNote").textContent =
      (scope === "all" && units().length === 9 ? "升力与尾推按基准换算。" : "") +
      (s.style
        ? "叶宽为参考值，角度取叶身 75%。"
        : r.motor
          ? "以参考叶 75% 半径为准，调叶宽或角度时逐叶校准。"
          : "叶宽与角度取半径 75% 处。") +
      "转速仅示意。";
    sectionReadout(r);
    viewer.highlight(r, group);
    window.labState?.sync();
  }
  function update(key, value, continuing = false) {
    if (!continuing) remember();
    const r = active();
    if (key === "rpm") {
      for (const u of targets()) u.settings.rpm = bounded(u, key, value);
    } else {
      // Propagate only the field the operator changed. Re-scaling rounded
      // dimensions from a different role on every edit would cause drift.
      for (const u of targets()) {
        const settings = { ...u.settings };
        if (key === "style") {
          settings.style = value;
          settings.width = bounded(u, "width", u.profile.width * bladeStyles[value][1], value);
          settings.pitch = u.settings.style ? u.settings.pitch : 9;
        } else {
          const scale = key === "width" || key === "diameter" ? u.profile[key] / r.profile[key] : 1;
          settings[key] = bounded(u, key, bounded(r, key, value) * scale);
        }
        installBlades(u, settings);
      }
    }
    refresh();
  }
  function open(n) {
    $("assembly").hidden = true;
    $("structure").setAttribute("aria-pressed", false);
    number = n;
    if (scope === "pair" && !active().mirror) scope = "one";
    $("editor").hidden = false;
    overview.hidden = true;
    $("power").setAttribute("aria-pressed", true);
    $("overview").setAttribute("aria-pressed", false);
    refresh();
  }
  function close() {
    $("assembly").hidden = true;
    $("structure").setAttribute("aria-pressed", false);
    $("editor").hidden = true;
    overview.hidden = false;
    $("power").setAttribute("aria-pressed", false);
    $("overview").setAttribute("aria-pressed", true);
    viewer.highlight(null);
  }
  $("power").onclick = () => open(number);
  $("overview").onclick = close;
  $("viewport").addEventListener("unitpick", (e) => {
    if (window.labState?.page === "experiment") window.labState.open("fleet");
    open(e.detail);
  });
  $("near").onclick = () => viewer.closeUp(active());
  $("factory").onclick = () => {
    remember();
    if (scope === "all") viewer.spin(false);
    for (const u of targets()) {
      installBlades(u, { ...u.defaults });
      if (scope === "all") {
        u.angle = 0;
        u.node.quaternion.identity();
      }
    }
    refresh();
  };
  for (const b of $("scope").children)
    b.onclick = () => {
      scope = b.dataset.scope;
      refresh();
    };
  const outlines = {
    straight: "M1 11 9 8 42 8 46 10 42 13 9 13Z",
    wide: "M1 11 Q27 -2 46 6L43 13Q24 20 1 11",
    slim: "M1 11 13 9 46 10 13 12Z",
    swept: "M1 12 Q22 2 46 14L44 17Q27 11 1 14",
  };
  for (const [key, [title]] of Object.entries(bladeStyles)) {
    const button = document.createElement("button");
    button.dataset.shape = key;
    button.innerHTML =
      '<svg viewBox="0 0 48 20" aria-hidden="true"><path d="' + outlines[key] + '"/></svg>' + title;
    button.onclick = () => update("style", key);
    $("shapes").append(button);
  }
  function reset() {
    number = 1;
    history.length = 0;
    scope = "one";
    $("liftUnits").replaceChildren();
    $("tailUnit").replaceChildren();
    for (const u of units()) {
      const b = document.createElement("button");
      b.dataset.unit = u.number;
      b.textContent = u.kind === "tail" ? "09 尾推" : pad(u.number);
      b.onclick = () => open(u.number);
      $(u.kind === "tail" ? "tailUnit" : "liftUnits").append(b);
    }
    $("fields").replaceChildren();
    inputs.clear();
    for (const [key, [title, unit]] of Object.entries(fieldsFor(active()))) {
      inputs.set(
        key,
        numericControl(
          $("fields"),
          key,
          title,
          unit,
          () => active().settings[key],
          (val, moving) => update(key, val, moving),
          $("installed"),
          () => $("undo").onclick(),
        ),
      );
    }
    close();
  }
  return {
    reset,
    close,
    // A collective experiment edit belongs to the same undo stack as unit edits.
    remember,
    restore,
    tail() {
      scope = "one";
      open(9);
      viewer.closeUp(active());
    },
  };
}
