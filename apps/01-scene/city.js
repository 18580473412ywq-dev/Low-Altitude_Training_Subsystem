// Local east / south grid, metres. Source, licence and packing format in prepare-city.py.
const city =
  urban &&
  (() => {
    const tile = 2000,
      left = -36000,
      top = -44000,
      right = 130000,
      bottom = 26000;
    const starts = {
      air: [-5030, 242, 4300, -46, "深圳湾 · 春笋"],
      ground: [-4950, 2.39, 4500, 0, "H01 起降坪"],
      futian: [5890, 390, 2570, -27, "福田 · 平安中心"],
      luohu: [10050, 320, 1320, 37, "罗湖 · 京基"],
      park: [-6200, 315, 1080, -72, "南山科技园"],
      airport: [-21100, 325, -6900, -24, "宝安机场"],
      north: [2460, 355, -5950, 6, "龙华 · 北站"],
      light: [-10060, 400, -22200, 15, "光明"],
      east: [23200, 435, -18400, -10, "龙岗"],
      ping: [36200, 450, -14900, -20, "坪山"],
      port: [28250, 368, 380, -10, "盐田港"],
      bayview: [47000, 460, 6400, 14, "大鹏湾"],
      shenshan: [108000, 590, -28200, 10, "深汕"],
      edge: [0, 420, -37980, 0, "边界附近"],
    };
    const blocks = new Map(),
      live = new Map(),
      navImage = new Image();
    let grid,
      bytes,
      ready = false;
    function height(x, z) {
      if (!grid) return 0;
      const u = T.MathUtils.clamp((x - left) / 100, 0, 1659.999),
        v = T.MathUtils.clamp((z - top) / 100, 0, 699.999);
      const a = Math.floor(u),
        b = Math.floor(v),
        i = b * 1661 + a;
      // Match the two triangles in the rendered terrain cell.
      const fx = u - a,
        fz = v - b;
      if (fx + fz <= 1)
        return grid[i] * (1 - fx - fz) + grid[i + 1] * fx + grid[i + 1661] * fz;
      return (
        grid[i + 1662] * (fx + fz - 1) +
        grid[i + 1661] * (1 - fx) +
        grid[i + 1] * (1 - fz)
      );
    }
    function margin(p) {
      return Math.min(p.x - left, right - p.x, p.z - top, bottom - p.z) - 6000;
    }
    function constrain(p, v) {
      const x = clamp(p.x, left + 4000, right - 4000),
        z = clamp(p.z, top + 4000, bottom - 4000);
      if (x !== p.x) v.x = 0;
      if (z !== p.z) v.z = 0;
      p.x = x;
      p.z = z;
      if (mode === "T" || mode === "L") return;
      const floor = height(p.x, p.z) + 5;
      if (p.y < floor) {
        p.y = floor;
        v.y = Math.max(0, v.y);
      }
    }
    function nav(c, x, z, scale) {
      if (!ready) return;
      c.drawImage(
        navImage,
        x(left),
        z(top),
        (right - left) * scale,
        (bottom - top) * scale,
      );
      if (scale > 0.026) {
        c.save();
        for (const b of live.values()) {
          const px = x(b.i * tile),
            pz = z(b.j * tile),
            s = tile * scale;
          if (px > 640 || pz > 285 || px + s < 0 || pz + s < 40) continue;
          c.drawImage(
            b.group.children[0].material.map.image,
            px,
            pz,
            s + 0.5,
            s + 0.5,
          );
        }
        c.fillStyle = "#03214078";
        c.fillRect(0, 40, 640, 245);
        c.restore();
      }
    }
    let pendingPoint = null;
    function place(el, x, z) {
      el.style.left = ((x - left) / (right - left)) * 100 + "%";
      el.style.top = ((z - top) / (bottom - top)) * 100 + "%";
    }
    function track() {
      place($("mapPlane"), pos.x, pos.z);
      $("mapPlane").style.transform =
        "translate(-50%,-50%) rotate(" + yaw + "rad)";
      $("mapStatus").textContent =
        Math.round(velocity.length()) + " m/s　" + Math.round(pos.y) + " m";
    }
    function mark(key, point = starts[key]) {
      pendingPoint = point ? { key, point } : null;
      $("mapCancel").disabled =
        $("mapConfirm").disabled =
        $("mapPin").hidden =
          !point;
      for (const b of $("places").children)
        b.classList.toggle("active", b.dataset.start === key);
      if (!point) {
        $("destination").textContent = "点击地图或选择下方地点，再确认传送";
        return;
      }
      const [x, y, z, , title] = point;
      place($("mapPin"), x, z);
      $("destination").textContent =
        title +
        (key === "point"
          ? "　X " + Math.round(x) + "　Z " + Math.round(z)
          : "") +
        (key === "ground" ? "　地面" : "　高度 " + Math.round(y) + " m");
    }
    function transfer() {
      if (!pendingPoint || !$("cityMap").open || globalThis.flightDeck?.lesson)
        return;
      globalThis.flightDeck?.admission?.cancel();
      const { key, point } = pendingPoint;
      if (key === "point") {
        starts.point = point;
        if (!$("start").querySelector('[value="point"]'))
          $("start").add(new Option("自选位置", "point"));
      }
      $("start").value = key;
      spawn();
      $("cityMap").close();
    }
    function toggleMap() {
      const dialog = $("cityMap");
      if (dialog.open) return dialog.close();
      if (!ready || globalThis.flightDeck?.lesson) return;
      mark(null);
      drag = null;
      const c = $("overview").getContext("2d");
      c.drawImage(navImage, 0, 0, 1660, 700);
      const point = (x, z, color, r) => {
        c.fillStyle = color;
        c.strokeStyle = "#10202e";
        c.lineWidth = 3;
        c.beginPath();
        c.arc((x - left) / 100, (z - top) / 100, r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      };
      c.lineWidth = 2;
      c.strokeStyle = "#afc3cf";
      c.setLineDash([9, 8]);
      c.strokeRect(60, 60, 1540, 580);
      c.setLineDash([]);
      c.font = 'bold 23px "Microsoft Yahei"';
      c.lineJoin = "round";
      for (const [key, [x, , z, , title]] of Object.entries(starts)) {
        if (["point", "edge", "ground", "park", "north"].includes(key))
          continue;
        const px = (x - left) / 100,
          pz = (z - top) / 100;
        point(x, z, "#ffffff", 5);
        const offset =
          { futian: 48, luohu: -25, port: 40, air: 48 }[key] || -14;
        const tx = px + ({ air: -89, futian: -22, luohu: 0 }[key] || 9);
        c.lineWidth = 6;
        c.strokeStyle = "#11283b";
        c.strokeText(title.split(" · ")[0], tx, pz + offset);
        c.fillStyle = "#ffffff";
        c.fillText(title.split(" · ")[0], tx, pz + offset);
      }
      point(target.x, target.z, "#43fff7", 11);
      track();
      dialog.showModal();
    }
    function setup() {
      document.title = "深圳低空巡航 · 飞行训练";
      $("cityName").textContent = "深圳低空";
      $("cityLoad").hidden = false;
      const select = $("start");
      select.replaceChildren();
      for (const [key, [, , , , name]] of Object.entries(starts)) {
        select.add(new Option(name, key));
        const btn = document.createElement("button");
        btn.textContent = name;
        btn.dataset.start = key;
        btn.onclick = () => mark(key);
        $("places").append(btn);
      }
      select.add(new Option("切换到海湾", "bay"));
      $("mapOpen").onclick = toggleMap;
      $("mapClose").onclick = toggleMap;
      $("mapCancel").onclick = () => mark(null);
      $("mapConfirm").onclick = transfer;
      $("overview").onclick = (e) => {
        const r = e.target.getBoundingClientRect();
        const x = clamp(
          left + ((right - left) * (e.clientX - r.left)) / r.width,
          left + 6000,
          right - 6000,
        );
        const z = clamp(
          top + ((bottom - top) * (e.clientY - r.top)) / r.height,
          top + 6000,
          bottom - 6000,
        );
        mark("point", [x, Math.max(650, height(x, z) + 250), z, 0, "自选位置"]);
      };
    }
    async function load(src = "assets/shenzhen.js") {
      const script = document.createElement("script");
      script.src = src;
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
      const raw = atob(window.shenzhenData);
      delete window.shenzhenData;
      const compressed = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) compressed[i] = raw.charCodeAt(i);
      const buffer = await new Response(
        new Blob([compressed])
          .stream()
          .pipeThrough(new DecompressionStream("gzip")),
      ).arrayBuffer();
      grid = new Uint16Array(buffer, 0, 1661 * 701);
      bytes = new DataView(buffer);
      let p = grid.byteLength;
      const len = bytes.getUint32(p, true);
      p += 4;
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(buffer, p, len)], { type: "image/png" }),
      );
      p += len;
      navImage.src = url;
      await navImage.decode();
      URL.revokeObjectURL(url);
      while (p < buffer.byteLength) {
        const i = bytes.getInt8(p),
          j = bytes.getInt8(p + 1),
          length = bytes.getUint32(p + 2, true);
        p += 6;
        blocks.set(i + "," + j, [p, p + length]);
        p += length;
      }
      ready = true;
    }
    async function start() {
      try {
        await load();
        spawn();
        update(pos, true);
        $("mapTools").hidden = false;
        $("cityLoad").hidden = true;
      } catch (err) {
        console.error(err);
        $("cityLoad").innerHTML =
          '深圳地图未能加载，请检查离线包是否完整。　<a style="color:cyan" href="?bay">进入海湾场景</a>';
      }
    }
    function unpack(i, j) {
      const data = blocks.get(i + "," + j),
        rows = {};
      if (!data) return rows;
      let [p, end] = data;
      while (p < end) {
        const kind = String.fromCharCode(bytes.getUint8(p)),
          value = bytes.getUint16(p + 1, true),
          n = bytes.getUint16(p + 3, true);
        p += 5;
        const points = [];
        for (let k = 0; k < n; k++, p += 4)
          points.push([
            bytes.getInt16(p, true) * 0.5,
            bytes.getInt16(p + 2, true) * 0.5,
          ]);
        (rows[kind] ??= []).push([value, points]);
      }
      return rows;
    }
    const walls = new T.MeshLambertMaterial({
      map: windows,
      emissiveMap: windows,
      emissive: 0xffedc6,
      vertexColors: true,
      side: T.DoubleSide,
    });
    const offices = new T.MeshLambertMaterial({
      map: facade,
      emissiveMap: facade,
      emissive: 0x94c9ff,
      vertexColors: true,
      side: T.DoubleSide,
    });
    lighting.coat(offices, "tower");
    lighting.coat(walls, "tower");
    const roof = new T.MeshLambertMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    });
    const streetLight = new T.PointsMaterial({
      size: 3.2,
      color: 0xffcf84,
      transparent: true,
      depthWrite: false,
    });
    const leaves = lighting.coat(new T.MeshLambertMaterial(), "foliage");
    const shared = new Set([
      leaves,
      walls,
      offices,
      roof,
      tower,
      plain,
      lit,
      streetLight,
    ]);
    const land = "#91ac78",
      sea = "#238fa9";
    function surface(rows, near, i, j) {
      const size = near ? 1024 : 256;
      return texture(size, size, (c) => {
        c.scale(size / tile, size / tile);
        c.fillStyle = rows.O ? sea : land;
        c.fillRect(0, 0, tile, tile);
        c.lineJoin = "round";
        c.lineCap = "round";
        function path(pts) {
          c.beginPath();
          for (let k = 0; k < pts.length; k++) c.lineTo(...pts[k]);
        }
        for (const [kind, color] of [
          ["W", sea],
          ["I", land],
          ["A", "#b7b8a8"],
          ["G", "#679456"],
          ["L", sea],
          ["U", land],
        ]) {
          c.fillStyle = color;
          for (const [, pts] of rows[kind] || []) {
            path(pts);
            c.fill();
          }
        }
        for (const [w, pts] of rows.S || []) {
          path(pts);
          c.lineWidth = w;
          c.strokeStyle = sea;
          c.stroke();
        }
        const homes = ["B", "J", "K", "D", "F"].flatMap((k) => rows[k] || []);
        for (const [h, pts] of homes) {
          path(pts);
          c.closePath();
          c.lineWidth = near ? 18 : 32;
          c.fillStyle = c.strokeStyle = "#bcbdb3";
          c.stroke();
          c.fill();
        }
        const roads = rows.R || [];
        for (const [w, pts] of roads) {
          path(pts);
          c.lineWidth = w + 3;
          c.strokeStyle = "#d2c8ae";
          c.stroke();
        }
        for (const [w, pts] of roads) {
          path(pts);
          c.lineWidth = w;
          c.strokeStyle = w > 10 ? "#485561" : "#67747a";
          c.stroke();
        }
        if (near)
          for (const [w, pts] of roads) {
            if (w < 9) continue;
            path(pts);
            c.setLineDash(w > 20 ? [24, 18] : [8, 8]);
            c.lineWidth = w > 20 ? 2 : 1.15;
            c.strokeStyle = w > 20 ? "#ffffff" : "#efe0a8";
            c.stroke();
          }
        c.setLineDash([]);
        if (near)
          for (const [w, pts] of roads) {
            if (w < 9 || w >= 20) continue;
            for (let k = 1; k < pts.length; k++) {
              const [x, z] = pts[k - 1],
                [u, v] = pts[k];
              const d = Math.hypot(x - u, z - v);
              c.save();
              c.translate(x, z);
              c.rotate(Math.atan2(v - z, u - x));
              for (let a = 16; a < d; a += 42) {
                c.fillStyle = ["#dde8ec", "#263649", "#e2dfcb", "#9c5245"][
                  Math.abs(Math.floor(x + a + z)) % 4
                ];
                c.fillRect(a, (a % 4 ? 1 : -1) * w * 0.26, 5, 2.5);
              }
              c.restore();
            }
          }
        if (near) {
          let n = Math.abs(i * 109 + j * 257) + 91;
          const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
          for (let a = 0; a < 15000; a++) {
            const x = random() * 2000,
              z = random() * 2000;
            c.fillStyle = a % 2 ? "#ffffff14" : "#00202d12";
            c.fillRect(x, z, rows.O ? 17 : 5, 2);
          }
        }
      });
    }
    // Batch extruded footprints by surface type, preserving the plan and local scale.
    function batch() {
      const xyz = [],
        uv = [],
        rgb = [],
        indices = [];
      function face(points, tex, color, tri) {
        const offset = xyz.length / 3;
        for (const p of points) {
          xyz.push(...p);
          rgb.push(color.r, color.g, color.b);
        }
        uv.push(...tex);
        for (const v of tri) indices.push(v + offset);
      }
      function build(parent, mat) {
        if (!xyz.length) return;
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
        g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
        g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        const mesh = new T.Mesh(g, mat);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
      }
      return { face, build };
    }
    function* buildings(rows, ox, oz, near) {
      for (const kind of ["B", "J", "K", "F", "D"])
        for (const [h, pts] of rows[kind] || []) {
          if (pts.length < 3 || (!near && h < 8)) continue;
          let x0 = Infinity,
            z0 = Infinity,
            x1 = -Infinity,
            z1 = -Infinity;
          for (const [x, z] of pts) {
            x0 = Math.min(x, x0);
            x1 = Math.max(x, x1);
            z0 = Math.min(z, z0);
            z1 = Math.max(z, z1);
          }
          const cx = (x0 + x1) / 2,
            cz = (z0 + z1) / 2,
            y = height(ox + cx, oz + cz);

          yield { kind, pts, h, x0, x1, z0, z1, cx, cz, y };
        }
    }
    function towerProfile(kind) {
      const round = kind === "J";
      const levels = round
        ? [
            [0, 32],
            [0.16, 35],
            [0.48, 33],
            [0.74, 27],
            [0.89, 18],
            [0.97, 9],
            [1, 2],
          ]
        : kind === "K"
          ? [
              [0, 44],
              [0.65, 37],
              [0.88, 31],
              [0.94, 25],
              [1, 4],
            ]
          : [
              [0, 36],
              [0.87, 32],
              [0.97, 24],
              [1, 9],
            ];
      const sides = round ? 32 : 8;

      return { levels, sides, round };
    }
    // Yield the same near-field outlines even before the visual tile is uploaded.
    function* buildingData(i, j) {
      const ox = i * tile,
        oz = j * tile;
      for (const b of buildings(unpack(i, j), ox, oz, true)) {
        yield {
          x: b.cx + ox,
          z: b.cz + oz,
          base: b.y,
          h: b.h,
          points: b.pts.map(([x, z]) => [x + ox, z + oz]),
          profile: b.kind === "B" ? null : towerProfile(b.kind),
        };
      }
    }
    function landmark(group, kind, x, y, z, h) {
      const { levels, sides, round } = towerProfile(kind);
      const g = new T.LatheGeometry(
        levels.map(([u, r]) => new T.Vector2(r, u * h)),
        sides,
      );
      const uv = g.attributes.uv;
      for (let n = 0; n < uv.count; n++)
        uv.setXY(n, uv.getX(n) * 6, g.attributes.position.getY(n) / 110);
      const skin = lighting.coat(tower.clone(), "tower");
      skin.color.setHex(round ? 0x7eb4c5 : 0x90aec6);
      const core = new T.Mesh(g, skin);
      core.castShadow = core.receiveShadow = true;
      core.onBeforeRender = () =>
        (skin.emissiveIntensity = tower.emissiveIntensity);
      core.position.set(x, y, z);
      group.add(core);
      const ribs = [],
        bands = [];
      for (let a = 0; a < sides; a++) {
        const t = (a * Math.PI * 2) / sides;
        const at = ([u, r], angle) => [
          x + (r + 0.5) * Math.sin(angle),
          y + u * h,
          z + (r + 0.5) * Math.cos(angle),
        ];
        for (let l = 1; l < levels.length; l++) {
          const lo = levels[l - 1],
            hi = levels[l];
          ribs.push(...at(lo, t), ...at(hi, t));
          bands.push(...at(hi, t), ...at(hi, t + (Math.PI * 2) / sides));
        }
      }
      const frame = new T.BufferGeometry();
      frame.setAttribute(
        "position",
        new T.Float32BufferAttribute([...ribs, ...bands], 3),
      );
      group.add(
        new T.LineSegments(
          frame,
          new T.LineBasicMaterial({
            color: round ? 0x83c1cf : 0xe7eef5,
            transparent: true,
            opacity: round ? 0.32 : 1,
          }),
        ),
      );
      if (!round) {
        for (let a = 0; a < 8; a++) {
          const t = (a * Math.PI) / 4;
          for (let l = 1; l < levels.length; l++) {
            const [lo, r0] = levels[l - 1],
              [hi, r1] = levels[l];
            const bar = new T.Mesh(
              new T.CylinderGeometry(
                1.25,
                1.75,
                Math.hypot((hi - lo) * h, r1 - r0),
                5,
              ),
              new T.MeshLambertMaterial({ color: 0xeaf0f2 }),
            );
            const d = new T.Vector3(
              Math.sin(t) * (r1 - r0),
              (hi - lo) * h,
              Math.cos(t) * (r1 - r0),
            );
            bar.quaternion.setFromUnitVectors(
              new T.Vector3(0, 1, 0),
              d.normalize(),
            );
            bar.position.set(
              x + (r1 + r0) * 0.5 * Math.sin(t),
              y + (hi + lo) * h * 0.5,
              z + (r1 + r0) * 0.5 * Math.cos(t),
            );
            group.add(bar);
          }
        }
      }
    }

    function build(i, j, near) {
      const ox = i * tile,
        oz = j * tile,
        rows = unpack(i, j),
        group = new T.Group();
      group.position.set(ox, 0, oz);
      const gridGeo = new T.PlaneGeometry(tile, tile, 20, 20);
      gridGeo.rotateX(-Math.PI / 2);
      gridGeo.translate(tile / 2, 0, tile / 2);
      const vertices = gridGeo.attributes.position;
      const hues = [];
      for (let n = 0; n < vertices.count; n++) {
        const x = vertices.getX(n) + ox,
          z = vertices.getZ(n) + oz;
        const h = height(x, z);
        vertices.setY(n, h);
        const f = Math.min(1, h / 180);
        hues.push(1 - f * 0.61, 1 - f * 0.35, 1 - f * 0.47);
      }
      gridGeo.setAttribute("color", new T.Float32BufferAttribute(hues, 3));
      gridGeo.computeVertexNormals();
      const map = surface(rows, near, i, j);
      map.wrapS = map.wrapT = T.ClampToEdgeWrapping;
      const terrain = new T.Mesh(
        gridGeo,
        new T.MeshLambertMaterial({ map, vertexColors: true }),
      );
      lighting.waterSurface(terrain);
      group.add(terrain);
      const deck = globalThis.flightDeck?.sites?.find((s) => s.rooftop);
      const stone = batch(),
        glass = batch(),
        lids = batch();
      let n = Math.abs(i * 827 + j * 41) + 11;
      const random = () => (n = (n * 16807) % 2147483647) / 2147483647;
      for (const { kind, pts, h, x0, x1, z0, z1, cx, cz, y } of buildings(
        rows,
        ox,
        oz,
        near,
      )) {
        if (kind !== "B") {
          landmark(group, kind, cx, y, cz, h);
          continue;
        }
        const outline =
          near || h > 70
            ? pts
            : [
                [x0, z0],
                [x1, z0],
                [x1, z1],
                [x0, z1],
              ];
        const base = y > 0 ? y - 30 : 0;
        const high = y + h,
          office = h > 85 || (h > 42 && random() > 0.58);
        const color = new T.Color(
          office
            ? [0xe3f8ff, 0xd6e6ef, 0x9fd7ee][Math.floor(random() * 3)]
            : [0xfff2df, 0xf2f6ff, 0xd4e5e8, 0xffdfbe, 0xe5ecfa][
                Math.floor(random() * 5)
              ],
        );
        color.multiplyScalar(0.76 + random() * 0.43);
        const lid = new T.Color(
          [0xc7cbca, 0xb4c2c5, 0xd1cfc4, 0xa9b6bb][Math.floor(random() * 4)],
        );
        for (let k = 0; k < outline.length; k++) {
          const [x, z] = outline[k],
            [u, v] = outline[(k + 1) % outline.length];
          const width = Math.hypot(u - x, v - z) / (office ? 48 : 26),
            rows = (high - base) / (office ? 108 : 69);
          (office ? glass : stone).face(
            [
              [x, base, z],
              [u, base, v],
              [u, high, v],
              [x, high, z],
            ],
            [0, 0, width, 0, width, rows, 0, rows],
            color,
            [0, 1, 2, 0, 2, 3],
          );
        }
        const triangles = T.ShapeUtils.triangulateShape(
          outline.map(([x, z]) => new T.Vector2(x, z)),
          [],
        );
        lids.face(
          outline.map(([x, z]) => [x, high, z]),
          new Array(outline.length * 2).fill(0),
          lid,
          triangles.flat(),
        );
        if (near && x1 - x0 > 135 && z1 - z0 > 90) {
          // Add shallow roof skylights within large halls.
          const footprint = new Path2D();
          for (const [x, z] of pts) footprint.lineTo(x, z);
          const ctx = map.image.getContext("2d");
          for (let x = x0 + 20; x < x1 - 20; x += 38)
            for (let z = z0 + 18; z < z1 - 18; z += 28) {
              const corners = [
                [x - 14, z - 6],
                [x + 14, z - 6],
                [x + 14, z + 6],
                [x - 14, z + 6],
              ];
              if (
                corners.every(([u, v]) =>
                  ctx.isPointInPath(footprint, u * 0.512, v * 0.512),
                )
              )
                lids.face(
                  corners.map(([u, v]) => [u, high + 0.55, v]),
                  [0, 0, 0, 0, 0, 0, 0, 0],
                  new T.Color(0x6f90a4),
                  [0, 1, 2, 0, 2, 3],
                );
            }
        }
        // A training helipad replaces the generic rooftop plant on its host tower.
        if (
          deck &&
          Math.hypot(deck.pad.x - cx - ox, deck.pad.z - cz - oz) < 0.1
        )
          continue;
        if (near && h > 20 && x1 - x0 > 12 && z1 - z0 > 12) {
          const a = Math.min(9, (x1 - x0) * 0.17),
            b = Math.min(7, (z1 - z0) * 0.17);
          const corners = [
            [cx - a, cz - b],
            [cx + a, cz - b],
            [cx + a, cz + b],
            [cx - a, cz + b],
          ];
          const cap = high + Math.min(5, h * 0.055);
          lids.face(
            corners.map(([x, z]) => [x, cap, z]),
            [0, 0, 0, 0, 0, 0, 0, 0],
            new T.Color(0xe3e5df),
            [0, 1, 2, 0, 2, 3],
          );
          for (let k = 0; k < 4; k++) {
            const [x, z] = corners[k],
              [u, v] = corners[(k + 1) % 4];
            lids.face(
              [
                [x, high, z],
                [u, high, v],
                [u, cap, v],
                [x, cap, z],
              ],
              [0, 0, 0, 0, 0, 0, 0, 0],
              new T.Color(0x89979d),
              [0, 1, 2, 0, 2, 3],
            );
          }
        }
      }
      stone.build(group, walls);
      glass.build(group, offices);
      lids.build(group, roof);
      if (near) {
        const trees = [],
          lamps = [];
        const ctx = map.image.getContext("2d");
        const pixels = ctx.getImageData(0, 0, 1024, 1024).data;
        function plant(x, z) {
          if (x < 0 || x >= 2000 || z < 0 || z >= 2000 || trees.length >= 2400)
            return;
          const a = 4 * (Math.floor(z * 0.512) * 1024 + Math.floor(x * 0.512));
          if (
            pixels[a + 1] - pixels[a] > 18 &&
            pixels[a + 1] - pixels[a + 2] > 25
          )
            trees.push([x, z]);
        }
        // Seed the verge, skipping water, paved areas and building footprints.
        for (const [w, pts] of rows.R || []) {
          if (w < 9 || w >= 20) continue;
          for (let j = 1; j < pts.length; j++) {
            const [x, z] = pts[j - 1],
              [u, v] = pts[j];
            const len = Math.hypot(u - x, v - z);
            for (let along = 10; along < len; along += 22) {
              const side = (random() > 0.5 ? -1 : 1) * (w * 0.5 + 6);
              const lx = x + ((u - x) * along - (v - z) * side) / len,
                lz = z + ((v - z) * along + (u - x) * side) / len;
              plant(lx, lz);
              if (lx >= 0 && lx < tile && lz >= 0 && lz < tile)
                lamps.push(lx, height(ox + lx, oz + lz) + 7, lz);
            }
          }
        }
        for (let k = 0; k < 780; k++) plant(random() * 2000, random() * 2000);
        for (const [, pts] of rows.G || []) {
          const path = new Path2D();
          for (const [x, z] of pts) path.lineTo(x, z);
          const xs = pts.map((p) => p[0]),
            zs = pts.map((p) => p[1]);
          const x0 = Math.max(0, Math.min(...xs)),
            z0 = Math.max(0, Math.min(...zs)),
            x1 = Math.min(2000, Math.max(...xs)),
            z1 = Math.min(2000, Math.max(...zs));
          if (x0 >= x1 || z0 >= z1) continue;
          const c = ctx;
          for (
            let k = 0;
            k < ((x1 - x0) * (z1 - z0)) / 560 && trees.length < 2100;
            k++
          ) {
            const x = x0 + random() * (x1 - x0),
              z = z0 + random() * (z1 - z0);
            if (c.isPointInPath(path, x * 0.512, z * 0.512)) plant(x, z);
          }
        }
        if (lamps.length) {
          const lights = new T.BufferGeometry();
          lights.setAttribute(
            "position",
            new T.Float32BufferAttribute(lamps, 3),
          );
          group.add(new T.Points(lights, streetLight));
        }
        if (trees.length) {
          // An uneven crown breaks up the sunlit outline. Reuse the same
          // geometry in the shadow pass and rotate each instance.
          const crown = new T.IcosahedronGeometry(1, 1);
          const v = crown.attributes.position;
          for (let k = 0; k < v.count; k++) {
            const p = new T.Vector3().fromBufferAttribute(v, k);
            p.multiplyScalar(
              0.94 + 0.18 * Math.sin(p.x * 72 + p.z * 31 + p.y * 59),
            );
            v.setXYZ(k, p.x, p.y, p.z);
          }
          crown.computeVertexNormals();
          const vegetation = new T.InstancedMesh(crown, leaves, trees.length);
          trees.forEach(([x, z], k) => {
            const w = 3.2 + random() * 4.6;
            // Soft contact shade under the canopy, including cloudy weather.
            ctx.fillStyle = "#1027214a";
            ctx.beginPath();
            ctx.arc(x, z, w * 1.18, 0, 2 * Math.PI);
            ctx.fill();
            vegetation.setMatrixAt(
              k,
              new T.Matrix4()
                .makeRotationY(k * 2.4)
                .scale(new T.Vector3(w, w * (0.97 + 0.45 * random()), w * 0.87))
                .setPosition(x, height(ox + x, oz + z) + w, z),
            );
            vegetation.setColorAt(
              k,
              new T.Color([0x3a8157, 0x397657, 0x689949, 0x4a904f][k % 4]),
            );
          });
          vegetation.castShadow = vegetation.receiveShadow = true;
          group.add(vegetation);
        }
      }
      scene.add(group);
      return { i, j, near, group };
    }
    function drop(key) {
      const obj = live.get(key);
      if (!obj) return;
      scene.remove(obj.group);
      obj.group.traverse((m) => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) m.dispose();
        if (m.material && !shared.has(m.material)) {
          if (m.material.map !== facade) m.material.map?.dispose();
          m.material.dispose();
        }
      });
      live.delete(key);
    }
    let pending = [];
    let lastX = Infinity,
      lastZ = Infinity;
    function update(p, force = false) {
      if (!ready) return;
      streetLight.opacity = wall.emissiveIntensity * 1.7;
      streetLight.visible = streetLight.opacity > 0.02;
      walls.emissiveIntensity = wall.emissiveIntensity * 0.64;
      offices.emissiveIntensity = tower.emissiveIntensity;
      if (force || Math.hypot(p.x - lastX, p.z - lastZ) > 320) {
        lastX = p.x;
        lastZ = p.z;
        pending = [];
        const x = Math.floor(p.x / tile),
          z = Math.floor(p.z / tile);
        for (const [key, b] of live)
          if (
            Math.hypot((b.i + 0.5) * tile - p.x, (b.j + 0.5) * tile - p.z) >
            9250
          )
            drop(key);
        for (let i = x - 4; i <= x + 4; i++)
          for (let j = z - 4; j <= z + 4; j++) {
            const d = Math.hypot(
                (i + 0.5) * tile - p.x,
                (j + 0.5) * tile - p.z,
              ),
              key = i + "," + j;
            if (d > 8350 || i < -18 || i >= 65 || j < -22 || j >= 13) continue;
            const old = live.get(key);
            const near = d < (old?.near ? 3300 : 2800);
            if (!old || near !== old.near) pending.push({ key, i, j, near, d });
          }
        pending.sort((a, b) => b.d - a.d);
      }
      const start = performance.now();
      while (pending.length) {
        const { key, i, j, near } = pending.pop();
        drop(key);
        live.set(key, build(i, j, near));
        if (near || !pending.length) renderer.shadowMap.needsUpdate = true;
        if (
          performance.now() - start > 7 &&
          (!pending.length || pending.at(-1).d > 3400)
        )
          break;
      }
    }
    return {
      buildingData,
      load,
      setup,
      start,
      update,
      starts,
      toggleMap,
      track,
      margin,
      nav,
      constrain,
      height,
      live,
      get pending() {
        return pending.length;
      },
      get ready() {
        return ready;
      },
    };
  })();
