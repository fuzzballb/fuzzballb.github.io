"use strict";
// ── The pit lane: walls, boxes, gear and the crews ─────────────────────
let pitGroup = null, pitDress = null, pitArrow = null;
const PG = { parts: null };
const PIT_IDLE = ["#2080e0", "#20c040", "#e0a020", "#e03030"];

function pitMaterials() {
    if (PG.brick) return;
    const std = (o) => new THREE.MeshStandardMaterial(o), c = makeCanvas(512, 256), g = c.getContext("2d"), r = rng(77);
    g.fillStyle = "#8f877b";
    g.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) {
        const v = r();
        g.fillStyle = `hsl(${9 + v * 9},${30 + r() * 16}%,${25 + r() * 13}%)`;
        g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28);
    }
    for (let i = 0; i < 1600; i++) {
        g.fillStyle = `rgba(${r() < 0.6 ? "18,14,12" : "205,195,180"},${r() * 0.12})`;
        g.fillRect(r() * 512, r() * 256, 1 + r() * 12, 1 + r() * 4);
    }
    PG.brick = std({ map: canvasTex(c, { repeat: true }), roughness: 0.92, side: THREE.DoubleSide });
    PG.cap = std({ color: 0xb9b3a6, roughness: 0.88, side: THREE.DoubleSide });
    const c2 = makeCanvas(256, 64), h = c2.getContext("2d");
    h.fillStyle = "#d9d5ca";
    h.fillRect(0, 0, 256, 64);
    h.fillStyle = "#b3161b";
    h.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 500; i++) {
        h.fillStyle = `rgba(25,20,16,${r() * 0.14})`;
        h.fillRect(r() * 256, r() * 64, 1 + r() * 16, 1 + r() * 3);
    }
    PG.stripe = std({ map: canvasTex(c2, { repeat: true }), roughness: 0.75, side: THREE.DoubleSide });
    PG.red = std({ color: 0xa3120f, roughness: 0.38, metalness: 0.35 });
    PG.blue = std({ color: 0x0d3c86, roughness: 0.42, metalness: 0.3 });
    PG.box = std({ color: 0x9b6a35, roughness: 0.9 });
    PG.steel = std({ color: 0xa5a8ad, roughness: 0.35, metalness: 0.85 });
    PG.rubber = std({ color: 0x17181a, roughness: 0.85 });
}
// Barrel, tool chest, crate, a pile of four wheels: [material key, geometry]
function pitProps() {
    if (PG.props) return PG.props;
    const cyl = (a, b, h, y, s = 20) => new THREE.CylinderGeometry(a, b, h, s).translate(0, y, 0), box = (x, y, z, px, py, pz) => new THREE.BoxGeometry(x, y, z).translate(px, py, pz);
    const drum = THREE.mergeGeometries([cyl(0.29, 0.29, 0.86, 0.43, 28), ...[0.02, 0.29, 0.57, 0.85].map((y) => new THREE.TorusGeometry(0.292, 0.018, 8, 28).rotateX(Math.PI / 2).translate(0, y, 0))].map((g) => g.toNonIndexed()));
    const chest = THREE.mergeGeometries([box(0.86, 0.7, 0.46, 0, 0.47, 0), box(0.9, 0.05, 0.5, 0, 0.85, 0)]), drawers = [box(0.8, 0.02, 0.01, 0, 0, 0)];
    drawers.length = 0;
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) drawers.push(box(0.74, 0.025, 0.03, 0, 0.24 + i * 0.165, s * 0.24));
    for (const x of [-0.34, 0.34]) for (const z of [-0.17, 0.17]) drawers.push(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12).rotateX(Math.PI / 2).translate(x, 0.06, z));
    const tyres = [], rims = [];
    for (let i = 0; i < 4; i++) {
        tyres.push(new THREE.TorusGeometry(0.215, 0.1, 12, 24).scale(1, 1, 1.15).rotateX(Math.PI / 2).translate(0, 0.12 + i * 0.225, 0));
        rims.push(cyl(0.15, 0.15, 0.16, 0.12 + i * 0.225, 16));
    }
    PG.props = { drum, chest, drawers: THREE.mergeGeometries(drawers), crate: box(0.6, 0.48, 0.5, 0, 0.24, 0), tyres: THREE.mergeGeometries(tyres), rims: THREE.mergeGeometries(rims) };
    for (const g of Object.values(PG.props)) g.userData.keep = true;
    return PG.props;
}
// Flat lettering that follows the ground
function groundText(ds, w, len, wide, tex, flip) {
    const nx = 14, nz = 4, p = [], u = [], ix = [];
    for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) {
        const [x, z] = pitPoint(ds + (a / nx - 0.5) * len, w + (b / nz - 0.5) * wide);
        p.push(x, worldY(x, z) + 0.03, z);
        u.push(flip ? 1 - a / nx : a / nx, flip === pit.side < 0 ? 1 - b / nz : b / nz);
    }
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const k = a * (nz + 1) + b;
        ix.push(k, k + 1, k + nz + 1, k + 1, k + nz + 2, k + nz + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
        g.index.array.reverse();
        g.computeVertexNormals();
    }
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false }));
    m.receiveShadow = true;
    m.renderOrder = 6;
    return m;
}
function wordTex(text, w = 512, h = 128, color = "#f0ede2") {
    const c = makeCanvas(w, h), g = c.getContext("2d");
    g.clearRect(0, 0, w, h);
    g.fillStyle = color;
    g.font = `italic 700 ${h * 0.92}px "Barlow Condensed","Arial Narrow",sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, w / 2, h * 0.54, w * 0.94);
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 500; i++) { // worn by tyres
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.4})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 14, 1 + Math.random() * 3);
    }
    return canvasTex(c, { once: true });
}
// Does text along the lane read the right way up for the overhead camera?
const pitFlip = () => {
    const a = pitAngle(PIT.len / 2);
    return Math.cos(a) - Math.sin(a) < 0;
};

function buildPits() {
    // the figures move on to the next world; disposing them would leave stale buffers
    if (PG.parts) for (const m of Object.values(PG.parts)) m.removeFromParent();
    if (pitGroup) disposeTree(pitGroup);
    if (pitDress) disposeTree(pitDress);
    pitGroup = pitDress = pitArrow = null;
    terrU.uPitB.value.set(0, 0, 1, 0);
    if (!pit) return resetCrew();
    terrU.uPit.value.set(pit.s0, PIT.len, PIT.taper, PIT.end);
    // the arrow on the track goes before the stripes, further back if that is on a bridge
    const n = racePath.length, onDeck = (ds) => deckAt[((Math.round((pit.s0 + ds) / pathStep) % n) + n) % n];
    let tail = -36;
    while (tail > -110 && Array.from({ length: 9 }, (_, k) => tail + k - 1).some(onDeck)) tail -= 2;
    terrU.uArrow.value = tail;
    terrU.uPitB.value.set(pit.side, PIT.ext, PIT.taper, wallDist);
    pitMaterials();
    const G = (pitGroup = new THREE.Group()), P = pitProps(), side = pit.side, r = rng(currentLevel.seed + 31);
    const add = (g, m) => G.add(mesh(g, m));
    const wall = (from, to, w, prof, m, uv = 0.5, step = 0.6) => {
        const rows = [], n = Math.ceil((to - from) / step);
        for (let i = 0; i <= n; i++) {
            const ds = lerp(from, to, i / n), ww = typeof w === "function" ? w(ds) : w;
            rows.push(prof.map(([o, h]) => {
                const [x, z] = pitPoint(ds, ww + o);
                return [x, worldY(x, z) + h, z];
            }));
        }
        add(stripGeo(rows, uv * step), m);
        return rows;
    };
    const out = wallDist + PIT.ext;
    // the wall against the track: low concrete in red and white
    wall(PIT.taper, PIT.end, wallDist, [[-0.2, -0.1], [-0.13, 0.52], [0.13, 0.52], [0.2, -0.1]], PG.stripe, 0.32);
    // the brick pit wall with its stone top
    const from = PIT.taper - 3, to = PIT.end + 2, h = 0.62;
    const wO = (ds) => wallDist + PIT.ext * pitEase(ds) + 0.14;
    wall(from, to, wO, [[-0.13, -0.3], [-0.13, h]], PG.brick, 0.55);
    wall(from, to, wO, [[0.13, h], [0.13, -0.3]], PG.brick, 0.55);
    wall(from, to, wO, [[-0.2, h - 0.01], [-0.2, h + 0.09], [0.2, h + 0.09], [0.2, h - 0.01], [-0.2, h - 0.01]], PG.cap);
    // steel rail along both slip roads
    const rail = [[0, 0.32], [-0.045, 0.36], [-0.05, 0.41], [0, 0.47], [-0.05, 0.53], [-0.045, 0.58], [0, 0.62]].map(([o, y]) => [o, y * 0.95]), posts = [];
    for (const [a, b] of [[0, from], [to, PIT.len]]) {
        wall(a, b, wO, rail, TS.rail, 0.22);
        for (let ds = a + 1; ds < b; ds += 2.4) {
            const [x, z] = pitPoint(ds, wO(ds) + 0.07);
            posts.push(new THREE.BoxGeometry(0.07, 0.95, 0.09).rotateY(-pitAngle(ds)).translate(x, worldY(x, z) + 0.2, z));
        }
    }
    add(THREE.mergeGeometries(posts), TS.post);
    // tyre stacks soften both ends of the inner wall
    const ends = [], col = [];
    for (const [e, d] of [[PIT.taper, -1], [PIT.end, 1]]) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
        const [x, z] = pitPoint(e + d * (0.15 + i * 0.34), wallDist + (i ? 0 : (k % 2 - 0.5) * 0.02));
        ends.push([x, worldY(x, z) + 0.1 + k * 0.175, z]);
        col.push(new THREE.Color().setRGB(...(k === 1 ? [0.75, 0.74, 0.7] : [0.5, 0.03, 0.03])));
    }
    const tg = new THREE.InstancedMesh(new THREE.TorusGeometry(0.17, 0.088, 8, 14).rotateX(Math.PI / 2), TS.tyre, ends.length), m4 = new THREE.Matrix4();
    ends.forEach((p, i) => {
        tg.setMatrixAt(i, m4.makeTranslation(...p));
        tg.setColorAt(i, col[i]);
    });
    tg.castShadow = true;
    tg.computeBoundingSphere();
    G.add(tg);
    // gear behind the wall, and spare wheels on the lane side of it
    const lists = { red: [], blue: [], box: [], steel: [], rubber: [] };
    const put = (key, g, ds, w, turn = 0) => {
        const [x, z] = pitPoint(ds, w);
        lists[key].push((g.index ? g.toNonIndexed() : g.clone()).scale(M, M, M).rotateY(-pitAngle(ds) + turn).translate(x, worldY(x, z), z));
    };
    for (let b = 0; b < 4; b++) {
        const c = boxDs(b);
        put("red", P.chest, c + 2.2, out + 0.75, r() * 0.3);
        put("steel", P.drawers, c + 2.2, out + 0.75, 0);
        put(b % 2 ? "red" : "blue", P.drum, c - 2.1 + r(), out + 0.85);
        if (r() < 0.7) put("blue", P.drum, c - 2.7 + r() * 0.3, out + 1.4);
        put("box", P.crate, c + 0.3 + r() * 0.8, out + 0.9, r());
        if (r() < 0.6) put("box", P.crate, c + 1.1, out + 1.5, r() * 2);
        for (const o of [-3.1, 3.1]) {
            put("rubber", P.tyres, c + o, out - 0.42);
            put("steel", P.rims, c + o, out - 0.42);
        }
    }
    for (const [k, l] of Object.entries(lists)) if (l.length) add(THREE.mergeGeometries(l), PG[k]);
    // keep the view into the lane open
    for (let ds = -4; ds < PIT.len + 8; ds += 4) {
        const [x, z] = pitPoint(ds, wallDist + PIT.ext * pitEase(ds) + 5.5);
        keepClear.push([x, z, 5]);
    }
    // signs: painted on the way in, and a board on the wall's nose
    const flip = pitFlip();
    for (const [ds, w] of [[9.5, halfW + 4], [16.5, wallDist + 1.6]]) G.add(groundText(ds, w, 4.2, 1.7, wordTex("PIT", 256, 110), flip));
    const [bx, bz] = pitPoint(PIT.taper + 0.6, wallDist), board = new THREE.Group(), bc = makeCanvas(256, 256), bg = bc.getContext("2d");
    bg.fillStyle = "#12355f";
    bg.fillRect(0, 0, 256, 256);
    bg.strokeStyle = bg.fillStyle = "#fff";
    bg.lineWidth = 10;
    bg.strokeRect(12, 12, 232, 232);
    bg.font = 'italic 700 150px "Barlow Condensed","Arial Narrow",sans-serif';
    bg.textAlign = "center";
    bg.fillText("PIT", 128, 140);
    bg.lineWidth = 20;
    bg.beginPath();
    const ar = side > 0 ? 1 : -1;
    bg.moveTo(128 - 60 * ar, 195);
    bg.lineTo(128 + 50 * ar, 195);
    bg.moveTo(128 + 20 * ar, 165);
    bg.lineTo(128 + 58 * ar, 195);
    bg.lineTo(128 + 20 * ar, 225);
    bg.stroke();
    board.add(mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateY(-Math.PI / 2).translate(0, 1.55, 0), new THREE.MeshStandardMaterial({ map: canvasTex(bc, { once: true }), roughness: 0.5 })));
    board.add(mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateY(Math.PI / 2).translate(0.02, 1.55, 0), TS.steel));
    board.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2, 8).translate(0.04, 0.6, 0), TS.steel));
    board.position.set(bx, worldY(bx, bz), bz);
    board.rotation.y = -pitAngle(PIT.taper);
    G.add(board);
    buildCrewParts();
    for (const m of Object.values(PG.parts)) G.add(m);
    // points at your own box while you look for it
    pitArrow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 4).rotateX(Math.PI), new THREE.MeshStandardMaterial({ color: 0xffb22e, emissive: 0xffa010, emissiveIntensity: 1.4, roughness: 0.5 }));
    pitArrow.visible = false;
    G.add(pitArrow);
    scene.add(G);
    resetCrew();
}
// Colours and names, once it is known who is racing
function dressPits(cars) {
    if (pitDress) disposeTree(pitDress);
    pitDress = null;
    if (!pit || !PG.parts) return;
    pitDress = new THREE.Group();
    const flip = pitFlip(), own = cars.includes(car);
    for (let b = 0; b < 4; b++) {
        const o = own && b === 3 ? car : cars[b], top = o === car ? CAR_TYPES[ui.carSelIdx].colors.top : o ? o.colors.top : PIT_IDLE[b], c = new THREE.Color(top);
        terrU.uPitC.value[b].set(c.r, c.g, c.b);
        PG.tint[b].copy(c);
        pitDress.add(groundText(boxDs(b), wallDist + PIT.stall - 1.9, 2.6, 0.62, wordTex(o === car ? "YOU" : o ? o.name : ""), flip));
    }
    scene.add(pitDress);
    crew.forEach((m, i) => {
        const c = PG.tint[m.box], kit = PG.parts;
        kit.body.setColorAt(i, c);
        kit.head.setColorAt(i, m.role ? c : new THREE.Color(1, 1, 1));
        for (const k of [0, 1]) for (const p of ["arm", "thigh", "shin"]) kit[p].setColorAt(i * 2 + k, c);
    });
    for (const m of Object.values(PG.parts)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
}

// ── figures: jointed, one draw call per body part ──
// Vertex colours near white take the team colour; the rest stays as it is
function buildCrewParts() {
    if (PG.parts) return;
    const part = (g, c) => {
        g = g.index ? g.toNonIndexed() : g;
        const a = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < a.length; i += 3) a.set(c, i);
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
    };
    const cloth = [1, 1, 1], dark = [0.03, 0.03, 0.035], strip = [0.42, 0.42, 0.4], glove = [0.05, 0.05, 0.055], skin = [0.55, 0.32, 0.22];
    const limb = (a, b, len, s = 12) => new THREE.CylinderGeometry(a, b, len, s).translate(0, -len / 2, 0), ball = (r2, x, y, z) => new THREE.SphereGeometry(r2, 14, 10).translate(x, y, z);
    const G = {
        // origin at the hips
        body: [part(new THREE.CapsuleGeometry(0.17, 0.3, 6, 16).scale(0.78, 1, 1.12).translate(0, 0.3, 0), cloth), part(new THREE.SphereGeometry(0.165, 14, 10).scale(0.82, 0.72, 1.06), cloth),
            part(new THREE.CylinderGeometry(0.158, 0.162, 0.055, 18).scale(0.82, 1, 1.08).translate(0, 0.07, 0), dark), part(new THREE.CylinderGeometry(0.176, 0.176, 0.05, 18).scale(0.8, 1, 1.12).translate(0, 0.33, 0), strip),
            part(new THREE.CylinderGeometry(0.06, 0.075, 0.12, 12).translate(0, 0.56, 0), dark)],
        head: [part(ball(0.145, 0, 0.12, 0).scale(1.06, 1.05, 0.96), cloth), part(new THREE.SphereGeometry(0.15, 18, 8, -0.95, 1.9, 1.15, 0.62).rotateY(Math.PI).scale(1.06, 1.05, 0.98).translate(0, 0.126, 0), dark), part(new THREE.BoxGeometry(0.1, 0.07, 0.13).translate(0.09, 0.02, 0), cloth), part(new THREE.CylinderGeometry(0.147, 0.147, 0.022, 20).scale(1.06, 1, 0.98).translate(0, 0.2, 0), strip)],
        // one arm with the elbow a little bent, hand at the end
        arm: [part(limb(0.062, 0.052, 0.29), cloth), part(ball(0.064, 0, 0, 0), cloth), part(ball(0.052, 0, -0.29, 0), cloth), part(limb(0.05, 0.042, 0.24).rotateZ(0.5).translate(0, -0.29, 0), cloth), part(ball(0.054, 0.13, -0.53, 0).scale(1, 1, 0.85), glove)],
        thigh: [part(limb(0.09, 0.068, 0.42), cloth), part(ball(0.068, 0, -0.42, 0), cloth)],
        shin: [part(limb(0.065, 0.05, 0.4), cloth), part(new THREE.CapsuleGeometry(0.052, 0.15, 4, 10).rotateZ(Math.PI / 2).translate(0.055, -0.42, 0), dark), part(limb(0.055, 0.057, 0.1).translate(0, -0.33, 0), dark)],
        pole: [part(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 8).translate(0, 0.45, 0), strip), part(new THREE.CylinderGeometry(0.235, 0.235, 0.03, 28).rotateZ(Math.PI / 2).translate(0, 1.38, 0), cloth), part(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 28).rotateZ(Math.PI / 2).translate(0, 1.38, 0), [0.5, 0.012, 0.012])],
        can: [part(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 20).translate(0, 0.21, 0), [0.5, 0.02, 0.015]), part(new THREE.ConeGeometry(0.15, 0.13, 20).translate(0, 0.485, 0), [0.5, 0.02, 0.015]), part(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10).translate(0, 0.6, 0), strip)],
        gun: [part(new THREE.CylinderGeometry(0.05, 0.045, 0.24, 12).rotateZ(Math.PI / 2).translate(0.08, 0, 0), dark), part(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10).rotateZ(Math.PI / 2).translate(0.24, 0, 0), strip)],
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.68, vertexColors: true });
    PG.tint = [0, 1, 2, 3].map(() => new THREE.Color(1, 1, 1));
    PG.parts = {};
    for (const [k, l] of Object.entries(G)) {
        const g = THREE.mergeGeometries(l), n = { arm: 48, thigh: 48, shin: 48, pole: 4, can: 4, gun: 16 }[k] || 24;
        g.userData.keep = true;
        const m = (PG.parts[k] = new THREE.InstancedMesh(g, mat, n));
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        if (!["pole", "can", "gun"].includes(k)) for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1));
    }
}
const JM = { root: new THREE.Matrix4(), hip: new THREE.Matrix4(), a: new THREE.Matrix4(), b: new THREE.Matrix4(), e: new THREE.Euler(), q: new THREE.Quaternion(), p: new V3(), s: new V3(1, 1, 1) };
function joint(outM, parent, x, y, z, rz = 0, rx = 0, ry = 0, sc = 1) {
    JM.q.setFromEuler(JM.e.set(rx, ry, rz, "YXZ"));
    JM.b.compose(JM.p.set(x, y, z), JM.q, JM.s.setScalar(sc));
    return outM.multiplyMatrices(parent, JM.b);
}
const WORLD = new THREE.Matrix4();
function posePits() {
    if (!pit || !PG.parts) return;
    const K = PG.parts, t = uTime.value, { root, hip, a } = JM;
    crew.forEach((m, i) => {
        const sw = Math.sin(m.step), idle = Math.sin(t * 1.7 + i * 1.3), wheelman = m.role > 0 && m.role < 5, at = m.st === "work";
        // hips, lean, [front thigh, shin], [back thigh, shin], arms [swing, spread]
        let hy = 0.86, lean = 0.03, L = [[0.03, -0.03], [-0.03, 0.03]], A = [[0.1 + idle * 0.05, 0.12], [0.1 - idle * 0.05, 0.12]], tilt = 0;
        if (m.st === "run") {
            hy = 0.83 + Math.abs(sw) * 0.04;
            lean = -0.22;
            L = [[sw * 0.85, -0.55 + sw * 0.5], [-sw * 0.85, -0.55 - sw * 0.5]];
            A = [[-sw * 0.9 + 0.2, 0.12], [sw * 0.9 + 0.2, 0.12]];
        } else if (at && wheelman) {
            const buzz = Math.sin(t * 60 + i) * 0.03;
            hy = 0.53;
            lean = -0.42;
            L = [[1.4, 0.02], [-0.12, -1.45]];
            A = [[1.35 + buzz, -0.12], [1.15 - buzz, -0.1]];
        } else if (at && m.role === 5) {
            lean = -0.25;
            hy = 0.83;
            L = [[0.35, -0.2], [-0.25, -0.1]];
            A = [[1.05, -0.1], [1.05, -0.1]];
        } else if (at) {
            lean = -0.5;
            hy = 0.8;
            L = [[0.5, -0.3], [-0.2, -0.3]];
            A = [[1.2 + Math.sin(t * 17) * 0.3, 0.05], [0.9, 0.1]];
        } else if (m.st === "fly") {
            const f = t * 21 + i;
            tilt = m.turn;
            L = [[Math.sin(f) * 1.1, -0.6], [-Math.sin(f) * 1.1, -0.6]];
            A = [[2.4 + Math.sin(f * 1.2) * 0.8, 0.5], [2.4 - Math.sin(f * 1.2) * 0.8, 0.5]];
        } else if (m.st === "hop") {
            // backwards, knees up, arms thrown out
            const k = Math.sin(Math.min(1, m.t / m.dur) * Math.PI);
            lean = -0.35 * k;
            L = [[1.1 * k, -0.5 * k], [0.7 * k, -0.9 * k]];
            A = [[1.5 * k + 0.2, 0.2 + k], [1.5 * k + 0.2, 0.2 + k]];
        } else if (m.st === "perch") {
            // finding his balance on the wall
            const w = Math.sin(t * 9 + i) * Math.max(0.15, 1 - m.t);
            hy = 0.8;
            lean = -0.12 + w * 0.12;
            L = [[0.45, -0.4], [0.35, -0.5]];
            A = [[0.3 + w * 0.5, 0.95], [0.3 - w * 0.5, 0.95]];
        } else if (m.st === "down") {
            const up = smooth(1.05, 1.5, m.t);
            tilt = (Math.PI / 2) * (1 - up);
            L = [[0.25, -0.35], [-0.1, -0.1]];
            A = [[2.2 * (1 - up), 0.6], [1.2 * (1 - up), 0.7]];
        } else if (!m.role) A = [[1.25, -0.05], [0.95, -0.1]];
        // stretched out he turns about his middle, not his feet
        const lift = m.st === "fly" ? 0.6 : m.st === "down" ? 0.17 * Math.sin(tilt) : 0;
        joint(root, WORLD, m.x, m.y + lift * M, m.z, tilt, 0, -m.a, M);
        const drop = m.st === "fly" ? 0.9 : 0;
        joint(hip, root, 0, hy - drop, 0, lean);
        K.body.setMatrixAt(i, hip);
        K.head.setMatrixAt(i, joint(a, hip, 0, 0.6, 0, -lean * 0.7, 0, idle * (m.st === "wait" ? 0.35 : 0.05)));
        for (const k of [0, 1]) {
            const s = k ? 1 : -1;
            // legs hang from the hips but don't lean with the body
            K.thigh.setMatrixAt(i * 2 + k, joint(a, root, 0, hy - drop, s * 0.095, L[k][0]));
            K.shin.setMatrixAt(i * 2 + k, joint(a, a.clone(), 0, -0.42, 0, L[k][1] - L[k][0]));
            K.arm.setMatrixAt(i * 2 + k, joint(a, hip, 0, 0.47, s * 0.225, A[k][0] - lean * 0.4, -s * A[k][1]));
            if (k && wheelman) K.gun.setMatrixAt(m.box * 4 + m.role - 1, joint(a, a.clone(), 0.15, -0.56, 0, -1.2));
            if (k && !m.role) K.pole.setMatrixAt(m.box, joint(a, root, 0.45, hy - drop - 0.05, 0.05, m.st === "run" ? -0.7 : at ? -1.3 : 0.04 + idle * 0.03));
        }
        if (m.role === 5) {
            if (at) joint(a, root, 0.5, 0.86, 0, -2.0);
            else if (m.st === "fly" || m.st === "down") joint(a, root, 0.5, 0.1, 0.6, 1.2);
            else joint(a, root, m.st === "run" ? 0.3 : 0.12, m.st === "run" ? 0.45 : 0.02, 0.36, 0);
            K.can.setMatrixAt(m.box, a);
        }
    });
    for (const m of Object.values(K)) m.instanceMatrix.needsUpdate = true;
    // the arrow over your own box
    const show = gameState === STATE.RACING && !race.finished && pitDs(car.s) < boxDs(car.box) + 1 && !(inPitLane(car) && inBox(car)) && (inPitLane(car) || Math.min(car.fuel, car.tyres, car.armour) < 45);
    pitArrow.visible = show;
    if (show) {
        const [x, z] = pitPoint(boxDs(car.box), wallDist + PIT.stall);
        pitArrow.position.set(x, worldY(x, z) + 2.5 + Math.sin(t * 5) * 0.25, z);
        pitArrow.rotation.y = t * 2.5;
    }
}

// ── gauges: always in the corner, and over the car while it's in the box ──
const G_ICON = {
    armour: '<path d="M12 3l7 2.6v5.2c0 4.6-2.9 8-7 10.2-4.1-2.2-7-5.6-7-10.2V5.600z" fill="currentColor"/>',
    fuel: '<path d="M5 20V5.500A1.500 1.500 0 0 1 6.500 4h6A1.500 1.500 0 0 1 14 5.500V20zM7 6.500h5v4H7z" fill="currentColor" fill-rule="evenodd"/><path d="M14 12h1.500a1.500 1.500 0 0 1 1.500 1.500V17a1.400 1.400 0 0 0 2.800 0V9l-2.600-2.600" fill="none" stroke="currentColor" stroke-width="1.700"/>',
    tyres: '<circle cx="12" cy="12" r="7.300" fill="none" stroke="currentColor" stroke-width="3.400"/><path d="M12 7.500v9M8.100 9.750l7.800 4.500M15.900 9.750l-7.800 4.500" stroke="currentColor" stroke-width="1.500"/>',
};
const ARC = 2 * Math.PI * 26 * 0.75;
const gaugeV = new V3();
function drawGauges() {
    const on = !!pit && gameState === STATE.RACING, el = $("gauges");
    if (el.hidden === on) {
        el.hidden = !on;
        document.body.classList.toggle("pits", on);
    }
    if (!on) return;
    if (!el.firstChild) el.innerHTML = Object.entries(G_ICON).map(([k, p]) => `<div id="g_${k}"><svg viewBox="0 0 64 64"><g fill="none" stroke-width="7" transform="rotate(135 32 32)"><circle cx="32" cy="32" r="26" stroke="rgba(0,0,0,.5)" stroke-dasharray="${ARC} 999"/><circle class="v" cx="32" cy="32" r="26" stroke="currentColor"/></g><svg x="19" y="17" width="26" height="26" viewBox="0 0 24 24" color="#f3f0e7">${p}</svg></svg><b></b></div>`).join("");
    for (const k of Object.keys(G_ICON)) {
        const v = Math.round(car[k]), d = $("g_" + k);
        if (d.v === v) continue;
        d.v = v;
        d.querySelector(".v").setAttribute("stroke-dasharray", `${((ARC * v) / 100).toFixed(1)} 999`);
        d.querySelector("b").textContent = v;
        d.className = v < 26 ? "low" : v < 50 ? "mid" : "";
    }
    const over = car.box !== undefined && !(car.wreck > 0) && inPitLane(car) && inBox(car);
    el.classList.toggle("over", over);
    if (over) {
        gaugeV.set(car.col, altitude(car) * HS + (camMode === 0 ? 2.6 : 1.9), car.row).project(cam);
        el.style.left = clamp((gaugeV.x * 0.5 + 0.5) * window.innerWidth, 130, window.innerWidth - 130) + "px";
        el.style.top = clamp((0.5 - gaugeV.y * 0.5) * window.innerHeight, 70, window.innerHeight * 0.7) + "px";
    } else if (el.style.left) el.style.left = el.style.top = "";
}
