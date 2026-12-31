// Schematic overlay on the same Shenzhen scene. Routing and movement both use
// the model's segments, including the distinct outbound and inbound bypasses.
function createDutyMap({ marker }) {
  const header = document.querySelector("header"),
    desk = document.getElementById("desk");
  const names = {
    P1: "P1",
    P2: "P2",
    P3: "P3",
    P4: "P4",
    H: "H 基地",
    W: "西口",
    E: "东口",
    X: "X 断点",
    F: "火点",
    M: "药品交付",
  };
  const tags = {};
  for (const [key, text] of Object.entries(names)) {
    tags[key] = marker("div", "dutyOnly dutyTag", text);
    tags[key].dataset.point = key;
  }
  const lane = marker("div", "dutyOnly dutyTag dutyState", "");
  const colors = { A: "#7df6ff", B: "#ffd095", C: "#e1c2ff" };
  const pins = {};
  const icon =
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5">' +
    '<path d="M7 7L17 17M7 17L17 7"/><circle cx="5" cy="5" r="3.5"/><circle cx="19" cy="5" r="3.5"/>' +
    '<circle cx="5" cy="19" r="3.5"/><circle cx="19" cy="19" r="3.5"/></svg>';
  for (const id of Object.keys(colors)) {
    const pin = marker("button", "dutyOnly pin dutyPin", icon + id);
    pin.dataset.aircraft = id;
    pin.style.setProperty("--unit-color", colors[id]);
    pin.setAttribute("aria-label", "选择 " + id + " 机");
    pin.onclick = () => dutyUI.select(id);
    pins[id] = pin;
  }
  const patrol = ["P0", "P1", "X", "P2", "P3", "P4"];
  function along(pts, fraction) {
    const progress = fraction * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(progress));
    return mission.interpolate(pts[i], pts[i + 1], progress - i);
  }

  return (s, paths) => {
    lane.hidden = s.stage === "brief";
    if (lane.hidden) {
      for (const node of [...Object.values(tags), ...Object.values(pins)])
        node.hidden = true;
      return;
    }
    const width = innerWidth;
    const top = header.getBoundingClientRect().bottom + 6;
    const bottom = desk.getBoundingClientRect().top - 8;
    const point = (x, y) => [x * width, top + y * (bottom - top)];
    const at = {
      P0: point(0.072, 0.22),
      P1: point(0.16, 0.23),
      X: point(0.223, 0.5),
      P2: point(0.17, 0.76),
      P3: point(0.086, 0.8),
      P4: point(0.052, 0.51),
      H: point(0.317, 0.18),
      W: point(0.393, 0.5),
      E: point(0.765, 0.5),
      F: point(0.892, 0.28),
      M: point(0.321, 0.81),
    };
    const main = [at.W, at.E];
    const north = [at.W, point(0.5, 0.17), point(0.66, 0.17), at.E];
    const south = [at.E, point(0.66, 0.84), point(0.5, 0.84), at.W];
    const route = (leg) =>
      leg.kind === "bypass"
        ? leg.from === "W"
          ? north
          : south
        : [at[leg.from], at[leg.to]];
    const live = (leg) => leg.start <= s.time && s.time < leg.end;
    const occupied = duty.occupied(s);
    const preview = duty.preview(s)?.legs || [];
    const choices = duty.options(s);

    function stroke(pts, color, size, dash = "") {
      const points = pts.join(" ");
      paths.push(`<g fill="none" stroke-linejoin="round" stroke-linecap="round">
        <polyline stroke="#071f39" stroke-opacity=".85" stroke-width="${size + 4}" points="${points}"/>
        <polyline stroke="${color}" stroke-width="${size}" stroke-dasharray="${dash}" points="${points}"/>
      </g>`);
    }
    function arrow(pts, color) {
      const [x, y] = along(pts, 0.5);
      const sign = Math.sign(pts.at(-1)[0] - pts[0][0]);
      stroke(
        [
          [x - 7 * sign, y - 6],
          [x, y],
          [x - 7 * sign, y + 6],
        ],
        color,
        3,
      );
    }

    // Mark only the part of the patrol actually flown. At a decision stop
    // neither a tentative reassignment nor a scheduled waypoint counts.
    const visited = new Set(s.visits.map((v) => v.point));
    const done = (id) =>
      id === "X"
        ? !!s.interrupt
        : id === "F"
          ? s.fire != null
          : id === "M"
            ? s.med != null
            : visited.has(id);
    for (let i = 1; i < patrol.length; i++) {
      const id = patrol[i],
        pts = [at[patrol[i - 1]], at[id]];
      if (done(id)) stroke(pts, "#71ffca", 3);
      else {
        stroke(pts, "#f1f5ff", 2, "4 6");
        const leg = s.legs.find(
          (l) => l.to === id && l.from === patrol[i - 1] && live(l),
        );
        if (leg)
          stroke(
            [pts[0], along(pts, (s.time - leg.start) / (leg.end - leg.start))],
            "#71ffca",
            3,
          );
      }
    }
    stroke(main, occupied ? colors[occupied.id] : "#c7e7ff", occupied ? 6 : 4);
    if (s.interrupt) {
      stroke(north, "#a9bbcf", 2, "6 8");
      stroke([at.E, at.F], "#ffbea5", 2, "5 6");
    }
    if (s.alert) {
      stroke(south, "#a9bbcf", 2, "6 8");
      stroke([at.W, at.M], "#c4dfff", 2, "5 6");
    }
    function trace(leg, proposed) {
      if (leg.from === leg.to) return;
      let pts = route(leg);
      // A return slot under consideration must not overwrite the arrow on
      // the live, eastbound flight. Keep both endpoints at the real gates.
      if (
        proposed &&
        occupied &&
        leg.kind === "direct" &&
        leg.id !== occupied.id
      ) {
        const [a, b] = pts;
        pts = [a, [a[0] - 36, a[1] + 14], [b[0] + 36, b[1] + 14], b];
      }
      const color = proposed ? "#ffe385" : colors[leg.id];
      stroke(pts, color, 3, proposed ? "9 7" : "");
      if (leg.kind === "direct" || leg.kind === "bypass") arrow(pts, color);
    }
    for (const leg of s.legs)
      if (live(leg) && leg.kind !== "patrol") trace(leg, false);
    for (const leg of preview) trace(leg, true);

    // Reserve fixed labels before placing the three moving callouts. Keep
    // the position dot on the route even at a same-second change of direction.
    for (const [id, tag] of Object.entries(tags)) {
      tag.hidden =
        id === "M" ? !s.alert : (id === "X" || id === "F") && !s.interrupt;
      if (tag.hidden) continue;
      tag.classList.toggle("complete", id !== "X" && done(id));
      if (id.startsWith("P"))
        tag.setAttribute("aria-label", id + (done(id) ? " 已巡" : " 待巡"));
    }
    const last = s.legs.findLast((l) => l.kind === "direct" && l.end <= s.time);
    const status = occupied
      ? occupied.id + " 占用 · " + clock(occupied.end) + " 释放"
      : last
        ? "通道空闲 · " + clock(last.end) + " 已释放"
        : "共享通道 · 空闲";
    if (lane.textContent !== status) lane.textContent = status;
    lane.classList.toggle("busy", !!occupied);
    for (const [id, pin] of Object.entries(pins)) {
      pin.hidden = id === "C" && !s.alert;
      pin.disabled = !choices.includes(id);
      pin.setAttribute("aria-pressed", s.choice === id);
    }

    // Measure labels together. Defer moving them until all positions are known.
    const boxes = [],
      placements = [];
    function place(node, [x, y]) {
      const w = node.offsetWidth / 2,
        h = node.offsetHeight / 2;
      boxes.push({ left: x - w, right: x + w, top: y - h, bottom: y + h });
      placements.push([node, x, y]);
    }
    for (const [id, tag] of Object.entries(tags))
      if (!tag.hidden) place(tag, at[id]);
    place(lane, point(0.58, 0.665));

    // An aircraft can share X with a second unit or pass between two tags.
    // Slide its callout along the nearest available label edge, keeping
    // a small gap for the leader and never changing the tracked position.
    function callout(pin, [x, y], color, side) {
      const w = pin.offsetWidth / 2,
        h = pin.offsetHeight / 2;
      const xs = [x, x - w - 10, x + w + 10],
        ys = [y - side * (h + 12), y + side * (h + 12), y];
      for (const r of boxes) {
        xs.push(r.left - w - 6, r.right + w + 6);
        ys.push(r.top - h - 6, r.bottom + h + 6);
      }
      const fits = (a, b) =>
        boxes.every(
          (r) =>
            a + w + 5 < r.left ||
            a - w - 5 > r.right ||
            b + h + 5 < r.top ||
            b - h - 5 > r.bottom,
        );
      let best = Infinity,
        target = [x, y];
      for (const a of xs) {
        if (a < w + 4 || a > width - w - 4) continue;
        for (const b of ys) {
          if (b < top + h || b > bottom - h) continue;
          if (Math.abs(a - x) < w + 8 && Math.abs(b - y) < h + 8) continue;
          const cost = (a - x) ** 2 + (b - y + side * 6) ** 2;
          if (cost < best && fits(a, b)) {
            best = cost;
            target = [a, b];
          }
        }
      }
      stroke([[x, y], target], color, 1.5);
      paths.push(
        `<circle r="5" cx="${x}" cy="${y}" fill="${color}" stroke="#09213b" stroke-width="2"/>`,
      );
      place(pin, target);
    }
    for (const [id, pin] of Object.entries(pins)) {
      if (pin.hidden) continue;
      const pos = duty.position(s, id);
      const leg = s.legs.find((l) => l.id === id && live(l));
      const here =
        pos.from === pos.to ? at[pos.from] : along(route(leg || pos), pos.t);
      callout(pin, here, colors[id], id === "C" ? -1 : 1);
    }
    for (const [node, x, y] of placements) {
      node.style.left = x + "px";
      node.style.top = y + "px";
    }
  };
}
