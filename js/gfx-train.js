"use strict";
// ── The train: a diesel and five kinds of wagon ────────────────────────
// Everything runs along z with the nose at +z. Each vehicle is one painted
// mesh plus one sheet of lettering; all wheels are a single instanced mesh.
let trainWheels = null;
const TM = {};
const FREIGHT = [["SKID OIL", "#f4efe2"], ["WOBBLE LINES", "#f4efe2"], ["OLDGATE", "#f4efe2"], ["TREACLE & CO", "#f4efe2"], ["MOLE & SONS", "#f4efe2"], ["SSR 4407", "#f6e7b0"], ["SSR", "#f6e7b0"], ["CAP 62 000 KG", "#e9e6da"]];
function trainMaterials() {
    if (TM.paint) return TM;
    // weathering, multiplied over the paint: streaks, soot and road dirt
    const S = 512, c = makeCanvas(S), g = c.getContext("2d"), n = tileNoise(S, 5, 5, 61), f = tileNoise(S, 40, 3, 62), im = g.createImageData(S, S), r = rng(63);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const i = y * S + x, low = smooth(0.62, 1, y / S), d = 0.86 + n[i] * 0.2 - (f[i] > 0.6 ? (f[i] - 0.6) * 0.5 : 0) - low * 0.3;
        im.data.set([255 * d, 250 * d - low * 8, 242 * d - low * 20, 255], i * 4);
    }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 150; i++) {
        const x = r() * S, y = r() * S * 0.6, l = 30 + r() * 190, q = g.createLinearGradient(0, y, 0, y + l);
        q.addColorStop(0, r() < 0.45 ? "rgba(112,58,26,.34)" : "rgba(24,20,17,.28)");
        q.addColorStop(1, "rgba(60,40,28,0)");
        g.fillStyle = q;
        g.fillRect(x, y, 1 + r() * 4, l);
    }
    TM.paint = new THREE.MeshStandardMaterial({ vertexColors: true, map: canvasTex(c, { repeat: true }), roughness: 0.5, metalness: 0.2 });
    TM.metal = new THREE.MeshStandardMaterial({ color: 0x6b6764, roughness: 0.42, metalness: 0.85 });
    TM.glass = new THREE.MeshStandardMaterial({ color: 0x0b1116, roughness: 0.06, metalness: 0.3 });
    const L = makeCanvas(1024), t = L.getContext("2d");
    t.textAlign = "center";
    t.textBaseline = "middle";
    FREIGHT.forEach(([s, col], i) => {
        t.fillStyle = col;
        t.font = '700 104px "Barlow Condensed", "Arial Narrow", sans-serif';
        t.fillText(s, 512, i * 128 + 68, 1000);
    });
    // a little worn
    t.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 2600; i++) t.fillRect(r() * 1024, r() * 1024, 1 + r() * 4, 1 + r() * 3);
    TM.text = new THREE.MeshStandardMaterial({ map: canvasTex(L), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    return TM;
}
function buildTrain(G, m, X, y) {
    const tm = trainMaterials(), r = rng(currentLevel.seed + 3), D = TRAIN.wagon, H = D / 2;
    const col = (g, hex) => {
        g = g.index ? g.toNonIndexed() : g;
        const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
        for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
    };
    const dim = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
    const bx = (w, h, d, x, yy, z, hex) => col(new THREE.BoxGeometry(w, h, d).translate(x, yy, z), hex);
    const rod = (a, b, rad, hex, seg = 6) => col(tubeBetween(a, b, rad, seg), hex);
    const drum = (rad, len, axis, x, yy, z, hex, seg = 18) => {
        const g = new THREE.CylinderGeometry(rad, rad, len, seg);
        if (axis === "x") g.rotateZ(Math.PI / 2);
        if (axis === "z") g.rotateX(Math.PI / 2);
        return col(g.translate(x, yy, z), hex);
    };
    // round-shouldered body between two points along the train
    const hood = (w, y0, y1, z0, z1, rad, hex) => {
        const s = new THREE.Shape(), a = w / 2;
        s.moveTo(-a, y0); s.lineTo(a, y0); s.lineTo(a, y1 - rad);
        s.quadraticCurveTo(a, y1, a - rad, y1); s.lineTo(-a + rad, y1); s.quadraticCurveTo(-a, y1, -a, y1 - rad);
        return col(new THREE.ExtrudeGeometry(s, { depth: z1 - z0, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, z0), hex);
    };
    // lettering for both sides
    const words = (i, w, x, yy, z) => [1, -1].map((s) => {
        const g = new THREE.PlaneGeometry(w, w / 8), uv = g.attributes.uv;
        for (let q = 0; q < uv.count; q++) uv.setY(q, 1 - (i + 1 - uv.getY(q)) / 8);
        return g.rotateY((s * Math.PI) / 2).translate(s * x, yy, z);
    });
    const IRON = 0x232427, RUST = 0x4b3527, ladder = (x, z, y0, y1, hex = 0xb9b4a8) => {
        const g = [-0.13, 0.13].map((d) => rod([x, y0, z + d], [x, y1, z + d], 0.014, hex, 5));
        for (let v = y0 + 0.08; v < y1; v += 0.17) g.push(rod([x, v, z - 0.13], [x, v, z + 0.13], 0.011, hex, 5));
        return g;
    };
    // bogies, brakes, couplers: the same under everything
    const running = () => {
        const g = [];
        for (const e of [-1, 1]) {
            const z = e * (H - 1.5);
            for (const s of [1, -1]) {
                const x = s * 0.72;
                // side frame: arched beam, two axle boxes, springs in the middle
                g.push(bx(0.09, 0.11, 1.5, x, 0.77, z, IRON), bx(0.09, 0.09, 0.62, x, 0.5, z, IRON));
                for (const d of [-0.42, 0.42]) g.push(rod([x, 0.5, z + d * 0.7], [x, 0.76, z + d * 1.25], 0.035, IRON));
                for (const d of [-0.5, 0.5]) g.push(bx(0.14, 0.17, 0.2, x + s * 0.01, 0.6, z + d, 0x33302c), drum(0.06, 0.05, "x", x + s * 0.09, 0.6, z + d, 0x6e675d, 10));
                for (const d of [-0.1, 0, 0.1]) g.push(drum(0.04, 0.2, "y", x, 0.64, z + d, 0x57524a, 8));
            }
            g.push(bx(1.44, 0.14, 0.3, 0, 0.72, z, IRON));
            // coupler, buffer beam, brake hoses
            g.push(bx(0.12, 0.13, 0.5, 0, 0.8, e * (H + 0.02), 0x3a3029), bx(0.24, 0.24, 0.16, 0, 0.8, e * (H + 0.2), 0x4a3c31), bx(1.7, 0.2, 0.08, 0, 0.92, e * (H - 0.26), IRON));
            for (const s of [1, -1]) g.push(rod([s * 0.3, 0.86, e * (H - 0.22)], [s * 0.26, 0.55, e * (H + 0.02)], 0.022, 0x111113), rod([s * 0.26, 0.55, e * (H + 0.02)], [s * 0.2, 0.62, e * (H + 0.24)], 0.022, 0x111113));
        }
        // air tank, brake cylinder and rigging
        g.push(drum(0.15, 0.9, "z", 0.38, 0.72, 0.3, IRON, 12), drum(0.11, 0.42, "z", -0.4, 0.74, -0.35, IRON, 12), rod([-0.4, 0.74, -0.1], [-0.1, 0.72, 1.7], 0.018, RUST), rod([-0.2, 0.72, -0.6], [0.1, 0.72, -1.8], 0.018, RUST));
        return g;
    };
    const frame = (w, hex) => [bx(w, 0.13, D - 0.5, 0, 0.93, 0, hex), bx(0.08, 0.2, D - 0.5, w / 2, 0.93, 0, hex), bx(0.08, 0.2, D - 0.5, -w / 2, 0.93, 0, hex)];

    const loco = () => {
        const RED = 0xb3261c, CREAM = 0xefe6d2, YEL = 0xe0a21a, g = [], glass = [], lit = [], hazardG = [];
        g.push(...frame(1.84, 0x2a2b2e), bx(1.93, 0.07, D - 0.48, 0, 0.99, 0, YEL));
        // fuel tank slung in the middle
        g.push(drum(0.34, 1.7, "z", 0, 0.62, 0, 0x2c2d30, 20), bx(1.2, 0.3, 1.7, 0, 0.7, 0, 0x2c2d30));
        // engine hood, cab, short nose
        g.push(hood(1.34, 1.0, 2.24, -3.55, 1.1, 0.16, RED), bx(1.36, 0.2, 4.6, 0, 1.36, -1.22, CREAM));
        g.push(hood(1.86, 1.0, 2.5, 1.1, 2.55, 0.2, RED), bx(1.88, 0.2, 1.44, 0, 1.36, 1.825, CREAM), hood(1.98, 2.42, 2.55, 1.02, 2.68, 0.1, 0x2c2d30));
        g.push(hood(1.34, 1.0, 1.82, 2.55, 3.5, 0.14, RED), bx(1.36, 0.2, 0.94, 0, 1.36, 3.02, CREAM));
        // cab windows with frames
        for (const s of [1, -1]) {
            for (const z of [1.5, 2.12]) g.push(bx(0.03, 0.5, 0.5, s * 0.935, 2.02, z, 0x151618)), glass.push(new THREE.BoxGeometry(0.03, 0.41, 0.41).translate(s * 0.945, 2.02, z));
            for (const z of [1.09, 2.56]) g.push(bx(0.62, 0.48, 0.03, s * 0.48, 2.08, z, 0x151618)), glass.push(new THREE.BoxGeometry(0.53, 0.39, 0.03).translate(s * 0.48, 2.08, z + (z > 2 ? 0.012 : -0.012)));
            g.push(rod([s * 0.3, 1.92, 2.6], [s * 0.6, 2.2, 2.6], 0.011, 0x111113, 5));
            // grab rails, door seam, step ladders
            g.push(rod([s * 0.96, 1.15, 1.2], [s * 0.96, 1.7, 1.2], 0.014, YEL, 5), rod([s * 0.96, 1.15, 2.46], [s * 0.96, 1.7, 2.46], 0.014, YEL, 5));
            for (const z of [-H + 0.45, H - 0.45]) for (const v of [0.4, 0.62, 0.82]) g.push(bx(0.2, 0.03, 0.42, s * 0.9, v, z, 0x3a3b3e), bx(0.2, 0.012, 0.03, s * 0.9, v + 0.018, z + 0.2, YEL));
            // walkway handrail
            const px = s * 0.9;
            for (let z = -3.5; z <= 0.95; z += 0.74) g.push(rod([px, 1, z], [px, 1.56, z], 0.013, CREAM, 5));
            for (const v of [1.56, 1.3]) g.push(rod([px, v, -3.5], [px, v, 0.94], 0.013, CREAM, 5));
            g.push(rod([px, 1, 2.75], [px, 1.5, 2.75], 0.013, CREAM, 5), rod([px, 1, 3.55], [px, 1.5, 3.55], 0.013, CREAM, 5), rod([px, 1.5, 2.75], [px, 1.5, 3.55], 0.013, CREAM, 5), rod([px, 1.5, 3.55], [s * 0.3, 1.5, 3.62], 0.013, CREAM, 5));
            // engine room doors with louvres, and the big radiator grille
            for (let q = 0; q < 6; q++) {
                const z = -1.9 + q * 0.5;
                g.push(bx(0.02, 0.98, 0.45, s * 0.675, 1.62, z, dim(RED, 0.86)), bx(0.03, 0.07, 0.03, s * 0.69, 1.56, z + 0.18, 0x9a978f));
                for (let v = 0; v < 5; v++) g.push(bx(0.03, 0.018, 0.34, s * 0.688, 1.82 + v * 0.055, z, 0x231110));
            }
            g.push(bx(0.03, 0.78, 1.15, s * 0.675, 1.7, -2.85, 0x101113));
            for (let v = 0; v < 13; v++) g.push(bx(0.05, 0.02, 1.13, s * 0.69, 1.35 + v * 0.058, -2.85, 0x55575b));
            // buffers and ditch lights
            for (const e of [1, -1]) g.push(drum(0.05, 0.3, "z", s * 0.62, 0.92, e * (H - 0.1), 0x55524d, 10), drum(0.14, 0.05, "z", s * 0.62, 0.92, e * (H + 0.07), 0x77736c, 18));
            lit.push(new THREE.SphereGeometry(0.075, 12, 8).scale(1, 1, 0.5).translate(s * 0.55, 1.16, H - 0.17), new THREE.SphereGeometry(0.075, 12, 8).scale(1, 1, 0.5).translate(s * 0.09, 2.36, 2.6));
            g.push(drum(0.1, 0.09, "z", s * 0.55, 1.16, H - 0.24, 0x1b1c1e, 14));
            g.push(bx(0.34, 0.12, 0.05, s * 0.48, 2.39, 2.6, 0x101113));
            // sand fillers and roof horns
            g.push(drum(0.05, 0.03, "y", s * 0.45, 1.83, 3.1, 0x8b887f, 10), rod([s * 0.35, 2.6, 1.7], [s * 0.35, 2.6, 2.05], 0.03, 0xb9a15c, 8), drum(0.055, 0.05, "z", s * 0.35, 2.6, 2.07, 0xb9a15c, 12));
        }
        // roof: fans in their rings, exhaust stack, dynamic brake blister
        for (const z of [-3.05, -2.4]) {
            g.push(drum(0.3, 0.07, "y", 0, 2.27, z, 0x2c2d30, 24), drum(0.25, 0.02, "y", 0, 2.31, z, 0x0c0c0d, 24), drum(0.06, 0.03, "y", 0, 2.32, z, 0x77736c, 10));
            for (let q = 0; q < 4; q++) g.push(col(new THREE.BoxGeometry(0.52, 0.012, 0.03).rotateY((q * Math.PI) / 4).translate(0, 2.322, z), 0x55575b));
        }
        g.push(hood(1.0, 2.2, 2.38, -1.8, -0.6, 0.08, dim(RED, 0.85)), bx(0.26, 0.2, 0.5, 0, 2.34, 0.1, 0x1b1b1c), bx(0.16, 0.02, 0.4, 0, 2.45, 0.1, 0x050505));
        // snow plough with hazard stripes above it
        const p = new THREE.Shape();
        p.moveTo(-0.92, 0.36); p.lineTo(0.92, 0.36); p.lineTo(0.92, 0.78); p.lineTo(-0.92, 0.78); p.closePath();
        const pl = new THREE.ExtrudeGeometry(p, { depth: 0.08, bevelEnabled: false }), pp = pl.attributes.position;
        for (let i = 0; i < pp.count; i++) pp.setZ(i, pp.getZ(i) + (0.78 - pp.getY(i)) * 0.4);
        pl.computeVertexNormals();
        g.push(col(pl.translate(0, 0, H - 0.12), YEL));
        for (const e of [1, -1]) {
            const h = new THREE.PlaneGeometry(1.8, 0.2), uv = h.attributes.uv;
            for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * 0.45, uv.getY(q) * 3);
            hazardG.push(h.rotateY(e > 0 ? 0 : Math.PI).translate(0, 0.94, e * (H - 0.21)));
        }
        return { g, glass, lit, hazardG, text: [...words(5, 1.5, 0.98, 1.36, 1.83), ...words(6, 2.4, 0.69, 1.36, -2.2)] };
    };
    const box = (z0, z1, hex, name) => {
        // corrugated container with posts, castings and door gear
        const g = [], L = z1 - z0, z = (z0 + z1) / 2, post = dim(hex, 0.8), n = Math.floor(L / 0.17);
        g.push(bx(1.68, 1.42, L - 0.06, 0, 1.72, z, hex));
        for (const s of [1, -1]) {
            for (let q = 1; q < n; q++) g.push(bx(0.045, 1.3, 0.085, s * 0.855, 1.72, z0 + (q * L) / n, dim(hex, 0.93)));
            for (const v of [1.02, 2.43]) g.push(bx(0.1, 0.1, L, s * 0.85, v, z, post));
            for (const e of [z0, z1]) {
                g.push(bx(0.12, 1.5, 0.12, s * 0.84, 1.72, e, post));
                for (const v of [0.99, 2.45]) g.push(bx(0.15, 0.11, 0.17, s * 0.84, v, e, 0x6b6862));
            }
            for (const x of [0.2, 0.58]) g.push(rod([s * x, 1.05, z0 - 0.03], [s * x, 2.4, z0 - 0.03], 0.018, 0xb9b4a8, 6), bx(0.16, 0.03, 0.04, s * x, 1.6, z0 - 0.05, 0xb9b4a8));
        }
        for (let q = 1; q < n; q++) g.push(bx(1.6, 0.03, 0.07, 0, 2.435, z0 + (q * L) / n, dim(hex, 0.9)));
        return { g, text: words(name, L * 0.8, 0.905, 1.98, z) };
    };
    const WAGONS = [
        () => { // containers: two short or one long
            const pal = [0x1f5c8c, 0xb5501d, 0x3f7a45, 0x8a2330, 0x2f4858, 0x9a6a1f], pick = () => pal[(r() * 6) | 0], name = () => (r() * 5) | 0;
            const list = r() < 0.4 ? [box(-3.5, 3.5, pick(), name())] : [box(-3.6, -0.1, pick(), name()), box(0.1, 3.6, pick(), name())];
            return { g: [...frame(1.6, 0x53402f), ...list.flatMap((b) => b.g)], text: list.flatMap((b) => b.text) };
        },
        () => { // tank
            const pale = r() < 0.5, hex = pale ? 0xc9ccd0 : 0x25282d, g = frame(1.3, IRON), L = D - 1.3;
            g.push(col(new THREE.CapsuleGeometry(0.78, L - 1.56 + 0.5, 10, 32).rotateX(Math.PI / 2).scale(1, 1, 0.94).translate(0, 1.72, 0), hex));
            for (const z of [-2.35, -1.2, 0, 1.2, 2.35]) g.push(col(new THREE.TorusGeometry(0.785, 0.022, 6, 40).translate(0, 1.72, z), dim(hex, 0.75)));
            for (const z of [-2.3, 2.3]) g.push(bx(1.2, 0.36, 0.34, 0, 1.12, z, IRON));
            // dome, valves, walkway and ladders
            g.push(drum(0.27, 0.16, "y", 0, 2.5, 0, dim(hex, 0.9), 24), drum(0.3, 0.03, "y", 0, 2.575, 0, 0x6b6862, 24), drum(0.05, 0.1, "y", 0.42, 2.45, 0.35, 0xa33a22, 10));
            for (const s of [1, -1]) {
                g.push(bx(0.24, 0.02, 2.6, s * 0.5, 2.41, 0, 0x55575b), ...ladder(s * 0.84, 0, 0.98, 2.4));
                for (let z = -1.3; z <= 1.3; z += 0.65) g.push(rod([s * 0.62, 2.41, z], [s * 0.62, 2.6, z], 0.011, 0xd8b23a, 5));
                g.push(rod([s * 0.62, 2.6, -1.3], [s * 0.62, 2.6, 1.3], 0.011, 0xd8b23a, 5), rod([s * 0.66, 1.25, -3.2], [s * 0.66, 1.25, 3.2], 0.014, 0xd8b23a, 5));
            }
            if (pale) g.push(bx(0.02, 0.09, L - 1, 0.785, 1.62, 0, 0xb3261c), bx(0.02, 0.09, L - 1, -0.785, 1.62, 0, 0xb3261c));
            return { g, text: pale ? [] : [...words(0, 2, 0.8, 1.76, -1.55), ...words(7, 1, 0.8, 1.72, 1.7)] };
        },
        () => { // open wagon, heaped with coal
            const h = [0x6a4a33, 0x555b61, 0x7a2d22][(r() * 3) | 0], g = frame(1.7, IRON);
            for (const s of [1, -1]) {
                g.push(bx(0.07, 1.2, D - 0.9, s * 0.84, 1.6, 0, h), bx(1.72, 1.2, 0.07, 0, 1.6, s * (H - 0.49), h), bx(0.13, 0.08, D - 0.84, s * 0.86, 2.22, 0, dim(h, 0.8)), bx(1.8, 0.08, 0.13, 0, 2.22, s * (H - 0.49), dim(h, 0.8)));
                for (let q = -4; q <= 4; q++) g.push(bx(0.09, 1.2, 0.09, s * 0.91, 1.6, q * 0.8, dim(h, 0.85)));
                for (let q = -2; q <= 2; q++) g.push(bx(0.05, 1.12, 0.09, s * 0.36 * Math.abs(q) * 0.9, 1.6, s * (H - 0.43), dim(h, 0.85)));
                g.push(...ladder(s * 0.96, H - 0.75, 0.95, 2.2));
                for (const z of [-1.2, 1.2]) g.push(bx(0.04, 0.5, 0.9, s * 0.9, 1.25, z, dim(h, 0.7)), drum(0.12, 0.03, "x", s * 0.97, 1.02, z, 0x8b887f, 12));
            }
            const heap = (x, z) => 2.02 + 0.44 * (1 - (x / 0.85) ** 2) * (0.62 + 0.38 * Math.cos(z * 1.9)) * (1 - Math.pow(Math.abs(z) / 3.6, 6));
            const coal = new THREE.PlaneGeometry(1.62, D - 1.05, 12, 44).rotateX(-Math.PI / 2), p = coal.attributes.position;
            for (let i = 0; i < p.count; i++) p.setY(i, heap(p.getX(i), p.getZ(i)) + (r() - 0.5) * 0.09);
            const cg = coal.toNonIndexed();
            cg.computeVertexNormals();
            g.push(col(cg, 0x18171a));
            for (let q = 0; q < 150; q++) {
                const x = (r() - 0.5) * 1.5, z = (r() - 0.5) * (D - 1.2), s = 0.05 + r() * 0.08;
                g.push(col(new THREE.IcosahedronGeometry(s, 0).rotateX(r() * 6).rotateY(r() * 6).translate(x, heap(x, z) + s * 0.3, z), r() < 0.3 ? 0x2c2b30 : 0x141316));
            }
            return { g, text: [...words(6, 1.6, 0.965, 1.86, -1.2), ...words(7, 1.3, 0.965, 1.86, 1.2)] };
        },
        () => { // timber between stakes
            const g = [...frame(1.7, 0x4d3a2c)];
            for (let z = -3.1; z <= 3.2; z += 1.24) for (const s of [1, -1]) g.push(bx(0.07, 1.35, 0.1, s * 0.84, 1.66, z, 0x6b6862));
            for (const c of [-1.78, 1.78]) {
                for (let row = 0; row < 4; row++) for (let q = 0; q < 5 - (row % 2); q++) {
                    const rad = 0.155 + r() * 0.025, x = (q - (4 - (row % 2)) / 2) * 0.34, yy = 1.18 + row * 0.295, len = 3.2 + r() * 0.25, z = c + (r() - 0.5) * 0.12, bark = [0x5a4030, 0x6a4c36, 0x4a3629][(r() * 3) | 0];
                    g.push(drum(rad, len, "z", x, yy, z, bark, 11), drum(rad * 0.9, len + 0.012, "z", x, yy, z, 0xc79a62, 11), drum(rad * 0.35, len + 0.02, "z", x, yy, z, 0xa87644, 8));
                }
                for (const d of [-0.8, 0.8]) g.push(bx(1.62, 0.025, 0.06, 0, 2.27, c + d, 0xd0902a), ...[1, -1].map((s) => bx(0.025, 1.28, 0.06, s * 0.89, 1.64, c + d, 0xd0902a)));
            }
            return { g, text: [] };
        },
        () => { // planked van with sliding doors
            const h = [0x7c3a26, 0x5d6b46, 0x8a6a35][(r() * 3) | 0], g = [...frame(1.7, IRON), hood(1.74, 1.0, 2.5, -H + 0.5, H - 0.5, 0.42, 0x4d4f52), bx(1.76, 1.16, D - 1, 0, 1.58, 0, h)];
            for (const s of [1, -1]) {
                for (let z = -3.4; z <= 3.41; z += 0.17) if (Math.abs(z) > 0.95) g.push(bx(0.02, 1.14, 0.014, s * 0.882, 1.58, z, dim(h, 0.45)));
                for (const z of [-3.48, -2.2, 2.2, 3.48]) g.push(bx(0.05, 1.18, 0.08, s * 0.9, 1.58, z, dim(h, 0.72)));
                for (const a of [-1, 1]) g.push(rod([s * 0.9, 1.06, a * 3.4], [s * 0.9, 2.1, a * 2.28], 0.022, dim(h, 0.72)));
                // door on its rails
                g.push(bx(0.05, 1.12, 1.8, s * 0.91, 1.57, 0, dim(h, 1.15)), bx(0.06, 0.05, 3.7, s * 0.93, 2.15, 0.9, 0x55575b), bx(0.06, 0.05, 3.7, s * 0.93, 1.02, 0.9, 0x55575b), rod([s * 0.96, 1.3, 0.72], [s * 0.96, 1.75, 0.72], 0.018, 0xb9b4a8));
                for (const v of [1.3, 1.86]) g.push(bx(0.03, 0.05, 1.8, s * 0.94, v, 0, dim(h, 0.8)));
                g.push(...ladder(s * 0.92, -3.3, 0.98, 2.1));
            }
            for (let z = -3.2; z <= 3.2; z += 0.8) g.push(hood(1.77, 2.1, 2.52, z, z + 0.05, 0.42, 0x3c3e41));
            return { g, text: [...words(4, 1.15, 0.91, 1.62, 1.58), ...words(6, 1.1, 0.91, 1.86, -1.7)] };
        },
    ];
    const order = [];
    for (let k = 0; k < TRAIN.count; k++) {
        // shuffled hands, so no kind goes missing and none repeats for long
        if (!order.length) order.push(...[0, 1, 2, 3, 4].sort(() => r() - 0.5));
        const v = k ? WAGONS[order.pop()]() : loco(), grp = new THREE.Group();
        const put = (parts, mat, cast = false) => {
            if (!parts || !parts.length) return;
            const q = new THREE.Mesh(THREE.mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p))), mat);
            q.castShadow = cast;
            q.receiveShadow = true;
            grp.add(q);
        };
        put([...running(), ...v.g], tm.paint, true);
        put(v.text, tm.text);
        put(v.glass, tm.glass);
        put(v.lit, m.lamp);
        put(v.hazardG, m.hazard);
        grp.position.set(X, y + 0.02, 0);
        G.add(grp);
        trainCars.push(grp);
    }
    // wheelsets: flanged, dished wheels on an axle, really turning
    const ws = [new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8).rotateZ(Math.PI / 2)];
    for (const s of [1, -1]) {
        ws.push(new THREE.CylinderGeometry(0.262, 0.262, 0.1, 26).rotateZ(Math.PI / 2).translate(s * 0.57, 0, 0), new THREE.CylinderGeometry(0.3, 0.3, 0.025, 26).rotateZ(Math.PI / 2).translate(s * 0.51, 0, 0), new THREE.CylinderGeometry(0.09, 0.09, 0.15, 12).rotateZ(Math.PI / 2).translate(s * 0.58, 0, 0));
        for (let q = 0; q < 5; q++) ws.push(new THREE.BoxGeometry(0.03, 0.4, 0.05).rotateX((q * Math.PI) / 5).translate(s * 0.63, 0, 0));
    }
    trainWheels = new THREE.InstancedMesh(THREE.mergeGeometries(ws.map((g) => g.toNonIndexed())), tm.metal, TRAIN.count * 4);
    trainWheels.frustumCulled = false;
    trainWheels.castShadow = true;
    trainWheels.userData.at = [X, y + 0.62];
    G.add(trainWheels);
}
const wheelM = new THREE.Matrix4(), wheelNone = new THREE.Matrix4().makeScale(0, 0, 0);
function turnTrainWheels() {
    if (!trainWheels) return;
    const [x, y] = trainWheels.userData.at, H = TRAIN.wagon / 2, a = TRAIN.at / 0.262;
    let i = 0;
    for (const g of trainCars) for (const e of [-1, 1]) for (const d of [-0.5, 0.5])
        trainWheels.setMatrixAt(i++, g.visible ? wheelM.makeRotationX(a).setPosition(x, y, g.position.z + e * (H - 1.5) + d) : wheelNone);
    trainWheels.instanceMatrix.needsUpdate = true;
}
