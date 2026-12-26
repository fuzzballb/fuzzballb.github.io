"use strict";
// ── The motorway: a real one, with other people on it ──────────────────
// It runs north-south at x, tunnel to tunnel, like the railway. The track
// joins its near side by a slip road, shares it for a while and leaves at an
// exit; past that point it is still a road, and you can miss the exit. The
// far side, behind the central barrier, carries the traffic coming back.
let motor = null; // {x, half, x2, half2, y0, y1, z, from, to}: path indices of the shared part
const MOTOR = { half2: 7.5, gap: 28.5, tall: 4.4 };
const onMotorway = (x, y) => !!motor && Math.abs(x - motor.x) < motor.half + 0.9 && y > motor.y0 - 9 && y < motor.y1 + 9;
const byMotorway = (x, d) => !!motor && x > motor.x - motor.half - d;
// Like roadDist, for keeping trees and stands off it
const motorDist = (x) => halfW + Math.max(0, motor.x - motor.half - x, x - motor.x2 - motor.half2);
// Its own barriers: how far through one, and which way that is
const motorWall = (o, gap) => (o.row > motor.y0 - 9 && o.row < motor.y1 + 9 ? { d: Math.abs(o.col - motor.x) - (wallDist - gap), nx: Math.sign(o.col - motor.x) } : null);

function planMotorway(E) {
    motor = null;
    const m = currentLevel.motorway, n = racePath.length;
    if (!m) return;
    const near = racePath.map((p) => p[0] > m.x - MOTOR.gap), shared = racePath.map((p) => Math.abs(p[0] - m.x) < 1.6);
    let from = shared.findIndex((s, i) => s && !shared[(i - 1 + n) % n]), to = from;
    if (from < 0) return;
    while (shared[(to + 1) % n] && (to + 1) % n !== from) to = (to + 1) % n;
    let z = 0, c = 0;
    near.forEach((s, i) => s && ((z += E[i]), c++));
    z = Math.max(WATER_LEVEL + 2.2, z / c);
    // dead level on and beside it, easing back into the hills further off
    const far = new Float32Array(n).fill(999);
    for (let k = 0; k < 2 * n; k++) far[k % n] = near[k % n] ? 0 : Math.min(far[k % n], far[(k - 1 + n) % n] + pathStep);
    for (let k = 2 * n; k > 0; k--) far[k % n] = Math.min(far[k % n], far[(k + 1) % n] + pathStep);
    for (let i = 0; i < n; i++) E[i] = lerp(z, E[i], smooth(0, 46, far[i]));
    motor = { x: m.x, half: halfW, x2: m.x + wallDist + 0.9 + MOTOR.half2, half2: MOTOR.half2, y0: 11, y1: MAP_SIZE - 11, z, from, to };
}
function checkMotorway(say, apart) {
    if (!currentLevel.motorway) return;
    if (!motor) return say(true, 0, "The road never joins the motorway.");
    const n = racePath.length, len = ((motor.to - motor.from + n) % n) * pathStep;
    if (len < 60) say(true, motor.from, "The road is on the motorway too briefly.");
    if (pathT[motor.from][1] < 0.9 || pathT[motor.to][1] < 0.9) say(true, motor.from, "The road joins the motorway at too sharp an angle.");
    for (let i = 0; i < n; i += 2) {
        const p = racePath[i], away = Math.min(apart(i, motor.from), apart(i, motor.to)), inside = (i - motor.from + n) % n <= (motor.to - motor.from + n) % n;
        if (inside) continue;
        if (p[0] > motor.x + 1.6 || (away > 62 && p[0] > motor.x - halfW - wallDist - 3)) return say(true, i, "The road runs into the motorway here.");
        if (apart(i, 0) < 34 && p[0] > motor.x - 34) return say(true, 0, "The start is too close to the motorway.");
    }
    if (bridges.some((b) => racePath[b.c][0] > motor.x - halfW - wallDist - b.half - 4)) say(true, 0, "A bridge is too close to the motorway.");
}
// Lay it through the land, with a hill over each tunnel
function carveMotorway() {
    const l = motor.x - wallDist - 1.2, r = motor.x2 + motor.half2 + 3.4, zc = motor.z;
    for (let y = 0; y < HN; y++)
        for (let x = Math.max(0, Math.floor((l - 16) / HCELL)); x < HN; x++) {
            const k = y * HN + x, wx = x * HCELL, wy = y * HCELL, dr = Math.max(0, l - wx, wx - r), e = hGrid[k], inside = Math.max(motor.y0 - wy, wy - motor.y1);
            if (inside > 0) {
                hGrid[k] = Math.max(e, lerp(zc + 17, e, Math.max(smooth(0, 13, dr), smooth(8, 11, inside) * 0.6)));
                continue;
            }
            // the slip roads are level with it already; leave those alone
            const own = dr > 0 ? smooth(halfW + 1, halfW + 5, groundDist(wx, wy)) : 1;
            hGrid[k] = lerp(e, lerp(zc, e, smooth(0, clamp(Math.abs(e - zc) * 0.4, 2, 9), dr)), own);
        }
}

// ── the other people ──
// mass 1 is a race car. Lengths and widths in map units
const VEHICLES = [
    { id: "hatch", len: 2.9, wid: 1.26, mass: 0.9, v: [12, 15], share: 0.34 },
    { id: "estate", len: 3.35, wid: 1.3, mass: 1.1, v: [12.5, 16], share: 0.27 },
    { id: "van", len: 3.9, wid: 1.44, mass: 1.7, v: [11.5, 14], share: 0.17 },
    { id: "coach", len: 8.2, wid: 1.8, mass: 7, v: [11, 12], share: 0.07 },
    { id: "lorry", len: 10.2, wid: 1.8, mass: 8, v: [10, 11.2], share: 0.15 },
];
const PAINTS = ["#c9ccd0", "#8b9096", "#e8e8e4", "#1f2226", "#27466f", "#7c1d20", "#3d5a45", "#a08a63", "#4c6f8f", "#5b2f4a"];
const FIRMS = ["#e8e8e4", "#1d4f8c", "#d8a31a", "#2f6b3a", "#b8431f"];
let traffic = [];
const laneX = (dir, k) => (dir > 0 ? motor.x - (k - 1) * motor.half * 0.62 * -1 : motor.x2 - (k - 1) * motor.half2 * 0.62);
// lane 0 is the slow one, on the right-hand side of each carriageway
function rollVehicle(t) {
    let q = Math.random();
    const type = VEHICLES.find((v) => (q -= v.share) <= 0) || VEHICLES[0], big = type.mass > 5;
    t.type = type;
    t.lane = big ? (Math.random() < 0.8 ? 0 : 1) : Math.floor(Math.random() * 3);
    t.want = lerp(...type.v, Math.random()) + (big ? 0 : t.lane * 0.9);
    t.paint = big && type.id === "lorry" ? FIRMS[(Math.random() * FIRMS.length) | 0] : PAINTS[(Math.random() * PAINTS.length) | 0];
    t.fresh = true;
    t.spin = t.out = t.honk = t.think = 0;
}
function resetTraffic() {
    traffic = [];
    if (!motor || trial()) return;
    for (const dir of [1, -1]) {
        const N = dir > 0 ? 15 : 13, L = motor.y1 - motor.y0 + 18;
        for (let k = 0; k < N; k++) {
            const t = { dir, traffic: true };
            rollVehicle(t);
            t.lane = t.type.mass > 5 ? t.lane : k % 3;
            t.row = motor.y0 - 9 + ((k + Math.random() * 0.5) / N) * L;
            t.col = laneX(dir, t.lane);
            t.angle = (dir * Math.PI) / 2;
            t.speed = t.want;
            t.vx = 0;
            t.vy = dir * t.speed;
            traffic.push(t);
        }
    }
}
function moveTraffic(dt) {
    if (!motor) return;
    const field = gameState === STATE.RACING ? [car, ...aiCars] : aiCars, L = motor.y1 - motor.y0 + 18;
    for (const t of traffic) {
        if (t.out > 0) {
            // knocked about: slides, turns and slows until the driver has it back
            t.out -= dt;
            const k = Math.exp(-dt * 1.5);
            t.vx *= k;
            t.vy *= Math.exp(-dt * 0.7);
            t.angle += t.spin * dt;
            t.spin *= Math.exp(-dt * 1.8);
            t.speed = Math.max(0, t.vy * t.dir);
        } else {
            // gap to whatever is in front, race cars included
            let gap = 60, ahead = 0;
            const look = (o, half) => {
                const f = (o.row - t.row) * t.dir;
                if (f > 0 && f - half < gap && Math.abs(o.col - t.col) < 1.75) {
                    gap = f - half;
                    ahead = Math.max(0, o.vy * t.dir);
                }
            };
            for (const o of traffic) if (o !== t && o.dir === t.dir) look(o, (o.type.len + t.type.len) / 2);
            if (t.dir > 0) for (const o of field) if (onMotorway(o.col, o.row)) look(o, t.type.len / 2 + 1.1);
            const v = Math.min(t.want, ahead + Math.max(-ahead, (gap - 1.6 - t.speed * 0.32) * 0.9));
            t.speed = Math.max(0, t.speed + clamp((v - t.speed) * 2.2, -13, 2.6) * dt);
            // held up: move over when there is room, looking over the shoulder first
            t.think -= dt;
            if (t.think < 0) {
                t.think = 0.6 + Math.random();
                const free = (k) => k >= 0 && k < 3 && traffic.concat(t.dir > 0 ? field : []).every((o) => o === t || Math.abs(o.col - laneX(t.dir, k)) > 2.3 || (o.row - t.row) * t.dir > 13 || (o.row - t.row) * t.dir < (o.traffic ? -9 : -30));
                if (t.type.mass < 5 && t.speed < t.want - 1.2 && gap < 14) {
                    if (free(t.lane + 1)) t.lane++;
                    else if (t.lane && free(t.lane - 1)) t.lane--;
                }
            }
            const x = laneX(t.dir, t.lane), want = clamp((x - t.col) * 1.1, -1.9, 1.9) * Math.min(1, t.speed / 5);
            t.vx += (want - t.vx) * Math.min(1, dt * 3);
            t.vy = t.dir * t.speed;
            const head = Math.atan2(t.dir * Math.max(3, t.speed), t.vx * 0.9);
            t.angle += angDiff(head - t.angle) * Math.min(1, dt * 3.2);
        }
        t.col += t.vx * dt;
        t.row += t.vy * dt;
        // the barriers on both sides
        const mid = t.dir > 0 ? motor.x : motor.x2, lim = (t.dir > 0 ? wallDist : motor.half2 + 0.9) - t.type.wid * 0.62, off = t.col - mid;
        if (Math.abs(off) > lim) {
            t.col = mid + Math.sign(off) * lim;
            t.vx *= -0.3;
        }
        t.honk = Math.max(0, t.honk - dt);
        // out of the far tunnel, back in at the near one as somebody else
        if ((t.row - (t.dir > 0 ? motor.y1 + 9 : motor.y0 - 9)) * t.dir > 0) {
            const row = t.row - t.dir * L;
            rollVehicle(t);
            const room = (k) => traffic.every((o) => o === t || o.dir !== t.dir || Math.abs(o.col - laneX(t.dir, k)) > 2 || Math.abs(o.row - row) > (o.type.len + t.type.len) / 2 + 5);
            if (!room(t.lane)) t.lane = [0, 1, 2].find(room) ?? t.lane;
            t.row = row;
            t.col = laneX(t.dir, t.lane);
            t.angle = (t.dir * Math.PI) / 2;
            t.speed = t.want;
            t.vx = 0;
            t.vy = t.dir * t.speed;
        }
    }
    // nobody drives through anybody
    for (let i = 0; i < traffic.length; i++)
        for (let j = i + 1; j < traffic.length; j++) {
            const a = traffic[i], b = traffic[j], dx = b.col - a.col, dy = b.row - a.row, px = (a.type.wid + b.type.wid) / 2 + 0.1 - Math.abs(dx), py = (a.type.len + b.type.len) / 2 - Math.abs(dy);
            if (a.dir !== b.dir || px <= 0 || py <= 0) continue;
            const share = b.type.mass / (a.type.mass + b.type.mass);
            if (px < py) {
                const s = (Math.sign(dx) || 1) * Math.min(px, 6 * dt);
                a.col -= s * share;
                b.col += s * (1 - share);
            } else {
                const s = (Math.sign(dy) || 1) * Math.min(py, 6 * dt), v = (a.vy * a.type.mass + b.vy * b.type.mass) / (a.type.mass + b.type.mass);
                a.row -= s * share;
                b.row += s * (1 - share);
                a.vy = b.vy = v;
                a.speed = b.speed = Math.max(0, v * a.dir);
            }
        }
    for (const o of field) {
        if (!byMotorway(o.col, 3)) continue;
        for (const t of traffic) if (t.dir > 0 && Math.abs(t.row - o.row) < t.type.len / 2 + 2.4 && Math.abs(t.col - o.col) < 7) bump(o, t);
        if (o.van) for (const t of traffic) if (t.dir > 0 && Math.abs(t.row - o.van.row) < t.type.len / 2 + 2.4 && Math.abs(t.col - o.van.col) < 7) bump(o.van, t);
        missedExit(o);
    }
}
// A race car (or its caravan) against somebody on their way to work
function bump(o, t) {
    if (altitude(o) > motor.z + 3.2) return;
    const R = 0.72, r = t.type.wid / 2, reach = t.type.len / 2 - r, tc = Math.cos(t.angle), ts = Math.sin(t.angle);
    for (const off of [0.72, -0.72]) {
        const c = Math.cos(o.angle), s = Math.sin(o.angle), ax = o.col + c * off, ay = o.row + s * off;
        const along = clamp((ax - t.col) * tc + (ay - t.row) * ts, -reach, reach), dx = t.col + tc * along - ax, dy = t.row + ts * along - ay, d = Math.hypot(dx, dy);
        if (d >= R + r || d < 0.001) continue;
        const nx = dx / d, ny = dy / d, pen = R + r - d, m = t.type.mass, mine = m / (1 + m);
        o.col -= nx * pen * mine;
        o.row -= ny * pen * mine;
        t.col += nx * pen * (1 - mine);
        t.row += ny * pen * (1 - mine);
        const rel = (o.vx - t.vx) * nx + (o.vy - t.vy) * ny;
        if (rel <= 0) continue;
        const imp = rel * 1.25;
        o.vx -= nx * imp * mine;
        o.vy -= ny * imp * mine;
        o.speed -= (nx * c + ny * s) * imp * mine * 0.8;
        o.angle += clamp((s * nx - c * ny) * off * imp * 0.02, -0.12, 0.12);
        t.vx += nx * imp * (1 - mine);
        t.vy += ny * imp * (1 - mine);
        if (rel > 1.6) {
            t.out = Math.max(t.out, Math.min(2.6, 0.5 + rel * 0.16));
            t.spin += clamp(((along * tc * ny - along * ts * nx) * imp * 0.5) / (m * t.type.len), -3.2, 3.2);
            honk(t, o);
        }
        crash(o, rel * mine);
        if (rel > 3) {
            spawnSparks(ax + nx * R, ay + ny * R, motor.z + 1.3, Math.min(12, rel), o.vx, o.vy);
            const now = performance.now();
            if (o === car && gameState === STATE.RACING && (!car.thudAt || now - car.thudAt > 250)) {
                car.thudAt = now;
                sfxThud(Math.min(1, rel / 14));
                triggerRumble(0.4, 0.6, 160);
                shake(Math.min(0.7, rel / 20));
            }
        }
    }
}
function honk(t, o) {
    if (t.honk > 0 || gameState !== STATE.RACING) return;
    t.honk = 3;
    const vol = 0.13 * clamp(1 - Math.hypot(t.col - car.col, t.row - car.row) / 34, 0, 1), big = t.type.mass > 5;
    if (vol > 0.004) for (const f of big ? [165, 208] : [392, 494]) sfxBeep(f * (0.97 + (t.want % 1) * 0.08), big ? 0.9 : 0.5, "sawtooth", vol);
}
// Straight on at the exit leads into the tunnel: put them back before it
function missedExit(o) {
    if (o.deck || Math.abs(o.w) < wallDist + 1) return;
    if (o.row < motor.y1 - 4 && o.row > motor.y0 + 4 && Math.abs(o.w) < wallDist + 24) return;
    const n = racePath.length, i = (motor.to - Math.round(16 / pathStep) + n) % n, [x, y] = racePath[i];
    placeOnGrid(o, { col: x - 3, row: y, angle: Math.PI / 2, idx: i });
    o.prevCol = o.col;
    o.prevRow = o.row;
    o.speed = 13;
    o.vx = 0;
    o.vy = 13;
    if (o === car) {
        playerPathIdx = i;
        cutCamera();
        toast("You missed the exit", 2000);
    } else o.pathIdx = i;
}
// Rivals weave: the side of the road with the most room, or null
function dodgeTraffic(ai) {
    if (!motor || !traffic.length || !byMotorway(ai.col, 26)) return null;
    const n = racePath.length, near = [];
    for (const t of traffic) {
        if (t.dir < 0) continue;
        const dx = t.col - ai.col, dy = t.row - ai.row, f = dx * Math.cos(ai.angle) + dy * Math.sin(ai.angle), reach = 7 + t.type.len / 2 + Math.max(0, ai.speed - t.speed) * 2.1;
        if (f < -t.type.len / 2 - 1.5 || f > reach) continue;
        const p = projectNear(t.col, t.row, (ai.pathIdx + Math.round(Math.max(0, f) / pathStep)) % n, 24);
        near.push({ w: p.w, f, reach, room: t.type.wid / 2 + 1.05, t });
    }
    if (!near.length) return null;
    const lim = halfW - 1.3, line = raceLine[ai.pathIdx];
    let best = 1e9, at = 0;
    for (let o = -lim; o <= lim + 0.01; o += lim / 8) {
        let cost = Math.abs(o - ai.w) * 0.34 + Math.abs(o - line) * 0.08;
        for (const q of near) {
            const close = q.room - Math.abs(o - q.w), across = (o - q.w) * (ai.w - q.w) < 0 && q.f < 5 + q.t.type.len / 2;
            if (close > 0) cost += 3 + close * 4 * (1.2 - q.f / q.reach);
            if (across) cost += 6; // not through it
        }
        if (cost < best) [best, at] = [cost, o];
    }
    // no way past yet: lift until there is
    let v = Infinity;
    for (const q of near) if (q.f > 0 && Math.abs(ai.w - q.w) < q.room - 0.25) v = Math.min(v, Math.sqrt(q.t.speed ** 2 + 2 * 15 * Math.max(0, q.f - q.t.type.len / 2 - 1.8)));
    return { lane: at - line, v };
}
// A missile finds a family hatchback instead
function shotHitsTraffic(m) {
    for (const t of traffic) {
        const dx = m.col - t.col, dy = m.row - t.row, c = Math.cos(t.angle), s = Math.sin(t.angle), f = dx * c + dy * s, l = -dx * s + dy * c;
        if (Math.abs(f) > t.type.len / 2 + 0.3 || Math.abs(l) > t.type.wid / 2 + 0.3 || m.y > motor.z + 8) continue;
        const k = 9 / (0.5 + t.type.mass);
        t.vx += Math.cos(m.angle) * k * 0.6;
        t.vy += Math.sin(m.angle) * k;
        t.spin += (Math.random() - 0.5) * k;
        t.out = 3;
        honk(t);
        return true;
    }
    return false;
}
