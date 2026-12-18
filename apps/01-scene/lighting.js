// A single art-directed sun drives the sky, shadows, glazing and cockpit.
// All light calculations below are linear, before Three's output conversion.
function createLighting() {
  const direction = new T.Vector3();
  const pixels = new Uint8Array(256 * 256 * 4);
  let seed = 31;
  for (let i = 0; i < pixels.length; i++) {
    seed = (seed * 16807) % 2147483647;
    pixels[i] = seed & 255;
  }
  const noise = new T.DataTexture(pixels, 256, 256);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = T.LinearFilter;
  noise.minFilter = T.LinearMipMapLinearFilter;
  noise.generateMipmaps = noise.needsUpdate = true;
  const reflection = new T.WebGLRenderTarget(1, 1);
  const uniforms = {
    grainMap: { value: noise },
    lightDir: { value: direction },
    skyline: { value: scene.fog.color },
    zenith: { value: new T.Color() },
    daylight: { value: 1 },
    sunshine: { value: 1 },
    cabinDir: { value: new T.Vector3() },
    warmth: { value: 1 },
    lakeView: { value: reflection.texture },
    lakeProject: { value: new T.Matrix4() },
    seconds: { value: 0 },
  };
  const common = `
    uniform sampler2D grainMap;
    uniform vec3 cabinDir,lightDir, skyline, zenith;
    uniform float daylight, sunshine, warmth;
    float grain(vec2 uv){ return texture2D(grainMap, uv/256.).r; }
    float cloud(vec2 uv){
      return .44*grain(uv)+.26*grain(uv*2.15)+.16*grain(uv*4.4)
           + .09*grain(uv*9.1)+.05*grain(uv*19.);
    }
  `;
  const sky = new T.Mesh(
    new T.SphereGeometry(8500, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      uniforms,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        common +
        `
    varying vec3 ray;
    void main(){
      vec3 d = normalize(ray);
      float h = max(d.y,0.);
      float radius = length(d-lightDir);
      float facing = max(dot(d,lightDir),0.);
      float halo = exp(-radius*3.);
      vec3 base = mix(skyline,zenith,1.-exp(-h*6.25));
      vec3 blush = vec3(1.,.57,.05);
      base += sunshine*warmth*(vec3(.6,.26,-.19)*pow(facing,3.)*exp(-h*5.)+blush*halo*halo*.46);
      // Flatten the cloud layer toward the horizon, with thin broken edges.
      vec2 p = d.xz/(h+.065)*vec2(3.1,3.6);
      float n = cloud(p+vec2(6.,39.));
      float detail = cloud(p*4.6 + n*1.7);
      float body = n*.61+detail*.39;
      float cover = smoothstep(.51,.74,body+.17*(daylight-sunshine))*smoothstep(.01,.16,h);
      vec3 lit = mix(vec3(.009,.018,.044),vec3(.87,.91,1.),daylight);
      lit += vec3(.65,.08,-.38)*warmth*sunshine*(.24+facing);
      lit *= .62+sunshine*.46+1.55*(detail-.45);
      base = mix(base,lit,cover*(.51+.36*sunshine));
      base += sunshine*(1.-cover*.66)*(vec3(1.,.53,.18)*halo*halo*.85
        +vec3(1.,.8,.5)*(3.*exp(-radius*24.)+ 4.*(1.-smoothstep(.009,.012,radius))));
      gl_FragColor=vec4(base,1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  scene.add(sky, sun.target);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -2350,
    right: 2350,
    top: 1850,
    bottom: -1850,
    near: 10,
    far: 10500,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00009;
  sun.shadow.normalBias = 1.05;

  // Extend standard materials so fog, emissive windows and landing lights
  // keep the renderer's normal behaviour. Only water samples the mirror.
  const finish = {
    foliage: `
      float leaf = grain(litPoint.xz*.79 + litPoint.y*1.1);
      float transmission = smoothstep(-.43,.83,dot(N,lightDir)+.32*N.y);
      outgoingLight *= .56+.51*leaf;
      outgoingLight += sunshine*vec3(.35,.255,.007)*transmission*(.19+leaf)*smoothstep(-.64,.47,N.y);
    `,
    trim: `
      float fleck = grain((litPoint.xy+litPoint.zy)*490.)-.5;
      float edge = pow(1.-min(1.,abs(dot(N,V))),4.);
      float back = max(0.,dot(cabinDir,-V));
      float rim = smoothstep(-.3,.52,dot(N,cabinDir))+.55*back;
      outgoingLight += sunshine*vec3(1.,.43,.105)*rim*(edge*.62+.022*max(N.y,0.));
      outgoingLight*=1.+fleck*.51;
    `,
    tower: `
      float high = smoothstep(0.,155.,litPoint.y);
      // Glazing reflects a wide, vertically scattered strip of bright sky.
      float spec = max(0.,dot(R.xz/max(length(R.xz),.001),normalize(lightDir.xz)));
      float incidence = dot(N,lightDir);
      float litSide = smoothstep(-.17,.27,incidence);
      float tiles = diffuseColor.b;
      outgoingLight *= .63+.39*high;
      outgoingLight += daylight*vec3(.015,.04,.07)*(.25+high)*tiles;
      float band = .16+.84*exp(-abs(R.y-lightDir.y)*2.9);
      float gild = (.075+.53*tiles)*(.73+.65*high)*litSide;
      float haze = pow(max(dot(-V,lightDir),0.),5.)*smoothstep(130.,2800.,distance(cameraPosition,litPoint));
      outgoingLight += vec3(.21,.105,.025)*haze*sunshine;
      // Warm occupied rooms against cool reflected light after sunset.
      float rooms = grain(floor(vMapUv*vec2(16.,32.))+.5);
      outgoingLight += vec3(1.,.59,.18)*(1.-daylight)*tiles*smoothstep(.74,.99,rooms);
      outgoingLight += sunshine*vec3(1.,.46,.1)*gild*
        (.47+band*(.55*pow(spec,6.) + 2.5*pow(spec,52.) + 2.7*pow(spec,240.)));
    `,
    paint: `
      float edge = pow(1.-min(1.,abs(dot(N,V))),3.);
      float glint = max(0.,dot(R,lightDir));
      vec3 gold = mix(vec3(1.,.93,.82),vec3(1.,.54,.12),warmth);
      outgoingLight *= .40+.35*daylight;
      outgoingLight += sunshine*gold*(3.25*edge*(.34+max(dot(N,lightDir),0.))
                +.52*pow(glint,11.)+2.2*pow(glint,95.));
    `,
    canopy: `
      float edge = pow(1.-min(1.,abs(dot(N,V))),3.);
      vec3 reflected = mix(skyline,zenith,smoothstep(0.,.65,R.y));
      reflected += daylight*.39*smoothstep(.52,.69,cloud(R.xz*19.));
      float glint = max(0.,dot(R,lightDir));
      outgoingLight = outgoingLight*(.17+.24*daylight)+
        reflected*smoothstep(-.15,.04,R.y)*(.09+.49*edge)
        + sunshine*vec3(1.,.5,.19)*(.67*edge+pow(glint,10.)+3.*pow(glint,92.));
    `,
    water: `
      float wet = smoothstep(.105,.215,diffuseColor.b-diffuseColor.r);
      #ifdef OCEAN
        wet = 1.;
      #endif
      float grass = smoothstep(.02,.15,diffuseColor.g-diffuseColor.b);
      float mottle = grain(litPoint.xz*.025)*.44 + grain(litPoint.xz*.13)*.56;
      outgoingLight*=mix(vec3(1.),vec3(.92,1.,.61)*(.55+.68*mottle),grass);
      float shade = 1.-smoothstep(.0,.028,reflectedLight.directDiffuse.g);
      outgoingLight *= 1.-.37*shade*sunshine;
      if (wet>.001){
        vec4 projected = lakeProject*vec4(litPoint,1.);
        vec2 uv = .5+.5*projected.xy/projected.w;
        vec2 p = litPoint.xz;
        vec2 ripple = texture2D(grainMap,(p*vec2(.15,.69)+seconds*vec2(.31,.63))/256.).rg-.5;
        ripple += (texture2D(grainMap,(p*vec2(.38,1.15)-seconds*.7)/256.).gb-.5)*.66;
        vec3 mirrored = texture2D(lakeView,clamp(uv+ripple*vec2(.003,.026),.002,.998)).rgb;
        float facing = clamp(V.y,0.,1.);
        float fresnel = pow(1.-facing,3.);
        vec3 deep = vec3(.005,.074,.109)*(.1+.9*daylight);
        vec3 lake = mix(deep,mirrored*vec3(.68,.84,.93),.064+.61*fresnel);
        float flash = max(0.,dot(reflect(-V,normalize(vec3(ripple.x*.17,1.,ripple.y*.28))),lightDir));
        lake += sunshine*vec3(1.,.54,.19)*(.19*pow(flash,32.)+1.72*pow(flash,460.));
        lake *= (1.+ripple.g*.28)*(1.-.29*shade*sunshine);
        outgoingLight=mix(outgoingLight,lake,wet);
      }
    `,
  };
  function coat(material, kind) {
    material.customProgramCacheKey = () => "sun-" + kind;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      const water = kind === "water" || kind === "ocean";
      shader.vertexShader =
        "varying vec3 litPoint;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
        vec4 localPoint = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          localPoint = instanceMatrix*localPoint;
        #endif
        litPoint = (modelMatrix*localPoint).xyz;
        #include <project_vertex>`,
        );
      shader.fragmentShader =
        common +
        `
        varying vec3 litPoint;
        uniform sampler2D lakeView;
        uniform mat4 lakeProject;
        uniform float seconds;
      ` +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        vec3 V=normalize(cameraPosition-litPoint);
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 R=reflect(-V,N);
        ${kind === "ocean" ? "#define OCEAN" : ""}
        ${water ? finish.water : finish[kind]}
        #include <opaque_fragment>`,
        );
    };
    return material;
  }
  function waterSurface(mesh) {
    mesh.layers.set(1);
    mesh.receiveShadow = true;
    coat(mesh.material, urban ? "water" : "ocean");
  }
  camera.layers.enable(1);
  function setSky(clear, vis, time) {
    const day = T.MathUtils.smoothstep(6.8 - Math.abs(time - 12), 0, 1.65);
    const warm = T.MathUtils.smoothstep(Math.abs(time - 12), 0.18, 2.4);
    const direct = clear ? day : day * 0.045;
    const az = Math.atan((12 - time) * 1.18) + (12 - time) * 0.127;
    const alt = Math.max(
      0.035,
      (1.12 - 0.95 * warm - 0.021 * Math.abs(time - 12)) * (0.52 + 0.48 * day),
    );
    direction.set(
      Math.sin(az) * Math.cos(alt),
      Math.sin(alt),
      Math.cos(az) * Math.cos(alt),
    );
    uniforms.daylight.value = day;
    uniforms.sunshine.value = direct;
    uniforms.warmth.value = warm;
    scene.fog.density = (clear ? 1.34 : 1.65) / vis;
    scene.fog.color
      .set(0x122440)
      .lerp(new T.Color(clear ? 0xc2d6eb : 0xb3bfca), day)
      .lerp(new T.Color(0xff9260), clear ? day * (1 - day) * 2.5 : 0);
    uniforms.zenith.value
      .set(0x02081e)
      .lerp(new T.Color(clear ? 0x236fc9 : 0x5f768a), day);
    ambient.color.set(clear ? 0xbdd7ff : 0xe1edff);
    ambient.groundColor.set(0x8393a8);
    ambient.intensity = 0.32 + day * (clear ? 1.39 : 2.23);
    sun.color.set(0xfff6db).lerp(new T.Color(0xffbb65), warm);
    sun.intensity = 0.035 + day * (clear ? 3.65 : 0.24);
    renderer.shadowMap.needsUpdate = true;
    return day;
  }
  // Reproject the last reflected frame, avoiding a second full city draw
  // while hovering. Terrain is on layer 1 to prevent texture feedback.
  const mirror = new T.PerspectiveCamera(),
    forward = new T.Vector3(),
    lastEye = new T.Vector3(),
    lastRotation = new T.Quaternion();
  let lastFov = 0;
  function prepare(dt) {
    uniforms.seconds.value += dt;
    if (
      Math.hypot(pos.x - sun.target.position.x, pos.z - sun.target.position.z) >
      350
    ) {
      sun.target.position.set(
        Math.round(pos.x / 300) * 300,
        100,
        Math.round(pos.z / 300) * 300,
      );
      renderer.shadowMap.needsUpdate = true;
    }
    const dirty = renderer.shadowMap.needsUpdate;
    if (dirty)
      sun.position.copy(sun.target.position).addScaledVector(direction, 5200);
    const width = Math.ceil(renderer.domElement.width * 0.4),
      height = Math.ceil(renderer.domElement.height * 0.4);
    if (
      dirty ||
      width !== reflection.width ||
      height !== reflection.height ||
      camera.fov !== lastFov ||
      lastEye.distanceToSquared(camera.position) > 1 ||
      lastRotation.angleTo(camera.quaternion) > 0.004
    ) {
      reflection.setSize(width, height);
      lastEye.copy(camera.position);
      lastRotation.copy(camera.quaternion);
      lastFov = camera.fov;
      mirror.position.copy(camera.position);
      mirror.position.y = (urban ? 0 : -6) - camera.position.y;
      camera.getWorldDirection(forward);
      forward.y *= -1;
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.up.y *= -1;
      mirror.lookAt(forward.add(mirror.position));
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.updateMatrixWorld();
      uniforms.lakeProject.value.multiplyMatrices(
        mirror.projectionMatrix,
        mirror.matrixWorldInverse,
      );
      const visible = aircraft.group.visible,
        rain = precipitation.visible;
      aircraft.group.visible = precipitation.visible = false;
      sky.position.copy(mirror.position);
      renderer.setRenderTarget(reflection);
      renderer.render(scene, mirror);
      renderer.setRenderTarget(null);
      aircraft.group.visible = visible;
      precipitation.visible = rain;
    }
    sky.position.copy(camera.position);
  }
  return {
    setSky,
    coat,
    prepare,
    direction,
    waterSurface,
    cabinDir: uniforms.cabinDir.value,
  };
}
