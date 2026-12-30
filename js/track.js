"use strict";
// ── Track + terrain generation ─────────────────────────────────────────
// The road is an analytic ribbon: a distance field gives exact edges, and
// heights are continuous. Bridges are a second level: the height grid and
// the distance field describe the ground, while stretches of path marked in
// deckAt float above it. Things that drive remember which bit of path they
// are on (o.pi), so two cars can share a spot on different levels.
const SDF_N = 1024; // distance-field resolution over the 200x200 map
const SDF_CELL = MAP_SIZE / SDF_N;
const HN = 501; // height grid vertices per side
const HCELL = MAP_SIZE / (HN - 1);
const SDF_R = 22; // distance field reach
const VERGE = 3.4; // grass between tarmac and barrier

let noise;
let racePath = []; // uniform-arc-length centreline [x, y]
let pathN = []; // unit normals
let pathT = []; // unit tangents
let pathCurv = null; // smoothed signed curvature (1/units)
let pathKerb = null;
let pathElev = null;
let baseElev = null; // the hills alone, before bridges and jumps move the road
let raceLine = null; // racing-line lateral offset per path point
let lineSpeed = null; // cornering-limited speed per path point (relative to grip)
let pathStep = 0.5;
let trackLen = 0;
let halfW = 7.5;
let wallDist = 11;
let sdf = null; // Float32 [w, s, kerb, line] * SDF_N^2
let hGrid = null; // Float32 HN*HN elevations
let ramps = []; // [{s}] lip positions (arc length)
let bridges = []; // [{c, a, b, half, low}] path indices of centre and ends; low = height underneath
let deckAt = null; // per path point: bridge number + 1, or 0 on the ground
let rail = null; // {x, z, jump, y0, y1}: railway line, bed height, path index it is jumped at
const RAIL_CUT = 4.5; // how far the line lies below the road that jumps it
const BRIDGE_H = 11;
let checkpoints = [];

// wrecks spread the field out, so weapon races wait longer for stragglers
const finishWindow = () => (weaponsOn || pit ? 20000 : 10000) * Math.max(1, race.totalLaps / 3); // and so do longer ones
const race = {
    lap: 0, totalLaps: 6, lapStartTime: 0, bestTime: Infinity,
    nextCheckpoint: 0, checkpointsPassed: 0, totalCheckpoints: 0,
    raceStarted: false, raceStartAbsolute: 0, firstFinishTime: 0,
    finished: false, results: [], newRecord: false, playerPos: 1, carCount: 4,
};
const startLineIdx = 0; // the path now always starts on the finish line
let playerPathIdx = 0;
const wrongWay = { acc: 0, show: false };

function buildSplinePath(waypoints) {
    // Interpolate smooth path using Catmull-Rom spline
    const splinePoints = [];
    const numSegPoints = 40; // points per segment
    for (let i = 0; i < waypoints.length; i++) {
        const p0 =
            waypoints[
                (i - 1 + waypoints.length) % waypoints.length
            ];
        const p1 = waypoints[i];
        const p2 = waypoints[(i + 1) % waypoints.length];
        const p3 = waypoints[(i + 2) % waypoints.length];
        for (let t = 0; t < numSegPoints; t++) {
            const s = t / numSegPoints;
            const s2 = s * s,
                s3 = s2 * s;
            const x =
                0.5 *
                (2 * p1[0] +
                    (-p0[0] + p2[0]) * s +
                    (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) *
                        s2 +
                    (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * s3);
            const y =
                0.5 *
                (2 * p1[1] +
                    (-p0[1] + p2[1]) * s +
                    (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) *
                        s2 +
                    (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * s3);
            splinePoints.push([x, y]);
        }
    }
    return splinePoints;
}


// Resample to uniform spacing and take the kinks out of tight corners
function resamplePath(raw) {
    let pts = raw;
    for (let pass = 0; pass < 2; pass++) {
        const n = pts.length;
        const acc = [0];
        for (let i = 1; i <= n; i++) {
            const a = pts[i - 1], b = pts[i % n];
            acc.push(acc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
        }
        const L = acc[n];
        const m = Math.round(L / 0.5);
        const out = [];
        let j = 0;
        for (let i = 0; i < m; i++) {
            const t = (i / m) * L;
            while (acc[j + 1] < t) j++;
            const f = (t - acc[j]) / (acc[j + 1] - acc[j] || 1);
            const a = pts[j], b = pts[(j + 1) % n];
            out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]);
        }
        pts = pass === 0 ? openCorners(smoothLoop2(out, 5)) : out;
        trackLen = L;
    }
    return pts;
}
// Relax any bend tighter than the road is wide, so the inside edge
// stays a curve instead of folding into a point
let cornerPasses = 400; // the editor settles for fewer while a point is being dragged
function openCorners(p) {
    const n = p.length, kMax = 1 / (halfW + 3.5);
    for (let it = 0; it < cornerPasses; it++) {
        const w = new Float32Array(n);
        let any = false;
        for (let i = 0; i < n; i++) {
            const a = p[(i - 4 + n) % n], b = p[i], c = p[(i + 4) % n];
            const l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.abs(angDiff(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))) / (l || 1);
            if (k > kMax) {
                any = true;
                for (let o = -9; o <= 9; o++) w[(i + o + n) % n] = 1;
            }
        }
        if (!any) break;
        const q = p.map((v) => [...v]);
        for (let i = 0; i < n; i++) if (w[i]) for (const d of [0, 1]) q[i][d] = p[i][d] * 0.4 + (p[(i - 3 + n) % n][d] + p[(i + 3) % n][d]) * 0.3;
        p = smoothLoop2(q, 1);
    }
    return p;
}
function smoothLoop2(pts, sigma) {
    const xs = smoothLoop(pts.map((p) => p[0]), sigma);
    const ys = smoothLoop(pts.map((p) => p[1]), sigma);
    return pts.map((_, i) => [xs[i], ys[i]]);
}
// Gaussian blur on a closed loop of values
function smoothLoop(v, sigma) {
    const n = v.length, r = Math.ceil(sigma * 3), k = [];
    let sum = 0;
    for (let i = -r; i <= r; i++) {
        const w = Math.exp((-i * i) / (2 * sigma * sigma));
        k.push(w);
        sum += w;
    }
    const out = new Float32Array(n), wide = new Float64Array(n + 2 * r);
    for (let i = 0; i < wide.length; i++) wide[i] = v[(i - r + n * 4) % n];
    for (let i = 0; i < n; i++) {
        let a = 0;
        for (let j = 0; j <= 2 * r; j++) a += k[j] * wide[i + j];
        out[i] = a / sum;
    }
    return out;
}

function buildPath() {
    racePath = resamplePath(buildSplinePath(layoutPts(currentLevel)));
    const n = racePath.length;
    pathStep = trackLen / n;
    pathT = [];
    pathN = [];
    const curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const a = racePath[(i - 1 + n) % n], b = racePath[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        pathT.push([dx / l, dy / l]);
        pathN.push([-dy / l, dx / l]);
    }
    for (let i = 0; i < n; i++) {
        const a = pathT[(i - 2 + n) % n], b = pathT[(i + 2) % n];
        curv[i] = (a[0] * b[1] - a[1] * b[0]) / (4 * pathStep);
    }
    pathCurv = smoothLoop(curv, 6);
}

// Racing line: relax the lateral offset toward the straightest path the
// tarmac allows, then derive a speed the corner can carry.
function buildRacingLine() {
    const n = racePath.length;
    let off = new Float32Array(n);
    const lim = halfW - 1.9;
    for (const span of [40, 24, 12, 6]) {
        for (let it = 0; it < 90; it++) {
            const nx = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const a = (i - span + n) % n, b = (i + span) % n;
                const ax = racePath[a][0] + pathN[a][0] * off[a], ay = racePath[a][1] + pathN[a][1] * off[a];
                const bx = racePath[b][0] + pathN[b][0] * off[b], by = racePath[b][1] + pathN[b][1] * off[b];
                const mx = (ax + bx) / 2 - racePath[i][0], my = (ay + by) / 2 - racePath[i][1];
                nx[i] = clamp(lerp(off[i], mx * pathN[i][0] + my * pathN[i][1], 0.5), -lim, lim);
            }
            off = nx;
        }
    }
    raceLine = smoothLoop(off, 5);
    const P = linePoint;
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const k = 8, a = P(i - k), b = P(i), c = P(i + k);
        const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]), a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
        const kap = Math.abs(angDiff(a2 - a1)) / (Math.hypot(c[0] - a[0], c[1] - a[1]) / 2);
        v[i] = Math.min(60, Math.sqrt(1 / Math.max(kap, 1e-4))); // times sqrt(lateral grip)
    }
    lineSpeed = smoothLoop(v, 4);
}
function linePoint(i, extra = 0) {
    const n = racePath.length;
    i = ((i % n) + n) % n;
    const o = clamp((raceLine ? raceLine[i] : 0) + extra, -(halfW - 1.2), halfW - 1.2);
    return [racePath[i][0] + pathN[i][0] * o, racePath[i][1] + pathN[i][1] * o];
}

function buildSDF() {
    const n = racePath.length;
    // kerbs hug every real corner
    pathKerb = smoothLoop(pathCurv.map((c, i) => (Math.abs(c) > 0.02 && !currentLevel.look.surf && !byMotorway(racePath[i][0], halfW + 1.5) ? 1 : 0)), 3);
    sdf = new Float32Array(SDF_N * SDF_N * 4);
    const best = new Float32Array(SDF_N * SDF_N).fill(1e9);
    const reach = Math.ceil(SDF_R / SDF_CELL), wide = Math.ceil((SDF_R + PIT.ext + 3) / SDF_CELL);
    // Coarse seeding every 4th point, then exact projection on the segment
    const own = new Int16Array(SDF_N * SDF_N).fill(-1);
    for (let i = 0; i < n; i++) {
        if (deckAt[i]) continue;
        const px = racePath[i][0], py = racePath[i][1], R = pit && pitDs(i * pathStep) < PIT.len ? wide : reach;
        const ci = Math.round(px / SDF_CELL), cj = Math.round(py / SDF_CELL);
        for (let y = Math.max(0, cj - R); y <= Math.min(SDF_N - 1, cj + R); y++) {
            const dy = (y + 0.5) * SDF_CELL - py;
            const half = Math.floor(Math.sqrt(Math.max(0, R * R - (y - cj) * (y - cj))));
            for (let x = Math.max(0, ci - half); x <= Math.min(SDF_N - 1, ci + half); x++) {
                const dx = (x + 0.5) * SDF_CELL - px;
                const d = dx * dx + dy * dy, k = y * SDF_N + x;
                if (d < best[k]) {
                    best[k] = d;
                    own[k] = i;
                }
            }
        }
    }
    for (let k = 0; k < own.length; k++) {
        const o = k * 4;
        if (own[k] < 0) {
            sdf[o] = SDF_R;
            sdf[o + 1] = pit ? (pit.s0 + PIT.len + trackLen / 2) % trackLen : 0;
            continue;
        }
        const x = ((k % SDF_N) + 0.5) * SDF_CELL, y = (((k / SDF_N) | 0) + 0.5) * SDF_CELL;
        const p = projectNear(x, y, own[k], 4, true);
        // the painted road stops square where a bridge takes over
        sdf[o] = p.past > 0.1 ? Math.sign(p.w || 1) * Math.max(Math.abs(p.w), halfW + 1 + p.past) : p.w;
        sdf[o + 1] = p.s;
        const i0 = Math.floor(p.s / pathStep) % n;
        sdf[o + 2] = pathKerb[i0];
        sdf[o + 3] = raceLine[i0];
    }
    // nothing grows under a bridge: at the ends it would poke through the deck
    for (const b of bridges) {
        const [cx, cy] = racePath[b.c], reach = Math.round(b.half / pathStep) + 3, r = b.half + wallDist + 3, lim = (v) => clamp(Math.round(v / SDF_CELL), 0, SDF_N - 1);
        for (let y = lim(cy - r); y <= lim(cy + r); y++)
            for (let x = lim(cx - r); x <= lim(cx + r); x++) {
                const o = (y * SDF_N + x) * 4;
                if (Math.abs(sdf[o]) < halfW + 1) continue;
                const p = projectNear((x + 0.5) * SDF_CELL, (y + 0.5) * SDF_CELL, b.c, reach + 8), k = Math.abs(p.i - b.c);
                if (Math.abs(p.w) < wallDist + 0.8 && Math.min(k, n - k) <= reach) sdf[o + 2] = -1;
            }
    }
}

// Exact projection on the centreline around index i0
function projectNear(x, y, i0, win, groundOnly) {
    const n = racePath.length;
    let bd = 1e9, bw = 0, bs = 0, bi = i0, past = 0;
    for (let o = -win; o < win; o++) {
        const i = (i0 + o + n) % n, j = (i + 1) % n, a = racePath[i], b = racePath[j];
        if (groundOnly && (deckAt[i] || deckAt[j])) continue;
        const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
        const t0 = ((x - a[0]) * ex + (y - a[1]) * ey) / l2, t = clamp(t0, 0, 1);
        const dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, d = dx * dx + dy * dy;
        if (d < bd) {
            bd = d;
            const l = Math.sqrt(l2);
            bw = Math.sign((dx * -ey + dy * ex) / l) * Math.sqrt(d);
            bs = (i + t) * pathStep;
            bi = i;
            past = !groundOnly ? 0 : t0 > 1 && deckAt[(j + 1) % n] ? (t0 - 1) * l : t0 < 0 && deckAt[(i - 1 + n) % n] ? -t0 * l : 0;
        }
    }
    return { w: bw, s: bs, i: bi, past };
}

// Keep a driving thing attached to its own stretch of road
function locate(o) {
    let p = projectNear(o.col, o.row, o.pi || 0, 9);
    if (o.pi === undefined || Math.abs(p.w) > wallDist + 5 + pitExt(p.s, p.w)) p = projectNear(o.col, o.row, nearestRacePathIdxTo(o.col, o.row), 4);
    o.pi = p.i;
    o.w = p.w;
    o.s = p.s;
    o.deck = deckAt[p.i];
    return p;
}

// Distance to the centreline. With a car: to its own road. Without: to the
// nearest thing that needs room, on any level, for planting and building.
function roadDist(x, y, o) {
    if (o) return Math.abs(projectNear(x, y, o.pi || 0, 9).w);
    let d = groundDist(x, y);
    if (pit && d > halfW) {
        const q = roadInfo(x, y);
        d = Math.max(halfW, d - pitExt(q.s, q.w));
    }
    for (const b of bridges) {
        const [cx, cy] = racePath[b.c];
        if (Math.hypot(x - cx, y - cy) < b.half + wallDist + 12) d = Math.min(d, Math.abs(projectNear(x, y, b.c, Math.ceil(b.half / pathStep) + 4).w));
    }
    if (rail) d = Math.min(d, Math.abs(x - rail.x) + wallDist - 4);
    if (motor) d = Math.min(d, motorDist(x));
    return d;
}
function groundDist(x, y) {
    const fx = clamp(x / SDF_CELL - 0.5, 0, SDF_N - 1.001), fy = clamp(y / SDF_CELL - 0.5, 0, SDF_N - 1.001);
    const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy;
    const k = (iy * SDF_N + ix) * 4, r = SDF_N * 4;
    const a = Math.abs(sdf[k]), b = Math.abs(sdf[k + 4]), c = Math.abs(sdf[k + r]), d = Math.abs(sdf[k + r + 4]);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function roadInfo(x, y, o) {
    if (o) {
        const p = projectNear(x, y, o.pi || 0, 9);
        return { w: p.w, s: p.s, kerb: deckAt[p.i] ? 0 : pathKerb[p.i] };
    }
    const ix = clamp((x / SDF_CELL) | 0, 0, SDF_N - 1), iy = clamp((y / SDF_CELL) | 0, 0, SDF_N - 1);
    const k = (iy * SDF_N + ix) * 4;
    return { w: sdf[k], s: sdf[k + 1], kerb: sdf[k + 2] };
}
function onTarmac(x, y, o) {
    const q = roadInfo(x, y, o);
    return (o ? Math.abs(q.w) : roadDist(x, y)) < halfW + 0.9 || onPitTarmac(q.s, q.w) || onMotorway(x, y);
}

// Every place the road crosses itself: [earlier index, later index, |sin angle|, |cos angle|]
function findCrossings() {
    const n = racePath.length, out = [], W = 128, cells = new Map(), key = (x, y) => Math.floor(x / 2) + 8 + (Math.floor(y / 2) + 8) * W;
    racePath.forEach((p, i) => {
        const k = key(...p);
        if (cells.has(k)) cells.get(k).push(i);
        else cells.set(k, [i]);
    });
    for (let i = 0; i < n; i++) {
        const near = [], k = key(...racePath[i]);
        for (const o of [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1]) for (const j of cells.get(k + o) || []) if (j >= i + 40) near.push(j);
        for (const j of near.sort((a, b) => a - b)) {
            const a = racePath[i], c = racePath[j];
            if (Math.abs(a[0] - c[0]) > 1.2 || Math.abs(a[1] - c[1]) > 1.2 || n - (j - i) < 40) continue;
            const b = racePath[(i + 1) % n], d = racePath[(j + 1) % n];
            if (segmentsIntersect(...a, ...b, ...c, ...d)) out.push([i, j, Math.abs(pathT[i][0] * pathT[j][1] - pathT[i][1] * pathT[j][0]), Math.abs(pathT[i][0] * pathT[j][0] + pathT[i][1] * pathT[j][1])]);
        }
    }
    return out;
}

// Long-distance shape of the road: hills, then room made for whatever
// passes over, under or across it
function planRoad() {
    const n = racePath.length, own = currentLevel.pts[0].length > 2 && heightCurve(pointFracs(currentLevel.pts), currentLevel.pts.map((p) => p[2]));
    const keys = currentLevel.hills || [[0, 0]], m = keys.length;
    const nat = racePath.map((p) => naturalElev(p[0], p[1])), mean = nat.reduce((a, b) => a + b, 0) / n;
    let E = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / n;
        let k = m - 1;
        while (k > 0 && keys[k][0] > t) k--;
        const a = keys[k], b = keys[(k + 1) % m], t1 = b[0] <= a[0] ? b[0] + 1 : b[0];
        E[i] = Math.max(WATER_LEVEL + 1.3, (own ? own(t) : lerp(a[1], b[1], smooth(a[0], t1, t))) + (nat[i] - mean) * 0.3);
    }
    baseElev = E;
    E = smoothLoop(E, 16);
    // Alpine-style crests: long waves you can fly off at full speed
    const crest = currentLevel.look.crest || 0;
    if (crest) {
        const waves = Math.round(trackLen / 40);
        for (let i = 0; i < n; i++) {
            const straight = 1 - smooth(0.02, 0.06, Math.abs(pathCurv[i]));
            E[i] += crest * straight * (0.5 - 0.5 * Math.cos((i / n) * waves * Math.PI * 2));
        }
        E = smoothLoop(E, 6);
    }
    bridges = [];
    ramps = [];
    rail = null;
    const level = (c, e, flat, ease) => {
        for (let o = -Math.ceil((flat + ease) / pathStep); o <= (flat + ease) / pathStep; o++) {
            const i = (((c + o) % n) + n) % n;
            E[i] = lerp(e, E[i], smooth(flat, flat + ease, Math.abs(o) * pathStep));
        }
    };
    const bridge = (c, half, low) => bridges.push({ c, half, low, a: (c - Math.round(half / pathStep) + n) % n, b: (c + Math.round(half / pathStep)) % n });
    for (let [lo, up, sn, cs] of findCrossings()) {
        if (isFlipped(lo)) [lo, up] = [up, lo];
        const need = Math.max(0, BRIDGE_H - (E[up] - E[lo])), low = Math.max(WATER_LEVEL + 1.5, E[lo] - need * 0.45), half = Math.min(trackLen * 0.2, (wallDist * (1 + cs) + 4.5) / Math.max(0.3, sn));
        level(lo, low, wallDist + 3, 44);
        level(up, Math.max(E[up], low + BRIDGE_H), half + 5, 50);
        bridge(up, half, low);
    }
    if (currentLevel.rail) {
        const { x, jump, jumpY } = currentLevel.rail, cr = [];
        for (let i = 0; i < n; i++) if ((racePath[i][0] - x) * (racePath[(i + 1) % n][0] - x) <= 0 && racePath[i][0] !== x) cr.push(i);
        // home-made tracks say where they jump it, or that they don't at all
        const j = jump !== undefined ? cr[jump] : jumpY === null || !cr.length ? -1 : cr.reduce((a, b) => (Math.abs(racePath[b][1] - jumpY) < Math.abs(racePath[a][1] - jumpY) ? b : a));
        const e = Math.max(WATER_LEVEL + 1.5 + RAIL_CUT, j >= 0 ? E[j] : cr.length ? Math.min(...cr.map((c) => E[c])) - 4 : naturalElev(x, 100));
        rail = { x, z: e - RAIL_CUT, jump: j, crossings: cr, y0: 11, y1: MAP_SIZE - 11 };
        if (j >= 0) {
            level(j, e, 24, 40);
            ramps.push((j * pathStep - 6.8 + trackLen) % trackLen);
        }
        for (const c of cr) {
            if (c === j) continue;
            const sn = Math.abs(pathT[c][0]), cs = Math.abs(pathT[c][1]), half = Math.min(trackLen * 0.2, (6.8 + wallDist * cs) / Math.max(0.3, sn));
            level(c, Math.max(E[c], rail.z + BRIDGE_H), half + 5, 50);
            bridge(c, half, rail.z);
        }
    }
    if (currentLevel.ramp) {
        const i = Math.round(currentLevel.ramp * n);
        level(i, E[i], 20, 36);
        ramps.push(i * pathStep);
    }
    for (const [x, y] of currentLevel.jumps || []) {
        const i = nearestRacePathIdxTo(x, y);
        level(i, E[i], 20, 36);
        ramps.push(i * pathStep);
    }
    planMotorway(E);
    deckAt = new Uint8Array(n);
    bridges.forEach((b, k) => {
        for (let i = b.a; i !== b.b; i = (i + 1) % n) deckAt[i] = k + 1;
        deckAt[b.b] = k + 1;
    });
    pathElev = E;
}

// Rolling land from the level seed; keeps going forever outside the map
function naturalElev(x, y) {
    const amp = currentLevel.amp ?? 1, lift = currentLevel.lift ?? 0;
    const h = clamp(noise(x * 0.02, y * 0.02, 5) * amp + lift, 0, 1);
    let e = h * MAX_ELEVATION;
    const look = currentLevel.look;
    const dx = x - 100, dy = y - 100, r = Math.hypot(dx, dy);
    if (look.sea) {
        // the coast: land falls away beyond a wandering shoreline
        const along = (-dx - dy) * 0.7071 + (noise(x * 0.012 + 40, y * 0.012, 3) - 0.5) * 60;
        const t = smooth(52, 100, along);
        e = lerp(e + 1.2 * (1 - t), -6, t);
        if (t > 0.5) return e;
    }
    const out = smooth(95, 420, r);
    if (out > 0) {
        const ridge = 1 - Math.abs(noise(x * 0.006 + 9, y * 0.006 + 3, 5) * 2 - 1) * 2.2;
        const m = look.mountains;
        let up = Math.max(0, ridge) * m.h * out + m.base * out;
        if (m.mesa) {
            const q = up / m.mesa;
            up = (Math.floor(q) + smooth(0.25, 0.6, q - Math.floor(q))) * m.mesa;
        }
        e += up;
    }
    return e;
}

function buildHeights() {
    const n = racePath.length;
    const E = pathElev;
    // signed height of the banked edge: gentle bends lean too, the limit follows road
    // width, and it eases in and out along the track so cars aren't thrown into the air
    const leanMax = halfW * 1.05;
    const lean = smoothLoop(pathCurv.map((k) => leanMax * Math.tanh((k * 120) / leanMax)).map((k, i) => (deckNear(i, 26) || (pit && pitDs(i * pathStep) < PIT.len) || byMotorway(racePath[i][0], wallDist + 6) ? 0 : k)), 14);
    // how far each point is from the next bridge, ahead and behind
    const ahead = new Float32Array(n).fill(99), behind = new Float32Array(n).fill(99);
    for (let i = 0; i < n; i++) if (deckAt[i]) for (let o = 1; o < 60; o++) {
        ahead[(i - o + n) % n] = Math.min(ahead[(i - o + n) % n], o * pathStep);
        behind[(i + o) % n] = Math.min(behind[(i + o) % n], o * pathStep);
    }

    const N2 = HN * HN;
    const dmin = new Float32Array(N2).fill(1e9), acc = new Float32Array(N2), wsum = new Float32Array(N2);
    const R0 = 21;
    const splat = (fn) => {
        for (let i = 0; i < n; i++) {
            if (deckAt[i]) continue;
            const [px, py] = racePath[i], [tx, ty] = pathT[i], ends = ahead[i] < 40 || behind[i] < 40;
            const R = pit && pitDs(i * pathStep) < PIT.len ? R0 + PIT.ext + 3 : R0, Rc = Math.ceil(R / HCELL);
            const cx = Math.round(px / HCELL), cy = Math.round(py / HCELL);
            for (let y = Math.max(0, cy - Rc); y <= Math.min(HN - 1, cy + Rc); y++)
                for (let x = Math.max(0, cx - Rc); x <= Math.min(HN - 1, cx + Rc); x++) {
                    const dx = x * HCELL - px, dy = y * HCELL - py, d2 = dx * dx + dy * dy;
                    if (d2 >= R * R) continue;
                    // ground beyond a bridge end belongs to whatever runs below
                    if (ends) {
                        const al = dx * tx + dy * ty, past = Math.max(0, al - ahead[i], -al - behind[i]);
                        fn(y * HN + x, i, dx, dy, past ? Math.pow(Math.sqrt(d2) + past * 1.5, 2) : d2);
                    } else fn(y * HN + x, i, dx, dy, d2);
                }
        }
    };
    splat((k, i, dx, dy, d2) => {
        if (d2 < dmin[k]) dmin[k] = d2;
    });
    splat((k, i, dx, dy, d2) => {
        const ex = d2 - dmin[k];
        // crisp on the road, softer out where two legs share a hillside
        const out = pit && dmin[k] > 300 ? 9 : Math.max(0, Math.sqrt(dmin[k]) - halfW - 1), soft = 9 + out * out * 5;
        if (ex > soft * 4.5) return;
        const w = Math.exp(-ex / soft);
        const lat = dx * pathN[i][0] + dy * pathN[i][1];
        // outside of the corner climbs, like a proper banked bend
        const outs = clamp((-Math.sign(lean[i]) * lat) / halfW, 0, 1.2);
        const bank = Math.abs(lean[i]) * Math.pow(outs, 1.5) * (1 - smooth(halfW + 1, halfW + 9, Math.abs(lat)));
        acc[k] += w * (E[i] + bank);
        wsum[k] += w;
    });
    hGrid = new Float32Array(N2);
    for (let y = 0; y < HN; y++)
        for (let x = 0; x < HN; x++) {
            const k = y * HN + x, wx = x * HCELL, wy = y * HCELL;
            const nat = naturalElev(wx, wy);
            if (!wsum[k]) {
                hGrid[k] = nat;
                continue;
            }
            const d = Math.sqrt(dmin[k]), info = roadInfo(wx, wy);
            let e = lerp(acc[k] / wsum[k], nat, smooth(halfW + 3, R0 - 0.5, d - pitExt(info.s, info.w)));
            if (d < halfW + 0.6)
                for (const lip of ramps) {
                    let ds = info.s - lip;
                    if (ds > trackLen / 2) ds -= trackLen;
                    if (ds < -trackLen / 2) ds += trackLen;
                    if (ds > -9 && ds <= 0) {
                        e += rampLift(ds, d);
                    }
                }
            hGrid[k] = e;
        }
    if (rail) carveRail();
    if (motor) carveMotorway();
}
// Lay the line through the land: cuttings, banks and a hill at each tunnel
function carveRail() {
    for (let y = 0; y < HN; y++)
        for (let x = Math.max(0, Math.floor((rail.x - 16) / HCELL)); x < Math.min(HN, (rail.x + 16) / HCELL); x++) {
            const k = y * HN + x, wy = y * HCELL, dr = Math.abs(x * HCELL - rail.x), e = hGrid[k];
            const inside = Math.max(rail.y0 - wy, wy - rail.y1);
            if (inside > 0) hGrid[k] = Math.max(e, lerp(rail.z + 12, e, Math.max(smooth(5, 15, dr), smooth(7, 11, inside))));
            else hGrid[k] = lerp(rail.z, e, smooth(2.2, 2.2 + clamp(Math.abs(e - rail.z) * 0.36, 1.7, 4.2), dr));
        }
}

// Elevation of the driving surface (elevation units)
function getTerrainHeight(c, r, o) {
    if (o && bridges.length) {
        const p = projectNear(c, r, o.pi || 0, 9);
        if (deckAt[p.i]) return deckElev(p.s);
    }
    return Math.max(rawHeight(c, r), WATER_LEVEL);
}
function deckElev(s) {
    const n = racePath.length, f = s / pathStep, i = Math.floor(f);
    return lerp(pathElev[i % n], pathElev[(i + 1) % n], f - i);
}
// Is this car on the road that passes below a bridge, right underneath it?
// Its own height tells: the ramps up to a bridge are level with the deck.
const underBridge = (o) => !o.deck && bridges.some((b) => (!rail || b.low !== rail.z) && pathElev[o.pi] < pathElev[b.c] - BRIDGE_H * 0.6 &&
    Math.hypot(o.col - racePath[b.c][0], o.row - racePath[b.c][1]) < wallDist + 7);
const deckNear = (i, d) => bridges.some((b) => {
    const n = racePath.length, k = Math.abs(i - b.c);
    return Math.min(k, n - k) * pathStep < b.half + d;
});
function rawHeight(c, r) {
    const fx = clamp(c / HCELL, 0, HN - 1.001), fy = clamp(r / HCELL, 0, HN - 1.001);
    const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, k = iy * HN + ix;
    const a = hGrid[k], b = hGrid[k + 1], d = hGrid[k + HN], e = hGrid[k + HN + 1];
    // split along the same diagonal as the terrain mesh
    return u + v < 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v);
}
const worldY = (c, r) => rawHeight(c, r) * HS;

// Shape of a jump ramp: ds = distance past the lip, d = distance off centre
function rampLift(ds, d) {
    const t = Math.min(1, (ds + 9) / 9), over = Math.max(0, ds) * 0.72;
    return (4.6 * t * t * (1.6 - 0.6 * t) + over) * (1 - smooth(halfW - 1.5, halfW - 0.6, Math.abs(d)));
}

// Launch impulse of the jump ramps
function rampAt(o) {
    if (!ramps.length || Math.abs(o.w) > halfW - 0.6) return 0;
    const s = o.s;
    for (const lip of ramps) {
        let ds = s - lip;
        if (ds > trackLen / 2) ds -= trackLen;
        if (ds < -trackLen / 2) ds += trackLen;
        if (ds > -1.3 && ds <= 0.3) return 9;
    }
    return 0;
}

function gateOk(i) {
    const [x, y] = racePath[i];
    return bridges.every((b) => Math.hypot(x - racePath[b.c][0], y - racePath[b.c][1]) > b.half + wallDist) &&
        ramps.every((l) => Math.abs(l / pathStep - i) > 60) && (!rail || Math.abs(x - rail.x) > 12);
}
function placeCheckpoints(count) {
    checkpoints = [];
    const n = racePath.length;
    for (let c = 0; c < count; c++) {
        let i = Math.round((c / count) * n) % n;
        // the one before may have been moved past this spot: they must stay in order
        if (c) i = Math.max(i, checkpoints[c - 1].idx + 12);
        // keep gates off bridges, jumps and the line, where legs overlap
        for (let k = 0; k < 40 && c && !gateOk(i); k++) i = (i + 6) % n;
        checkpoints.push({
            idx: i, col: racePath[i][0], row: racePath[i][1],
            nx: pathN[i][0], ny: pathN[i][1], dPos: wallDist + pitExt(i * pathStep, 1), dNeg: wallDist + pitExt(i * pathStep, -1),
        });
    }
    race.totalCheckpoints = checkpoints.length;
}

// Two-by-two grid behind the line, laid out along the road
const FIELD = 8, RIVALS = FIELD - 1; // cars in a race
const gridOf = (gap, row) => Array.from({ length: FIELD }, (_, i) => [-4.5 - (i % 2) * gap - (i >> 1) * row, i % 2 ? -1 : 1]);
const GRID_SLOTS = gridOf(2, 5.5), LONG_SLOTS = gridOf(4.5, 9);
const gridSlots = () => (caravansOn ? LONG_SLOTS : GRID_SLOTS); // caravans need room
function getStartFormation() {
    const n = racePath.length;
    return gridSlots().map(([s, side]) => {
        const i = (Math.round(s / pathStep) + n) % n, o = side * halfW * 0.36;
        return {
            col: racePath[i][0] + pathN[i][0] * o, row: racePath[i][1] + pathN[i][1] * o,
            angle: Math.atan2(pathT[i][1], pathT[i][0]), idx: i,
        };
    });
}

function generateWorld(seed) {
    noise = createNoise(seed);
    halfW = (currentLevel.trackWidth || 7) + 0.5;
    wallDist = halfW + VERGE;
    buildPath();
    buildRacingLine();
    planRoad();
    placePit();
    placePads();
    buildSDF();
    buildHeights();
    placeCheckpoints(12);
    resetTow();
    resetTraffic();
}
