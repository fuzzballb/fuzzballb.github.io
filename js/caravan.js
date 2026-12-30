"use strict";
// ── Caravans (optional, switched on in the menu) ───────────────────────
// One axle, one tow ball. The tyres hold on until a corner is taken hard,
// then the van swings out and tugs at whatever tows it.
let caravansOn = loadPref("caravans", "off") === "on";
const VAN = { L: 2.1, grip: 16, hold: 36, tug: 0.07, fold: 1.05 }; // L: ball to axle
const HITCH = { compact: 2.2, muscle: 2.5, wedge: 2.3, formula: 2.4, cow: 1.55, pig: 1.75, police: 2.4, ambulance: 2.55, firetruck: 2.85 }; // metres behind the middle

function toggleCaravans() {
    caravansOn = !caravansOn;
    savePref("caravans", caravansOn ? "on" : "off");
    say(caravansOn ? "caravans" : "nocaravans");
    // the demo race behind the menu shows it straight away
    for (const ai of aiCars) hitchUp(ai, ai.shape);
    buildVans(aiCars);
}
function hitchUp(o, shape) {
    o.van = null;
    if (!caravansOn || (o === car && trial())) return;
    const van = {
        owner: o, isVan: true, reach: (HITCH[shape] || 2.2) / 1.42, wheelRot: 0,
        get wreck() { return o.wreck; }, get grace() { return o.grace; }, get stun() { return o.stun; }, get maxSpeed() { return o.maxSpeed; },
    };
    o.van = van;
    straighten(o);
}
const ballOf = (o) => [o.col - Math.cos(o.angle) * o.van.reach, o.row - Math.sin(o.angle) * o.van.reach];
// Straight behind the car again, after a restart or a rescue
function straighten(o) {
    const v = o.van;
    if (!v) return;
    const [bx, by] = ballOf(o), c = Math.cos(o.angle), s = Math.sin(o.angle);
    Object.assign(v, {
        angle: o.angle, col: bx - c * VAN.L, row: by - s * VAN.L, vx: c * o.speed, vy: s * o.speed, speed: o.speed, slip: 0, slipSigned: 0,
        airborne: false, airHeight: 0, vertVel: 0, jumpBaseH: 0, groundVel: 0, prevH: undefined, fh: undefined, fv: 0, skid: 0, skidL: null, skidR: null, scrape: 0, squash: 0, pi: o.pi,
    });
    v.prevCol = v.col;
    v.prevRow = v.row;
    locate(v);
}
// A tonne on the back: a little slower everywhere
function towing(o) {
    if (!caravansOn || (o === car && trial())) return;
    o.maxSpeed *= 0.95;
    if (o.accel) o.accel *= 0.88;
    if (o.latGrip) o.latGrip *= 0.88;
}
const vansOf = (cars) => cars.map((o) => o.van).concat(rescue.on && cars.includes(car) ? rescue.truck : null).filter(Boolean); // and the tow truck: also something to steer round

function updateVans(dt) {
    for (const o of gameState === STATE.RACING ? racers() : aiCars) if (o.van) moveVan(o, o.van, dt);
}
// Back over the barrier, if it was pulled across
function keepInside(v) {
    const { d: over, dir: side } = barrierAt(v, 0.8);
    if (over <= 0) return false;
    const n = racePath.length, p = racePath[v.pi], q = racePath[(v.pi + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    v.col += ((q[1] - p[1]) / l) * side * over;
    v.row -= ((q[0] - p[0]) / l) * side * over;
    locate(v);
    return true;
}
function moveVan(o, v, dt) {
    const x0 = v.col, y0 = v.row, flying = airClearance(v) > 0.2, onTrack = onTarmac(v.col, v.row, v);
    // sideways grip, up to the point where the tyres slide
    const nx = -Math.sin(v.angle), ny = Math.cos(v.angle), lat = v.vx * nx + v.vy * ny;
    const g = Math.sqrt(currentLevel.gripMul || 1) * (flying ? 0.05 : onTrack ? 1 : 0.6);
    const hold = Math.sign(lat) * Math.min(Math.abs(lat) * (1 - Math.exp(-VAN.grip * dt)), VAN.hold * g * dt);
    v.vx -= nx * hold;
    v.vy -= ny * hold;
    v.col += v.vx * dt;
    v.row += v.vy * dt;
    locate(v);
    v.speed = Math.hypot(v.vx, v.vy);
    hitBarrier(v, dt, o === car && gameState === STATE.RACING);
    // held by the drawbar on one side and the barrier on the other: settle between them
    const [bx, by] = ballOf(o), px = v.col, py = v.row;
    let a = 0, rel = 0;
    for (let k = 0; k < 3; k++) {
        rel = clamp(angDiff(Math.atan2(by - v.row, bx - v.col) - o.angle), -VAN.fold, VAN.fold);
        a = o.angle + rel;
        v.col = clamp(bx - Math.cos(a) * VAN.L, 1, MAP_SIZE - 1);
        v.row = clamp(by - Math.sin(a) * VAN.L, 1, MAP_SIZE - 1);
        locate(v);
        if (!keepInside(v)) break;
    }
    const cx = v.col - px, cy = v.row - py;
    v.angle = a;
    v.vx = clamp((v.col - x0) / dt, -45, 45);
    v.vy = clamp((v.row - y0) / dt, -45, 45);
    v.speed = Math.hypot(v.vx, v.vy);
    // and the car feels it: a sideways tug at the back
    if (!flying && !o.airborne) {
        const hx = -Math.sin(o.angle), hy = Math.cos(o.angle), pull = clamp(-(cx * hx + cy * hy) / dt, -8, 8) * VAN.tug;
        o.vx += hx * pull;
        o.vy += hy * pull;
        o.angle += Math.sin(rel) * Math.min(1, Math.abs(o.speed) / 20) * 0.45 * dt * (o.speed < 0 ? -1 : 1);
    }
    updateVertical(v, dt, 30, false);
    // never far above or below the car it hangs on to
    const dh = altitude(v) - altitude(o), far = 2.6;
    if (Math.abs(dh) > far && (o.airborne || v.airborne)) {
        const want = altitude(o) + Math.sign(dh) * far, h = getTerrainHeight(v.col, v.row, v);
        if (want > h) {
            if (!v.airborne) launch(v, h, 0);
            v.airHeight = want - v.jumpBaseH;
            v.vertVel = o.vertVel || 0;
        } else {
            // high on a banked bend: the wheels stay down
            v.airborne = false;
            v.airHeight = v.vertVel = v.jumpBaseH = v.groundVel = v.fv = 0;
            v.prevH = v.fh = h;
        }
    }
    v.slipSigned = -v.vx * Math.sin(a) + v.vy * Math.cos(a);
    v.slip = Math.abs(v.slipSigned);
    tyreEffects(v, dt, onTrack, false);
}
