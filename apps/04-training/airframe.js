// Shared by the editor, wind tunnel and offline receivers. Native metres.
function buildAirframe(id, design) {
  const T = THREE,
    V = T.Vector3;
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
    if (colors) prepareMicro({ body, rotors });
    const box = new T.Box3().setFromObject(body, true);
    body.position.copy(box.getCenter(new V())).negate();
    root.updateMatrixWorld();
    const size = box.getSize(new V());
    const span = Math.max(size.x, size.z);
    const model = { root, body, rotors, size, span };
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

  const m = makeModel(id);
  if (design) {
    m.structure = createStructure(m);
    m.rotors.forEach((r, i) => installBlades(r, { ...design.rotors[i] }));
    m.structure.apply({ ...design.frame, ...design.requested });
    showFittings(m, true);
  }
  return m;
}
function showFittings(current, visible) {
  const V = THREE.Vector3,
    tau = 2 * Math.PI;
  for (const link of current.links) link.visible = visible;
  for (const r of current.rotors) {
    const links = r.node.children;
    const { style, count } = r.settings;
    r.stock.material.userData.radius ??= {};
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

function releaseAirframe(m) {
  m.structure?.dispose();
  for (const r of m.rotors) {
    if (r.node.geometry !== r.stock.geometry) r.stock.geometry.dispose();
    if (r.node.material !== r.stock.material) r.stock.material.dispose();
  }
  m.root.removeFromParent();
  m.root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
}
