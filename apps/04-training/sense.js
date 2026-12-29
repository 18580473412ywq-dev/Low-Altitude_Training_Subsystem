const sense04 = (() => {
  const mounts = {
    "UAV-01": [0, -0.012, -0.018, 84, -12],
    "EVT-01": [0, 0.24, -2.15, 68, -3],
    "EVT-02": [0, 0.42, -3.25, 74, -5],
  };
  let plane = null,
    ready = false;
  const originalRender = render,
    originalCabin = cabin.renderCabin;
  const micro = () => plane?.design.id === "UAV-01";
  function install(next) {
    if (plane) releaseAirframe(plane.m);
    plane = next;
    aircraft.exterior.clear();
    if (next) {
      aircraft.exterior.eve.visible = false;
      aircraft.group.add(next.m.root);
    }
    reset();
    perspective.options[0].textContent = micro() ? "机载相机" : "第一人称";
    perspective.value = "chase";
    changeView();
    if (micro()) {
      glass.value = "off";
      effects();
    }
    const id = next?.design.id;
    return next
      ? id + " · 视场 " + mounts[id][3] + "° · 俯角 " + -mounts[id][4] + "° · 教学安装位"
      : "EveAir · 原始视点";
  }
  const rx = receive04(install, () => !ready);
  el("eveBack").onclick = () => {
    if (ready) {
      rx.cancel();
      rx.report(install(null));
    }
  };
  function init() {
    if (!last || !aircraft.exterior.eve) return requestAnimationFrame(init);
    ready = true;
    rx.cancel();
    rx.report("EveAir · 可接收三款验证机型");
  }
  requestAnimationFrame(init);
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
    } else if (camera.near !== 0.6) {
      camera.near = 0.6;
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
