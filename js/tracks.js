"use strict";
// ── Home-made tracks: data, checks, storage, sharing ───────────────────
// A track is plain data. Everything on the map is stored by place, not by
// distance round the lap, so it stays put while the road is edited:
// pts [x, y, height], first one on the finish line; jumps [x, y]; flips
// [x, y] of crossings where the earlier leg goes over; rail {x, jumpY}.
const THEMES = [[1976, "Summer meadow"], [8311, "Seaside"], [4242, "Red desert"], [7007, "Alps"], [5150, "Misty pines"], [9099, "Sunset"], [2201, "Night city"], [3303, "Snow"], [6066, "Outskirts"], [7707, "Off-road"]];
const PT_MIN = 4, PT_MAX = 80, H_MIN = 5, H_MAX = 45;
let customTracks = []; // playable levels made from the stored data
const allTracks = () => LEVELS.concat(customTracks);
const trackIndex = () => allTracks().indexOf(currentLevel);
const trackKey = (l) => (l.custom ? l.id + "_" + l.hash : l.seed + (l.rev || "")); // rev: the layout has changed
const recKey = (l) => (weaponsOn ? "turbo_" : "") + (pitsOn ? "pit_" : "rec3_") + trackKey(l); // turbo pads make for quicker laps
// Best finishing place on a track in any race with rivals, or 0
const bestPlace = (l) => clamp(Math.round(+loadPref("place_" + trackKey(l), "0")) || 0, 0, FIELD);

const num = (v, a, b, d) => (typeof v === "number" && isFinite(v) ? clamp(v, a, b) : d);
const round1 = (v) => Math.round(v * 10) / 10;
// Whatever comes in (storage, a pasted link), only sane values come out
function cleanTrack(t) {
    if (!t || typeof t !== "object" || !Array.isArray(t.pts)) throw new Error("not a track");
    const place = (p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]);
    const xy = (p) => [round1(clamp(+p[0], 0, MAP_SIZE)), round1(clamp(+p[1], 0, MAP_SIZE))];
    const pts = t.pts.filter(place).slice(0, PT_MAX).map((p) => [...xy(p), round1(num(p[2], H_MIN, H_MAX, 10))]);
    if (pts.length < PT_MIN) throw new Error("too few points");
    const some = (a) => (Array.isArray(a) ? a.filter(place).slice(0, 12).map(xy) : []);
    return {
        id: /^[a-z0-9]{4,16}$/.test(t.id) ? t.id : newTrackId(),
        name: String(t.name ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 18) || "My track",
        look: THEMES.some((q) => q[0] === t.look) ? t.look : THEMES[0][0],
        seed: Math.round(num(t.seed, 1, 999999, 1976)),
        width: num(t.width, 5, 8, 6.5), laps: Math.round(num(t.laps, 1, 9, 3)),
        pace: num(t.pace, 12, 18, 14), grip: num(t.grip, 0.4, 1, 1),
        pts, jumps: some(t.jumps), flips: some(t.flips),
        rail: t.rail && isFinite(t.rail.x) ? { x: round1(clamp(+t.rail.x, 20, 180)), jumpY: typeof t.rail.jumpY === "number" ? num(t.rail.jumpY, 0, MAP_SIZE, 100) : null } : null,
    };
}
const newTrackId = () => "t" + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6).padEnd(4, "0");
function hashOf(d) {
    let h = 5381;
    for (const c of JSON.stringify([d.look, d.seed, d.width, d.grip, d.pts, d.jumps, d.flips, d.rail])) h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0;
    return h.toString(36);
}
// Data -> the same kind of object the built-in levels are
function levelFrom(d) {
    const base = LEVELS.find((l) => l.seed === d.look);
    return {
        custom: true, id: d.id, hash: hashOf(d), data: d, name: d.name, desc: "Your own track", seed: d.seed, laps: d.laps,
        pts: d.pts, jumps: d.jumps, flips: d.flips, rail: d.rail, trackWidth: d.width, amp: base.amp, lift: base.lift,
        aiSpeed: d.pace, gripMul: d.grip, look: LOOKS[d.look],
    };
}
// A built-in track as a starting point
function dataFrom(level) {
    const f = pointFracs(level.pts), h = withTrack(level, () => {
        planRoad();
        return f.map((t) => baseElev[Math.floor(t * racePath.length)]);
    });
    const plan = planOf(level), at = (i) => plan.pts[i];
    return cleanTrack({
        name: nice(level.name).slice(0, 13) + " copy", look: level.world, seed: level.seed, width: level.trackWidth, laps: level.laps, pace: level.aiSpeed, grip: level.gripMul,
        pts: layoutPts(level).map((p, i) => [p[0], p[1], h[i]]), jumps: level.jumps || (level.ramp ? [at(Math.round(level.ramp * plan.pts.length))] : []), flips: [],
        rail: plan.rail && { x: plan.rail.x, jumpY: plan.rail.jump < 0 ? null : at(plan.rail.jump)[1] },
    });
}

// ── heights ──
// How far round the lap each road point sits
function pointFracs(pts) {
    const raw = buildSplinePath(pts), acc = [0];
    for (let i = 1; i <= raw.length; i++) acc.push(acc[i - 1] + Math.hypot(raw[i % raw.length][0] - raw[i - 1][0], raw[i % raw.length][1] - raw[i - 1][1]));
    return pts.map((_, i) => acc[i * 40] / (acc[raw.length] || 1));
}
// Smooth closed curve through the point heights, without overshooting them
function heightCurve(ts, hs) {
    const n = ts.length, gap = (k) => Math.max(1e-4, (k === n - 1 ? 1 + ts[0] : ts[k + 1]) - ts[k]);
    const d = hs.map((h, k) => (hs[(k + 1) % n] - h) / gap(k));
    const m = hs.map((_, k) => {
        const a = d[(k - 1 + n) % n], b = d[k];
        return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    return (t) => {
        let k = n - 1;
        while (k > 0 && ts[k] > t) k--;
        const g = gap(k), u = clamp((t - ts[k]) / g, 0, 1), v = u * u * (3 - 2 * u), j = (k + 1) % n;
        return hs[k] * (1 - v) + hs[j] * v + g * u * (1 - u) * (m[k] * (1 - u) - m[j] * u);
    };
}

// ── planning without touching the world that's on screen ──
function withTrack(level, fn) {
    const lane = pit;
    pit = null;
    const keep = [currentLevel, noise, halfW, wallDist, racePath, pathT, pathN, pathCurv, pathElev, pathStep, trackLen, bridges, ramps, rail, deckAt, motor];
    try {
        currentLevel = level;
        noise = createNoise(level.seed);
        halfW = level.trackWidth + 0.5;
        wallDist = halfW + VERGE;
        buildPath();
        return fn();
    } finally {
        pit = lane;
        [currentLevel, noise, halfW, wallDist, racePath, pathT, pathN, pathCurv, pathElev, pathStep, trackLen, bridges, ramps, rail, deckAt, motor] = keep;
    }
}
// A loop far too big or small to plan: just enough to draw it and say so
function roughPlan(level) {
    const src = level.data.pts, pts = [], elev = [];
    src.forEach((a, i) => {
        const b = src[(i + 1) % src.length], m = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let k = 0; k < m; k++) {
            pts.push([lerp(a[0], b[0], k / m), lerp(a[1], b[1], k / m)]);
            elev.push(lerp(a[2], b[2], k / m));
        }
    });
    const n = pts.length, T = pts.map((p, i) => {
        const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return l ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : [1, 0];
    });
    const len = roughLength(src), halfW = level.trackWidth + 0.5;
    return { pts, T, N: T.map(([x, y]) => [-y, x]), elev, step: Math.max(0.5, len / n), len, halfW, wallDist: halfW + VERGE, bridges: [], ramps: [], rail: null, deckAt: new Uint8Array(n), cross: [],
        issues: [{ bad: true, at: pts[0], text: len < 240 ? "The lap is too short. Make it bigger." : "The lap is too long. Keep it under 2.2 km." }] };
}
const roughLength = (p) => p.reduce((s, a, i) => s + Math.hypot(a[0] - p[(i + 1) % p.length][0], a[1] - p[(i + 1) % p.length][1]), 0);
function planOf(level) {
    if (level.custom) {
        const l = roughLength(level.data.pts);
        if (l < 160 || l > 2400) return roughPlan(level);
    }
    return withTrack(level, () => {
        planRoad();
        const cross = findCrossings().map(([i, j, sn]) => {
            const up = deckAt[i] && !deckAt[j] ? i : deckAt[j] && !deckAt[i] ? j : isFlipped(i) ? i : j;
            return { up, lo: up === i ? j : i, sn, at: racePath[i] };
        });
        return { pts: racePath, T: pathT, N: pathN, elev: pathElev, step: pathStep, len: trackLen, halfW, wallDist, bridges, ramps, rail, deckAt, cross, issues: checkTrack(cross) };
    });
}
// Everything that would make a track break or feel broken, with the place
// it happens. `bad` ones must be fixed before racing; the rest is advice.
function checkTrack(cross) {
    const n = racePath.length, out = [], S = pathStep, apart = (i, j) => Math.min(Math.abs(i - j), n - Math.abs(i - j)) * S;
    const say = (bad, i, text) => out.push({ bad, at: racePath[((i % n) + n) % n], text });
    const worst = (f) => {
        let b = -Infinity, k = 0;
        for (let i = 0; i < n; i++) {
            const v = f(i);
            if (v > b) [b, k] = [v, i];
        }
        return [b, k];
    };
    const bendy = (i, from, to) => {
        let m = 0;
        for (let o = Math.round(from / S); o <= to / S; o++) m = Math.max(m, Math.abs(pathCurv[(i + o + n * 2) % n]));
        return m;
    };
    if (trackLen < 240) say(true, 0, "The lap is too short. Make it bigger.");
    if (trackLen > 1500) say(true, 0, "The lap is too long. Keep it under 2.2 km.");
    const [edge, ei] = worst((i) => -Math.min(racePath[i][0], racePath[i][1], MAP_SIZE - racePath[i][0], MAP_SIZE - racePath[i][1]));
    if (-edge < wallDist + 2) say(true, ei, "The road is too close to the edge of the map.");
    const [tight, ti] = worst((i) => Math.abs(pathCurv[i]));
    if (tight > 1 / (halfW + 1.2)) say(true, ti, "This corner is too tight. Spread its points out.");

    // legs that run into each other
    const nearX = (i) => bridges.some((b) => Math.hypot(racePath[i][0] - racePath[b.c][0], racePath[i][1] - racePath[b.c][1]) < b.half + 14);
    const hug = [];
    for (let i = 0; i < n; i += 3) for (let j = i + 3; j < n; j += 3) {
        const dx = racePath[i][0] - racePath[j][0], dy = racePath[i][1] - racePath[j][1];
        if (dx > 23 || dx < -23 || dy > 23 || dy < -23) continue;
        const d = Math.hypot(dx, dy);
        if (d < wallDist * 2 - 0.5 && apart(i, j) > Math.max(50, wallDist * 4.6) && !(nearX(i) && nearX(j))) hug.push([d, i]);
    }
    hug.sort((a, b) => a[0] - b[0]);
    const spots = [];
    for (const [, i] of hug) if (spots.length < 3 && spots.every((k) => Math.hypot(racePath[i][0] - racePath[k][0], racePath[i][1] - racePath[k][1]) > 40)) spots.push(i);
    for (const i of spots) say(true, i, "Two parts of the road are too close together.");

    // bridges
    for (const c of cross) {
        if (c.sn < 0.5) say(true, c.lo, "The roads cross at too shallow an angle. Cross more squarely.");
        else if (pathElev[c.up] - pathElev[c.lo] < BRIDGE_H - 1.6 || deckAt[c.lo]) say(true, c.lo, "No room for this bridge. Move it away from the other bridges or jumps.");
    }
    for (let a = 0; a < bridges.length; a++) for (let b = a + 1; b < bridges.length; b++)
        if (apart(bridges[a].c, bridges[b].c) < bridges[a].half + bridges[b].half + 10) say(true, bridges[b].c, "Two bridges are too close together.");
    // each corner of a bridge end needs solid ground, clear of what runs below
    const lane = halfW - 1.5, hangs = (b, gap) => [b.a, b.b].some((i) => [-lane, 0, lane].some((o) => gap(racePath[i][0] + pathN[i][0] * o, racePath[i][1] + pathN[i][1] * o)));
    for (const b of bridges) {
        const c = cross.find((q) => q.up === b.c), m = Math.round(60 / S);
        const bad = c ? hangs(b, (x, y) => {
            for (let o = -m; o <= m; o += 2) {
                const p = racePath[(c.lo + o + n * 2) % n];
                if (Math.hypot(p[0] - x, p[1] - y) < wallDist + 2) return true;
            }
        }) : rail && hangs(b, (x) => Math.abs(x - rail.x) < 5.5);
        if (bad) say(true, b.c, "The road bends too much on this bridge. Make it straighter.");
    }
    const [steep, si] = worst((i) => (Math.abs(pathElev[(i + 6) % n] - pathElev[i]) * HS) / (6 * S));
    if (steep > 0.44) say(true, si, "This climb is too steep (" + Math.round(steep * 100) + "%). Even out the heights.");
    else if (steep > 0.32) say(false, si, "Very steep here (" + Math.round(steep * 100) + "%).");

    // railway
    if (rail) {
        for (const c of rail.crossings) {
            const sn = Math.abs(pathT[c][0]), y = racePath[c][1], j = c === rail.jump;
            if (y < rail.y0 + 10.5 || y > rail.y1 - 10.5) say(true, c, "The road crosses the railway too close to a tunnel.");
            else if (sn < (j ? 0.8 : 0.5)) say(true, c, j ? "Jump the railway straight on, not at an angle." : "The road crosses the railway at too shallow an angle.");
            else if (j && bendy(c, -26, 24) > 0.046) say(true, c, "The train jump needs a straight run-up and landing.");
            else if (j && Math.abs(pathElev[(c + Math.round(18 / S)) % n] - pathElev[c]) + Math.abs(pathElev[(c - Math.round(18 / S) + n) % n] - pathElev[c]) > 1.2) say(true, c, "The train jump is squeezed by a bridge. Move them apart.");
            else if (!j && pathElev[c] < rail.z + BRIDGE_H - 1.6) say(true, c, "No room for this railway bridge. Move it away from the train jump.");
        }
        const [along, ai] = worst((i) => (rail.crossings.some((c) => apart(i, c) < (wallDist + 8) / Math.max(0.5, Math.abs(pathT[c][0])) + 6) ? -99 : wallDist + 4 - Math.abs(racePath[i][0] - rail.x)));
        if (along > 0) say(true, ai, "The road runs too close beside the railway.");
        if (!rail.crossings.length) say(false, 0, "The road never crosses the railway.");
    }
    // jumps
    const lips = ramps.map((s) => Math.round(s / S) % n).filter((i) => !rail || rail.jump < 0 || apart(i, rail.jump) > 12);
    lips.forEach((i, k) => {
        if (bendy(i, -14, 26) > 0.036) say(true, i, "A jump needs a straight piece of road.");
        else if (bridges.some((b) => apart(i, b.c) < b.half + 34 || Math.hypot(racePath[i][0] - racePath[b.c][0], racePath[i][1] - racePath[b.c][1]) < wallDist + 32) || (rail && rail.jump >= 0 && apart(i, rail.jump) < 60)) say(true, i, "This jump is too close to a bridge or the train jump.");
        else if (lips.some((j, q) => q < k && apart(i, j) < 45)) say(true, i, "Two jumps are too close together.");
        else if (i * S < 14 || (n - i) * S < 34) say(true, i, "This jump is too close to the start.");
    });
    checkMotorway(say, apart);
    // start
    const grid = [...Array(Math.ceil(26 / S)).keys()].map((o) => (o - Math.round(16 / S) + n) % n);
    if (grid.some((i) => bridges.some((b) => Math.hypot(racePath[i][0] - racePath[b.c][0], racePath[i][1] - racePath[b.c][1]) < b.half + wallDist) || (rail && Math.abs(racePath[i][0] - rail.x) < 16))) say(true, 0, "The start line is too close to a bridge or the railway.");
    if (bendy(0, -14, 6) > 0.035) say(false, 0, "The start is on a bend. A straight works better.");
    return out;
}
const isFlipped = (i) => (currentLevel.flips || []).some((f) => Math.hypot(f[0] - racePath[i][0], f[1] - racePath[i][1]) < 12);

// ── thumbnails and fitness, worked out once per level object ──
let infoCache = new WeakMap();
function trackInfo(l) {
    let q = infoCache.get(l);
    if (!q || q.pits !== pitsHere()) {
        const p = planOf(l);
        infoCache.set(l, (q = { pits: pitsHere(), pts: p.pts, len: p.len, ok: !l.custom || !p.issues.some((e) => e.bad) }));
    }
    return q;
}

// ── storage and sharing ──
function loadTracks() {
    let raw = [];
    try {
        raw = JSON.parse(loadPref("tracks", "[]"));
    } catch (e) {}
    customTracks = [];
    for (const t of Array.isArray(raw) ? raw : []) {
        try {
            customTracks.push(levelFrom(cleanTrack(t)));
        } catch (e) {
            console.warn("Skipping a stored track:", e.message);
        }
    }
}
function storeTracks() {
    const s = JSON.stringify(customTracks.map((l) => l.data));
    savePref("tracks", s);
    return loadPref("tracks", "") === s; // false: storage full or blocked
}
function forget(l) {
    try {
        for (const k of ["pit_", "rec3_"]) localStorage.removeItem("skidders_" + k + l.id + "_" + l.hash);
        localStorage.removeItem("skidders_" + ghostKey(l));
        ghostTimes.clear();
    } catch (e) {}
}
function saveTrack(d) {
    const l = levelFrom(cleanTrack(d)), i = customTracks.findIndex((t) => t.id === l.id);
    const old = customTracks[i];
    if (old) customTracks[i] = l;
    else customTracks.push(l);
    if (!storeTracks()) {
        if (old) customTracks[i] = old;
        else customTracks.pop();
        return false;
    }
    // times on the old layout mean nothing on the new one
    if (old && old.hash !== l.hash) forget(old);
    return true;
}
function deleteTrack(id) {
    const l = customTracks.find((t) => t.id === id);
    if (!l) return;
    customTracks = customTracks.filter((t) => t !== l);
    storeTracks();
    forget(l);
}
function trackCode(d) {
    const { id, ...rest } = d;
    let s = "";
    for (const b of new TextEncoder().encode(JSON.stringify(rest))) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Takes a whole link or just the code; throws when it isn't a track
function readTrackCode(text) {
    const code = String(text).trim().replace(/^.*#track=/s, "").replace(/-/g, "+").replace(/_/g, "/");
    if (code.length > 20000) throw new Error("too long");
    const t = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code), (c) => c.charCodeAt(0))));
    delete t.id;
    return cleanTrack(t);
}

// A random loop that passes every check
function randomTrack(look = THEMES[Math.floor(Math.random() * THEMES.length)][0]) {
    const R = Math.random;
    for (let tries = 0; tries < 150; tries++) {
        const m = 9 + Math.floor(R() * 9), eight = R() < 0.45, turn = R() * 6.28, pts = [];
        let h = 8 + R() * 8;
        for (let i = 0; i < m; i++) {
            const a = ((i + (R() - 0.5) * 0.5) / m) * Math.PI * 2, r = 0.62 + R() * 0.38;
            // either a wobbly ring or a wobbly figure of eight
            const x = (eight ? Math.sin(a) : Math.cos(a)) * r, y = (eight ? Math.sin(a * 2) * 0.72 : Math.sin(a)) * r;
            h = clamp(h + (R() - 0.5) * 14, 7, 34);
            pts.push([100 + 82 * (x * Math.cos(turn) - y * Math.sin(turn)), 100 + 82 * (x * Math.sin(turn) + y * Math.cos(turn)), h]);
        }
        const d = cleanTrack({ name: "Random " + (100 + Math.floor(R() * 900)), look, seed: 1 + Math.floor(R() * 99999), width: 5 + Math.round(R() * 4) / 2, pace: 14, grip: LEVELS.find((l) => l.seed === look).gripMul, pts });
        // most tries fail, so only polish the ones that might work
        if (planOf(levelFrom(d)).issues.some((e) => !/start/.test(e.text))) continue;
        d.pts = straightStart(d);
        if (!planOf(levelFrom(d)).issues.length) return d;
    }
    return null;
}
// Begin the lap on the straightest stretch that has room for the grid
function straightStart(d) {
    const pts = d.pts, n = pts.length, turn = (i) => {
        const a = pts[(i - 1 + n) % n], b = pts[i % n], c = pts[(i + 1) % n];
        return Math.abs(angDiff(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])));
    };
    const from = (i) => pts.slice(i).concat(pts.slice(0, i)), cost = pts.map((_, i) => turn(i) * 2 + turn(i + n - 1) + turn(i + 1) * 0.5);
    const order = [...pts.keys()].sort((a, b) => cost[a] - cost[b]);
    const good = order.slice(0, 14).find((i) => {
        const q = planOf(levelFrom({ ...d, pts: from(i) }));
        return !q.issues.some((e) => e.at === q.pts[0]);
    });
    return from(good ?? order[0]);
}
