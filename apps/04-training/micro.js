// +X nose, +Y port, +Z up. Scene IDs stay stable; the manufacturer's
// clockwise numbering begins at the front-right motor (see SOURCES.md).
function prepareMicro({ body, rotors }) {
  const T = THREE;
  const finish = {
    cf2_4: 0x91a3ae,
    cf2_6: 0xc9d6df,
  };
  for (const [name, color] of Object.entries(finish)) {
    const part = body.getObjectByName(name);
    part.material.color.set(color);
    if (name === "cf2_6") {
      const g = part.geometry,
        p = g.attributes.position;
      g.userData.source = p.array.slice();
      // Separate the white webs from a coplanar wedge on the arms.
      for (let i = 0; i < p.count; i++)
        if (Math.abs(p.getZ(i) - 0.004223) < 1e-7) p.setZ(i, 0.004258);
      p.needsUpdate = true;
    }
  }
  microHousing(body, rotors);
  const angles = [-36.70565, 28.58689, -44.56027, 44.96829];
  for (const [i, r] of rotors.entries()) {
    r.motor = 4 - i;
    r.sign = r.motor % 2 ? 1 : -1;
    r.heading = (angles[i] * Math.PI) / 180;
    const g = r.node.geometry,
      { position, normal } = g.attributes;
    r.node.material.color.set(0x384858);
    if (r.sign > 0) continue;
    // All four imported blades have the same handedness. Reflect only
    // the CW pair across its radial plane. Keep the raw mesh for overlay.
    g.userData.source = position.array.slice();
    g.userData.faces = g.index.array.slice();
    const c = Math.cos(2 * r.heading),
      s = Math.sin(2 * r.heading);
    for (const a of [position, normal]) {
      for (let k = 0; k < a.count; k++) {
        const x = a.getX(k),
          y = a.getY(k);
        a.setXY(k, c * x + s * y, s * x - c * y);
      }
      a.needsUpdate = true;
    }
    const idx = g.index.array;
    for (let j = 0; j < idx.length; j += 3) [idx[j + 1], idx[j + 2]] = [idx[j + 2], idx[j + 1]];
    g.index.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
}

// Closed display surfaces in native aircraft coordinates, authored in mm.
// A loft has one indexed ring per station and a fan at each end.
function microHousing(body, rotors) {
  const T = THREE;
  const center = rotors
    .reduce((p, r) => p.add(r.node.position), new T.Vector3())
    .multiplyScalar(250);
  function loft(name, color, stations, arms = false) {
    const xyz = [],
      index = [],
      steps = 64;
    const point = (x, y, z) => xyz.push((x + center.x) * 0.001, (y + center.y) * 0.001, z * 0.001);
    for (const dir of arms ? rotors : [null]) {
      const theta = dir
        ? Math.atan2(1000 * dir.node.position.y - center.y, 1000 * dir.node.position.x - center.x)
        : 0;
      const base = xyz.length / 3;
      for (const [h, a, b, shift = 0] of stations) {
        for (let j = 0; j < steps; j++) {
          const t = (2 * Math.PI * j) / steps,
            c = Math.cos(t),
            s = Math.sin(t);
          const n = arms ? 3.4 : 2.65,
            k = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n);
          if (arms)
            point(
              h * Math.cos(theta) - a * s * k * Math.sin(theta),
              h * Math.sin(theta) + a * s * k * Math.cos(theta),
              3.62 - b * c * k,
            );
          else point(shift + a * c * k, b * s * k * (1 - 0.065 * c), h);
        }
      }
      const top = base + steps * (stations.length - 1);
      for (let j = 0; j < steps; j++) {
        const next = (j + 1) % steps;
        for (let row = base; row < top; row += steps)
          index.push(
            row + j,
            row + next,
            row + j + steps,
            row + next,
            row + next + steps,
            row + j + steps,
          );
        if (j > 0 && next) index.push(base, base + next, base + j, top, top + j, top + next);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const material = new T.MeshPhongMaterial({
      color,
      shininess: 55,
      specular: 0x526375,
      side: T.DoubleSide,
    });
    const node = new T.Mesh(g, material);
    node.name = name;
    node.castShadow = node.receiveShadow = true;
    body.add(node);
    return material;
  }
  // The closed case replaces the electronics, including their undersides.
  for (const name of ["cf2_1", "cf2_2", "cf2_3", "cf2_5"]) {
    const mesh = body.getObjectByName(name);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  loft(
    "护臂",
    0x486078,
    [
      [10, 2.65, 1.2],
      [15, 2.65, 1.2],
      [22, 2.32, 1.09],
      [36.5, 2.23, 1.06],
      [42, 2.77, 1.13],
      [45.5, 2.78, 1.09],
    ],
    true,
  );
  loft("下壳", 0xc2d3df, [
    [2.573, 11.7, 11.8],
    [2.68, 12.6, 12.2],
    [3.32, 14.3, 13.2],
    [4.78, 15.35, 14.08],
    [5.45, 15.52, 14.28],
    [5.64, 15.35, 14.18],
  ]);
  const belt = loft("环形腰封", 0x102537, [
    [5.56, 15.15, 14.03],
    [5.92, 15.49, 14.25],
    [7.1, 15.98, 14.37],
    [8.2, 16.05, 14.3],
    [8.65, 15.84, 14.11],
  ]);
  const cover = loft("上壳", 0xe8f2fa, [
    [8.53, 15.82, 14.05],
    [8.76, 16.18, 14.42],
    [9.36, 16.12, 14.39],
    [10.8, 15.34, 13.94, -0.25],
    [12.95, 13.2, 12.61, -0.55],
    [14.04, 11.4, 11.42, -0.75],
    [14.91, 9.24, 9.79, -0.95],
    [15.48, 6.38, 7.26, -1],
    [15.71, 4.18, 4.9, -1],
    [15.82, 2, 2.6, -1],
    [15.85, 0.55, 0.65, -1],
  ]);
  // Paint on the shell itself so markings never float when exploded.
  function paint(material, code) {
    material.customProgramCacheKey = () => code;
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 shell;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nshell=position*1000.+vec3(.64073,.70395,0.);",
        );
      shader.fragmentShader =
        "varying vec3 shell;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          "#include <color_fragment>\n" + code,
        );
    };
  }
  paint(
    cover,
    `
   float side=abs(shell.y);
   float x=shell.x+.72*side;
   if(shell.z>14.8 && side<4.2 && x<3.65 && x>1.6) diffuseColor.rgb=vec3(.012,.25,.49);
   if(shell.z>14.8 && side<3.25 && x<.9 && x>-.65) diffuseColor.rgb=vec3(.013,.055,.10);
   if(shell.z<9.3)diffuseColor.rgb=vec3(.06,.23,.33);
 `,
  );
  paint(
    belt,
    `
   float u=abs(shell.y);
   if(shell.x>9. && length(vec2(max(u-7.,0.),shell.z-7.15))<.43) diffuseColor.rgb=vec3(.025,.86,1.);
   if(shell.x< -10. && u<4. && abs(shell.z-7.15)<.28)diffuseColor.rgb=vec3(.99,.16,.045);
 `,
  );
}

function microDetails(body, rotors, batch) {
  const motors = batch(body, "电机饰环"),
    silver = 0xb9c4c6,
    black = 0x16232b,
    copper = 0xdba23b;
  for (const { node } of rotors) {
    const x = node.position.x * 1000,
      y = node.position.y * 1000;
    for (const z of [5.04, 10.63]) motors.ring(x, y, z, 3.21, 0.44, 0x283944);
    motors.ring(x, y, 10.25, 3.15, 0.24, copper);
    motors.ring(x, y, 11, 3.04, 0.24, silver);
    motors.ring(x, y, 4.74, 3.93, 0.35, 0x354b59);
    motors.ring(x, y, 4.95, 3.73, 0.15, 0x718593);
    const cap = batch(node, "示意轴帽");
    cap.ring(0, 0, 0.025, 0.342, 3.6, silver);
    cap.ring(0, 0, 1.84, 0.72, 0.22, 0x1d2f39);
    cap.ring(0, 0, 1.966, 0.49, 0.086, silver);
    cap.box(0, 0, 2.008, 0.69, 0.13, 0.034, black);
    cap.finish(0.001);
  }
  motors.finish(0.001);
}
