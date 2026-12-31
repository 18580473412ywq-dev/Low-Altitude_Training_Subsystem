// Render between the outside world and the opaque airframe. Pane coordinates
// stay fixed to the aircraft, so the panel and pillars occlude the glass.
function buildGlass(screen) {
  const layer = new T.Scene(),
    canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext("2d"),
    film = new T.CanvasTexture(canvas);
  film.minFilter = T.LinearFilter;
  film.generateMipmaps = false;
  const uniforms = {
    film: { value: film },
    panel: { value: screen },
    pose: { value: new T.Matrix3() },
    aspect: { value: 1 },
    sunLocal: { value: lighting.cabinDir },
    glare: { value: 0 },
    reflection: { value: 0 },
    mist: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    uniforms,
    vertexShader: `varying vec2 coord;
 void main(){coord=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 coord;
 uniform sampler2D film,panel;
 uniform mat3 pose;
 uniform float aspect,glare,reflection,mist;
 uniform vec3 sunLocal;
 void main(){
 vec3 ray=normalize(pose*vec3(coord*vec2(aspect,1.)*.6494076,-1.));
 bool front=-ray.z>abs(ray.x)*.87;
 vec2 st=front?ray.xy/(-ray.z):vec2(ray.z*sign(ray.x),ray.y)/abs(ray.x);
 vec2 uv=st/vec2(2.44,1.22)+vec2(.5,.354);
 vec4 water=texture2D(film,front?uv:vec2(fract(uv.x*9.)*.11,fract(uv.y)));
 if(!front)water.a*=.76;
 float angle=distance(ray,sunLocal);
 float glow=glare*(.35*exp(-angle*4.)+.54*exp(-angle*13.)+.13*exp(-abs(angle-.14)*120.));
 float veil=.024+mist+glow;
 vec3 tone=vec3(.50,.70,.82)*(.024+mist)+vec3(1.,.82,.52)*glow;
 // Use the virtual sloped pane and display plane from the sensor demo.
 vec3 n=normalize(vec3(0.,.79,-.613));
 vec3 bounce=reflect(ray,n);
 vec3 hit=ray*.62/max(.001,dot(ray,n))-vec3(0.,-.487,-.972);
 vec3 axis=vec3(0.,.305,.952);
 float t=-dot(hit,axis)/min(-.001,dot(axis,bounce));
 vec3 delta=hit+t*bounce;
 vec2 q=vec2(delta.x,dot(delta,vec3(0.,.952,-.305)))/vec2(1.39,.356)+.5;
 if(front&&t>0.&&all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)))){
 vec3 light=texture2D(panel,q).rgb;
 float w=reflection*max(light.r,max(light.g,light.b));
 tone+=w*light;veil+=w;
 }
 float a=water.a+(1.-water.a)*veil;
 gl_FragColor=vec4((water.rgb*water.a+tone*(1.-water.a))/max(.001,a),clamp(a,0.,1.));
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  layer.add(quad);
  const drops = [];
  let last = "",
    phase = 0,
    angle = -1.43,
    cleared = 0;
  function reset() {
    last = "";
    phase = 0;
    angle = -1.43;
    cleared = 0;
    drops.length = 0;
  }
  function add() {
    drops.push({
      x: Math.random() * 1536,
      y: Math.random() * 768,
      r: 1 + Math.random() ** 2 * 5,
      v: Math.random() ** 4,
    });
  }
  const bead = document.createElement("canvas");
  bead.width = bead.height = 32;
  const b = bead.getContext("2d"),
    g = b.createRadialGradient(14, 12, 1, 16, 16, 15);
  g.addColorStop(0, "#badfff14");
  g.addColorStop(0.63, "#86b4c749");
  g.addColorStop(0.85, "#152d45ab");
  g.addColorStop(1, "#daeeff4d");
  b.fillStyle = g;
  b.beginPath();
  b.arc(16, 16, 15, 0, 7);
  b.fill();
  b.fillStyle = "#ffffffd0";
  b.beginPath();
  b.ellipse(11, 8, 5, 2, -0.6, 0, 7);
  b.fill();
  function animate(dt) {
    const wet = weather === "雨" || weather === "雪",
      snow = weather === "雪";
    const running = power && flightDeck.wipe;
    if (last === weather && !wet && !running && !phase) return;
    if (last !== weather) {
      drops.length = 0;
      last = weather;
      if (wet) for (let i = 0; i < 1200; i++) add();
    }
    ctx.clearRect(0, 0, 1536, 768);
    if (wet) for (let j = 0; j < dt * 360 && drops.length < 2050; j++) add();
    const speed = Math.min(90, velocity.length());
    const wind = flightDeck.wind;
    const cross = wind.x * Math.cos(yaw) + wind.z * Math.sin(yaw);
    // Substeps keep the entire swept sector clear at slow frame rates.
    const steps = Math.max(1, Math.ceil(dt * 60));
    for (let step = 0; step < steps; step++) {
      const prev = angle;
      if (running || phase) {
        phase += (dt / steps) * 4.1;
        if (phase >= Math.PI * 2) phase = running ? phase - Math.PI * 2 : 0;
        angle = -1.43 * Math.cos(phase);
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const p = drops[i],
          ds = dt / steps;
        p.y += ds * (snow ? 3 : 10 + p.v * 69 - speed * 2.1);
        p.x += ds * ((p.x - 768) * speed * 0.003 * p.v + cross * 3);
        const a = Math.atan2(p.x - 768, 697 - p.y),
          r = Math.hypot(p.x - 768, 697 - p.y);
        const swept =
          prev !== angle &&
          r < 588 &&
          r > 55 &&
          a > Math.min(prev, angle) - 0.02 &&
          a < Math.max(prev, angle) + 0.02;
        if (swept || p.y < 0 || p.y > 768 || p.x < 0 || p.x > 1536) {
          drops[i] = drops.at(-1);
          drops.pop();
          if (swept) cleared++;
        }
      }
    }
    ctx.fillStyle = "#e5f3ffac";
    for (const { x, y, r, v } of drops) {
      if (snow) {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.67, 0, 7);
        ctx.fill();
      } else ctx.drawImage(bead, x - r, y - r, r * 2, r * (2 + v * 1.6));
    }
    if (running || phase) {
      ctx.save();
      ctx.translate(768, 697);
      ctx.rotate(angle);
      ctx.fillStyle = "#0a1521";
      ctx.fillRect(-5, -586, 10, 521);
      ctx.fillRect(-8, -246, 16, 246);
      ctx.fillStyle = "#567088";
      ctx.fillRect(-4, -582, 2, 511);
      ctx.fillRect(-6, -244, 3, 244);
      ctx.restore();
    }
    film.needsUpdate = true;
  }
  function render(eye) {
    uniforms.pose.value.setFromMatrix4(eye.matrixWorld);
    uniforms.aspect.value = eye.aspect;
    uniforms.glare.value = weather === "晴" ? sun.intensity / 3.7 : 0;
    uniforms.reflection.value = power
      ? sun.intensity < 0.1
        ? 0.22
        : 0.085
      : 0;
    uniforms.mist.value =
      { 晴: 0, 阴: 0.018, 雨: 0.047, 雪: 0.08, 雾: 0.19 }[weather] +
      flightDeck.wind.fog * 0.0015;
    renderer.render(layer, eye);
  }
  return {
    reset,
    render,
    animate,
    get count() {
      return drops.length;
    },
    get cleared() {
      return cleared;
    },
    get phase() {
      return phase;
    },
  };
}
