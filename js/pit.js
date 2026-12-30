"use strict";
// ── Pit stops (optional, switched on in the menu) ──────────────────────
// The lane is described like the road: how far along (ds, from its entry)
// and how far off the centreline (w, always positive on the pit side).
// Its wall towards the track is the old barrier; the outer wall bulges out.
let pitsOn = loadPref("pits", "on") === "on";
let pit = null; // {s0, side}: where this world's lane starts, or null
const PIT = {
    ext: 8.8, taper: 21, first: 24, box: 7, end: 54, len: 75, // along: taper, first box, end of the inner wall, all of it
    fast: 2.2, stall: 6.2, // off the inner wall: driving line, middle of the boxes
    tank: 2.3, rubber: 4.5, // laps flat out on a full tank, on a set of tyres, in a race of three
};
// Longer races come with a bigger tank and harder tyres: one stop will do
const stint = () => Math.max(1, race.totalLaps / 3), tankLaps = () => PIT.tank * stint();
const OWN_BOX = 3; // the last of the four is yours; the rivals share the others
const PIT_GO = { fuel: 30, tyres: 42, armour: 32 }; // per second, with everyone at work

function togglePits() {
    pitsOn = !pitsOn;
    savePref("pits", pitsOn ? "on" : "off");
    say(pitsOn ? "pits" : "nopits");
    infoCache = new WeakMap(); // some tracks shift a little to make room
}
const pitsHere = () => pitsOn && !trial(); // a time trial is all about the lap
const layoutPts = (l) => (pitsHere() && l.pitPts) || l.pts;
const pitDs = (s) => (((s - pit.s0) % trackLen) + trackLen) % trackLen;
const pitEase = (ds) => smooth(0, PIT.taper, ds) * (1 - smooth(PIT.end, PIT.len, ds));
const boxDs = (k) => PIT.first + (k + 0.5) * PIT.box;
// How much further out the barrier is here than usual
function pitExt(s, w) {
    if (!pit || w * pit.side <= 0) return 0;
    const ds = pitDs(s);
    return ds > PIT.len ? 0 : PIT.ext * pitEase(ds);
}
function onPitTarmac(s, w) {
    if (!pit || w * pit.side < halfW) return false;
    const ds = pitDs(s);
    return ds < PIT.len && (ds < PIT.taper || ds > PIT.end || w * pit.side > wallDist);
}
const inPitLane = (o) => !!pit && o.w * pit.side > wallDist - 0.2 && pitDs(o.s) < PIT.len;
// How far something pokes through the nearest barrier, and which way that is
function barrierAt(o, gap) {
    const a = Math.abs(o.w), dir = Math.sign(o.w) || 1;
    let lim = wallDist - gap;
    if (pit && dir === pit.side) {
        const ds = pitDs(o.s);
        if (ds < PIT.len) {
            const out = lim + PIT.ext * pitEase(ds), walled = ds > PIT.taper && ds < PIT.end;
            if (walled && a > wallDist && a < wallDist + gap) return { d: wallDist + gap - a, dir: -dir };
            if (!walled || a > wallDist) lim = out;
        }
    }
    return { d: a - lim, dir };
}
// Lane coordinates -> map
function pitPoint(ds, w) {
    const n = racePath.length, f = (((pit.s0 + ds) / pathStep) % n + n) % n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f), o = w * pit.side;
    return [lerp(racePath[i][0] + pathN[i][0] * o, racePath[j][0] + pathN[j][0] * o, t), lerp(racePath[i][1] + pathN[i][1] * o, racePath[j][1] + pathN[j][1] * o, t)];
}
function pitAngle(ds) {
    const n = racePath.length, i = Math.round((((pit.s0 + ds) / pathStep) % n + n) % n) % n;
    return Math.atan2(pathT[i][1], pathT[i][0]);
}

// ── finding room for it ──
function pitFits(s0, side) {
    const n = racePath.length, out = wallDist + PIT.ext, mod = (v) => ((v % trackLen) + trackLen) % trackLen;
    for (const lip of ramps) {
        const d = mod(lip - s0);
        if (d < PIT.taper + 8 || (d > PIT.end - 4 && d < PIT.len + 5) || d > trackLen - 16) return Infinity;
    }
    let cost = 0;
    for (let ds = -4; ds <= PIT.len + 4; ds += 3) {
        const i = Math.round(mod(s0 + ds) / pathStep) % n, k = pathCurv[i];
        if (deckAt[i] || k * side > 0.018 || Math.abs(k) > 0.075) return Infinity;
        cost += Math.abs(k);
        for (const w of [wallDist, out * 0.8, out + 1.5]) {
            const x = racePath[i][0] + pathN[i][0] * w * side, y = racePath[i][1] + pathN[i][1] * w * side;
            if (x < 1.5 || y < 1.5 || x > MAP_SIZE - 1.5 || y > MAP_SIZE - 1.5 || (rail && Math.abs(x - rail.x) < 5) || byMotorway(x, wallDist + 3)) return Infinity;
            for (let j = 0; j < n; j += 4) {
                const a = Math.abs(i - j);
                if (Math.min(a, n - a) * pathStep > 55 && Math.hypot(racePath[j][0] - x, racePath[j][1] - y) < wallDist + 2.5) return Infinity;
            }
        }
    }
    return cost;
}
function placePit() {
    pit = null;
    if (!pitsHere()) return;
    let best = Infinity;
    const wish = currentLevel.pit !== undefined, from = wish ? [currentLevel.pit] : [];
    // home-made tracks: anywhere round the lap, near the start if possible
    if (!wish) for (let s = -20; s < trackLen - 20; s += 8) from.push(s);
    for (const s of from) for (const side of [1, -1]) {
        const c = pitFits(s, side) + Math.min(s + 20, trackLen - s) * 0.012;
        if (c < best) {
            best = c;
            pit = { s0: ((s % trackLen) + trackLen) % trackLen, side };
        }
    }
    if (!pit) return;
    // no crests or dips where people are working
    const flat = smoothLoop(pathElev, 34);
    pathElev = pathElev.map((e, i) => {
        const ds = pitDs(i * pathStep);
        return ds < PIT.len ? lerp(e, flat[i], pitEase(ds)) : e;
    });
}

// ── fuel, tyres and armour while racing ──
const pitting = () => !!pit && gameState === STATE.RACING;
function resetPits() {
    racers().forEach((o) => {
        o.fuel = o.tyres = 100;
        o.pitting = o.crashAt = 0;
        o.serving = o.served = o.full = o.warned = false;
        o.leaving = o.release = 0;
        o.pitAsk = false;
    });
    aiCars.forEach((o, i) => (o.box = i % OWN_BOX));
    car.box = OWN_BOX;
    resetCrew();
}
// Worn tyres let go early, and on bald ones the car drifts through every
// corner. Rivals brake for what they have left, so theirs fade less.
const tyreGrip = (o) => (pitting() ? lerp(o === car ? 0.27 : 0.58, 1, smooth(0, 60, o.tyres)) : 1);
// Understeer: how much of the steering is lost on worn front tyres. Worst at
// speed with the power on; lifting or braking puts weight on the nose
const UNDER = { most: 0.5, lift: 0.55, brake: 0.3 };
function understeer(o, gas, brk) {
    if (!pitting()) return 0;
    const load = brk > 0.1 ? UNDER.brake : lerp(UNDER.lift, 1, gas);
    return UNDER.most * (1 - smooth(0, 60, o.tyres)) * smooth(0.3, 0.85, Math.abs(o.speed) / o.maxSpeed) * load;
}
// A dry tank only limps home; a battered car is short of breath
function power(o) {
    if (!pitting()) return 1;
    let k = lerp(0.86, 1, smooth(0, 45, o.armour));
    if (o.tyres <= 0) k *= 0.88;
    if (o.fuel <= 0) k *= o === car ? 1 : 0.45; // the player's engine is off altogether
    else if (o.fuel < 6) k *= Math.sin(uTime.value * 13) + Math.sin(uTime.value * 7.7) > 0.5 ? 0.5 : 1;
    return k;
}
function wear(o, dt) {
    if (race.finished || hasFinished(o) || o.wreck > 0) return;
    const laps = (Math.abs(o.speed) * dt) / trackLen;
    o.fuel = Math.max(0, o.fuel - (laps * 100 * (0.5 + 0.5 * (o.throttle || 0))) / tankLaps());
    // sliding takes the most out of them, but less so on snow, ice and in the wet
    if (!o.airborne) o.tyres = Math.max(0, o.tyres - ((laps * 70) / PIT.rubber + Math.max(0, o.slip - 2.5) * 0.3 * Math.min(1, currentLevel.gripMul || 1) * dt + (o.braking > 0.6 && o.speed > 9 ? 0.6 * dt : 0)) / stint());
    if (o !== car) return;
    const low = o.fuel < 26 ? "fuel" : o.tyres < 26 ? "tyres" : o.armour < 30 ? "armour" : null;
    if (low && o.warned !== low && lapsLeft(o) > 0.25 && !inPitLane(o)) {
        o.warned = low;
        toast({ fuel: "Low on fuel", tyres: "Tyres are going", armour: "Car is badly damaged" }[low] + ": box this lap", 2600);
        sfxBeep(880, 0.12, "square", 0.14);
        sfxBeep(880, 0.12, "square", 0.14, 0.2);
    }
    if (!low) o.warned = false;
}
const lapsLeft = (o) => race.totalLaps - (o === car ? race.lap + (race.raceStarted ? playerPathIdx / racePath.length : 0) : o.lap + (o.crossedStart ? o.pathIdx / racePath.length : 0));
// Hard knocks bend the car, whoever or whatever it hit
function crash(o, hit) {
    if (o.isVan) o = o.owner;
    if (!pitting() || hit < 6 || !canBeHit(o) || uTime.value - o.crashAt < 0.35) return;
    o.crashAt = uTime.value;
    o.armour = Math.max(0, o.armour - Math.min(30, (hit - 5) * 2));
    if (o.armour <= 0) wreckCar(o, o === car ? "That was one crash too many" : null);
}

// ── rivals: when to come in, and driving there ──
function wantsPit(ai) {
    const left = lapsLeft(ai), range = (ai.fuel / 100) * tankLaps();
    if (!ai.crossedStart || left < 0.3) return false;
    if (range < Math.min(left, 1.12) || ai.tyres < 24 || ai.armour < 32) return true;
    return range < left && ai.fuel < 72 && Math.random() < 0.45; // some like to get it over with
}
// A free box, or a place in the queue for whoever can't go another lap
function claimBox(ai) {
    const queue = Array.from({ length: OWN_BOX }, (_, b) => aiCars.filter((o) => o !== ai && o.pitting && o.box === b).length), least = Math.min(...queue);
    if (least && (ai.fuel / 100) * tankLaps() >= Math.min(lapsLeft(ai), 1.12) && ai.tyres >= 24 && ai.armour >= 32) return false;
    ai.box = queue.lastIndexOf(least); // the far one first, so nobody has to squeeze past
    return true;
}
// Line through the lane, swinging into the box and out again
function pitLine(ds, box, stopping) {
    const road = halfW - 2, fast = wallDist + PIT.fast, c = boxDs(box);
    let w = lerp(road, fast, smooth(-7, 19, ds)) + (road - fast) * smooth(PIT.end, PIT.len + 6, ds);
    w += (PIT.stall - PIT.fast) * smooth(c - 7.5, c - 1.5, ds) * (stopping ? 1 : 1 - smooth(c + 0.8, c + 8, ds));
    return w;
}
function pitDrive(ai, dt) {
    if (!pitting()) return null;
    let ds = pitDs(ai.s);
    if (ds > trackLen / 2) ds -= trackLen;
    if (!ai.pitting) {
        if (ds > -34 && ds < -10) {
            if (!ai.pitAsk && wantsPit(ai) && !race.finished && claimBox(ai)) ai.pitting = 1;
            ai.pitAsk = true;
        } else ai.pitAsk = false;
        if (!ai.pitting) return null;
    }
    // somebody still in it: hold back just short, out in the lane
    const ahead = (o) => ((d) => (d > trackLen / 2 ? d - trackLen : d))(pitDs(o.s)), busy = ai.pitting === 1 && aiCars.some((o) => o !== ai && o.box === ai.box && o.pitting && (o.pitting < 3 || inBox(o)) && ahead(o) > ds);
    const c = boxDs(ai.box) - (busy ? 6 : 0), rem = c - ds;
    if (!busy && ai.pitting === 1 && (rem < 0.3 || (rem < 1 && ai.speed < 0.7))) ai.pitting = 2;
    if (ai.pitting === 2) {
        const need = Math.min(99, ((lapsLeft(ai) + 0.2) / tankLaps()) * 100);
        ai.angle += angDiff(pitAngle(ds) - ai.angle) * Math.min(1, dt * 4);
        // ready: give the men a moment to step back
        if (ai.fuel >= need && ai.tyres >= 85 && ai.armour >= 90) ai.full = true;
        ai.release = ai.full ? (ai.release || 0) + dt : 0;
        if (Math.abs(rem) > 4.5 || ai.release > 0.6) ai.pitting = 3;
        // shoved off the mark by somebody: roll back, or the men have nothing to work on
        const w = ai.w * pit.side, off = wallDist + PIT.stall - w;
        if (Math.abs(off) > 0.9 || Math.abs(rem) > 1.2) {
            const [x, y] = pitPoint(ds, w), [bx, by] = pitPoint(ds + clamp(rem, -1, 1), w + clamp(off, -1, 1));
            ai.col += (bx - x) * dt * 2.2;
            ai.row += (by - y) * dt * 2.2;
        }
        return { hold: true };
    }
    if (ds > PIT.len + 3) {
        ai.pitting = 0;
        return null;
    }
    const look = ai.pitting === 1 && rem < 9 ? 2.4 : 3 + ai.speed * 0.2;
    let v = ds > -12 && ds < PIT.end ? 17 : ds < 0 ? 21 : 60;
    if (ai.pitting === 1) v = Math.min(v, Math.sqrt(2 * 11 * Math.max(0, rem - 0.2)) + 0.25);
    // wait for whoever is turning into a box in front
    const hc = Math.cos(ai.angle), hs = Math.sin(ai.angle);
    for (const o of racers()) {
        if (o === ai || !inPitLane(o)) continue;
        const dx = o.col - ai.col, dy = o.row - ai.row, f = dx * hc + dy * hs, l = Math.abs(-dx * hs + dy * hc);
        if (f > 0 && f < 6 && l < 1.5) v = Math.min(v, Math.max(0, o.speed + (f - 4) * 2));
    }
    return { p: pitPoint(ds + look, pitLine(ds + look, ai.box, ai.pitting === 1 && !busy)), v };
}

// ── the crew ──
// Six for each car. The first stands in front with the lollipop and fixes
// the bodywork, four change wheels, one fuels.
const crew = [];
const ROLES = [
    { home: [2.55, PIT.stall], at: [1.75, 0] },
    { home: [-2.5, 8], at: [0.92, 1.12] }, { home: [-1.5, 8], at: [-0.92, 1.12] },
    { home: [-0.4, 8], at: [0.92, -1.12] }, { home: [0.7, 8], at: [-0.92, -1.12] },
    { home: [1.9, 8], at: [-0.25, 1.15] },
];
function resetCrew() {
    crew.length = 0;
    if (!pit) return;
    for (let b = 0; b < 4; b++) ROLES.forEach((r, k) => {
        const [x, z] = pitPoint(boxDs(b) + r.home[0], wallDist + r.home[1]);
        crew.push({ box: b, role: k, x, z, y: worldY(x, z), vx: 0, vy: 0, vz: 0, a: pitAngle(boxDs(b)) + (k ? -Math.PI / 2 * pit.side : Math.PI), st: "wait", step: Math.random() * 6, turn: 0, spin: 0, t: 0, v: 0 });
    });
}
const carOfBox = (b) => (gameState === STATE.RACING ? racers().find((o) => o.box === b && inPitLane(o) && inBox(o)) : null);
function inBox(o) {
    return Math.abs(pitDs(o.s) - boxDs(o.box)) < 1.7 && Math.abs(o.w * pit.side - wallDist - PIT.stall) < 1.35;
}
function updatePits(dt) {
    if (!pit) return;
    const live = gameState === STATE.RACING && !isCountingDown();
    if (live) for (const o of racers()) {
        wear(o, dt);
        serve(o, dt);
    }
    for (const m of crew) moveMan(m, dt, live);
}
// A helping hand into your own box: draws the car between the lines, stops it on
// the mark and creeps it in when it is a little short or long. Come in way too
// fast, or stay on the gas, and you are on your own.
const GUIDE = { reach: 12, past: 3.6, calm: 15, wild: 20, turn: 5, side: 3.2, brake: 30 };
function guideIn(dt) {
    car.guide = 0;
    if (!pitting() || !inPitLane(car)) return void (car.release = 0);
    if (car.served && car.throttle > 0.05) car.release = 1; // done here, off you go
    const ds = pitDs(car.s), rem = boxDs(car.box) - ds;
    if (car.release || dazed(car) || car.airborne || race.finished || rem > GUIDE.reach || rem < -GUIDE.past) return;
    const v = Math.abs(car.speed), can = Math.sqrt(60 * Math.max(0, rem)) + 5, gas = car.throttle > 0.05, w = car.w * pit.side, mid = wallDist + PIT.stall;
    const k = (1 - smooth(GUIDE.calm, GUIDE.wild, v)) * (1 - smooth(can, can + 5, v));
    // still on the gas in the fast lane: just driving through
    if (k <= 0 || (gas && w < wallDist + PIT.fast + 1)) return;
    car.guide = k;
    // sideways, along the line the rivals take, so not through the box before yours
    const off = w < mid ? Math.max(0, pitLine(ds + 1.5 + v * 0.12, car.box, true) - w) : mid - w;
    const [ax, ay] = pitPoint(ds, w), [bx, by] = pitPoint(ds, w + 1), nx = bx - ax, ny = by - ay, right = Math.sign(-Math.sin(car.angle) * nx + Math.cos(car.angle) * ny) || 1;
    const pull = k * (gas ? 0.5 : 1) * (car.steer * right * Math.sign(off) < -0.5 ? 0.3 : 1);
    const move = clamp(off * GUIDE.side, -1, 1) * Math.min(3.4, v * 0.5) * pull * dt;
    car.col += nx * move;
    car.row += ny * move;
    car.angle += angDiff(pitAngle(ds) + right * clamp(off * 0.22, -0.45, 0.45) * Math.sign(car.speed || 1) - car.angle) * Math.min(1, dt * GUIDE.turn * pull * Math.min(1, v / 2));
    if (gas) return;
    // lengthways: brake for the mark, or roll the last bit
    const want = rem > 0.25 ? Math.min(Math.sqrt(2 * 15 * rem), 1 + rem * 2.6) : rem < -0.6 ? -1.8 : 0;
    if (car.speed > want) car.speed = Math.max(want, car.speed - GUIDE.brake * k * dt);
    else if (rem < 7) car.speed = Math.max(car.speed, Math.min(want, 4, car.speed + (rem < 5 ? 60 : 14) * dt)); // close by it even beats a held brake
}
function serve(o, dt) {
    const here = inPitLane(o) && inBox(o) && !(o.wreck > 0) && !o.airborne;
    o.serving = here && Math.abs(o.speed) < 1.3 && !(o === car && o.throttle > 0.05) && !(o.pitting === 3);
    if (!here) {
        o.served = o.full = false;
        return;
    }
    if (!o.serving) return;
    o.served = true;
    o.leaving = uTime.value + 2.5;
    if (o.full) return;
    const busy = [0, 0, 0];
    for (const m of crew) if (m.box === o.box && m.st === "work") busy[m.role === 0 ? 2 : m.role === 5 ? 1 : 0]++;
    const t0 = o.tyres;
    o.tyres = Math.min(100, o.tyres + PIT_GO.tyres * (busy[0] / 4) * dt);
    o.fuel = Math.min(100, o.fuel + PIT_GO.fuel * busy[1] * dt);
    o.armour = Math.min(100, o.armour + PIT_GO.armour * busy[2] * dt);
    o.jack = busy[0] && o.tyres < 100 ? 1 : 0;
    const ear = earshot(o);
    if (o.jack && Math.floor(t0 / 24) !== Math.floor(o.tyres / 24)) sfxWheelGun(ear);
    if (busy[2] && o.armour < 100 && Math.random() < dt * 5) spawnSparks(o.col + Math.cos(o.angle) * 1.4, o.row + Math.sin(o.angle) * 1.4, altitude(o) + 0.9, 3, 0, 0);
    if (o === car && !o.full && o.fuel >= 100 && o.tyres >= 100 && o.armour >= 100) {
        o.full = true;
        sfxBeep(990, 0.1, "square", 0.16);
        sfxBeep(1320, 0.22, "square", 0.16, 0.11);
    }
}
function moveMan(m, dt, live) {
    const ground = worldY(clamp(m.x, 1, 199), clamp(m.z, 1, 199));
    m.t += dt;
    if (m.st === "fly") {
        m.vy -= 19 * dt;
        m.x = clamp(m.x + m.vx * dt, 2, MAP_SIZE - 2);
        m.z = clamp(m.z + m.vz * dt, 2, MAP_SIZE - 2);
        m.y += m.vy * dt;
        m.turn += m.spin * dt;
        if (m.y > ground || m.vy > 0) return;
        m.y = ground;
        spawnDust(m.x, m.z, ground / HS, 5, [150, 145, 138]);
        if (m.vy < -6 && m.t < 2.5) { // one bounce, then he slides
            m.vy *= -0.32;
            m.vx *= 0.5;
            m.vz *= 0.5;
            m.t = 2.5;
            return;
        }
        m.st = "down";
        m.t = 0;
        return;
    }
    if (m.st === "hop") {
        const k = Math.min(1, m.t / m.dur);
        m.x = lerp(m.from[0], m.to[0], k);
        m.z = lerp(m.from[1], m.to[1], k);
        m.y = lerp(m.from[2], m.to[2], k) + 4 * k * (1 - k) * m.arc;
        m.a += angDiff(laneFace(m) - m.a) * Math.min(1, dt * 18);
        if (k < 1) return;
        m.st = m.up ? "perch" : "wait";
        m.t = m.v = 0;
        return;
    }
    if (m.st === "perch") {
        // down again once it is quiet
        if (m.t < 0.4 || (live && racers().some((q) => threatens(q, m) || (Math.hypot(q.vx, q.vy) > 3 && Math.hypot(q.col - m.x, q.row - m.z) < 4)))) return;
        const [x, z] = pitPoint(pitDs(projectNear(m.x, m.z, nearestRacePathIdxTo(m.x, m.z), 4).s), wallDist + 8);
        hop(m, x, z, worldY(x, z), false);
        return;
    }
    m.y = ground;
    if (m.st === "down") {
        m.x += m.vx * dt;
        m.z += m.vz * dt;
        m.vx *= Math.exp(-5 * dt);
        m.vz *= Math.exp(-5 * dt);
        if (m.t > 1.5) {
            m.st = "wait";
            m.turn = 0;
        }
        return;
    }
    const o = live && carOfBox(m.box), role = ROLES[m.role], side = pit.side;
    // where to be: at the car, out of its way, or waiting
    let [tx, tz] = pitPoint(boxDs(m.box) + role.home[0], wallDist + role.home[1]), work = false;
    if (o && inPitLane(o) && inBox(o)) {
        if (o.serving && !o.full) {
            const c = Math.cos(o.angle), s = Math.sin(o.angle), put = (f, l) => [o.col + c * f - s * l, o.row + s * f + c * l];
            const [f, l0] = role.at, l = l0 * side, dx = m.x - o.col, dz = m.z - o.row, mf = dx * c + dz * s, ml = -dx * s + dz * c;
            // round the car, not through it
            if (m.role && ml * l < 0 && Math.abs(ml) > 0.25) [tx, tz] = Math.abs(mf) < 2 ? put(Math.sign(f) * 2.5, ml) : put(Math.sign(f) * 2.4, l);
            else {
                [tx, tz] = put(f, l);
                work = true;
            }
        } else if (o.served) {
            // whoever is on the far side stays there until the car is gone
            if (!m.role) [tx, tz] = pitPoint(boxDs(m.box) + 2.7, wallDist + 8);
            else if (projectNear(m.x, m.z, o.pi, 14).w * side < wallDist + PIT.stall - 0.4) [tx, tz] = pitPoint(boxDs(m.box) + role.at[0] * 1.6, wallDist + PIT.stall - 1.6);
        }
    }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    let face;
    if (d > 0.12) {
        m.v = Math.min(6, m.v + 22 * dt, d * 9 + 0.6);
        const k = Math.min(1, (m.v * dt) / d);
        m.x += dx * k;
        m.z += dz * k;
        m.st = d > 0.3 ? "run" : m.st;
        m.step += m.v * dt * 3.1;
        face = Math.atan2(dz, dx);
        if (d < 0.5 && work) face = Math.atan2(o.row - m.z, o.col - m.x);
    } else {
        m.v = 0;
        m.st = work ? "work" : "wait";
        face = work ? (m.role && m.role < 5 ? o.angle - (Math.PI / 2) * Math.sign(role.at[1]) * side : Math.atan2(o.row - m.z, o.col - m.x)) : m.role ? pitAngle(boxDs(m.box)) - (Math.PI / 2) * side : pitAngle(boxDs(m.box)) + Math.PI;
    }
    m.a += angDiff(face - m.a) * Math.min(1, dt * 11);
    if (!live) return;
    // everyone jumps back onto the wall when a car comes at him, except the man
    // with the lollipop: he trusts his own driver to stop
    for (const q of racers()) {
        const trusts = !m.role && q.box === m.box;
        if (!trusts && threatens(q, m)) return ontoWall(m);
        const ex = m.x - q.col, ez = m.z - q.row;
        if (Math.abs(ex) > 2.2 || Math.abs(ez) > 2.2 || q.wreck > 0 || airClearance(q) > 2.5) continue;
        const c = Math.cos(q.angle), s = Math.sin(q.angle), f = ex * c + ez * s, l = -ex * s + ez * c, v = Math.hypot(q.vx, q.vy);
        if (Math.abs(f) > 1.75 || Math.abs(l) > 0.92) continue;
        // his own car pulling away doesn't catch him out
        if (v > 6.5 && trusts && !(uTime.value < q.leaving)) return launchMan(m, q, v);
        if (v > 4 && !trusts) return ontoWall(m);
        if (Math.abs(l) > 0.6 || Math.abs(f) < 1.2) {
            const push = (0.93 - Math.abs(l)) * (l < 0 ? -1 : 1);
            m.x -= s * push;
            m.z += c * push;
        } else {
            m.x += c * (1.76 - Math.abs(f)) * Math.sign(f);
            m.z += s * (1.76 - Math.abs(f)) * Math.sign(f);
        }
    }
}
const laneFace = (m) => pitAngle(boxDs(m.box)) - (Math.PI / 2) * pit.side;
// Will this car run him over within the next moment?
function threatens(q, m) {
    const v = Math.hypot(q.vx, q.vy), dx = m.x - q.col, dz = m.z - q.row;
    if (v < 4 || q.wreck > 0 || Math.abs(dx) > 16 || Math.abs(dz) > 16) return false;
    const f = (dx * q.vx + dz * q.vy) / v, l = Math.abs(-dx * q.vy + dz * q.vx) / v;
    return f > -1.8 && f < v * 0.45 + 1.8 && l < 1.15;
}
function hop(m, x, z, y, up) {
    const d = Math.hypot(x - m.x, z - m.z);
    Object.assign(m, { st: "hop", t: 0, turn: 0, up, from: [m.x, m.z, m.y], to: [x, z, y], dur: 0.24 + d * 0.045, arc: 0.35 + d * 0.38 });
}
function ontoWall(m) {
    const ds = clamp(pitDs(projectNear(m.x, m.z, nearestRacePathIdxTo(m.x, m.z), 4).s), PIT.taper, PIT.end), [x, z] = pitPoint(ds, wallDist + PIT.ext + 0.16);
    hop(m, x, z, worldY(x, z) + 0.71, true);
}
function launchMan(m, o, v) {
    m.st = "fly";
    m.t = m.turn = 0;
    m.vx = o.vx * 0.72 + rnd(2);
    m.vz = o.vy * 0.72 + rnd(2);
    m.vy = 5.5 + v * 0.3;
    m.a = Math.atan2(-o.vy, -o.vx); // he saw it coming
    m.spin = 5 + v * 0.22;
    o.speed *= 0.93;
    sfxAiAi(earshot({ col: m.x, row: m.z }));
    if (o !== car) return;
    sfxThud(0.6);
    triggerRumble(0.5, 0.6, 160);
    shake(0.35);
    toast("Ai ai ai ai! Brake for your box", 1900);
    say("crew");
}
