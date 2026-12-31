// Assumed homogeneous panes, not measurements. Absorption in inverse metres.
const panes = {
  clear: { index: 1.5, thickness: 0.008, absorption: [4, 2, 3] },
  blue: { index: 1.52, thickness: 0.01, absorption: [63, 31, 17] },
};

// Unpolarized Fresnel, including incoherent internal bounces in a parallel slab.
function slab(cosine, { index: n, thickness, absorption }) {
  const ct = Math.sqrt(1 - (1 - cosine * cosine) / (n * n));
  const rs = ((cosine - n * ct) / (cosine + n * ct)) ** 2;
  const rp = ((n * cosine - ct) / (n * cosine + ct)) ** 2;
  const reflect = [],
    transmit = [];
  for (const k of absorption) {
    const a = Math.exp((-k * thickness) / ct);
    let r = 0,
      t = 0;
    for (const f of [rs, rp]) {
      const through = f === 1 ? 0 : ((1 - f) ** 2 * a) / (1 - (f * a) ** 2);
      t += through / 2;
      r += (f + through * f * a) / 2;
    }
    reflect.push(r);
    transmit.push(t);
  }
  return { reflect, transmit };
}

// Both the live readout and GPU lookup use the same slab calculation.
const steps = 1024;
function opticalTable(pane) {
  const data = new Float32Array((steps + 1) * 2 * 4);
  for (let i = 0; i <= steps; i++) {
    const { reflect, transmit } = slab(i / steps, pane);
    data.set(reflect, 4 * i);
    data.set(transmit, 4 * (steps + 1 + i));
  }
  const tex = new T.DataTexture(data, steps + 1, 2, T.RGBAFormat, T.FloatType);
  tex.needsUpdate = true;
  return tex;
}
const tables = {
  blue: opticalTable(panes.blue),
  clear: opticalTable(panes.clear),
};
// Airframe coordinates: +Y up, -Z forward. Two side panes meet a raked windshield.
const front = new T.Vector3(0, 0.79, -0.613).normalize();
const side = new T.Vector3(0.98, 0, -0.19).normalize();
const frontDistance = 0.62;
// Project the window divider through the two ends of the pillar in pilot.js.
const divider = new T.Vector3(0.77, -0.41, -0.96).cross(
  new T.Vector3(1.12, 0.56, -0.62),
);
function incidence(ray) {
  return Math.max(
    0,
    Math.abs(ray.x) * divider.x + ray.y * divider.y + ray.z * divider.z < 0
      ? ray.dot(front)
      : Math.abs(ray.x) * side.x + ray.z * side.z,
  );
}

const opticsShader = `
varying vec2 st;
uniform int deviceMode;
uniform vec4 nightSettings,sources[4];
uniform float imageAspect;
uniform sampler2D sensorImage,deviceMap,lensColor,lensDepth;
uniform vec4 lens;
uniform sampler2D frame, cabinLayer, panel, coefficients;
uniform mat3 toCabin;
uniform vec3 front,side,divider,sunEye,sunTint;
uniform float frontDistance,exposure,glare,gain,noise,fog,tick;
uniform vec2 halfFov;
uniform bool simulate,inCabin,glazed;
vec3 linearRGB(vec3 v){
 return mix(v/12.92,pow((v+.055)/1.055,vec3(2.4)),step(.04045,v));
}
vec3 displayRGB(vec3 v){
 return mix(12.92*v,1.055*pow(max(v,0.),vec3(1./2.4))-.055,step(.0031308,v));
}
// Reflect the sightline on the windshield and intersect the instrument plane
// using the panel dimensions and tilt in 01-scene/pilot.js.
vec3 reflectedScreen(vec3 d,float cosine){
 vec3 origin=d*frontDistance/max(cosine,.001);
 vec3 bounce=reflect(d,front);
 vec3 normal=vec3(0.,.30506,.95233);
 vec3 center=vec3(0.,-.48,-.986)+vec3(0.,-.00712,.01383);
 float denom=dot(bounce,normal);
 if(denom>=0.)return vec3(0.);
 float t=dot(center-origin,normal)/denom;
 if(t<=0.)return vec3(0.);
 vec3 delta=origin+t*bounce-center;
 vec2 uv=vec2(delta.x,dot(delta,vec3(0.,normal.z,-normal.y)))/vec2(1.39,.356)+.5;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec3(0.);
 return linearRGB(texture2D(panel,uv).rgb);
}
vec3 optics(vec3 background){
 vec3 eye=normalize(vec3((2.*st-1.)*halfFov,-1.));
 vec3 ray=toCabin*eye;
 float cf=dot(ray,front),cs=dot(vec3(abs(ray.x),ray.yz),side);
 bool windshield=dot(vec3(abs(ray.x),ray.yz),divider)<0.;
 float c=clamp(windshield?cf:cs,0.,1.);
 float u=(c*${steps}.+.5)/${steps + 1}.;
 vec3 R=texture2D(coefficients,vec2(u,.25)).rgb;
 vec3 T=texture2D(coefficients,vec2(u,.75)).rgb;
 vec3 interior=windshield?reflectedScreen(ray,cf):vec3(0.);
 vec3 result=linearRGB(background)*T+interior*R;
 // A visual forward-scattering lobe. Gate on the visible solar region to
 // avoid a glow through buildings, window frames and the instrument panel.
 if(sunEye.z<-.01 && exposure*glare>0.){
   vec2 uv=.5-.5*sunEye.xy/(sunEye.z*halfFov);
   if(all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))){
     vec3 sunPixel=texture2D(frame,uv).rgb;
     float visible=smoothstep(.72,.98,min(sunPixel.r,sunPixel.g))*(1.-texture2D(cabinLayer,uv).a);
     float a=max(0.,1.-dot(eye,sunEye));
     float halo=2.7*exp(-a/.0064)+.55*exp(-a/.0625);
     result+=sunTint*T*glare*exposure*visible*halo;
   }
 }
 return displayRGB(result);
}
// RGB is rendered anew with the effective optical projection. Depth is axial, in metres.
vec3 focused(){
 vec2 grid=nightSettings.zw;
 vec2 uv=(floor(st*grid)+.5)/grid;
 float depth=texture2D(lensDepth,uv).x;
 float z=lens.x*lens.y/(lens.y-depth*(lens.y-lens.x));
 float radius=min(11.,abs(1./z-1./lens.z)*lens.w);
 vec3 sum=texture2D(lensColor,uv).rgb;
 if(radius<.35)return displayRGB(sum);
 for(int i=0;i<16;i++){
   float a=float(i)*2.399963;
   vec2 shift=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/16.)*radius;
   sum+=texture2D(lensColor,uv+shift/grid).rgb;
 }
 return displayRGB(sum/17.);
}
vec3 feed(){
 vec3 result=vec3(.02,.09,.14);
 if(deviceMode==3){
   vec2 uv=(st-.5)*vec2(max(1.,halfFov.x/halfFov.y/1.5),max(1.,1.5*halfFov.y/halfFov.x))+.5;
   if(all(greaterThanEqual(uv,vec2(0.)))&&all(lessThanEqual(uv,vec2(1.))))result=texture2D(deviceMap,uv).rgb;
 }else{
 if(deviceMode==4){
   vec3 raw=nightSettings.z>0.?focused():texture2D(sensorImage,st).rgb;
   float l=dot(raw,vec3(.21,.72,.07));
   vec3 base=linearRGB(clamp(mix(vec3(l),raw,nightSettings.y),0.,1.));
   result=displayRGB(clamp(base*nightSettings.x,0.,1.));
 }else if(deviceMode==1){
   vec2 sampleCell=floor(st*nightSettings.xy);
   vec2 uv=(sampleCell+.5)/nightSettings.xy;
   float v=dot(texture2D(sensorImage,uv).rgb,vec3(.21,.72,.07));
   vec3 p=fract(vec3(sampleCell,tick)*.1031);
   p+=dot(p,p.yzx+33.33);
   float grain=fract((p.x+p.y)*p.z)-.5;
   float l=clamp(1.-exp(-v*nightSettings.z)+grain*nightSettings.w,0.,1.);
   result=vec3(.42,1.,.62)*l*(1.-.6*dot(st-.5,st-.5));
 }else{
   // Background is contextual only. Only the four projected sources carry temperatures.
   vec3 raw=texture2D(sensorImage,st).rgb;
   float v=dot(raw,vec3(.21,.72,.07));
   result=mix(vec3(.015,.035,.13),vec3(.39,.24,.56),v);
   for(int i=0;i<4;i++){
     vec4 src=sources[i];
     if(src.z<=0.)continue;
     float dist=length((st-src.xy)*vec2(imageAspect,1.))/src.z;
     float heat=clamp(src.w,0.,1.);
     vec3 color=mix(vec3(.08,.93,.99),vec3(1.,.28,.035),smoothstep(0.,.36,heat));
     color=mix(color,vec3(1.,1.,.64),smoothstep(.36,1.,heat));
     result=mix(result,color,1.-smoothstep(.48,1.3,dist));
     result+=color*.32*exp(-dist*dist*.44);
   }
 }
 }
 return result;
}
void main(){

 vec3 color=texture2D(frame,st).rgb;
 if(inCabin){
   vec4 cab=texture2D(cabinLayer,st);
   if(simulate && glazed && cab.a<1.)color=optics(color);
   color=mix(color,displayRGB(cab.rgb/max(cab.a,.001)),cab.a);
 }
 if(simulate){
   if(deviceMode>0)color=feed();
   if(deviceMode!=3){
   color=mix(color*gain,vec3(.84,.9,.95),fog);
   vec3 p=fract(vec3(gl_FragCoord.xy,tick)*.1031);
   p+=dot(p,p.yzx+33.33);
   float grain=fract((p.x+p.y)*p.z)-.5;
   color+=grain*noise*.65;
   }
 }
 gl_FragColor=vec4(color,1.);
}`;
