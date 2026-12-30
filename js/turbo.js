"use strict";
// ── Turbo pads: a shove at the start of a straight (weapon races only) ──
const TURBO = { time: 1.3, fade: 0.5, top: 0.3, push: 26, len: 4.4, wide: 3.4 }; // seconds, the last of them easing off; extra top speed; acceleration; size on the road
let pads = []; // [{i, s, w}]: path index and arc length of the middle, offset from the centreline

// One where each straight opens up, and another further on if it is long enough
function placePads() {
    pads = [];
    if (!weaponsOn || trial()) return;
    const run = 26 + 16 / traction(); // room to use it, and to brake again after
    findPads(run, 0.018);
    if (!pads.length) findPads(run * 0.85, 0.022); // a twisty track still gets one if it can
}
function findPads(run, bend) {
    const n = racePath.length, at = (i) => ((i % n) + n) % n, straight = (i) => Math.abs(pathCurv[at(i)]) < bend;
    // from a to b past the point, wrapping round the lap
    const within = (s, p, a, b) => {
        const d = (((p - s - a) % trackLen) + trackLen) % trackLen;
        return d <= b - a;
    };
    const free = (i) => {
        const s = at(i) * pathStep;
        if (within(s, 0, gridSlots()[FIELD - 1][0] - 3, 26)) return false; // the grid and the first metres after it
        if (ramps.some((r) => within(s, r, -26, run + 6))) return false; // no flying start off a jump, nor one to sail over
        for (let k = -8; k <= 8; k++) if (deckAt[at(i + k)]) return false;
        return true;
    };
    let from = 0;
    while (from < n && straight(from)) from++;
    if (from === n) return;
    for (let o = 1; o <= n; o++) {
        if (!straight(from + o)) continue;
        let end = o;
        while (straight(from + end)) end++;
        const need = Math.round(run / pathStep), lead = clamp(end - o - need, 0, Math.round(12 / pathStep));
        for (let k = o + lead; k + need <= end; ) {
            const i = at(from + k);
            if (!free(i)) {
                k += 2;
                continue;
            }
            // beside the racing line, so it takes a small detour; left and right in turn
            // where that runs down the middle, and out of the way of the pit lane
            const s = i * pathStep, byPit = pit && (within(pit.s0, s, -42, PIT.len + 4));
            const line = raceLine[i], side = Math.abs(line) > 1.2 ? Math.sign(line) : pads.length % 2 ? -1 : 1;
            pads.push({ i, s, w: byPit ? -pit.side * halfW * 0.2 : side * halfW * 0.36 });
            k += Math.round(70 / pathStep);
        }
        o = end;
    }
}

const turboK = (o) => Math.min(1, (o.turbo || 0) / TURBO.fade);
const turboTop = (o) => 1 + TURBO.top * turboK(o);

function updatePads(dt) {
    const racing = gameState === STATE.RACING;
    for (const o of racing ? racers() : aiCars) {
        o.turbo = dazed(o) || o.braking > 0.5 ? 0 : Math.max(0, (o.turbo || 0) - dt);
        if (o.turbo > 0 && Math.random() < dt * 60 * turboK(o)) spawnTurbo(o);
        if (!pads.length || o.speed < 3 || o.wreck > 0 || airClearance(o) > 0.25 || (racing && hasFinished(o)) || !isGoingForward(o)) continue;
        for (const p of pads) {
            const ds = Math.abs(o.s - p.s);
            if (Math.min(ds, trackLen - ds) > TURBO.len / 2 + 0.6 || Math.abs(o.w - p.w) > TURBO.wide / 2 + 0.3) continue;
            const fresh = o.turbo < TURBO.time * 0.6;
            o.turbo = TURBO.time;
            if (!fresh) continue;
            if (racing) sfxTurbo(o === car ? 1 : earshot(o) * 0.5);
            if (racing && o === car) {
                triggerRumble(0.4, 0.7, 260);
                shake(0.25);
            }
        }
    }
}
// Rivals: the lane that takes in the next pad, or null. The better ones hardly miss any
function seekPad(ai) {
    if (!pads.length || ai.pitting || ai.speed < 6) return null;
    for (let k = 0; k < pads.length; k++) {
        const p = pads[k], d = (((p.s - ai.pathIdx * pathStep) % trackLen) + trackLen) % trackLen;
        if (d > 24) continue;
        // makes up its mind once per pad and lap
        const id = k + pads.length * ai.lap;
        if (ai.padId !== id) {
            ai.padId = id;
            ai.padGo = Math.random() < clamp((difficulty().pace - 0.6) * 2, 0, 0.95);
        }
        return ai.padGo ? p.w - (raceLine ? raceLine[ai.pathIdx] : 0) : null;
    }
    return null;
}
function sfxTurbo(vol) {
    sfxNoise(0.6 * vol, 0.9, 500, 5200, "bandpass", 1.1);
    sfxBeep(420, 0.16, "sawtooth", 0.09 * vol);
    sfxBeep(840, 0.3, "sawtooth", 0.08 * vol, 0.09);
}

// ── looks: a dark plate in the road with arrows of light running over it ──
let padGroup = null, padMats = null;
function padMaterials() {
    if (padMats) return padMats;
    const W = 256, H = 192, plate = makeCanvas(W, H), g = plate.getContext("2d");
    g.fillStyle = "rgba(14,17,21,.94)";
    g.beginPath();
    g.roundRect(3, 3, W - 6, H - 6, 16);
    g.fill();
    g.strokeStyle = "rgba(120,215,235,.9)";
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(9, 9, W - 18, H - 18, 11);
    g.stroke();
    const arrow = makeCanvas(128, 256), a = arrow.getContext("2d");
    a.strokeStyle = "#fff";
    a.lineWidth = 30;
    a.lineJoin = "miter";
    a.beginPath(); // one per repeat, pointing along +u
    a.moveTo(24, 26);
    a.lineTo(92, 128);
    a.lineTo(24, 230);
    a.stroke();
    const flat = (k) => ({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
    return (padMats = {
        plate: new THREE.MeshStandardMaterial({ map: canvasTex(plate), roughness: 0.5, metalness: 0.2, ...flat(4) }),
        arrows: new THREE.MeshBasicMaterial({ map: canvasTex(arrow, { repeat: true }), color: new THREE.Color(0.25, 2.1, 3), ...flat(6) }),
    });
}
// A patch of road surface, u running with the traffic
function padGeo(p, len, wide, lift, reps) {
    const n = racePath.length, nx = Math.ceil(len / 0.3), nz = Math.ceil(wide / 0.3), pos = [], uv = [], ix = [];
    for (let a = 0; a <= nx; a++) {
        const f = (((p.s + (a / nx - 0.5) * len) / pathStep) % n + n) % n, i = Math.floor(f), j = (i + 1) % n, t = f - i;
        for (let b = 0; b <= nz; b++) {
            const w = p.w + (b / nz - 0.5) * wide;
            const x = lerp(racePath[i][0] + pathN[i][0] * w, racePath[j][0] + pathN[j][0] * w, t), z = lerp(racePath[i][1] + pathN[i][1] * w, racePath[j][1] + pathN[j][1] * w, t);
            pos.push(x, worldY(x, z) + lift, z);
            uv.push((a / nx) * reps, b / nz);
            if (a < nx && b < nz) {
                const k = a * (nz + 1) + b;
                ix.push(k, k + 1, k + nz + 1, k + 1, k + nz + 2, k + nz + 1);
            }
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
        g.index.array.reverse();
        g.computeVertexNormals();
    }
    return g;
}
function buildPads() {
    if (padGroup) disposeTree(padGroup);
    padGroup = null;
    if (!pads.length) return;
    const m = padMaterials();
    padGroup = new THREE.Group();
    for (const p of pads) {
        const plate = new THREE.Mesh(padGeo(p, TURBO.len, TURBO.wide, 0.03, 1), m.plate), arrows = new THREE.Mesh(padGeo(p, TURBO.len - 0.5, TURBO.wide - 0.7, 0.04, 3), m.arrows);
        plate.receiveShadow = true;
        plate.renderOrder = 6;
        arrows.renderOrder = 7;
        padGroup.add(plate, arrows);
    }
    scene.add(padGroup);
}
function updatePadsView() {
    if (padGroup) padMats.arrows.map.offset.x = -((uTime.value * 1.8) % 1);
}
// Blue flame out of the back
function spawnTurbo(o) {
    const c = Math.cos(o.angle), s = Math.sin(o.angle), y = altitude(o) * HS + 0.32;
    for (const k of [-0.3, 0.3])
        emit({ x: o.col - c * 1.45 - s * k, y, z: o.row - s * 1.45 + c * k, vx: o.vx * 0.9 + rnd(0.3), vy: 0.1 + Math.random() * 0.3, vz: o.vy * 0.9 + rnd(0.3), s: 0.15, gs: -0.09, a: 0.85, life: 0.08 + Math.random() * 0.1, c: [0.7, 2.6 + Math.random() * 1.6, 9], drag: 1 });
}
