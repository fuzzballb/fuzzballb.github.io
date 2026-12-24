"use strict";
// ── Caravans: model ────────────────────────────────────────────────────
// Flanks in the colours of the car in front, white roof, big number on top.
let vanModels = []; // [{obj, model}]
const vanCache = new Map();
const VAN_NUM = { pig: 13, cow: 22, wedge: 11 };
// Painted atlas: [x, y] of each view's corner, and what it covers in metres
const VP = 200, VIEWS = { right: [0, 0], left: [0, 500], roof: [700, 0], front: [700, 460], rear: [1140, 460] };

function paintVan(colors, num) {
    const W = 1600, HH = 1000, col = makeCanvas(W, HH), mat = makeCanvas(W, HH), c = col.getContext("2d"), m = mat.getContext("2d"), cream = "#e9e6dc";
    c.fillStyle = cream;
    c.fillRect(0, 0, W, HH);
    m.fillStyle = "rgb(0,110,0)";
    m.fillRect(0, 0, W, HH);
    const view = (key, w, h, fn) => {
        const [x, y] = VIEWS[key];
        for (const g of [c, m]) { g.save(); g.beginPath(); g.rect(x, y, w * VP, h * VP); g.clip(); g.translate(x, y + h * VP); g.scale(VP, -VP); }
        fn();
        for (const g of [c, m]) g.restore();
    };
    const box2 = (x, y, w, h, r, k, rough = 90) => { for (const [g, f] of [[c, k], [m, `rgb(0,${rough},0)`]]) { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); } };
    const line = (pts, k, w = 0.012) => { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); };
    const pane = (x, y, w, h) => { box2(x - 0.035, y - 0.035, w + 0.07, h + 0.07, 0.09, "#d9d9d6", 70); box2(x, y, w, h, 0.07, "#0a0e11", 12); };
    const livery = (w) => {
        box2(-0.1, 0, w + 0.2, 2.02, 0, colors.top);
        box2(-0.1, 0.98, w + 0.2, 0.1, 0, cream);
        box2(-0.1, 0.92, w + 0.2, 0.025, 0, cream);
        // pressed ribs along the lower panels
        for (let y = 0.52; y < 0.9; y += 0.075) { line([[0, y], [w, y]], "rgba(0,0,0,.22)"); line([[0, y - 0.012], [w, y - 0.012]], "rgba(255,255,255,.16)", 0.008); }
        const g = c.createLinearGradient(0, 0.36, 0, 0.8);
        g.addColorStop(0, "rgba(70,58,44,.55)");
        g.addColorStop(1, "rgba(70,58,44,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, w, 0.8);
    };
    for (const key of ["right", "left"]) view(key, 3.4, 2.4, () => {
        livery(3.4); // x runs from tail to nose
        pane(2.35, 1.3, 0.62, 0.5);
        if (key === "right") pane(0.45, 1.3, 0.85, 0.5);
        else {
            // the door is on this side
            line([[0.62, 0.48], [0.62, 1.94], [1.26, 1.94], [1.26, 0.48], [0.62, 0.48]], "rgba(0,0,0,.75)", 0.016);
            pane(0.74, 1.38, 0.4, 0.42);
            box2(1.12, 1.14, 0.09, 0.05, 0.02, "#17181a", 60);
        }
    });
    view("front", 2.1, 2.4, () => { livery(2.1); pane(0.3, 1.28, 1.5, 0.52); });
    view("rear", 2.1, 2.4, () => { livery(2.1); pane(0.42, 1.3, 1.26, 0.5); box2(0.78, 0.6, 0.54, 0.13, 0.02, "#e8c81e"); });
    view("roof", 3.4, 2.1, () => {
        box2(0, 0, 3.4, 2.1, 0, "#f0eee7", 100);
        for (let x = 0.3; x < 3.3; x += 0.28) line([[x, 0], [x, 2.1]], "rgba(0,0,0,.07)", 0.014);
        c.save();
        c.translate(1.55, 1.05);
        c.scale(1 / VP, -1 / VP);
        c.rotate(Math.PI / 2);
        c.font = 'italic 700 330px "Barlow Condensed", "Arial Narrow", sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = "#121315";
        c.fillText(String(num), -8, 16);
        c.restore();
    });
    return { map: canvasTex(col), rough: canvasTex(mat, { srgb: false }), W, HH };
}
let vanShell = null;
function vanGeo() {
    if (vanShell) return vanShell;
    // side outline, tail to nose, with the wheel arch cut out
    const s = new THREE.Shape(), P = [[-1.42, 0.4], [-1.56, 0.62], [-1.58, 1.2], [-1.48, 2.0], [-1.28, 2.2], [0.95, 2.2], [1.2, 2.06], [1.46, 1.2], [1.42, 0.62], [1.28, 0.4], [0.43, 0.4]];
    s.moveTo(-0.43, 0.4);
    // corners eased with short curves
    for (let i = 0; i < P.length; i++) {
        const p = P[i], q = P[i + 1];
        if (!q) { s.lineTo(...p); break; }
        const a = P[i - 1] || [-0.43, 0.4], k = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]), r = Math.min(0.13, l * 0.45); return [u[0] + ((v[0] - u[0]) * r) / l, u[1] + ((v[1] - u[1]) * r) / l]; };
        s.lineTo(...k(p, a));
        s.quadraticCurveTo(p[0], p[1], ...k(p, q));
    }
    for (let i = 1; i <= 16; i++) { const a = lerp(0.16, Math.PI - 0.16, i / 17); s.lineTo(Math.cos(a) * 0.44, 0.33 + Math.sin(a) * 0.44); }
    let g = new THREE.ExtrudeGeometry(s, { depth: 1.82, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelOffset: -0.07, bevelSegments: 4, curveSegments: 5 }).translate(0, 0, -0.91);
    g.deleteAttribute("uv");
    g = THREE.toCreasedNormals(g, 0.7);
    // each triangle takes its paint from the view it faces
    const p = g.attributes.position, uv = new Float32Array(p.count * 2), A = new V3(), B = new V3(), C = new V3(), put = (i, key, x, y, h) => { uv[i * 2] = (VIEWS[key][0] + x * VP) / 1600; uv[i * 2 + 1] = 1 - (VIEWS[key][1] + (h - y) * VP) / 1000; };
    for (let i = 0; i < p.count; i += 3) {
        A.fromBufferAttribute(p, i);
        B.fromBufferAttribute(p, i + 1).sub(A);
        C.fromBufferAttribute(p, i + 2).sub(A);
        const n = B.cross(C).normalize();
        for (let j = i; j < i + 3; j++) {
            const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
            if (Math.abs(n.z) > 0.6) put(j, n.z > 0 ? "right" : "left", x + 1.7, y, 2.4);
            else if (n.y > 0.55) put(j, "roof", x + 1.7, 1.05 - z, 2.1);
            else put(j, n.x > 0 ? "front" : "rear", z + 1.05, y, 2.4);
        }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.userData.keep = true;
    return (vanShell = g);
}
function buildVan(colors, num) {
    const cm = carMaterials(), root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group(), t = paintVan(colors, num);
    root.add(tilt);
    tilt.add(body);
    tilt.scale.setScalar(M);
    body.add(mesh(vanGeo(), new THREE.MeshPhysicalMaterial({ map: t.map, roughnessMap: t.rough, roughness: 1, color: 0xb0b0b0, clearcoat: 0.6, clearcoatRoughness: 0.15, shadowSide: THREE.DoubleSide })));
    const black = [], steel = [], white = [], L = VAN.L / M;
    // chassis, A-frame to the coupling, jockey wheel, corner steadies
    black.push(box(2.75, 0.08, 1.7, -0.05, 0.38, 0), box(0.06, 0.05, 1.3, -1.66, 0.42, 0));
    for (const s of [1, -1]) {
        steel.push(tubeBetween([1.1, 0.38, s * 0.62], [L - 0.22, 0.42, 0.02 * s], 0.035, 10));
        steel.push(tubeBetween([-1.25, 0.38, s * 0.72], [-1.36, 0.2, s * 0.72], 0.022, 8));
        const lip = [];
        for (let i = 0; i <= 18; i++) { const a = lerp(0.12, Math.PI - 0.12, i / 18); lip.push(new V3(Math.cos(a) * 0.45, 0.33 + Math.sin(a) * 0.45, s * 0.98)); }
        steel.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), 30, 0.016, 6));
        black.push(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 24, 1, true, Math.PI - 1.5, 3).rotateX(Math.PI / 2).translate(0, 0.33, s * 0.78));
    }
    steel.push(tubeBetween([L - 0.3, 0.42, 0], [L + 0.05, 0.42, 0], 0.05, 14), new THREE.SphereGeometry(0.07, 16, 12).translate(L, 0.42, 0), tubeBetween([L - 0.45, 0.24, 0.12], [L - 0.45, 0.72, 0.12], 0.024, 10));
    black.push(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 18).rotateX(Math.PI / 2).translate(L - 0.45, 0.2, 0.12));
    // gas locker on the nose, vents and chimney on the roof, grab handles
    white.push(box(0.36, 0.42, 0.86, 1.6, 0.66, 0), box(0.42, 0.09, 0.42, 0.72, 2.25, 0.5), box(0.32, 0.07, 0.32, -1.0, 2.24, -0.55), new THREE.CylinderGeometry(0.045, 0.045, 0.16, 14).translate(0.2, 2.27, -0.66));
    for (const s of [1, -1]) steel.push(tubeBetween([-1.62, 0.95, s * 0.72], [-1.62, 1.2, s * 0.72], 0.016, 8));
    const wh = new THREE.MeshStandardMaterial({ color: 0xd9d6cc, roughness: 0.4 });
    body.add(mesh(mergeParts(black), cm.under), mesh(mergeParts(steel), cm.steel), mesh(mergeParts(white), wh));
    const tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, roughness: 0.15, emissive: 0xff1208, emissiveIntensity: 0.3 });
    body.add(mesh(mergeParts([1, -1].flatMap((s) => [box(0.03, 0.24, 0.13, -1.585, 0.72, s * 0.76), box(0.03, 0.05, 0.1, -1.5, 2.02, s * 0.7)])), tailM, false));
    const wheels = [1, -1].map((s) => {
        const w = makeWheel(0.33, 0.2, "muscle", 0xc9ccd0), hub = new THREE.Group();
        if (s < 0) w.rotation.y = Math.PI;
        hub.add(w);
        hub.position.set(0, 0.33, s * 0.86);
        tilt.add(hub);
        return { hub, spin: w.userData.spin, side: s, x: 0, base: 0.33 };
    });
    return { root, tilt, body, wheels, tailM, st: { nx: 0, nz: 0, roll: 0 } };
}
function buildVans(cars) {
    clearWrecks();
    for (const v of vanModels) scene.remove(v.model.root);
    vanModels = cars.filter((o) => o.van).map((o) => {
        const t = o === car ? CAR_TYPES[ui.carSelIdx] : o, num = t.num ?? VAN_NUM[t.shape] ?? 9, key = t.colors.top + num;
        if (!vanCache.has(key)) vanCache.set(key, buildVan(t.colors, num));
        const model = vanCache.get(key);
        model.st = { nx: 0, nz: 0, roll: 0 };
        model.tailBase = currentLevel.look.lights || currentLevel.look.wet ? 1.6 : 0.25;
        if (weaponsOn) model.wreck ||= buildWreck(model);
        scene.add(model.root);
        return { obj: o.van, model };
    });
}
const carViews = () => (vanModels.length ? raceModels.concat(vanModels) : raceModels);
function poseVans(dt) {
    for (const { obj: v, model: mo } of vanModels) {
        const o = v.owner, st = mo.st, c = Math.cos(v.angle), s = Math.sin(v.angle), y = altitude(v) * HS, hAt = (x, z) => getTerrainHeight(x, z, v);
        mo.root.position.set(v.col, y, v.row);
        mo.root.rotation.y = -v.angle;
        // the coupling sits on the ball, whatever the road does to the wheels
        const pitch = clamp(Math.atan2(altitude(o) * HS - y, VAN.L), -0.9, 0.9);
        const slope = v.airborne ? st.nx : Math.atan((hAt(v.col - s * 0.6, v.row + c * 0.6) - hAt(v.col + s * 0.6, v.row - c * 0.6)) * HS / 1.2);
        const k = 1 - Math.exp(-dt * 16);
        st.nz += (pitch - st.nz) * k;
        st.nx += (slope - st.nx) * k;
        // top heavy: it leans out of the corner
        st.roll += (clamp((v.slipSigned || 0) * 0.02, -0.17, 0.17) - st.roll) * (1 - Math.exp(-dt * 7));
        mo.tilt.rotation.set(-st.nx, 0, st.nz, "ZXY");
        mo.body.rotation.x = st.roll;
        v.wheelRot += (((v.vx * c + v.vy * s) / (0.33 * M)) * dt);
        for (const w of mo.wheels) w.spin.rotation.z = -v.wheelRot * w.side;
        mo.tailM.emissiveIntensity = (o.braking > 0.1 ? 5 : 0) + mo.tailBase;
        mo.root.visible = !(o.grace > 0 && !o.stun && uTime.value % 0.16 < 0.06);
    }
}
