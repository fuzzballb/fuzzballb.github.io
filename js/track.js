"use strict";
// ── Track + terrain generation ─────────────────────────────────────────
// Same seeds and waypoints as the original game, so every layout is
// familiar, but the road is now an analytic ribbon: a distance field
// gives exact edges, and heights are continuous instead of tile steps.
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
let raceLine = null; // racing-line lateral offset per path point
let lineSpeed = null; // cornering-limited speed per path point (relative to grip)
let pathStep = 0.5;
let trackLen = 0;
let halfW = 7.5;
let wallDist = 11;
let sdf = null; // Float32 [w, s, kerb, line] * SDF_N^2
let hGrid = null; // Float32 HN*HN elevations
let ramps = []; // [{s}] lip positions (arc length)
let crossing = null; // [x, y] of a figure-8 crossing
let checkpoints = [];

const FINISH_WINDOW_MS = 10000;
const race = {
    lap: 0, totalLaps: 3, lapStartTime: 0, bestTime: Infinity,
    nextCheckpoint: 0, checkpointsPassed: 0, totalCheckpoints: 0,
    raceStarted: false, raceStartAbsolute: 0, firstFinishTime: 0,
    finished: false, results: [], newRecord: false, playerPos: 1, carCount: 4,
};
const startLineIdx = 0; // the path now always starts on the finish line
let playerPathIdx = 0;
const wrongWay = { acc: 0, show: false };

function makeTrackWaypoints() {
    // Generate random waypoints using a proper seeded PRNG
    const cx = MAP_SIZE / 2,
        cy = MAP_SIZE / 2;

    // Simple LCG seeded random (independent of noise)
    let _seed =
        Math.abs(Math.floor(noise(50.5, 50.5) * 2147483647)) || 1;
    function srand() {
        _seed = (_seed * 16807) % 2147483647;
        return _seed / 2147483647;
    }

    // Waypoint count / size / style come from the level definition
    const numWP = currentLevel.numWP || 7 + Math.floor(srand() * 6);
    const waypoints = [];
    const baseRadius = currentLevel.radius || 35 + srand() * 15;
    const isFigure8 =
        currentLevel.style === "fig8"
            ? true
            : currentLevel.style === "loop"
              ? false
              : srand() > 0.55;

    if (isFigure8) {
        // Figure-8: two large lobes
        const lobeR = 34 + srand() * 15; // larger lobes
        const lobeOff = 32 + srand() * 12; // wider separation
        const rot = srand() * Math.PI * 2;
        const cosR = Math.cos(rot),
            sinR = Math.sin(rot);
        const pts8 = 12 + Math.floor(srand() * 4);
        for (let i = 0; i < pts8; i++) {
            const t = (i / pts8) * Math.PI * 2;
            // Lemniscate-like shape with bigger lobes
            const rawX = Math.cos(t) * lobeOff;
            const rawY = Math.sin(t) * Math.cos(t) * lobeR * 2;
            const jitter = 1 + srand() * 2;
            const jAngle = srand() * Math.PI * 2;
            const wx =
                cx +
                cosR * rawX -
                sinR * rawY +
                Math.cos(jAngle) * jitter;
            const wy =
                cy +
                sinR * rawX +
                cosR * rawY +
                Math.sin(jAngle) * jitter;
            waypoints.push([
                Math.max(14, Math.min(MAP_SIZE - 14, wx)),
                Math.max(14, Math.min(MAP_SIZE - 14, wy)),
            ]);
        }
    } else {
        // Regular loop with randomized radius per waypoint
        for (let i = 0; i < numWP; i++) {
            const angle = (i / numWP) * Math.PI * 2;
            const r = baseRadius + (srand() - 0.5) * 28;
            const jx = (srand() - 0.5) * 8;
            const jy = (srand() - 0.5) * 8;
            waypoints.push([
                Math.max(
                    14,
                    Math.min(
                        MAP_SIZE - 14,
                        cx + Math.cos(angle) * r + jx,
                    ),
                ),
                Math.max(
                    14,
                    Math.min(
                        MAP_SIZE - 14,
                        cy + Math.sin(angle) * r + jy,
                    ),
                ),
            ]);
        }
    }
    return waypoints;
}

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
function openCorners(p) {
    const n = p.length, kMax = 1 / (halfW + 3.5);
    for (let it = 0; it < 400; it++) {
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
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        let a = 0;
        for (let j = -r; j <= r; j++) a += k[j + r] * v[(i + j + n * 4) % n];
        out[i] = a / sum;
    }
    return out;
}

function buildPath() {
    racePath = resamplePath(buildSplinePath(makeTrackWaypoints()));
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
    pathKerb = smoothLoop(pathCurv.map((c) => (Math.abs(c) > 0.02 ? 1 : 0)), 3);
    sdf = new Float32Array(SDF_N * SDF_N * 4);
    const best = new Float32Array(SDF_N * SDF_N).fill(1e9);
    const R = Math.ceil(SDF_R / SDF_CELL);
    // Coarse seeding every 4th point, then exact projection on the segment
    const own = new Int16Array(SDF_N * SDF_N).fill(-1);
    for (let i = 0; i < n; i += 3) {
        const px = racePath[i][0], py = racePath[i][1];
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
            sdf[o + 1] = 0;
            continue;
        }
        const x = ((k % SDF_N) + 0.5) * SDF_CELL, y = (((k / SDF_N) | 0) + 0.5) * SDF_CELL;
        const p = projectNear(x, y, own[k], 4);
        sdf[o] = p.w;
        sdf[o + 1] = p.s;
        const i0 = Math.floor(p.s / pathStep) % n;
        sdf[o + 2] = pathKerb[i0];
        sdf[o + 3] = raceLine[i0];
    }
}

// Exact projection on the centreline around index i0
function projectNear(x, y, i0, win) {
    const n = racePath.length;
    let bd = 1e9, bw = 0, bs = 0, bi = i0;
    for (let o = -win; o < win; o++) {
        const i = (i0 + o + n) % n, a = racePath[i], b = racePath[(i + 1) % n];
        const ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1;
        const t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / l2, 0, 1);
        const dx = x - a[0] - ex * t, dy = y - a[1] - ey * t, d = dx * dx + dy * dy;
        if (d < bd) {
            bd = d;
            const l = Math.sqrt(l2);
            bw = Math.sign((dx * -ey + dy * ex) / l) * Math.sqrt(d);
            bs = (i + t) * pathStep;
            bi = i;
        }
    }
    return { w: bw, s: bs, i: bi };
}

// Unsigned distance to the nearest centreline, bilinear
function roadDist(x, y) {
    const fx = clamp(x / SDF_CELL - 0.5, 0, SDF_N - 1.001), fy = clamp(y / SDF_CELL - 0.5, 0, SDF_N - 1.001);
    const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy;
    const k = (iy * SDF_N + ix) * 4, r = SDF_N * 4;
    const a = Math.abs(sdf[k]), b = Math.abs(sdf[k + 4]), c = Math.abs(sdf[k + r]), d = Math.abs(sdf[k + r + 4]);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function roadInfo(x, y) {
    const ix = clamp((x / SDF_CELL) | 0, 0, SDF_N - 1), iy = clamp((y / SDF_CELL) | 0, 0, SDF_N - 1);
    const k = (iy * SDF_N + ix) * 4;
    return { w: sdf[k], s: sdf[k + 1], kerb: sdf[k + 2] };
}
const onTarmac = (x, y) => roadDist(x, y) < halfW + 0.9;

function findCrossing() {
    const n = racePath.length, minSep = Math.max(20, Math.floor(n / 6));
    let best = null, bd = 16;
    for (let i = 0; i < n; i++)
        for (let j = i + minSep; j < n; j++) {
            if (n - (j - i) < minSep) continue;
            const dx = racePath[i][0] - racePath[j][0], dy = racePath[i][1] - racePath[j][1];
            const d = dx * dx + dy * dy;
            if (d < bd) {
                bd = d;
                best = [i, j];
            }
        }
    return best;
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
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++)
        raw[i] = Math.max(WATER_LEVEL + 1.1, naturalElev(racePath[i][0], racePath[i][1]));
    let E = smoothLoop(raw, 14);
    // Alpine-style crests: long waves you can fly off at full speed
    const crest = currentLevel.look.crest || 0;
    if (crest) {
        const waves = Math.round(trackLen / 32);
        for (let i = 0; i < n; i++) {
            const straight = 1 - smooth(0.02, 0.06, Math.abs(pathCurv[i]));
            E[i] += crest * (0.35 + 0.65 * straight) * (0.5 - 0.5 * Math.cos((i / n) * waves * Math.PI * 2));
        }
        E = smoothLoop(E, 4);
    }
    const cross = findCrossing();
    crossing = null;
    ramps = [];
    if (cross) {
        const [a, b] = cross;
        crossing = [(racePath[a][0] + racePath[b][0]) / 2, (racePath[a][1] + racePath[b][1]) / 2];
        const m = (E[a] + E[b]) / 2;
        for (const c of cross) {
            for (let o = -70; o <= 70; o++) {
                const i = (c + o + n) % n;
                E[i] = lerp(m, E[i], smooth(26, 70, Math.abs(o)));
            }
            ramps.push((c * pathStep - 13 + trackLen) % trackLen);
        }
    }
    pathElev = E;
    // signed height of the banked edge: gentle bends lean too, the limit follows road
    // width, and it eases in and out along the track so cars aren't thrown into the air
    const leanMax = halfW * 1.05;
    const lean = smoothLoop(pathCurv.map((k) => leanMax * Math.tanh((k * 120) / leanMax)), 14);

    const N2 = HN * HN;
    const dmin = new Float32Array(N2).fill(1e9), acc = new Float32Array(N2), wsum = new Float32Array(N2);
    const R = 21, Rc = Math.ceil(R / HCELL);
    const splat = (fn) => {
        for (let i = 0; i < n; i++) {
            const [px, py] = racePath[i];
            const cx = Math.round(px / HCELL), cy = Math.round(py / HCELL);
            for (let y = Math.max(0, cy - Rc); y <= Math.min(HN - 1, cy + Rc); y++)
                for (let x = Math.max(0, cx - Rc); x <= Math.min(HN - 1, cx + Rc); x++) {
                    const dx = x * HCELL - px, dy = y * HCELL - py, d2 = dx * dx + dy * dy;
                    if (d2 < R * R) fn(y * HN + x, i, dx, dy, d2);
                }
        }
    };
    splat((k, i, dx, dy, d2) => {
        if (d2 < dmin[k]) dmin[k] = d2;
    });
    splat((k, i, dx, dy, d2) => {
        const ex = d2 - dmin[k];
        if (ex > 40) return;
        const w = Math.exp(-ex / 9);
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
            const d = Math.sqrt(dmin[k]);
            let e = lerp(acc[k] / wsum[k], nat, smooth(halfW + 3, R - 0.5, d));
            const info = roadInfo(wx, wy);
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
}

// Elevation of the driving surface (elevation units)
function getTerrainHeight(c, r) {
    return Math.max(rawHeight(c, r), WATER_LEVEL);
}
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
function rampAt(x, y) {
    if (!ramps.length || roadDist(x, y) > halfW - 0.6) return 0;
    const s = roadInfo(x, y).s;
    for (const lip of ramps) {
        let ds = s - lip;
        if (ds > trackLen / 2) ds -= trackLen;
        if (ds < -trackLen / 2) ds += trackLen;
        if (ds > -1.3 && ds <= 0.3) return 9;
    }
    return 0;
}

function placeCheckpoints(count) {
    checkpoints = [];
    const n = racePath.length;
    for (let c = 0; c < count; c++) {
        let i = Math.round((c / count) * n) % n;
        // keep gates off the crossing, where two legs overlap
        if (crossing && Math.hypot(racePath[i][0] - crossing[0], racePath[i][1] - crossing[1]) < 18) i = (i + 40) % n;
        checkpoints.push({
            idx: i, col: racePath[i][0], row: racePath[i][1],
            nx: pathN[i][0], ny: pathN[i][1], dPos: wallDist, dNeg: wallDist,
        });
    }
    race.totalCheckpoints = checkpoints.length;
}

// Two-by-two grid behind the line, laid out along the road
const GRID_SLOTS = [[-4.5, 1], [-6.5, -1], [-10, 1], [-12, -1]];
function getStartFormation() {
    const n = racePath.length;
    return GRID_SLOTS.map(([s, side]) => {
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
    buildSDF();
    buildHeights();
    placeCheckpoints(clamp(currentLevel.numWP + 2, 8, 12));
}

// Centreline only, for the track-select thumbnails
function layoutOf(level) {
    const saved = currentLevel;
    currentLevel = level;
    halfW = level.trackWidth + 0.5;
    noise = createNoise(level.seed);
    buildPath();
    const pts = racePath.map((p) => [...p]);
    currentLevel = saved;
    return { pts, len: trackLen };
}
