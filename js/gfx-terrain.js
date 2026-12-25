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
    uGrid: { value: GRID_SLOTS.map(([s, w]) => new THREE.Vector2(s, w)) }, uTime,
};
const ROAD_FN = `
uniform sampler2D tTrack; uniform float uLen, uHalf;
vec4 roadAt(vec2 P){ // manual bilinear: distances blend, arc length unwraps
  vec2 q = P*${(SDF_N / MAP_SIZE).toFixed(4)} - .5; ivec2 i = ivec2(floor(q)); vec2 f = fract(q);
  if (any(lessThan(i, ivec2(0))) || any(greaterThan(i, ivec2(${SDF_N - 2})))) return vec4(30.,0.,0.,0.);
  vec4 a=texelFetch(tTrack,i,0), b=texelFetch(tTrack,i+ivec2(1,0),0), c=texelFetch(tTrack,i+ivec2(0,1),0), d=texelFetch(tTrack,i+ivec2(1,1),0);
  b.y += uLen*floor((a.y-b.y)/uLen+.5); c.y += uLen*floor((a.y-c.y)/uLen+.5); d.y += uLen*floor((a.y-d.y)/uLen+.5);
  // two legs of road meet here: blend the distance, take the rest from the nearest cell
  if (max(max(abs(b.y-a.y),abs(c.y-a.y)),abs(d.y-a.y)) > 3.) { vec4 n = f.x<.5 ? (f.y<.5?a:c) : (f.y<.5?b:d); n.y = mod(n.y,uLen);
    return vec4(mix(mix(abs(a.x),abs(b.x),f.x),mix(abs(c.x),abs(d.x),f.x),f.y), n.y, n.z, n.w); }
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }`;
const terrMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
terrMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, terrU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; varying vec3 vWn;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWp = position; vWn = normal;");
    sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
precision highp sampler2DArray;
varying vec3 vWp; varying vec3 vWn;
uniform sampler2DArray tAlb, tNrm; uniform sampler2D tSkid; uniform vec4 uLay; uniform vec3 uTint, uAlt, uRock, uKerb; uniform float uSnow, uWaterY, uWet, uMesa, uTime; uniform vec2 uGrid[4];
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
vec2 P = vWp.xz; vec3 Ng = normalize(vWn); float dist = length(vWp - cameraPosition), far = smoothstep(18., 110., dist);
vec4 rd = roadAt(P); float d = abs(rd.x);
float aa = max(.012, fwidth(P.x)*.5+fwidth(P.y)*.5);
gAlb = vec4(0.); gNrm = vec4(0.);
float ns = gn(P*2.3), mac = gf(P*.02+7.), mid = gn(P*.23);
float edge = uHalf + (gn(P*1.7)-.5)*.16;
float tar = 1.-smoothstep(edge-aa, edge+aa+.03, d);
float kerbW = rd.z > .5 ? 1. : 0.;
float kerb = kerbW * smoothstep(uHalf-.02-aa, uHalf-.02+aa, d) * (1.-smoothstep(uHalf+.85-aa, uHalf+.85+aa, d));
float solid = max(tar, kerb);
float pud = 0., paint = 0., rubber = 0.;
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
  lay(uv, 1., vec3(.92), r*verge, far); r *= 1.-verge;
  lay(uv, uLay.y, uAlt, r*wA, far); r *= 1.-wA;
  lay(uv, uLay.x, uTint, r, far);
  gAlb.rgb *= .78 + mac*.5; gAlb.rgb *= mix(vec3(1.), vec3(1.1,1.02,.84), smoothstep(.42,.7,mid)*.5);
  if (uWet > 0.) gAlb.rgb *= .72;
}
if (solid > .001) {
  vec4 g0 = gAlb, n0 = gNrm; gAlb = vec4(0.); gNrm = vec4(0.);
  lay(P*.95, 6., vec3(1.), 1., max(far, .25)); gAlb.rgb = mix(gAlb.rgb, vec3(.078,.077,.076), .4);
  vec3 c = gAlb.rgb;
  // age: patches, long seams, dust drifting in from the verge
  c *= .8 + gf(P*.35)*.42; c *= mix(1., .82, smoothstep(.6,.63,gn(vec2(rd.y*.09, floor(rd.x*.27))))*.6);
  float seam = line(fract(rd.x/3.7+.5)*3.7-1.85, .02, aa)*.35 + line(gn(P*.55)-.5, .006, .006)*.3*step(.55, gn(P*.13));
  c *= 1.-seam*(1.-far);
  // racing groove, darker and smoother where everyone drives
  float gr = exp(-pow((rd.x-rd.w)/2.1, 2.)); rubber = gr*(.75+.25*gn(vec2(rd.y*.4,rd.x*3.)));
  c *= 1.-.36*rubber;
  c = mix(c, vec3(.16,.13,.095), smoothstep(uHalf-2.4,uHalf+.1,d+(ns-.5)*1.4)*.34*(1.-uWet*.6));
  float wear = .55+.45*smoothstep(.2,.6,gn(P*7.)*.6+gn(P*1.3)*.4);
  float inX = step(d, uHalf);
  paint = line(d-(uHalf-.42), .085, aa)*wear;
  float s0 = rd.y - uLen*step(uLen*.5, rd.y);
  for (int i=0;i<4;i++) { vec2 b = vec2(s0-uGrid[i].x, rd.x-uGrid[i].y*uHalf*.36);
    float box = max(line(b.x-1.75,.07,aa)*step(abs(b.y),.95), line(abs(b.y)-.95,.06,aa)*step(abs(b.x-1.2),.55)); paint = max(paint, box*mix(.75,1.,wear)); }
  c = mix(c, vec3(.74,.74,.7), paint*.9);
  if (abs(s0) < .95 && d < uHalf-.1) { vec2 q = vec2(s0+.9, rd.x)/.6; float ck = mod(floor(q.x)+floor(q.y),2.); c = mix(c, mix(vec3(.02),vec3(.8,.8,.77),ck), step(abs(s0),.9)*mix(.72,.95,wear)); paint = 1.; }
  if (uWet > 0.) { pud = smoothstep(.5,.66, gf(P*.16+3.)+ (1.-gr)*.05)*uWet*tar; c *= mix(.62,.45,pud); }
  // kerbs: painted concrete with worn edges
  float st = fract(rd.y/3.2), sa = fwidth(rd.y)/3.2+.002; float red = smoothstep(.5-sa,.5+sa,st)-smoothstep(1.-sa,1.,st);
  vec3 kc = mix(vec3(.72,.71,.67), uKerb, red) * (.74+.26*gf(P*2.)) * (1.-.5*smoothstep(.42,.8,gf(P*.9+4.)+.25*rubber));
  float ridge = .5+.5*cos(rd.y*10.); kc *= mix(1.,.8+.2*ridge,1.-far);
  float kk = smoothstep(uHalf-.02-aa, uHalf-.02+aa, d); c = mix(c, kc, kerbW*kk);
  float sk = texture2D(tSkid, P/${MAP_SIZE}.).r; c *= 1.-.8*sk; rubber = max(rubber, sk);
  gAlb = mix(g0, vec4(c,1.), solid); gNrm = mix(n0, gNrm, solid);
  // contact shade where grass meets the tarmac
  gAlb.rgb *= 1.-.35*exp(-abs(d-uHalf-kerbW*.85)*7.);
}
diffuseColor.rgb = gAlb.rgb;`)
        .replace("#include <roughnessmap_fragment>", `float roughnessFactor = gNrm.z; roughnessFactor = mix(roughnessFactor, .62, max(rubber*.5,paint*.8)*solid);
if (uWet > 0.) roughnessFactor = mix(roughnessFactor*mix(1.,.62,solid), .035, pud);`)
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
