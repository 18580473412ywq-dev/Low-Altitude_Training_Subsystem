// Shared range / direct-entry controls. A drag counts as one change.
function numericControl(parent, key, title, unit, read, change, hint) {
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
  let continuing = false;
  slider.oninput = () => {
    change(slider.valueAsNumber, continuing);
    continuing = true;
    if (hint) hint.textContent = entry.title;
  };
  slider.onchange = slider.onblur = () => {
    continuing = false;
  };
  entry.onchange = () => {
    const value = entry.valueAsNumber;
    if (Number.isFinite(value) && value !== read()) change(value, false);
    entry.value = read();
  };
  entry.onfocus = () => entry.select();
  entry.onkeydown = (e) => {
    if (e.key === "Escape") entry.value = read();
    if (e.key === "Escape" || e.key === "Enter") entry.blur();
  };
  entry.onblur = () => (entry.value = read());
  if (hint) {
    row.onfocusin = row.onmouseenter = () => (hint.textContent = entry.title);
    row.onfocusout = row.onmouseleave = () => (hint.textContent = hint.dataset.text);
  }
  parent.append(row);
  return (value, min, max, step) => {
    entry.title = slider.title = title + " " + min + " – " + max + " " + unit;
    for (const el of [slider, entry]) Object.assign(el, { min, max, step, value });
    slider.style.setProperty("--fill", (100 * (value - min)) / (max - min) + "%");
  };
}

function createEditor(viewer) {
  const $ = (id) => document.getElementById(id);
  const overview = document.querySelector(".profile article");
  let number, scope;
  const history = [];
  function remember() {
    history.push({ number, scope, items: targets().map((u) => [u.number, { ...u.settings }]) });
    if (history.length > 24) history.shift();
  }
  $("undo").onclick = () => {
    const last = history.pop();
    if (!last) return;
    for (const [n, settings] of last.items) {
      const u = units()[n - 1];
      const angle = u.angle;
      installBlades(u, settings);
      u.angle = angle;
      u.node.quaternion.setFromAxisAngle(u.axis, u.sign * angle);
    }
    scope = last.scope;
    open(last.number);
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
    $("currentUnit").textContent = (r.kind === "tail" ? "尾推桨 " : "升力桨 ") + pad(number);
    for (const button of $("tree").querySelectorAll("button")) {
      const u = units()[Number(button.dataset.unit) - 1];
      const dirty = u.settings.style || u.settings.rpm !== u.defaults.rpm;
      button.classList.toggle("changed", !!dirty);
      button.classList.toggle("paired", group.includes(u));
      button.setAttribute("aria-pressed", u === r);
      button.title =
        (u.kind === "tail" ? "尾推" : "升力") +
        u.number +
        " · " +
        (u.settings.style ? bladeStyles[u.settings.style][0] : "原厂") +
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
    status.dataset.text = s.style ? "教学桨 · " + s.count + " 叶" : "原厂 · 换桨预设";
    status.textContent = status.dataset.text;
    $("undo").disabled = !history.length;
    for (const b of $("shapes").children)
      b.setAttribute("aria-pressed", s.style === b.dataset.shape);
    for (const [key, [name, unit, min, max, step]] of Object.entries(fieldsFor(r))) {
      inputs.get(key)(s[key], min, max, step);
    }
    $("factory").textContent =
      "恢复" + (scope === "all" ? "全机" : scope === "pair" ? "两组" : "本组") + "原厂";
    $("editNote").textContent =
      (scope === "all" && units().length === 9
        ? "升力、尾推按各自基准同比调节。"
        : "仅同步所调项，改几何即换桨。") + "新桨与转速为示意，换机清空。";
    viewer.highlight(r);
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
        const settings = { ...u.settings, style: u.settings.style || "straight" };
        if (key === "style") {
          settings.style = value;
          settings.width = bounded(u, "width", u.profile.width * bladeStyles[value][1]);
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
  $("viewport").addEventListener("unitpick", (e) => open(e.detail));
  $("near").onclick = () => viewer.closeUp(active());
  $("factory").onclick = () => {
    remember();
    if (scope === "all") viewer.spin(false);
    for (const u of targets()) installBlades(u, { ...u.defaults });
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
        ),
      );
    }
    close();
  }
  return {
    reset,
    close,
    tail() {
      scope = "one";
      open(9);
      viewer.closeUp(active());
    },
  };
}
