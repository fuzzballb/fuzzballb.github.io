"use strict";
// ── Weapons: missiles, mines, oil, armour (optional, switched on in the menu) ─
let weaponsOn = loadPref("weapons", "off") === "on";
const WEAPONS = [
    { id: "front", name: "Missile", ammo: 4, damage: 34 },
    { id: "rear", name: "Rear missile", ammo: 3, damage: 34 },
    { id: "homing", name: "Homing missile", ammo: 2, damage: 34 },
    { id: "orbit", name: "Orbiters", ammo: 1, damage: 26 },
    { id: "mine", name: "Mine", ammo: 3, damage: 42 },
    { id: "oil", name: "Oil slick", ammo: 3, damage: 0 },
];
const W_ID = Object.fromEntries(WEAPONS.map((w, i) => [w.id, i]));
const WRECK_TIME = 3.6, STUN_TIME = 0.9, MAX_MINES = 40, MAX_SHOTS = 40;
const shots = []; // missiles in flight, orbiters included
const mines = [];
const lockOn = { on: false, beep: 0 }; // a homing missile is after the player

function toggleWeapons() {
    weaponsOn = !weaponsOn;
    savePref("weapons", weaponsOn ? "on" : "off");
    if (weaponsOn) say("carnage");
}
const racers = () => [car, ...aiCars];
const racerName = (o) => (o === car ? "Player" : o.name);
const hasFinished = (o) => race.results.some((r) => r.name === racerName(o));
const dazed = (o) => o.wreck > 0 || o.stun > 0;
const canBeHit = (o) => !(o.wreck > 0) && !(o.grace > 0) && !hasFinished(o) && !towed(o);
function resetWeapons() {
    shots.length = mines.length = slicks.length = 0;
    lockOn.on = false;
    clearWrecks();
    resetPits();
    for (const o of racers()) {
        o.ammo = weaponsOn && !trial() ? WEAPONS.map((w) => w.ammo) : null;
        o.armour = 100;
        o.weapon = 0;
        o.stun = o.wreck = o.grace = o.reload = 0;
        o.armedLap = 0;
        o.trigger = 5 + Math.random() * 5; // rivals hold fire at the start
    }
}

function cycleWeapon(dir = 1, to) {
    if (!car.ammo || race.finished) return;
    const n = WEAPONS.length;
    if (to !== undefined) car.weapon = to;
    else {
        // skip what has run out, unless everything has
        let i = car.weapon;
        for (let k = 0; k < n; k++) {
            i = (i + dir + n) % n;
            if (car.ammo[i]) break;
        }
        car.weapon = i;
    }
    sfxBeep(720, 0.05, "triangle", 0.12);
}

function fireWeapon(o, w = o.weapon) {
    if (towed(o)) return skipTow();
    if (!o.ammo || gameState !== STATE.RACING || race.finished || isCountingDown() || dazed(o) || o.reload > 0 || hasFinished(o)) return false;
    const id = WEAPONS[w].id, c = Math.cos(o.angle), s = Math.sin(o.angle);
    const blocked = !o.ammo[w] || (id === "mine" || id === "oil" ? airClearance(o) > 0.25 || (id === "mine" && mines.length >= MAX_MINES) || (rail && !o.deck && Math.abs(o.col - rail.x) < 5) : shots.length >= MAX_SHOTS - 1);
    if (blocked) {
        if (o === car) sfxBeep(150, 0.09, "square", 0.12);
        return false;
    }
    o.ammo[w]--;
    o.reload = 0.4;
    if (id === "mine") {
        const v = o.van, m = { col: v ? v.col - Math.cos(v.angle) * 2 : o.col - c * 2.1, row: v ? v.row - Math.sin(v.angle) * 2 : o.row - s * 2.1, pi: o.pi, owner: o, age: 0, seen: Math.random() < 0.6 };
        locate(m);
        m.y = getTerrainHeight(m.col, m.row, m);
        mines.push(m);
        if (o === car) sfxBeep(240, 0.12, "square", 0.14);
    } else if (id === "oil") dropOil(o);
    else if (id === "orbit") {
        for (const k of [0, Math.PI]) shots.push({ kind: id, owner: o, turn: k, age: 0, life: 7, damage: WEAPONS[w].damage, col: o.col, row: o.row, angle: 0, y: altitude(o) + 1.4, pi: o.pi });
        sfxLaunch(earshot(o));
    } else {
        const back = id === "rear" ? -1 : 1, off = back < 0 && o.van ? 5 : 1.7, t = id === "homing" ? carAhead(o, 110) : null;
        const m = {
            kind: id, owner: o, damage: WEAPONS[w].damage, age: 0, life: id === "homing" ? 6 : 2.4, target: t, pi: o.pi,
            col: o.col + c * back * off, row: o.row + s * back * off,
            angle: aimFrom(o, back), speed: id === "homing" ? 36 : back > 0 ? Math.max(38, o.speed + 18) : 30,
            y: altitude(o) + 1.2, airborne: true, airHeight: 0,
        };
        m.jumpBaseH = m.y;
        locate(m);
        shots.push(m);
        sfxLaunch(earshot(o));
    }
    if (o === car && !o.ammo[w]) cycleWeapon(1);
    return true;
}
// Straight shots get a little help: they lead a car that is nearly lined up
function aimFrom(o, back) {
    const a0 = o.angle + (back < 0 ? Math.PI : 0);
    let best = null, bd = 30;
    for (const t of racers()) {
        if (t === o || !canBeHit(t) || Math.abs(altitude(t) - altitude(o)) > 3) continue;
        const d = Math.hypot(t.col - o.col, t.row - o.row), T = d / (back > 0 ? 38 : 30);
        const a = angDiff(Math.atan2(t.row + t.vy * T - o.row, t.col + t.vx * T - o.col) - a0);
        if (d < bd && Math.abs(a) < 0.16) {
            bd = d;
            best = a;
        }
    }
    return a0 + (best || 0);
}
// Next car up the road, within reach
function carAhead(o, reach) {
    const n = racePath.length;
    let best = null, bd = reach / pathStep;
    for (const t of racers()) {
        const d = (t.pi - o.pi + n) % n;
        if (t !== o && d > 2 && d < bd && !hasFinished(t)) {
            bd = d;
            best = t;
        }
    }
    return best;
}
const earshot = (o) => clamp(1.1 - Math.hypot(o.col - car.col, o.row - car.row) / 60, 0, 1);

function hitCar(o, damage, by) {
    if (!canBeHit(o)) return;
    o.armour = Math.max(0, o.armour - damage);
    o.turbo = 0;
    o.speed *= 0.4;
    o.vx *= 0.55;
    o.vy *= 0.55;
    if (!o.airborne) launch(o, getTerrainHeight(o.col, o.row, o), 5);
    const dead = o.armour <= 0;
    if (dead && by === car && o !== car) say("wreck");
    if (dead) wreckCar(o, o === car ? (by === car ? "Wrecked by your own weapon" : nice(by.name) + " wrecked you") : by === car ? "You wrecked " + nice(o.name) : null);
    else {
        o.stun = STUN_TIME;
        o.grace = STUN_TIME + 0.6;
    }
    if (o === car) {
        triggerRumble(1, 1, dead ? 500 : 250);
        shake(dead ? 1 : 0.7);
    }
}
function wreckCar(o, text) {
    o.wreck = WRECK_TIME;
    o.stun = 0;
    blowUp(o);
    sfxExplosion(earshot(o), true);
    if (o === car) shake(1);
    if (text) toast(text, 2200);
}
function explode(col, row, y, size) {
    spawnBlast(col, row, y, size);
    sfxExplosion(earshot({ col, row }) * (size > 1 ? 1 : 0.75));
}

function updateWeapons(dt) {
    if ((!car.ammo && !pit) || gameState !== STATE.RACING || isCountingDown()) return;
    const all = racers();
    for (const o of all) {
        o.reload = Math.max(0, o.reload - dt);
        o.grace = Math.max(0, o.grace - dt);
        o.stun = Math.max(0, o.stun - dt);
        if (o.wreck > 0) {
            o.wreck -= dt;
            if (Math.random() < dt * 40) spawnBurn(o.col, o.row, altitude(o) + 1.5, 1);
            if (o.wreck <= 0) recover(o);
        } else if (o.armour < (pit && !o.ammo ? 55 : 100) && !o.serving) {
            // smokes from the first hit on: thicker and darker the worse it gets
            const bad = 1 - o.armour / 100;
            if (Math.random() < dt * (26 + 34 * bad)) spawnDamageSmoke(o, bad);
        }
        // one of everything back at the start of each new lap
        const lap = o === car ? race.lap : o.lap;
        if (o.ammo && lap > o.armedLap) {
            o.armedLap = lap;
            o.ammo = o.ammo.map((a, i) => Math.min(WEAPONS[i].ammo, a + 1));
            if (o === car && lap < race.totalLaps) toast("Rearmed", 1100);
        }
    }
    if (!car.ammo) return;
    for (const ai of aiCars) if (!ai.pitting) aiTrigger(ai, dt);
    updateOil(dt, all);

    lockOn.on = false;
    for (let i = shots.length - 1; i >= 0; i--) if (!moveShot(shots[i], dt, all)) shots.splice(i, 1);
    if (lockOn.on && (lockOn.beep -= dt) <= 0) {
        lockOn.beep = 0.28;
        sfxBeep(1500, 0.07, "square", 0.1);
    }
    for (let i = mines.length - 1; i >= 0; i--) {
        const m = mines[i];
        m.age += dt;
        for (const o of all) {
            // clear of your own mine for a moment; jump one and you're safe
            if (m.age < (o === m.owner ? 1.5 : 0.3) || Math.min(Math.hypot(o.col - m.col, o.row - m.row), o.van ? Math.hypot(o.van.col - m.col, o.van.row - m.row) : 9) > 1.35 || Math.abs(altitude(o) - m.y) > 1.5 || !canBeHit(o)) continue;
            explode(m.col, m.row, m.y, 1.2);
            hitCar(o, WEAPONS[W_ID.mine].damage, m.owner);
            mines.splice(i, 1);
            break;
        }
    }
}

function moveShot(m, dt, all) {
    m.age += dt;
    if (m.kind === "orbit") {
        if (m.age > m.life || m.owner.wreck > 0 || hasFinished(m.owner)) return false;
        m.turn += dt * 5.5;
        const r = 3 * smooth(0, 0.5, m.age);
        m.col = m.owner.col + Math.cos(m.turn) * r;
        m.row = m.owner.row + Math.sin(m.turn) * r;
        m.angle = m.turn + Math.PI / 2;
        m.y = altitude(m.owner) + 1.4;
    } else {
        if (m.kind === "homing") {
            const t = m.target;
            if (t && hasFinished(t)) m.target = null;
            const near = t && Math.hypot(t.col - m.col, t.row - m.row) < 13 && Math.abs(altitude(t) - m.y) < 4;
            const p = near ? [t.col, t.row] : linePoint(m.pi + Math.round(8 / pathStep));
            m.angle += clamp(angDiff(Math.atan2(p[1] - m.row, p[0] - m.col) - m.angle) * 9, -5, 5) * dt;
            if (m.target === car) lockOn.on = true;
        }
        m.col = clamp(m.col + Math.cos(m.angle) * m.speed * dt, 1, MAP_SIZE - 1);
        m.row = clamp(m.row + Math.sin(m.angle) * m.speed * dt, 1, MAP_SIZE - 1);
        locate(m);
        // hug the road, but sail over dips
        m.y = m.jumpBaseH = Math.max(getTerrainHeight(m.col, m.row, m) + 1.2, m.y - 9 * dt);
        if (m.age > m.life || barrierAt(m, 0.4).d > 0 || (rail && trainHits(m)) || (motor && shotHitsTraffic(m))) {
            explode(m.col, m.row, m.y, 0.8);
            return false;
        }
    }
    if (Math.random() < dt * (m.kind === "orbit" ? 25 : 70)) spawnTrail(m.col - Math.cos(m.angle) * 0.5, m.row - Math.sin(m.angle) * 0.5, m.y);
    for (const o of all) {
        if (o === m.owner || !canBeHit(o)) continue;
        // distance to the length of the car, not just its middle
        const touches = (b) => {
            const dx = m.col - b.col, dy = m.row - b.row, c = Math.cos(b.angle), s = Math.sin(b.angle);
            const f = dx * c + dy * s, l = -dx * s + dy * c;
            return Math.hypot(f - clamp(f, -1, 1), l) <= 0.95 && Math.abs(altitude(b) + 1 - m.y) <= 2.6;
        };
        if (!touches(o) && !(o.van && touches(o.van))) continue;
        explode(m.col, m.row, m.y, 1);
        hitCar(o, m.damage, m.owner);
        return false;
    }
    return true;
}

// Wreck cleared away: a repaired car on the racing line, rolling
function recover(o) {
    const i = o.pi, p = linePoint(i);
    placeOnGrid(o, { col: p[0], row: p[1], angle: Math.atan2(pathT[i][1], pathT[i][0]), idx: i });
    o.wreck = 0;
    o.armour = pit ? 60 : 100; // patched up; the pits do it properly
    o.grace = 2;
    o.speed = 9;
    o.vx = pathT[i][0] * 9;
    o.vy = pathT[i][1] * 9;
    if (o === car) cutCamera();
}

// Rivals: fire when something is worth firing at, whoever it is
function aiTrigger(ai, dt) {
    ai.trigger -= dt;
    if (ai.trigger > 0 || !race.raceStarted || dazed(ai) || hasFinished(ai)) return;
    ai.trigger = 0.25; // look again soon
    const c = Math.cos(ai.angle), s = Math.sin(ai.angle), has = (id) => ai.ammo[W_ID[id]] > 0, pick = [];
    for (const o of racers()) {
        if (o === ai || !canBeHit(o) || Math.abs(altitude(o) - altitude(ai)) > 3) continue;
        const dx = o.col - ai.col, dy = o.row - ai.row, f = dx * c + dy * s, l = Math.abs(-dx * s + dy * c);
        if (f > 5 && f < 26 && l < 0.6 + f * 0.09 && has("front")) pick.push("front");
        if (f < -4 && f > -20 && l < 0.6 - f * 0.08 && has("rear")) pick.push("rear");
        if (f < -4 && f > -15 && l < 3 && has("mine")) pick.push("mine");
        if (f < -5 && f > -18 && l < 3 && has("oil")) pick.push("oil");
        if (Math.hypot(dx, dy) < 4.5 && has("orbit")) pick.push("orbit");
    }
    if (has("homing") && Math.random() < 0.06) {
        const t = carAhead(ai, 70);
        if (t && canBeHit(t)) pick.push("homing");
    }
    if (pick.length && fireWeapon(ai, W_ID[pick[Math.floor(Math.random() * pick.length)]])) ai.trigger = (8 + Math.random() * 8) * difficulty().calm;
}
