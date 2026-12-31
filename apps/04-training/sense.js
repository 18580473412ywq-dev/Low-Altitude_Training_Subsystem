window.sense04 = (() => {
  const mounts = {
    "UAV-01": [0, -0.012, -0.018, 84, -12],
    "EVT-01": [0, 0.24, -2.15, 68, -3],
    "EVT-02": [0, 0.42, -3.25, 74, -5],
  };
  let plane = null;
  const baseLabel = perspective.options[0].textContent;
  const baseNear = camera.near;
  const originalRender = render,
    originalCabin = cabin.renderCabin;
  const micro = () => plane?.design.id === "UAV-01";
  function install(next) {
    // Validate and prepare the next plane before detaching the current one.
    const previous = plane;
    const old = {
      view: perspective.value,
      label: perspective.options[0].textContent,
      near: camera.near,
      fov: camera.fov,
      pitch,
      look,
      orbit,
      tilt,
      zoom,
      optics: el("optics").hidden,
      hint: el("hint").textContent,
    };
    try {
      if (next) aircraft.group.add(next.m.root);
      plane = next;
      perspective.options[0].textContent = micro() ? "机载相机" : baseLabel;
      perspective.value = next ? "chase" : "pilot";
      changeView();
      if (!next) camera.near = baseNear;
      camera.updateProjectionMatrix();
      effects();
      aircraft.exterior.eve.visible = !next;
    } catch (error) {
      plane = previous;
      perspective.value = old.view;
      perspective.options[0].textContent = old.label;
      Object.assign(camera, { near: old.near, fov: old.fov });
      ({ pitch, look, orbit, tilt, zoom } = old);
      camera.updateProjectionMatrix();
      uniforms.inCabin.value = old.view === "pilot";
      el("optics").hidden = old.optics;
      el("hint").textContent = old.hint;
      throw error;
    }
    if (previous) releaseAirframe(previous.m);
    const id = next?.design.id;
    return next
      ? id + " · 视场 " + mounts[id][3] + "° · 俯角 " + -mounts[id][4] + "° · 教学安装位"
      : "EveAir · 已恢复默认机型";
  }
  const rx = receive04(install);
  el("eveBack").disabled = false;
  el("eveBack").onclick = () => {
    rx.cancel();
    try {
      rx.report(install(null));
    } catch (e) {
      rx.report("无法恢复 · " + e.message, true);
    }
  };
  rx.report("EveAir · 可接收三款验证机型");
  rx.connect("02");
  cabin.renderCabin = function (...args) {
    if (!micro()) originalCabin.apply(cabin, args);
  };
  render = function (dt) {
    const pilot = uniforms.inCabin.value;
    if (plane) {
      turnProps(plane.m, dt);
      const [x, y, z, fov, angle] = mounts[plane.design.id];
      if (pilot) {
        const mount = new T.Vector3(x, y, z).applyAxisAngle(up, -yaw);
        camera.position.copy(pos).add(mount);
        head.setFromEuler(new T.Euler(pitch + rad(angle), -look, 0, "YXZ"));
        camera.quaternion.setFromAxisAngle(up, -yaw).multiply(head);
        el("optics").hidden = micro();
        el("hint").textContent = micro()
          ? "机载相机 · 无舱窗 · 安装位与光学效果为教学估计"
          : "共用示意座舱 · 本机型安装位与视场为教学估计";
        if (micro()) uniforms.glazed.value = false;
      } else {
        camera.position
          .sub(pos)
          .multiplyScalar(plane.m.span / 12)
          .add(pos);
      }
      camera.fov = pilot ? fov : 60;
      camera.near = micro() ? 0.005 : 0.3;
      camera.updateProjectionMatrix();
      if (pilot) updateOptics();
    } else if (camera.near !== baseNear) {
      camera.near = baseNear;
      camera.updateProjectionMatrix();
    }
    originalRender(dt);
  };
  return {
    get plane() {
      return plane;
    },
  };
})();
