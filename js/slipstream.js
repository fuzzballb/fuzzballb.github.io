"use strict";
// ── Slipstream: a tow in the hole another car punches in the air ───────
const DRAFT = { near: 4.5, far: 15, wide: 1.5, top: 0.07, pull: 0.3, build: 1.5, fade: 0.8 }; // map units; extra top speed and acceleration; per second
const RIVAL_TOW = { top: 0.13, pull: 0.45, seek: 19, pass: 1.5 }; // rivals gain more, and hunt for it from this far back; seconds spent passing
// How strongly o sits in somebody's wake right now, and whose
function findTow(o, field) {
    o.towedBy = null;
    if (o.speed < 9 || o.wreck > 0 || o.airborne) return 0;
    const c = Math.cos(o.angle), s = Math.sin(o.angle);
    let best = 0;
    for (const t of field) {
        if (t === o || t.wreck > 0 || t.speed < 9 || Math.cos(t.angle - o.angle) < 0.85 || Math.abs(altitude(t) - altitude(o)) > 3) continue;
        const tail = t.van || t, dx = tail.col - o.col, dy = tail.row - o.row, f = dx * c + dy * s, l = Math.abs(-dx * s + dy * c);
        if (f < 1.8 || f > DRAFT.far) continue;
        // strongest right behind; swing out to pass and it is gone
        const k = (1 - smooth(DRAFT.near, DRAFT.far, f)) * (1 - smooth(DRAFT.wide * 0.45, DRAFT.wide, l)) * smooth(9, 17, o.speed);
        if (k > best) {
            best = k;
            o.towedBy = t;
        }
    }
    return best;
}
function updateDrafts(dt) {
    const field = gameState === STATE.RACING ? racers() : aiCars;
    for (const o of field) {
        const want = findTow(o, field), d = o.draft || 0;
        // builds up in the wake, and carries you a moment longer when you pull out
        o.draft = want > d ? Math.min(want, d + DRAFT.build * dt) : Math.max(want, d - DRAFT.fade * dt);
        o.wake = lerp(o.wake || 0, want, Math.min(1, dt * 5));
        if (o.towedBy) o.lastTow = o.towedBy;
    }
}
const towTop = (o) => 1 + (o === car ? DRAFT.top : RIVAL_TOW.top * difficulty().tow) * (o.draft || 0);
const towPull = (o) => 1 + (o === car ? DRAFT.pull : RIVAL_TOW.pull * difficulty().tow) * (o.draft || 0);
// Rivals: on a straight, tuck in behind the car ahead, charge up, then swing out.
// Gives the lane to aim for, or null to drive as usual
function huntTow(ai, field, g, dt) {
    ai.passing = Math.max(0, (ai.passing || 0) - dt);
    if (ai.speed < 12 || ai.wreck > 0 || dazed(ai)) return null;
    const c = Math.cos(ai.angle), s = Math.sin(ai.angle);
    const n = racePath.length, own = raceLine ? raceLine[ai.pathIdx] : 0;
    for (const t of field) {
        // door to door: leave room until one of us is clear
        const dx = t.col - ai.col, dy = t.row - ai.row, l = -dx * s + dy * c;
        if (t !== ai && Math.abs(dx * c + dy * s) < 3 && Math.abs(l) > 0.9 && Math.abs(l) < 2.6) return clamp(ai.lane + (l > 0 ? -0.8 : 0.8), -3.2, 3.2);
    }
    for (let u = 0; u < 34; u += 3) if (lineSpeed[(ai.pathIdx + Math.round(u / pathStep)) % n] * g < ai.maxSpeed * 0.92) return null;
    let best = null, gap = RIVAL_TOW.seek;
    for (const t of field) {
        if (t === ai || t.wreck > 0 || t.speed < ai.speed * 0.75 || Math.abs(t.w) > halfW || Math.cos(t.angle - ai.angle) < 0.9) continue;
        const tail = t.van || t, dx = tail.col - ai.col, dy = tail.row - ai.row, f = dx * c + dy * s, l = -dx * s + dy * c;
        if (f > 1.5 && f < gap && Math.abs(l) < 5) {
            best = t;
            gap = f;
        }
    }
    if (!best) return null;
    // close enough, or closing too fast to stay behind: out to the side with the most room
    if (!ai.passing && gap < 3.8 + Math.max(0, ai.speed - best.speed) * 0.45) {
        ai.passing = RIVAL_TOW.pass;
        ai.passSide = best.w > 0 ? -1 : 1;
    }
    return best.w - own + (ai.passing ? ai.passSide * 2.7 : 0);
}

// ── faint stripes of air, streaming from the car in front past the one behind ──
const AIR = { n: 22, mesh: null, a: null, b: null, seeds: [] };
function buildAir() {
    const N = AIR.n * FIELD, g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const k of ["a", "b"]) {
        AIR[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
        AIR[k].setUsage(THREE.DynamicDrawUsage);
        g.setAttribute("p" + k, AIR[k]);
    }
    const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { res: { value: new THREE.Vector2(1, 1) } },
        // pa, pb: both ends; pa.w: strength. At least a pixel wide, however far away
        vertexShader: `attribute vec4 pa, pb; uniform vec2 res; varying vec3 vA;
void main(){ vec4 A = projectionMatrix*viewMatrix*vec4(pa.xyz,1.), B = projectionMatrix*viewMatrix*vec4(pb.xyz,1.); vA = vec3(position.x, position.y, pa.w);
 if (A.w < .15 || B.w < .15) { gl_Position = vec4(2.,2.,2.,1.); return; }
 vec4 P = mix(A,B,position.x); vec2 d = normalize((B.xy/B.w-A.xy/A.w)*res+1e-5), n = vec2(-d.y,d.x);
 float px = max(1.1*res.y/1080., .013*projectionMatrix[1][1]*res.y*.5/P.w); P.xy += n*position.y*px*2./res*P.w; gl_Position = P; }`,
        fragmentShader: "varying vec3 vA; void main(){ float e = sin(vA.x*3.1416); gl_FragColor = vec4(vec3(.82,.88,.95), vA.z*e*e*(1.-vA.y*vA.y)); }",
    });
    AIR.mesh = new THREE.Mesh(g, m);
    AIR.mesh.frustumCulled = false;
    AIR.mesh.renderOrder = 6;
    scene.add(AIR.mesh);
    const r = rng(5);
    for (let i = 0; i < N; i++) {
        // round the outline of a car: over the roof and along both sides
        const t = r() * Math.PI, grow = 0.92 + r() * 0.35;
        AIR.seeds.push({ l: Math.cos(t) * 0.78 * grow, h: 0.16 + Math.sin(t) * 0.86 * grow, u: r(), v: 0.75 + r() * 0.5, len: 0.8 + r() * 1.5, k: 0.5 + r() * 0.5 });
    }
}
function drawAir(dt) {
    if (!AIR.mesh) buildAir();
    const A = AIR.a.array, B = AIR.b.array, field = gameState === STATE.RACING || gameState === STATE.PAUSED ? racers() : aiCars;
    let n = 0;
    field.forEach((o, c) => {
        const t = o.lastTow, k = o.wake || 0;
        if (!t || k < 0.03 || c >= FIELD || !field.includes(t)) return;
        const tail = t.van || t, ax = tail.col - Math.cos(tail.angle) * 1.2, az = tail.row - Math.sin(tail.angle) * 1.2, ay = altitude(tail) * HS;
        const end = o.van ? 6 : 2.6, bx = o.col - Math.cos(o.angle) * end, bz = o.row - Math.sin(o.angle) * end, by = altitude(o) * HS;
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 2 || L > 26) return;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let i = 0; i < AIR.n; i++) {
            const s = AIR.seeds[c * AIR.n + i];
            s.u += (dt * s.v * 17) / L;
            if (s.u > 1) s.u -= 1;
            // the wake opens a little towards the back
            const at = (u, out, q) => {
                const w = s.l * (0.82 + 0.3 * u);
                out[q] = lerp(ax, bx, u) + nx * w;
                out[q + 1] = lerp(ay, by, u) + s.h * (0.9 + 0.2 * u) + 0.02 * Math.sin(u * 9 + s.v * 20);
                out[q + 2] = lerp(az, bz, u) + nz * w;
            };
            const q = n * 4;
            at(s.u, A, q);
            at(Math.min(1, s.u + s.len / L), B, q);
            A[q + 3] = 0.34 * s.k * k * Math.min(1, s.u * 7) * Math.min(1, (1 - s.u) * 5) * (o === car || t === car ? 1 : 0.7);
            n++;
        }
    });
    AIR.mesh.geometry.instanceCount = n;
    AIR.mesh.visible = n > 0;
    AIR.a.needsUpdate = AIR.b.needsUpdate = true;
    AIR.mesh.material.uniforms.res.value.set(renderer.domElement.width, renderer.domElement.height);
}
