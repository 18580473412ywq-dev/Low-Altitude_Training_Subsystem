// Adapter for 01's offline Three.js world. Camera stays fixed between decisions.
const pos = new T.Vector3(-6440, 200, 3020);
const aircraft = { group: new T.Group() };
ring.visible = false;
const view = (() => {
  const map = document.querySelector("#map");
  map.prepend(renderer.domElement);
  const pins = document.querySelector("#pins"),
    routes = document.querySelector("#paths");
  const buttons = {},
    pads = {};
  function marker(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    node.innerHTML = text;
    pins.append(node);
    return node;
  }
  for (const id of mission.ids) {
    pads[id] = marker("div", "home", "H");
    pads[id].title = id + " 机起降点";
    const icon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke="currentColor" stroke-width="3" d="M5 5L19 19M19 5L5 19"/><g stroke="currentColor" fill="#092036" stroke-width="2">' +
      [5, 19]
        .flatMap((x) =>
          [5, 19].map((y) => '<circle cx="' + x + '" cy="' + y + '" r="4"/>'),
        )
        .join("") +
      "</g></svg>";
    buttons[id] = marker("button", "pin", icon + id);
    buttons[id].setAttribute("aria-label", "选择 " + id + " 机");
    buttons[id].onclick = () => selectUnit(id);
  }
  const fire = marker("div", "fire", "<span>火情现场</span>");
  const road = marker("div", "fire water", "<span>道路积水</span>");
  let recoveryLayer, slotsLayer, passLayer, dutyLayer;
  road.hidden = true;
  function xy([east, south]) {
    const p = new T.Vector3(pos.x + east, pos.y, pos.z + south).project(camera);
    return [
      ((1 + p.x) * map.clientWidth) / 2,
      ((1 - p.y) * map.clientHeight) / 2,
    ];
  }
  function place(node, point) {
    const [x, y] = xy(point);
    node.style.left = x + "px";
    node.style.top = y + "px";
  }
  function draw(s, selection) {
    const paths = [];
    function line(id, points, kind) {
      const d = points.map((p) => xy(p).join(" ")).join(" L");
      const color = {
        preview: "#ffe385",
        active: "#5decff",
        return: "#5decff",
        patrol: "#60efbb",
        visited: "#60efbb",
        pending: "#e4edf9",
        busy: "#d7a7ff",
      }[kind];
      const dash =
        kind === "preview"
          ? 'stroke-dasharray="9 7"'
          : kind === "pending"
            ? 'stroke-dasharray="4 4"'
            : "";
      paths.push(
        `<g fill="none" stroke-linejoin="round" data-kind="${kind}" data-id="${id}" ${dash}><path d="M${d}" stroke="#102338" stroke-opacity=".82" stroke-width="6"/><path d="M${d}" stroke="${color}" stroke-width="3"/></g>`,
      );
    }
    const restoring = s.exercise === "recovery";
    map.classList.toggle("recovery-map", restoring);
    map.classList.toggle("slots-map", s.exercise === "slots");
    map.classList.toggle("pass-map", s.exercise === "corridor");
    map.classList.toggle("duty-map", s.exercise === "duty");
    if (s.exercise === "duty") {
      dutyLayer ??= createDutyMap({ marker });
      dutyLayer(s, paths);
      routes.innerHTML = paths.join("");
      return;
    }
    if (s.exercise === "corridor") {
      fire.hidden = road.hidden = true;
      passLayer ??= createPassMap({ marker });
      passLayer(s, paths);
      routes.innerHTML = paths.join("");
      return;
    }
    if (s.exercise === "slots") {
      fire.hidden = road.hidden = true;
      slotsLayer ??= createSlotsMap({ marker, xy, place });
      slotsLayer(s, selection, line, paths);
      routes.innerHTML = paths.join("");
      return;
    }
    if (restoring) {
      road.hidden = true;
      recoveryLayer ??= createRecoveryMap({ marker, xy, place, fire, buttons });
      recoveryLayer(s, selection, line, paths);
      routes.innerHTML = paths.join("");
      return;
    }
    const multi = s.exercise === "multi";
    road.hidden = !multi;
    fire.hidden = multi && !dual.available(s).includes("fire");
    if (multi) place(road, dual.job(s, "road").point);
    const active = mission.owner(s);
    const patrolActive = multi
      ? !s.flights.some((f) => f.id === "B")
      : mission.status(s, "B") === "巡检中";
    if (patrolActive) line("B", mission.patrol, "patrol");
    for (const id of mission.ids) {
      const task = multi && dual.assigned(s, id);
      const here = multi ? dual.position(s, id) : mission.position(s, id);
      if (task) {
        const flight = dual.flight(s, task);
        line(
          id,
          [flight?.origin ?? here, dual.job(s, task).point],
          flight ? "active" : "preview",
        );
      }
      buttons[id].classList.toggle(
        "delivered",
        Boolean(task && dual.report(s, task)),
      );
      place(pads[id], mission.units[id].home);
      place(buttons[id], here);
      const originScreen = xy(mission.units[id].home),
        currentScreen = xy(here);
      const close =
        Math.abs(originScreen[0] - currentScreen[0]) <
          buttons[id].offsetWidth * 0.75 &&
        Math.abs(originScreen[1] - currentScreen[1]) < buttons[id].offsetHeight;
      pads[id].style.marginTop = close
        ? originScreen[1] < currentScreen[1]
          ? "-2.05rem"
          : "2.05rem"
        : "0";
      buttons[id].setAttribute(
        "aria-pressed",
        multi ? Boolean(task) : id === selection,
      );
      buttons[id].disabled = !mission.deciding(s);
      if (active === id) {
        const origin = mission.changed(s)
          ? mission.position({ ...s, second: null, time: 60 }, id)
          : mission.units[id].home;
        line(id, [origin, mission.fire], "active");
      }
      if (mission.changed(s) && s.first === id && s.time < 120)
        line(id, [here, mission.units[id].home], "return");
    }
    if (!multi && mission.deciding(s) && selection && selection !== active) {
      line(
        selection,
        [mission.position(s, selection), mission.fire],
        "preview",
      );
      if (active && mission.estimate(s, selection).eligible)
        line(
          active,
          [mission.position(s, active), mission.units[active].home],
          "preview",
        );
    }
    if (!fire.hidden)
      place(fire, multi ? dual.job(s, "fire").point : mission.fire);
    routes.innerHTML = paths.join("");
  }
  function resize() {
    resizeScene(map.clientWidth, map.clientHeight);
    const w = map.clientWidth,
      h = map.clientHeight;
    const header = document.querySelector("header").getBoundingClientRect();
    const desk = document.querySelector("#desk").getBoundingClientRect();
    document.body.style.setProperty("--desk-h", desk.height + "px");
    const top = header.bottom + 5,
      bottom = desk.height ? desk.top - 30 : h;
    const usableHeight = Math.max(160, bottom - top);
    // Centre the simulation in the free map area, keeping the whole background visible.
    camera.setViewOffset(w, h, 0, (h - top - bottom) / 2, w, h);
    const range = Math.max((1390 * h) / usableHeight, 2190 / camera.aspect);
    camera.position
      .copy(pos)
      .add(new T.Vector3(0, range * 0.897, range * 0.442));
    camera.lookAt(pos);
    camera.updateMatrixWorld();
    render(0);
  }
  async function load(redraw) {
    await city.load("../../01-scene/assets/shenzhen.js");
    climate("晴", 10000, 14);
    resize();
    const observer = new ResizeObserver(() => {
      resize();
      redraw();
    });
    for (const panel of [
      map,
      document.querySelector("header"),
      document.querySelector("#desk"),
    ])
      observer.observe(panel);
    // Finish loading city tiles even when the decision clock is stopped.
    function finishTiles() {
      if (!city.pending) return;
      city.update(pos);
      if (city.pending) requestAnimationFrame(finishTiles);
      else render(0);
    }
    requestAnimationFrame(finishTiles);
  }
  return { load, draw };
})();
