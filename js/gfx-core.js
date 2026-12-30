"use strict";
// ── Renderer, sky, light and post-processing ───────────────────────────
const V3 = THREE.Vector3;
// "lite" also swaps in simpler ground shading, coarser land and fewer shadows
// "potato" goes further: no sun shadows, no glow, no crowd and simpler cars
const QUALITY = [
    { name: "Potato", scale: 0.45, msaa: 0, ao: false, shadow: 256, grass: 600, anis: 1, far: 0.08, trees: 14, lite: true, potato: true },
    { name: "Very low", scale: 0.6, msaa: 0, ao: false, shadow: 768, grass: 3500, anis: 2, far: 0.2, trees: 23, lite: true },
    { name: "Low", scale: 0.8, msaa: 0, ao: false, shadow: 1024, grass: 9000, anis: 2, far: 0.35, trees: 45 },
    { name: "Medium", scale: 1, msaa: 2, ao: false, shadow: 2048, grass: 26000, anis: 4, far: 0.7, trees: 75 },
    { name: "High", scale: 1, msaa: 4, ao: true, shadow: 4096, grass: 60000, anis: 8, far: 1, trees: 115 },
    { name: "Ultra", scale: 1.5, msaa: 4, ao: true, shadow: 4096, grass: 110000, anis: 16, far: 1, trees: 115 },
];
// saved as "gfx2"; "gfx" counted from Very low and the even older "quality" from Low
let qualityPref = loadPref("gfx2", null);
if (qualityPref === null && loadPref("gfx", null) !== null) {
    const old = loadPref("gfx", null);
    qualityPref = old === "auto" ? "auto" : String(clamp(+old || 0, 0, 4) + 1);
} else if (qualityPref === null) {
    const old = loadPref("quality", "auto");
    qualityPref = old === "auto" ? "auto" : String(clamp(+old || 0, 0, 3) + 2);
}
let autoStart = 4; // where Auto begins, lowered below for weak graphics chips
let qIdx = 0;
const Q = () => QUALITY[qIdx];

// Fog that glows toward the sun and thins with height. The sun's compass
// bearing is the same everywhere, so it can live in the shader itself.
const SUN_AZ = new V3(-0.86, 0, 0.51).normalize();
THREE.ShaderChunk.fog_pars_vertex = "#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif";
THREE.ShaderChunk.fog_vertex = "#ifdef USE_FOG\nvFogV = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif";
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; varying vec3 vFogV; uniform float fogDensity;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{ float fd = length(vFogV); vec3 fv = vFogV / max(fd, 1e-3);
  float hf = 1. / (1. + max(0., cameraPosition.y + vFogV.y) * .018);
  float f = 1. - exp(-pow(fd * fogDensity, 1.25) * mix(.35, 1., hf));
  float g = pow(max(0., dot(fv, normalize(vec3(-.86, .12, .51)))), 5.);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(1.), vec3(1.55, 1.22, .92), g), f); }
#endif`;

// Only the lite setting uses plain PCF shadows: there they fade in toward the
// edge of the shadow map instead of starting at a hard line
{
    const k = "shadowmap_pars_fragment", end = "return mix( 1.0, shadow, shadowIntensity );";
    THREE.ShaderChunk[k] = THREE.ShaderChunk[k].replace(end, `#if defined( SHADOWMAP_TYPE_PCF )
vec2 rim = min( shadowCoord.xy, 1.0 - shadowCoord.xy ); shadow = mix( 1.0, shadow, smoothstep( 0.0, 0.11, min( rim.x, rim.y ) ) );
#endif
${end}`);
}

const glCanvas = document.getElementById("gl");
let renderer;
try {
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, powerPreference: "high-performance" });
} catch (e) {
    document.getElementById("nogl").hidden = false;
    throw e;
}
{
    // Auto starts older integrated Intel graphics at the bottom rather than stuttering down to it
    const gl = renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
    const chip = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (/Intel.*(HD|UHD) Graphics|SwiftShader|llvmpipe|Basic Render/i.test(chip)) autoStart = 1;
}
qIdx = qualityPref === "auto" ? autoStart : clamp(+qualityPref || 0, 0, QUALITY.length - 1);
const shadowKind = () => (Q().lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = shadowKind();
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(50, 1, 0.12, 4000);
const sun = new THREE.DirectionalLight(0xffffff, 4);
sun.castShadow = true;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.045;
scene.add(sun, sun.target);
scene.fog = new THREE.FogExp2(0xffffff, 0.002);
const uTime = { value: 0 };
const uCarPos = { value: new V3() };
const uFocus = { value: new V3() };
const uSee = { value: 0 }; // fade foliage between camera and car

// ── Sky ────────────────────────────────────────────────────────────────
const skyU = {
    sunDir: { value: new V3() }, sunCol: { value: new THREE.Color() }, zen: { value: new THREE.Color() },
    hor: { value: new THREE.Color() }, cover: { value: 0.4 }, time: uTime, forEnv: { value: 0 }, stars: { value: 0 },
};
const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir, sunCol, zen, hor; uniform float cover, time, forEnv, stars;
    float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
    float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p, int n){
#ifdef LITE
      n = min(n, 3);
#endif
      float a=.5,s=0.; mat2 r=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<n;i++){ s+=a*vn(p); p=r*p; a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vD); float mu = dot(d, sunDir), y = max(d.y, 0.);
      vec3 c = mix(hor, zen, 1. - exp(-y * 3.6));
      float low = exp(-y * 7.);
      c += sunCol * (pow(max(mu,0.), 6.) * .16 + pow(max(mu,0.), 40.) * .3) * (.45 + low);
      c = mix(c, hor * mix(vec3(1.), vec3(1.55,1.22,.92), pow(max(0., dot(d, normalize(vec3(-.86,.12,.51)))), 5.)), exp(-y * 22.));
      float trans = 1.;
      if (stars > 0. && d.y > 0.) { // one star at most in each little patch of sky
        vec3 q = d*140., id = floor(q); float h = h21(id.xy+id.z*17.3), k = h21(id.yz+id.x*7.7);
        float s = smoothstep(.34, .05, length(fract(q)-.5)) * step(.985, h) * (.25+k*k*1.6); c += vec3(.8+.2*k,.88,1.05)*s*stars*smoothstep(0.,.25,d.y)*(.8+.2*sin(time*3.+h*900.));
      }
      if (d.y > .015) {
        vec2 p = d.xz / (d.y + .09) * .85 + time * .003;
        float warp = fbm(p * .7 + 3., 4);
        float n = fbm(p + warp * .9, 6);
        float th = 1. - cover;
        float a = smoothstep(th * .82, th * .82 + .24, n);
        float n2 = fbm(p + warp * .9 + sunDir.xz * .16, 5);
        float lit = clamp(.62 + (n - n2) * 3.2, .12, 1.25);
        vec3 amb = mix(hor, zen, .35) * 1.05 + .06;
        vec3 cl = amb * (1.05 - a * .38) + sunCol * lit * .62 * (1. - a * .32);
        cl += sunCol * pow(max(mu, 0.), 9.) * (1. - a) * 1.7;
        float vis = a * smoothstep(.015, .16, d.y);
        c = mix(c, cl, vis * .94); trans = 1. - vis * .96;
        // high thin cirrus
        float ci = fbm(p * vec2(.5, 2.1) + 9., 5); ci = smoothstep(.46, .85, ci) * .32 * smoothstep(.05,.35,d.y);
        c = mix(c, amb * .8 + sunCol * .5, ci * (1. - vis));
      }
      float disc = smoothstep(.99975, .99992, mu);
      if (stars > 0.) c += sunCol * trans * (smoothstep(.99935, .9995, mu) * (.75+.5*vn(d.xy*90.)) * mix(3.2, 0., forEnv) + pow(max(mu,0.), 500.) * .35);
      else c += sunCol * trans * (disc * mix(60., 0., forEnv) + pow(max(mu,0.), 900.) * 2.5);
      if (d.y < 0.) c = mix(c, hor * .32, forEnv * smoothstep(0., -.25, d.y));
      gl_FragColor = vec4(c, 1.);
    }`,
});
const sky = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), skyMat);
sky.frustumCulled = false;
sky.renderOrder = 10; // last of the solid things, so hidden sky costs nothing
scene.add(sky);
const envScene = new THREE.Scene();
const envSky = new THREE.Mesh(sky.geometry, skyMat);
envSky.frustumCulled = false;
envScene.add(envSky);
let envRT = null;

function applySky(look) {
    const el = (look.sunEl * Math.PI) / 180;
    const dir = SUN_AZ.clone().multiplyScalar(Math.cos(el)).setY(Math.sin(el));
    skyU.sunDir.value.copy(dir);
    skyU.sunCol.value.setRGB(...look.sun);
    skyU.zen.value.setRGB(...look.zenith);
    skyU.hor.value.setRGB(...look.horizon);
    skyU.cover.value = look.cloud;
    skyU.stars.value = look.stars || 0;
    sun.color.setRGB(...look.sun);
    sun.intensity = look.sunI;
    sun.userData.dir = dir;
    scene.fog.color.setRGB(...look.horizon).multiplyScalar(0.96);
    scene.fog.density = look.fog;
    const pm = new THREE.PMREMGenerator(renderer);
    skyU.forEnv.value = 1;
    const rt = pm.fromScene(envScene, 0, 0.1, 10);
    skyU.forEnv.value = 0;
    if (envRT) envRT.dispose();
    envRT = rt;
    pm.dispose();
    scene.environment = rt.texture;
    scene.environmentIntensity = look.wet ? 1.05 : 0.92;
}

// Shadow box follows the action, snapped to texels so edges don't crawl
function aimSun(target, radius) {
    const s = sun.shadow, c = s.camera;
    if (s.mapSize.x !== Q().shadow) {
        s.mapSize.set(Q().shadow, Q().shadow);
        if (s.map) {
            s.map.dispose();
            s.map = null;
        }
    }
    if (c.right !== radius) {
        c.left = c.bottom = -radius;
        c.right = c.top = radius;
        c.near = 1;
        c.far = 420;
        c.updateProjectionMatrix();
    }
    const dir = sun.userData.dir, tex = (radius * 2) / Q().shadow;
    const right = new V3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right);
    const a = Math.round(target.dot(right) / tex) * tex, b = Math.round(target.dot(up) / tex) * tex;
    const p = right.multiplyScalar(a).add(up.multiplyScalar(b)).add(dir.clone().multiplyScalar(target.dot(dir)));
    sun.target.position.copy(p);
    sun.position.copy(p).addScaledVector(dir, 200);
}

// ── Post-processing ────────────────────────────────────────────────────
const post = { w: 0, h: 0, main: null, ao: null, ao2: null, mips: [] };
const fsq = new THREE.Mesh(new THREE.BufferGeometry(), null);
fsq.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
fsq.frustumCulled = false;
const fsScene = new THREE.Scene();
fsScene.add(fsq);
const fsCam = new THREE.Camera();
const fsMat = (fragmentShader, uniforms, extra = {}) =>
    new THREE.ShaderMaterial({ uniforms, fragmentShader, depthTest: false, depthWrite: false, vertexShader: "varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }", ...extra });
function pass(mat, target) {
    fsq.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, fsCam);
}
const aoMat = fsMat(`varying vec2 vUv; uniform sampler2D tD; uniform vec2 nf, px; uniform vec4 proj;
    float lin(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
    vec3 vp(vec2 u){ float z = lin(texture2D(tD,u).x); return vec3((u*2.-1.)*proj.xy*z, -z); }
    void main(){
      float d0 = texture2D(tD,vUv).x; if (d0 >= 1.) { gl_FragColor = vec4(1.); return; }
      vec3 p = vp(vUv);
      vec3 r = vp(vUv+vec2(px.x,0.))-p, l = p-vp(vUv-vec2(px.x,0.)), t = vp(vUv+vec2(0.,px.y))-p, b = p-vp(vUv-vec2(0.,px.y));
      vec3 n = normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(t.z)<abs(b.z)?t:b));
      float R = 1.1, rad = min(R / (-p.z * proj.y * 2.), .12);
      float a0 = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
      float occ = 0.;
      for (int i=0;i<12;i++){ float f = (float(i)+.5+a0*.5)/12.; float a = (float(i)*2.399963 + a0*6.2831);
        vec2 o = vec2(cos(a),sin(a))*f*rad; o.x *= proj.y/proj.x;
        vec3 v = vp(vUv+o)-p; float l2 = dot(v,v);
        occ += max(0., dot(v,n)/sqrt(l2+1e-4) - .12) * smoothstep(R*R*2., 0., l2); }
      gl_FragColor = vec4(clamp(1. - occ/12.*2.3, 0., 1.), d0, 0., 1.);
    }`, { tD: { value: null }, nf: { value: new THREE.Vector2() }, px: { value: new THREE.Vector2() }, proj: { value: new THREE.Vector4() } });
const aoBlur = fsMat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px, nf;
    float lin(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
    void main(){ vec2 c = texture2D(t,vUv).xy; float z = lin(c.y), s=0., w=0.;
      for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 q = texture2D(t,vUv+vec2(x,y)*px).xy; float k = exp(-abs(lin(q.y)-z)*3./(1.+z*.05)); s+=q.x*k; w+=k; }
      gl_FragColor = vec4(s/w,0.,0.,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, nf: aoMat.uniforms.nf });
const downMat = fsMat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
    void main(){ vec3 c = vec3(0.); float w = 0.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 s = min(texture2D(t, vUv+vec2(x,y)*px*1.3).rgb, vec3(40.)); float k = (x==0?2.:1.)*(y==0?2.:1.);
        if(first>.5){ float l = max(s.r,max(s.g,s.b)); s *= smoothstep(.85, 2.2, l); k /= 1.+l*.35; } c += s*k; w += k; }
      gl_FragColor = vec4(c/w, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
const upMat = fsMat(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
    void main(){ vec3 c = vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c += texture2D(t, vUv+vec2(x,y)*px).rgb*(x==0?2.:1.)*(y==0?2.:1.); gl_FragColor = vec4(c/16.*.85, 1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
const finalMat = fsMat(`varying vec2 vUv; uniform sampler2D t, tB, tA; uniform float useAO, blur, expo, time, sat, vig, dim; uniform vec2 res, ctr; uniform vec3 lift;
    vec3 aces(vec3 v){ v = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a = v*(v+.0245786)-.000090537, b = v*(.983729*v+.4329510)+.238081;
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 v = vUv - ctr; vec3 c = vec3(0.);
      float k = blur * smoothstep(.18, .75, length(v*vec2(res.x/res.y,1.)*.62));
      if (k > .0005) { float j = h(gl_FragCoord.xy+time); for (int i=0;i<9;i++) c += min(texture2D(t, vUv - v*k*((float(i)+j)/9.)).rgb, vec3(30.)); c /= 9.; }
      else c = texture2D(t, vUv).rgb;
      if (useAO > .5) c *= mix(1., texture2D(tA, vUv).r, .85);
      c += texture2D(tB, vUv).rgb * .11;
      c = aces(c * expo * 1.55);
      c = pow(c, vec3(1./2.2));
      float l = dot(c, vec3(.2126,.7152,.0722));
      c = mix(vec3(l), c, sat); c = mix(c, c*c*(3.-2.*c), .22); c += lift*(1.-c)*(1.-l)*.5;
      float r = length((vUv-.5)*vec2(1.15,1.)); c *= 1. - vig*smoothstep(.42,.98,r);
      c *= dim; c += (h(gl_FragCoord.xy + fract(time)*61.)-.5)*.014;
      gl_FragColor = vec4(c,1.);
    }`, { t: { value: null }, tB: { value: null }, tA: { value: null }, useAO: { value: 0 }, blur: { value: 0 }, expo: { value: 1 }, time: uTime, sat: { value: 1.1 }, vig: { value: 0.42 }, dim: { value: 1 }, res: { value: new THREE.Vector2(1, 1) }, ctr: { value: new THREE.Vector2(0.5, 0.5) }, lift: { value: new V3(0.0, 0.006, 0.016) } });

// Keeps lite at 60 frames a second: steps the drawing size down as soon as
// frames come late, and back up only after a good spell. A step up that fails
// makes it wait longer before the next try, so it settles instead of hunting
const steady = {
    steps: [1, 0.9, 0.8, 0.72], i: 0, n: 0, late: 0, good: 0, wait: 4, sinceUp: 1e9, skip: 0,
    scale() { return this.steps[this.i]; },
    set(i) {
        this.i = i;
        this.n = this.late = this.good = 0;
        this.skip = 8;
        sizeTargets();
    },
    tick(dt) {
        if (!Q().lite || document.hidden || dt > 0.25) return;
        this.sinceUp += dt;
        if (this.skip > 0) return void this.skip--;
        this.n++;
        if (dt > 0.0215) this.late++;
        if (this.n < 40) return;
        const late = this.late / this.n;
        this.good = late < 0.04 ? this.good + this.n / 60 : 0;
        this.n = this.late = 0;
        if (late > 0.12 && this.i < this.steps.length - 1) {
            if (this.sinceUp < 6) this.wait = Math.min(60, this.wait * 2);
            this.set(this.i + 1);
        } else if (this.good > this.wait && this.i > 0) {
            this.sinceUp = 0;
            this.set(this.i - 1);
        }
    },
};
// The car selection draws a single car, so it stays sharp at every level
let inShowroom = false;
function setShowroom(on) {
    if (on === inShowroom) return;
    inShowroom = on;
    resizeGfx();
}
function resizeGfx() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * (inShowroom ? Math.max(1, Q().scale) : Q().scale);
    const W = Math.max(2, window.innerWidth), H = Math.max(2, window.innerHeight);
    const cap = Math.min(1, Math.sqrt((qIdx === QUALITY.length - 1 ? 8.8e6 : 4.4e6) / (W * H * dpr * dpr)));
    renderer.setPixelRatio(dpr * cap);
    renderer.setSize(W, H, false);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    sizeTargets();
}
// Lite draws the world a little smaller when frames run late; the last pass scales it up
function sizeTargets() {
    const k = Q().lite && !inShowroom ? steady.scale() : 1, w = Math.max(2, Math.round(glCanvas.width * k)), h = Math.max(2, Math.round(glCanvas.height * k));
    for (const rt of [post.main, post.ao, post.ao2, ...post.mips]) if (rt) rt.dispose();
    const hf = { type: THREE.HalfFloatType, depthBuffer: false };
    post.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: inShowroom ? Math.max(4, Q().msaa) : Q().msaa });
    if (Q().ao) {
        post.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
        post.ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...hf, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        post.ao2 = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...hf });
    }
    post.mips = [];
    for (let i = 1; i <= (Q().potato && !inShowroom ? 0 : Q().lite ? 4 : 6); i++) post.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), hf));
    post.w = w;
    post.h = h;
    finalMat.uniforms.res.value.set(w, h);
}
function renderFrame(sc, camera, opt = {}) {
    renderer.info.reset();
    renderer.setRenderTarget(post.main);
    renderer.clear();
    renderer.render(sc, camera);
    const ao = Q().ao && !opt.noAO;
    if (ao) {
        const t = Math.tan((camera.fov * Math.PI) / 360);
        aoMat.uniforms.tD.value = post.main.depthTexture;
        aoMat.uniforms.nf.value.set(camera.near, camera.far);
        aoMat.uniforms.px.value.set(1 / post.w, 1 / post.h);
        aoMat.uniforms.proj.value.set(t * camera.aspect, t, 0, 0);
        pass(aoMat, post.ao);
        aoBlur.uniforms.t.value = post.ao.texture;
        aoBlur.uniforms.px.value.set(2 / post.w, 2 / post.h);
        pass(aoBlur, post.ao2);
    }
    let src = post.main;
    post.mips.forEach((m, i) => {
        downMat.uniforms.t.value = src.texture;
        downMat.uniforms.px.value.set(1 / src.width, 1 / src.height);
        downMat.uniforms.first.value = i === 0 ? 1 : 0;
        pass(downMat, m);
        src = m;
    });
    renderer.autoClear = false;
    for (let i = post.mips.length - 1; i > 0; i--) {
        upMat.uniforms.t.value = post.mips[i].texture;
        upMat.uniforms.px.value.set(1 / post.mips[i].width, 1 / post.mips[i].height);
        pass(upMat, post.mips[i - 1]);
    }
    renderer.autoClear = true;
    const u = finalMat.uniforms;
    if (Q().lite) u.blur.value = 0;
    u.t.value = post.main.texture;
    u.tB.value = post.mips.length ? post.mips[0].texture : null;
    u.tA.value = ao ? post.ao2.texture : null;
    u.useAO.value = ao ? 1 : 0;
    pass(finalMat, null);
}
window.addEventListener("resize", resizeGfx);

// Sorts instances into map cells, so the ones out of view can be skipped
function byCell(list, size = 40) {
    const cells = new Map();
    list.forEach((m, i) => {
        const k = Math.floor(m.elements[12] / size) + "," + Math.floor(m.elements[14] / size);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(i);
    });
    return [...cells.values()];
}
const disposeTree = (o) => {
    o.traverse((m) => {
        if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose();
        if (m.isInstancedMesh) m.dispose();
        // painted for this world only
        if (m.material && m.material.map && m.material.map.userData.once) m.material.map.dispose();
    });
    if (o.parent) o.parent.remove(o);
};
