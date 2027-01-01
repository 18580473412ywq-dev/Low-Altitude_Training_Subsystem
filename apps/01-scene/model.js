// The original procedural airframe remains available until a complete GLB is ready.
// Read self-contained files in memory so file:// launches need no local server.
function exteriorModel(parent, original, environment) {
  let current, eve, animate, disposeCustom;
  function release(root) {
    if (!root) return;
    root.removeFromParent();
    const resources = new Set();
    root.traverse((node) => {
      if (!node.isMesh) return;
      resources.add(node.geometry);
      for (const mat of [].concat(node.material)) {
        resources.add(mat);
        for (const value of Object.values(mat))
          if (value?.isTexture && value !== environment) resources.add(value);
      }
    });
    resources.forEach((resource) => resource.dispose());
  }
  function fit(model, angle, nativeScale) {
    // Calibrate in local coordinates, before the aircraft's world transform.
    model.rotation.y = angle;
    model.position.set(0, 0, 0);
    model.scale.setScalar(1);
    const box = new T.Box3().setFromObject(model, true),
      extent = box.getSize(new T.Vector3());
    const size = Math.max(extent.x, extent.z);
    if (!Number.isFinite(size) || size <= 0 || extent.y <= 0)
      throw new Error("模型尺寸无效");
    const scale = nativeScale ? 1 : 12 / size,
      center = box.getCenter(new T.Vector3());
    model.scale.setScalar(scale);
    model.position.set(
      -center.x * scale,
      -1.79 - box.min.y * scale,
      -center.z * scale,
    );
  }
  async function parse(data, angle, nativeScale) {
    if (
      data.byteLength < 20 ||
      new DataView(data).getUint32(0, true) !== 0x46546c67
    )
      throw new Error("请选择 GLB 文件");
    const manager = new T.LoadingManager();
    manager.setURLModifier((url) => {
      if (!/^(blob:|data:)/i.test(url))
        throw new Error("需要内嵌贴图与几何数据的 GLB");
      return url;
    });
    let failed = false;
    manager.onError = () => (failed = true);
    const asset = await new T.GLTFLoader(manager).parseAsync(data, "");
    const model = new T.Group();
    model.add(asset.scene);
    try {
      if (failed) throw new Error("贴图加载失败");
      model.traverse((node) => {
        if (node.isLight || node.isCamera) node.visible = false;
        if (!node.isMesh) return;
        for (const m of [].concat(node.material)) {
          if (m.isMeshStandardMaterial) {
            m.envMap = environment;
            m.envMapIntensity = 0.85;
          }
        }
      });
      fit(model, angle, nativeScale);
    } catch (e) {
      release(model);
      throw e;
    }
    return model;
  }
  async function load(data, angle = Math.PI, valid = () => true) {
    const model = await parse(data, angle, false);
    if (!valid()) {
      release(model);
      return null;
    }
    return attach(model);
  }
  function attach(model, dispose) {
    clear();
    if (eve) eve.visible = false;
    parent.add(model);
    current = model;
    disposeCustom = dispose;
    original.visible = false;
    return model;
  }
  function clear() {
    if (disposeCustom) disposeCustom();
    else if (current !== eve) release(current);
    disposeCustom = null;
    current = eve;
    if (eve) eve.visible = true;
    original.visible = !eve;
  }
  async function init() {
    try {
      const raw = atob(window.eveData);
      delete window.eveData;
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream("gzip"));
      const model = await parse(
        await new Response(stream).arrayBuffer(),
        -Math.PI / 2,
        true,
      );
      animate = rigEve(model);
      eve = model;
      parent.add(eve);
      if (current) eve.visible = false;
      else clear();
    } catch (error) {
      console.warn("Eve 机模加载失败，保留演示机", error);
      notice("Eve 机模加载失败，已保留演示机", 6000);
    }
  }
  return {
    ready: init(),
    get eve() {
      return eve;
    },
    update(dt, rpm, nav, landing, speed) {
      if (current === eve && animate) animate(dt, rpm, nav, landing, speed);
    },
    load,
    attach,
    clear,
    get model() {
      return current;
    },
  };
}

// The original GLB's local axes are Z up, -X forward. Pivots are in that frame.
function rigEve(model) {
  model.name = "EveAir";
  const rotors = Array.from({ length: 10 }, (_, i) =>
    model.getObjectByName("Rotor" + i),
  );
  // Adapt the metallic paint to the demo's low dynamic range sky.
  const paint = new Set();
  model.traverse((node) => {
    const m = node.material;
    if (m?.name.startsWith("Client_Livery")) paint.add(m);
  });
  for (const m of paint) {
    lighting.coat(m, "paint");
    m.metalness = 0.24;
    m.roughness = 0.32;
    if (m.name.startsWith("Client_Livery_Wings")) m.color.setHex(0xe7eff7);
  }
  const lights = [6, 7].map(
    (i) => model.getObjectByName("Object_" + i).material,
  );
  const colors = [0x00ff88, 0xff1735];
  lights.forEach((m, i) => m.emissive.setHex(colors[i]));
  const frame = rotors[0].parent;
  const lens = new T.SphereGeometry(0.065, 12, 8);
  function lamp(name, x, y, z, color) {
    const light = new T.Mesh(lens, new T.MeshBasicMaterial({ color }));
    light.position.set(x, y, z);
    light.name = name;
    frame.add(light);
    return light;
  }
  const right = lamp("Starboard", -1.295, 4.635, 2.45, colors[0]);
  const left = lamp("Port", -1.295, -4.635, 2.45, colors[1]);
  const approach = [-1, 1].map((side) =>
    lamp("Landing", -2.46, side * 0.39, 0.66, 0xfff9da),
  );
  const glass = model.getObjectByName("Object_40").material;
  lighting.coat(glass, "canopy");
  glass.color.setHex(0x132c40);
  glass.roughness = 0.2;
  glass.envMapIntensity = 1.5;
  const blur = new T.MeshBasicMaterial({
    color: 0xc6d8e3,
    opacity: 0.095,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  // Blade roots shared the white wing material in the OBJ. Keep the tips dark.
  const blade = new T.MeshStandardMaterial({
    color: 0x49657b,
    metalness: 0.25,
    roughness: 0.45,
    side: T.DoubleSide,
  });
  const discs = rotors.map((rotor, i) => {
    rotor.traverse((part) => {
      if (part.material?.name === "Client_Livery_Wings") part.material = blade;
    });
    const disk = new T.Mesh(
      new T.CircleGeometry(i < 8 ? 1.36 : 0.61, 64),
      blur,
    );
    if (i >= 8) disk.rotation.y = Math.PI / 2;
    rotor.add(disk);
    return disk;
  });
  const directions = [1, -1, -1, 1, -1, 1, 1, -1, 1, -1];
  return (dt, rpm, nav, landing, speed) => {
    lights.forEach((m) => (m.emissiveIntensity = nav ? 3 : 0));
    right.visible = left.visible = nav;
    for (const l of approach) l.visible = landing;
    rotors.forEach((rotor, i) => {
      const spin = i < 8 ? rpm : rpm * Math.min(speed / 12, 1);
      rotor.rotation[i < 8 ? "z" : "x"] +=
        dt * directions[i] * spin * (i < 8 ? 19 : 36);
      discs[i].visible = spin > 0.45;
    });
  };
}
