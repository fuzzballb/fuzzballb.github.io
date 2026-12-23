"use strict";
// ── Bridges, the railway and its train ─────────────────────────────────
let bridgeGroup = null, trainCars = [];
const BM = {};
function bridgeMaterials() {
    if (BM.deck) return BM;
    // across the road: footway, line, tarmac, line, footway
    const W = 512, c = makeCanvas(W), g = c.getContext("2d"), n = tileNoise(W, 6, 5, 77), im = g.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const v = 58 + n[y * W + x] * 34;
        im.data.set([v, v * 0.99, v * 0.97, 255], (y * W + x) * 4);
    }
    g.putImageData(im, 0, 0);
    BM.tar = c;
    const std = (o) => new THREE.MeshStandardMaterial({ transparent: true, ...o });
    BM.deck = std({ roughness: 0.86 });
    BM.conc = std({ color: 0xa39f96, roughness: 0.88, side: THREE.DoubleSide });
    BM.steel = std({ color: 0x7d8288, roughness: 0.45, metalness: 0.75, side: THREE.DoubleSide });
    BM.fade = [BM.deck, BM.conc, BM.steel];
    const solid = (o) => new THREE.MeshStandardMaterial(o);
    BM.wall = solid({ color: 0x98948b, roughness: 0.9 });
    BM.ballast = solid({ map: canvasTex(gravel(), { repeat: true }), roughness: 1 });
    BM.sleeper = solid({ color: 0x4a3b2e, roughness: 0.95 });
    BM.rail = solid({ color: 0x8f8a84, roughness: 0.3, metalness: 0.9 });
    BM.hole = new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.BackSide });
    BM.paint = solid({ vertexColors: true, roughness: 0.55, metalness: 0.15 });
    BM.lamp = solid({ color: 0xfff4d8, emissive: 0xffe2a8, emissiveIntensity: 5 });
    BM.hazard = solid({ map: canvasTex(hazard(), { repeat: true }), roughness: 0.7 });
    return BM;
}
function gravel() {
    const c = makeCanvas(256), g = c.getContext("2d"), r = rng(5);
    g.fillStyle = "#6b655c";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
        const v = 60 + r() * 110;
        g.fillStyle = `rgb(${v},${v * 0.95},${v * 0.88})`;
        g.fillRect(r() * 256, r() * 256, 2 + r() * 4, 2 + r() * 4);
    }
    return c;
}
function hazard() {
    const c = makeCanvas(128), g = c.getContext("2d");
    g.fillStyle = "#d9a514";
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#17171a";
    for (const x of [-64, 0, 64, 128]) {
        g.beginPath();
        g.moveTo(x, 128); g.lineTo(x + 32, 128); g.lineTo(x + 96, 0); g.lineTo(x + 64, 0);
        g.fill();
    }
    return c;
}
// Road texture for this track's width
function deckTexture() {
    const c = makeCanvas(1024, 512), g = c.getContext("2d"), H = 512, full = wallDist * 2, px = (v) => (v / full) * H;
    for (let i = 0; i < 2; i++) g.drawImage(BM.tar, i * 512, 0);
    const foot = px(wallDist - halfW);
    for (const y of [0, H - foot]) {
        g.fillStyle = "rgba(168,163,152,.86)";
        g.fillRect(0, y, 1024, foot);
        g.fillStyle = "rgba(40,38,34,.5)";
        for (let x = 0; x < 1024; x += 128) g.fillRect(x, y, 2, foot);
        g.fillRect(0, y ? y : foot - 2, 1024, 3);
    }
    g.fillStyle = "rgba(225,224,214,.85)";
    for (const y of [foot + px(0.34), H - foot - px(0.5)]) g.fillRect(0, y, 1024, px(0.17));
    g.fillStyle = "rgba(8,8,8,.22)";
    for (const o of [-1.4, 0.6]) g.fillRect(0, H / 2 + px(o), 1024, px(0.9));
    return canvasTex(c, { repeat: true });
}

function buildBridges() {
    if (bridgeGroup) disposeTree(bridgeGroup);
    const G = (bridgeGroup = new THREE.Group()), m = bridgeMaterials(), n = racePath.length;
    trainCars = [];
    const add = (g, mat, cast = true) => {
        const q = new THREE.Mesh(g, mat);
        q.castShadow = cast;
        q.receiveShadow = true;
        G.add(q);
        return q;
    };
    if (bridges.length) {
        if (m.deck.map) m.deck.map.dispose();
        m.deck.map = deckTexture();
        m.deck.needsUpdate = true;
    }
    for (const b of bridges) {
        const len = (b.b - b.a + n) % n, idx = [];
        for (let k = -1; k <= len + 1; k++) idx.push((b.a + k + n) % n);
        // sweep one edge of a cross-section along the bridge
        const sweep = (a, c, uv = 0.0625) => stripGeo(idx.map((i) => [a, c].map(([o, h]) => [racePath[i][0] + pathN[i][0] * o, pathElev[i] * HS + h, racePath[i][1] + pathN[i][1] * o])), uv);
        const W = wallDist, T = 0.62;
        add(stripGeo(idx.map((i) => [W, W / 2, 0, -W / 2, -W].map((o) => [racePath[i][0] + pathN[i][0] * o, pathElev[i] * HS + 0.045, racePath[i][1] + pathN[i][1] * o])), 0.0625 * pathStep * 0.8), m.deck);
        const conc = [sweep([-W - 0.4, -T], [W + 0.4, -T])], steel = [];
        for (const s of [1, -1]) {
            const P = [[W, 0.03], [W, 0.42], [W + 0.4, 0.42], [W + 0.4, -T]];
            for (let k = 0; k < 3; k++) conc.push(sweep([s * P[k][0], P[k][1]], [s * P[k + 1][0], P[k + 1][1]]));
            steel.push(sweep([s * (W + 0.17), 0.78], [s * (W + 0.17), 0.86]), sweep([s * (W + 0.13), 0.86], [s * (W + 0.27), 0.86]));
            for (let k = 0; k < idx.length; k += 4) {
                const i = idx[k], o = s * (W + 0.2);
                steel.push(new THREE.CylinderGeometry(0.035, 0.035, 0.46, 6).translate(racePath[i][0] + pathN[i][0] * o, pathElev[i] * HS + 0.63, racePath[i][1] + pathN[i][1] * o));
            }
        }
        // girders underneath
        for (const o of [-0.7, -0.23, 0.23, 0.7]) conc.push(sweep([o * W - 0.22, -T], [o * W - 0.22, -T - 0.42]), sweep([o * W + 0.22, -T], [o * W + 0.22, -T - 0.42]), sweep([o * W - 0.22, -T - 0.42], [o * W + 0.22, -T - 0.42]));
        const flat = (g) => (g.index ? g.toNonIndexed() : g);
        add(THREE.mergeGeometries(conc.map(flat)), m.conc);
        add(THREE.mergeGeometries(steel.map(flat)), m.steel);
        // abutments, and piers beside whatever passes below
        const solid = [], low = b.low * HS;
        const block = (i, along, across, w, d, top) => {
            const x = racePath[i][0] + pathT[i][0] * along + pathN[i][0] * across, z = racePath[i][1] + pathT[i][1] * along + pathN[i][1] * across, bot = Math.min(low, worldY(x, z)) - 1.2;
            solid.push(new THREE.BoxGeometry(d, top - bot, w).rotateY(-Math.atan2(pathT[i][1], pathT[i][0])).translate(x, (top + bot) / 2, z));
        };
        for (const [i, s] of [[b.a, 1], [b.b, -1]]) block(i, s * 0.5, 0, W * 2 + 0.8, 1, pathElev[i] * HS - T + 0.02);
        if (b.half > 12) {
            const k = Math.round((b.half - 3.6) / pathStep);
            for (const s of [1, -1]) {
                const i = (b.c + s * k + n) % n, top = pathElev[i] * HS - T - 0.4;
                for (const o of [-0.62, 0, 0.62]) if (groundDist(racePath[i][0] + pathN[i][0] * o * W, racePath[i][1] + pathN[i][1] * o * W) > wallDist) block(i, 0, o * W, 0.8, 0.8, top);
            }
        }
        add(THREE.mergeGeometries(solid), m.wall);
    }
    if (rail) buildRailway(G, add, m);
    scene.add(G);
}

function buildRailway(G, add, m) {
    const y = rail.z * HS, L = rail.y1 - rail.y0, mid = (rail.y0 + rail.y1) / 2, X = rail.x;
    // ballast, sleepers, rails
    const rows = [];
    for (let z = rail.y0 - 8; z <= rail.y1 + 8; z += 4) rows.push([[X - 2.3, y - 0.05, z], [X - 1.35, y + 0.14, z], [X + 1.35, y + 0.14, z], [X + 2.3, y - 0.05, z]].reverse());
    m.ballast.side = THREE.DoubleSide;
    m.ballast.map.repeat.set(1, 2);
    add(stripGeo(rows, 1.6), m.ballast, false);
    const cnt = Math.floor((L + 16) / 0.8), sl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.12, 0.3), m.sleeper, cnt), mt = new THREE.Matrix4();
    for (let i = 0; i < cnt; i++) sl.setMatrixAt(i, mt.makeTranslation(X, y + 0.17, rail.y0 - 8 + i * 0.8));
    sl.receiveShadow = true;
    sl.computeBoundingSphere();
    G.add(sl);
    add(THREE.mergeGeometries([1, -1].map((s) => new THREE.BoxGeometry(0.07, 0.15, L + 16).translate(X + s * 0.55, y + 0.29, mid))), m.rail);
    // concrete sides where the road jumps across
    if (rail.jump >= 0) {
    const j = rail.jump, py = racePath[j][1], ry = pathElev[j] * HS, sn = Math.abs(pathT[j][0]) || 1, len = (wallDist * 2) / sn, side = [], edge = [];
    for (const s of [1, -1]) {
        side.push(new THREE.BoxGeometry(1.75, ry - y + 1, len).translate(X + s * 3.2, (ry + y - 1) / 2 + 0.02, py));
        const g = new THREE.BoxGeometry(0.3, 0.02, len).translate(X + s * 2.5, ry + 0.035, py), uv = g.attributes.uv;
        for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * 0.3, uv.getY(q) * len);
        edge.push(g);
    }
    add(THREE.mergeGeometries(side), m.wall);
    add(THREE.mergeGeometries(edge), m.hazard, false);
    }
    // tunnel mouths
    for (const [z, s] of [[rail.y0, -1], [rail.y1, 1]]) {
        const f = new THREE.Shape();
        f.moveTo(-7, -1.5); f.lineTo(7, -1.5); f.lineTo(7, 4.2); f.lineTo(3, 5.6); f.lineTo(-3, 5.6); f.lineTo(-7, 4.2); f.closePath();
        const h = new THREE.Path();
        h.moveTo(-1.75, -1.4); h.lineTo(-1.75, 2.5); h.absarc(0, 2.5, 1.75, Math.PI, 0, true); h.lineTo(1.75, -1.4); h.closePath();
        f.holes.push(h);
        add(new THREE.ExtrudeGeometry(f, { depth: 0.8, bevelEnabled: false }).translate(X, y, z - 0.4), m.wall);
        add(new THREE.BoxGeometry(3.6, 5.8, 9.5).translate(X, y + 1.45, z + s * 4.9), m.hole, false);
    }
    // ── the train
    const col = (g, hex) => {
        g = g.index ? g.toNonIndexed() : g;
        const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
    };
    const bx = (w, h, d, x, yy, z, hex) => col(new THREE.BoxGeometry(w, h, d).translate(x, yy, z), hex);
    const r = rng(currentLevel.seed + 3), D = TRAIN.wagon;
    const bogies = () => {
        const g = [bx(1.5, 0.2, D - 0.5, 0, 0.72, 0, 0x26272a)];
        for (const z of [-D / 2 + 1.5, D / 2 - 1.5]) for (const e of [-0.5, 0.5]) for (const s of [1, -1]) g.push(col(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 16).rotateZ(Math.PI / 2).translate(s * 0.58, 0.6, z + e), 0x1b1b1d));
        g.push(bx(0.16, 0.14, 0.9, 0, 0.68, D / 2, 0x151517));
        return g;
    };
    for (let k = 0; k < TRAIN.count; k++) {
        const g = bogies(), t = k === 0 ? -1 : (r() * 3) | 0, grp = new THREE.Group();
        if (t < 0) {
            g.push(bx(1.9, 1.35, D - 1.9, 0, 1.5, -0.7, 0xb3261c), bx(1.94, 0.22, D - 1.88, 0, 1.25, -0.7, 0xf0e8d6), bx(1.8, 1.75, 1.7, 0, 1.68, D / 2 - 2.1, 0xb3261c));
            g.push(bx(1.7, 0.95, 1.1, 0, 1.28, D / 2 - 0.85, 0xe0a21a), bx(1.6, 0.55, 0.06, 0, 2.13, D / 2 - 1.23, 0x0d1216), bx(1.84, 0.5, 1.0, 0, 2.12, D / 2 - 2.1, 0x0d1216));
            for (let q = 0; q < 4; q++) g.push(bx(0.9, 0.14, 0.7, 0, 2.23, -2.8 + q * 1.1, 0x3a3b3e));
            const l = new THREE.Mesh(THREE.mergeGeometries([-0.55, 0.55, 0].map((x) => new THREE.SphereGeometry(0.11, 12, 8).translate(x, x ? 1.5 : 2.5, x ? D / 2 - 0.29 : D / 2 - 1.25))), m.lamp);
            grp.add(l);
        } else if (t === 0) {
            const pal = [0x1f5c8c, 0xb5501d, 0x3f7a45, 0xc9b23a, 0x8a2330, 0xd8d5cc];
            for (const z of [-D / 4 + 0.05, D / 4 - 0.05]) {
                const h = pal[(r() * 6) | 0];
                g.push(bx(1.75, 1.6, D / 2 - 0.35, 0, 1.64, z, h));
                for (let q = -4; q <= 4; q++) for (const s of [1, -1]) g.push(bx(0.05, 1.45, 0.13, s * 0.89, 1.64, z + q * 0.37, new THREE.Color(h).multiplyScalar(0.72).getHex()));
            }
        } else if (t === 1) {
            g.push(col(new THREE.CapsuleGeometry(0.82, D - 2.7, 8, 24).rotateX(Math.PI / 2).translate(0, 1.66, 0), r() < 0.5 ? 0xc9ccd0 : 0x23262b), col(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 16).translate(0, 2.52, 0), 0x55585c), bx(0.4, 0.05, D - 2.4, 0, 2.49, 0, 0x55585c));
        } else {
            const h = [0x6a4a33, 0x555b61, 0x7a2d22][(r() * 3) | 0];
            for (const s of [1, -1]) g.push(bx(0.08, 1.15, D - 0.9, s * 0.86, 1.4, 0, h), bx(1.72, 1.15, 0.08, 0, 1.4, s * (D / 2 - 0.49), h));
            for (let q = -3; q <= 3; q++) for (const s of [1, -1]) g.push(bx(0.08, 1.15, 0.1, s * 0.93, 1.4, q, h));
            g.push(col(new THREE.SphereGeometry(1, 20, 8, 0, 6.3, 0, 1.57).scale(0.8, 0.42, D / 2 - 0.7).translate(0, 1.85, 0), 0x1d1c1b));
        }
        const q = new THREE.Mesh(THREE.mergeGeometries(g), m.paint);
        q.castShadow = q.receiveShadow = true;
        grp.add(q);
        grp.position.set(X, y + 0.02, 0);
        G.add(grp);
        trainCars.push(grp);
    }
    updateTrainView();
}
function updateTrainView() {
    trainCars.forEach((g, k) => {
        const z = trainHead() - (k + 0.5) * TRAIN.wagon - k * TRAIN.gap;
        g.position.z = z;
        g.visible = z > rail.y0 - 4.6 && z < rail.y1 + 4.6;
    });
}
// The high camera would lose the car under a bridge, so the bridge thins out
function updateBridges(dt) {
    if (trainCars.length) updateTrainView();
    if (!bridges.length || !BM.fade) return;
    const f = demoFocus(), under = f && gameState === STATE.RACING && camMode === 0 && underBridge(f);
    for (const m of BM.fade) m.opacity += ((under ? 0.3 : 1) - m.opacity) * Math.min(1, dt * 9);
}
