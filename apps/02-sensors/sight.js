// Offline hover experiment. Both views query the loaded city triangles in world metres.
const Sight = (() => {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  const ray = new T.Raycaster(),
    cache = new Map();
  // Shared lighting assigns city terrain to layer 1 for the reflection pass.
  ray.layers.enable(1);
  const board = new T.Mesh(
    new T.BoxGeometry(46, 46, 3),
    new T.MeshStandardMaterial({ color: 0x195588, emissive: 0x08182b }),
  );
  board.visible = false;
  scene.add(board);
  for (let i = -1; i <= 1; i++) {
    const stripe = new T.Mesh(
      new T.BoxGeometry(42, 3, 3.1),
      new T.MeshBasicMaterial({ color: 0xffc34a }),
    );
    stripe.position.y = i * 11;
    board.add(stripe);
  }
  function setBoard(on, origin, point) {
    const visible = !!(on && point);
    if (visible) {
      const p = new T.Vector3().copy(origin).lerp(point, 0.65);
      if (!board.position.equals(p)) cache.clear();
      board.position.copy(p);
      board.lookAt(origin);
      board.updateMatrixWorld(true);
    }
    if (board.visible !== visible) cache.clear();
    board.visible = visible;
  }
  function uniforms() {
    return {
      lensColor: { value: target.texture },
      lensDepth: { value: target.depthTexture },
      lens: { value: new T.Vector4() },
    };
  }
  function renderScene(w, h, draw) {
    target.setSize(w, h);
    renderer.setRenderTarget(target);
    try {
      draw();
    } finally {
      renderer.setRenderTarget(null);
    }
  }
  // Keep the depth pass and the recognition estimate on the same sampling grid.
  function lens(d, camera, w, h, uniforms, checks) {
    const [width, height] = d.resolution.split("×").map(Number);
    const scale = Math.min(1, width / w, height / h);
    const nx = Math.round(w * scale),
      ny = Math.round(h * scale);
    const focal = (0.5 * nx) / Math.tan(T.MathUtils.degToRad(Lab.fov(d) / 2));
    const blurScale = 3.6 * focal;
    uniforms.nightSettings.value.z = nx;
    uniforms.nightSettings.value.w = ny;
    uniforms.lens.value.set(camera.near, camera.far, d.focusM, blurScale);
    for (const t of checks) {
      if (t.miss) continue;
      t.depth = -new T.Vector3().copy(t).applyMatrix4(camera.matrixWorldInverse)
        .z;
      const diameter = (20 * focal) / t.depth;
      const blur = Math.min(
        11,
        Math.abs(1 / t.depth - 1 / d.focusM) * blurScale,
      );
      t.pixels = diameter;
      t.resolved = diameter >= 12 && diameter / (1 + 2 * blur) >= 4;
      t.detail = t.resolved ? "可辨识" : "细节不足";
    }
  }
  let lastTile = null;
  function nearest(origin, dir) {
    if (!city.ready || city.pending) {
      cache.clear();
      return { state: "地图加载中" };
    }
    const tile = city.live.values().next().value;
    if (tile !== lastTile) {
      cache.clear();
      lastTile = tile;
    }
    const key = origin.toArray().concat(dir.toArray()).join(",");
    if (cache.has(key)) return cache.get(key);
    ray.set(origin, dir);
    ray.near = 0.6;
    ray.far = 11000;
    let result = { state: "无命中" };
    function intersect(mesh, label) {
      if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.material.visible)
        return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const hit = ray.intersectObject(mesh, false)[0];
      if (!hit || hit.distance >= ray.far) return;
      ray.far = hit.distance;
      result = { state: "命中", distance: hit.distance, label };
    }
    if (board.visible) intersect(board, "挡板");
    for (const { group } of city.live.values()) {
      group.traverseVisible((mesh) =>
        intersect(mesh, mesh === group.children[0] ? "地面" : "建筑"),
      );
    }
    if (cache.size > 100) cache.clear();
    cache.set(key, result);
    return result;
  }
  function visibility(checks, camera) {
    for (const t of checks) {
      if (t.miss) continue;
      const dir = new T.Vector3().copy(t).sub(camera.position).normalize();
      const hit = nearest(camera.position, dir);
      if (hit.state === "地图加载中") t.miss = hit.state;
      else if (hit.distance < t.distance - 0.05) t.miss = hit.label + "遮挡";
    }
  }
  function trace(camera, u, v) {
    const dir = new T.Vector3(2 * u - 1, 1 - 2 * v, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    return nearest(camera.position, dir);
  }
  function reading(hit, d) {
    if (hit.state !== "命中") return hit;
    if (hit.distance > d.range) return { ...hit, state: "超量程" };
    return {
      ...hit,
      measured: Perception.laser(d, { ...hit, index: 0 }).measured,
    };
  }
  function format(hit) {
    return hit.state === "命中"
      ? hit.label + " " + hit.measured.toFixed(1) + " m"
      : hit.state;
  }
  function mark(el, u, v, hit) {
    el.hidden = !hit;
    if (!hit) return;
    el.style.left = u * 100 + "%";
    el.style.top = v * 100 + "%";
    el.dataset.label = format(hit);
    el.classList.toggle("flip", u > 0.5);
    el.classList.toggle("bottom", v < 0.25);
  }
  return {
    uniforms,
    renderScene,
    lens,
    visibility,
    trace,
    reading,
    format,
    mark,
    setBoard,
    nearest,
  };
})();
