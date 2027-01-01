// Shared 04 geometry and trial verification, used by the three 02 documents.
// No executable paths, mesh data or material names come from a plan.
const Training04 = (() => {
  const profiles = {
    "UAV-01": { size: 0.009, eye: [0, -0.012, -0.018], fov: 84, nose: 0.004, belly: 0.009 },
    "EVT-01": { size: 0.82, eye: [0, -0.85, -2.15], fov: 68, nose: -1.5, belly: 1 },
    "EVT-02": { size: 0.68, eye: [0, 0.05, -3.15], fov: 74, nose: -0.8, belly: -1 },
  };
  const cache = new WeakMap();
  function template(packet) {
    if (cache.has(packet)) return cache.get(packet);
    if (!Object.hasOwn(profiles, packet?.scenario_id) || !packet.parameters?.requested)
      throw Error("缺少受支持的 04 机型或结构请求值");
    const {
      m,
      design: { id }, response, result,
    } = checkPacket(packet);
    try {
      // Compute bounds from the installed parts, including the new blades and guards.
      const V = THREE.Vector3,
        box = new THREE.Box3(),
        meshes = [];
      m.root.updateMatrixWorld(true);
      m.root.traverseVisible((o) => {
        if (!o.isMesh) return;
        meshes.push(o);
        const points = o.geometry.attributes.position,
          v = new V();
        for (let i = 0; i < points.count; i++)
          box.expandByPoint(v.fromBufferAttribute(points, i).applyMatrix4(o.matrixWorld));
      });
      const { size: scale, eye, fov, nose, belly } = profiles[id];
      const span = Math.max(...box.getSize(new V()).toArray());
      function surface(start, dir) {
        const ray = new THREE.Raycaster(start, dir);
        const hit = ray.intersectObjects(meshes, false)[0];
        if (!hit) throw Error("未找到机体安装表面");
        return hit.point
          .addScaledVector(dir, -0.16 * scale)
          .toArray()
          .map((x) => +x.toFixed(5));
      }
      const data = {
        model: id,
        resource: "04:" + packet.model_version + "/" + id,
        display: id === "UAV-01" ? "remote-mfd" : "cockpit-mfd",
        span,
        response,
        dragPerMass: (0.5 * 1.225 * result.area * result.cd) / result.mass,
        scale,
        ground: box.min.y,
        eye,
        fov,
        nose: surface(new V(0, nose, -span), new V(0, 0, 1)),
        belly: surface(new V(0, -span, belly), new V(0, 1, 0)),
      };
      cache.set(packet, data);
      return data;
    } finally {
      releaseAirframe(m);
    }
  }
  function frame(packet) {
    const t = template(packet),
      id = t.model;
    const optics = ["rgb", "thermal", "night", "laser"];
    return {
      base: id,
      name: id + " · 04 改装",
      trials: packet,
      // Teaching budgets for the sensor rack only, not flight clearances.
      kg: id === "UAV-01" ? 1.6 : 18,
      watts: id === "UAV-01" ? 38 : 260,
      slots: [
        { id: "A", name: "机鼻", xyz: [...t.nose], axis: [0, -0.12, -1], accept: [...optics] },
        {
          id: "B",
          name: "机腹",
          xyz: [...t.belly],
          axis: [0, -0.45, -1],
          accept: [...optics, "radar"],
        },
        { id: "C", name: "航电舱", xyz: [0, 0, 0], internal: true, accept: ["inertial"] },
      ],
    };
  }
  function designState(packet, current) {
    const f = Lab.validateFrame(frame(packet)),
      id = f.base;
    const state = structuredClone(current);
    state.airframe = id;
    state.frames = { ...state.frames, [id]: f };
    if (Object.keys(state.frames).length > 20) throw Error("机型库已满，请先另存并整理方案");
    if (Object.entries(Lab.frames(state)).some(([k, v]) => k !== id && v.name === f.name))
      throw Error("机型名称冲突，请先修改同名机型");
    state.fits[id] =
      id === "UAV-01" ? { A: "compact", B: "tiny", C: "micro" } : { A: "color", B: "ir", C: "imu" };
    delete state.faults;
    delete state.gimbal;
    return state;
  }
  function model(packet) {
    const t = template(packet);
    return buildAirframe(t.model, packet.parameters);
  }
  return { template, designState, model };
})();
