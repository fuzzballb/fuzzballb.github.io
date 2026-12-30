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
    grp.add(mesh(mergeParts([rbox(0.26, 0.05, half * 2, 0.02, x, y + 0.02, 0), rbox(0.21, 0.14, 0.14, 0.04, x, y + 0.09, 0), rbox(0.2, 0.012, half * 1.9, 0.005, x, y + 0.055, 0), ...[1, -1].map((s) => rbox(0.1, 0.07, 0.05, 0.015, x, y - 0.02, s * half * 0.7)), ...[1, -1].map((s) => rbox(0.17, 0.12, 0.03, 0.012, x, y + 0.09, s * (half + 0.005)))]), cm.black));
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

// Cuts the cab windows out of a material: side is a convex outline (anticlockwise) on
// both flanks, screen runs from a (foot) to b (top), wa and wb wide to each side
function cutWindows(m, half, side, [a, b, wa, wb]) {
    const n = (v) => v.toFixed(4), v2 = (p) => `vec2(${n(p[0])},${n(p[1])})`;
    const edges = side.map((p, i) => { const q = side[(i + 1) % side.length]; return `cr(${v2([q[0] - p[0], q[1] - p[1]])}, vL.xy-${v2(p)}) > 0.`; }).join(" && ");
    const code = `{ float t = (vL.y-${n(a[1])})/${n(b[1] - a[1])};
if ((abs(vL.z) > ${n(half - 0.09)} && ${edges}) || (t > 0. && t < 1. && abs(vL.z) < mix(${n(wa)},${n(wb)},t) && vL.x > mix(${n(a[0])},${n(b[0])},t)-.09)) discard; }`;
    m.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = position;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vL; float cr(vec2 a, vec2 b){ return a.x*b.y-a.y*b.x; }").replace("#include <clipping_planes_fragment>", code);
    };
    m.customProgramCacheKey = () => code;
    return m;
}
// The inside of a cab: back wall, floor, dashboard, two seats and somebody at the wheel.
// at: x of the wall, the seats and the dashboard, then the height of the sill
function cabInside(kit, grp, geo, half, side, screen, [wall, seat, dash, sill], suit, hat) {
    const cm = partMats(), cloth = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.85 });
    grp.add(mesh(geo, cutWindows(new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.9, side: THREE.BackSide }), half, side, screen), false));
    kit.put(cm.trim, box(0.03, 1.0, half * 1.9, wall, sill + 0.2, 0), box(dash + 0.1 - wall, 0.03, half * 1.9, (dash + 0.1 + wall) / 2, sill - 0.36, 0));
    kit.put(cm.trim, rbox(0.28, 0.16, half * 1.8, 0.05, dash, sill - 0.09, 0), rbox(0.14, 0.08, 0.4, 0.03, dash - 0.05, sill + 0.01, -0.46), rbox(0.05, 0.12, 0.3, 0.015, dash - 0.14, sill - 0.05, 0.05));
    for (const s of [1, -1]) seatUnit(kit, cloth, seat - 0.08, sill - 0.27, s * 0.46);
    steeringWheel(kit, dash - 0.24, sill + 0.0, -0.46, 0.6, 0.19);
    driverUnit(kit, grp, seat + 0.03, sill + 0.36, -0.46, dash - 0.24, sill + 0.02, suit, hat, 0.17);
}
// Rubber round a side window or a panel on the flank
const sideSeal = (pts, half, r = 0.012) => [1, -1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.flatMap((p, i) => { const q = pts[(i + 1) % pts.length]; return [0.04, 0.5, 0.96].map((t) => new V3(lerp(p[0], q[0], t), lerp(p[1], q[1], t), s * (half + 0.01))); }), true, "catmullrom", 0.1), 72, r, 6));
// Rubber round a pane across the car, between a (foot) and b (top)
function crossSeal(a, b, wa, wb, r = 0.014) {
    const c = [[a, wa], [a, -wa], [b, -wb], [b, wb]], pts = c.flatMap(([p, z], i) => { const [q, y] = c[(i + 1) % 4]; return [0.03, 0.5, 0.97].map((t) => new V3(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(z, y, t))); });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.1), 80, r, 6);
}
// Upright lorry mirror on two arms, a small wide-angle one below
function lorryMirror(kit, x, y, z, s, h, bx) {
    const cm = partMats();
    kit.put(cm.black, rbox(0.09, h, 0.17, 0.035, x, y, s * z), rbox(0.08, h * 0.36, 0.16, 0.03, x, y - h * 0.72, s * z));
    kit.put(cm.chrome, rbox(0.008, h * 0.86, 0.14, 0.004, x - 0.046, y, s * z), rbox(0.008, h * 0.28, 0.13, 0.004, x - 0.041, y - h * 0.72, s * z));
    for (const q of [0.42, -0.5]) kit.put(cm.black, wire([[bx, y + q * h, s * (z - 0.24)], [lerp(bx, x, 0.6), y + q * h + 0.02, s * (z - 0.12)], [x, y + q * h * 0.9, s * z]], 0.014, 10, 7));
}
// Bumper with a step, fog lamps and rubber corners
function lorryBumper(kit, mat, x, y, half, h, front) {
    const cm = partMats(), d = front ? 1 : -1;
    kit.put(mat, rbox(0.17, h, half * 1.62, 0.045, x, y, 0));
    for (const s of [1, -1]) kit.put(mat, rbox(0.3, h, 0.24, 0.07, x - d * 0.07, y, s * (half - 0.09)));
    kit.put(cm.black, rbox(0.02, h * 0.3, half * 1.0, 0.008, x + d * 0.085, y + h * 0.05, 0), rbox(0.12, 0.016, half * 1.5, 0.006, x, y + h / 2 + 0.004, 0));
    if (front) for (const s of [1, -1]) lampUnit(kit, cm.white, x + 0.075, y, s * half * 0.68, h * 0.26, h * 0.34);
}
function doorHandle(kit, x, y, half, m = partMats().chrome) {
    for (const s of [1, -1]) kit.put(partMats().black, rbox(0.19, 0.06, 0.01, 0.004, x, y, s * (half + 0.006))), kit.put(m, rbox(0.17, 0.026, 0.024, 0.01, x, y + 0.006, s * (half + 0.028)));
}
function cabWipers(kit, a, b, w) {
    const P = (t, z, up) => [lerp(a[0], b[0], t) + up * 0.7, lerp(a[1], b[1], t) + up * 0.7, z];
    for (const z of [-0.05, w * 0.85]) kit.put(partMats().black, wire([P(-0.06, z, 0.03), P(0.12, z - w * 0.25, 0.04), P(0.3, z - w * 0.5, 0.035)], 0.009, 10, 6), wire([P(0.1, z - w * 0.08, 0.026), P(0.3, z - w * 0.5, 0.026), P(0.5, z - w * 0.84, 0.026)], 0.007, 10, 5));
}

// ── the three of them
const RESCUE = {
    police(colors, num, seed) {
        const src = buildRoadCar("police", colors, num, seed);
        src.beacons = lightBar(src.grp, -0.3, 1.475, 0.56, 0x0a3cff, 0xff0c0c);
        return src;
    },
    ambulance(colors) {
        const cm = carMaterials(), grp = new THREE.Group(), half = 0.98, wh = { f: 1.52, b: -1.35, r: 0.37, t: 0.83, w: 0.27 }, R = 0.46;
        const side = [[0.48, 1.3], [1.32, 1.3], [0.68, 1.98], [0.48, 1.98]], screen = [[1.44, 1.366], [0.7, 2.076], 0.82, 0.76], paint = rescuePaint(colors.top);
        if (carFine) cutWindows(paint, half, side, screen);
        const shell = profileBody([[-2.4, 0.32], [-2.4, 2.22], [0.55, 2.22, 0.3], [1.55, 1.26, 0.1], [2.25, 1.06, 0.2], [2.4, 0.75], [2.4, 0.32]], half, [[wh.f, wh.r, R], [wh.b, wh.r, R]]);
        grp.add(mesh(shell, paint));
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
        const kit = new Kit();
        partMats();
        kit.put(carFine ? cm.window : cm.glass, ...glass);
        if (carFine) cabInside(kit, grp, shell, half, side, screen, [0.4, 0.72, 1.34, 1.3], 0x1f6b3f, 0xe8e8e2);
        for (const s of [1, -1]) kit.put(cm.glass, crossPanel([-2.4, 1.45], [-2.4, 1.95], 0.31, 0.31, false, 0.014).translate(0, 0, s * 0.42));
        kit.put(cm.black, ...sideSeal([[0.48, 1.3], [1.32, 1.3], [0.68, 1.98], [0.48, 1.98]], half), crossSeal([1.452, 1.378], [0.712, 2.088], 0.82, 0.76));
        for (const s of [1, -1]) {
            kit.put(cm.black, crossSeal([-2.412, 1.45], [-2.412, 1.95], 0.31, 0.31, 0.012).translate(0, 0, s * 0.42));
            // hinges, long door bars and grab rails on the back
            for (const y of [0.62, 1.2, 1.8]) kit.put(cm.steel, rbox(0.03, 0.09, 0.05, 0.01, -2.41, y, s * 0.9));
            kit.put(cm.chrome, wire([[-2.4, 0.9, s * 0.1], [-2.45, 0.95, s * 0.1], [-2.45, 1.32, s * 0.1], [-2.4, 1.37, s * 0.1]], 0.012, 14, 7));
            // rubbing strip, arch trims, roof rail lamps, side markers
            const strip = (a, b) => kit.put(cm.black, rbox(b - a, 0.06, 0.03, 0.012, (a + b) / 2, 0.52, s * (half + 0.012)));
            strip(-2.3, wh.b - R - 0.03);
            strip(wh.b + R + 0.03, wh.f - R - 0.03);
            for (const x of [wh.f, wh.b]) kit.put(cm.black, wire([...Array(15)].map((_, i) => { const q = lerp(-0.1, Math.PI + 0.1, i / 14); return [x + Math.cos(q) * R, wh.r + Math.sin(q) * R, s * (half + 0.002)]; }), 0.026, 34, 6));
            for (const x of [-1.9, -0.2]) kit.put(cm.amber, rbox(0.1, 0.035, 0.018, 0.007, x, 0.44, s * (half + 0.006)));
            kit.put(cm.white, rbox(0.34, 0.09, 0.03, 0.012, -1.1, 2.08, s * (half + 0.004)));
            mirrorArm(kit, s);
        }
        function mirrorArm(k, s) { lorryMirror(k, 1.24, 1.5, 1.14, s, 0.27, 1.16); }
        doorHandle(kit, 0.58, 1.14, half);
        // sliding door rail and a step
        for (const s of [1, -1]) kit.put(cm.black, rbox(1.2, 0.025, 0.02, 0.008, -0.95, 1.31, s * (half + 0.008)), rbox(0.66, 0.05, 0.16, 0.02, 0.72, 0.31, s * (half - 0.03)));
        cabWipers(kit, [1.45, 1.376], [0.7, 2.076], 0.8);
        // roof: air unit, hatch and an aerial
        kit.put(cm.white, rbox(0.7, 0.13, 0.8, 0.05, -1.0, 2.27, 0), rbox(0.42, 0.05, 0.42, 0.02, -1.8, 2.24, 0));
        for (let i = 0; i < 6; i++) kit.put(cm.black, rbox(0.03, 0.012, 0.6, 0.004, -1.22 + i * 0.09, 2.338, 0));
        kit.put(cm.black, tubeBetween([-0.35, 2.2, 0.4], [-0.6, 2.75, 0.4], 0.006, 5), new THREE.CylinderGeometry(0.025, 0.035, 0.04, 12).translate(-0.35, 2.23, 0.4));
        // bonnet edge, grille frame and badge
        kit.put(cm.black, wire([[2.38, 0.86, -0.9], [2.4, 0.875, 0], [2.38, 0.86, 0.9]], 0.007, 14, 5));
        kit.put(cm.chrome, frameGeo(1.0, 0.18, 0.014, 0.03, 0.03).translate(2.408, 0.72, 0), turned([[0, 0.05], [0.014, 0.05], [0.02, 0.042], [0.014, 0.03], [0.018, 0.001]], 24).translate(2.42, 0.72, 0));
        numberPlate(kit, "999 MED", 2.49, 0.43, 1, 0.42);
        numberPlate(kit, "999 MED", -2.414, 0.52, -1, 0.42);
        lorryBumper(kit, cm.black, 2.4, 0.42, half, 0.21, true);
        lorryBumper(kit, cm.black, -2.42, 0.38, half, 0.17, false);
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
        const black = [box(3.9, 0.12, 1.5, 0, 0.36, 0), box(4.2, 0.5, 1.12, 0, 0.6, 0), box(0.03, 0.17, 1.0, 2.4, 0.72, 0)], chrome = [];
        for (let i = 0; i < 4; i++) chrome.push(rbox(0.02, 0.014, 0.94, 0.005, 2.42, 0.66 + i * 0.04, 0));
        grp.add(mesh(mergeParts(black), cm.black), mesh(mergeParts(chrome), cm.chrome, false));
        const headM = addLamps(grp, 2.4, 0.74, 0.72, 0.11), tailM = tailLamps();
        for (const s of [1, -1]) [[tailM, 0.92, 0.11], [cm.amber, 0.795, 0.09], [cm.white, 0.695, 0.06]].forEach(([m, y, q]) => tailUnit(kit, m, -2.412, y, s * 0.8, 0.12, q));
        kit.into(grp);
        const beacons = lightBar(grp, 0.32, 2.24, 0.78, 0x0a3cff, 0x0a3cff);
        // a second pair over the tail doors flashes along
        beacons.forEach((b, i) => grp.add(mesh(new THREE.SphereGeometry(0.09, 16, 10).scale(0.8, 1, 1).translate(-2.28, 2.25, i ? 0.72 : -0.72), b.mat, false)));
        return { grp, headM, tailM, beacons, wh, rim: "steel", rimCol: 0xb9bcc2, lamp: [2.45, 0.74, 0.72], eye: [1.75, 0.95], tall: 0.35 };
    },
    firetruck(colors) {
        const cm = carMaterials(), grp = new THREE.Group(), half = 1.06, wh = { f: 1.72, b: -1.45, r: 0.46, t: 0.88, w: 0.32 }, R = 0.57;
        const side = [[1.12, 1.3], [2.3, 1.3], [2.2, 1.86], [1.12, 1.86]], screen = [[2.61, 1.33], [2.47, 1.84], 0.92, 0.88], paint = rescuePaint(colors.top);
        if (carFine) cutWindows(paint, half, side, screen);
        const shell = profileBody([[0.92, 0.42], [0.92, 2.02], [2.42, 2.02, 0.16], [2.66, 1.15, 0.1], [2.66, 0.42]], half, [[wh.f, wh.r, R]]);
        grp.add(mesh(shell, paint));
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
        const kit = new Kit();
        partMats();
        kit.put(carFine ? cm.window : cm.glass, ...glass);
        if (carFine) cabInside(kit, grp, shell, half, side, screen, [1.0, 1.62, 2.38, 1.3], 0x23262c, 0xd9c21c);
        kit.put(cm.black, ...sideSeal([[1.12, 1.3], [2.3, 1.3], [2.2, 1.86], [1.12, 1.86]], half), crossSeal([2.622, 1.33], [2.482, 1.84], 0.92, 0.88));
        cabWipers(kit, [2.615, 1.34], [2.475, 1.85], 0.86);
        for (const s of [1, -1]) {
            lorryMirror(kit, 2.54, 1.56, 1.26, s, 0.34, 2.36);
            // door pillar, grab handle, steps up to the cab
            kit.put(cm.black, rbox(0.03, 0.56, 0.02, 0.008, 1.62, 1.58, s * (half + 0.012)));
            kit.put(cm.chrome, wire([[1.0, 1.22, s * half], [1.0, 1.25, s * (half + 0.06)], [1.0, 1.8, s * (half + 0.06)], [1.0, 1.83, s * half]], 0.014, 18, 7));
            for (const y of [0.47, 0.6]) kit.put(cm.steel, rbox(0.3, 0.025, 0.12, 0.01, 1.0 + (y - 0.47) * 0.4, y, s * (half - 0.02)));
            for (const [x, w] of [[wh.f, R], [wh.b, R]]) kit.put(cm.black, wire([...Array(15)].map((_, i) => { const q = lerp(0, Math.PI, i / 14); return [x + Math.cos(q) * w, wh.r + Math.sin(q) * w, s * (half + 0.002)]; }), 0.026, 34, 6));
            // shutter boxes, handles, scene lamps, markers and a hose reel
            for (const [a, b, y] of [[-2.52, -2.08, 1.17], [-1.98, -0.9, 1.17], [-0.8, 0.0, 0.5], [0.1, 0.72, 0.5]]) {
                kit.put(cm.steel, rbox(b - a + 0.05, 0.06, 0.05, 0.02, (a + b) / 2, 1.72, s * (half + 0.012)), rbox(0.02, 1.7 - y, 0.03, 0.007, a - 0.012, (1.7 + y) / 2, s * (half + 0.008)), rbox(0.02, 1.7 - y, 0.03, 0.007, b + 0.012, (1.7 + y) / 2, s * (half + 0.008)));
                kit.put(cm.chrome, rbox((b - a) * 0.8, 0.022, 0.03, 0.009, (a + b) / 2, y + 0.045, s * (half + 0.016)));
            }
            for (const x of [-2.3, -1.44, 0.4]) kit.put(cm.white, rbox(0.2, 0.06, 0.05, 0.014, x, 1.79, s * (half + 0.012)));
            for (const x of [-2.35, -0.6, 0.6]) kit.put(cm.amber, rbox(0.09, 0.03, 0.018, 0.007, x, 0.455, s * (half + 0.006)));
            // pump outlets with blank caps
            for (const x of [-0.56, -0.24]) kit.put(cm.chrome, turned([[0, 0.062], [0.05, 0.062], [0.055, 0.05], [0.09, 0.05], [0.095, 0.001]], 22).rotateY(-Math.PI / 2 * s).translate(x, 0.66, s * (half + 0.004)));
        }
        // roof of the pump: lockers, a rolled hose, a hatch on the cab
        for (const s of [1, -1]) kit.put(cm.steel, rbox(1.5, 0.12, 0.34, 0.02, -0.3, 1.9, s * 0.72));
        kit.put(cm.hook, ...[0, 1].map((i) => new THREE.TorusGeometry(0.13 + i * 0.055, 0.03, 8, 28).rotateX(Math.PI / 2).translate(0.42, 1.99, 0.72)));
        kit.put(cm.black, rbox(0.5, 0.04, 0.5, 0.018, 1.5, 2.035, 0));
        doorHandle(kit, 1.2, 1.2, half);
        kit.put(cm.chrome, frameGeo(1.05, 0.22, 0.016, 0.035, 0.03).translate(2.672, 0.82, 0));
        numberPlate(kit, "FIRE 1", 2.79, 0.5, 1, 0.42);
        numberPlate(kit, "FIRE 1", -2.675, 0.62, -1, 0.42);
        lorryBumper(kit, cm.chrome, 2.7, 0.5, 1.06, 0.23, true);
        lorryBumper(kit, cm.chrome, -2.7, 0.44, 1.05, 0.15, false);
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

        const black = [box(5.0, 0.16, 1.4, 0, 0.44, 0), box(5.0, 0.7, 1.1, 0, 0.75, 0), box(0.03, 0.22, 1.05, 2.665, 0.82, 0)], chrome = [], steel = [];
        for (let i = 0; i < 4; i++) chrome.push(rbox(0.02, 0.02, 1.0, 0.007, 2.685, 0.745 + i * 0.05, 0));
        for (const s of [1, -1]) {
            // stabilisers folded against the body, grab rails on the roof edge
            chrome.push(rbox(0.1, 0.5, 0.06, 0.02, 0.88, 0.85, s * 1.05), tubeBetween([-2.5, 1.92, s * 0.98], [0.7, 1.92, s * 0.98], 0.018));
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
        for (const s of [1, -1]) [[tailM, 0.9], [cm.amber, 0.755], [cm.white, 0.62]].forEach(([m, z]) => tailUnit(kit, m, -2.672, 0.62, s * z, 0.12, 0.12));
        kit.into(grp);
        // the ladder runs down the middle, so the beacons sit either side of it
        const beacons = [[0xff0c0c, -1], [0x0a3cff, 1]].map(([c, s]) => beacon(c, [
            new THREE.CapsuleGeometry(0.09, 0.26, 5, 14).rotateX(Math.PI / 2).scale(1.3, 1, 1).translate(2.05, 2.12, s * 0.74),
            new THREE.SphereGeometry(0.09, 16, 10).translate(-2.52, 1.92, s * 0.8),
            box(0.03, 0.07, 0.16, 2.675, 1.0, s * 0.76),
        ], 0.9, s));
        beacons.forEach((b) => grp.add(b.mesh));
        grp.add(mesh(mergeParts([1, -1].map((s) => box(0.3, 0.06, 0.52, 2.05, 2.03, s * 0.74))), cm.black));
        return { grp, headM, tailM, beacons, wh, rim: "steel", rimCol: 0xc4c7cc, lamp: [2.75, 0.82, 0.76], eye: [1.95, 1.15], tall: 0.55 };
    },
};
