"use strict";
// ── Ground, road surface and water ─────────────────────────────────────
// The road is painted per pixel from the distance field, so kerbs, lines
// and tarmac edges stay razor sharp at any distance.
// Lite looks the noise up in a small texture instead of working it out per pixel
const noiseTex = (() => {
    const N = 256, d = new Uint16Array(N * N), fr = (v) => v - Math.floor(v);
    for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
            let a = fr(x * 123.34), b = fr(y * 456.21);
            const k = a * (a + 45.32) + b * (b + 45.32);
            a += k;
            b += k;
            d[y * N + x] = THREE.DataUtils.toHalfFloat(fr(a * b));
        }
    const t = new THREE.DataTexture(d, N, N, THREE.RedFormat, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
})();
const GLSL_NOISE = `
#ifdef LITE
uniform sampler2D tNoise;
float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return texture2D(tNoise, (i+f+.5)/256.).r; }
#else
float gh(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y); }
#endif
#ifdef LITE
float gf(vec2 p){ return gn(p)*.62+gn(p*2.03+17.)*.38; }
#else
float gf(vec2 p){ return gn(p)*.5+gn(p*2.03+17.)*.27+gn(p*4.1+31.)*.15+gn(p*8.3+5.)*.08; }
#endif
float patchy(vec2 p){ return smoothstep(.5,.62,gf(p*.045)+(gn(p*.6)-.5)*.13); }`;
const terrU = {
    tNoise: { value: noiseTex },
    tAlb: { value: null }, tNrm: { value: null }, tTrack: { value: null }, tSkid: { value: null }, tHeight: { value: null },
    uHalf: { value: 7.5 }, uLen: { value: 300 }, uLay: { value: new THREE.Vector4() }, uTint: { value: new V3() }, uAlt: { value: new V3() },
    uRock: { value: new V3() }, uSnow: { value: 999 }, uWaterY: { value: 0 }, uWet: { value: 0 }, uKerb: { value: new V3() }, uMesa: { value: 0 },
    uArrow: { value: -53 }, uPit: { value: new THREE.Vector4() }, uPitB: { value: new THREE.Vector4(0, 0, 1, 0) }, uPitC: { value: [0, 1, 2, 3].map(() => new V3(1, 1, 1)) },
    uSurf: { value: 0 }, uVerge: { value: 1 }, uRoad: { value: new V3() }, tLamp: { value: null }, uLamp: { value: new V3() }, uMot: { value: new THREE.Vector4(-999, 1, -999, 1) }, uMotTop: { value: 0 },
    uGrid: { value: GRID_SLOTS.map(([s, w]) => new THREE.Vector2(s, w)) }, uTime,
};
const ROAD_FN = `
uniform sampler2D tTrack; uniform float uLen, uHalf; uniform vec4 uPit, uPitB; // start, length, inner wall from, to; side, width, taper, wall
vec4 roadAt(vec2 P){ // manual bilinear: distances blend, arc length unwraps
  vec2 q = P*${(SDF_N / MAP_SIZE).toFixed(4)} - .5; ivec2 i = ivec2(floor(q)); vec2 f = fract(q);
  if (any(lessThan(i, ivec2(0))) || any(greaterThan(i, ivec2(${SDF_N - 2})))) return vec4(30.,0.,0.,0.);
  vec4 a=texelFetch(tTrack,i,0), b=texelFetch(tTrack,i+ivec2(1,0),0), c=texelFetch(tTrack,i+ivec2(0,1),0), d=texelFetch(tTrack,i+ivec2(1,1),0);
  b.y += uLen*floor((a.y-b.y)/uLen+.5); c.y += uLen*floor((a.y-c.y)/uLen+.5); d.y += uLen*floor((a.y-d.y)/uLen+.5);
  // two legs of road meet here: blend the distance, take the rest from the nearest cell
  if (max(max(abs(b.y-a.y),abs(c.y-a.y)),abs(d.y-a.y)) > 3.) { vec4 n = f.x<.5 ? (f.y<.5?a:c) : (f.y<.5?b:d); n.y = mod(n.y,uLen);
    return vec4(mix(mix(abs(a.x),abs(b.x),f.x),mix(abs(c.x),abs(d.x),f.x),f.y), n.y, n.z, n.w); }
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
// pit lane: how far along, how far out, and distance to the edge of its tarmac
vec3 pitAt(vec4 rd){
  if (uPitB.x == 0.) return vec3(0.,0.,9.);
  float ds = mod(rd.y-uPit.x, uLen), w = rd.x*uPitB.x; if (ds > uPit.y) return vec3(ds,w,9.);
  float e = smoothstep(0.,uPitB.z,ds)*(1.-smoothstep(uPit.w,uPit.y,ds)), rim = smoothstep(0.,7.,ds)*smoothstep(0.,7.,uPit.y-ds);
  float o = mix(uHalf-.3, uPitB.w-.3+uPitB.y*e, rim), i = ds > uPit.z && ds < uPit.w ? uPitB.w+.1 : uHalf-.15;
  return vec3(ds, w, max(i-w, w-o)); }`;
const terrMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
terrMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, terrU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec3 vWn;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = position; vWn = normal;");
    sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
precision highp sampler2DArray;
varying vec3 vWp; varying vec3 vWn;
uniform sampler2DArray tAlb, tNrm; uniform sampler2D tSkid; uniform vec4 uLay; uniform vec3 uTint, uAlt, uRock, uKerb; uniform float uSnow, uWaterY, uWet, uMesa, uTime, uSurf, uVerge; uniform vec3 uRoad, uLamp; uniform sampler2D tLamp; uniform vec4 uMot; uniform float uMotTop; uniform vec2 uGrid[${FIELD}]; uniform vec3 uPitC[4]; uniform float uArrow;
${GLSL_NOISE}${ROAD_FN}
vec4 gAlb; vec4 gNrm;
void lay(vec2 uv, float l, vec3 tint, float w, float far){
  if (w < .004) return;
  vec4 a = texture(tAlb, vec3(uv,l)), a2 = texture(tAlb, vec3(uv*.19+.37,l));
  vec4 n = texture(tNrm, vec3(uv,l));
#ifdef LITE
  vec4 n2 = n;
#else
  vec4 n2 = texture(tNrm, vec3(uv*.19+.37,l));
#endif
  float k = .35 + .4*far;
  gAlb += vec4(mix(a.rgb,a2.rgb,k)*tint, a.a)*w; gNrm += mix(n,n2,k*.8)*w; }
float line(float d, float half_, float aa){ return 1.-smoothstep(half_-aa, half_+aa, abs(d)); }`)
        .replace("#include <map_fragment>", `
vec2 P = vWp.xz;
#ifdef MOTORWAY
// open the hillside where the tunnels go in
if (min(abs(P.y-11.), abs(P.y-189.)) < .75 && vWp.y < uMotTop && min(abs(P.x-uMot.x)-uMot.y, abs(P.x-uMot.z)-uMot.w) < .9) discard;
#endif
vec3 Ng = normalize(vWn); float dist = length(vWp - cameraPosition), far = smoothstep(18., 110., dist);
vec4 rd = roadAt(P); float d = abs(rd.x);
float aa = max(.012, fwidth(P.x)*.5+fwidth(P.y)*.5);
gAlb = vec4(0.); gNrm = vec4(0.);
float ns = gn(P*2.3), mac = gf(P*.02+7.), mid = gn(P*.23);
bool loose = uSurf > .5; // snow and dirt have no paint, and a ragged edge
float edge = uHalf + (loose ? (gn(P*.9)-.5)*1.1+(gn(P*3.1)-.5)*.5-.1 : (gn(P*1.7)-.5)*.16);
float tar = 1.-smoothstep(edge-aa-(loose?.3:0.), edge+aa+(loose?.35:.03), d);
float kerbW = rd.z > .5 ? 1. : 0.;
float kerb = kerbW * smoothstep(uHalf-.02-aa, uHalf-.02+aa, d) * (1.-smoothstep(uHalf+.85-aa, uHalf+.85+aa, d));
vec3 pp = pitAt(rd); float pitT = 1.-smoothstep(-aa, aa+.03, pp.z+(gn(P*1.7)-.5)*.1);
// the motorway: mu across the nearest carriageway, mh half its width
bool nearSide = abs(P.x-uMot.x)-uMot.y < abs(P.x-uMot.z)-uMot.w; float mu = P.x-(nearSide?uMot.x:uMot.z), mh = nearSide?uMot.y:uMot.w;
float mot = (1.-smoothstep(mh-aa, mh+aa+.03, abs(mu)+(gn(P*1.7)-.5)*.1))*step(1.5,P.y)*step(P.y,198.5);
float solid = max(max(max(tar, kerb), pitT), mot);
float pud = 0., paint = 0., rubber = 0., ice = 0.;
if (solid < .999) {
  float slope = 1.-Ng.y;
  float wS = smoothstep(.13,.3, slope + (ns-.5)*.09);
  float wSnow = smoothstep(uSnow-3., uSnow+5., vWp.y + (mac-.5)*26. - slope*20.) * (1.-smoothstep(.13,.27,slope+(gf(P*.05)-.5)*.3));
  float wSh = 1.-smoothstep(uWaterY+.12, uWaterY+.62, vWp.y+(ns-.5)*.3);
  float wA = patchy(P);
  float verge = smoothstep(uHalf+2.2, uHalf+.3, d + (ns-.5)*1.5) * .85;
  vec2 uv = P*.235;
  float r = 1.;
  lay(uv, uLay.w, vec3(1.)*mix(.62,1.,smoothstep(uWaterY-.05,uWaterY+.4,vWp.y)), wSh, far); r -= wSh;
  lay(uv*.8, 4., vec3(1.), r*wSnow, far); r *= 1.-wSnow;
  if (wS*r > .004) {
    vec2 suv = abs(Ng.x) > abs(Ng.z) ? vWp.zy : vWp.xy; float sc = mix(.13, .045, smoothstep(60.,200.,dist));
    vec3 t = uRock; if (uMesa > 0.) t *= mix(vec3(.72,.66,.62), vec3(1.2,1.12,1.02), smoothstep(.3,.7, gn(vec2(vWp.y*.42 + gn(P*.03)*2., 3.))*.65 + gn(vec2(vWp.y*1.7,9.))*.35));
    lay(mix(uv*.6, suv*sc, smoothstep(.16,.4,slope)), uLay.z, t, r*wS, far); r *= 1.-wS;
  }
  lay(uv, uVerge, vec3(.92), r*verge, far); r *= 1.-verge;
  lay(uv, uLay.y, uAlt, r*wA, far); r *= 1.-wA;
  lay(uv, uLay.x, uTint, r, far);
  gAlb.rgb *= .78 + mac*.5; gAlb.rgb *= mix(vec3(1.), vec3(1.1,1.02,.84), smoothstep(.42,.7,mid)*.5);
  if (uWet > 0.) gAlb.rgb *= .72;
}
if (solid > .001) {
  vec4 g0 = gAlb, n0 = gNrm; gAlb = vec4(0.); gNrm = vec4(0.);
  lay(P*.95, 6., vec3(1.), 1., max(far, .25)); gAlb.rgb = mix(gAlb.rgb, vec3(.078,.077,.076), .4);
  vec3 c = gAlb.rgb, raw = c;
  // age: patches, long seams, dust drifting in from the verge
  c *= .8 + gf(P*.35)*.42; c *= mix(1., .82, smoothstep(.6,.63,gn(vec2(rd.y*.09, floor(rd.x*.27))))*.6);
  float seam = line(fract(rd.x/3.7+.5)*3.7-1.85, .02, aa)*.35 + line(gn(P*.55)-.5, .006, .006)*.3*step(.55, gn(P*.13));
  c *= 1.-seam*(1.-far);
  // racing groove, darker and smoother where everyone drives
  float gr = exp(-pow((rd.x-rd.w)/2.1, 2.)); rubber = gr*(.75+.25*gn(vec2(rd.y*.4,rd.x*3.)));
  c *= 1.-.36*rubber;
  c = mix(c, vec3(.16,.13,.095), smoothstep(uHalf-2.4,uHalf+.1,d+(ns-.5)*1.4)*.34*(1.-pitT*.8)*(1.-uWet*.6));
  float wear = .55+.45*smoothstep(.2,.6,gn(P*7.)*.6+gn(P*1.3)*.4);
  paint = line(d-(uHalf-.42), .085, aa)*wear;
  if (pp.z < .5 && (pp.x < uPit.z || pp.x > uPit.w)) paint *= step(.5, fract(rd.y*.4)); // broken where the slip roads join
  float s0 = rd.y - uLen*step(uLen*.5, rd.y);
  for (int i=0;i<${FIELD};i++) { vec2 b = vec2(s0-uGrid[i].x, rd.x-uGrid[i].y*uHalf*.36);
    float box = max(line(b.x-1.75,.07,aa)*step(abs(b.y),.95), line(abs(b.y)-.95,.06,aa)*step(abs(b.x-1.2),.55)); paint = max(paint, box*mix(.75,1.,wear)); }
  if (mot > .001) {
    vec3 m = mix(raw*(.85+.3*gf(P*.35)), vec3(.15,.149,.145)*(.8+.34*gf(P*vec2(.5,.09))), .55); float lw = mh*.31, l = abs(abs(mu)-lw*(abs(mu)>lw?2.:0.));
    m *= 1.-.2*exp(-pow((l-.62)/.34,2.)); m *= 1.-.25*line(abs(mu)-lw-.22, .03, aa);
    // the near edge line breaks off where the slip roads run in
    float mp = max(line(mu-(mh-.42), .1, aa), line(mu+(mh-.42), .1, aa)*(nearSide ? smoothstep(uHalf-.75, uHalf-.6, d) : 1.));
    mp = max(mp, line(abs(mu)-lw, .09, aa)*step(fract(P.y/9.), .4))*wear; c = mix(c, m, mot); paint = mix(paint, mp, mot); rubber *= 1.-mot;
  }
  if (loose) {
    float pk = pitT*smoothstep(uHalf-.1,uHalf+.1,d); vec3 c0 = c; vec4 gn0 = gNrm; gAlb = vec4(0.); gNrm = vec4(0.); paint = 0.;
    float o = rd.x-rd.w+(gn(vec2(rd.y*.07,2.))-.5)*1.2, w1 = gf(vec2(rd.y*.12, rd.x*1.4));
    float rut = exp(-pow((abs(o)-.62)/.3,2.)) + .55*exp(-pow((abs(o-1.9)-.62)/.3,2.)) + .45*exp(-pow((abs(o+2.1)-.62)/.34,2.)); rut = clamp(rut*(.45+w1),0.,1.);
    if (uSurf < 1.5) { // snow driven hard, polished to ice where everyone goes
      lay(P*.3, 4., vec3(.86,.9,.96), 1., max(far,.3)); c = gAlb.rgb*(.86+.2*gf(P*.8));
      ice = clamp(gr*smoothstep(.38,.62,gf(P*.21+5.)+.12*rut)+rut*.35,0.,1.); c = mix(c, vec3(.3,.42,.52)*(.8+.5*gf(P*1.7)), ice*.8); c *= 1.-.24*rut; c *= mix(vec3(1.), vec3(.8,.87,.96), smoothstep(uHalf+.2, uHalf-1.4, d));
    } else {
      lay(P*.62, 1., uRoad, 1., max(far,.3)); c = gAlb.rgb*(.72+.62*gf(P*.33));
      c = mix(c, c*vec3(1.28,1.24,1.18), gr*.6*(1.-rut)); c *= 1.-.36*rut; c *= .86+.28*smoothstep(.55,.8,gn(P*4.7));
    }
    gNrm.xy = mix(gNrm.xy, vec2(.5), ice*.8); rubber *= .3; c = mix(c, c0, pk); gNrm = mix(gNrm, gn0, pk); ice *= 1.-pk;
  }
  c = mix(c, vec3(.74,.74,.7), paint*.9);
  if (abs(s0) < .95 && d < uHalf-.1) { vec2 q = vec2(s0+.9, rd.x)/.6; float ck = mod(floor(q.x)+floor(q.y),2.); c = mix(c, mix(vec3(.02),vec3(.8,.8,.77),ck), step(abs(s0),.9)*mix(.72,.95,wear)); paint = 1.; }
  if (pitT > .001 && d > uHalf) {
    float ds = pp.x, w = pp.y-uPitB.w, L = float(${PIT.box}), b0 = ds-float(${PIT.first}), pl = 0.;
    c *= mix(1., 1.3, smoothstep(3.7,4.1,w)); // the boxes are concrete
    if (b0 > -.1 && b0 < L*4.+.1) {
      float k = clamp(floor(b0/L),0.,3.), l = b0-(k+.5)*L; vec2 q = abs(vec2(l, w-${PIT.stall.toFixed(2)}))-vec2(2.05,.95);
      float bd = length(max(q,0.))+min(max(q.x,q.y),0.)-.3; vec3 tc = uPitC[int(k)];
      c = mix(c, tc*.55+.05, (1.-smoothstep(-aa,aa,bd))*.62*wear);
      pl = max(line(bd,.075,aa), line(w-3.95,.05,aa)*step(.45,fract(ds*.5)));
      pl = max(pl, line(abs(l)-L*.5,.05,aa)*step(3.95,w));
      pl = max(pl, line(l-1.78,.07,aa)*step(abs(w-${PIT.stall.toFixed(2)}),.55)); // stop line under the nose
    }
    // hatching in front of and behind the inner wall
    float n1 = uPit.z-ds, n2 = ds-uPit.w, nn = n1 > 0. ? n1 : n2;
    if (nn > 0. && nn < 9.) { float hw = (uPitB.w-uHalf-.5)*(1.-nn/9.); float m = d-(uPitB.w+uHalf)*.5-.1; float ins = step(abs(m), hw*.5); pl = max(pl, ins*(1.-smoothstep(.22-aa,.22+aa, abs(fract((ds+(n1>0.?1.:-1.)*abs(m))*.7)-.5)))); pl = max(pl, line(abs(m)-hw*.5,.05,aa)); }
    c = mix(c, vec3(.76,.76,.72), pl*wear*.92); paint = max(paint, pl*wear);
  }
  // the way in: an arrow, then a broken line that fences off a lane and bends in to the wall
  float pa = pp.x > uLen*.5 ? pp.x-uLen : pp.x;
  if (uPitB.x != 0. && pa > uArrow-1. && pa < 12.) {
    float ln = max(uHalf-3.6, uHalf*.36+1.05), g = 0.; // clear of the starting boxes
    if (pa < uArrow+7.) {
      vec2 q = vec2(pa-uArrow, pp.y-(ln+uHalf-.4)*.5); // along from the tail, across from the middle of the lane
      float sh = max(abs(q.y)-.24, max(-q.x, q.x-4.)), hd = max(3.9-q.x, (q.x-6.2)*.38+abs(q.y)*.92);
      g = 1.-smoothstep(-aa, aa, min(sh,hd));
    } else if (pa > -28.) g = line(pp.y-mix(ln, (uPitB.w+uHalf)*.5+.1, smoothstep(-2.,13.,pa)), .085, aa)*step(.5, fract(rd.y*.4));
    // white would be lost on snow: they spray it blue there
    vec3 pc = uSurf > .5 && uSurf < 1.5 && d < uHalf ? vec3(.02,.13,.5) : vec3(.78,.78,.74);
    g *= wear; c = mix(c, pc, g*.95); paint = max(paint, g*.9);
  }
  if (uWet > 0.) { pud = smoothstep(.5,.66, gf(P*.16+3.)+ (1.-gr)*.05)*uWet*max(tar,mot); c *= mix(.62,.45,pud); }
  // kerbs: painted concrete with worn edges
  float st = fract(rd.y/3.2), sa = fwidth(rd.y)/3.2+.002; float red = smoothstep(.5-sa,.5+sa,st)-smoothstep(1.-sa,1.,st);
  vec3 kc = mix(vec3(.72,.71,.67), uKerb, red) * (.74+.26*gf(P*2.)) * (1.-.5*smoothstep(.42,.8,gf(P*.9+4.)+.25*rubber));
  float ridge = .5+.5*cos(rd.y*10.); kc *= mix(1.,.8+.2*ridge,1.-far);
  float kk = smoothstep(uHalf-.02-aa, uHalf-.02+aa, d)*(1.-smoothstep(uHalf+.85-aa, uHalf+.85+aa, d)); c = mix(c, kc, kerbW*kk);
  float sk = texture2D(tSkid, P/${MAP_SIZE}.).r; c *= 1.-(loose?.42:.8)*sk; if (!loose) rubber = max(rubber, sk);
  gAlb = mix(g0, vec4(c,1.), solid); gNrm = mix(n0, gNrm, solid);
  // contact shade where grass meets the tarmac
  if (!loose) gAlb.rgb *= 1.-.35*exp(-abs(d-uHalf-kerbW*.85)*7.)*(1.-pitT)*(1.-mot);
}
diffuseColor.rgb = gAlb.rgb;`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = gNrm.z; roughnessFactor = mix(roughnessFactor, .62, max(rubber*.5,paint*.8)*solid);
if (uWet > 0.) roughnessFactor = mix(roughnessFactor*mix(1.,.62,solid), .035, pud);
roughnessFactor = mix(roughnessFactor, .2, ice*solid);`)
        .replace("#include <emissivemap_fragment>", "if (uLamp.x > 0.) totalEmissiveRadiance += diffuseColor.rgb*uLamp*texture2D(tLamp, P/200.).r;")
        .replace("#include <normal_fragment_maps>", `
{ vec2 t = (gNrm.xy*2.-1.) * mix(1.1,.35,far) * (1.-pud) * mix(1.,.55,solid); if (pud>0.) t += (vec2(gn(P*9.+uTime*2.),gn(P*9.-uTime*2.))-.5)*.02*pud;
  if (kerb > .5) t += normalize(vec2(1.))*0.;
  vec3 N = normalize(Ng + vec3(t.x,0.,t.y)); normal = normalize((viewMatrix*vec4(N,0.)).xyz); }`)
        // dry ground hardly mirrors the sky: lite reuses the soft light for its sheen
        .replace("#include <lights_fragment_maps>", `
#ifdef LITE
iblIrradiance += getIBLIrradiance(geometryNormal);
if (uWet > 0.) radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness); else radiance += iblIrradiance * RECIPROCAL_PI;
#else
#include <lights_fragment_maps>
#endif`)
        .replace("#include <aomap_fragment>", `{ float ao = mix(gNrm.w,1.,far*.6); reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao*mix(.55,1.,max(pud,solid*.6)); }`);
};

let terrGroup = null, waterMesh = null, trackTex = null, heightTex = null;
const waterU = { tNoise: terrU.tNoise, tHeight: { value: null }, tN: { value: null }, uCol: { value: new V3() }, uWaterY: terrU.uWaterY, uTime };
const waterMat = new THREE.MeshStandardMaterial({ roughness: 0.07, metalness: 0, transparent: true, color: 0xffffff });
waterMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = (modelMatrix*vec4(position,1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vWp; uniform sampler2D tHeight, tN; uniform vec3 uCol; uniform float uWaterY, uTime; ${GLSL_NOISE}`)
        .replace("#include <map_fragment>", `vec2 P = vWp.xz; vec2 hu = P/${MAP_SIZE}.; float inb = step(0.,hu.x)*step(hu.x,1.)*step(0.,hu.y)*step(hu.y,1.);
float dep = mix(3., uWaterY - texture2D(tHeight, hu*${((HN - 1) / HN).toFixed(6)}+${(0.5 / HN).toFixed(6)}).r, inb);
float sh2 = 1.-exp(-max(dep,0.)*1.5);
diffuseColor.rgb = mix(uCol*2.6+vec3(.02,.05,.04), uCol, sh2);
float foam = smoothstep(.34,.0,dep + sin(uTime*.8 + gn(P*.3)*6.)*.07) * smoothstep(.35,.7,gn(P*2.4+uTime*.25)*.6+gn(P*6.-uTime*.2)*.4);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8), foam*.75); diffuseColor.a = clamp(smoothstep(-.02,.1,dep)*(.55+.45*sh2)+foam*.3, 0., 1.);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.06,.7,foam);")
        .replace("#include <normal_fragment_maps>", `{ vec2 t = texture2D(tN,P*.07+uTime*vec2(.012,.018)).xy + texture2D(tN,P*.19-uTime*vec2(.02,.011)).xy + texture2D(tN,P*.017+uTime*.004).xy - 1.5;
float fd = length(vWp-cameraPosition); vec3 N = normalize(vec3(t.x,1.35+fd*.012,t.y)); normal = normalize((viewMatrix*vec4(N,0.)).xyz); }`);
};

function setGroundTextures() {
    const g = buildGroundArrays();
    terrU.tAlb.value = g.alb;
    terrU.tNrm.value = g.nrm;
    waterU.tN.value = waterNormalTex();
}

function buildTerrain() {
    const look = currentLevel.look;
    if (terrGroup) disposeTree(terrGroup);
    terrGroup = new THREE.Group();
    // field textures
    if (trackTex) trackTex.dispose();
    trackTex = new THREE.DataTexture(sdf, SDF_N, SDF_N, THREE.RGBAFormat, THREE.FloatType);
    trackTex.minFilter = trackTex.magFilter = THREE.NearestFilter;
    trackTex.needsUpdate = true;
    const hh = new Uint16Array(HN * HN);
    for (let i = 0; i < hh.length; i++) hh[i] = THREE.DataUtils.toHalfFloat(clamp(hGrid[i] * HS, -200, 1000));
    if (heightTex) heightTex.dispose();
    heightTex = new THREE.DataTexture(hh, HN, HN, THREE.RedFormat, THREE.HalfFloatType);
    heightTex.minFilter = heightTex.magFilter = THREE.LinearFilter;
    heightTex.needsUpdate = true;
    terrU.tTrack.value = trackTex;
    terrU.tHeight.value = waterU.tHeight.value = heightTex;
    terrU.tSkid.value = skidRT.texture;
    terrU.uHalf.value = halfW;
    terrU.uLen.value = trackLen;
    terrU.uLay.value.set(look.base, look.alt, look.steep, look.shore);
    terrU.uTint.value.set(...look.tint);
    terrU.uAlt.value.set(...look.altTint);
    terrU.uRock.value.set(...look.rockTint);
    terrU.uSnow.value = look.snowLine;
    terrU.uWaterY.value = (WATER_LEVEL - 0.35) * HS;
    terrU.uWet.value = look.wet || 0;
    terrU.uKerb.value.set(...look.kerb);
    terrU.uMesa.value = look.mountains.mesa || 0;
    terrU.uSurf.value = look.surf || 0;
    terrU.uVerge.value = look.verge ?? 1;
    if (motor) terrU.uMot.value.set(motor.x, motor.half, motor.x2, motor.half2);
    else terrU.uMot.value.set(-999, 1, -999, 1);
    terrU.uMotTop.value = motor ? motor.z * HS + MOTOR.tall : 0;
    if (!!terrMat.defines.MOTORWAY !== !!motor) {
        if (motor) terrMat.defines.MOTORWAY = "";
        else delete terrMat.defines.MOTORWAY;
        terrMat.needsUpdate = true;
    }
    terrU.uRoad.value.set(...(look.road || [1, 1, 1]));
    waterU.uCol.value.set(...look.water);

    // inner map: chunks of the physics height grid
    const CH = 10, n = (HN - 1) / CH;
    const hAt = (x, y) => hGrid[clamp(y, 0, HN - 1) * HN + clamp(x, 0, HN - 1)] * HS;
    const idx = new Uint32Array(n * n * 6);
    let q = 0;
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
            const a = y * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1;
            idx.set([a, c, b, b, c, d], q);
            q += 6;
        }
    const index = new THREE.BufferAttribute(idx, 1);
    // the same chunk with every other grid line, for the lite setting
    const thin = [];
    for (let y = 0; y < n; y += 2)
        for (let x = 0; x < n; x += 2) {
            const a = y * (n + 1) + x, b = a + 2, c = a + 2 * (n + 1), d = c + 2;
            thin.push(a, c, b, b, c, d);
        }
    const thinIndex = new THREE.BufferAttribute(new Uint16Array(thin), 1);
    for (let cy = 0; cy < CH; cy++)
        for (let cx = 0; cx < CH; cx++) {
            const pos = new Float32Array((n + 1) * (n + 1) * 3), nor = new Float32Array(pos.length);
            let k = 0;
            for (let y = 0; y <= n; y++)
                for (let x = 0; x <= n; x++, k += 3) {
                    const gx = cx * n + x, gy = cy * n + y;
                    pos[k] = gx * HCELL;
                    pos[k + 1] = hAt(gx, gy);
                    pos[k + 2] = gy * HCELL;
                    const nx = hAt(gx - 1, gy) - hAt(gx + 1, gy), nz = hAt(gx, gy - 1) - hAt(gx, gy + 1), l = Math.hypot(nx, 2 * HCELL, nz);
                    nor[k] = nx / l;
                    nor[k + 1] = (2 * HCELL) / l;
                    nor[k + 2] = nz / l;
                }
            const g = new THREE.BufferGeometry();
            g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
            g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
            g.setIndex(index);
            const m = new THREE.Mesh(g, terrMat);
            m.receiveShadow = true;
            m.userData.index = [index, thinIndex];
            m.userData.casts = true;
            m.renderOrder = 5; // the costliest shader: only paint what nothing covers
            terrGroup.add(m);
        }
    // outer land: rings growing from the map border to the horizon
    const per = 4 * (HN - 1), rings = 72, P = new Float32Array((per + 1) * rings * 3);
    const SECT = 16, I = [], parts = Array.from({ length: SECT }, () => [[], []]);
    for (let j = 0; j < rings; j++) {
        const k = j === 0 ? 1 : 1 + 0.01 * j + 14 * Math.pow(j / (rings - 1), 3.2);
        for (let i = 0; i <= per; i++) {
            const t = i % per, side = (t / (HN - 1)) | 0, f = (t % (HN - 1)) * HCELL;
            const bx = side === 0 ? f : side === 1 ? MAP_SIZE : side === 2 ? MAP_SIZE - f : 0;
            const by = side === 0 ? 0 : side === 1 ? f : side === 2 ? MAP_SIZE : MAP_SIZE - f;
            const x = 100 + (bx - 100) * k, y = 100 + (by - 100) * k, o = (j * (per + 1) + i) * 3;
            P[o] = x;
            P[o + 1] = (j === 0 ? hAt(Math.round(bx / HCELL), Math.round(by / HCELL)) : naturalElev(x, y) * HS);
            P[o + 2] = y;
            if (j < rings - 1 && i < per) {
                const [Q1, Q2] = parts[(i * SECT / per) | 0];
                const a = j * (per + 1) + i, c = a + per + 1;
                I.push(a, a + 1, c, a + 1, c + 1, c);
                Q1.push(a, a + 1, c, a + 1, c + 1, c);
                // the first ring stays whole so it meets the map's edge
                if (j === 0) Q2.push(a, a + 1, c, a + 1, c + 1, c);
                else if (i % 4 === 0) Q2.push(a, a + 4, c, a + 4, c + 4, c);
            }
        }
    }
    const og = new THREE.BufferGeometry();
    og.setAttribute("position", new THREE.BufferAttribute(P, 3));
    og.setIndex(I);
    og.computeVertexNormals();
    // in sectors, so the land behind the camera is skipped
    for (const lists of parts) {
        const g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new V3();
        g.setAttribute("position", og.attributes.position);
        g.setAttribute("normal", og.attributes.normal);
        for (const i of lists[0]) box.expandByPoint(v.fromBufferAttribute(og.attributes.position, i));
        g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const om = new THREE.Mesh(g, terrMat);
        om.receiveShadow = true;
        om.renderOrder = 5;
        om.userData.index = lists.map((l) => new THREE.BufferAttribute(new Uint32Array(l), 1));
        terrGroup.add(om);
    }

    // water where the land dips below it
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(4200, 4200).rotateX(-Math.PI / 2), waterMat);
    waterMesh.position.set(100, terrU.uWaterY.value, 100);
    waterMesh.renderOrder = 1;
    waterMesh.receiveShadow = true;
    terrGroup.add(waterMesh);
    scene.add(terrGroup);
    detailTerrain();
}
function detailTerrain() {
    if (!terrGroup) return;
    for (const m of terrGroup.children) {
        const ix = m.userData.index;
        if (!ix) continue;
        m.geometry.setIndex(ix[Q().lite ? 1 : 0]);
        m.castShadow = !!m.userData.casts && !Q().lite;
    }
}

// ── Skid marks: painted once into a texture, kept all race ─────────────
const skidRT = new THREE.WebGLRenderTarget(4096, 4096, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
const skidMax = 256, skidPos = new Float32Array(skidMax * 18), skidA = new Float32Array(skidMax * 12);
const skidGeo = new THREE.BufferGeometry();
skidGeo.setAttribute("position", new THREE.BufferAttribute(skidPos, 3));
skidGeo.setAttribute("a", new THREE.BufferAttribute(skidA, 2));
const skidMesh = new THREE.Mesh(skidGeo, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "attribute vec2 a; varying vec2 vA; void main(){ vA=a; gl_Position = vec4(position.xy,0.,1.); }",
    fragmentShader: "varying vec2 vA; void main(){ float e = 1.-smoothstep(.55,1.,abs(vA.x)); gl_FragColor = vec4(vA.y*e*(.7+.3*sin(vA.x*9.)),0.,0.,1.); }",
}));
skidMesh.frustumCulled = false;
const skidScene = new THREE.Scene();
skidScene.add(skidMesh);
let skidN = 0;
// The painted grid boxes move along with the starting places
const markGrid = () => gridSlots().forEach(([s, w], i) => terrU.uGrid.value[i].set(s, w));
function addSkid(a, b, level) {
    if (skidN >= skidMax) return;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = 0.13, nx = (-dy / l) * w, ny = (dx / l) * w;
    const T = (v) => (v / MAP_SIZE) * 2 - 1, q = [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]];
    q.forEach(([p, s], i) => {
        skidPos[skidN * 18 + i * 3] = T(p[0] + nx * s);
        skidPos[skidN * 18 + i * 3 + 1] = T(p[1] + ny * s);
        skidA[skidN * 12 + i * 2] = s;
        skidA[skidN * 12 + i * 2 + 1] = 0.3 * level + 0.06;
    });
    skidN++;
}
function flushSkids(clear) {
    if (!skidN && !clear) return;
    skidGeo.attributes.position.needsUpdate = skidGeo.attributes.a.needsUpdate = true;
    skidGeo.setDrawRange(0, skidN * 6);
    renderer.setRenderTarget(skidRT);
    renderer.autoClear = false;
    if (clear) {
        renderer.setClearColor(0, 1);
        renderer.clear();
    }
    if (skidN) renderer.render(skidScene, fsCam);
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
    skidN = 0;
}
