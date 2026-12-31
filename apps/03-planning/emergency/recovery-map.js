// Keep the original Three.js projection. Labels may move off a shared location,
// but the dot and the end of its leader always use the actual world position.
function createRecoveryMap({ marker, xy, place, fire, buttons }) {
  const points = recovery.points.map((_, i) => {
    const label = marker("div", "recovery-only patrol-point", "P" + (i + 1));
    label.dataset.index = i + 1;
    return label;
  });
  const stop = marker("div", "recovery-only breakpoint", "断点");
  const legend = marker(
    "div",
    "recovery-only legend",
    `
    <span class="sample patrol"></span>已巡
    <span class="sample pending"></span>待巡
    <span class="sample busy"></span>原任务
    <span class="sample"></span>执行
    <span class="sample preview"></span>预览`,
  );
  const header = document.querySelector("header");

  function drawPaths(s, selection, line) {
    const { points, units } = recovery;
    const home = units.B.home;
    const covered = [home, ...points.slice(0, s.visits.length)];
    if (s.stop) covered.splice(s.stop.next, 0, s.stop.point);
    if (s.stage === "patrol") covered.push(recovery.position(s, "B"));
    if (s.stage === "resuming")
      covered.push(recovery.position(s, s.replacement));
    const pending = points.slice(s.visits.length);
    if (pending.length) {
      const next = covered.at(-1);
      if (s.stage === "resuming") {
        line(s.replacement, [next, pending[0]], "active");
        if (pending.length > 1) line(s.replacement, pending, "pending");
      } else line(s.replacement || "B", [next, ...pending], "pending");
    }
    if (covered.length > 1) line("patrol", covered, "visited");

    for (const leg of s.legs) {
      if (s.time < leg.start || s.time >= leg.end) continue;
      const kind = {
        busy: "busy",
        dispatch: "active",
        join: "active",
        home: "return",
      }[leg.kind];
      if (kind) line(leg.id, [leg.from, leg.to], kind);
    }
    if (s.stage === "dispatch" && selection === "B") {
      line("B", [s.stop.point, recovery.config(s).fire], "preview");
    }
    if (s.stage === "recover" && selection) {
      const plan = recovery.estimate(s, selection);
      if (!plan.wait && plan.reserve >= 0)
        line(selection, [plan.origin, s.stop.point], "preview");
    }
  }

  function drawLabels(s, paths) {
    const top = header.getBoundingClientRect().bottom + 5;
    const bottom = legend.getBoundingClientRect().top - 4;
    const em = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const reserved = [];
    const leaders = [],
      dots = [];
    function reserve([x, y], radius) {
      reserved.push({
        left: x - radius,
        right: x + radius,
        top: y - radius,
        bottom: y + radius,
      });
    }
    // Reserve each true route point before placing any of the labels. P4 also
    // serves as B's base and will have two aircraft at the end of a handover.
    const anchors = recovery.points.map(xy);
    anchors.forEach((p) => reserve(p, 5));
    if (s.stop) {
      reserve(xy(s.stop.point), 7);
      reserve(xy(recovery.config(s).fire), em);
      reserved.push(fire.firstElementChild.getBoundingClientRect());
    }
    function label(node, [x, y], preferred, color) {
      const w = node.offsetWidth,
        h = node.offsetHeight;
      const free = (a, b) =>
        reserved.every(
          (r) =>
            a + w / 2 + 4 <= r.left ||
            a - w / 2 - 4 >= r.right ||
            b + h / 2 + 4 <= r.top ||
            b - h / 2 - 4 >= r.bottom,
        );
      // Try the shortest callouts first, then expand outwards for clustered
      // aircraft. Do not move the camera when changing the selected aircraft.
      const directions = [
        preferred,
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ];
      let a = x,
        b = y;
      search: for (let ring = 0; ring < 12; ring++) {
        for (const [dx, dy] of directions) {
          a = x + dx * (w / 2 + em * (0.9 + ring));
          const target = y + dy * (h / 2 + em * (0.9 + ring));
          b = Math.max(top + h / 2, Math.min(target, bottom - h / 2));
          if (a - w / 2 >= 0 && a + w / 2 <= innerWidth && free(a, b))
            break search;
        }
      }
      reserved.push({
        left: a - w / 2,
        right: a + w / 2,
        top: b - h / 2,
        bottom: b + h / 2,
      });
      node.style.left = a + "px";
      node.style.top = b + "px";
      leaders.push(
        `<path d="M${x} ${y} L${a} ${b}" stroke="${color}" stroke-width="1.5"/>`,
      );
      const r = node === stop ? 6 : node.tagName === "BUTTON" ? 3 : 4;
      dots.push(
        `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#112a40" stroke-width="1.6"/>`,
      );
    }
    const offsets = [
      [-1, 1],
      [1, 0],
      [1, -1],
      [-1, 0],
    ];
    for (const [i, point] of points.entries()) {
      const visited = s.visits.some((visit) => visit.index === i + 1);
      point.classList.toggle("visited", visited);
      point.setAttribute(
        "aria-label",
        `P${i + 1} ${visited ? "已巡" : "待巡"}`,
      );
      label(point, anchors[i], offsets[i], visited ? "#60efbb" : "#e4edf9");
    }
    if (s.stop) label(stop, xy(s.stop.point), [0, -1], "#ffc46d");
    for (const id of mission.ids) {
      const button = buttons[id];
      const here = xy(recovery.position(s, id));
      const color =
        button.getAttribute("aria-pressed") === "true" ? "#ffe385" : "#79edff";
      label(button, here, id === "A" ? [-1, 0] : [1, 0], color);
    }
    paths.push(...leaders, ...dots);
  }

  return (s, selection, line, paths) => {
    fire.hidden = stop.hidden = !s.stop;
    if (s.stop) place(fire, recovery.config(s).fire);
    for (const id of mission.ids) {
      const button = buttons[id];
      button.disabled = !(
        s.stage === "recover" ||
        (s.stage === "dispatch" && id === "B")
      );
      button.setAttribute("aria-pressed", !button.disabled && selection === id);
      button.classList.toggle(
        "delivered",
        id === "B" && !!s.report && !s.replacement,
      );
    }
    drawPaths(s, selection, line);
    drawLabels(s, paths);
  };
}
