"use strict";
// ── Trees, bushes, rocks and grass ─────────────────────────────────────
const uSnowy = { value: 0 }; // how much snow lies on the trees
const windGLSL = `vec3 windAt(vec3 wp, float k){ float g = sin(uTime*1.1+wp.x*.11+wp.z*.07)*.6+sin(uTime*2.7+wp.x*.43+wp.z*.31)*.25; return vec3(g*.9, 0., g*.5)*k + vec3(sin(uTime*7.+wp.x*3.1+wp.y*2.), sin(uTime*6.+wp.z*2.7), cos(uTime*6.4+wp.z*3.))*k*.16; }`;
// Dissolve foliage that would hide the player's car from the camera
const seeGLSL = `{ vec3 cv = uCarPos - cameraPosition; float cl = length(cv); vec3 cd = cv/cl; vec3 w = vSeeP - cameraPosition; float t = dot(w,cd);
  float r = length(w - cd*t); float hid = uSee * step(t, cl-1.5) * smoothstep(4.6, 2.2, r);
  hid = max(hid, smoothstep(2.2, .7, length(w)));
  float bay = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715)))); if (hid*.93 > bay) discard; }`;
// Lite: every tree dissolves between its model and its flat card by its own
// distance. x is where, y half the width of the change, 0 switches it off
const uLod = { value: new THREE.Vector2(100, 0) };
const lodGLSL = "float lodAt(vec2 p){ return smoothstep(uLod.x-uLod.y, uLod.x+uLod.y, distance(p, cameraPosition.xz)); }";
const bayGLSL = "fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715))))";
function foliageHook(mat, { sway = 0, translucent = 0, treeH = 8, lod = false } = {}) {
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, { uTime, uCarPos, uSee, uLod, uSnowy });
        sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\nuniform float uTime; varying vec3 vSeeP; varying float vHue; ${windGLSL}${lod ? `uniform vec2 uLod; varying float vLod; ${lodGLSL}` : ""}`)
            .replace("#include <project_vertex>", `vec4 wp4 = vec4(transformed,1.);
#ifdef USE_INSTANCING
wp4 = instanceMatrix * wp4; vHue = fract(instanceMatrix[3].x*3.17+instanceMatrix[3].z*1.31);
#endif
wp4 = modelMatrix * wp4; ${sway ? `wp4.xyz += windAt(wp4.xyz, ${sway.toFixed(3)} * smoothstep(0., ${treeH.toFixed(1)}, position.y));` : ""}
vSeeP = wp4.xyz; vec4 mvPosition = viewMatrix * wp4; gl_Position = projectionMatrix * mvPosition;
${lod ? `vLod = 0.;
#ifdef USE_INSTANCING
if (uLod.y > 0.) vLod = lodAt(instanceMatrix[3].xz); if (vLod >= 1.) gl_Position = vec4(2.,2.,2.,1.);
#endif` : ""}`);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nuniform vec3 uCarPos; uniform float uSee, uSnowy; varying vec3 vSeeP; varying float vHue;${lod ? " varying float vLod;" : ""}`)
            .replace("#include <clipping_planes_fragment>", (lod ? `if (vLod > ${bayGLSL}) discard;\n` : "") + seeGLSL)
            .replace("#include <map_fragment>", `#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(.82,.92,.8), vec3(1.2,1.08,.88), vHue);
if (uSnowy > 0.) { float up = dot(normalize(vNormal), (viewMatrix*vec4(0.,1.,0.,0.)).xyz); float lump = fract(sin(dot(floor(vSeeP.xz*2.6+vSeeP.y*1.3),vec2(12.9,78.2)))*437.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8,.85,.92), uSnowy*smoothstep(.12,.62,up+(lump-.5)*.5)); }
#ifdef USE_ALPHATEST
diffuseColor.a *= 1. + max(0., log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*256.))*.32;
#endif`);
        if (translucent)
            sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", `vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;`)
                .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ float back = pow(max(0., dot(-geometryViewDir, directionalLights[0].direction)), 3.);
  float wrap = max(0., .45 - .55*dot(normal, directionalLights[0].direction));
  reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(1.05,1.02,.5) * (back*.4 + wrap*.1) * ${translucent.toFixed(2)}; }
#endif`);
    };
    mat.customProgramCacheKey = () => "fol" + sway + "|" + translucent + "|" + treeH + "|" + lod;
    return mat;
}

// ── geometry helpers
class Soup {
    constructor() {
        this.p = [];
        this.n = [];
        this.u = [];
        this.i = [];
    }
    get c() {
        return this.p.length / 3;
    }
    v(p, n, u, v) {
        this.p.push(p[0], p[1], p[2]);
        this.n.push(n[0], n[1], n[2]);
        this.u.push(u, v);
    }
    // tapered tube along points [x,y,z,r]
    tube(pts, seg, vs = 1) {
        const base = this.c;
        let len = 0;
        pts.forEach((q, k) => {
            const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
            const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
            const s = Math.abs(d.y) < 0.9 ? new V3(0, 1, 0).cross(d).normalize() : new V3(1, 0, 0).cross(d).normalize(), t = d.clone().cross(s);
            if (k) len += Math.hypot(q[0] - pts[k - 1][0], q[1] - pts[k - 1][1], q[2] - pts[k - 1][2]);
            for (let i = 0; i <= seg; i++) {
                const an = (i / seg) * Math.PI * 2, c = Math.cos(an), si = Math.sin(an);
                const n = [s.x * c + t.x * si, s.y * c + t.y * si, s.z * c + t.z * si];
                this.v([q[0] + n[0] * q[3], q[1] + n[1] * q[3], q[2] + n[2] * q[3]], n, i / seg, len * vs);
            }
        });
        for (let k = 0; k < pts.length - 1; k++)
            for (let i = 0; i < seg; i++) {
                const a = base + k * (seg + 1) + i, b = a + seg + 1;
                this.i.push(a, a + 1, b, a + 1, b + 1, b);
            }
    }
    // textured card: origin at bottom-centre, dir up the card
    card(o, up, side, w, h, nrm, bend = 0, segs = 1) {
        const base = this.c;
        for (let k = 0; k <= segs; k++) {
            const t = k / segs, y = h * t, dz = -bend * t * t;
            for (const s of [-1, 1]) {
                const p = [o[0] + up.x * y + side.x * s * w * 0.5, o[1] + up.y * y + side.y * s * w * 0.5 + dz, o[2] + up.z * y + side.z * s * w * 0.5];
                this.v(p, nrm(p), s * 0.5 + 0.5, t);
            }
        }
        for (let k = 0; k < segs; k++) {
            const a = base + k * 2;
            this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    geo() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
        g.setIndex(this.i);
        g.userData.keep = true;
        return g;
    }
}
const randDir = (r) => {
    const z = r() * 2 - 1, a = r() * 6.283, q = Math.sqrt(1 - z * z);
    return new V3(q * Math.cos(a), z, q * Math.sin(a));
};
const outward = (cx, cy, cz, k = 1) => (p) => {
    const v = new V3(p[0] - cx, (p[1] - cy) * k + 0.25, p[2] - cz).normalize();
    return [v.x, v.y, v.z];
};

function broadleaf(seed, H, spread, trunkR, clusters, size) {
    const r = rng(seed), wood = new Soup(), leaf = new Soup(), tips = [];
    const grow = (p, d, len, rad, lvl) => {
        const pts = [[p.x, p.y, p.z, rad]];
        const q = p.clone(), dd = d.clone();
        for (let k = 1; k <= 4; k++) {
            dd.add(randDir(r).multiplyScalar(0.16)).add(new V3(0, lvl ? 0.07 : 0.03, 0)).normalize();
            q.addScaledVector(dd, len / 4);
            pts.push([q.x, q.y, q.z, rad * (1 - k * (lvl ? 0.19 : 0.13))]);
            if (lvl > 0 && k > 1) tips.push(q.clone());
        }
        wood.tube(pts, lvl === 0 ? 9 : lvl === 1 ? 6 : 4, 0.6);
        if (lvl < 2) {
            const n = lvl === 0 ? 6 : 4, off = r() * 6.28;
            for (let i = 0; i < n; i++) {
                const a = off + (i / n) * 6.283 + (r() - 0.5) * 0.7, t = pts[2 + ((i % 3) | 0)], el = lvl === 0 ? 0.35 + r() * 0.55 : 0.2 + r() * 0.5;
                const nd = new V3(Math.cos(a) * Math.cos(el) * spread, Math.sin(el), Math.sin(a) * Math.cos(el) * spread).normalize().lerp(dd, 0.22).normalize();
                grow(new V3(t[0], t[1], t[2]), nd, len * (lvl === 0 ? 0.72 : 0.55) * (0.8 + r() * 0.4), t[3] * 0.62, lvl + 1);
            }
        }
    };
    grow(new V3(0, -0.2, 0), new V3((r() - 0.5) * 0.1, 1, (r() - 0.5) * 0.1).normalize(), H * 0.5, trunkR, 0);
    // flare at the root
    const cy = H * 0.62, nf = outward(0, cy * 0.92, 0, 1);
    for (let i = 0; i < clusters; i++) {
        const t = tips[(r() * tips.length) | 0], j = randDir(r).multiplyScalar(size * 0.32), up = randDir(r), side = up.clone().cross(randDir(r)).normalize();
        const s = size * (0.75 + r() * 0.5);
        const o = [t.x + j.x - up.x * s * 0.5, t.y + j.y - up.y * s * 0.5, t.z + j.z - up.z * s * 0.5];
        leaf.card(o, up, side, s, s, nf);
    }
    return { wood: wood.geo(), leaf: leaf.geo() };
}
function conifer(seed, H, R, tiers, bare, droop) {
    const r = rng(seed), wood = new Soup(), leaf = new Soup();
    wood.tube([[0, -0.2, 0, H * 0.021], [0.02, H * 0.35, 0, H * 0.015], [0, H * 0.7, 0.02, H * 0.008], [0, H * 0.98, 0, 0.01]], 7, 0.6);
    for (let t = 0; t < tiers; t++) {
        const k = t / (tiers - 1), y = H * lerp(bare, 0.955, Math.pow(k, 0.88)), rad = R * Math.pow(1 - k, 0.82) + 0.16, n = Math.max(4, Math.round(9 - k * 4.5)), off = r() * 6.28;
        for (let i = 0; i < n; i++) {
            const a = off + (i / n) * 6.283 + (r() - 0.5) * 0.35, el = lerp(-0.28, 0.62, k) * droop + (r() - 0.5) * 0.2, L = rad * (0.82 + r() * 0.36);
            const up = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), side = new V3(-Math.sin(a), (r() - 0.5) * 0.5, Math.cos(a)).normalize();
            const nf = (p) => {
                const v = new V3(p[0] * 0.9, rad * 0.75, p[2] * 0.9).normalize();
                return [v.x, v.y, v.z];
            };
            leaf.card([0, y, 0], up, side, L * 0.62, L, nf, L * 0.16, 2);
        }
    }
    for (let i = 0; i < 3; i++) leaf.card([0, H * 0.9, 0], new V3(0, 1, 0), new V3(Math.cos(i * 1.05), 0, Math.sin(i * 1.05)), 0.42, H * 0.12, () => [0, 1, 0]);
    return { wood: wood.geo(), leaf: leaf.geo() };
}
function scotsPine(seed, H) {
    const r = rng(seed), wood = new Soup(), leaf = new Soup(), b1 = (r() - 0.5) * 0.6, b2 = (r() - 0.5) * 0.7;
    const at = (t) => [b1 * Math.sin(t * 2.5), H * t - 0.2, b2 * Math.sin(t * 2.1)];
    wood.tube([0, 0.2, 0.4, 0.6, 0.8, 0.97].map((t) => [...at(t), H * 0.021 * (1 - t * 0.8)]), 8, 0.5);
    for (let i = 0; i < 17; i++) {
        const t = 0.5 + (i / 17) * 0.48, a = i * 2.4 + r(), o = at(t), L = (1.15 - t) * H * 0.42 * (0.7 + r() * 0.5), el = 0.15 + r() * 0.35;
        const e = [o[0] + Math.cos(a) * L, o[1] + Math.sin(el) * L, o[2] + Math.sin(a) * L];
        wood.tube([[...o, 0.055], [...e, 0.018]], 4, 0.5);
        const nf = outward(e[0] * 0.6, e[1] - 0.9, e[2] * 0.6);
        for (let k = 0; k < 9; k++) {
            const up = randDir(r).setY(Math.abs(r()) * 0.8 + 0.05).normalize(), side = up.clone().cross(randDir(r)).normalize(), s = 1.25 + r() * 0.6, m = 0.55 + r() * 0.5;
            leaf.card([lerp(o[0], e[0], m), lerp(o[1], e[1], m), lerp(o[2], e[2], m)], up, side, s * 0.8, s, nf);
        }
    }
    return { wood: wood.geo(), leaf: leaf.geo() };
}
function palm(seed, H) {
    const r = rng(seed), wood = new Soup(), leaf = new Soup(), lean = 0.5 + r() * 1.3;
    const pts = [];
    for (let k = 0; k <= 8; k++) pts.push([lean * Math.pow(k / 8, 1.7), (H * k) / 8 - 0.2, 0, 0.17 - k * 0.009 + (k ? 0 : 0.06)]);
    wood.tube(pts, 8, 1.4);
    const top = [lean, H - 0.25, 0];
    for (let i = 0; i < 20; i++) {
        const a = i * 2.39996 + r() * 0.3, el = lerp(1.15, -0.2, i / 19) + (r() - 0.5) * 0.15, L = 2.5 + r() * 0.7;
        const up = new V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), side = new V3(-Math.sin(a), 0, Math.cos(a));
        leaf.card(top, up, side, 1.15, L, (p) => outward(top[0], top[1] - 1.6, 0)(p), 1.15 + (1 - el) * 0.35, 6);
    }
    return { wood: wood.geo(), leaf: leaf.geo() };
}
function cactus(seed) {
    const r = rng(seed), s = new Soup(), H = 2.7 + r() * 1.5, R = 0.24;
    const arm = (pts) => {
        s.tube(pts, 14, 1);
    };
    arm([[0, -0.2, 0, R * 0.9], [0, H * 0.5, 0, R], [0, H * 0.9, 0, R * 0.92], [0, H * 0.98, 0, R * 0.6], [0, H, 0, 0.01]]);
    for (let i = 0; i < 2 + ((r() * 2) | 0); i++) {
        const a = i * 2.6 + r(), c = Math.cos(a), q = Math.sin(a), y = H * (0.35 + r() * 0.22), h = 0.7 + r() * 0.7, d = 0.62;
        arm([[0, y, 0, 0.15], [c * d * 0.7, y + 0.03, q * d * 0.7, 0.16], [c * d, y + 0.24, q * d, 0.165], [c * d, y + h, q * d, 0.155], [c * d, y + h + 0.1, q * d, 0.1], [c * d, y + h + 0.14, q * d, 0.01]]);
    }
    return { wood: s.geo(), leaf: null };
}
function bush(seed, n, size) {
    const r = rng(seed), leaf = new Soup(), nf = outward(0, -0.2, 0);
    for (let i = 0; i < n; i++) {
        const d = randDir(r), up = randDir(r), side = up.clone().cross(randDir(r)).normalize(), s = size * (0.7 + r() * 0.5);
        leaf.card([d.x * 0.5 - up.x * s * 0.5, Math.abs(d.y) * 0.5 + 0.12 - up.y * s * 0.5 + 0.2, d.z * 0.5 - up.z * s * 0.5], up, side, s, s, nf);
    }
    return { wood: null, leaf: leaf.geo() };
}
function rockGeo(seed) {
    const g = new THREE.IcosahedronGeometry(1, 4), n = createNoise(seed + 5), p = g.attributes.position, uv = g.attributes.uv, v = new V3(), r = rng(seed), cuts = [];
    for (let i = 0; i < 9; i++) cuts.push([randDir(r), 0.55 + r() * 0.35]);
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        let d = 1;
        for (const [c, k] of cuts) d = Math.min(d, k / Math.max(0.01, v.dot(c)));
        d *= 0.88 + n(v.x * 1.7 + 9 + v.y, v.z * 1.7 + 9 - v.y, 5) * 0.3;
        v.multiplyScalar(d);
        p.setXYZ(i, v.x, v.y * 0.72, v.z);
        uv.setXY(i, (v.x + v.y * 0.6) * 0.8, (v.z + v.y * 0.6) * 0.8);
    }
    const out = THREE.toCreasedNormals(g, 0.7);
    out.userData.keep = true;
    return out;
}

let SPECIES = null, rockSet = null;
function buildSpecies() {
    const an = Math.min(Q().anis, 8);
    const leafMat = (tex, sway, h, col = 0xffffff, tr = 1, lod = true) => {
        tex.anisotropy = an;
        return foliageHook(new THREE.MeshStandardMaterial({ map: tex, color: col, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.75 }), { sway, translucent: tr, treeH: h, lod });
    };
    const barkMat = (tex, sway, h, col = 0xffffff, lod = true) => foliageHook(new THREE.MeshStandardMaterial({ map: tex, color: col, roughness: 0.95 }), { sway, treeH: h, lod });
    const bark = barkTex(2, [112, 92, 72]), bBark = barkTex(4, [222, 218, 206], true), pBark = barkTex(6, [168, 108, 70]), palmB = barkTex(9, [150, 128, 100]), cact = barkTex(12, [96, 124, 72]);
    SPECIES = {
        oak: { geos: [broadleaf(1, 7.6, 1.25, 0.3, 300, 1.75), broadleaf(5, 6.4, 1.3, 0.27, 260, 1.65), broadleaf(9, 8.6, 1.1, 0.32, 330, 1.8)], wood: barkMat(bark, 0.05, 9), leaf: leafMat(leafClusterTex(1, [84, 100, 44], 420, 11, 32), 0.1, 9) },
        birch: { geos: [broadleaf(21, 8.4, 0.8, 0.15, 230, 1.35), broadleaf(23, 7.2, 0.8, 0.13, 200, 1.3)], wood: barkMat(bBark, 0.08, 9), leaf: leafMat(leafClusterTex(2, [122, 128, 54], 420, 8, 22), 0.16, 9) },
        spruce: { geos: [conifer(31, 9.5, 2.1, 25, 0.07, 1), conifer(33, 7.4, 1.8, 21, 0.06, 1), conifer(35, 11.5, 2.3, 28, 0.1, 1)], wood: barkMat(bark, 0.05, 11), leaf: leafMat(boughTex(1, [62, 92, 56], 1), 0.07, 11, 0xffffff, 0.6) },
        pine: { geos: [scotsPine(41, 10.5), scotsPine(43, 9), scotsPine(47, 12)], wood: barkMat(pBark, 0.06, 12), leaf: leafMat(boughTex(5, [84, 112, 70], 1.1), 0.09, 12, 0xffffff, 0.6) },
        palm: { geos: [palm(51, 6.6), palm(53, 5.4), palm(55, 7.6)], wood: barkMat(palmB, 0.1, 8), leaf: leafMat(palmTex(), 0.22, 8) },
        cactus: { geos: [cactus(61), cactus(63), cactus(65)], wood: barkMat(cact, 0, 8, 0xffffff, false) },
        dead: { geos: [broadleaf(71, 4.2, 1.3, 0.15, 0, 1), broadleaf(73, 3.4, 1.4, 0.13, 0, 1)].map((g) => ({ wood: g.wood, leaf: null })), wood: barkMat(bark, 0.02, 5, 0xc9b49a, false) },
        bush: { geos: [bush(81, 46, 0.85), bush(83, 34, 0.8)], leaf: leafMat(leafClusterTex(7, [104, 126, 56], 340, 11, 30), 0.05, 1.5, 0xffffff, 1, false) },
    };
    rockSet = {
        geos: [rockGeo(1), rockGeo(2), rockGeo(3), rockGeo(4)],
        mat: new THREE.MeshStandardMaterial({ roughness: 0.92, map: (() => {
            const S = 256, a = tileNoise(S, 6, 6, 40, true), b = tileNoise(S, 32, 3, 41), cv = makeCanvas(S), g = cv.getContext("2d"), im = g.createImageData(S, S);
            for (let i = 0; i < S * S; i++) {
                const v = (0.45 + a[i] * 0.62 + (b[i] - 0.5) * 0.5) * 150;
                im.data.set([v, v * 0.97, v * 0.92, 255], i * 4);
            }
            g.putImageData(im, 0, 0);
            return canvasTex(cv, { repeat: true });
        })() }),
    };
    bakeImpostors();
}

// ── Far trees: each species is photographed once and drawn as a card ───
function bakeImpostors() {
    const S2 = new THREE.Scene(), oc = new THREE.OrthographicCamera(-1, 1, 1, -1, -40, 40);
    for (const k in SPECIES) {
        const sp = SPECIES[k];
        if (k === "bush" || k === "cactus" || k === "dead") continue;
        sp.imp = [];
        for (const g of sp.geos) {
            const grp = new THREE.Group();
            const plain = (m) => new THREE.MeshBasicMaterial({ map: m.map, color: m.color, alphaTest: m.alphaTest, side: THREE.DoubleSide });
            const mats = [plain(sp.wood), plain(sp.leaf)];
            // darker interior gives the flat card some depth
            mats[1].onBeforeCompile = (sh) => {
                sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vQ;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvQ = normal;");
                sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vQ;").replace("#include <opaque_fragment>", "outgoingLight *= .5 + .62*smoothstep(-.4,.9,vQ.y*.7+vQ.x*-.35+.2);\n#include <opaque_fragment>");
            };
            grp.add(new THREE.Mesh(g.wood, mats[0]), new THREE.Mesh(g.leaf, mats[1]));
            g.leaf.computeBoundingBox();
            const bb = g.leaf.boundingBox, h = bb.max.y, w = Math.max(-bb.min.x, bb.max.x, -bb.min.z, bb.max.z);
            oc.left = -w;
            oc.right = w;
            oc.top = h;
            oc.bottom = 0;
            oc.updateProjectionMatrix();
            const rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4, type: THREE.HalfFloatType });
            S2.add(grp);
            renderer.setClearColor(new THREE.Color(k === "birch" ? 0x4a5520 : 0x1c2812), 0);
            renderer.setRenderTarget(rt);
            renderer.clear();
            renderer.render(S2, oc);
            renderer.setRenderTarget(null);
            S2.remove(grp);
            const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.3, roughness: 0.9, envMapIntensity: 0.8 });
            mat.onBeforeCompile = (sh) => {
                Object.assign(sh.uniforms, { uCarPos, uSee, uLod, uSnowy });
                sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vHue; varying vec3 vSeeP; varying float vLod; uniform vec2 uLod; " + lodGLSL)
                    .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(position.x*.75, .75, .55);")
                    .replace("#include <defaultnormal_vertex>", `vec3 iw = instanceMatrix[3].xyz; vec2 tc = normalize(cameraPosition.xz-iw.xz); vec3 rt3 = vec3(tc.y,0.,-tc.x);
vec3 transformedNormal = mat3(viewMatrix)*normalize(rt3*objectNormal.x + vec3(0.,objectNormal.y,0.) + vec3(tc.x,0.,tc.y)*objectNormal.z);`)
                    .replace("#include <project_vertex>", `float isc = instanceMatrix[1].y; vHue = fract(iw.x*3.17+iw.z*1.31); vec3 wpp = iw + rt3*position.x*${w.toFixed(3)}*isc*(vHue>.5?1.:-1.) + vec3(0.,position.y*${h.toFixed(3)}*isc,0.);
vSeeP = wpp; vec4 mvPosition = viewMatrix*vec4(wpp,1.); gl_Position = projectionMatrix*mvPosition;
// the forest outside the map has no models to turn into, so its cards stay
vLod = 1.; if (uLod.y > 0. && iw.x > 0. && iw.z > 0. && iw.x < ${MAP_SIZE}. && iw.z < ${MAP_SIZE}.) vLod = lodAt(iw.xz); if (vLod <= 0.) gl_Position = vec4(2.,2.,2.,1.);`)
                    .replace("#include <worldpos_vertex>", "vec4 worldPosition = vec4(wpp,1.);");
                sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHue; varying vec3 vSeeP; varying float vLod; uniform vec3 uCarPos; uniform float uSee, uSnowy;")
                    .replace("#include <clipping_planes_fragment>", `if (vLod <= ${bayGLSL}) discard;\n` + seeGLSL)
                    .replace("#include <map_fragment>", "vec4 im = texture2D(map, vMapUv); diffuseColor = vec4(im.rgb/max(im.a,.25)*mix(vec3(.82,.92,.8), vec3(1.2,1.08,.88), vHue)*1.1, im.a*(1.+max(0.,log2(max(length(dFdx(vMapUv)),length(dFdy(vMapUv)))*512.))*.25)); if (uSnowy > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8,.85,.92), uSnowy*(.3+.55*smoothstep(.02,.2,dot(im.rgb,vec3(.34)))));");
            };
            mat.customProgramCacheKey = () => "imp" + k + w + h;
            sp.imp.push({ mat, w, h });
        }
    }
}
const impGeo = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
impGeo.userData.keep = true;

// ── Planting ───────────────────────────────────────────────────────────
let natureGroup = null, treeCells = [];
const keepClear = []; // [x, y, r] around buildings
function plantNature() {
    if (natureGroup) disposeTree(natureGroup);
    natureGroup = new THREE.Group();
    treeCells = [];
    const look = currentLevel.look, r = rng(currentLevel.seed), dens = createNoise(currentLevel.seed + 77);
    const mix = Object.entries(look.trees), tot = mix.reduce((a, b) => a + b[1], 0);
    const pick = () => {
        let t = r() * tot;
        for (const [k, w] of mix) if ((t -= w) <= 0) return k;
        return mix[0][0];
    };
    const water = terrU.uWaterY.value, CS = 40, cells = new Map(), M = new THREE.Matrix4(), qt = new THREE.Quaternion(), Y = new V3(0, 1, 0);
    const put = (kind, vi, x, z, y, s, wide = 1) => {
        const key = Math.floor(x / CS) + "," + Math.floor(z / CS);
        if (!cells.has(key)) cells.set(key, { near: new Map() });
        const c = cells.get(key).near, k = kind + ":" + vi;
        if (!c.has(k)) c.set(k, []);
        qt.setFromAxisAngle(Y, r() * 6.283);
        c.get(k).push(new THREE.Matrix4().compose(new V3(x, y, z), qt, new V3(s * wide, s, s * wide)));
    };
    const rockM = rockSet.geos.map(() => []);
    const free = (x, z, rad) => keepClear.every((k) => Math.hypot(x - k[0], z - k[1]) > k[2] + rad);
    // near planting on a jittered grid
    const step = 3.1;
    for (let gz = 2; gz < 198; gz += step)
        for (let gx = 2; gx < 198; gx += step) {
            const x = gx + (r() - 0.5) * 2.6, z = gz + (r() - 0.5) * 2.6, d = roadDist(x, z), a = r(), b = r();
            if (d < wallDist + 0.9 || !free(x, z, 1)) continue;
            const y = worldY(x, z);
            if (y < water + 0.35) continue;
            const f = dens(x * 0.035, z * 0.035, 3), grove = smooth(0.46, 0.6, f);
            const slope = Math.abs(worldY(x + 1, z) - worldY(x - 1, z)) + Math.abs(worldY(x, z + 1) - worldY(x, z - 1));
            const p = look.treeDensity * lerp(0.16, 1, grove) * (d < wallDist + 4 ? 0.35 : 1);
            if (d > wallDist + 2.4 && a < p && slope < 1.6) {
                const k = pick();
                put(k, (r() * SPECIES[k].geos.length) | 0, x, z, y - 0.05, 0.72 + r() * 0.5, 0.9 + r() * 0.25);
            } else if (b < look.bushes * 0.24 * (0.4 + grove)) put("bush", (r() * 2) | 0, x, z, y - 0.08, 0.7 + r() * 0.9);
            if (r() < look.rocks * 0.1) {
                const s = 0.18 + Math.pow(r(), 3) * 1.5;
                qt.setFromEuler(new THREE.Euler(r() * 0.5, r() * 6.28, r() * 0.5));
                if (d > wallDist + 0.9 + s) rockM[(r() * 4) | 0].push(new THREE.Matrix4().compose(new V3(x, y + s * 0.15, z), qt, new V3(s * (0.8 + r() * 0.5), s, s)));
            }
        }
    // forests rolling over the hills outside the map
    const farN = Math.round(9000 * look.forest * Q().far), kinds = mix.map((m) => m[0]).filter((k) => SPECIES[k].imp);
    const farM = new Map();
    if (kinds.length)
        for (let i = 0; i < farN; i++) {
            const a = r() * 6.283, rad = 100 + Math.pow(r(), 1.6) * 520, x = 100 + Math.cos(a) * rad * 1.12, z = 100 + Math.sin(a) * rad * 1.12;
            if (x > -1 && x < 201 && z > -1 && z < 201) continue;
            if (motor && motorDist(x) < wallDist + 3 && z > -14 && z < 214) continue; // the tunnels
            if (dens(x * 0.014 + 50, z * 0.014 + 50, 3) < 0.47 - look.treeDensity * 0.12) continue;
            const y = naturalElev(x, z) * HS;
            if (y < water + 0.4 || y > look.snowLine + 4) continue;
            const sl = Math.hypot(naturalElev(x + 2, z) * HS - y, naturalElev(x, z + 2) * HS - y);
            if (sl > 1.5) continue;
            let k = pick();
            if (!SPECIES[k].imp) k = kinds[0];
            const v = (r() * SPECIES[k].geos.length) | 0, key = k + ":" + v + ":" + ((a / 6.2832) * 6 | 0), s = 0.85 + r() * 0.75;
            if (!farM.has(key)) farM.set(key, []);
            farM.get(key).push(M.clone().compose(new V3(x, y - 0.1, z), new THREE.Quaternion(), new V3(s, s, s)));
        }
    const inst = (geo, mat, list, shadow, box) => {
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((q, i) => m.setMatrixAt(i, q));
        m.castShadow = shadow;
        m.receiveShadow = shadow;
        m.computeBoundingSphere();
        if (box) m.boundingSphere.radius += box;
        return m;
    };
    for (const [key, list] of farM) {
        const [k, v] = key.split(":");
        natureGroup.add(inst(impGeo, SPECIES[k].imp[v].mat, list, false, 14));
    }
    for (const [key, c] of cells) {
        const [cx, cz] = key.split(",").map(Number), near = new THREE.Group(), low = new THREE.Group(), far = new THREE.Group();
        for (const [k, list] of c.near) {
            const [kind, v] = k.split(":"), sp = SPECIES[kind], g = sp.geos[v];
            // cacti and dead trees have no far version, so they always show
            const tgt = sp.imp ? near : kind === "bush" ? low : natureGroup;
            if (g.wood) {
                const w = inst(g.wood, sp.wood, list, true, 3);
                w.userData.trunk = !!g.leaf; // the leaves' shadow is enough on lite
                tgt.add(w);
            }
            if (g.leaf) {
                const l = inst(g.leaf, sp.leaf, list, true, 3);
                if (sp.imp) shadowAlways(l);
                tgt.add(l);
            }
            if (sp.imp) far.add(inst(impGeo, sp.imp[v].mat, list, false, 10));
        }
        far.visible = false;
        natureGroup.add(near, low, far);
        treeCells.push({ x: (cx + 0.5) * CS, z: (cz + 0.5) * CS, near, low, far });
    }
    uSnowy.value = look.snowy || 0;
    rockSet.mat.color.setRGB(...look.rockTint);
    rockM.forEach((l, i) => byCell(l).forEach((c) => natureGroup.add(inst(rockSet.geos[i], rockSet.mat, c.map((k) => l[k]), true, 1))));
    scene.add(natureGroup);
    detailNature();
}
function detailNature() {
    if (natureGroup) natureGroup.traverse((m) => m.userData.trunk && (m.castShadow = !Q().lite));
}
// Lite: a far tree still throws its real shadow. The leaves are drawn into the
// shadow map even when the view itself only shows the card
function shadowAlways(m) {
    m.userData.full = m.count;
    m.onBeforeShadow = () => (m.count = m.userData.full);
    m.onAfterShadow = () => (m.count = m.userData.shown === false ? 0 : m.userData.full);
}
const LOD_BAND = 6, HALF_CELL = 20;
function updateTreeLOD() {
    const lite = !!Q().lite, p = cam.position;
    // the long lens of the overhead camera needs the change further out
    const lim = Q().trees * (lite ? lerp(1.35, 1, smooth(34, 48, cam.fov)) : cam.fov < 40 ? 1.35 : 1);
    uLod.value.set(lim, lite ? LOD_BAND : 0);
    for (const c of treeCells) {
        const dx = Math.abs(c.x - p.x), dz = Math.abs(c.z - p.z);
        if (!lite) {
            const far = Math.hypot(dx, dz) > lim;
            c.near.visible = c.low.visible = !far;
            c.far.visible = far;
            for (const m of c.near.children) {
                m.visible = true;
                m.userData.shown = true;
                if (m.userData.full) m.count = m.userData.full;
            }
            continue;
        }
        // nearest and furthest corner of the cell decide what it can contain
        const lo = Math.hypot(Math.max(0, dx - HALF_CELL), Math.max(0, dz - HALF_CELL)), hi = Math.hypot(dx + HALF_CELL, dz + HALF_CELL);
        const shown = lo < lim + LOD_BAND;
        c.near.visible = c.low.visible = true;
        c.far.visible = hi > lim - LOD_BAND;
        for (const m of c.near.children) {
            m.userData.shown = shown;
            if (m.userData.full) {
                m.count = shown ? m.userData.full : 0;
                m.visible = shown || Math.hypot(c.x - sun.target.position.x, c.z - sun.target.position.z) < 95; // could its shadow reach the view?
            }
            else m.visible = shown;
        }
    }
}

// ── Grass: a carpet of blades that follows the camera ──────────────────
// Each blade tuft is wrapped around the focus point on the GPU and reads
// the ground height, road edge and dirt patches from the terrain fields.
const grassU = {
    tNoise: terrU.tNoise,
    tHeight: { value: null }, uSpan: { value: 60 }, uFocus, uTime, uCarPos, uH: { value: 0.4 }, uDen: { value: 1 }, uC0: { value: new V3() }, uC1: { value: new V3() },
    uFl: { value: 0 }, uWaterY: terrU.uWaterY, tTrack: terrU.tTrack, uLen: terrU.uLen, uHalf: terrU.uHalf, uPit: terrU.uPit, uPitB: terrU.uPitB, uPatch: { value: 1 }, uRail: { value: -99 }, tLamp: terrU.tLamp, uLamp: terrU.uLamp, uMot: terrU.uMot,
};
const grassMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.7 });
grassMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, grassU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
attribute vec4 seed; uniform sampler2D tHeight; uniform float uSpan, uTime, uH, uDen, uWaterY, uFl, uPatch, uRail; uniform vec4 uMot; uniform vec3 uFocus, uCarPos; varying vec3 vG; varying float vT; varying vec2 vP; ${GLSL_NOISE}${ROAD_FN}${windGLSL}
float hAt(vec2 p){ return texture2D(tHeight, p/${MAP_SIZE}.*${((HN - 1) / HN).toFixed(6)}+${(0.5 / HN).toFixed(6)}).r; }`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.,1.,0.);")
        .replace("#include <begin_vertex>", `
vec2 o = (seed.xy-.5)*uSpan; vec2 c = uFocus.xz; vec2 P = o + floor((c-o)/uSpan+.5)*uSpan;
vec4 rd = roadAt(P); float d = abs(rd.x); float y = hAt(P);
float keep = smoothstep(uHalf+.75, uHalf+1.5, d+(gn(P*1.9)-.5)) * smoothstep(uWaterY+.35,uWaterY+.8,y);
keep *= uPatch < 0. ? mix(.1,1.,patchy(P)) : 1. - uPatch*patchy(P)*.93; keep *= step(gn(P*.31+9.)*.5+seed.w*.5, uDen);
keep *= smoothstep(.5,.4,length((P-c)/uSpan)); keep *= step(uMot.y+.5, abs(P.x-uMot.x)) * step(uMot.w+.5, abs(P.x-uMot.z)); keep *= step(.62, pitAt(rd).z)*step(2.7, abs(P.x-uRail)) * step(-.02, rd.z); keep *= step(0.,P.x)*step(P.x,${MAP_SIZE}.)*step(0.,P.y)*step(P.y,${MAP_SIZE}.);
float mown = smoothstep(uHalf+3.2, uHalf+5., d); // the verge is trimmed
float hh = uH*(.5+seed.z*.8)*mix(.42,1.,mown)*(.7+gn(P*.4)*.6)*keep;
float an = seed.w*6.2832*7.; mat2 rot = mat2(cos(an),sin(an),-sin(an),cos(an));
vec3 transformed = position; transformed.xz = rot*transformed.xz; transformed *= vec3(.55+hh,1.,.55+hh); transformed.y *= hh; if (keep < .05) transformed *= 0.;
vT = uv.y; vP = P; vec3 wq = vec3(P.x,y,P.y); vec3 w = windAt(wq, .16*uH/.4); transformed.xz += w.xz*vT*vT*(hh/.4);
vec2 cd = P-uCarPos.xz; float cp = smoothstep(1.7,.5,length(cd))*step(abs(uCarPos.y-y),1.); transformed.y *= 1.-cp*.8;
transformed += wq; vG = mix(vec3(.85,.92,.8),vec3(1.2,1.05,.8),gn(P*.17))*(.8+seed.z*.4); if (seed.z > 1.-uFl && mown > .5) vG = vec3(-1.-floor(seed.w*3.));`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vG; varying float vT; varying vec2 vP; uniform vec3 uC0, uC1, uLamp; uniform sampler2D tLamp;")
        .replace("#include <emissivemap_fragment>", "if (uLamp.x > 0.) totalEmissiveRadiance += diffuseColor.rgb*uLamp*texture2D(tLamp, vP/200.).r;")
        .replace("#include <map_fragment>", "diffuseColor.rgb = mix(uC0*.55,uC1,vT*vT*.8+vT*.2)*max(vG,vec3(1.)*step(vG.x,0.)); if (vG.x < 0. && vT > .72) diffuseColor.rgb = vG.x > -1.5 ? vec3(.85,.8,.75) : vG.x > -2.5 ? vec3(.85,.55,.04) : vec3(.5,.06,.08);")
        .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
reflectedLight.directDiffuse += directionalLights[0].color*diffuseColor.rgb*vec3(1.,1.05,.5)*vT*(.1+.4*pow(max(0.,dot(-geometryViewDir,directionalLights[0].direction)),3.));
#endif`);
};
let grassMesh = null;
function buildGrass() {
    if (grassMesh) {
        scene.remove(grassMesh);
        grassMesh.geometry.dispose();
    }
    grassU.uRail.value = rail ? rail.x : -99;
    const look = currentLevel.look, n = Q().grass, r = rng(99), g = new THREE.InstancedBufferGeometry(), p = [], u = [], ix = [];
    for (let b = 0; b < 5; b++) {
        const a = b * 2.4 + 0.4, x = Math.cos(a) * 0.12 * (0.4 + b * 0.3), z = Math.sin(a) * 0.12 * (0.4 + b * 0.3), h = 0.7 + r() * 0.5, lx = Math.cos(a * 1.7) * 0.2, lz = Math.sin(a * 1.7) * 0.2, wx = -Math.sin(a) * 0.02, wz = Math.cos(a) * 0.02, k = p.length / 3;
        p.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + lx * 0.35 - wx * 0.8, h * 0.55, z + lz * 0.35 - wz * 0.8, x + lx * 0.35 + wx * 0.8, h * 0.55, z + lz * 0.35 + wz * 0.8, x + lx, h, z + lz);
        u.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0.5, 1);
        ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(ix);
    const s = new Float32Array(n * 4);
    for (let i = 0; i < s.length; i++) s[i] = r();
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(s, 4));
    g.instanceCount = n;
    grassMesh = new THREE.Mesh(g, grassMat);
    grassMesh.frustumCulled = false;
    grassMesh.receiveShadow = true;
    grassU.tHeight.value = heightTex;
    grassU.uH.value = look.grassH;
    grassU.uDen.value = look.grass;
    grassU.uC0.value.set(...look.grassCol);
    grassU.uC1.value.set(...look.grassTip);
    grassU.uFl.value = look.flowers;
    grassU.uPatch.value = look.base === look.alt ? 0 : look.alt === 0 ? -1 : look.base === 0 ? 1 : 0;
    scene.add(grassMesh);
}
