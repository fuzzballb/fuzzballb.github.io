"use strict";
// ── Smoke, dust, sparks and cameras ────────────────────────────────────
const FXN = 700;
const fx = { list: [], mesh: null, pos: null, dat: null, col: null };
function initFx() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (k, n) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(FXN * n), n);
        a.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute(k, a);
        return a;
    };
    fx.pos = at("ip", 4); // xyz size
    fx.col = at("ic", 4); // rgb alpha
    fx.dat = at("id", 4); // rotation, spark flag, velocity on screen
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: { value: puffTex() }, sunC: { value: new THREE.Color() }, amb: { value: new THREE.Color() }, sunV: { value: new V3() } },
        vertexShader: `attribute vec4 ip, ic, id; varying vec2 vU; varying vec4 vC; varying float vS; varying float vR;
#include <fog_pars_vertex>
void main(){ vU = position.xy; vC = ic; vS = id.y; vR = id.x; float c = cos(id.x), s = sin(id.x);
 vec4 mvPosition = viewMatrix*vec4(ip.xyz,1.); vec2 q = position.xy;
 if (id.y > .5) { vec3 v = mat3(viewMatrix)*vec3(id.z, 0., id.w); vec2 d = normalize(v.xy+1e-4); q = d*position.y*7. + vec2(-d.y,d.x)*position.x; }
 else { q = mat2(c,s,-s,c)*q; }
 mvPosition.xy += q*ip.w; gl_Position = projectionMatrix*mvPosition;
 #include <fog_vertex>
}`,
        fragmentShader: `varying vec2 vU; varying vec4 vC; varying float vS; varying float vR; uniform sampler2D t; uniform vec3 sunC, amb, sunV; uniform vec3 fogColor; uniform float fogDensity; varying vec3 vFogV;
void main(){ if (vS > .5) { float a = (1.-abs(vU.x))*(1.-vU.y*vU.y); gl_FragColor = vec4(vC.rgb*a*vC.a*14., 0.); return; }
 float a = texture2D(t, vU*.5+.5).a*vC.a; if (a < .004) discard;
 float c = cos(vR), s = sin(vR); vec2 w = mat2(c,s,-s,c)*vU; vec3 n = normalize(vec3(w, .8));
 vec3 L = amb + sunC*(.32+.4*max(0.,dot(n,sunV)));
 float f = 1.-exp(-pow(length(vFogV)*fogDensity,1.25)); gl_FragColor = vec4(mix(vC.rgb*L, fogColor, f)*a, a); }`,
    });
    fx.mesh = new THREE.Mesh(g, m);
    fx.mesh.frustumCulled = false;
    fx.mesh.renderOrder = 5;
    scene.add(fx.mesh);
}
function emit(p) {
    if (fx.list.length >= FXN) fx.list.shift();
    p.age = 0;
    p.rot = Math.random() * 6.28;
    p.vr = (Math.random() - 0.5) * 1.6;
    fx.list.push(p);
}
const rnd = (a) => (Math.random() - 0.5) * a;
// positions use physics coordinates (col, row, elevation)
function spawnDust(col, row, h, n, rgbCol) {
    for (let i = 0; i < n; i++)
        emit({ x: col + rnd(1), y: h * HS + 0.12, z: row + rnd(1), vx: rnd(2.6), vy: 0.5 + Math.random() * 0.8, vz: rnd(2.6), s: 0.2 + Math.random() * 0.2, gs: 1.3, a: 0.42, life: 0.7 + Math.random() * 0.8, c: rgbCol.map((v) => Math.pow(v / 255, 2.2)), drag: 2.2 });
}
function spawnSmoke(p, h, level, vx, vy) {
    emit({ x: p[0] + rnd(0.2), y: h * HS + 0.1, z: p[1] + rnd(0.2), vx: vx * 0.22 + rnd(0.7), vy: 0.35 + Math.random() * 0.4, vz: vy * 0.22 + rnd(0.7), s: 0.2, gs: 1.25, a: 0.2 + 0.24 * level, life: 1 + Math.random() * 1.1, c: looseRoad() ? currentLevel.look.dust.map((v) => Math.pow(v / 255, 2.2)) : currentLevel.look.wet ? [0.62, 0.66, 0.7] : [0.7, 0.7, 0.72], drag: 1.6 });
}
function spawnSparks(col, row, h, n, vx, vy) {
    for (let i = 0; i < n; i++)
        emit({ spark: true, x: col, y: h * HS, z: row, vx: vx * 0.5 + rnd(7), vy: 1 + Math.random() * 3, vz: vy * 0.5 + rnd(7), s: 0.016, gs: 0, a: 1, life: 0.2 + Math.random() * 0.4, c: [1, 0.55 + Math.random() * 0.25, 0.18], drag: 0.6 });
}
function clearFx() {
    fx.list.length = 0;
    flushSkids(true);
}
function updateFx(dt) {
    const L = fx.list, P = fx.pos.array, C = fx.col.array, D = fx.dat.array;
    let n = 0;
    for (let i = L.length - 1; i >= 0; i--) {
        const p = L[i];
        p.age += dt;
        if (p.age >= p.life) {
            L.splice(i, 1);
            continue;
        }
        const d = Math.exp(-p.drag * dt);
        p.vx = p.vx * d + (p.spark ? 0 : 0.5 * dt);
        p.vz *= d;
        p.vy = p.spark ? p.vy - 11 * dt : p.vy * d;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rot += p.vr * dt;
    }
    if (!Q().ao) L.length = Math.min(L.length, Q().potato ? 60 : Q().lite ? 160 : 350);
    // far to near so the soft puffs layer properly
    const cp = cam.position;
    for (const p of L) p.d = (p.x - cp.x) ** 2 + (p.y - cp.y) ** 2 + (p.z - cp.z) ** 2;
    L.slice().sort((a, b) => b.d - a.d).forEach((p) => {
        const t = p.age / p.life, o = n * 4;
        P[o] = p.x;
        P[o + 3] = p.s + p.gs * (1 - Math.pow(1 - t, 2));
        P[o + 1] = p.y + (p.spark ? 0 : P[o + 3] * 0.62); // sit on the ground, not in it
        P[o + 2] = p.z;
        C[o] = p.c[0];
        C[o + 1] = p.c[1];
        C[o + 2] = p.c[2];
        C[o + 3] = p.spark ? 1 - t : p.a * Math.min(1, t * 9) * Math.pow(1 - t, 1.6);
        // smoke from damage never blinds the driver
        if (p.clear) C[o + 3] *= smooth(1.8, 7.5, Math.sqrt(p.d));
        D[o] = p.rot;
        D[o + 1] = p.spark ? 1 : 0;
        D[o + 2] = p.vx;
        D[o + 3] = p.vz;
        n++;
    });
    fx.mesh.geometry.instanceCount = n;
    fx.pos.needsUpdate = fx.col.needsUpdate = fx.dat.needsUpdate = true;
    const u = fx.mesh.material.uniforms;
    u.sunC.value.copy(sun.color).multiplyScalar(sun.intensity * 0.3);
    u.amb.value.copy(skyU.hor.value).lerp(skyU.zen.value, 0.4).multiplyScalar(0.6);
    u.sunV.value.copy(sun.userData.dir).transformDirection(cam.matrixWorldInverse);
}

// ── Cameras ────────────────────────────────────────────────────────────
const CAMS = ["Classic", "Chase", "Bonnet"];
let camMode = clamp(+loadPref("cam", "0") || 0, 0, 2);
const cs = { cut: true, look: new V3(), pos: new V3(), head: 0, shake: 0, zoom: 1, tv: 0, tvT: 0, tvPos: new V3(), tvKind: 0, tvFov: 30, up: 0 };
function cycleCamera() {
    if (gameState !== STATE.RACING) return;
    camMode = (camMode + 1) % CAMS.length;
    savePref("cam", camMode);
    cs.cut = true;
    toast("Camera: " + CAMS[camMode]);
}
const cutCamera = () => {
    cs.cut = true;
    cs.tvT = 0;
};
const shake = (k) => (cs.shake = Math.min(1, cs.shake + k * 0.8));

function updateCamera(dt) {
    const f = demoFocus();
    if (!f) return;
    const y = (f.airborne ? f.jumpBaseH + f.airHeight : getTerrainHeight(f.col, f.row, f)) * HS;
    // from the driver's seat, a wreck is watched from outside
    const mode = camMode === 2 && f.wreck > 0 ? 1 : camMode;
    if (mode !== cs.mode) cs.cut = true;
    cs.mode = mode;
    const P = new V3(f.col, y, f.row), racing = f === car, cut = cs.cut, e = (k) => (cut ? 1 : 1 - Math.exp(-dt * k));
    const wide = window.innerWidth / window.innerHeight;
    uCarPos.value.copy(P).y += 0.5;
    uSee.value = 0;
    let fov = 40, blur = 0, rad = 48;
    if (racing && mode === 0) {
        // The original three-quarter view, now with a real lens
        const lead = new V3(f.vx || 0, 0, f.vy || 0).multiplyScalar(0.3);
        const tgt = P.clone().add(lead);
        cs.look.lerp(tgt, e(4.5));
        const sp = Math.min(1, Math.abs(f.speed) / 25);
        cs.zoom += (lerp(29, 37, sp) * (wide < 1 ? 1.35 : 1) - cs.zoom) * e(1.4);
        const el = 0.74, d = cs.zoom;
        cam.position.set(cs.look.x + d * Math.cos(el) * 0.7071, cs.look.y + d * Math.sin(el), cs.look.z + d * Math.cos(el) * 0.7071);
        cam.up.set(0, 1, 0);
        cam.lookAt(cs.look);
        fov = 32;
        uSee.value = 1;
        rad = 46;
        uFocus.value.copy(cs.look);
    } else if (racing) {
        const vang = f.speed > 3 ? Math.atan2(f.vy, f.vx) : f.angle;
        const aim = f.angle + angDiff(vang - f.angle) * (mode === 1 ? 0.35 : 0);
        if (cut) cs.head = aim;
        cs.head += angDiff(aim - cs.head) * e(mode === 1 ? 7 : 30);
        const c = Math.cos(cs.head), s = Math.sin(cs.head), sp = clamp(Math.abs(f.speed) / 27, 0, 1);
        if (cut) cs.up = P.y;
        cs.up += (P.y - cs.up) * e(9);
        if (mode === 1) {
            const tow = f.van ? 1 : raceModels[raceModels.length - 1].model.tall || 0, d = (lerp(4.5, 5.0, sp) + 3.6 * tow) * (wide < 1 ? 1.35 : 1); // back and up, to see over a caravan or a tall body
            const px = P.x - c * d, pz = P.z - s * d;
            const gy = clamp(px, 0, 200) === px && clamp(pz, 0, 200) === pz ? worldY(px, pz) : cs.up;
            cam.position.set(px, Math.max(cs.up + 1.72 + 1.5 * tow, gy + 0.75), pz);
            cam.lookAt(P.x + c * 4, cs.up + 0.62, P.z + s * 4);
            fov = lerp(56, 71, sp * sp);
            blur = 0.055 * smooth(0.6, 1, sp);
            uSee.value = 1;
        } else {
            const own = raceModels[raceModels.length - 1].model, n = own.st, [ex, ey] = own.eye || [0.28, 1.12];
            cam.position.set(P.x + c * ex, P.y + ey, P.z + s * ex);
            cam.lookAt(P.x + c * 12, P.y + ey - 0.27 + Math.sin(n.nz) * 12, P.z + s * 12);
            fov = lerp(66, 80, sp * sp);
            blur = 0.07 * smooth(0.6, 1, sp);
        }
        rad = 40;
        uFocus.value.set(P.x + c * 21, P.y, P.z + s * 21);
    } else {
        // Menus: trackside TV coverage of the demo race
        cs.tvT -= dt;
        const far = P.distanceTo(cs.tvPos);
        if (cs.tvT <= 0 || far > 58) {
            cs.tvT = 9;
            cs.tvKind = (cs.tvKind + 1) % 3;
            const n = racePath.length, ahead = f.pathIdx + Math.round((cs.tvKind === 1 ? 26 : 34) / pathStep);
            const i = ahead % n, bend = pathCurv[i] > 0 ? -1 : 1, side = pitExt(i * pathStep, bend) ? -bend : bend;
            const off = side * (cs.tvKind === 2 ? wallDist + 1 : halfW + 1.6);
            cs.tvPos.set(racePath[i][0] + pathN[i][0] * off, 0, racePath[i][1] + pathN[i][1] * off);
            cs.tvPos.y = (deckAt[i] ? pathElev[i] * HS : worldY(clamp(cs.tvPos.x, 0, 200), clamp(cs.tvPos.z, 0, 200))) + [0.55, 1.1, 5.2][cs.tvKind];
            cs.cut = true;
            cs.look.copy(P);
        }
        cs.look.lerp(P.clone().add(new V3((f.vx || 0) * 0.12, 0.45, (f.vy || 0) * 0.12)), cs.cut ? 1 : 1 - Math.exp(-dt * 7));
        cam.position.copy(cs.tvPos);
        cam.lookAt(cs.look);
        const d = cam.position.distanceTo(cs.look), want = clamp((2 * Math.atan(5.4 / Math.max(3, d)) * 180) / Math.PI, 13, 62);
        cs.tvFov += (want - cs.tvFov) * (cs.cut ? 1 : 1 - Math.exp(-dt * 2.4));
        fov = cs.tvFov * (wide < 1 ? 1.5 : 1);
        uSee.value = 1;
        uFocus.value.copy(cam.position).lerp(cs.look, clamp(16 / Math.max(d, 16), 0.2, 0.8));
        rad = 44;
        uFocus.value.y = P.y;
    }
    if (cs.shake > 0.01) {
        cs.shake *= Math.exp(-dt * 6);
        const k = cs.shake * cs.shake * (camMode === 0 && racing ? 0.5 : 0.16), t = uTime.value * 47;
        cam.position.x += Math.sin(t * 1.1) * k;
        cam.position.y += Math.sin(t * 1.7) * k;
        cam.rotation.z += Math.sin(t * 1.3) * k * 0.08;
    }
    if (racing && mode) {
        fov += 9 * turboK(f);
        blur += 0.03 * turboK(f);
    }
    if (cam.fov !== fov) {
        cam.fov = cut ? fov : lerp(cam.fov, fov, e(6));
        cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    cs.cut = false;
    finalMat.uniforms.blur.value = blur;
    // shadows and grass follow what the lens sees
    const st = racing ? (camMode === 0 ? cs.look : uFocus.value) : P.clone().lerp(cam.position, 0.3);
    // lite only draws the shadows this camera can see
    if (Q().lite && racing) rad = camMode === 0 ? 36 : 34;
    aimSun(new V3(st.x, P.y, st.z), rad);
}
