"use strict";
// ── Car parts ──────────────────────────────────────────────────────────
// The small stuff every car is dressed with: lamps, mirrors, wings, grilles,
// a cabin with a driver. Metres, x to the nose, y up, +z is the right side.
let carLean = false; // coarse shapes without the small parts, for Potato
let carFine = true; // see-through windows and a cabin behind them, set by buildCarModel

// Box with rounded edges
function rbox(w, h, d, r, x = 0, y = 0, z = 0, rz = 0) {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, v = new V3();
    r = Math.min(r, w * 0.499, h * 0.499, d * 0.499);
    const flat = (q) => (Math.abs(q) < 0.2 ? 0 : Math.sign(q));
    for (let i = 0; i < p.count; i++) {
        const a = p.getX(i), b = p.getY(i), c = p.getZ(i);
        v.set(flat(a), flat(b), flat(c)).normalize();
        n.setXYZ(i, v.x, v.y, v.z);
        p.setXYZ(i, Math.sign(a) * (w / 2 - r) + v.x * r, Math.sign(b) * (h / 2 - r) + v.y * r, Math.sign(c) * (d / 2 - r) + v.z * r);
    }
    return g.rotateZ(rz).translate(x, y, z);
}
function roundShape(pts, round) {
    const s = new THREE.Shape(), n = pts.length;
    pts.forEach((p, i) => {
        const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(p[2] ?? round, la * 0.45, lb * 0.45);
        s[i ? "lineTo" : "moveTo"](p[0] + ((a[0] - p[0]) / la) * r, p[1] + ((a[1] - p[1]) / la) * r);
        s.quadraticCurveTo(p[0], p[1], p[0] + ((b[0] - p[0]) / lb) * r, p[1] + ((b[1] - p[1]) / lb) * r);
    });
    s.closePath();
    return s;
}
// Flat sheet cut to an outline in x and y, t thick along z, with softened edges
function plate(pts, t, round = 0.03, holes = []) {
    const s = roundShape(pts, round), b = Math.min(t * 0.3, 0.008);
    for (const h of holes) s.holes.push(roundShape(h, round * 0.8));
    return new THREE.ExtrudeGeometry(s, { depth: t - b * 2, curveSegments: 5, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1 }).translate(0, 0, -(t / 2 - b));
}
const rectPts = (w, h, x = 0, y = 0) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
// Rim around a w by h opening that faces along x
const frameGeo = (w, h, rim, t, r = 0.02) => plate(rectPts(w + rim * 2, h + rim * 2), t, r, [rectPts(w, h)]).rotateY(Math.PI / 2);
// Same outline laid flat: points are [x, z]
const slab = (pts, t, y, round = 0.02) => plate(pts, t, round).rotateX(Math.PI / 2).translate(0, y, 0);
// Turned on a lathe around x; points [x, radius], x rising gives an outside, falling an inside
const turned = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([x, r]) => new THREE.Vector2(r, x)), carLean ? Math.ceil(seg / 3) : seg).rotateZ(-Math.PI / 2);
const wire = (pts, r, seg = 20, sides = 6) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), carLean ? Math.ceil(seg / 3) : seg, r, carLean ? 4 : sides);

// Glass that keeps its full reflections however clear it is
function glassMat(color, opacity, rough = 0.03) {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, transparent: true, opacity, depthWrite: false, envMapIntensity: 1.3, blending: 5, blendSrc: 201, blendDst: 205 });
}
function partMats() {
    const cm = carMaterials();
    if (cm.clear) return cm;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    cm.clear = glassMat(0x05070a, 0.1);
    cm.window = glassMat(0x05080a, 0.42);
    cm.amber = std({ color: 0xe06a08, roughness: 0.15, emissive: 0xff6a00, emissiveIntensity: 0.12 });
    cm.white = std({ color: 0xc9cdd2, roughness: 0.12, metalness: 0.1 });
    cm.trim = std({ color: 0x1b1c1f, roughness: 0.8 });
    cm.cage = std({ color: 0xc9ccd0, roughness: 0.35, metalness: 0.3 });
    cm.hook = std({ color: 0xc8140f, roughness: 0.35 });
    cm.gold = std({ color: 0xc9a045, roughness: 0.25, metalness: 1 });
    return cm;
}
// Collects parts by material and adds each pile as one mesh
class Kit {
    constructor() { this.m = new Map(); }
    put(mat, ...geos) {
        if (!this.m.has(mat)) this.m.set(mat, []);
        this.m.get(mat).push(...geos);
    }
    into(grp) {
        for (const [mat, all] of this.m) {
            // lean: anything small or thin as a wire goes, except what gives light
            const list = !carLean || mat.emissiveIntensity * mat.emissive?.r > 0.2 ? all : mat.transparent ? [] : all.filter((g) => {
                g.computeBoundingBox();
                const d = g.boundingBox.getSize(new V3()).toArray().sort((a, b) => b - a);
                return d[0] > 0.16 && d[1] > 0.045;
            });
            if (list.length) grp.add(mesh(mergeParts(list), mat, !mat.transparent));
        }
    }
}

// ── lamps
// Reflector bowl, projector, light ring and a clear cover. Looks along x, or -x with back
function lampUnit(kit, headM, x, y, z, ry, rz = ry, yaw = 0, pod = false) {
    const cm = partMats(), k = ry / 0.1, put = (m, g) => kit.put(m, g.scale(k, k, k * (rz / ry)).rotateY(-yaw).translate(x, y, z));
    put(cm.chrome, turned([[-0.06, 0.108], [0.022, 0.108], [0.032, 0.103], [0.03, 0.096]], 32));
    put(cm.chrome, turned([[0.03, 0.096], [0.012, 0.08], [0.0, 0.055], [-0.006, 0.001]], 32));
    put(cm.black, new THREE.TorusGeometry(0.062, 0.007, 6, 28).rotateY(Math.PI / 2).translate(0.012, 0, 0));
    put(headM, new THREE.SphereGeometry(0.05, 18, 12).scale(0.55, 1, 1).translate(0.004, 0, 0));
    put(headM, new THREE.TorusGeometry(0.086, 0.0055, 6, 32).rotateY(Math.PI / 2).translate(0.026, 0, 0));
    put(cm.clear, turned([[0.03, 0.097], [0.042, 0.082], [0.05, 0.05], [0.053, 0.001]], 28));
    if (pod) put(cm.black, turned([[-0.2, 0.001], [-0.19, 0.05], [-0.13, 0.09], [-0.05, 0.112], [0.012, 0.114]], 28));
}
// Tail lamp: chrome rim, ribbed lens
function tailUnit(kit, mat, x, y, z, w, h, yaw = 0) {
    const cm = partMats(), put = (m, g) => kit.put(m, g.rotateY(yaw).translate(x, y, z));
    put(cm.chrome, frameGeo(w, h, 0.009, 0.03, 0.016));
    put(mat, rbox(0.036, h, w, 0.012));
    for (const q of [-0.17, 0.17]) put(cm.black, new THREE.BoxGeometry(0.006, 0.005, w * 0.94).translate(-0.018, q * h * 2, 0));
}
// Mirror on a stalk; x, y, z is the middle of the housing, s the side
function mirrorUnit(kit, paint, x, y, z, s, foot, k = 1) {
    const cm = partMats(), at = (g) => g.scale(k, k, k).translate(x, y, z);
    kit.put(paint, at(ellipseHull([[-0.075, 0, 0.062, 0.105, 4.5], [-0.03, 0, 0.07, 0.112, 4], [0.04, 0.002, 0.056, 0.092, 3], [0.085, 0.002, 0.022, 0.045, 2.4]], 20, 3)));
    kit.put(cm.chrome, at(rbox(0.008, 0.1, 0.18, 0.004, -0.079, 0, 0)));
    kit.put(cm.black, at(frameGeo(0.18, 0.1, 0.014, 0.018, 0.03).translate(-0.074, 0, 0)));
    kit.put(cm.amber, at(rbox(0.05, 0.014, 0.012, 0.005, 0.03, 0, s * 0.098)));
    kit.put(cm.black, wire([foot, [lerp(foot[0], x, 0.5), y - 0.055 * k, lerp(foot[2], z, 0.55)], [x, y - 0.045 * k, z - s * 0.03]], 0.017 * k, 8, 8));
}
// Tail pipe with a rolled lip and a dark inside, pointing backwards
function pipeUnit(kit, x, y, z, r = 0.052, len = 0.2) {
    const cm = partMats(), at = (g) => g.rotateY(Math.PI).translate(x, y, z);
    kit.put(cm.chrome, at(turned([[-len, r * 0.8], [-len * 0.3, r * 0.86], [-len * 0.15, r], [0, r * 1.06], [0.008, r * 1.02], [0.004, r * 0.92], [-0.02, r * 0.88]], 24)));
    kit.put(cm.black, at(turned([[-0.02, r * 0.88], [-0.09, r * 0.8], [-0.095, 0.001]], 20)));
}
// Louvre: a slat lifted at the back, dark slot beneath it
function louvre(kit, paint, x, y, z, w, slope) {
    kit.put(partMats().black, rbox(0.05, 0.008, w, 0.003, x, y + 0.002, z, slope));
    kit.put(paint, rbox(0.052, 0.008, w + 0.012, 0.003, x + 0.008, y + 0.012, z, slope - 0.24));
}
function rubberFlap(kit, x, y, z, w, h) {
    kit.put(partMats().black, rbox(0.012, h, w, 0.005, x, y - h / 2, z, 0.08));
}
const plateMats = new Map();
function platePaint(text) {
    if (!plateMats.has(text)) {
        const c = makeCanvas(512, 128), g = c.getContext("2d");
        g.fillStyle = "#e9e5cf";
        g.fillRect(0, 0, 512, 128);
        g.strokeStyle = g.fillStyle = "#17181b";
        g.lineWidth = 5;
        g.beginPath();
        g.roundRect(8, 8, 496, 112, 14);
        g.stroke();
        g.font = '700 104px "Barlow Condensed", "Arial Narrow", sans-serif';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(text, 256, 70);
        plateMats.set(text, new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.4 }));
    }
    return plateMats.get(text);
}
// Number plate in a holder; dir 1 faces forward, -1 back
function numberPlate(kit, text, x, y, dir, w = 0.5) {
    const h = w / 4;
    kit.put(partMats().black, rbox(0.014, h + 0.024, w + 0.024, 0.006, x, y, 0));
    kit.put(platePaint(text), new THREE.PlaneGeometry(w, h).rotateY((dir * Math.PI) / 2).translate(x + dir * 0.009, y, 0));
}

// ── people and cabins
function steeringWheel(kit, x, y, z, tilt = 0.35, r = 0.165) {
    const cm = partMats(), at = (g) => g.rotateZ(tilt).translate(x, y, z);
    kit.put(cm.black, at(new THREE.TorusGeometry(r, 0.016, 8, 30).rotateY(Math.PI / 2)), at(turned([[-0.03, 0.045], [-0.02, 0.05], [0.12, 0.022]], 14)));
    for (const a of [0.35, Math.PI - 0.35, -Math.PI / 2]) kit.put(cm.steel, at(rbox(0.008, 0.028, r, 0.003, 0, 0, r / 2).rotateX(-a)));
    kit.put(cm.gold, at(turned([[-0.036, 0.001], [-0.034, 0.02], [-0.028, 0.026]], 14).rotateY(0)));
}
// Sitting driver: x, y, z is the middle of the helmet, hands on a wheel at [wx, wy]
function driverUnit(kit, grp, x, y, z, wx, wy, suitCol, helmetCol, reach = 0.15) {
    const cm = partMats(), suit = new THREE.MeshStandardMaterial({ color: suitCol, roughness: 0.75 });
    kit.put(suit, ellipseHull([[0, 0, 0.13, 0.16, 2.4], [0.2, 0, 0.14, 0.18, 2.6], [0.4, 0.0, 0.12, 0.215, 2.6], [0.48, 0, 0.08, 0.15, 2.2], [0.55, 0, 0.05, 0.06, 2]], 18, 3).rotateZ(Math.PI / 2 + 0.12).translate(x + 0.02, y - 0.66, z));
    for (const s of [1, -1]) {
        kit.put(suit, taperTube([[x - 0.02, y - 0.24, z + s * 0.19], [lerp(x, wx, 0.45), y - 0.42, z + s * 0.25], [wx - 0.05, wy, z + s * reach]], [0.065, 0.052, 0.036], 14, 9));
        kit.put(cm.black, new THREE.SphereGeometry(0.045, 12, 9).scale(0.9, 1.15, 0.85).translate(wx - 0.02, wy + 0.01, z + s * reach));
        // harness
        kit.put(cm.hook, wire([[x - 0.1, y - 0.16, z + s * 0.08], [x + 0.08, y - 0.24, z + s * 0.09], [x + 0.15, y - 0.45, z + s * 0.05]], 0.014, 10, 5));
    }
    const hm = helmet(helmetCol);
    hm.position.set(x, y, z);
    grp.add(hm);
}
function seatUnit(kit, cloth, x, y, z, high = true) {
    const lean = -0.2;
    kit.put(cloth, rbox(0.5, 0.13, 0.44, 0.05, x + 0.2, y, z, 0.12), rbox(0.12, 0.62, 0.42, 0.05, x - 0.1, y + 0.32, z, -lean));
    for (const s of [1, -1]) kit.put(cloth, rbox(0.42, 0.1, 0.07, 0.03, x + 0.2, y + 0.07, z + s * 0.2, 0.12), rbox(0.17, 0.46, 0.06, 0.028, x - 0.05, y + 0.32, z + s * 0.2, -lean));
    if (high) kit.put(cloth, rbox(0.1, 0.2, 0.26, 0.045, x - 0.185, y + 0.72, z, -lean));
}
// Everything behind the windows of a road car
function cabinUnit(kit, grp, B, f, section, seed) {
    const cm = partMats(), W = B.win, hx = W.screen[0] - 0.46, hy = Math.min(1.13, f.top(hx) - 0.26), wx = hx + 0.5, racer = !B.plain && !B.police;
    const cloth = new THREE.MeshStandardMaterial({ color: B.plain ? 0x6d5138 : racer ? 0x26282d : 0x2b3038, roughness: 0.85 });
    const wAt = (x) => f.width(x) * 0.93, c0 = B.cabin[0] + 0.12, c1 = W.screen[1] - 0.02, floor = 0.34, back = W.rear[0] + 0.12;
    // floor, bulkheads and the shelf below the rear window
    kit.put(cm.trim, box(c1 - c0, 0.03, wAt(0) * 1.9, (c0 + c1) / 2, floor, 0));
    // walls the shape of the body itself, so nobody looks into the hollow nose or tail
    for (const x of [W.screen[1] + 0.07, Math.max(W.rear[0] - 0.04, B.len[0] + 0.04)]) {
        const half = section(x).map(([y, z]) => [z * 0.985, Math.max(floor - 0.1, y - 0.012)]), sh = new THREE.Shape(half.concat(half.slice(0, -1).reverse().map(([z, y]) => [-z, y])).map((p) => new THREE.Vector2(...p)));
        kit.put(cm.under, new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(x, 0, 0));
    }
    kit.put(cm.trim, rbox(Math.max(0.2, hx - 0.62 - back), 0.04, wAt(back) * 1.7, 0.01, (hx - 0.62 + back) / 2, f.belt(back) - 0.06, 0));
    // dashboard with a binnacle
    const dy = f.belt(W.screen[1]) - 0.06, dl = Math.max(0.3, c1 - wx - 0.1);
    kit.put(cm.trim, rbox(dl, 0.17, wAt(c1) * 1.78, 0.05, c1 - dl / 2 - 0.02, dy - 0.05, 0), rbox(0.16, 0.09, 0.36, 0.035, c1 - dl + 0.1, dy + 0.055, -0.34), rbox(0.5, 0.24, 0.2, 0.04, wx - 0.12, floor + 0.12, 0));
    kit.put(cm.chrome, wire([[wx - 0.18, floor + 0.22, 0.03], [wx - 0.19, floor + 0.36, 0.03]], 0.008, 4, 6), new THREE.SphereGeometry(0.022, 10, 8).translate(wx - 0.19, floor + 0.38, 0.03));
    for (const s of [1, -1]) seatUnit(kit, cloth, hx - 0.1, floor + 0.12, s * 0.34, true);
    steeringWheel(kit, wx, dy + 0.0, -0.34);
    driverUnit(kit, grp, hx, hy, -0.34, wx, dy + 0.02, B.police ? 0x1a2a55 : seed % 2 ? 0xd8d8d2 : 0x2a4a8a, B.police ? 0xe8e8e4 : seed % 2 ? 0xd43a12 : 0xe0b21c);
    // mirror inside the screen
    kit.put(cm.black, rbox(0.02, 0.05, 0.2, 0.01, W.screen[0] + 0.12, f.top(W.screen[0] + 0.12) - 0.1, 0));
    if (racer) {
        // roll cage: hoop behind the seats, rails to the screen pillars, stays to the back
        const hoop = hx - 0.36, up = (x, k = 0.1) => [x, f.top(x) - k, 0], roof = (x) => f.roofW(x) - 0.08, R = 0.021;
        const top = (x, s, k = 0.11) => [x, f.top(x) - k, s * roof(x)], foot = (x, s) => [x, floor, s * (wAt(x) - 0.1)], waist = (x, s) => [x, f.belt(x), s * (wAt(x) - 0.1)];
        const tubes = [wire([foot(hoop, 1), waist(hoop, 1), top(hoop, 1), up(hoop, 0.085), top(hoop, -1), waist(hoop, -1), foot(hoop, -1)], R, 44, 8), tubeBetween(waist(hoop, 1), top(hoop, -1), R * 0.85), tubeBetween(waist(hoop, 1), waist(hoop, -1), R * 0.85)];
        for (const s of [1, -1]) {
            const a = W.screen[0] - 0.03, b = W.screen[1] - 0.12;
            tubes.push(wire([top(hoop, s), top((hoop + a) / 2, s), top(a, s), [b, f.top(b) - 0.09, s * (f.roofW(b) - 0.1)], foot(b, s)], R, 34, 8));
            tubes.push(tubeBetween(top(hoop, s), [Math.max(back + 0.1, hoop - 0.75), f.belt(back) - 0.05, s * 0.5], R * 0.9));
            tubes.push(tubeBetween([hoop, 0.72, s * (wAt(hoop) - 0.1)], [b, 0.5, s * (wAt(b) - 0.1)], R * 0.9));
        }
        tubes.push(tubeBetween(top(W.screen[0] - 0.03, 1), top(W.screen[0] - 0.03, -1), R * 0.9));
        kit.put(cm.cage, ...tubes);
    } else kit.put(cloth, rbox(0.44, 0.15, wAt(hx - 0.7) * 1.5, 0.05, hx - 0.68, floor + 0.14, 0, 0.08), rbox(0.13, 0.5, wAt(hx - 0.9) * 1.5, 0.05, Math.max(c0 + 0.1, hx - 0.95), floor + 0.4, 0, 0.25));
}
// The part of a shell around the cabin: all of it for the lining, only what is above the belt for the panes
function shellPart(geo, B, f, panes) {
    const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, P = [], N = [], U = [];
    const x0 = panes ? B.win.rear[0] - 0.12 : B.cabin[0] - 0.1, x1 = B.win.screen[1] + 0.08;
    for (let i = 0; i < p.count; i += 3) {
        const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
        if (x < x0 || x > x1 || y < (panes ? f.belt(x) - 0.01 : 0.4)) continue;
        for (let k = i; k < i + 3; k++) {
            const d = panes ? 0.005 : 0.012;
            P.push(p.getX(k) - n.getX(k) * d, p.getY(k) - n.getY(k) * d, p.getZ(k) - n.getZ(k) * d);
            N.push(n.getX(k), n.getY(k), n.getZ(k));
            U.push(u.getX(k), u.getY(k));
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.userData.keep = true;
    return g;
}

// ── everything on the outside of a road car
function dressRoadCar(grp, B, geo, colors, num, seed, paint, tex) {
    const cm = partMats(), kit = new Kit(), f = geo.userData.f, sec = geo.userData.section, wh = B.wheels, [x0, x1] = B.len, W = B.win, plain = B.plain, cop = B.police, race = !plain && !cop;
    const between = (rows, k, v, out) => {
        for (let j = 0; j < rows.length - 1; j++) {
            const a = rows[j], b = rows[j + 1];
            if ((v - a[k]) * (v - b[k]) <= 0 && a[k] !== b[k]) return lerp(a[out], b[out], (v - a[k]) / (b[k] - a[k]));
        }
        return rows[k ? rows.length - 1 : 0][out];
    };
    const sideZ = (x, y) => between(sec(clamp(x, x0, x1)).slice(0, 29), 0, y, 1), topY = (x, z) => between(sec(clamp(x, x0, x1)).slice(16), 1, Math.abs(z), 0);
    const yLow = B.fold ? f.bottom(x1) : 0.24, noseW = sec(x1)[8][1], tailW = sec(x0)[8][1];
    const noseX = (z, y) => x1 + (B.nose || 0.17) * endBow(B, z / noseW, (y - yLow) / (f.top(x1) - yLow));
    const tailX = (z, y = 0.8) => x0 - 0.09 * endBow(B, z / tailW, clamp((y - f.bottom(x0)) / (f.top(x0) - f.bottom(x0)), 0, 1));
    const lean = (fn, z) => Math.atan(Math.abs(fn(z + 0.04) - fn(z - 0.04)) / 0.08) * 0.85;
    const bar = (y, zh, r, off, seg = 18) => wire([...Array(11)].map((_, i) => { const z = lerp(-zh, zh, i / 10); return [noseX(z, y) + off, y, z]; }), r, seg, 6);

    // ── nose: grille, intake, lamps
    const li = B.lights, headM = cm.lens.clone(), proud = B.bumper ? 0.045 : 0;
    const gz = plain ? 0.36 : li.z - li.w - 0.03, gy = plain ? li.y : 0.6, gh = plain ? 0.045 : 0.062;
    for (let i = 0; i < 5; i++) kit.put(race ? cm.black : cm.chrome, bar(gy + lerp(-gh, gh, i / 4) * 0.8, gz, 0.0055, 0.006));
    for (let i = 0; i < 9; i++) { const z = lerp(-gz, gz, i / 8); kit.put(cm.black, tubeBetween([noseX(z, gy - gh) + 0.002, gy - gh, z], [noseX(z, gy + gh) + 0.002, gy + gh, z], 0.004, 5)); }
    for (const q of [-1, 1]) kit.put(cm.chrome, bar(gy + q * (gh + 0.008), gz + 0.02, 0.008, 0.004));
    // badge
    kit.put(cm.chrome, turned([[-0.01, 0.046], [0.012, 0.046], [0.018, 0.04], [0.012, 0.035]], 24).translate(noseX(0, gy) + 0.012, gy, 0));
    kit.put(cm.hook, turned([[0, 0.036], [0.014, 0.03], [0.018, 0.001]], 20).translate(noseX(0, gy) + 0.012, gy, 0));
    const iy = plain ? 0.27 : 0.36, iz = plain ? 0.33 : 0.52, ih = plain ? 0.04 : 0.062;
    for (let i = 0; i < 4; i++) kit.put(cm.black, bar(iy + lerp(-ih, ih, i / 3), iz, 0.005, 0.005 + proud));
    for (let i = 0; i < 17; i++) { const z = lerp(-iz, iz, i / 16), q = i % 2 ? 1 : -1; kit.put(cm.steel, tubeBetween([noseX(z, iy) + 0.003 + proud, iy - ih * q, z - 0.012], [noseX(z, iy) + 0.003 + proud, iy + ih * q, z + 0.012], 0.0028, 4)); }
    for (const s of [1, -1]) {
        const pods = li.pods || (B.scoop && [-0.1, 0.1]), pr = li.r || 0.074;
        const lamp = (z, ry, rz) => lampUnit(kit, headM, noseX(z, li.y) + (B.fold ? -0.004 : 0.004), li.y, s * z, ry, rz, s * lean((q) => noseX(q, li.y), z));
        if (pods) for (const dz of pods) lamp(li.z + dz, pr, pr);
        else {
            lamp(li.z, 0.088, 0.125);
            kit.put(cm.black, wire([[noseX(li.z - 0.15, li.y) + 0.012, li.y + 0.085, s * (li.z - 0.15)], [noseX(li.z, li.y + 0.1) + 0.006, li.y + 0.105, s * li.z], [noseX(li.z + 0.13, li.y) + 0.01, li.y + 0.08, s * (li.z + 0.13)]], 0.012, 12, 6));
        }
        // fog lamps, and a towing eye
        const fz = plain ? 0.47 : 0.64, fy = plain ? 0.27 : 0.34;
        lampUnit(kit, race ? headM : cm.white, noseX(fz, fy) + proud, fy, s * fz, 0.042, 0.042, s * lean((q) => noseX(q, fy), fz));
        // indicator on the front wing
        const ix = wh.f + 0.49, iy2 = plain ? 0.62 : 0.575;
        if (!plain) kit.put(cm.amber, rbox(0.1, 0.03, 0.014, 0.006, ix, iy2, s * (sideZ(ix, iy2) + 0.004)));
    }
    if (race) {
        const hook = (x, z, d) => kit.put(cm.hook, new THREE.TorusGeometry(0.042, 0.011, 8, 20).rotateX(Math.PI / 2).translate(x + d * 0.04, 0.26, z));
        hook(noseX(0.36, 0.26), 0.36, 1);
        hook(x0 - 0.06, -0.3, -1);
        // splitter follows the nose, held by two rods
        const arc = [...Array(15)].map((_, i) => { const z = lerp(-0.99, 0.99, i / 14) * (noseW + 0.04); return [noseX(clamp(z, -noseW, noseW), 0.3) + 0.075, z]; });
        kit.put(cm.carbon, slab([[x1 - 0.34, noseW + 0.07], [x1 - 0.34, -noseW - 0.07], ...arc], 0.026, 0.185));
        for (const s of [1, -1]) {
            kit.put(cm.steel, tubeBetween([noseX(0.45, 0.2) + 0.05, 0.195, s * 0.45], [noseX(0.45, 0.44) + 0.004, 0.45, s * 0.45], 0.007, 6));
            // canards on the corners of the bumper
            for (const y of [0.32, 0.43]) kit.put(cm.carbon, slab([[-0.12, 0], [0.1, 0], [0.04, s * 0.06], [-0.13, s * 0.09]], 0.008, 0, 0.01).rotateZ(0.16).translate(x1 - 0.1, y, s * (sideZ(x1 - 0.1, y) - 0.012)));
        }
    }
    // ── bonnet
    const hx = x1 - 0.24;
    if (race) for (const z of [-1, 1]) for (let k = 0; k < 4; k++) {
        const x = W.screen[1] + 0.438 + k * 0.075, y = topY(x, 0.42), sl = Math.atan((topY(x + 0.05, 0.42) - topY(x - 0.05, 0.42)) / 0.1);
        louvre(kit, cm.carbon, x, y, z * 0.42, 0.24, sl);
    }
    if (!plain) for (const s of [1, -1]) {
        const y = topY(hx - 0.14, 0.5);
        kit.put(cm.chrome, new THREE.CylinderGeometry(0.03, 0.033, 0.012, 20).translate(hx - 0.14, y + 0.004, s * 0.5), new THREE.CylinderGeometry(0.008, 0.008, 0.035, 8).translate(hx - 0.14, y + 0.018, s * 0.5), wire([[hx - 0.17, y + 0.022, s * 0.5], [hx - 0.12, y + 0.022, s * 0.52], [hx - 0.1, y + 0.02, s * 0.49]], 0.0035, 8, 5));
    }
    if (B.scoop) {
        const y = f.top(1.28), front = 1.56, m = f.top(1.5) + 0.072;
        kit.put(paint, ellipseHull([[0.86, y + 0.0, 0.03, 0.12, 4], [1.05, y + 0.02, 0.07, 0.19, 4.5], [1.35, y + 0.025, 0.09, 0.235, 5], [front, m - 0.022, 0.082, 0.25, 6]], 28, 5));
        kit.put(cm.black, rbox(0.02, 0.105, 0.44, 0.03, front - 0.004, m - 0.012, 0));
        kit.put(paint, frameGeo(0.42, 0.09, 0.026, 0.05, 0.04).translate(front, m - 0.012, 0));
        for (const z of [-0.12, 0, 0.12]) kit.put(cm.chrome, new THREE.CylinderGeometry(0.036, 0.036, 0.012, 20).rotateZ(Math.PI / 2).translate(front + 0.008, m - 0.012, z));
    }
    // ── flanks
    const [d0] = B.doors, trimM = race ? cm.black : cm.chrome;
    for (const s of [1, -1]) {
        // strips below and above the side windows
        const run = (fy, out, r, m) => kit.put(m, wire([...Array(13)].map((_, i) => { const x = lerp(W.side[0] - 0.05, W.side[1] + 0.08, i / 12), y = fy(x); return [x, y, s * (sideZ(x, y) + out)]; }), r, 30, 6));
        run((x) => f.belt(x) + 0.02, 0.004, 0.008, trimM);
        // handle standing off its recess
        const x = d0 + 0.18, y = f.belt(d0) - 0.112;
        if (!plain) {
            kit.put(cm.black, rbox(0.2, 0.05, 0.012, 0.005, x, y, s * (sideZ(x, y) + 0.001)));
            kit.put(cop ? cm.chrome : cm.black, rbox(0.19, 0.026, 0.02, 0.009, x, y + 0.004, s * (sideZ(x, y) + 0.026)), rbox(0.03, 0.024, 0.03, 0.008, x - 0.08, y + 0.004, s * (sideZ(x, y) + 0.012)), rbox(0.03, 0.024, 0.03, 0.008, x + 0.08, y + 0.004, s * (sideZ(x, y) + 0.012)));
        }
        // fuel filler on the right, badge on the wing, skirt
        const cx = wh.b + 0.1, cy = f.belt(wh.b) - 0.13;
        if (race && s > 0) kit.put(cm.chrome, turned([[0, 0.066], [0.014, 0.064], [0.02, 0.052], [0.014, 0.046], [0.016, 0.02], [0.026, 0.016], [0.028, 0.001]], 26).rotateY(-Math.PI / 2).translate(cx, cy, sideZ(cx, cy) - 0.004));
        const a = wh.b + wh.r * 1.17 + 0.05, b = wh.f - wh.r * 1.17 - 0.05;
        if (!plain) kit.put(cm.carbon, rbox(b - a, 0.07, 0.1, 0.02, (a + b) / 2, 0.19, s * (f.width(0) - 0.045)), rbox(b - a - 0.02, 0.014, 0.17, 0.006, (a + b) / 2, 0.158, s * (f.width(0) - 0.02)));
        // mirrors
        const mx = W.side[1] - 0.05, my = f.belt(mx) + 0.1, mz = f.width(mx) + 0.13;
        mirrorUnit(kit, paint, mx, my, s * mz, s, [mx + 0.02, my - 0.075, s * (mz - 0.21)]);
        if (B.spoiler === "roof") for (const wx of [wh.f, wh.b]) rubberFlap(kit, wx - wh.r * 1.24, 0.27, s * (wh.t + 0.0), 0.22, 0.17);
    }
    // ── screen: wipers standing on the glass, rain gutter over it
    for (const z of [-0.12, 0.32]) {
        const P = (t, up) => { const x = W.screen[1] + 0.03 - 0.19 * t, q = z - 0.42 * t; return [x, topY(x, q) + up, q]; };
        kit.put(cm.black, wire([P(0, 0.012), P(0.3, 0.028), P(0.7, 0.02)], 0.007, 10, 5), wire([P(0.28, 0.01), P(0.65, 0.01), P(1.05, 0.01)], 0.0055, 10, 5), new THREE.CylinderGeometry(0.016, 0.02, 0.03, 10).translate(...P(0, 0.008)));
    }
    if (!plain) {
        const ax = -0.5, ay = f.top(ax);
        kit.put(cm.black, rbox(0.07, 0.03, 0.035, 0.012, ax, topY(ax, 0.2) + 0.006, 0.2), tubeBetween([ax, ay, 0.2], [ax - 0.22, ay + 0.32, 0.2], 0.0045, 5));
    }
    if (B.spoiler === "roof") kit.put(paint, ellipseHull([[-0.62, f.top(-0.6) - 0.01, 0.02, 0.1, 3.5], [-0.42, f.top(-0.4) + 0.01, 0.045, 0.14, 4], [-0.2, f.top(-0.2) + 0.012, 0.055, 0.15, 5]], 22, 4).translate(0.42, 0, 0)), kit.put(cm.black, rbox(0.012, 0.062, 0.24, 0.02, 0.222, f.top(0.2) + 0.024, 0));
    // ── tail
    const ta = B.tail, tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, roughness: 0.1, emissive: 0xff1208, emissiveIntensity: 0.4 });
    for (const s of [1, -1]) {
        const unit = (m, y, z, w, h) => tailUnit(kit, m, tailX(z, y) - 0.012, y, s * z, w, h, s * lean((q) => tailX(q, y), z));
        if (B.spoiler === "roof") [[tailM, 0.062, 0.062], [cm.amber, 0.0, 0.034], [tailM, -0.062, 0.062]].forEach(([m, q, h]) => unit(m, ta.y + q, ta.z, 0.2, h));
        else [cm.white, tailM, tailM].forEach((m, k) => unit(m, ta.y, ta.z + (k - 1) * 0.165, 0.128, ta.h * 1.45));
        // pipes and diffuser fins
        const ez = B.exhaust ? 0.5 : 0.42;
        if (B.exhaust || s > 0) for (const q of B.scoop ? [-0.06, 0.06] : [0]) pipeUnit(kit, x0 - (B.bumper ? 0.17 : 0.13), 0.26, s * (ez + q), B.scoop ? 0.046 : 0.054);
        if (!plain) for (const z of [0.12, 0.3]) kit.put(cm.carbon, plate([[-0.18, 0], [0.18, -0.05], [0.18, 0.05], [-0.16, 0.12]], 0.012, 0.02).translate(x0 + 0.1, 0.17, s * z));
    }
    if (!plain) kit.put(cm.carbon, rbox(0.36, 0.018, 1.2, 0.008, x0 + 0.12, 0.27, 0, -0.24));
    const py = plain ? 0.63 : 0.6;
    numberPlate(kit, cop ? "PATROL" : plain ? "RAZ 0R" : `SKID ${num ?? "00"}`, tailX(0, py) - 0.012, py, -1);
    for (const s of [1, -1]) kit.put(cm.white, rbox(0.03, 0.018, 0.06, 0.006, tailX(0, py + 0.085) - 0.012, py + 0.085, s * 0.12));
    // ── wings
    if (B.spoiler === "roof") {
        const y = f.top(-1.5) + 0.15;
        kit.put(cm.carbon, wingGeo(0.32, 1.32, -1.7, y, 0.1, 0.05, 0.035), wingGeo(0.13, 1.32, -1.9, y + 0.045, -0.35, 0.05, 0.016));
        for (const s of [1, -1]) kit.put(paint, plate([[-2.02, y - 0.03], [-1.94, y - 0.13], [-1.6, y - 0.11], [-1.5, y - 0.01], [-1.56, y + 0.07], [-1.98, y + 0.12]], 0.016, 0.05).translate(0, 0, s * 0.665));
        for (const s of [1, -1]) kit.put(cm.carbon, plate([[-1.82, y - 0.03], [-1.7, y - 0.2], [-1.44, f.top(-1.44) - 0.02], [-1.38, f.top(-1.38) - 0.02], [-1.56, y - 0.1], [-1.62, y - 0.01]], 0.016, 0.03).translate(0, 0, s * 0.32));
    } else if (B.spoiler === "blade") {
        const y = f.top(-1.72) + 0.13;
        kit.put(cm.carbon, wingGeo(0.3, 1.38, -1.74, y, -0.06, 0.03, 0.034));
        for (const s of [1, -1]) kit.put(cm.carbon, plate([[-1.86, y - 0.01], [-1.8, y - 0.16], [-1.6, y - 0.14], [-1.65, y - 0.01]], 0.022, 0.03).translate(0, 0, s * 0.5), ellipseHull([[-0.17, 0, 0.012, 0.02, 2], [0, 0, 0.02, 0.028, 2.2], [0.15, 0, 0.006, 0.012, 2]], 12, 3).rotateZ(-0.06).translate(-1.74, y, s * 0.69));
    } else if (B.spoiler !== "none") {
        const x = x0 + 0.2, y = f.top(x) + 0.13;
        kit.put(paint, wingGeo(0.38, 1.6, x, y, -0.2, 0.03, 0.045));
        for (const s of [1, -1]) kit.put(paint, plate([[x - 0.2, y + 0.0], [x - 0.12, y - 0.12], [x + 0.2, y - 0.17], [x + 0.21, y + 0.0], [x - 0.12, y + 0.1]], 0.024, 0.05).translate(0, 0, s * 0.81), plate([[x - 0.1, y - 0.01], [x - 0.04, y - 0.16], [x + 0.2, y - 0.18], [x + 0.1, y - 0.01]], 0.035, 0.03).translate(0, 0, s * 0.5));
    }
    if (cop) {
        // push bar and a spot lamp on the driver's pillar
        const px = noseX(0.3, 0.5) + 0.1;
        for (const s of [1, -1]) kit.put(cm.black, plate([[px - 0.02, 0.24], [px + 0.03, 0.26], [px + 0.03, 0.66], [px - 0.02, 0.7]], 0.03, 0.02).translate(0, 0, s * 0.27), tubeBetween([px, 0.36, s * 0.27], [px - 0.2, 0.34, s * 0.27], 0.02), wire([[px, 0.64, s * 0.27], [px - 0.01, 0.6, s * 0.62], [px - 0.09, 0.46, s * 0.72], [px - 0.08, 0.34, s * 0.62], [px, 0.3, s * 0.27]], 0.017, 24, 8));
        for (const y of [0.34, 0.48, 0.62]) kit.put(cm.black, tubeBetween([px, y, -0.27], [px, y, 0.27], 0.018));
        const sx = W.screen[1] - 0.16;
        lampUnit(kit, cm.white, sx + 0.06, topY(sx, 0.74) + 0.09, -0.8, 0.055, 0.055, 0, true);
    }
    // ── windows
    if (carFine) {
        const d = geo.userData;
        d.lining ||= shellPart(geo, B, f, false);
        d.panes ||= shellPart(geo, B, f, true);
        const lining = new THREE.MeshStandardMaterial({ map: tex.map, alphaTest: 0.5, color: 0x55565a, roughness: 0.9, side: THREE.BackSide });
        grp.add(mesh(d.lining, lining, false));
        cabinUnit(kit, grp, B, f, sec, seed);
        const panes = mesh(d.panes, cm.window, false);
        panes.renderOrder = 1;
        grp.add(panes);
    }
    kit.into(grp);
    return { headM, tailM };
}

// ── player-made bodies
// A plain body gets lamps, mirrors, bumpers and wheel arches wherever it has room for them
function dressCustom(grp, wh, paintCol) {
    const cm = partMats(), kit = new Kit(), ray = new THREE.Raycaster(), bb = new THREE.Box3().setFromObject(grp), skins = grp.children.slice();
    const paint = new THREE.MeshPhysicalMaterial({ color: paintCol.clone().multiplyScalar(0.7), roughness: 0.34, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
    const probe = (o, d) => { ray.set(new V3(...o), new V3(...d)); return ray.intersectObjects(skins, false)[0]?.point; };
    const mid = (bb.min.y + bb.max.y) / 2, half = bb.max.z, headM = cm.lens.clone(), tailM = tailLamps();
    grp.updateMatrixWorld(true);
    const nose = (y, z) => probe([bb.max.x + 1, y, z], [-1, 0, 0])?.x, tail = (y, z) => probe([bb.min.x - 1, y, z], [1, 0, 0])?.x;
    // the band of heights where the very front is
    const face = (fn, end) => { const ys = [...Array(25)].map((_, i) => lerp(bb.min.y, bb.max.y, i / 24)).filter((y) => Math.abs((fn(y, 0) ?? 1e9) - end) < 0.06); return ys.length ? [ys[0], ys[ys.length - 1]] : [mid - 0.1, mid + 0.1]; };
    const [na, nb] = face(nose, bb.max.x), [ta, tb] = face(tail, bb.min.x), ny = lerp(na, nb, 0.6), ty = lerp(ta, tb, 0.7), r = clamp((nb - na) * 0.3, 0.05, 0.1), lz = half * 0.7;
    for (const s of [1, -1]) {
        const x = nose(ny, s * lz), b = tail(ty, s * lz);
        if (x !== undefined) lampUnit(kit, headM, x + 0.004, ny, s * lz, r, r * 1.3);
        if (b !== undefined) for (const [m, q] of [[tailM, 0.07], [cm.amber, 0], [tailM, -0.07]]) tailUnit(kit, m, b - 0.01, ty + q, s * lz, half * 0.34, q ? 0.06 : 0.036);
        pipeUnit(kit, bb.min.x - 0.08, bb.min.y + 0.03, s * half * 0.5, 0.05);
        // mirror by the front of the cabin: where the roof line starts to climb
        const roof = (x) => probe([x, bb.max.y + 1, s * half * 0.5], [0, -1, 0])?.y ?? 0;
        let mx = bb.max.x - 0.3;
        while (mx > 0 && roof(mx - 0.25) < bb.max.y - 0.2) mx -= 0.05;
        const my = probe([mx, bb.max.y + 1, s * half * 0.94], [0, -1, 0])?.y ?? mid;
        mirrorUnit(kit, paint, mx, my + 0.13, s * (half + 0.1), s, [mx + 0.03, my + 0.0, s * (half - 0.05)]);
        // sill strip, handle
        const a = wh.b + wh.r * 1.3, c = wh.f - wh.r * 1.3, sy = lerp(bb.min.y, my, 0.72), sz = probe([(a + c) / 2, sy, s * (half + 1)], [0, 0, -s])?.z ?? s * half;
        kit.put(cm.black, rbox(c - a, 0.08, 0.06, 0.02, (a + c) / 2, bb.min.y + 0.03, s * half));
        kit.put(cm.chrome, rbox(0.2, 0.028, 0.024, 0.01, (a + c) / 2 - 0.3, sy, sz + s * 0.016), rbox(c - a + 0.1, 0.012, 0.01, 0.004, (a + c) / 2, lerp(bb.min.y, my, 0.45), sz + s * 0.004));
        for (const x of [wh.f, wh.b]) {
            const R = wh.r * 1.17, a0 = Math.asin(clamp((bb.min.y - wh.r) / R, -0.6, 0.6));
            kit.put(cm.under, new THREE.CylinderGeometry(R + 0.01, R + 0.01, 0.4, 28, 1, true, Math.PI - 1.72, 3.44).rotateX(Math.PI / 2).translate(x, wh.r, s * (half - 0.21)));
            kit.put(cm.carbon, wire([...Array(17)].map((_, i) => { const q = lerp(a0, Math.PI - a0, i / 16); return [x + Math.cos(q) * R, wh.r + Math.sin(q) * R, s * (half + 0.004)]; }), 0.022, 36, 6));
        }
    }
    // pillars and window frames: painted strips along the edges of the upper glass
    for (const q of skins) {
        const { r: R, g: G, b: Bl } = q.material.color;
        if (Math.max(R, G, Bl) >= 0.03) continue;
        const e = new THREE.EdgesGeometry(q.geometry, 15).attributes.position;
        for (let i = 0; i < e.count; i += 2) {
            const a = [e.getX(i), e.getY(i), e.getZ(i)], b = [e.getX(i + 1), e.getY(i + 1), e.getZ(i + 1)];
            if (Math.max(a[1], b[1]) < mid + 0.1) continue;
            const flat = Math.abs(a[1] - b[1]) < 0.05 && a[1] < bb.max.y - 0.1;
            kit.put(flat ? cm.black : paint, tubeBetween(a, b, flat ? 0.014 : 0.022, 10));
            if (!flat) for (const c of [a, b]) kit.put(paint, new THREE.SphereGeometry(0.022, 10, 8).translate(...c));
        }
    }
    // bumpers, slats and a number plate
    kit.put(cm.black, rbox(0.1, 0.1, half * 1.82, 0.035, bb.max.x + 0.01, na + 0.03, 0), rbox(0.1, 0.12, half * 2.0, 0.035, bb.min.x - 0.01, ta + 0.06, 0));
    for (let i = 0; i < 4; i++) kit.put(cm.chrome, rbox(0.012, 0.01, lz * 1.25, 0.004, bb.max.x + 0.006, ny + (i - 1.5) * r * 0.5, 0));
    numberPlate(kit, "HOMEMADE", bb.min.x - 0.012, lerp(ta, tb, 0.42), -1, 0.46);
    kit.into(grp);
    return { headM, tailM, lamp: [bb.max.x + 0.1, ny, lz] };
}
