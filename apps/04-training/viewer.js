/* Airframes stay in native, metre-based coordinates. The parent maps them to
   Three's right / up / aft frame. All animation pivots are native coordinates. */
function createViewer(canvas, axes) {
  const T = THREE,
    V = T.Vector3,
    tau = 2 * Math.PI;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32);
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const key = new T.DirectionalLight(0xfff6e9, 1.65);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  const rim = new T.DirectionalLight(0x9ddcff, 1.35);
  rim.position.set(2, 2, 3);
  const fill = new T.DirectionalLight(0xc7deff, 0.76);
  fill.position.set(-3, 1, -3);
  const bounce = new T.DirectionalLight(0xd2e8ff, 0.9);
  bounce.position.set(-1, -2, -1);
  scene.add(key, rim, fill, bounce, new T.HemisphereLight(0xedf7ff, 0x90afda, 1.2));

  const finishes = {
    fuselage: 0xeaf2fa,
    support: 0x9ab5cf,
    landinggear: 0x6c8193,
    wheel: 0x263544,
    hub: 0x27789d,
    blades: 0x59708a,
    wing: 0xe1edfa,
    tail: 0x37acd9,
    enginegroup: 0x45657e,
  };
  function decode(str, Type) {
    const bytes = Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
    return new Type(bytes.buffer);
  }

  // Paint only. Use native coordinates so the blade-tip bands follow azimuth.
  function paint(material, part, quad) {
    let formula;
    if (part.rotor) {
      const { axis } = part.rotor;
      const vector = axis.map((v) => v.toFixed(8)).join(",");
      formula = `
        float r = length(cross(localPoint, vec3(${vector}))) / nominalRadius;
        if (r > 0.923) diffuseColor.rgb = vec3(0.87, 0.47, 0.085);
        else if (r > 0.895) diffuseColor.rgb = vec3(0.79, 0.87, 0.95);
      `;
    } else if (part.material === "fuselage") {
      formula = `
        float u = (localPoint.x + ${quad ? "3.3528" : "(-0.5757)"}) / ${quad ? "6.4008" : "9.144"};
        float h = (localPoint.z - ${quad ? "(-1.725)" : "0.7559"}) / ${quad ? "2.087" : "1.887"};
        float stripe = h - smoothstep(0.32, 1.0, u) * 0.6;
        if (stripe < 0.32) diffuseColor.rgb = vec3(0.027,0.10,0.18);
        else if (stripe < 0.365) diffuseColor.rgb = vec3(0.018,0.48,0.72);
        float cabin = u - 0.22 * (h-0.5);
        float width = abs(localPoint.y);
        float line = .50+.030*cos(8.*u);
        if (h>line && cabin<.24 && width>.039){
          diffuseColor.rgb = mix(vec3(.014,.04,.07),vec3(.043,.19,.28),smoothstep(.55,.86,h));
          if (cabin>.23||h<line+.012||width<.065) diffuseColor.rgb=vec3(.015,.036,.061);
        }
        vec2 port=vec2(mod(u-.26,.073)-.0365,(h-.595)*.28);
        float sd=length(max(abs(port)-vec2(.016,.012),0.0));
        if (u>.26 && u<.47 && sd<.012) diffuseColor.rgb=sd<.009?vec3(.013,.05,.094):vec3(.20,.28,.32);
        if (abs(u-.49)<.001 && h<.75 && h>.37) diffuseColor.rgb*=.6;
      `;
    } else if (part.material === "wing") {
      formula = `
        float w=abs(wingY);
        if(w>7.18) diffuseColor.rgb=vec3(.013,.34,.58);
        if(w>7.32 && w<7.42) diffuseColor.rgb=vec3(.031,.086,.16);
        if(w>7.64) diffuseColor.rgb=localPoint.y>0.?vec3(.025,.78,.45):vec3(.98,.09,.045);
      `;
    } else return;
    material.customProgramCacheKey = () => formula;
    material.onBeforeCompile = (shader) => {
      if (part.rotor) {
        const radius = (material.userData.radius ??= { value: part.rotor.diameter / 2 });
        shader.uniforms.nominalRadius = radius;
        shader.fragmentShader = "uniform float nominalRadius;\n" + shader.fragmentShader;
      }
      shader.vertexShader =
        "varying vec3 localPoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nlocalPoint = position;",
        );
      if (part.material === "wing") {
        shader.vertexShader =
          "attribute float sourceY; varying float wingY;\n" +
          shader.vertexShader.replace(
            "localPoint = position;",
            "localPoint = position;wingY=sourceY;",
          );
        shader.fragmentShader = "varying float wingY;\n" + shader.fragmentShader;
      }
      shader.fragmentShader =
        "varying vec3 localPoint;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n" + formula,
        );
    };
  }

  function makeModel(id) {
    const { parts, colors } = window.airframes[id];
    const root = new T.Group(),
      body = new T.Group(),
      rotors = [];
    root.name = id;
    root.add(body);
    // MJCF forward/left/up or VSP aft/right/up. Both bases are right-handed.
    const s = colors ? -1 : 1;
    body.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(new V(0, 0, s), new V(s, 0, 0), new V(0, 1, 0)),
    );
    for (const part of parts) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.BufferAttribute(decode(part.xyz, Float32Array), 3));
      geo.setIndex(new T.BufferAttribute(decode(part.index, Uint16Array), 1));
      if (part.normal)
        geo.setAttribute("normal", new T.BufferAttribute(decode(part.normal, Float32Array), 3));
      else geo.computeVertexNormals();
      const color = colors
        ? new T.Color().setRGB(...colors[part.material].slice(0, 3), T.SRGBColorSpace)
        : new T.Color(finishes[part.material]);
      const metal = /chrome|gold|hub|landinggear/.test(part.material);
      const material = new T.MeshPhongMaterial({
        color,
        specular: metal ? 0xa2afbe : 0x253247,
        shininess: metal ? 63 : 28,
        side: T.DoubleSide,
      });
      if (!colors) paint(material, part, id === "EVT-01");
      if (metal || part.material === "fuselage" || part.material === "propeller_plastic") {
        const base = material.onBeforeCompile;
        material.onBeforeCompile = (shader) => {
          base(shader);
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            `
            float edge = 1.0-abs(dot(normal,normalize(vViewPosition)));
            outgoingLight += vec3(.11,.23,.31)*edge*edge;
            #include <opaque_fragment>`,
          );
        };
      }
      if (part.material === "wing") {
        const pos = geo.attributes.position;
        geo.setAttribute(
          "sourceY",
          new T.Float32BufferAttribute(
            Array.from({ length: pos.count }, (_, j) => pos.getY(j)),
            1,
          ),
        );
      }
      const node = new T.Mesh(geo, material);
      node.name = part.name;
      node.castShadow = node.receiveShadow = true;
      if (part.rotor) {
        const { center } = part.rotor;
        node.position.fromArray(center);
        geo.translate(...center.map((v) => -v));
        rotors.push(powerUnit(id, rotors.length + 1, node, part.rotor));
      }
      body.add(node);
    }
    const box = new T.Box3().setFromObject(body, true);
    body.position.copy(box.getCenter(new V())).negate();
    root.updateMatrixWorld();
    const size = box.getSize(new V());
    const span = Math.max(size.x, size.z);
    const model = { root, body, rotors, size, span };
    if (colors) prepareMicro(model);
    model.links = addDetails(model);
    for (const r of rotors) {
      sourceProfile(r);
      r.hub = body.children.find((n) => /hub/i.test(n.name) && n.name.includes(r.number));
      for (const n of [
        r.node,
        r.hub,
        ...r.node.children,
        ...model.links.filter((l) => l.userData.mount === r.number),
      ]) {
        if (n) n.userData.unit = r.number;
      }
    }
    return model;
  }

  // Soft grid and radial graduations lie in the ground plane, in perspective.
  function groundMap() {
    const texture = document.createElement("canvas");
    texture.width = texture.height = 2048;
    const ctx = texture.getContext("2d");
    ctx.translate(1024, 1024);
    function line(x, y, a, b, color, width) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(a, b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let n = -20; n <= 20; n++) {
      const color = n % 5 ? "#81bdee45" : "#8dcdfa68";
      line(50 * n, -1024, 50 * n, 1024, color, 1.2);
      line(-1024, 50 * n, 1024, 50 * n, color, 1.2);
    }
    const fade = ctx.createRadialGradient(0, 0, 180, 0, 0, 1024);
    fade.addColorStop(0, "#fff");
    fade.addColorStop(1, "#fff0");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(-1024, -1024, 2048, 2048);
    ctx.globalCompositeOperation = "source-over";
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 400);
    shade.addColorStop(0, "#020c18a8");
    shade.addColorStop(1, "#07142400");
    ctx.fillStyle = shade;
    ctx.fillRect(-400, -400, 800, 800);
    for (const r of [373, 400]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, tau);
      ctx.strokeStyle = r === 400 ? "#64d9ff91" : "#74caff55";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    for (let i = 0; i < 120; i++) {
      line(0, 400, 0, i % 5 ? 393 : 381, i % 5 ? "#75caff77" : "#76deffad", i % 5 ? 1.5 : 2.6);
      if (!(i % 30)) line(-12, 400, 12, 400, "#70e1ffe8", 5);
      ctx.rotate(tau / 120);
    }
    const map = new T.CanvasTexture(texture);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return map;
  }
  const floor = new T.Group(),
    plane = new T.PlaneGeometry(1, 1);
  const grid = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: groundMap(),
      transparent: true,
      depthWrite: false,
    }),
  );
  const shadow = new T.Mesh(
    plane,
    new T.ShadowMaterial({
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  shadow.receiveShadow = true;
  shadow.renderOrder = 1;
  floor.add(grid, shadow);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  let current, yaw, pitch, distance, zoom, spinning, frame, lastTime;
  const pan = new V();
  const views = { top: [0, 89.999], front: [0, 0], side: [90, 0] };
  const free = { "UAV-01": [22, 26], "EVT-01": [34, 30], "EVT-02": [36, 26] };
  const $ = (id) => document.getElementById(id);
  function viewName(name) {
    for (const b of $("views").children) b.setAttribute("aria-pressed", b.dataset.view === name);
  }
  function placeCamera() {
    const d = distance / zoom;
    camera.position
      .set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
      .multiplyScalar(d)
      .add(pan);
    camera.lookAt(pan);
    camera.updateMatrixWorld();
  }
  // Fit projected vertices, including points swept out by each blade tip.
  function fit() {
    const { span, body, rotors } = current;
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    camera.near = span * 0.003;
    camera.far = span * 40;
    camera.updateProjectionMatrix();
    distance = span;
    pan.set(0, 0, 0);
    zoom = 1;
    placeCamera();
    const inverse = camera.quaternion.clone().invert();
    const p = new V();
    let needed = 0;
    function include() {
      p.applyQuaternion(inverse);
      needed = Math.max(
        needed,
        p.z + Math.max(Math.abs(p.x) / (tan * camera.aspect * 0.88), Math.abs(p.y) / (tan * 0.71)),
      );
    }
    body.updateMatrixWorld();
    const parts = [...body.children];
    if (current.structure)
      parts.push(...current.structure.kit.children, ...current.structure.reference.children);
    for (const node of parts) {
      if (current.links.includes(node)) continue;
      const xyz = node.geometry.attributes.position;
      for (let i = 0; i < xyz.count; i++) {
        p.fromBufferAttribute(xyz, i).applyMatrix4(node.matrixWorld);
        include();
      }
    }
    for (const { node, axis, sweep } of rotors) {
      const r = sweep / 2;
      const u = new V(0, 1, 0).cross(axis).normalize();
      for (let i = 0; i < 64; i++) {
        p.copy(u)
          .applyAxisAngle(axis, (tau * i) / 64)
          .multiplyScalar(r)
          .add(node.position)
          .applyMatrix4(body.matrixWorld);
        include();
      }
    }
    distance = needed;
    placeCamera();
  }

  function drawAxes() {
    const ctx = axes.getContext("2d");
    ctx.clearRect(0, 0, 184, 184);
    const q = camera.quaternion.clone().invert().multiply(current.body.quaternion);
    ctx.save();
    ctx.translate(92, 92);
    ctx.font = "bold 23px Consolas";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ["X", "Y", "Z"]
      .map((label, i) => ({
        label,
        color: ["#ff8f87", "#6ce8b3", "#75bcff"][i],
        v: new V().setComponent(i, 1).applyQuaternion(q),
      }))
      .sort((a, b) => a.v.z - b.v.z)
      .forEach(({ label, color, v }) => {
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(49 * v.x, -49 * v.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(49 * v.x, -49 * v.y, 5, 0, tau);
        ctx.fill();
        if (Math.abs(v.z) < 0.99) ctx.fillText(label, 70 * v.x, -70 * v.y);
      });
    ctx.restore();
  }
  function render() {
    placeCamera();
    floor.visible = pitch > 0.02 && !current.structure?.state.exploded;
    for (const { unit, line, original } of guides) {
      const normal = unit.axis.clone().transformDirection(current.body.matrixWorld);
      const visible =
        Math.abs(normal.dot(camera.position.clone().sub(line.position).normalize())) > 0.05;
      line.visible = visible && (!original || Math.abs(unit.sweep - unit.stock.sweep) > 0.000005);
    }
    renderer.render(scene, camera);
    drawAxes();
    $("percent").textContent = Math.round(100 * zoom) + "%";
  }
  function reset(name = "free") {
    anchored = false;
    const degrees = views[name] || free[current.root.name];
    [yaw, pitch] = degrees.map((a) => (a * Math.PI) / 180);
    viewName(name);
    fit();
    render();
  }
  function setZoom(value) {
    zoom = T.MathUtils.clamp(value, 0.35, 12);
    render();
  }
  function tick(t) {
    if (!spinning) return;
    const dt = Math.max(0, t - lastTime);
    lastTime = t;
    for (const r of current.rotors) {
      r.angle = (r.angle + (dt * r.settings.rpm * tau) / 60000) % tau;
      r.node.quaternion.setFromAxisAngle(r.axis, r.angle * r.sign);
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  }
  function spin(active) {
    const idle = current && current.rotors.every((r) => r.settings.rpm === 0);
    const exploded = current?.structure?.state.exploded;
    $("spin").disabled = !!exploded;
    if (idle || exploded) active = false;
    spinning = active;
    cancelAnimationFrame(frame);
    if (active) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
    $("spin").setAttribute("aria-pressed", active);
    $("spin")
      .querySelector("use")
      .setAttribute("href", active ? "#stop" : "#play");
    $("spin").querySelector("span").textContent = active ? "停止试转" : "旋翼试转";
    $("motion").textContent = exploded
      ? "拆解中 · 合拢后可试转"
      : idle
        ? "全机 0 rpm · 请调高转速"
        : active
          ? "旋翼试转中 · 示意转速"
          : "旋翼静止";
    $("motion").parentElement.classList.toggle("active", active);
  }

  function load(id) {
    $("links").checked = true;
    drag = null;
    if (current) {
      clearHighlight();
      current.structure?.dispose();
      for (const r of current.rotors) {
        if (r.node.geometry !== r.stock.geometry) r.stock.geometry.dispose();
        if (r.node.material !== r.stock.material) r.stock.material.dispose();
      }
      scene.remove(current.root);
      current.root.traverse((mesh) => {
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      });
    }
    current = makeModel(id);
    spin(false);
    const { span, size } = current;
    scene.add(current.root);
    key.position.set(1, 3, -0.95).multiplyScalar(span);
    key.shadow.normalBias = span * 0.001;
    Object.assign(key.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      near: span * 0.1,
      far: span * 6,
    });
    key.shadow.camera.updateProjectionMatrix();
    floor.position.y = -size.y / 2 - 0.036 * span;
    floor.scale.setScalar(span * (id === "EVT-02" ? 2.5 : 3.04));
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (current) {
      const target = pan.clone(),
        magnification = zoom;
      fit();
      pan.copy(target);
      zoom = magnification;
      render();
    }
  }
  function thumbnails(entries) {
    floor.visible = false;
    camera.aspect = 1.95;
    renderer.setSize(468, 240, false);
    for (const { id, img } of entries) {
      load(id);
      yaw = 0.58;
      pitch = 0.42;
      fit();
      zoom = id === "UAV-01" ? 1.32 : 1.09;
      placeCamera();
      renderer.render(scene, camera);
      img.src = canvas.toDataURL();
    }
    resize();
  }
  function focus(target, level) {
    pan.copy(target);
    viewName("free");
    setZoom(level);
  }
  let selected, anchored;
  const guides = [];
  function clearHighlight() {
    for (const { unit, line } of guides) {
      unit.node.material.emissive.set(0);
      unit.stock.material.emissive.set(0);
      if (unit.hub) unit.hub.material.emissive.set(0);
      line.removeFromParent();
      line.geometry.dispose();
      line.material.dispose();
    }
    guides.length = 0;
    selected = null;
  }
  function ring(unit, original = false) {
    const points = Array.from(
      { length: 129 },
      (_, j) => new V(Math.cos((j * tau) / 128), Math.sin((j * tau) / 128), 0),
    );
    const color = original ? 0xe7f2ff : unit === selected ? 0x54ddff : 0xffb957;
    const params = { color, transparent: true, opacity: original ? 0.62 : 0.88, depthWrite: false };
    const material = original
      ? new T.LineDashedMaterial({ ...params, dashSize: 0.065, gapSize: 0.055 })
      : new T.LineBasicMaterial(params);
    const line = new T.Line(new T.BufferGeometry().setFromPoints(points), material);
    if (original) line.computeLineDistances();
    current.root.add(line);
    guides.push({ unit, line, original });
  }
  function updateDetails() {
    const visible = $("links").checked;
    for (const link of current.links) link.visible = visible;
    for (const r of current.rotors) {
      const links = r.node.children;
      const { style, count } = r.settings;
      if (r.stock.material.userData.radius)
        r.stock.material.userData.radius.value = r.settings.diameter / 2000;
      if (r.kind === "quad" || r.kind === "tail") {
        // The original rods run along +Y. Re-space them with the
        // original-form leaves. Teaching replacements include their own roots.
        const n = style ? r.defaults.count : count;
        while (links.length < n) {
          const extra = links[0].clone();
          extra.geometry = extra.geometry.clone();
          extra.material = extra.material.clone();
          r.node.add(extra);
        }
        while (links.length > Math.max(n, r.defaults.count)) {
          const extra = links.at(-1);
          extra.removeFromParent();
          extra.geometry.dispose();
          extra.material.dispose();
        }
        const length = links[0].position.length();
        links.forEach((link, i) => {
          link.visible = visible && !style && i < n;
          const start = r.kind === "quad" && count !== r.defaults.count ? r.radial : new V(0, 1, 0);
          const dir = start.clone().applyAxisAngle(r.axis, (tau * i) / n);
          link.position.copy(dir).multiplyScalar(length);
          link.quaternion.setFromUnitVectors(new V(0, 1, 0), dir);
        });
      } else for (const link of links) link.visible = visible && !style;
    }
  }
  function highlight(r, group = []) {
    const shifted = current.structure?.sync();
    if (shifted && anchored && r === selected && r) pan.copy(r.node.getWorldPosition(new V()));
    updateDetails();
    const idle = current.rotors.every((u) => u.settings.rpm === 0);
    if (idle || !spinning) spin(false);
    $("measure").hidden = !r;
    if (!r) anchored = false;
    const follow = anchored && r && r !== selected;
    if (
      r !== selected ||
      guides.length !== group.length + 1 ||
      group.some((u, i) => guides[i]?.unit !== u)
    ) {
      clearHighlight();
      if (r) {
        selected = r;
        for (const u of group) ring(u);
        ring(r, true);
      }
    }
    for (const { unit, line, original } of guides) {
      line.scale.setScalar((original ? unit.stock.sweep : unit.sweep) / 2);
      line.position.copy(unit.node.getWorldPosition(new V()));
      line.quaternion.setFromUnitVectors(
        new V(0, 0, 1),
        unit.axis.clone().transformDirection(current.body.matrixWorld),
      );
      unit.node.material.emissive.set(unit === r ? 0x006980 : 0x653910);
      if (unit.hub) unit.hub.material.emissive.set(unit === r ? 0x004363 : 0x523212);
    }
    if (follow) closeUp(r);
    else render();
  }
  function closeUp(r) {
    anchored = true;
    yaw = r.kind === "tail" ? 2.8 : 0.43;
    // The four forward Lift + Cruise rotors sit below their supports.
    pitch = r.kind === "tail" ? 0.17 : r.kind === "lift" && r.number % 2 ? -1.03 : 1.06;
    const width = Math.min(1, camera.aspect);
    focus(
      r.node.getWorldPosition(new V()),
      (distance * width * 0.38) / Math.max(r.sweep, r.profile.limits[1] / 1000),
    );
  }
  function pick(e, objects) {
    const box = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      {
        x: (2 * (e.clientX - box.left)) / box.width - 1,
        y: 1 - (2 * (e.clientY - box.top)) / box.height,
      },
      camera,
    );
    return ray.intersectObjects(objects, true).find((hit) => hit.object.visible);
  }
  function unitAt(e) {
    const hit = pick(e, [current.body, current.structure.kit]);
    if (!hit) return;
    if (hit.object.name === "cf2_4" || hit.object.name === "电机饰环") {
      const p = current.body.worldToLocal(hit.point);
      return current.rotors.find(
        ({ node }) => Math.hypot(node.position.x - p.x, node.position.y - p.y) < 0.0034,
      );
    }
    // Only accept the visible end of this unit's own support. Never cast
    // through a wing or the fuselage to an occluded propeller.
    const support = /^Rotor_([1357])_Support$/.exec(hit.object.name);
    if (support && current.root.name === "EVT-02") {
      const r = current.rotors[Number(support[1]) - 1];
      const delta = current.body.worldToLocal(hit.point).sub(r.node.position);
      if (delta.length() < 0.55 && delta.cross(r.axis).length() < 0.28) return r;
    }
    return current.rotors[hit.object.userData.unit - 1];
  }
  canvas.ondblclick = (e) => {
    anchored = false;
    const hit = pick(e, [current.body, current.structure.kit]);
    if (hit) focus(hit.point, Math.max(zoom * 2, 2.5));
  };
  $("inspect").onclick = () => {
    anchored = false;
    const { root, body, rotors } = current;
    yaw = (free[root.name][0] * Math.PI) / 180;
    const target = new V();
    if (root.name === "UAV-01") {
      target.copy(body.localToWorld(new V(0, 0, 0.009 + body.getObjectByName("cf2_3").position.z)));
      pitch = 1.1;
    } else if (root.name === "EVT-01") {
      rotors[1].node.getWorldPosition(target);
      pitch = -0.35;
    } else {
      rotors[8].node.getWorldPosition(target);
      yaw = 2.53;
      pitch = 0.25;
    }
    focus(target, root.name === "EVT-01" ? 7 : root.name === "UAV-01" ? 3 : 3.4);
  };
  let drag;
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, move: e.button !== 0 || e.shiftKey, moved: false };
  };
  canvas.onpointerup = (e) => {
    const tap =
      drag && !drag.moved && !drag.move && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 4;
    drag = null;
    if (tap) {
      const r = unitAt(e);
      if (r) canvas.dispatchEvent(new CustomEvent("unitpick", { detail: r.number }));
    }
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(x, y) <= 4) return;
    anchored = false;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (drag.move) {
      const scale =
        (((2 * distance) / zoom) * Math.tan((camera.fov * Math.PI) / 360)) / canvas.clientHeight;
      pan.add(new V(-x, y, 0).applyQuaternion(camera.quaternion).multiplyScalar(scale));
    } else {
      yaw -= x * 0.008;
      pitch = T.MathUtils.clamp(pitch + y * 0.008, -1.57, 1.57);
      viewName("free");
    }
    render();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.001));
  };
  $("links").onchange = (e) => {
    updateDetails();
    render();
  };
  $("plus").onclick = () => setZoom(zoom * 1.2);
  $("minus").onclick = () => setZoom(zoom / 1.2);
  $("resetView").onclick = () => reset();
  $("spin").onclick = () => spin(!spinning);
  for (const b of $("views").children)
    b.onclick = () => {
      const name = b.dataset.view;
      if (!anchored || !selected || name === "free") return reset(name);
      [yaw, pitch] = views[name].map((x) => (x * Math.PI) / 180);
      viewName(name);
      render();
    };
  new ResizeObserver(resize).observe(canvas);
  return {
    thumbnails,
    highlight,
    closeUp,
    spin,
    show(id) {
      load(id);
      current.structure = createStructure(current);
      reset();
    },
    reframe(mode) {
      anchored = false;
      if (mode === "belly") {
        yaw = 0.89;
        pitch = -0.65;
        viewName("free");
      } else if (mode === "explode") {
        yaw = 0.66;
        pitch = 0.26;
        viewName("free");
      }
      if (current.structure.state.exploded || !spinning) spin(false);
      if (mode === "stock") {
        reset();
        return;
      }
      if (mode !== "edit" || zoom === 1) fit();
      if (mode === "belly") {
        const { root, body } = current;
        const target = {
          "UAV-01": [0, 0, -0.004],
          "EVT-01": [-0.4, 0, -1.8],
          "EVT-02": [3, 0, 0.6],
        }[root.name];
        if (current.structure.state.exploded)
          target[2] -= { "UAV-01": 0.014, "EVT-01": 1, "EVT-02": 0.7 }[root.name];
        const width = { "UAV-01": 0.06, "EVT-01": 5.0, "EVT-02": 5.8 }[root.name];
        focus(
          body.localToWorld(new V(...target)),
          (distance * Math.min(camera.aspect, 1) * 0.5) / width,
        );
        return;
      }
      render();
    },
    get model() {
      return current;
    },
    scene,
    camera,
    renderer,
  };
}
