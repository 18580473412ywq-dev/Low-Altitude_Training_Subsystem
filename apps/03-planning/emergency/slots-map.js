// Diagram of the shared pad within the existing city projection. The two
// segments include entering and clearing H within a single reserved interval.
function createSlotsMap({ marker, xy, place }) {
  const hub = [0, 0];
  const tracks = {
    A: [[-390, 245], hub, [-950, -320]],
    B: [[900, -425], hub, [360, -100]],
    C: [[820, 380], hub, [360, 100]],
  };
  const phases = {
    waiting: ["地面等候", "空中等候"],
    active: ["出场中", "进场中"],
    completed: ["已出场", "已落地"],
    halted: ["未准入", "未准入"],
  };
  const pad = marker("div", "slot-only slot-pad", "H");
  const legend = marker(
    "div",
    "slot-only legend slot-legend",
    '<b></b><span class="sample waiting"></span>待执行<span class="sample preview"></span>选中<span class="sample"></span>占用',
  );
  const pins = {};
  for (const id of Object.keys(tracks)) {
    const button = marker(
      "button",
      "slot-only pin slot-pin",
      `<small></small><b>${id}</b><span></span>`,
    );
    button.dataset.id = id;
    button.setAttribute("aria-label", `选择 ${id} 机`);
    button.onclick = () => selectUnit(id);
    button.hidden = true;
    pins[id] = button;
  }

  // Interpolate from actual admission, never the editable queue forecast.
  function position(r, time) {
    const [from, via, to] = tracks[r.id];
    if (r.entered === null) return from;
    if (r.released !== null) return to;
    const progress = (time - r.entered) / r.duration;
    const split = r.id === "A" ? 0.3 : 0.7;
    return progress < split
      ? mission.interpolate(from, via, progress / split)
      : mission.interpolate(via, to, (progress - split) / (1 - split));
  }

  return (s, selection, line, paths) => {
    const rows = slots.plan(s);
    const active = rows.find((r) => r.entered !== null && r.released === null);
    place(pad, hub);
    pad.classList.toggle("slot-busy", !!active);
    const status = active
      ? `H　${active.id} 占用中，${Math.ceil(active.end - s.time)} 秒后释放`
      : "H　起降位空闲";
    if (pad.title !== status)
      pad.title = legend.firstElementChild.textContent = status;
    for (const id of Object.keys(pins))
      pins[id].hidden = !rows.some((r) => r.id === id);

    // Reserve a left lane for A and separate upper/lower right lanes for
    // B and C. The small dots, not the offset labels, track positions.
    const [cx, cy] = xy(hub);
    const offset = pad.offsetWidth / 2 + 10;
    const marks = [];
    for (const [i, r] of rows.entries()) {
      const { id } = r;
      const button = pins[id];
      const done = r.released !== null;
      const moving = r === active;
      const halted = !done && s.stage === "done";
      const phase = done
        ? "completed"
        : moving
          ? "active"
          : halted
            ? "halted"
            : "waiting";
      button.disabled = s.stage !== "plan" || r.entered !== null;
      const selected = !button.disabled && selection === id;
      button.setAttribute("aria-pressed", selected);
      if (button.dataset.phase !== phase) {
        button.dataset.phase = phase;
        button.lastElementChild.textContent = phases[phase][id === "A" ? 0 : 1];
      }
      if (button.firstElementChild.textContent !== String(i + 1))
        button.firstElementChild.textContent = i + 1;
      if (!done && !halted)
        line(
          id,
          tracks[id],
          moving ? "active" : selected ? "preview" : "pending",
        );

      const [x, y] = xy(position(r, s.time));
      const dx = id === "A" ? -1 : 1;
      const half = button.offsetWidth / 2;
      const lx =
        cx +
        dx *
          Math.min(
            cx - half - 8,
            Math.max(offset, Math.abs(x - cx) + 12) + half,
          );
      const ly =
        id === "A"
          ? y
          : cy +
            (id === "B" ? -1 : 1) *
              Math.max(Math.abs(y - cy), button.offsetHeight / 2 + 6);
      button.style.left = lx + "px";
      button.style.top = ly + "px";
      const color = done
        ? "#60efbb"
        : selected
          ? "#ffe385"
          : moving
            ? "#5decff"
            : "#eef8ff";
      marks.push(`<path d="M${x} ${y} L${lx} ${ly}" stroke="${color}" stroke-width="1.8"/>
        <circle cx="${x}" cy="${y}" r="5" fill="${color}" stroke="#102338" stroke-width="2"/>`);
    }
    paths.push(...marks);
  };
}
