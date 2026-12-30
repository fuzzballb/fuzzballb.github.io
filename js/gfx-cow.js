"use strict";
// ── The cow ────────────────────────────────────────────────────────────
// Slung on coil springs between four monster tyres. Her patches are vertex
// colours taken from one noise in space, so they run on across every joint.
const cowPatch = (x0, y0, z0) => {
    const x = x0 * 1.5, y = y0 * 1.35, z = z0 * 1.5;
    const n = Math.sin(x * 3.7 + 1.9 * Math.sin(z * 3.1 + y * 1.7)) + Math.sin(y * 4.6 + 1.6 * Math.sin(x * 2.9 - z * 2.3) + 0.8) + 0.8 * Math.sin(z * 5.3 + x * 2.1 + 2.2 * Math.sin(y * 2.7));
    const fine = 0.45 * Math.sin(x * 17 + 3 * Math.sin(y * 9)) * Math.sin(z * 15 + y * 11);
    return smooth(-0.1, 0.4, n + fine + 0.35);
};
function paintCow(g, top) {
    const p = g.attributes.position, a = new Float32Array(p.count * 3), white = new THREE.Color("#e6e1d8"), col = new THREE.Color(top).lerp(new THREE.Color("#f09a00"), 0.12), pink = new THREE.Color("#e3b3a4"), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        c.copy(white).lerp(col, cowPatch(x, y, z) * smooth(0.62, 0.85, y + Math.abs(z) * 0.3));
        if (y > 1.35) c.lerp(pink, 0.55 * smooth(1.48, 1.62, x)); // muzzle
        c.toArray(a, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return g;
}
// Tube along points, with a radius for each
function taperTube(pts, radii, seg = 28, sides = 14) {
    const path = new THREE.CatmullRomCurve3(pts.map((q) => new V3(...q))), g = new THREE.TubeGeometry(path, seg, 1, sides), p = g.attributes.position, c = new V3(), v = new V3();
    for (let i = 0; i <= seg; i++) {
        path.getPointAt(i / seg, c);
        const k = (i / seg) * (radii.length - 1), j = Math.min(radii.length - 2, Math.floor(k)), r = lerp(radii[j], radii[j + 1], k - j);
        for (let s = 0; s <= sides; s++) {
            const q = i * (sides + 1) + s;
            v.fromBufferAttribute(p, q).sub(c).multiplyScalar(r).add(c);
            p.setXYZ(q, v.x, v.y, v.z);
        }
    }
    g.computeVertexNormals();
    return g;
}
// Curved band round the front of the face, for the shades
function visorBand(front, half, y0, y1, grow) {
    const p = [], N = 40, at = (i, y, out) => {
        const a = lerp(-1.75, 1.75, i / N), c = Math.cos(a), s = Math.sin(a), q = 0.72;
        return [Math.sign(c) * Math.pow(Math.abs(c), q) * (front + out) + 0.015 - (y - 0.06) * 0.62, y, Math.sign(s) * Math.pow(Math.abs(s), q) * (half + out)];
    };
    const ring = [[y0, -0.02], [y0, grow], [y1, grow], [y1, -0.02]];
    for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) {
        const [ya, oa] = ring[j], [yb, ob] = ring[(j + 1) % 4], a = at(i, ya, oa), b = at(i + 1, ya, oa), c = at(i, yb, ob), d = at(i + 1, yb, ob);
        p.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2));
    return THREE.toCreasedNormals(g, 0.6);
}
function diceTexture() {
    const c = makeCanvas(384, 256), g = c.getContext("2d");
    g.fillStyle = "#c9c5ba";
    g.fillRect(0, 0, 384, 256);
    const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [1, 1], [-1, 1], [1, -1], [-1, 0], [1, 0]] };
    [6, 1, 5, 2, 4, 3].forEach((n, i) => {
        const x = (i % 3) * 128 + 64, y = (i > 2 ? 128 : 0) + 64;
        g.fillStyle = "#f4f1e8";
        g.beginPath();
        g.roundRect(x - 60, y - 60, 120, 120, 16);
        g.fill();
        g.fillStyle = "#0c0c0d";
        for (const [a, b] of P[n]) { g.beginPath(); g.arc(x + a * 34, y + b * 34, 13, 0, 7); g.fill(); }
    });
    return canvasTex(c);
}
function dieGeo(s) {
    const g = new THREE.BoxGeometry(s, s, s), u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) {
        const f = Math.floor(i / 4);
        u.setXY(i, ((f % 3) + u.getX(i)) / 3, 1 - ((f > 2 ? 1 : 0) + 1 - u.getY(i)) / 2);
    }
    return g;
}

function buildCow(colors) {
    const cm = carMaterials(), grp = new THREE.Group(), std = (o) => new THREE.MeshPhysicalMaterial(o);
    const hide = std({ vertexColors: true, color: 0xb4b4b4, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4 });
    const horn = std({ color: 0x3d2413, roughness: 0.42, clearcoat: 0.5 }), black = std({ color: 0x0b0909, roughness: 0.45 }), red = std({ color: 0xb30f1c, roughness: 0.3, metalness: 0.2, clearcoat: 1 });
    const skin = [], inner = [], dark = [], chrome = [], reds = [], brown = [];
    const wh = { f: 1.12, b: -1.1, r: 0.47, t: 0.88, w: 0.46 }, axle = wh.r;
    // body: rump, belly, chest, then the neck reaching up into the head
    skin.push(ellipseHull([[-0.98, 1.24, 0.0004, 0.0004, 2], [-0.95, 1.23, 0.24, 0.24, 2], [-0.82, 1.2, 0.38, 0.38, 2.2], [-0.5, 1.16, 0.45, 0.46, 2.2], [-0.05, 1.12, 0.48, 0.49, 2.1], [0.35, 1.14, 0.47, 0.46, 2.1], [0.65, 1.18, 0.42, 0.4, 2], [0.86, 1.2, 0.31, 0.3, 2], [0.98, 1.2, 0.14, 0.15, 2], [1.0, 1.2, 0.0004, 0.0004, 2]], 72, 14));
    skin.push(taperTube([[0.45, 1.2, 0], [0.72, 1.42, 0], [0.92, 1.62, 0], [1.08, 1.78, 0]], [0.4, 0.38, 0.32, 0.26, 0.21], 44, 44));
    const H = new THREE.Matrix4().compose(new V3(1.02, 1.8, 0), new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), -0.24), new V3(1.42, 1.42, 1.42)), onHead = (g) => g.applyMatrix4(H);
    skin.push(onHead(ellipseHull([[-0.2, 0.03, 0.0004, 0.0004, 2], [-0.18, 0.03, 0.1, 0.11, 2], [-0.06, 0.03, 0.17, 0.175, 2.3], [0.1, 0.01, 0.175, 0.165, 2.3], [0.22, -0.025, 0.145, 0.132, 2.2], [0.32, -0.045, 0.122, 0.13, 2.2], [0.42, -0.055, 0.118, 0.148, 2.4], [0.485, -0.055, 0.09, 0.118, 2.2], [0.51, -0.055, 0.0004, 0.0004, 2]], 56, 12)));
    for (const s of [1, -1]) {
        // shoulders and haunches run down into legs that dangle
        skin.push(new THREE.SphereGeometry(0.27, 40, 30).scale(1, 1.25, 0.6).translate(0.52, 1.06, s * 0.27));
        skin.push(new THREE.SphereGeometry(0.31, 40, 30).scale(1, 1.2, 0.55).translate(-0.62, 1.1, s * 0.28));
        for (const [pts, r] of [[[[0.5, 0.95, 0.25], [0.55, 0.72, 0.27], [0.66, 0.52, 0.27], [0.72, 0.3, 0.27]], [0.13, 0.095, 0.07, 0.062, 0.066]], [[[-0.64, 1.0, 0.27], [-0.58, 0.74, 0.28], [-0.74, 0.54, 0.28], [-0.68, 0.3, 0.28]], [0.18, 0.12, 0.075, 0.062, 0.066]]]) {
            skin.push(taperTube(pts.map(([x, y, z]) => [x, y, z * s]), r, 36, 24));
            const [fx, fy, fz] = pts[3];
            brown.push(new THREE.CylinderGeometry(0.07, 0.098, 0.13, 20).rotateZ(0.12).translate(fx + 0.012, fy - 0.04, fz * s));
        }
        // ears turned to the front, horns sweeping out and up
        const ear = (k, out) => {
            const g = ellipseHull([[0, 0, 0.03, 0.03, 2], [0.07, 0, 0.062 * k, 0.03, 2], [0.18, -0.012, 0.088 * k, 0.022, 2], [0.28, -0.035, 0.06 * k, 0.014, 2], [0.34, -0.06, 0.006, 0.004, 2]], 22, 6), p = g.attributes.position;
            // cupped, open to the front
            for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - s * (out + p.getY(i) * p.getY(i) * 5));
            g.computeVertexNormals();
            return onHead(g.rotateY(-s * Math.PI / 2).rotateY(s * 0.25).translate(-0.08, 0.12, s * 0.15));
        };
        skin.push(ear(1, 0));
        inner.push(ear(0.72, 0.014));
        brown.push(onHead(taperTube([[-0.06, 0.16, s * 0.09], [-0.07, 0.22, s * 0.19], [-0.03, 0.3, s * 0.27], [0.04, 0.41, s * 0.27]], [0.05, 0.047, 0.038, 0.024, 0.004], 26, 16)));
        dark.push(onHead(new THREE.SphereGeometry(0.03, 16, 12).scale(0.6, 0.85, 1.1).translate(0.487, -0.022, s * 0.066)));
    }
    // down at the mouth
    dark.push(onHead(taperTube([[0.415, -0.14, -0.125], [0.48, -0.108, -0.066], [0.503, -0.096, 0], [0.48, -0.108, 0.066], [0.415, -0.14, 0.125]], [0.006, 0.013, 0.013, 0.006], 24, 8)));
    // tail with a tuft
    skin.push(taperTube([[-0.9, 1.4, 0], [-1.08, 1.4, 0.03], [-1.18, 1.14, 0.08], [-1.21, 0.94, 0.1]], [0.045, 0.028, 0.022], 30, 12));
    brown.push(new THREE.SphereGeometry(0.06, 16, 14).scale(0.8, 1.9, 0.8).translate(-1.22, 0.86, 0.105));
    const udder = [new THREE.SphereGeometry(0.17, 24, 18).scale(1.15, 0.75, 1).translate(-0.3, 0.7, 0)];
    for (const [x, z] of [[-0.22, 0.07], [-0.22, -0.07], [-0.38, 0.07], [-0.38, -0.07]]) udder.push(new THREE.CylinderGeometry(0.024, 0.018, 0.09, 10).translate(x, 0.56, z));
    grp.add(mesh(mergeParts(udder.concat(inner)), std({ color: 0xe08f86, roughness: 0.5 })));
    // wraparound shades, teal frame
    grp.add(mesh(onHead(visorBand(0.215, 0.185, 0.015, 0.165, 0)), std({ color: 0x0f4a4c, roughness: 0.22, metalness: 0.5, clearcoat: 1 })));
    grp.add(mesh(onHead(visorBand(0.215, 0.185, 0.036, 0.144, 0.008)), std({ color: 0x07090b, roughness: 0.03, metalness: 0.6, clearcoat: 1 }), false));
    // springs, struts and axles
    const spring = (a, b) => {
        const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), L = d.length(), pts = [];
        for (let i = 0; i <= 90; i++) { const t = i / 90, w = t * Math.PI * 11; pts.push(new V3(Math.cos(w) * 0.085, 0.07 + t * (L - 0.16), Math.sin(w) * 0.085)); }
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 150, 0.021, 7);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize())).translate(...a);
        const up = (t) => A.clone().lerp(B, t).toArray();
        chrome.push(tubeBetween(a, b, 0.038, 14), tubeBetween(a, up(0.13), 0.075, 18));
        reds.push(tubeBetween(up(0.84), up(1.08), 0.1, 20));
        return g;
    };
    const coils = [];
    for (const x of [wh.f, wh.b]) {
        const q = x > 0 ? 1 : -1;
        chrome.push(tubeBetween([x, axle, -0.72], [x, axle, 0.72], 0.05, 18));
        reds.push(new THREE.SphereGeometry(0.13, 24, 18).scale(1, 1, 0.8).translate(x, axle, 0));
        for (const s of [1, -1]) {
            chrome.push(tubeBetween([x, axle, s * 0.42], [x, axle, s * 0.6], 0.085, 20));
            coils.push(spring([x, axle + 0.05, s * 0.47], [x - q * 0.36, 1.06, s * 0.27]));
            chrome.push(tubeBetween([x, axle, s * 0.3], [x - q * 0.75, 0.62, s * 0.12], 0.026, 10));
            // tail pipes tucked under the rump
            if (q < 0) chrome.push(tubeBetween([-0.55, 0.62, s * 0.13], [-1.3, 0.72, s * 0.2], 0.045, 16));
        }
    }
    chrome.push(tubeBetween([wh.b, axle, 0], [wh.f, axle, 0], 0.04, 14));
    // fuzzy dice on a cord, one a bit lower than the other
    const cord = [[0.56, 1.76, 0], [0.7, 1.62, 0.33], [0.98, 1.4, 0.27], [1.12, 1.24, 0.03], [1.15, 1.12, -0.14]], dice = [];
    const cords = [1, -1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord.map(([x, y, z], i) => new V3(x, i === 4 && s < 0 ? 1.07 : y, z * s))), 40, 0.013, 8));
    dice.push(dieGeo(0.2).rotateY(0.5).rotateX(0.25).rotateZ(0.2).translate(1.18, 1.01, -0.16), dieGeo(0.2).rotateY(-0.35).rotateX(-0.3).rotateZ(-0.25).translate(1.18, 0.96, 0.17));
    grp.add(mesh(mergeParts(cords), std({ color: 0xa9a69e, roughness: 0.6 })), mesh(mergeParts(dice), std({ map: diceTexture(), roughness: 0.4, clearcoat: 0.6 })));
    grp.add(mesh(paintCow(mergeParts(skin), colors.top), hide), mesh(mergeParts(brown), horn), mesh(mergeParts(dark), black, false), mesh(mergeParts(chrome), cm.chrome), mesh(mergeParts(reds), red), mesh(mergeParts(coils), std({ color: 0xc9c6e2, roughness: 0.2, metalness: 0.7, clearcoat: 1 })));
    const tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, emissive: 0xff1208, emissiveIntensity: 0.4 });
    grp.add(mesh(mergeParts([1, -1].map((s) => new THREE.SphereGeometry(0.06, 16, 12).scale(0.5, 1, 1).translate(wh.b - 0.1, axle, s * 0.3))), tailM, false));
    const headM = addLamps(grp, wh.f + 0.16, axle + 0.06, 0.27, 0.085);
    return { grp, headM, wh, tailM, rim: "monster", rimCol: 0xc4c7cc, open: true, lamp: [wh.f + 0.2, axle + 0.06, 0.27], eye: [1.3, 1.32] };
}

// Blocky tread for monster tyres, staggered in four rows
function monsterTread(r, h) {
    const parts = [];
    for (let i = 0; i < 18; i++) for (let k = 0; k < 4; k++) {
        const a = ((i + (k % 2) / 2) / 18) * Math.PI * 2, outer = k === 0 || k === 3, z = (k - 1.5) * h * 0.52;
        const b = new THREE.BoxGeometry(r * 0.17, r * (outer ? 0.17 : 0.2), h * (outer ? 0.46 : 0.36)), u = b.attributes.uv;
        for (let q = 0; q < u.count; q++) u.setXY(q, 0.012, 0.42);
        parts.push(b.translate(r * 0.915, 0, 0).rotateY(outer ? (k ? -0.22 : 0.22) : 0).translate(outer ? -r * 0.03 : 0, 0, z).rotateZ(a));
    }
    return parts;
}
