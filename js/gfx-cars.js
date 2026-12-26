"use strict";
// ── Cars ───────────────────────────────────────────────────────────────
// Bodies are lofted from side/plan curves in metres, wheel arches are cut
// per pixel, and windows, shut lines and livery come from a painted atlas.
const M = 1 / 1.42; // metres -> world units
const curve = (pts) => (x) => {
    // monotone-ish Catmull through [x, y] pairs sorted by x
    let i = 0;
    while (i < pts.length - 2 && x > pts[i + 1][0]) i++;
    const a = pts[i], b = pts[i + 1], p = pts[Math.max(0, i - 1)], n = pts[Math.min(pts.length - 1, i + 2)];
    const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1), h = b[0] - a[0];
    const sl = (q, r) => (r[1] - q[1]) / (r[0] - q[0] || 1), s = sl(a, b);
    const lim = (m) => (s === 0 || m * s < 0 ? 0 : Math.sign(s) * Math.min(Math.abs(m), 3 * Math.abs(s)));
    const m0 = lim(i === 0 ? s : (sl(p, a) + s) / 2), m1 = lim(i === pts.length - 2 ? s : (s + sl(b, n)) / 2);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * b[1] + (t3 - t2) * h * m1;
};

// Shapes. x runs tail (-) to nose (+); y up; w = half width.
const BODIES = {
    compact: {
        len: [-1.98, 2.0], bottom: [[-1.98, 0.36], [-1.7, 0.2], [1.65, 0.17], [2.0, 0.22]],
        belt: [[-1.98, 0.9], [-1.5, 0.95], [-0.4, 0.92], [0.75, 0.88], [1.4, 0.82], [2.0, 0.7]],
        top: [[-1.98, 0.97], [-1.86, 1.1], [-1.58, 1.38], [-0.95, 1.45], [-0.1, 1.45], [0.28, 1.37], [1.02, 0.95], [1.5, 0.9], [1.85, 0.82], [2.0, 0.75]],
        width: [[-1.98, 0.83], [-1.8, 0.89], [-1.2, 0.93], [0, 0.89], [1.25, 0.92], [1.7, 0.87], [2.0, 0.76]],
        roofW: [[-1.98, 0.68], [-1.5, 0.61], [-0.6, 0.6], [0.3, 0.61], [1.02, 0.74], [1.5, 0.76], [2.0, 0.66]],
        cabin: [-1.86, 1.02], wheels: { f: 1.22, b: -1.2, r: 0.335, t: 0.8, w: 0.25 }, bulge: 0.12,
        win: { screen: [0.36, 0.97], rear: [-1.8, -1.5], side: [-1.4, 0.72], pillars: [-0.42] },
        doors: [-0.52, 0.62], spoiler: "roof", lights: { y: 0.66, z: 0.56, w: 0.2, h: 0.1 }, tail: { y: 0.82, z: 0.6, w: 0.1, h: 0.17 },
    },
    muscle: {
        len: [-2.32, 2.36], bottom: [[-2.32, 0.4], [-1.95, 0.22], [2.0, 0.18], [2.36, 0.24]],
        belt: [[-2.32, 0.95], [-1.6, 1.0], [-0.7, 0.93], [0.6, 0.91], [1.7, 0.88], [2.36, 0.76]],
        top: [[-2.32, 1.0], [-2.0, 1.05], [-1.55, 1.12], [-0.75, 1.36], [-0.25, 1.4], [0.1, 1.33], [0.72, 1.0], [1.5, 0.98], [2.1, 0.9], [2.36, 0.8]],
        width: [[-2.32, 0.84], [-1.9, 0.95], [-1.35, 1.0], [-0.2, 0.92], [1.4, 0.98], [2.0, 0.92], [2.36, 0.8]],
        roofW: [[-2.32, 0.74], [-1.6, 0.68], [-0.8, 0.58], [0.05, 0.6], [0.72, 0.76], [1.6, 0.8], [2.36, 0.68]],
        cabin: [-1.72, 0.72], wheels: { f: 1.48, b: -1.36, r: 0.365, t: 0.84, w: 0.3 }, bulge: 0.15,
        win: { screen: [0.12, 0.68], rear: [-1.5, -0.85], side: [-1.06, 0.46], pillars: [-0.62] },
        doors: [-0.72, 0.64], spoiler: "duck", scoop: true, lights: { y: 0.66, z: 0.62, w: 0.17, h: 0.1 }, tail: { y: 0.8, z: 0.58, w: 0.24, h: 0.08 }, exhaust: 2,
    },
    // slab-sided wedge with a dark glasshouse, six lamps in a slot and a V in the bonnet
    wedge: {
        len: [-2.06, 2.0], bottom: [[-2.06, 0.26], [-1.8, 0.18], [-1.0, 0.14], [1.7, 0.13], [2.0, 0.15]],
        belt: [[-2.06, 1.07], [-1.5, 1.1], [-0.8, 1.07], [0.7, 0.97], [1.4, 0.87], [2.0, 0.7]],
        // heights of the fold along the flank and of the one above the sill
        fold: [[-2.06, 0.86], [-0.8, 0.84], [0.65, 0.72], [1.4, 0.65], [2.0, 0.56]], sill: 0.25,
        top: [[-2.06, 1.13], [-1.72, 1.19], [-0.95, 1.42], [-0.5, 1.48], [-0.1, 1.46], [0.88, 1.05], [1.4, 0.94], [1.8, 0.82], [2.0, 0.74]],
        width: [[-2.06, 0.88], [-1.7, 0.92], [-0.5, 0.92], [0.8, 0.92], [1.5, 0.92], [1.85, 0.91], [2.0, 0.89]],
        roofW: [[-2.06, 0.8], [-1.6, 0.7], [-0.9, 0.63], [-0.1, 0.63], [0.88, 0.79], [1.5, 0.84], [2.0, 0.82]],
        cabin: [-1.8, 0.92], wheels: { f: 1.3, b: -1.4, r: 0.31, t: 0.79, w: 0.26 }, bulge: 0.04, nose: 0.1, vee: true, plain: true, bumper: 0.5,
        win: { screen: [-0.04, 0.84], rear: [-1.68, -0.95], side: [-1.5, 0.62], pillars: [-0.68] },
        doors: [-0.74, 0.62], spoiler: "blade", lights: { y: 0.6, z: 0.57, w: 0.17, h: 0.06, r: 0.052, pods: [-0.12, 0, 0.12] }, tail: { y: 0.86, z: 0.5, w: 0.1, h: 0.09 }, exhaust: 2,
    },
    // four-door saloon with a chequered flank
    police: {
        len: [-2.2, 2.2], bottom: [[-2.2, 0.36], [-1.85, 0.2], [1.85, 0.17], [2.2, 0.22]],
        belt: [[-2.2, 0.93], [-1.5, 0.98], [-0.6, 0.93], [0.7, 0.9], [1.5, 0.85], [2.2, 0.72]],
        top: [[-2.2, 0.98], [-1.95, 1.04], [-1.5, 1.1], [-0.85, 1.4], [-0.2, 1.47], [0.2, 1.42], [0.95, 1.02], [1.6, 0.95], [2.0, 0.86], [2.2, 0.76]],
        width: [[-2.2, 0.82], [-1.9, 0.91], [-1.3, 0.95], [0, 0.91], [1.35, 0.94], [1.85, 0.89], [2.2, 0.77]],
        roofW: [[-2.2, 0.72], [-1.5, 0.68], [-0.7, 0.6], [0.2, 0.61], [0.95, 0.75], [1.6, 0.78], [2.2, 0.66]],
        cabin: [-1.6, 0.95], wheels: { f: 1.36, b: -1.3, r: 0.345, t: 0.82, w: 0.26 }, bulge: 0.09, police: true,
        win: { screen: [0.28, 0.9], rear: [-1.42, -0.9], side: [-1.15, 0.66], pillars: [-0.32] },
        doors: [-0.4, 0.62], spoiler: "none", lights: { y: 0.66, z: 0.58, w: 0.19, h: 0.1 }, tail: { y: 0.8, z: 0.56, w: 0.22, h: 0.09 }, exhaust: 2,
    },
};
const veeHalf = (x) => lerp(0.13, 0.62, clamp((1.86 - x) / 1.0, 0, 1)); // half width of the V panel
const ATLAS = { side: [0, 0.25], top: [0.5, 0.36], end: [0.86, 0.14] };

// How far the nose and tail bow out, u across and v up
const endBow = (B, u, v) => (B.fold ? (1 - Math.pow(Math.min(1, Math.abs(u)), 4.5)) * (1 - Math.pow(Math.abs(v * 2 - 0.9), 4) * 0.4) : (1 - Math.pow(Math.min(1, Math.abs(u)), 2.6)) * (1 - Math.pow(Math.abs(v * 2 - 0.85), 3) * 0.55));

function loftCar(B) {
    const f = {};
    for (const k of ["bottom", "belt", "top", "width", "roofW"]) f[k] = curve(B[k]);
    if (B.fold) f.fold = curve(B.fold);
    const [x0, x1] = B.len, L = x1 - x0, NX = 132, bands = [{ p: [], u: [] }];
    let soup = bands[0];
    const section = (x) => {
        const yb = f.bottom(x), ys = f.belt(x), yt = f.top(x), w = f.width(x), inCab = smooth(B.cabin[0] - 0.05, B.cabin[0] + 0.3, x) * (1 - smooth(B.cabin[1] - 0.22, B.cabin[1] + 0.05, x));
        const rw = Math.min(f.roofW(x), w * 0.93), wh = B.wheels;
        const flare = B.bulge * Math.max(Math.exp(-Math.pow((x - wh.f) / 0.52, 2)), Math.exp(-Math.pow((x - wh.b) / 0.55, 2))) * 0.8;
        const pts = [];
        const side = 16, house = 12, top = 12;
        // folded flank as [row, height, inset]: sill ledge, hollow door, hard crease, upper panel leaning in
        const lowY = B.fold && Math.max(B.sill, yb + 0.03), midY = B.fold && clamp(f.fold(x), lowY + 0.08, ys - 0.12);
        const knots = B.fold && [[0, yb, 0.075], [3, lowY, 0.004], [4, lowY + 0.03, 0.03], [10, midY, 0], [11, midY + 0.045, 0.028], [16, ys, 0.055]];
        for (let i = 0; i <= side; i++) {
            if (knots) {
                const k = knots.findIndex((q) => q[0] >= Math.max(1, i)), a = knots[k - 1], b = knots[k], t = (i - a[0]) / (b[0] - a[0]), y = lerp(a[1], b[1], t);
                pts.push([y, w - lerp(a[2], b[2], t) + flare * Math.exp(-Math.pow((y - wh.r * 1.35) / 0.3, 2))]);
                continue;
            }
            const t = i / side, y = lerp(yb, ys, t);
            // tuck under, fullest just above the axle, tumble in at the belt; a crease along the flank
            let z = w * (1 - 0.1 * Math.pow(1 - t, 3) - 0.045 * Math.pow(t, 5)) - 0.012 * Math.exp(-Math.pow((t - 0.62) / 0.07, 2));
            z += flare * Math.exp(-Math.pow((y - wh.r * 1.35) / 0.3, 2));
            pts.push([y, z]);
        }
        const zs = pts[side][1], crown = lerp(0.03, 0.06, inCab), yr = Math.max(ys + 0.004, yt - crown);
        for (let i = 1; i <= house; i++) {
            const t = i / house, e = lerp(Math.sin((t * Math.PI) / 2), t, inCab);
            pts.push([lerp(ys, yr, lerp(e, t, inCab)), lerp(zs, rw, t) + inCab * Math.sin(t * Math.PI) * 0.02]);
        }
        for (let i = 1; i <= top; i++) {
            // mesh rows follow the V, so its edges stay clean
            const vz = B.vee && Math.min(veeHalf(x), rw * 0.8);
            const z = !B.vee ? rw * (1 - i / top) : i <= 5 ? lerp(rw, vz + 0.02, i / 5) : lerp(vz - 0.02, 0, (i - 6) / (top - 6));
            const vee = B.vee ? 0.024 * (i > 5 ? 1 : 0) * smooth(1.92, 1.8, x) * smooth(0.84, 0.95, x) : 0;
            pts.push([yr + (yt - yr) * (1 - Math.pow(z / rw, 2)) + vee, z]);
        }
        // round the corners a touch
        for (let k = 0; k < (B.fold ? 1 : 3); k++)
            for (let i = B.fold ? side + 1 : side - 1; i < pts.length - 1; i++) {
                const a = pts[i - 1], b = pts[i], c = pts[i + 1];
                b[0] = b[0] * 0.5 + (a[0] + c[0]) * 0.25;
                b[1] = b[1] * 0.5 + (a[1] + c[1]) * 0.25;
            }
        return pts;
    };
    const SIDE_END = 16 + 11;
    const uvSide = (x, y, s) => [(x - x0) / L, 1 - (ATLAS.side[0] + (s > 0 ? 0 : 0.25) + 0.25 * (1 - clamp(y / 1.6, 0, 1)))];
    const uvTop = (x, z) => [(x - x0) / L, 1 - (ATLAS.top[0] + ATLAS.top[1] * (z / 2.2 + 0.5))];
    const uvEnd = (y, z, front) => [(front ? 0 : 0.5) + 0.5 * (z / 2.2 + 0.5), 1 - (ATLAS.end[0] + ATLAS.end[1] * (1 - clamp(y / 1.6, 0, 1)))];
    const quad = (a, b, c, d, uv, flip) => {
        for (const v of flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]) {
            soup.p.push(v[0], v[1], v[2]);
            soup.u.push(...uv(v));
        }
    };
    const xs = [];
    for (let i = 0; i <= NX; i++) {
        const t = i / NX;
        xs.push(x0 + L * (t + 0.02 * Math.sin(t * Math.PI * 2) * -1));
    }
    const secs = xs.map(section);
    // each panel between two folds is shaded on its own, which keeps the folds sharp
    const newBand = () => B.fold && bands.push((soup = { p: [], u: [] }));
    for (let j = 0; j < secs[0].length - 1; j++) {
        if ([3, 4, 10, 11, 16].includes(j)) newBand();
        for (let i = 0; i < NX; i++)
            for (const s of [1, -1]) {
                const a = secs[i][j], b = secs[i + 1][j], c = secs[i][j + 1], d = secs[i + 1][j + 1];
                const P = (x, q) => [x, q[0], q[1] * s];
                quad(P(xs[i], a), P(xs[i + 1], b), P(xs[i], c), P(xs[i + 1], d), j < SIDE_END ? (v) => uvSide(v[0], v[1], s) : (v) => uvTop(v[0], v[2]), s < 0);
            }
    }
    // rounded nose and tail
    for (const front of [true, false]) {
        newBand();
        const sec = secs[front ? NX : 0], x = front ? x1 : x0, dir = front ? 1 : -1, bul = front ? B.nose || 0.17 : 0.09, K = B.fold ? 36 : 14;
        const y0 = sec[0][0], y1 = sec[sec.length - 1][0];
        const P = (j, k) => {
            const u = (k / K) * 2 - 1, y = sec[j][0], v = (y - y0) / (y1 - y0);
            return [x + dir * bul * endBow(B, u, v), y, sec[j][1] * u];
        };
        for (let j = 0; j < sec.length - 1; j++)
            for (let k = 0; k < K; k++) quad(P(j, k), P(j, k + 1), P(j + 1, k), P(j + 1, k + 1), (v) => uvEnd(v[1], v[2], front), front);
    }
    const n = THREE.mergeGeometries(bands.map((q) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(q.p, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(q.u, 2));
        return THREE.toCreasedNormals(g, 0.75);
    }));
    n.userData = { f, section };
    return n;
}

// ── Livery atlas ───────────────────────────────────────────────────────
// mat canvas: G = roughness, B = metalness, R = clearcoat
function paintLivery(B, f, colors, num, seed) {
    const S = 2048, col = makeCanvas(S), mat = makeCanvas(S), c = col.getContext("2d"), m = mat.getContext("2d");
    const r = rng(seed + 3), [x0, x1] = B.len, L = x1 - x0, PX = S / L;
    const plain = B.plain, cop = B.police, style = plain || cop ? -1 : seed % 4, white = "#e9e9e6", dark = "#101114", accent = [white, "#15161a", white, "#e8b21c"][style] || white, roofCol = "#24262a";
    c.fillStyle = colors.top;
    c.fillRect(0, 0, S, S);
    m.fillStyle = "rgb(255,78,96)";
    m.fillRect(0, 0, S, S);
    const both = (fn, mc) => {
        fn(c, false);
        m.save();
        m.fillStyle = m.strokeStyle = mc;
        fn(m, true);
        m.restore();
    };
    const GLASS = "rgb(255,14,0)", MATTE = "rgb(0,150,0)", PAINT = "rgb(255,84,50)", CHROME = "rgb(0,46,255)";
    const font = (px, it = true) => `${it ? "italic " : ""}700 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    // ── sides
    const H = S * 0.25;
    for (const s of [0, 1]) {
        for (const g of [c, m]) {
            g.save();
            g.beginPath();
            g.rect(0, s * H, S, H);
            g.clip();
            g.translate(-x0 * PX, s * H + H);
            g.scale(PX, -H / 1.6);
        }
        const path = (g, pts) => {
            g.beginPath();
            pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
            g.closePath();
        };
        const fillCol = (g, isM, k) => { if (!isM) g.fillStyle = k; };
        // livery
        if (style === 0) both((g, M2) => { fillCol(g, M2, accent); path(g, [[x0 - 0.2, 0.36], [x1 + 0.2, 0.36], [x1 + 0.2, 0.44], [0.4, 0.5], [x0 - 0.2, 0.66]]); g.fill(); }, PAINT);
        if (style === 1) both((g, M2) => { fillCol(g, M2, accent); path(g, [[x0 - 0.2, 0], [0.1, 0], [-0.9, 1.6], [x0 - 0.2, 1.6]]); g.fill(); fillCol(g, M2, "#d8d8d2"); path(g, [[0.14, 0], [0.24, 0], [-0.76, 1.6], [-0.86, 1.6]]); g.fill(); }, PAINT);
        if (style === 2) both((g, M2) => { for (let k = 0; k < 3; k++) { fillCol(g, M2, k === 1 ? dark : accent); path(g, [[-0.4 - k * 0.32, 0], [-0.18 - k * 0.32, 0], [0.42 - k * 0.32, 1.0], [0.2 - k * 0.32, 1.0]]); g.fill(); } }, PAINT);
        if (style === 3) both((g, M2) => { fillCol(g, M2, accent); g.fillRect(x0 - 0.2, 0, L + 0.4, 0.4); fillCol(g, M2, dark); g.fillRect(x0 - 0.2, 0.4, L + 0.4, 0.035); }, PAINT);
        if (cop) both((g, M2) => {
            for (let i = 0; i < 13; i++) for (let k = 0; k < 2; k++) {
                fillCol(g, M2, (i + k) % 2 ? "#f2e01c" : "#1243b0");
                g.fillRect(x0 + (i * L) / 13, 0.52 + k * 0.17, L / 13 + 0.003, 0.172);
            }
            fillCol(g, M2, colors.top);
            g.fillRect(B.doors[0] + 0.03, 0.5, B.doors[1] - B.doors[0] - 0.05, 0.38);
        }, PAINT);
        // lower sill
        both((g, M2) => { fillCol(g, M2, "#17181b"); g.fillRect(x0, 0, L, plain ? 0.18 : 0.245); }, MATTE);
        // windows
        const W = B.win, belt = (x) => f.belt(x) + 0.035, roof = (x) => f.top(x) - 0.085;
        const glassPoly = (a, b, inset) => {
            const up = [], dn = [];
            for (let i = 0; i <= 24; i++) {
                const x = lerp(a, b, i / 24), y0 = belt(x) + inset, y1 = Math.max(y0, roof(x) - inset);
                dn.push([x, y0]);
                up.push([x, y1]);
            }
            return dn.concat(up.reverse());
        };
        if (plain) both((g, M2) => { fillCol(g, M2, roofCol); path(g, [...Array(25)].map((_, i) => lerp(W.rear[0], W.screen[1], i / 24)).map((x) => [x, f.belt(x) + 0.012]).concat([[W.screen[1], 1.6], [W.rear[0], 1.6]])); g.fill(); }, PAINT);
        both((g, M2) => { fillCol(g, M2, "#0a0b0d"); path(g, glassPoly(W.side[0] - 0.07, W.side[1] + 0.12, -0.018)); g.fill(); }, MATTE);
        const cuts = [W.side[0], ...W.pillars, W.side[1]];
        for (let i = 0; i < cuts.length - 1; i++) both((g, M2) => { fillCol(g, M2, "#0b1013"); path(g, glassPoly(cuts[i] + 0.03, cuts[i + 1] - 0.03, 0.016)); g.fill(); }, GLASS);
        // shut lines
        const lineTo = (pts, w = 0.012, k = "rgba(5,5,7,.85)") => both((g, M2) => { if (!M2) g.strokeStyle = k; g.lineWidth = w; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }, "rgb(0,200,0)");
        const [d0, d1] = B.doors;
        lineTo([[d0 - 0.03, belt(d0)], [d0, 0.62], [d0 + 0.07, 0.29], [d1 - 0.04, 0.29], [d1, 0.55], [d1 - 0.02, belt(d1)]]);
        lineTo([[d0 - 0.03 + 0.012, belt(d0)], [d0 + 0.012, 0.62], [d0 + 0.082, 0.302]], 0.006, "rgba(255,255,255,.22)");
        if (plain) {
            // clamshell bonnet edge, the gap above the bumpers and a round lock
            lineTo([[d1 + 0.05, belt(d1) - 0.05], [1.4, f.belt(1.4) - 0.05], [x1, f.belt(x1) - 0.02]], 0.01);
            both((g, M2) => { fillCol(g, M2, "#050506"); g.fillRect(B.wheels.f + 0.2, B.bumper - 0.02, 1, 0.05); g.fillRect(x0 - 0.1, B.bumper - 0.02, B.wheels.b - x0 - 0.1, 0.05); }, MATTE);
            both((g, M2) => { fillCol(g, M2, "#0c0c0e"); g.beginPath(); g.arc(d0 + 0.1, f.belt(d0) - 0.1, 0.028, 0, 7); g.fill(); }, "rgb(255,60,120)");
        } else {
        lineTo([[d1 + 0.02, belt(d1) - 0.01], [B.wheels.f + 0.2, f.belt(B.wheels.f) - 0.012], [x1 - 0.35, f.belt(x1 - 0.35) - 0.02]], 0.009);
        lineTo([[x1 - 0.36, 0.25], [x1 - 0.4, 0.62], [x1 - 0.3, f.belt(x1 - 0.3)]], 0.009);
        lineTo([[x0 + 0.34, 0.25], [x0 + 0.42, 0.6], [x0 + 0.24, f.belt(x0 + 0.24)]], 0.009);
        // handle, fuel cap, side marker
        both((g, M2) => { fillCol(g, M2, "#1a1b1e"); g.beginPath(); g.roundRect(d0 + 0.08, f.belt(d0) - 0.13, 0.2, 0.035, 0.015); g.fill(); }, "rgb(255,60,120)");
        both((g, M2) => { if (!M2) g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 0.008; g.beginPath(); g.arc(B.wheels.b + 0.1, f.belt(B.wheels.b) - 0.13, 0.065, 0, 7); g.stroke(); }, MATTE);
        both((g, M2) => { fillCol(g, M2, "#c85a10"); g.fillRect(B.wheels.f + 0.44, 0.56, 0.1, 0.03); }, GLASS);
        }
        // contact shading around the arches and sill
        for (const wx of [B.wheels.f, B.wheels.b]) {
            const gr = c.createRadialGradient(wx, B.wheels.r, B.wheels.r * 1.1, wx, B.wheels.r, B.wheels.r * 1.55);
            gr.addColorStop(0, "rgba(0,0,0,.4)");
            gr.addColorStop(1, "rgba(0,0,0,0)");
            c.fillStyle = gr;
            c.fillRect(wx - 0.7, 0, 1.4, 1.2);
        }
        // road grime
        const gd = c.createLinearGradient(0, 0.2, 0, 0.62);
        gd.addColorStop(0, "rgba(84,70,52,.5)");
        gd.addColorStop(1, "rgba(84,70,52,0)");
        c.fillStyle = gd;
        c.fillRect(x0, 0, L, 0.62);
        // text runs forward on the right flank and is mirrored on the left
        const text = (t, x, y, px, k, box) => both((g, M2) => {
            g.save();
            g.translate(x, y);
            g.scale(s === 0 ? 1 / PX : -1 / PX, -1.6 / H);
            const q = g.getTransform();
            g.font = font(px);
            g.textAlign = "center";
            g.textBaseline = "middle";
            if (box) { fillCol(g, M2, box); g.beginPath(); g.roundRect(-px * 0.62, -px * 0.56, px * 1.24, px * 1.06, px * 0.14); g.fill(); }
            fillCol(g, M2, k);
            g.fillText(t, 0, 0);
            g.restore();
        }, "rgb(255,70,0)");
        const cy = 0.63;
        if (cop) text("POLICE", (d0 + d1) / 2 + 0.01, 0.69, 150, "#1243b0");
        if (!plain && !cop) text(String(num ?? "00"), (d0 + d1) / 2 + 0.02, cy, 190, "#111", "#f1f1ee");
        if (!plain && !cop) text("TREACLE", B.wheels.f - 0.62 < d1 ? x1 - 0.62 : B.wheels.f - 0.62, 0.33, 40, accent);
        c.restore();
        m.restore();
    }
    // ── top view
    const Ty = S * ATLAS.top[0], TH = S * ATLAS.top[1];
    for (const g of [c, m]) {
        g.save();
        g.beginPath();
        g.rect(0, Ty, S, TH);
        g.clip();
        g.translate(-x0 * PX, Ty + TH / 2);
        g.scale(PX, TH / 2.2);
    }
    const stripe = (z0, z1, k) => both((g, M2) => { if (!M2) g.fillStyle = k; g.fillRect(x0 - 0.1, z0, L + 0.2, z1 - z0); }, PAINT);
    if (style === 0) { stripe(-0.3, -0.05, accent); stripe(0.05, 0.3, accent); }
    if (style === 1) both((g, M2) => { if (!M2) g.fillStyle = accent; g.fillRect(x0 - 0.1, -1.1, -0.55 - x0, 2.2); }, PAINT);
    if (style === 2) { stripe(-0.09, 0.09, dark); stripe(-0.16, -0.12, accent); stripe(0.12, 0.16, accent); }
    if (style === 3) { stripe(-0.95, -0.5, accent); stripe(0.5, 0.95, accent); }
    const W = B.win;
    const trap = (g, a, b, wa, wb, rad) => {
        g.beginPath();
        g.moveTo(a, -wa);
        g.quadraticCurveTo((a + b) / 2, -(wa + wb) / 2 - 0.015, b, -wb);
        g.quadraticCurveTo(b + rad, 0, b, wb);
        g.quadraticCurveTo((a + b) / 2, (wa + wb) / 2 + 0.015, a, wa);
        g.quadraticCurveTo(a + rad, 0, a, -wa);
        g.closePath();
    };
    if (plain) both((g, M2) => { if (!M2) g.fillStyle = roofCol; g.fillRect(W.rear[0] + 0.2, -1.1, W.screen[0] + 0.25 - W.rear[0], 2.2); trap(g, W.screen[0], W.screen[1] + 0.05, f.roofW(W.screen[0]) + 0.3, f.roofW(W.screen[1]) + 0.04, 0.07); g.fill(); }, PAINT);
    for (const [a, b, rad] of [[...W.screen, 0.07], [...W.rear, -0.05]]) {
        both((g, M2) => { if (!M2) g.fillStyle = "#08090a"; trap(g, a - 0.04, b + 0.05, f.roofW(a) + 0.03, f.roofW(b) + 0.03, rad); g.fill(); }, MATTE);
        both((g, M2) => { if (!M2) g.fillStyle = "#0b1115"; trap(g, a, b, f.roofW(a) - 0.05, f.roofW(b) - 0.05, rad); g.fill(); }, GLASS);
    }
    // wipers and sun strip
    both((g, M2) => { if (!M2) g.strokeStyle = "#050505"; g.lineWidth = 0.014; for (const z of [-0.12, 0.32]) { g.beginPath(); g.moveTo(W.screen[1] + 0.02, z); g.lineTo(W.screen[1] - 0.16, z - 0.42); g.stroke(); } }, MATTE);
    if (!plain) both((g, M2) => { if (!M2) g.fillStyle = style === 1 ? "#d8d8d2" : dark; g.fillRect(W.screen[0] - 0.01, -0.62, 0.13, 1.24); }, PAINT);
    // bonnet and boot shuts, vents
    const sh = (pts, w = 0.011) => both((g, M2) => { if (!M2) g.strokeStyle = "rgba(5,5,7,.85)"; g.lineWidth = w; g.lineJoin = "round"; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); }, "rgb(0,200,0)");
    const hx = x1 - 0.24;
    if (plain) {
        // the V, running into a little shield over the grille
        for (const q of [-1, 1]) sh([[0.95, q * veeHalf(0.95)], [1.86, q * 0.13], [1.93, q * 0.09], [1.97, 0]], 0.012);
    } else sh([[W.screen[1] + 0.07, -0.76], [hx - 0.1, -0.7], [hx, -0.45], [hx + 0.05, 0], [hx, 0.45], [hx - 0.1, 0.7], [W.screen[1] + 0.07, 0.76]]);
    if (B.spoiler === "duck") sh([[W.rear[0] - 0.05, -0.68], [x0 + 0.12, -0.7], [x0 + 0.12, 0.7], [W.rear[0] - 0.05, 0.68]]);
    if (!plain && !cop) both((g, M2) => { if (!M2) g.fillStyle = "#08080a"; for (const z of [-1, 1]) for (let k = 0; k < 4; k++) g.fillRect(W.screen[1] + 0.42 + k * 0.075, z * 0.42 - 0.12, 0.035, 0.24); }, MATTE);
    // bonnet pins
    if (!plain) both((g, M2) => { if (!M2) g.fillStyle = "#c9ccd0"; for (const z of [-0.5, 0.5]) { g.beginPath(); g.arc(hx - 0.14, z, 0.028, 0, 7); g.fill(); } }, CHROME);
    const ttext = (t, x, z, px, k, box, rot = Math.PI / 2) => both((g, M2) => {
        g.save();
        g.translate(x, z);
        g.scale(1 / PX, 2.2 / TH);
        g.rotate(rot);
        g.font = font(px);
        g.textAlign = "center";
        g.textBaseline = "middle";
        if (box) { if (!M2) g.fillStyle = box; g.beginPath(); g.arc(0, -px * 0.02, px * 0.62, 0, 7); g.fill(); }
        if (!M2) g.fillStyle = k;
        g.fillText(t, 0, 0);
        g.restore();
    }, "rgb(255,70,0)");
    if (cop) ttext("POLICE", W.screen[1] + 0.5, 0, 200, "#1243b0", null, -Math.PI / 2);
    if (!plain && !cop) ttext(String(num ?? "00"), (W.screen[0] + W.rear[1]) / 2, 0, 270, "#111", "#f1f1ee");
    if (!plain) ttext(cop ? "POLICE" : "SKIDDERS", W.screen[0] + 0.055, 0, 44, style === 1 ? "#111" : "#fff", null, cop ? -Math.PI / 2 : Math.PI / 2);
    c.restore();
    m.restore();
    // ── nose and tail
    const Ey = S * ATLAS.end[0], EH = S * ATLAS.end[1];
    for (const front of [true, false]) {
        const ox = front ? 0 : S / 2;
        for (const g of [c, m]) {
            g.save();
            g.beginPath();
            g.rect(ox, Ey, S / 2, EH);
            g.clip();
            g.translate(ox + S / 4, Ey + EH);
            g.scale(S / 2 / 2.2, -EH / 1.6);
        }
        const rr = (x, y, w, h, q, k, mc) => both((g, M2) => { if (!M2) g.fillStyle = k; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, q); g.fill(); }, mc);
        if (front && plain) {
            rr(0, B.lights.y, 1.62, 0.13, 0.03, "#060607", MATTE);
            for (let i = 0; i < 5; i++) rr(0, B.lights.y - 0.04 + i * 0.02, 0.74, 0.005, 0, "#2b2d31", CHROME);
            for (const z of [-1, 1]) {
                rr(z * 0.765, B.lights.y, 0.075, 0.1, 0.015, "#e8590c", GLASS);
                rr(z * 0.47, 0.27, 0.09, 0.1, 0.025, "#050506", MATTE);
            }
            rr(0, 0.27, 0.68, 0.11, 0.03, "#050506", MATTE);
            rr(0, 0.35, 2.2, 0.012, 0, "#120304", MATTE);
        } else if (front) {
            rr(0, 0.6, B.lights.z * 2 - 0.36, 0.15, 0.04, "#060607", MATTE);
            rr(0, 0.36, 1.1, 0.17, 0.05, "#060607", MATTE);
            for (let i = 0; i < 5; i++) rr(0, 0.55 + i * 0.025, B.lights.z * 2 - 0.4, 0.006, 0, "#34363a", CHROME);
            for (const z of [-1, 1]) {
                rr(z * B.lights.z, B.lights.y, B.lights.w * 2 + 0.05, B.lights.h * 2 + 0.05, 0.08, "#050506", MATTE);
                rr(z * 0.64, 0.34, 0.2, 0.13, 0.03, "#08080a", MATTE);
            }
        } else {
            rr(0, B.tail.y, B.spoiler === "duck" ? 1.72 : 1.62, 0.23, 0.05, "#0a0a0c", "rgb(255,40,0)");
            rr(0, 0.34, 1.35, 0.2, 0.05, "#0b0b0d", MATTE);
            rr(0, plain ? 0.63 : 0.6, 0.52, 0.12, 0.015, "#e8e6da", PAINT);
        }
        if (plain) rr(0, B.bumper + 0.005, 2.2, 0.05, 0, "#050506", MATTE);
        rr(0, plain ? 0.15 : 0.2, 2.2, 0.09, 0, "#101013", MATTE);
        c.restore();
        m.restore();
    }
    const tc = canvasTex(col), tm = canvasTex(mat, { srgb: false });
    return { map: tc, mr: tm };
}

// ── Shared car materials ───────────────────────────────────────────────
const CM = {};
function carMaterials() {
    if (CM.black) return CM;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    CM.black = std({ color: 0x0b0b0d, roughness: 0.62 });
    CM.carbon = std({ color: 0x141518, roughness: 0.32, metalness: 0.2 });
    CM.under = std({ color: 0x050505, roughness: 0.95, side: THREE.DoubleSide });
    CM.chrome = std({ color: 0xd4d6da, roughness: 0.16, metalness: 1 });
    CM.steel = std({ color: 0x8b8d92, roughness: 0.36, metalness: 1 });
    CM.disc = std({ color: 0x9a9a9c, roughness: 0.3, metalness: 1 });
    CM.lens = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.06, metalness: 0.2, emissive: 0xfff0d0, emissiveIntensity: 0.6 });
    CM.glass = std({ color: 0x0a0f12, roughness: 0.05, metalness: 0 });
    // tyre: tread grooves and sidewall lettering
    const S = 512, cv = makeCanvas(S, 256), g = cv.getContext("2d");
    g.fillStyle = "#17171a";
    g.fillRect(0, 0, S, 256);
    g.fillStyle = "#08080a";
    for (let i = 0; i < 64; i++) {
        g.save();
        g.translate(i * 8, 0);
        g.fillRect(0, 98, 2.4, 22);
        g.fillRect(4, 136, 2.4, 22);
        g.restore();
    }
    for (const y of [94, 126, 160]) g.fillRect(0, y, S, 4);
    g.fillStyle = "#c9c6b8";
    g.font = '700 26px "Barlow Condensed", sans-serif';
    for (let i = 0; i < 3; i++) for (const [y, fl] of [[56, 1], [200, -1]]) {
        g.save();
        g.translate(i * 171 + 40, y);
        g.scale(fl, fl);
        g.textAlign = fl > 0 ? "left" : "right";
        g.fillText("TREACLE", 0, 9);
        g.restore();
    }
    CM.tyre = std({ map: canvasTex(cv, { repeat: true }), roughness: 0.88, shadowSide: THREE.DoubleSide });
    return CM;
}
function mergeParts(parts) {
    return THREE.mergeGeometries(parts.map((g) => {
        const n = g.index ? g.toNonIndexed() : g;
        for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
        return n;
    }));
}
const wheelCache = new Map();
function makeWheel(r, w, style, rimColor) {
    const cm = carMaterials(), key = [r, w, style].join();
    if (!wheelCache.has(key)) {
        const rr = r * (style === "slick" ? 0.6 : style === "monster" ? 0.5 : 0.69), h = w / 2;
        // tyre profile, u around, v across
        const prof = [[rr * 0.98, -h * 0.86], [rr * 1.06, -h * 0.98], [r * 0.9, -h * 1.02], [r * 0.975, -h * 0.9], [r, -h * 0.66], [r, 0], [r, h * 0.66], [r * 0.975, h * 0.9], [r * 0.9, h * 1.02], [rr * 1.06, h * 0.98], [rr * 0.98, h * 0.86]];
        const knobs = style === "monster", carcass = knobs ? prof.map(([a, b]) => [Math.min(a, r * 0.89), b]) : prof;
        let tyre = new THREE.LatheGeometry(carcass.map((p) => new THREE.Vector2(p[0], p[1])), 44).rotateX(Math.PI / 2);
        if (knobs) tyre = mergeParts([tyre, ...monsterTread(r, h)]);
        const parts = [];
        // barrel + lip
        parts.push(new THREE.LatheGeometry([[rr * 0.99, h * 0.92], [rr * 0.93, h * 0.96], [rr * 0.9, h * 0.8], [rr * 0.86, -h * 0.4], [rr * 0.9, -h * 0.9]].map((p) => new THREE.Vector2(...p)), 40).rotateX(Math.PI / 2));
        const spokes = style === "mesh" ? 10 : style === "slick" ? 7 : 5;
        for (let i = 0; i < spokes; i++) {
            const a = (i / spokes) * Math.PI * 2, wd = style === "mesh" ? 0.11 : style === "slick" ? 0.14 : 0.27;
            const s = new THREE.BoxGeometry(rr * 0.84, rr * wd, h * 0.24, 3, 1, 1), p = s.attributes.position;
            for (let k = 0; k < p.count; k++) {
                const t = p.getX(k) / (rr * 0.84) + 0.5;
                p.setY(k, p.getY(k) * (style === "muscle" ? 1.15 - t * 0.35 : 0.75 + t * 0.35));
                p.setZ(k, p.getZ(k) + h * (0.52 + 0.26 * t * t));
            }
            s.translate(rr * 0.48, 0, 0).rotateZ(a);
            s.computeVertexNormals();
            parts.push(s);
        }
        parts.push(new THREE.CylinderGeometry(rr * 0.2, rr * 0.24, h * 0.36, 20).rotateX(Math.PI / 2).translate(0, 0, h * 0.62));
        const rim = mergeParts(parts);
        const disc = mergeParts([new THREE.CylinderGeometry(rr * 0.74, rr * 0.74, 0.02, 32).rotateX(Math.PI / 2).translate(0, 0, h * 0.18)]);
        const cal = new THREE.BoxGeometry(rr * 0.26, rr * 0.6, h * 0.42).translate(-rr * 0.6, 0, h * 0.2);
        for (const g of [tyre, rim, disc, cal]) g.userData.keep = true;
        wheelCache.set(key, { tyre, rim, disc, cal });
    }
    const g = wheelCache.get(key), grp = new THREE.Group(), spin = new THREE.Group();
    const rimM = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.28, metalness: 0.85 });
    for (const [geo, mat] of [[g.tyre, cm.tyre], [g.rim, rimM], [g.disc, cm.disc]]) {
        const me = new THREE.Mesh(geo, mat);
        me.castShadow = geo === g.tyre;
        me.receiveShadow = true;
        spin.add(me);
    }
    const back = new THREE.Mesh(new THREE.CircleGeometry(r * 0.69, 32).translate(0, 0, -w * 0.05), cm.under);
    back.castShadow = true; // fills the hole in the tyre's shadow
    grp.add(spin, new THREE.Mesh(g.cal, cm.caliper || (cm.caliper = new THREE.MeshStandardMaterial({ color: 0xa31515, roughness: 0.4 }))), back);
    grp.userData.spin = spin;
    return grp;
}
function paintMaterial(tex, arches, zmin) {
    const m = new THREE.MeshPhysicalMaterial({ map: tex.map, roughnessMap: tex.mr, metalnessMap: tex.mr, clearcoatMap: tex.mr, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, color: 0xb0b0b0 });
    // the shell has no underside: with back faces only, sun leaks through the floor into the shadow
    m.shadowSide = THREE.DoubleSide;
    if (arches) {
        m.onBeforeCompile = (sh) => {
            sh.uniforms.uArch = { value: arches };
            sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vL;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvL = position;");
            sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vL; uniform vec4 uArch;")
                .replace("#include <clipping_planes_fragment>", `if (abs(vL.z) > ${zmin.toFixed(3)} && (length(vL.xy-uArch.xz) < uArch.w || length(vL.xy-uArch.yz) < uArch.w)) discard;`);
        };
        m.customProgramCacheKey = () => "arch" + zmin.toFixed(3);
        const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        m.userData.depth = d;
    }
    return m;
}
const mesh = (geo, mat, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
};
const box = (w, h, d, x, y, z, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z);
const tubeBetween = (a, b, r, seg = 8) => {
    const A = new V3(...a), B2 = new V3(...b), d = B2.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()));
    return g.translate((A.x + B2.x) / 2, (A.y + B2.y) / 2, (A.z + B2.z) / 2);
};
// Curved aerofoil spanning z
function wingGeo(chord, span, x, y, angle, camber = 0.06, thick = 0.025) {
    const g = new THREE.BoxGeometry(chord, thick, span, 10, 1, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const t = p.getX(i) / chord;
        p.setY(i, p.getY(i) * (1 - Math.abs(t) * 0.9) - camber * (1 - 4 * t * t) * chord * 1.2);
    }
    g.computeVertexNormals();
    return g.rotateZ(angle).translate(x, y, 0);
}

// Wrap-around bumper: its own shell, standing proud of the body from arch to arch
function bumperGeo(B, f, front) {
    const [x0, x1] = B.len, wh = B.wheels, dir = front ? 1 : -1, end = front ? x1 : x0, from = front ? wh.f : wh.b, Ra = wh.r * 1.17 + 0.03;
    const half = [], xa = from + dir * Ra;
    for (let i = 0; i <= 10; i++) {
        const x = lerp(xa, end, i / 10);
        half.push([x, f.width(x) + B.bulge * 0.8 * Math.exp(-Math.pow((x - from) / 0.54, 2)), 0]);
    }
    const we = half[10][1];
    for (let i = 1; i <= 24; i++) {
        const u = Math.cos((i / 24) * Math.PI / 2);
        half.push([end + dir * (front ? B.nose : 0.09) * endBow(B, u, 0.45), we * u, 1]);
    }
    const path = half.concat(half.slice(0, -1).reverse().map(([x, z, e]) => [x, -z, e]));
    const nrm = path.map((_, i) => {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        const q = -dir / l; return [dz * q, -dx * q];
    });
    const lo = front ? 0.12 : 0.17, hi = B.bumper, rows = [[lo, -0.06], [lo, 0.012], [lo + 0.05, 0.034], [0.345, 0.044], [0.355, 0.03], [hi - 0.035, 0.036], [hi - 0.008, 0.026], [hi, 0.008], [hi, -0.06]];
    const at = (i, j) => [path[i][0] + nrm[i][0] * rows[j][1], rows[j][0], path[i][1] + nrm[i][1] * rows[j][1]];
    const p = [], u = [], tri = (e, s, ...v) => {
        for (const q of v) {
            p.push(...q);
            u.push(...(e ? [(front ? 0 : 0.5) + 0.5 * (q[2] / 2.2 + 0.5), 1 - (ATLAS.end[0] + ATLAS.end[1] * (1 - q[1] / 1.6))] : [(q[0] - x0) / (x1 - x0), 1 - (ATLAS.side[0] + (s > 0 ? 0 : 0.25) + 0.25 * (1 - q[1] / 1.6))]));
        }
    };
    for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1), e = path[i][2] && path[i + 1][2], s = path[i][1] + path[i + 1][1];
        if (front) tri(e, s, a, b, c, b, d, c);
        else tri(e, s, a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    return THREE.toCreasedNormals(g, 0.5);
}

const bodyCache = new Map();
function buildRoadCar(shape, colors, num, seed) {
    const B = BODIES[shape], cm = carMaterials(), grp = new THREE.Group(), wh = B.wheels;
    if (!bodyCache.has(shape)) {
        const g = loftCar(B);
        g.userData.keep = true;
        bodyCache.set(shape, g);
    }
    const geo = bodyCache.get(shape), f = geo.userData.f, [x0, x1] = B.len;
    const tex = paintLivery(B, f, colors, num, seed), Ra = wh.r * 1.17;
    const paint = paintMaterial(tex, new THREE.Vector4(wh.f, wh.b, wh.r, Ra), wh.t - wh.w - 0.08);
    const flat = new THREE.MeshPhysicalMaterial({ color: colors.top, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 });
    if (B.plain) flat.color.multiplyScalar(0.5); // level with the body paint
    grp.add(mesh(geo, paint));
    if (B.bumper) grp.add(mesh(mergeParts([bumperGeo(B, f, true), bumperGeo(B, f, false)]), paint));
    const black = [], steel = [], body = [], carbon = [];
    // arch liners and lips
    for (const x of [wh.f, wh.b])
        for (const s of [1, -1]) {
            const liner = new THREE.CylinderGeometry(Ra + 0.01, Ra + 0.01, 0.42, 28, 1, true, Math.PI - 1.72, 3.44).rotateX(Math.PI / 2).translate(x, wh.r, s * (wh.t - 0.14));
            black.push(liner);
            const pts = [], lip = B.plain ? 0.36 : 0.42;
            for (let i = 0; i <= 30; i++) {
                const a = lerp(-lip, Math.PI + lip, i / 30), px = x + Math.cos(a) * Ra, py = wh.r + Math.sin(a) * Ra, sec = geo.userData.section(clamp(px, x0, x1));
                let z = sec[0][1];
                for (let j = 0; j < 16; j++) if (py >= sec[j][0] && py <= sec[j + 1][0]) z = lerp(sec[j][1], sec[j + 1][1], (py - sec[j][0]) / (sec[j + 1][0] - sec[j][0]));
                pts.push(new V3(px, py, s * (z + 0.004)));
            }
            (B.plain ? body : carbon).push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, B.plain ? 0.01 : 0.024, 6));
        }
    // floor, splitter, skirts, diffuser
    black.push(box(x1 - x0 - 0.5, 0.05, f.width(0) * 1.6, 0, 0.2, 0));
    if (!B.plain) carbon.push(box(0.34, 0.045, f.width(x1 - 0.12) * 2 - 0.04, x1 - 0.13, 0.2, 0));
    for (const s of [1, -1]) {
        if (!B.plain) carbon.push(box(wh.f - wh.b - Ra * 2 - 0.04, 0.08, 0.12, (wh.f + wh.b) / 2, 0.19, s * (f.width(0) - 0.05)));
        for (const z of [0.16, 0.42]) carbon.push(box(0.3, 0.1, 0.012, x0 + 0.2, 0.235, s * z));
        // mirrors
        const mx = B.win.side[1] - 0.05, my = f.belt(mx) + 0.1, mz = f.width(mx) + 0.13;
        body.push((B.plain ? ellipseHull([[-0.07, 0, 0.06, 0.1, 5], [0, 0, 0.068, 0.108, 5], [0.05, 0, 0.055, 0.09, 4], [0.08, 0, 0.02, 0.05, 3]], 24, 4) : new THREE.SphereGeometry(0.105, 14, 10).scale(0.62, 0.68, 1.05)).translate(mx, my, s * mz));
        black.push(tubeBetween([mx, my - 0.05, s * (mz - 0.2)], [mx, my - 0.01, s * mz], 0.018));
        if (B.plain) black.push(box(0.012, 0.115, 0.19, mx - 0.068, my, s * mz));
        // exhausts
        const ez = B.exhaust ? 0.5 : 0.42;
        if (B.exhaust || s > 0) steel.push(new THREE.CylinderGeometry(0.052, 0.052, 0.18, 18, 1, true).rotateZ(Math.PI / 2).translate(x0 - (B.bumper ? 0.1 : 0.05), 0.27, s * ez));
        // tow hooks
    }
    if (B.spoiler === "roof") {
        const y = f.top(-1.5) + 0.13;
        carbon.push(wingGeo(0.36, 1.32, -1.72, y, 0.1, 0.05, 0.03));
        for (const s of [1, -1]) carbon.push(box(0.4, 0.2, 0.018, -1.72, y - 0.03, s * 0.66), box(0.14, 0.17, 0.02, -1.64, y - 0.1, s * 0.3));
    } else if (B.spoiler === "blade") {
        const y = f.top(-1.72) + 0.13;
        carbon.push(wingGeo(0.3, 1.36, -1.74, y, -0.06, 0.03, 0.03));
        for (const s of [1, -1]) carbon.push(box(0.16, 0.15, 0.02, -1.74, y - 0.075, s * 0.5));
    } else if (B.spoiler !== "none") {
        body.push(wingGeo(0.42, 1.66, x0 + 0.2, f.top(x0 + 0.2) + 0.1, -0.24, 0.02, 0.05));
        for (const s of [1, -1]) body.push(box(0.26, 0.12, 0.05, x0 + 0.24, f.top(x0 + 0.25) + 0.04, s * 0.6));
    }
    if (B.scoop) {
        const sc = new THREE.BoxGeometry(0.62, 0.13, 0.5, 8, 2, 4), p = sc.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const t = p.getX(i) / 0.62 + 0.5;
            if (p.getY(i) > 0) p.setY(i, p.getY(i) * (0.05 + 0.95 * smooth(0, 0.9, t)));
            p.setZ(i, p.getZ(i) * (0.72 + 0.28 * t));
        }
        sc.computeVertexNormals();
        body.push(sc.translate(1.28, f.top(1.28) + 0.05, 0));
        black.push(box(0.012, 0.075, 0.42, 1.594, f.top(1.55) + 0.066, 0));
    }
    // antenna and roof vent
    if (!B.plain) black.push(tubeBetween([-0.5, f.top(-0.5), 0.2], [-0.72, f.top(-0.5) + 0.32, 0.2], 0.006, 5));
    grp.add(mesh(mergeParts(black), cm.under), mesh(mergeParts(carbon), cm.carbon), mesh(mergeParts(steel), cm.chrome), mesh(mergeParts(body), flat));
    // lamps
    const li = B.lights, ta = B.tail, head = [], tail = [], refl = [], sec = geo.userData.section;
    const noseX = (z, y) => x1 + (B.nose || 0.17) * endBow(B, z / sec(x1)[8][1], (y - (B.fold ? f.bottom(x1) : 0.24)) / (f.top(x1) - (B.fold ? f.bottom(x1) : 0.24)));
    const tailX = (z) => x0 - 0.09 * (B.fold ? endBow(B, z / sec(x0)[8][1], 0.65) : 1 - Math.pow(Math.min(1, z / sec(x0)[8][1]), 2.6));
    for (const s of [1, -1]) {
        const hx = noseX(li.z, li.y);
        const pods = li.pods || (shape === "muscle" && [-0.1, 0.1]), pr = li.r || 0.078;
        if (pods)
            for (const dz of pods) {
                const px = noseX(li.z + (li.pods ? dz : 0), li.y);
                head.push(new THREE.SphereGeometry(pr, 18, 12).scale(0.45, 1, 1).translate(px - 0.02, li.y, s * (li.z + dz)));
                refl.push(new THREE.TorusGeometry(pr * 1.08, pr / 6, 8, 24).rotateY(Math.PI / 2).translate(px, li.y, s * (li.z + dz)));
            }
        else {
            head.push(new THREE.SphereGeometry(0.1, 20, 14).scale(0.55, 0.92, 1.75).translate(hx - 0.035, li.y, s * li.z));
            refl.push(new THREE.TorusGeometry(0.1, 0.012, 8, 28).rotateY(Math.PI / 2).scale(1, 0.95, 1.78).translate(hx - 0.02, li.y, s * li.z));
        }
        const n = shape !== "compact" ? 3 : 1;
        for (let k = 0; k < n; k++) {
            const z = n > 1 ? ta.z + (k - 1) * 0.165 : ta.z;
            const w = n > 1 ? 0.13 : 0.2, hh = ta.h * (n > 1 ? 1.4 : 1);
            // stacked lens bars set into a dark housing
            for (let q = 0; q < 3; q++) tail.push(new THREE.CapsuleGeometry(hh * 0.13, w - hh * 0.2, 4, 10).rotateX(Math.PI / 2).scale(0.8, 1, 1).translate(tailX(z) - 0.004, ta.y + (q - 1) * hh * 0.33, s * z));
        }
    }
    const tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, roughness: 0.12, emissive: 0xff1208, emissiveIntensity: 0.4 });
    const headM = cm.lens.clone();
    grp.add(mesh(mergeParts(head), headM, false), mesh(mergeParts(tail), tailM, false), mesh(mergeParts(refl), cm.chrome, false));
    return { grp, wh, tailM, headM, rim: shape === "compact" ? "mesh" : "muscle", rimCol: seed % 2 ? 0xb9bcc2 : 0x26282c, lamp: [x1 + 0.1, li.y, li.z] };
}

// Generic smooth hull from elliptical stations [x, y, ry, rz, squareness]
function ellipseHull(st, seg = 28, sub = 6) {
    if (st[0][0] > st[st.length - 1][0]) st = st.slice().reverse();
    const cs = [1, 2, 3, 4].map((k) => curve(st.map((s) => [s[0], s[k] ?? 2]))), x0 = st[0][0], x1 = st[st.length - 1][0], n = (st.length - 1) * sub, p = [], u = [], ix = [];
    for (let i = 0; i <= n; i++) {
        const x = lerp(x0, x1, i / n), [y, ry, rz, e] = cs.map((c) => c(x));
        for (let j = 0; j <= seg; j++) {
            const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), pw = 2 / e;
            p.push(x, y + Math.sign(s) * Math.pow(Math.abs(s), pw) * ry, Math.sign(c) * Math.pow(Math.abs(c), pw) * rz);
            u.push(i / n, j / seg);
        }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
        const a = i * (seg + 1) + j, b = a + seg + 1;
        ix.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix);
    // fix winding so faces point outward
    g.computeVertexNormals();
    const nn = g.attributes.normal, m = Math.floor(n / 2) * (seg + 1) + Math.floor(seg / 4);
    if (nn.getY(m) < 0) {
        for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
        g.setIndex(ix);
        g.computeVertexNormals();
    }
    // seam normals
    for (let i = 0; i <= n; i++) {
        const a = i * (seg + 1), b = a + seg, v = new V3(nn.getX(a) + nn.getX(b), nn.getY(a) + nn.getY(b), nn.getZ(a) + nn.getZ(b)).normalize();
        nn.setXYZ(a, v.x, v.y, v.z);
        nn.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
}
function numberDecal(num, w, bg = "#f1f1ee", fg = "#111") {
    const c = makeCanvas(256), g = c.getContext("2d");
    g.fillStyle = bg;
    g.beginPath();
    g.arc(128, 128, 122, 0, 7);
    g.fill();
    g.fillStyle = fg;
    g.font = 'italic 700 210px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(num ?? "0", 122, 138);
    return new THREE.MeshStandardMaterial({ map: canvasTex(c), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
}
function helmet(col) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.SphereGeometry(0.15, 24, 18).scale(1.12, 1.02, 0.95), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.3, clearcoat: 1 })));
    g.add(mesh(new THREE.SphereGeometry(0.153, 24, 10, -1.15 + Math.PI, 2.3, 1.12, 0.62).scale(1.13, 1.02, 0.97), carMaterials().glass, false));
    return g;
}
// Round headlamps for bodies that have none built in
function addLamps(grp, x, y, z, r) {
    const cm = carMaterials(), headM = cm.lens.clone(), each = (f) => mergeParts([z, -z].map(f));
    grp.add(mesh(each((s) => new THREE.SphereGeometry(r, 18, 12).scale(0.5, 1, 1).translate(x, y, s)), headM, false));
    grp.add(mesh(each((s) => new THREE.TorusGeometry(r, r * 0.16, 8, 24).rotateY(Math.PI / 2).translate(x, y, s)), cm.chrome));
    grp.add(mesh(each((s) => new THREE.CylinderGeometry(r, r * 0.5, r * 1.6, 20).rotateZ(-Math.PI / 2).translate(x - r * 0.8, y, s)), cm.black));
    return headM;
}
function buildFormula(colors, num, seed) {
    const cm = carMaterials(), grp = new THREE.Group();
    const pm = new THREE.MeshPhysicalMaterial({ color: colors.top, roughness: 0.32, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 });
    const p2 = new THREE.MeshPhysicalMaterial({ color: seed % 2 ? 0xe9e9e6 : 0x141519, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.05 });
    const paint = [], second = [], carbon = [], steel = [];
    // nose → cockpit → engine cover
    paint.push(ellipseHull([[2.36, 0.3, 0.035, 0.05, 2.4], [2.25, 0.31, 0.075, 0.11, 2.6], [1.7, 0.36, 0.13, 0.16, 2.8], [1.1, 0.42, 0.2, 0.24, 3], [0.55, 0.46, 0.25, 0.33, 3.2], [0.42, 0.45, 0.235, 0.35, 3.4]], 32, 8));
    paint.push(ellipseHull([[-0.36, 0.46, 0.25, 0.36, 3.2], [-0.42, 0.56, 0.36, 0.33, 2.7], [-0.62, 0.64, 0.42, 0.26, 2.3], [-1.1, 0.58, 0.33, 0.21, 2.2], [-1.7, 0.46, 0.18, 0.13, 2.2], [-2.05, 0.4, 0.08, 0.07, 2]], 32, 8));
    // cockpit tub
    const tub = ellipseHull([[0.44, 0.4, 0.17, 0.35, 3.4], [0.0, 0.4, 0.17, 0.36, 3.4], [-0.4, 0.4, 0.17, 0.36, 3.4]], 32, 4);
    paint.push(tub);
    for (const s of [1, -1]) {
        paint.push(ellipseHull([[0.42, 0.5, 0.1, 0.035, 2.4], [0, 0.54, 0.09, 0.04, 2.4], [-0.44, 0.6, 0.12, 0.05, 2.4]], 14, 5).translate(0, 0, s * 0.31));
        // sidepods
        second.push(ellipseHull([[0.34, 0.36, 0.17, 0.2, 4], [0.2, 0.37, 0.19, 0.24, 4], [-0.4, 0.35, 0.18, 0.23, 3.4], [-1.1, 0.28, 0.11, 0.14, 2.8], [-1.55, 0.24, 0.05, 0.06, 2.4]], 28, 7).translate(0, 0, s * 0.55));
        carbon.push(box(0.03, 0.26, 0.34, 0.335, 0.37, s * 0.55));
        // barge boards, floor edge
        carbon.push(box(0.46, 0.22, 0.014, 0.66, 0.26, s * 0.52));
        // front wing endplates + dive planes
        second.push(box(0.5, 0.2, 0.018, 2.18, 0.2, s * 0.92));
        // rear wing plates
        second.push(box(0.56, 0.6, 0.02, -2.02, 0.78, s * 0.5));
        // mirrors
        paint.push(new THREE.SphereGeometry(0.06, 10, 8).scale(0.6, 0.6, 1.2).translate(0.42, 0.72, s * 0.5));
        carbon.push(tubeBetween([0.42, 0.6, s * 0.3], [0.42, 0.7, s * 0.48], 0.008, 5));
        // suspension
        for (const [wx, ix, y] of [[1.5, 1.28, 0.36], [1.5, 1.72, 0.36], [1.5, 1.28, 0.24], [1.5, 1.72, 0.24]]) steel.push(tubeBetween([wx, y + 0.02, s * 0.66], [ix, y + 0.05, s * 0.15], 0.013, 6));
        for (const [wx, ix, y] of [[-1.5, -1.2, 0.42], [-1.5, -1.75, 0.42], [-1.5, -1.2, 0.26], [-1.5, -1.75, 0.26]]) steel.push(tubeBetween([wx, y, s * 0.66], [ix, y + 0.02, s * 0.12], 0.015, 6));
        steel.push(tubeBetween([-1.5, 0.34, s * 0.66], [-1.5, 0.34, s * 0.1], 0.024, 8));
    }
    carbon.push(box(2.7, 0.03, 1.36, -0.35, 0.11, 0), box(1.0, 0.03, 0.4, 1.4, 0.12, 0));
    carbon.push(wingGeo(0.3, 1.84, 2.3, 0.16, -0.05), wingGeo(0.2, 1.84, 2.1, 0.22, -0.32));
    second.push(wingGeo(0.34, 1.0, -1.98, 0.98, -0.12), wingGeo(0.2, 1.0, -2.2, 1.05, -0.62));
    carbon.push(box(0.3, 0.5, 0.03, -1.9, 0.65, 0.0), box(0.4, 0.2, 0.9, -1.98, 0.2, 0));
    // halo
    const hal = new THREE.CatmullRomCurve3([[-0.42, 0.78, 0.3], [-0.05, 0.88, 0.33], [0.28, 0.87, 0.2], [0.42, 0.84, 0], [0.28, 0.87, -0.2], [-0.05, 0.88, -0.33], [-0.42, 0.78, -0.3]].map((p) => new V3(...p)));
    carbon.push(new THREE.TubeGeometry(hal, 40, 0.026, 8), tubeBetween([0.42, 0.84, 0], [0.62, 0.62, 0], 0.024));
    carbon.push(ellipseHull([[-0.62, 1.02, 0.07, 0.08, 2.6], [-0.5, 1.02, 0.075, 0.085, 2.6]], 16, 2));
    grp.add(mesh(mergeParts(paint), pm), mesh(mergeParts(second), p2), mesh(mergeParts(carbon), cm.carbon), mesh(mergeParts(steel), cm.steel));
    const hm = helmet(seed % 2 ? 0xd9d9d4 : 0xd43a12);
    hm.position.set(-0.08, 0.7, 0);
    grp.add(hm);
    // numbers on nose and engine cover
    const dm = numberDecal(num, 1);
    const n1 = mesh(new THREE.PlaneGeometry(0.3, 0.3).rotateZ(-Math.PI / 2).rotateX(-Math.PI / 2).rotateZ(-0.17), dm, false);
    n1.position.set(1.2, 0.605, 0);
    grp.add(n1);
    for (const s of [1, -1]) {
        const n2 = mesh(new THREE.PlaneGeometry(0.34, 0.34).rotateY(s > 0 ? 0 : Math.PI), dm, false);
        n2.position.set(-2.02, 0.8, s * 0.514);
        grp.add(n2);
    }
    const tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, emissive: 0xff1208, emissiveIntensity: 0.4 });
    grp.add(mesh(box(0.05, 0.09, 0.12, -2.2, 0.36, 0), tailM, false));
    const headM = addLamps(grp, 1.86, 0.44, 0.25, 0.075);
    return { grp, headM, wh: { f: 1.5, b: -1.5, r: 0.34, t: 0.78, w: 0.34, wb: 0.42 }, tailM, rim: "slick", rimCol: 0x1b1c20, open: true, lamp: [1.9, 0.44, 0.25] };
}

function buildPig(colors, num) {
    const cm = carMaterials(), grp = new THREE.Group(), S = 512;
    // skin: mottled pink with fine bristles
    const a = tileNoise(S, 5, 5, 200), cv = makeCanvas(S), g = cv.getContext("2d"), im = g.createImageData(S, S), r = rng(8);
    for (let i = 0; i < S * S; i++) {
        const v = 0.8 + a[i] * 0.32, q = smooth(0.62, 0.8, a[(i * 7) % (S * S)]) * 0.1;
        im.data.set([226 * v, (142 - q * 260) * v, (138 - q * 200) * v, 255], i * 4);
    }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 5200; i++) {
        const x = r() * S, y = r() * S;
        g.strokeStyle = r() < 0.5 ? "rgba(255,226,214,.35)" : "rgba(150,80,74,.25)";
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 5 - r() * 7, y + (r() - 0.5) * 3);
        g.stroke();
    }
    const skin = new THREE.MeshPhysicalMaterial({ map: canvasTex(cv, { repeat: true }), roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(1, 0.72, 0.66) });
    const dark = new THREE.MeshStandardMaterial({ color: 0xb0625e, roughness: 0.6 }), hoof = new THREE.MeshStandardMaterial({ color: 0x3a2a26, roughness: 0.5 });
    const Y = 0.2, sk = [];
    sk.push(ellipseHull([[-1.3, 0.72, 0.02, 0.02, 2], [-1.26, 0.72, 0.2, 0.2, 2], [-1.05, 0.72, 0.38, 0.4, 2], [-0.6, 0.72, 0.47, 0.5, 2.1], [0, 0.7, 0.5, 0.52, 2.1], [0.45, 0.72, 0.46, 0.47, 2], [0.72, 0.8, 0.4, 0.4, 2], [1.0, 0.86, 0.33, 0.33, 2], [1.22, 0.82, 0.24, 0.23, 2], [1.38, 0.78, 0.17, 0.165, 2], [1.52, 0.77, 0.15, 0.16, 2], [1.56, 0.77, 0.13, 0.14, 2]], 36, 7).translate(0, Y, 0));
    for (const s of [1, -1]) {
        // haunches, shoulders, trotters on the frame
        sk.push(new THREE.SphereGeometry(0.34, 24, 18).scale(1.05, 1.05, 0.62).translate(-0.8, 0.72 + Y - 0.1, s * 0.34));
        sk.push(new THREE.SphereGeometry(0.27, 24, 18).scale(1, 1.1, 0.6).translate(0.42, 0.7 + Y - 0.1, s * 0.34));
        for (const [x, x2] of [[-0.86, -0.72], [0.44, 0.62]]) {
            sk.push(tubeBetween([x, 0.66 + Y, s * 0.4], [x2, 0.4, s * 0.42], 0.1, 14));
            grp.add(mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.12, 14).translate(x2, 0.36, s * 0.42), hoof));
        }
        // floppy ears
        const e = new THREE.SphereGeometry(0.2, 20, 14).scale(0.9, 0.16, 0.62);
        e.rotateZ(-0.75).rotateY(s * -0.5).translate(1.02, 1.2 + Y, s * 0.25);
        sk.push(e);
        const nos = mesh(new THREE.SphereGeometry(0.036, 12, 10).scale(0.5, 1.25, 0.85).translate(1.562, 0.79 + Y, s * 0.058), hoof, false);
        grp.add(nos);
    }
    grp.add(mesh(mergeParts(sk), skin));
    grp.add(mesh(new THREE.CylinderGeometry(0.16, 0.165, 0.05, 28).rotateZ(Math.PI / 2).scale(1, 0.95, 1.05).translate(1.545, 0.77 + Y, 0), dark));
    // curly tail
    const cur = [];
    for (let i = 0; i <= 26; i++) cur.push(new V3(-1.28 - i * 0.008, 0.86 + Y + Math.sin(i * 0.48) * 0.075, Math.cos(i * 0.48) * 0.075 - 0.07));
    grp.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cur), 60, 0.024, 8), skin));
    // goggles and strap
    const strap = new THREE.TorusGeometry(0.335, 0.03, 8, 36).rotateY(Math.PI / 2).scale(0.7, 1, 1).translate(1.0, 0.88 + Y, 0);
    const leather = new THREE.MeshStandardMaterial({ color: 0x3b2415, roughness: 0.6 });
    grp.add(mesh(strap, leather));
    for (const s of [1, -1]) {
        const o = new THREE.Group();
        o.add(mesh(new THREE.TorusGeometry(0.095, 0.024, 10, 24), cm.chrome), mesh(new THREE.SphereGeometry(0.09, 18, 12).scale(1, 1, 0.35), new THREE.MeshStandardMaterial({ color: 0x2b1a06, roughness: 0.05, metalness: 0.4 }), false));
        o.position.set(1.17, 1.05 + Y, s * 0.14);
        o.rotation.set(0, Math.PI / 2 - s * 0.55, 0);
        o.rotateX(-0.55);
        grp.add(o);
    }
    // saddle blanket with race number
    const bl = ellipseHull([[-0.55, 0.72, 0.478, 0.51, 2.1], [-0.2, 0.71, 0.5, 0.532, 2.1], [0.2, 0.71, 0.5, 0.527, 2.1]], 36, 4).translate(0, Y + 0.008, 0);
    const bm = new THREE.MeshStandardMaterial({ color: 0x1d4f9c, roughness: 0.85 });
    grp.add(mesh(bl, bm));
    const dm = numberDecal(num ?? 13, 1);
    for (const s of [1, -1]) {
        const d = mesh(new THREE.PlaneGeometry(0.42, 0.42).rotateY(s > 0 ? 0 : Math.PI), dm, false);
        d.position.set(-0.18, 0.98, s * 0.548);
        d.rotation.x = -s * 0.12;
        grp.add(d);
    }
    // go-kart underneath
    const tube = [], blk = [];
    const T = (a, b, r2 = 0.03) => tube.push(tubeBetween(a, b, r2, 10));
    for (const s of [1, -1]) {
        T([1.2, 0.3, s * 0.45], [-1.2, 0.3, s * 0.5]);
        T([1.2, 0.3, s * 0.45], [1.62, 0.36, s * 0.28]);
        T([-1.2, 0.3, s * 0.5], [-1.5, 0.48, s * 0.42]);
        T([0.95, 0.33, s * 0.42], [0.95, 0.33, s * 0.7]);
        blk.push(box(1.1, 0.16, 0.12, -0.05, 0.3, s * 0.68));
    }
    T([1.62, 0.36, -0.28], [1.62, 0.36, 0.28]);
    T([-1.5, 0.48, -0.42], [-1.5, 0.48, 0.42]);
    T([-0.95, 0.33, -0.7], [-0.95, 0.33, 0.7], 0.026);
    T([0.6, 0.3, -0.46], [0.6, 0.3, 0.46]);
    blk.push(box(2.3, 0.03, 0.95, 0, 0.28, 0), box(0.12, 0.2, 1.0, 1.66, 0.33, 0));
    grp.add(mesh(mergeParts(tube), new THREE.MeshPhysicalMaterial({ color: 0xc11d1d, roughness: 0.3, metalness: 0.3, clearcoat: 1 })), mesh(mergeParts(blk), cm.black));
    // little twin at the back
    const eng = [box(0.32, 0.26, 0.3, -1.3, 0.42, 0)];
    for (let i = 0; i < 6; i++) eng.push(box(0.3, 0.012, 0.36, -1.3, 0.56 + i * 0.032, 0));
    grp.add(mesh(mergeParts(eng), cm.steel));
    const tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, emissive: 0xff1208, emissiveIntensity: 0.4 });
    grp.add(mesh(mergeParts([box(0.04, 0.07, 0.14, -1.53, 0.48, 0.34), box(0.04, 0.07, 0.14, -1.53, 0.48, -0.34)]), tailM, false));
    const headM = addLamps(grp, 1.74, 0.5, 0.38, 0.095);
    return { grp, headM, wh: { f: 0.98, b: -0.96, r: 0.27, t: 0.82, w: 0.27 }, tailM, rim: "slick", rimCol: 0xd8b13a, open: true, lamp: [1.8, 0.5, 0.38] };
}

// Player-made OBJ bodies get the same paint, glass and wheels treatment
function buildCustom(shape) {
    const grp = new THREE.Group(), by = new Map(), K = 2.1; // local units -> metres
    for (const t of shape.tris) {
        if (!by.has(t.kd)) by.set(t.kd, []);
        const p = t.p.map((v) => [v[0] * K, v[2] * K * 0.92 + shape.ride * 0.62, v[1] * K]);
        by.get(t.kd).push(...p[0], ...p[1], ...p[2]);
    }
    for (const [kd, arr] of by) {
        let g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
        g = THREE.toCreasedNormals(g, 0.6);
        const c = new THREE.Color(kd), l = Math.max(c.r, c.g, c.b);
        const m = new THREE.MeshPhysicalMaterial({ color: c, side: THREE.DoubleSide, roughness: l < 0.03 ? 0.08 : 0.34, metalness: l < 0.03 ? 0 : 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
        grp.add(mesh(g, m));
    }
    const w = shape.wheels, tailM = new THREE.MeshStandardMaterial({ color: 0x5a0508, emissive: 0xff1208, emissiveIntensity: 0.4 });
    return { grp, wh: { f: w.front * K, b: w.back * K, r: w.r * 0.055, t: w.side * K * 0.9, w: 0.26 }, tailM, rim: "mesh", rimCol: 0xb9bcc2, lamp: [2, 0.6, 0.5] };
}

// Assemble: root (position, heading) > tilt (slope) > body (suspension)
function buildCarModel(shape, colors, num, seed = 0) {
    const src = typeof shape === "object" ? buildCustom(shape) : RESCUE[shape] ? RESCUE[shape](colors, num, seed) : shape === "formula" ? buildFormula(colors, num, seed) : shape === "pig" ? buildPig(colors, num) : shape === "cow" ? buildCow(colors) : buildRoadCar(shape, colors, num, seed);
    const root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group();
    body.add(src.grp);
    tilt.add(body);
    root.add(tilt);
    tilt.scale.setScalar(M);
    // the beacons' light lies on the road, so it stays out of the swaying body
    if (src.beacons) tilt.add(...src.beacons.map((b) => b.pool));
    const wh = src.wh, wheels = [];
    for (const [x, s, front] of [[wh.f, 1, 1], [wh.f, -1, 1], [wh.b, 1, 0], [wh.b, -1, 0]]) {
        const w = makeWheel(wh.r, front ? wh.w : wh.wb || wh.w, src.rim, src.rimCol), hub = new THREE.Group();
        if (s < 0) w.rotation.y = Math.PI;
        hub.add(w);
        hub.position.set(x, wh.r, s * wh.t);
        tilt.add(hub);
        wheels.push({ hub, spin: w.userData.spin, side: s, front, x, base: wh.r });
    }
    return { root, tilt, body, wheels, tailM: src.tailM, headM: src.headM, r: wh.r, lamp: src.lamp, eye: src.eye, tall: src.tall, beacons: src.beacons, st: { pitch: 0, roll: 0, heave: 0, vh: 0, lastV: 0, nx: 0, nz: 0 } };
}

let raceModels = []; // [{obj, model}]
const modelCache = new Map();
function getModel(shape, colors, num, seed) {
    const key = typeof shape === "object" ? shape : shape + colors.top + num;
    if (!modelCache.has(key)) modelCache.set(key, buildCarModel(shape, colors, num, seed));
    return modelCache.get(key);
}
const carLights = [], BEAM = 120;
function buildRaceCars() {
    clearWrecks();
    for (const m of raceModels) scene.remove(m.model.root);
    raceModels = [];
    aiCars.forEach((ai) => {
        const mo = getModel(ai.shape, ai.colors, ai.num, ai.num + 1);
        raceModels.push({ obj: ai, model: mo });
    });
    // cars for the demo grid never include the player's
    const t = CAR_TYPES[ui.carSelIdx];
    if (gameState === STATE.LOADING && aiCars.length === (trial() ? 0 : 3)) raceModels.push({ obj: car, model: getModel(t.shape, t.colors, t.num, t.num ?? 5), player: true });
    for (const m of raceModels) {
        scene.add(m.model.root);
        m.model.st = { pitch: 0, roll: 0, heave: 0, vh: 0, lastV: 0, nx: 0, nz: 0 };
        const on = currentLevel.look.lights || currentLevel.look.wet;
        if (m.model.headM) m.model.headM.emissiveIntensity = on ? 9 : 0.5;
        m.model.tailBase = on ? 1.6 : 0.25;
    }
    dressPits(raceModels.map((m) => m.obj));
    if (weaponsOn || pit) for (const m of raceModels) m.model.wreck ||= buildWreck(m.model);
    buildVans(raceModels.map((m) => m.obj));
    readyGhost();
    // two real beams, one per headlamp, for every car
    for (const l of carLights) l.removeFromParent();
    carLights.length = 0;
    // (on lite only the player's: every beam costs time on every pixel)
    if (currentLevel.look.lights) for (const { obj, model: f } of raceModels) if (!Q().lite || obj === raceModels[raceModels.length - 1].obj) for (const side of [1, -1]) {
        const s = new THREE.SpotLight(0xffe6bd, BEAM, 38, 0.56, 0.9, 1.25);
        s.position.set(f.lamp[0] - 0.35, f.lamp[1], side * f.lamp[2]);
        // dipped, so the light starts just ahead of the bumper, and nearly parallel
        s.target.position.set(f.lamp[0] + 10, f.lamp[1] - 4.2, side * (f.lamp[2] + 0.1));
        s.userData.car = obj;
        f.tilt.add(s, s.target);
        carLights.push(s, s.target);
    }
}

function poseCar(o, mo, dt) {
    const c = Math.cos(o.angle), s = Math.sin(o.angle), st = mo.st;
    const e = 0.85, hAt = (x, z) => getTerrainHeight(x, z, o), h = hAt(o.col, o.row);
    const y = (o.airborne ? o.jumpBaseH + o.airHeight : h) * HS;
    st.jack = lerp(st.jack || 0, o.serving && o.jack ? 0.09 : 0, Math.min(1, dt * 12));
    mo.root.position.set(o.col, y + st.jack, o.row);
    mo.root.rotation.y = -o.angle;
    // slope under the car, held steady while flying
    let pitch = Math.atan(((hAt(o.col + c * e, o.row + s * e) - hAt(o.col - c * e, o.row - s * e)) * HS) / (2 * e));
    let roll = Math.atan(((hAt(o.col - s * 0.5, o.row + c * 0.5) - hAt(o.col + s * 0.5, o.row - c * 0.5)) * HS) / 1);
    if (airClearance(o) > 0.35) {
        pitch = clamp(o.vertVel * 0.018, -0.3, 0.3);
        roll = st.nx * 0.6;
    }
    const k = 1 - Math.exp(-dt * 16);
    st.nz += (pitch - st.nz) * k;
    st.nx += (roll - st.nx) * k;
    mo.tilt.rotation.set(-st.nx, 0, st.nz, "ZXY");
    // suspension: dive, squat and lean
    const acc = clamp((o.speed - st.lastV) / Math.max(dt, 0.004), -40, 40);
    st.lastV = o.speed;
    const lean = clamp((o.slipSigned || 0) * 0.012 + (o.steer || 0) * Math.min(1, o.speed / 14) * 0.045, -0.1, 0.1);
    st.pitch += (acc * 0.0017 - st.pitch) * Math.min(1, dt * 9);
    st.roll += (lean - st.roll) * Math.min(1, dt * 9);
    if (o.squash) {
        st.vh -= o.squash * 1.6;
        o.squash = 0;
    }
    st.vh += (-st.heave * 190 - st.vh * 15) * Math.min(dt, 0.02);
    st.heave = clamp(st.heave + st.vh * Math.min(dt, 0.02), -0.09, 0.07);
    const buzz = o.speed > 3 && !onTarmac(o.col, o.row, o) ? Math.sin(uTime.value * 61 + o.col) * 0.012 : 0;
    mo.body.rotation.set(st.roll, 0, st.pitch);
    mo.body.position.y = st.heave + buzz;
    o.wheelRot = (o.wheelRot || 0) + ((o.speed / (mo.r * M)) * dt);
    for (const w of mo.wheels) {
        if (w.front) w.hub.rotation.y = -(o.steer || 0) * 0.42;
        const locked = !w.front && o.handbrake && o.speed > 4;
        w.spin.rotation.z = -o.wheelRot * w.side * (locked ? 0.02 : 1);
        w.hub.position.y = w.base - (airClearance(o) > 0.35 ? 0.05 : 0);
    }
    mo.tailM.emissiveIntensity = (o.braking > 0.1 ? 6 : 0) + (mo.tailBase || 0.25);
    flashBeacons(mo, !(o.wreck > 0) && airClearance(o) < 0.35);
}

// ── Showroom ───────────────────────────────────────────────────────────
const show = { scene: null, cam: new THREE.PerspectiveCamera(30, 1, 0.1, 100), model: null, key: null, spin: 0 };
function initShowroom() {
    const s = (show.scene = new THREE.Scene());
    // softbox studio for reflections
    const env = new THREE.Scene(), strip = (w, h, x, y, z, i, col = 0xffffff) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: THREE.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        env.add(m);
    };
    env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: 0x0b0d11, side: THREE.BackSide })));
    strip(9, 2.6, 0, 9, 0, 14);
    strip(7, 1.2, 4, 7, 8, 8);
    strip(1.4, 7, 9, 3, 4, 6, 0xffe9cf);
    strip(1.4, 7, -9, 3, 3, 5, 0xcfe2ff);
    strip(3, 1.6, 0, 3, 11, 3.5);
    strip(10, 0.8, 0, 4, -10, 5);
    const pm = new THREE.PMREMGenerator(renderer);
    s.environment = pm.fromScene(env, 0.02).texture;
    pm.dispose();
    s.background = new THREE.Color(0x07080a);
    s.fog = new THREE.FogExp2(0x07080a, 0.075);
    const key = new THREE.SpotLight(0xfff2e0, 900, 30, 0.6, 0.8, 1.8);
    key.position.set(3.5, 7, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 16;
    const rimL = new THREE.SpotLight(0x9cc4ff, 160, 30, 0.7, 0.9, 1.8);
    rimL.position.set(-5, 4, -5);
    s.add(key, key.target, rimL, rimL.target);
    const cv = makeCanvas(512), g = cv.getContext("2d"), n = tileNoise(512, 8, 5, 301), im = g.createImageData(512, 512);
    for (let i = 0; i < n.length; i++) {
        const v = 60 + n[i] * 34;
        im.data.set([v, v, v * 1.02, 255], i * 4);
    }
    g.putImageData(im, 0, 0);
    const t = canvasTex(cv, { repeat: true });
    t.repeat.set(36, 36);
    const fl = mesh(new THREE.CircleGeometry(90, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, metalness: 0, envMapIntensity: 0.35 }), false);
    s.add(fl);
    const table = mesh(new THREE.CylinderGeometry(2.35, 2.4, 0.09, 96).translate(0, 0.045, 0), new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.22, metalness: 0.7 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.012, 8, 128).rotateX(Math.PI / 2).translate(0, 0.085, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.0, 0.35) }));
    s.add(table, ring);
}
function renderShowroom(dt) {
    if (!show.scene) initShowroom();
    const t = CAR_TYPES[ui.carSelIdx];
    if (show.key !== t) {
        if (show.model) show.scene.remove(show.model.root);
        show.key = t;
        show.model = buildCarModel(t.shape, t.colors, t.num, t.num ?? 5);
        if (show.model.headM) show.model.headM.emissiveIntensity = 3;
        show.scene.add(show.model.root);
        show.spin = -1.05;
    }
    show.spin += dt * 0.42;
    show.model.root.rotation.y = show.spin;
    show.model.root.position.y = 0.09;
    flashBeacons(show.model);
    for (const w of show.model.wheels) if (w.front) w.hub.rotation.y = 0.3;
    const wide = window.innerWidth / window.innerHeight, c = show.cam, d = wide > 1.25 ? 8.2 : 11;
    c.aspect = wide;
    c.position.set(0, 2.15, d);
    c.lookAt(0, 0.55, 0);
    // leave room for the stats panel on the right
    if (wide > 1.25) c.setViewOffset(window.innerWidth, window.innerHeight, window.innerWidth * 0.17, 0, window.innerWidth, window.innerHeight);
    else c.setViewOffset(window.innerWidth, window.innerHeight, 0, window.innerHeight * 0.17, window.innerWidth, window.innerHeight);
    c.updateProjectionMatrix();
    finalMat.uniforms.expo.value = 1;
    finalMat.uniforms.blur.value = 0;
    renderFrame(show.scene, c);
}
