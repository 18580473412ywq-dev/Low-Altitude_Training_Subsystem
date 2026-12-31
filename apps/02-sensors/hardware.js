// Identical device geometry in the assembly scene and exterior preview.
const SensorHardware = (() => {
  const T = THREE;
  function mesh(parent, geometry, color, x, y, z) {
    const obj = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.42 }),
    );
    parent.add(obj);
    obj.position.set(x, y, z);
    return obj;
  }
  function box(parent, x, y, z, w, h, d, c) {
    return mesh(parent, new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function disk(parent, x, y, z, r, h, c) {
    return mesh(parent, new T.CylinderGeometry(r, r, h, 32), c, x, y, z);
  }
  function pod(parent, kind) {
    const radar = kind === "radar",
      thermal = kind === "thermal";
    box(parent, 0, 0.17, 0.075, 0.28, 0.3, 0.23, 0x536d81);
    if (radar) box(parent, 0, 0, 0, 0.65, 0.33, 0.33, 0x202e40);
    else mesh(parent, new T.SphereGeometry(0.28, 28, 18), 0x1d2e42, 0, 0, 0);
    const face =
      kind === "laser"
        ? 0xff426e
        : kind === "rgb"
          ? 0x5594ff
          : radar
            ? 0x59d8ff
            : thermal
              ? 0xff8b39
              : 0x40edbb;
    if (radar)
      for (let i = -2; i <= 2; i++)
        box(parent, i * 0.113, 0, -0.17, 0.048, 0.24, 0.025, face);
    else {
      disk(parent, 0, 0, -0.205, 0.206, 0.16, 0x6e8c9f).rotation.x =
        Math.PI / 2;
      disk(parent, 0, 0, -0.296, 0.157, 0.027, face).rotation.x = Math.PI / 2;
      disk(parent, 0, 0, -0.32, 0.109, 0.035, 0x0c213c).rotation.x =
        Math.PI / 2;
      disk(parent, -0.03, 0.03, -0.34, 0.049, 0.01, face).rotation.x =
        Math.PI / 2;
    }
  }

  function position(mount, slot, scale) {
    mount.position.fromArray(slot.xyz);
    mount.scale.setScalar(scale);
    if (!slot.internal)
      mount.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, -1),
        new T.Vector3(...slot.axis).normalize(),
      );
  }
  return { box, disk, pod, mesh, position };
})();
