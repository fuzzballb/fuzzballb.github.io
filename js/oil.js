"use strict";
// ── Oil slicks: dropped like a mine, but they take your grip, not your armour ──
const OIL = { r: 2.1, life: 40, max: 24, slide: 0.95, grip: 0.13, spin: 2.6 }; // size; seconds on the road; how many at once; seconds of sliding; grip left; how hard the tail comes round
const slicks = []; // [{col, row, y, pi, owner, age, seen, view}]

function dropOil(o) {
    const v = o.van, c = Math.cos(o.angle), s = Math.sin(o.angle), back = OIL.r + 1.4;
    const m = { col: v ? v.col - Math.cos(v.angle) * back : o.col - c * back, row: v ? v.row - Math.sin(v.angle) * back : o.row - s * back, pi: o.pi, owner: o, age: 0, seen: Math.random() < 0.55 };
    locate(m);
    m.y = getTerrainHeight(m.col, m.row, m);
    if (slicks.length >= OIL.max) slicks.shift();
    slicks.push(m);
    sfxNoise(0.5 * earshot(o), 0.4, 1100, 220, "lowpass", 3);
}
function updateOil(dt, all) {
    for (let i = slicks.length - 1; i >= 0; i--) if ((slicks[i].age += dt) > OIL.life) slicks.splice(i, 1);
    for (const o of all) {
        o.oily = Math.max(0, (o.oily || 0) - dt);
        o.oilSpin = (o.oilSpin || 0) * Math.exp(-dt * 2.4);
        if (o.wreck > 0 || hasFinished(o) || airClearance(o) > 0.25) continue;
        for (const m of slicks) {
            // your own needs a moment, or you would slide off as you drop it
            if (m.age < (o === m.owner ? 1.5 : 0.2) || Math.hypot(o.col - m.col, o.row - m.row) > OIL.r + 0.3 || Math.abs(altitude(o) - m.y) > 1.5) continue;
            if (!o.oily && Math.abs(o.speed) > 6) {
                // round the way it was already sliding or steering
                const way = (o.slip > 0.4 ? -Math.sign(o.slipSigned) : 0) || (Math.abs(o.steer) > 0.15 ? Math.sign(o.steer) : 0) || (Math.random() < 0.5 ? -1 : 1);
                o.oilSpin = way * OIL.spin * smooth(4, 18, Math.abs(o.speed));
                sfxNoise(0.55 * (o === car ? 1 : earshot(o) * 0.6), 0.7, 2400, 600, "bandpass", 2);
                if (o === car) triggerRumble(0.3, 0.6, 350);
                else if (m.owner === car) say("oilhit");
            }
            o.oily = OIL.slide;
        }
        if (o.oily > 0 && Math.abs(o.speed) > 6 && Math.random() < dt * 34) spawnOil(o);
    }
}
// Tyres clean up over the last bit, so the grip comes back gradually
const oilK = (o) => smooth(0, 0.45, o.oily || 0);
const oilGrip = (o) => lerp(1, OIL.grip, oilK(o));

// ── looks: a black puddle with a rainbow sheen, laid over the road ─────
const oilView = { list: null };
function oilTexture() {
    const W = 256, c = makeCanvas(W), g = c.getContext("2d"), r = rng(83);
    const blob = (x, y, R, wob) => {
        const a = r() * 6.28, b = r() * 6.28;
        g.beginPath();
        for (let i = 0; i <= 60; i++) {
            const t = (i / 60) * Math.PI * 2, q = R * (1 + wob * (0.6 * Math.sin(t * 3 + a) + 0.4 * Math.sin(t * 5 + b)));
            g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q);
        }
        g.closePath();
    };
    g.fillStyle = "rgba(5,5,8,.95)";
    blob(128, 128, 96, 0.13);
    g.fill();
    for (let i = 0; i < 9; i++) { // splashes round the edge
        const t = r() * 6.28, d = 104 + r() * 14;
        blob(128 + Math.cos(t) * d, 128 + Math.sin(t) * d, 3 + r() * 6, 0.1);
        g.fill();
    }
    g.globalCompositeOperation = "source-atop";
    g.lineWidth = 7;
    for (const [x, y, R] of [[112, 118, 62], [158, 150, 34]])
        ["#7a3fb0", "#2f6fd0", "#1fa58c", "#b9a52c", "#c0533a"].forEach((col, i) => {
            g.strokeStyle = col;
            g.globalAlpha = 0.42;
            blob(x, y, R - i * 6, 0.12);
            g.stroke();
        });
    return canvasTex(c);
}
const OIL_N = 12;
function buildOil() {
    if (oilView.list) return;
    const map = oilTexture(), uv = [], ix = [];
    for (let a = 0; a <= OIL_N; a++) for (let b = 0; b <= OIL_N; b++) {
        uv.push(a / OIL_N, b / OIL_N);
        const k = a * (OIL_N + 1) + b;
        if (a < OIL_N && b < OIL_N) ix.push(k, k + 1, k + OIL_N + 1, k + 1, k + OIL_N + 2, k + OIL_N + 1);
    }
    oilView.list = Array.from({ length: OIL.max }, () => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(uv.length * 1.5), 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(ix);
        const q = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.12, metalness: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
        q.receiveShadow = true;
        q.renderOrder = 6;
        q.frustumCulled = false;
        q.visible = false;
        scene.add(q);
        return q;
    });
}
function updateOilView() {
    if (!oilView.list) return;
    for (const q of oilView.list) if (q.userData.of && !slicks.includes(q.userData.of)) {
        q.userData.of = null;
        q.visible = false;
    }
    for (const m of slicks) {
        let q = oilView.list.find((v) => v.userData.of === m);
        if (!q) {
            q = oilView.list.find((v) => !v.userData.of);
            if (!q) continue;
            q.userData.of = m;
            q.visible = true;
            const p = q.geometry.attributes.position, turn = (m.col * 7 + m.row * 3) % 6.28, c = Math.cos(turn), s = Math.sin(turn), S = OIL.r * 2.6, at = { pi: m.pi };
            for (let a = 0, k = 0; a <= OIL_N; a++) for (let b = 0; b <= OIL_N; b++, k++) {
                const u = (a / OIL_N - 0.5) * S, v = (b / OIL_N - 0.5) * S, x = m.col + u * c - v * s, z = m.row + u * s + v * c;
                p.setXYZ(k, x, getTerrainHeight(x, z, at) * HS + 0.035, z);
            }
            p.needsUpdate = true;
            q.geometry.computeVertexNormals();
        }
        q.material.opacity = smooth(0, 0.35, m.age) * (1 - smooth(OIL.life - 4, OIL.life, m.age));
    }
}
function spawnOil(o) {
    const c = Math.cos(o.angle), s = Math.sin(o.angle), k = Math.random() < 0.5 ? -0.55 : 0.55;
    emit({ x: o.col - c * 0.95 - s * k, y: altitude(o) * HS + 0.1, z: o.row - s * 0.95 + c * k, vx: o.vx * 0.4 + rnd(1.5), vy: 0.7 + Math.random() * 0.8, vz: o.vy * 0.4 + rnd(1.5), s: 0.06, gs: 0.16, a: 0.8, life: 0.25 + Math.random() * 0.25, c: [0.012, 0.012, 0.016], drag: 1.5 });
}
