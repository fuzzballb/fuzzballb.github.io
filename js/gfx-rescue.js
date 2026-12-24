"use strict";
// ── Police car, ambulance and ladder truck ─────────────────────────────
// Same axes as the other cars: metres, x runs to the nose, y up.

// ── flashing beacons
// Lamps glow by themselves and throw a painted pool of light on the road.
// Real lights would cost time on every pixel of the screen.
let glowTex = null;
function beacon(color, geos, x, side) {
    const c = new THREE.Color(color);
    const mat = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.35), roughness: 0.12, emissive: c, emissiveIntensity: 0.3 });
    if (!glowTex) {
        const cv = makeCanvas(128), g = cv.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        for (const [t, v] of [[0, 255], [0.25, 150], [0.55, 45], [1, 0]]) gr.addColorStop(t, `rgb(${v},${v},${v})`);
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
        glowTex = canvasTex(cv);
    }
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 5.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
        map: glowTex, color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    pool.position.set(x, 0.06, side * 1.5);
    pool.renderOrder = 2;
    return { mat, pool, mesh: mesh(mergeParts(geos), mat, false) };
}
// Left and right take turns: 2.5 flashes a second in all, kept under 3 for sensitive eyes
function flashBeacons(mo, grounded = true) {
    if (!mo.beacons) return;
    mo.beacons.forEach((b, i) => {
        const p = (uTime.value / 0.8 + i * 0.5) % 1, v = smooth(0, 0.07, p) * (1 - smooth(0.3, 0.45, p));
        b.mat.emissiveIntensity = 0.3 + v * 9;
        b.pool.material.opacity = v * 0.5;
        b.pool.visible = grounded && v > 0.01;
    });
}
// A roof bar with a lamp at each end and a white middle
function lightBar(grp, x, y, half, left, right) {
    const cm = carMaterials(), lens = (s) => new THREE.CapsuleGeometry(0.075, half - 0.3, 5, 14).rotateX(Math.PI / 2).scale(1.35, 1, 1).translate(x, y + 0.09, s * (half / 2 + 0.05));
    grp.add(mesh(mergeParts([box(0.24, 0.05, half * 2, x, y + 0.02, 0), box(0.2, 0.13, 0.13, x, y + 0.09, 0), box(0.08, 0.06, 0.06, x, y - 0.02, half * 0.7), box(0.08, 0.06, 0.06, x, y - 0.02, -half * 0.7)]), cm.black));
    const out = [beacon(left, [lens(-1)], x, -1), beacon(right, [lens(1)], x, 1)];
    out.forEach((b) => grp.add(b.mesh));
    return out;
}

// ── body helpers
// A side profile pulled out to full width, with rounded edges and wheel arches.
// up: points from the bottom of the tail, over the roof, to the bottom of the nose
function profileBody(up, half, arches, round = 0.12, bevel = 0.07) {
    const s = new THREE.Shape(), n = up.length, floor = up[0][1];
    s.moveTo(...up[0]);
    for (let i = 1; i < n - 1; i++) {
        const p = up[i], a = up[i - 1], b = up[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
        const r = Math.min(p[2] ?? round, la * 0.45, lb * 0.45);
        s.lineTo(p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r);
        s.quadraticCurveTo(p[0], p[1], p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r);
    }
    s.lineTo(...up[n - 1]);
    for (const [x, y, R] of arches.slice().sort((a, b) => b[0] - a[0])) {
        const a = Math.asin(clamp((floor - y) / R, -1, 1));
        s.lineTo(x + Math.cos(a) * R, floor);
        s.absarc(x, y, R, a, Math.PI - a, false);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: (half - bevel) * 2, steps: 1, curveSegments: 16, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4 });
    return THREE.toCreasedNormals(g.translate(0, 0, -(half - bevel)), 0.6);
}
// Flat panel across the car between two profile points, a at its foot and b at its top
function crossPanel(a, b, wa, wb, front, off = 0.008) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = front ? 1 : -1, nx = (q * Math.abs(b[1] - a[1])) / l, ny = (q * (a[0] - b[0])) / l;
    const g = new THREE.BufferGeometry(), P = (p, z) => [p[0] + nx * off, p[1] + ny * off, z * q];
    g.setAttribute("position", new THREE.Float32BufferAttribute([...P(a, wa), ...P(a, -wa), ...P(b, -wb), ...P(b, wb)], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
}
const decalMat = (cv, rough = 0.35) => new THREE.MeshStandardMaterial({ map: canvasTex(cv), alphaTest: 0.5, roughness: rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1 });
// Paints both flanks in metres; writing reads the right way round on each
function flanks(grp, [x0, x1, y0, y1], half, draw) {
    const W = 2048, k = W / (x1 - x0), H = Math.round((y1 - y0) * k);
    for (const s of [1, -1]) {
        const cv = makeCanvas(W, H), g = cv.getContext("2d");
        g.setTransform(s * k, 0, 0, -k, s > 0 ? -x0 * k : x1 * k, y1 * k);
        const text = (t, x, y, size, col) => {
            g.save();
            g.translate(x, y);
            g.scale(s / 100, -1 / 100);
            g.font = `700 ${size * 100}px "Barlow Condensed", "Arial Narrow", sans-serif`;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillStyle = col;
            g.fillText(t, 0, 0);
            g.restore();
        };
        const rect = (a, b, y, h, col) => {
            g.fillStyle = col;
            g.fillRect(a, y, b - a, h);
        };
        draw(g, rect, text);
        const p = mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateY(s > 0 ? 0 : Math.PI).translate((x0 + x1) / 2, (y0 + y1) / 2, s * (half + 0.004)), decalMat(cv), false);
        grp.add(p);
    }
}
const sideGlass = (pts, half) => [1, -1].map((s) => {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0] * s, p[1])));
    return new THREE.ShapeGeometry(sh).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0, s * (half + 0.009));
});
function battenburg(rect, a, b, y, h, c1, c2, w = h) {
    const n = Math.max(1, Math.round((b - a) / w)), q = (b - a) / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) rect(a + i * q, a + (i + 1) * q + 0.002, y + k * h, h + 0.002, (i + k) % 2 ? c1 : c2);
}
// Slanted red and yellow warning stripes for the tail
function chevrons(g, W, H, c1, c2, step = 90) {
    g.fillStyle = c1;
    g.fillRect(0, 0, W, H);
    g.fillStyle = c2;
    for (const s of [1, -1]) {
        g.save();
        g.translate(W / 2, 0);
        g.scale(s, 1);
        g.beginPath();
        g.rect(0, 0, W / 2, H);
        g.clip();
        for (let y = -W; y < H + W; y += step * 2) {
            g.beginPath();
            g.moveTo(0, y);
            g.lineTo(W / 2, y + W / 2);
            g.lineTo(W / 2, y + W / 2 + step);
            g.lineTo(0, y + step);
            g.fill();
        }
        g.restore();
    }
}
const rescuePaint = (c) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c).multiplyScalar(0.7), roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, shadowSide: THREE.DoubleSide });
const tailLamps = () => new THREE.MeshStandardMaterial({ color: 0x5a0508, roughness: 0.12, emissive: 0xff1208, emissiveIntensity: 0.4 });

// ── the three of them
const RESCUE = {
    police(colors, num, seed) {
        const src = buildRoadCar("police", colors, num, seed);
        src.beacons = lightBar(src.grp, -0.3, 1.475, 0.56, 0x0a3cff, 0xff0c0c);
        return src;
    },
    ambulance(colors) {
        const cm = carMaterials(), grp = new THREE.Group(), half = 0.98, wh = { f: 1.52, b: -1.35, r: 0.37, t: 0.83, w: 0.27 }, R = 0.46;
        grp.add(mesh(profileBody([[-2.4, 0.32], [-2.4, 2.22], [0.55, 2.22, 0.3], [1.55, 1.26, 0.1], [2.25, 1.06, 0.2], [2.4, 0.75], [2.4, 0.32]], half, [[wh.f, wh.r, R], [wh.b, wh.r, R]]), rescuePaint(colors.top)));
        const G = "#0a7a3c", Y = "#e9ec1c";
        flanks(grp, [-2.34, 2.2, 0.32, 2.16], half, (g, rect, text) => {
            // everything stays clear of the arches and below the windows
            g.beginPath();
            g.rect(-2.34, 0.32, 4.54, 1.84);
            for (const x of [wh.f, wh.b]) g.arc(x, wh.r, R + 0.03, 0, 7);
            g.clip("evenodd");
            battenburg(rect, -2.34, 2.2, 0.56, 0.21, G, Y, 0.42);
            rect(-2.34, 0.4, 1.3, 0.035, "#f4f4ee");
            rect(-2.3, 0.42, 1.36, 0.42, "#f4f4ee");
            text("AMBULANCE", -0.94, 1.565, 0.44, G);
            // star of life
            g.save();
            g.translate(-2.02, 1.98);
            g.fillStyle = "#1546b8";
            for (let i = 0; i < 3; i++) {
                g.rotate(Math.PI / 3);
                g.fillRect(-0.045, -0.13, 0.09, 0.26);
            }
            g.restore();
            // doors
            g.strokeStyle = "rgba(10,12,14,.8)";
            g.lineWidth = 0.014;
            g.strokeRect(0.42, 0.42, 0.62, 1.6);
            g.beginPath();
            g.moveTo(0.36, 0.4);
            g.lineTo(0.36, 2.1);
            g.moveTo(-0.95, 0.4);
            g.lineTo(-0.95, 1.3);
            g.stroke();
            rect(0.48, 0.64, 1.1, 0.04, "#15161a");
        });
        const glass = [...sideGlass([[0.48, 1.3], [1.32, 1.3], [0.68, 1.98], [0.48, 1.98]], half)];
        glass.push(crossPanel([1.44, 1.366], [0.7, 2.076], 0.82, 0.76, true, 0.012));
        for (const s of [1, -1]) glass.push(crossPanel([-2.4, 1.45], [-2.4, 1.95], 0.31, 0.31, false, 0.014).translate(0, 0, s * 0.42));
        grp.add(mesh(mergeParts(glass), cm.glass, false));
        // tail doors, and the name in mirror writing on the nose
        const tail = makeCanvas(512, 512), t = tail.getContext("2d");
        chevrons(t, 512, 512, "#d6e021", "#c4231d", 46);
        t.fillStyle = "#15161a";
        t.fillRect(253, 0, 6, 512);
        t.fillRect(222, 250, 22, 60);
        t.fillRect(268, 250, 22, 60);
        grp.add(mesh(crossPanel([-2.4, 0.42], [-2.4, 2.1], 0.9, 0.9, false), decalMat(tail), false));
        const nose = makeCanvas(1024, 256), q = nose.getContext("2d");
        q.translate(1024, 0);
        q.scale(-1, 1);
        q.font = '700 250px "Barlow Condensed", "Arial Narrow", sans-serif';
        q.textAlign = "center";
        q.textBaseline = "middle";
        q.fillStyle = G;
        q.fillText("AMBULANCE", 512, 140);
        grp.add(mesh(crossPanel([2.06, 1.114], [1.7, 1.217], 0.72, 0.72, true, 0.03), decalMat(nose), false));
        const black = [box(3.9, 0.12, 1.5, 0, 0.36, 0), box(4.2, 0.5, 1.12, 0, 0.6, 0), box(0.12, 0.2, 1.86, 2.4, 0.42, 0), box(0.14, 0.16, 1.86, -2.42, 0.38, 0), box(0.03, 0.17, 1.0, 2.4, 0.72, 0)], chrome = [];
        for (let i = 0; i < 4; i++) chrome.push(box(0.02, 0.012, 0.94, 2.42, 0.66 + i * 0.04, 0));
        for (const s of [1, -1]) black.push(box(0.1, 0.26, 0.16, 1.22, 1.42, s * 1.12), tubeBetween([1.22, 1.36, s * 0.95], [1.22, 1.36, s * 1.08], 0.02));
        grp.add(mesh(mergeParts(black), cm.black), mesh(mergeParts(chrome), cm.chrome, false));
        const headM = addLamps(grp, 2.4, 0.74, 0.72, 0.11), tailM = tailLamps();
        grp.add(mesh(mergeParts([1, -1].map((s) => box(0.03, 0.34, 0.09, -2.415, 0.78, s * 0.88))), tailM, false));
        const beacons = lightBar(grp, 0.32, 2.24, 0.78, 0x0a3cff, 0x0a3cff);
        // a second pair over the tail doors flashes along
        beacons.forEach((b, i) => grp.add(mesh(new THREE.SphereGeometry(0.09, 16, 10).scale(0.8, 1, 1).translate(-2.28, 2.25, i ? 0.72 : -0.72), b.mat, false)));
        return { grp, headM, tailM, beacons, wh, rim: "muscle", rimCol: 0xb9bcc2, lamp: [2.45, 0.74, 0.72], eye: [1.75, 0.95], tall: 0.35 };
    },
    firetruck(colors) {
        const cm = carMaterials(), grp = new THREE.Group(), half = 1.06, wh = { f: 1.72, b: -1.45, r: 0.46, t: 0.88, w: 0.32 }, R = 0.57;
        const paint = rescuePaint(colors.top);
        grp.add(mesh(profileBody([[0.92, 0.42], [0.92, 2.02], [2.42, 2.02, 0.16], [2.66, 1.15, 0.1], [2.66, 0.42]], half, [[wh.f, wh.r, R]]), paint));
        grp.add(mesh(profileBody([[-2.66, 0.42], [-2.66, 1.84], [0.84, 1.84], [0.84, 0.42]], half, [[wh.b, wh.r, R]], 0.06, 0.04), paint));
        flanks(grp, [-2.62, 0.8, 0.42, 1.8], half, (g, rect, text) => {
            g.beginPath();
            g.rect(-2.62, 0.42, 3.42, 1.38);
            g.arc(wh.b, wh.r, R + 0.03, 0, 7);
            g.clip("evenodd");
            rect(-2.62, 0.8, 0.98, 0.13, "#f1f1ec");
            rect(-2.62, 0.8, 0.94, 0.035, "#f2c418");
            // roller shutters
            for (const [a, b, y] of [[-2.52, -2.08, 1.17], [-1.98, -0.9, 1.17], [-0.8, 0.0, 0.5], [0.1, 0.72, 0.5]]) {
                if (y < 1) rect(a - 0.03, b + 0.03, y - 0.03, 1.25, "#7d1010");
                rect(a, b, y, 1.7 - y, "#a9adb2");
                for (let q = y; q < 1.7; q += 0.045) rect(a, b, q, 0.012, "#6d7176");
                rect((a + b) / 2 - 0.08, (a + b) / 2 + 0.08, y + 0.03, 0.03, "#15161a");
            }
            rect(-0.83, 0.03, 0.86, 0.3, "#c4161c");
            text("FIRE", -0.4, 1.0, 0.34, "#f6f4ea");
        });
        flanks(grp, [0.98, 2.4, 0.42, 1.96], half, (g, rect, text) => {
            g.beginPath();
            g.rect(0.98, 0.42, 1.42, 1.54);
            g.arc(wh.f, wh.r, R + 0.03, 0, 7);
            g.clip("evenodd");
            rect(0.98, 2.4, 1.08, 0.1, "#f1f1ec");
            rect(0.98, 2.4, 1.03, 0.035, "#f2c418");
            g.strokeStyle = "rgba(10,8,8,.8)";
            g.lineWidth = 0.014;
            g.strokeRect(1.06, 0.5, 0.98, 1.44);
            rect(1.12, 1.28, 1.2, 0.035, "#dfe1e4");
        });
        const glass = sideGlass([[1.12, 1.3], [2.3, 1.3], [2.2, 1.86], [1.12, 1.86]], half);
        glass.push(crossPanel([2.61, 1.33], [2.47, 1.84], 0.92, 0.88, true, 0.012));
        grp.add(mesh(mergeParts(glass), cm.glass, false));
        const tail = makeCanvas(512, 340);
        chevrons(tail.getContext("2d"), 512, 340, "#e2dc1e", "#c4231d", 44);
        grp.add(mesh(crossPanel([-2.66, 0.5], [-2.66, 1.76], 0.98, 0.98, false), decalMat(tail), false));
        const nose = makeCanvas(512, 128), q = nose.getContext("2d");
        q.font = '700 140px "Barlow Condensed", "Arial Narrow", sans-serif';
        q.textAlign = "center";
        q.textBaseline = "middle";
        q.fillStyle = "#f6f4ea";
        q.fillText("FIRE", 256, 70);
        grp.add(mesh(crossPanel([2.66, 0.99], [2.66, 1.17], 0.36, 0.36, true, 0.012), decalMat(nose), false));

        const black = [box(5.0, 0.16, 1.4, 0, 0.44, 0), box(5.0, 0.7, 1.1, 0, 0.75, 0), box(0.03, 0.22, 1.05, 2.665, 0.82, 0)], chrome = [box(0.16, 0.22, 2.12, 2.7, 0.5, 0), box(0.16, 0.14, 2.1, -2.7, 0.44, 0)], steel = [];
        for (let i = 0; i < 4; i++) chrome.push(box(0.02, 0.02, 1.0, 2.685, 0.745 + i * 0.05, 0));
        for (const s of [1, -1]) {
            black.push(box(0.1, 0.36, 0.15, 2.52, 1.55, s * 1.24), tubeBetween([2.45, 1.72, s * 1.02], [2.52, 1.72, s * 1.22], 0.02));
            // stabilisers folded against the body, grab rails on the roof edge
            chrome.push(box(0.1, 0.5, 0.05, 0.88, 0.85, s * 1.05), tubeBetween([-2.5, 1.92, s * 0.98], [0.7, 1.92, s * 0.98], 0.018));
            for (const x of [-2.5, -1.4, -0.3, 0.7]) chrome.push(tubeBetween([x, 1.82, s * 0.98], [x, 1.92, s * 0.98], 0.014, 6));
        }
        // turntable, then two ladder sections reaching out over the cab
        steel.push(new THREE.CylinderGeometry(0.62, 0.68, 0.1, 32).translate(-1.75, 1.89, 0));
        black.push(new THREE.CylinderGeometry(0.4, 0.5, 0.12, 24).translate(-1.75, 1.99, 0), tubeBetween([-1.1, 1.96, 0], [-0.35, 2.17, 0], 0.07, 12));
        for (const s of [1, -1]) black.push(box(0.5, 0.34, 0.05, -1.85, 2.12, s * 0.43));
        const section = (list, a, b, z, h, thick) => {
            const n = Math.round((b[0] - a[0]) / 0.3), at = (t, up) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + up];
            for (const s of [z, -z]) {
                list.push(tubeBetween([...at(0, 0), s], [...at(1, 0), s], thick, 6), tubeBetween([...at(0, h), s], [...at(1, h), s], thick * 0.8, 6));
                for (let i = 0; i < n; i++) list.push(tubeBetween([...at(i / n, i % 2 ? h : 0), s], [...at((i + 1) / n, i % 2 ? 0 : h), s], thick * 0.5, 5));
            }
            for (let i = 0; i <= n; i++) list.push(tubeBetween([...at(i / n, 0), -z], [...at(i / n, 0), z], thick * 0.65, 6));
        };
        section(steel, [-2.1, 2.1], [1.9, 2.3], 0.37, 0.24, 0.032);
        section(chrome, [-0.9, 2.2], [3.0, 2.395], 0.29, 0.2, 0.026);
        grp.add(mesh(mergeParts(black), cm.black), mesh(mergeParts(chrome), cm.chrome), mesh(mergeParts(steel), cm.steel));
        const headM = addLamps(grp, 2.68, 0.82, 0.76, 0.115), tailM = tailLamps();
        grp.add(mesh(mergeParts([1, -1].map((s) => box(0.03, 0.13, 0.26, -2.675, 0.62, s * 0.84))), tailM, false));
        // the ladder runs down the middle, so the beacons sit either side of it
        const beacons = [[0xff0c0c, -1], [0x0a3cff, 1]].map(([c, s]) => beacon(c, [
            new THREE.CapsuleGeometry(0.09, 0.26, 5, 14).rotateX(Math.PI / 2).scale(1.3, 1, 1).translate(2.05, 2.12, s * 0.74),
            new THREE.SphereGeometry(0.09, 16, 10).translate(-2.52, 1.92, s * 0.8),
            box(0.03, 0.07, 0.16, 2.675, 1.0, s * 0.76),
        ], 0.9, s));
        beacons.forEach((b) => grp.add(b.mesh));
        grp.add(mesh(mergeParts([1, -1].map((s) => box(0.3, 0.06, 0.52, 2.05, 2.03, s * 0.74))), cm.black));
        return { grp, headM, tailM, beacons, wh, rim: "muscle", rimCol: 0xc4c7cc, lamp: [2.75, 0.82, 0.76], eye: [1.95, 1.15], tall: 0.55 };
    },
};
