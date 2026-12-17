// The original procedural airframe remains available until a complete GLB is ready.
// Read self-contained files in memory so file:// launches need no local server.
function exteriorModel(parent, original, environment) {
  let current;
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
  function fit(model, angle) {
    // Calibrate in local coordinates, before the aircraft's world transform.
    model.rotation.y = angle;
    model.position.set(0, 0, 0);
    model.scale.setScalar(1);
    const box = new T.Box3().setFromObject(model, true),
      extent = box.getSize(new T.Vector3());
    const size = Math.max(extent.x, extent.z);
    if (!Number.isFinite(size) || size <= 0 || extent.y <= 0)
      throw new Error("模型尺寸无效");
    const scale = 12 / size,
      center = box.getCenter(new T.Vector3());
    model.scale.setScalar(scale);
    model.position.set(
      -center.x * scale,
      -1.79 - box.min.y * scale,
      -center.z * scale,
    );
  }
  async function load(data, angle = Math.PI) {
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
      fit(model, angle);
    } catch (e) {
      release(model);
      throw e;
    }
    release(current);
    parent.add(model);
    current = model;
    original.visible = false;
    return model;
  }
  function clear() {
    release(current);
    current = null;
    original.visible = true;
  }
  return {
    load,
    clear,
    get model() {
      return current;
    },
  };
}
