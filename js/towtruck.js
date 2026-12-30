"use strict";
// ── Out of fuel: the car rolls to a stop, a tow truck backs up to it and
// takes it away, and that is the end of the race for the player ────────
const TOW = { from: 34, come: 3.2, hook: 1.3, haul: 3.6, gap: 4.5, v: 13, lift: 0.17 }; // start this far up the road; seconds for each part; truck to car, middle to middle; speed and angle of the car behind it
const rescue = { on: null, t: 0, all: 0, wait: 0, dry: 0, truck: null };

// Rivals plan their stops, and limp home if they ever get it wrong
const dry = (o) => o === car && pitting() && o.fuel <= 0;
const towed = (o) => o === car && !!rescue.on;
function resetTow() {
    rescue.on = rescue.truck = null;
    rescue.t = rescue.all = rescue.wait = rescue.dry = 0;
    race.outOfFuel = false;
}
function watchTank(dt) {
    if (!dry(car) || race.finished) return void (rescue.wait = rescue.dry = 0);
    if (!rescue.dry) {
        toast("Out of fuel", 2600);
        for (const d of [0, 0.16, 0.38]) sfxBeep(95 - d * 90, 0.12, "sawtooth", 0.16, d);
    }
    rescue.dry += dt;
    // rolled into its own box: saved by the crew. Blown up: that comes first
    if (car.wreck > 0 || car.airborne || (inPitLane(car) && inBox(car))) return void (rescue.wait = 0);
    if (Math.abs(car.speed) < 1 || (rescue.dry > 16 && Math.abs(car.speed) < 7)) rescue.wait += dt;
    else rescue.wait = 0;
    if (rescue.wait > 0.6) callTow();
}
function callTow() {
    rescue.on = "come";
    rescue.t = rescue.all = 0;
    rescue.s = car.s + TOW.from;
    rescue.s0 = car.s;
    rescue.w0 = car.w;
    rescue.spot = [car.col, car.row, car.angle];
    rescue.lane = inPitLane(car);
    // where to stop: measured straight, as a metre of centreline is more or less than that in a bend
    rescue.near = 1;
    for (; rescue.near < TOW.gap * 2.5; rescue.near += 0.1) {
        const [x, y] = towPoint(car.s + rescue.near);
        if (Math.hypot(x - car.col, y - car.row) >= TOW.gap) break;
    }
    const ahead = pathT[car.pi], back = Math.cos(car.angle) * ahead[0] + Math.sin(car.angle) * ahead[1] < 0;
    rescue.tail = back; // it stopped facing the wrong way: lifted by the tail
    rescue.truck = { owner: car, isVan: true, col: 0, row: 0, angle: 0, speed: 0, vx: 0, vy: 0, pi: car.pi, airborne: false, slip: 0, wheelRot: 0, steer: 0, y: 0, pitch: 0 };
    car.speed = car.vx = car.vy = car.throttle = car.braking = car.turbo = car.stun = car.oily = car.oilSpin = car.slip = car.slipSigned = car.skid = 0;
    car.handbrake = false;
    car.skidL = car.skidR = null;
    placeTruck();
}
// Its line: right in front of the car, then over to the driving lane
function towPoint(s) {
    const n = racePath.length, f = ((((s / pathStep) % n) + n) % n), i = Math.floor(f), j = (i + 1) % n, t = f - i;
    let ds = 0, road = clamp(rescue.w0, -(halfW - 1.4), halfW - 1.4);
    if (rescue.lane) {
        ds = pitDs(s);
        if (ds < PIT.len) road = pit.side * pitLine(ds, 0, false);
    }
    const w = lerp(rescue.w0, road, smooth(3, 13, Math.abs(s - rescue.s0)));
    return [lerp(racePath[i][0] + pathN[i][0] * w, racePath[j][0] + pathN[j][0] * w, t), lerp(racePath[i][1] + pathN[i][1] * w, racePath[j][1] + pathN[j][1] * w, t)];
}
// The road's own height where a jump leaves a gap in the ground
function towHeight(x, y, o) {
    const h = getTerrainHeight(x, y, o);
    return rail && rail.jump >= 0 && Math.abs(x - rail.x) < 9 ? Math.max(h, deckElev(o.s)) : h;
}
function placeTruck() {
    const q = rescue.truck, a = towPoint(rescue.s - 1.2), b = towPoint(rescue.s + 1.2), p = towPoint(rescue.s);
    q.angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    q.col = p[0];
    q.row = p[1];
    q.pi = Math.floor((((rescue.s / pathStep) % racePath.length) + racePath.length) % racePath.length);
    locate(q);
    const ha = towHeight(a[0], a[1], q), hb = towHeight(b[0], b[1], q);
    q.y = (ha + hb) / 2;
    q.pitch = Math.atan(((hb - ha) * HS) / 2.4);
    q.vx = Math.cos(q.angle) * q.speed;
    q.vy = Math.sin(q.angle) * q.speed;
}
function moveTow(dt) {
    const q = rescue.truck, was = rescue.t;
    rescue.t += dt;
    rescue.all += dt;
    const near = rescue.s0 + rescue.near;
    if (rescue.on === "come") {
        // backs up, slower as it gets close
        const u = Math.min(1, rescue.t / TOW.come), s = near + (TOW.from - rescue.near) * Math.pow(1 - u, 1.8);
        q.speed = (s - rescue.s) / dt;
        rescue.s = s;
        if (Math.floor(was / 0.55) !== Math.floor(rescue.t / 0.55)) sfxBeep(1150, 0.26, "square", 0.05);
        if (u >= 1) {
            rescue.on = "hook";
            rescue.t = 0;
            sfxThud(0.35);
        }
    } else if (rescue.on === "hook") {
        q.speed = 0;
        car.lift = (rescue.tail ? -1 : 1) * TOW.lift * smooth(0.25, 1, rescue.t / TOW.hook);
        if (rescue.t >= TOW.hook) {
            rescue.on = "haul";
            rescue.t = 0;
        }
    } else {
        q.speed = Math.min(TOW.v, q.speed + 6.5 * dt);
        rescue.s += q.speed * dt;
        if (rescue.t > TOW.haul && !race.finished) endTow();
    }
    placeTruck();
    // rivals can't push it away while it waits
    if (rescue.on === "come") [car.col, car.row, car.angle] = rescue.spot;
    // the car hangs on the hook and trails along behind
    if (rescue.on !== "come") {
        const k = 1 - Math.exp(-dt * 5), hx = q.col - Math.cos(q.angle) * 2.6, hy = q.row - Math.sin(q.angle) * 2.6, reach = TOW.gap - 2.6;
        const to = Math.atan2(hy - car.row, hx - car.col), face = rescue.tail ? to + Math.PI : to;
        car.angle += angDiff(face - car.angle) * k;
        car.col = lerp(car.col, hx - Math.cos(to) * reach, rescue.on === "hook" ? k : 1);
        car.row = lerp(car.row, hy - Math.sin(to) * reach, rescue.on === "hook" ? k : 1);
    }
    car.speed = rescue.on === "haul" ? (rescue.tail ? -q.speed : q.speed) : 0;
    car.vx = rescue.on === "haul" ? q.vx : 0;
    car.vy = rescue.on === "haul" ? q.vy : 0;
    car.steer = 0;
    locate(car);
    const h = getTerrainHeight(car.col, car.row, car), want = towHeight(car.col, car.row, car);
    car.airborne = want > h + 0.05;
    car.jumpBaseH = car.airborne ? want : 0;
    car.airHeight = car.vertVel = 0;
    car.prevH = car.fh = h;
    car.fv = car.groundVel = 0;
    car.prevCol = car.col;
    car.prevRow = car.row;
}
function skipTow() {
    if (rescue.all > 0.8 && !race.finished) endTow();
}
// The rivals get the time they were heading for, instead of being cut off
function endTow() {
    if (rescue.on === "come") car.lift = 0;
    const gone = performance.now() - race.raceStartAbsolute;
    const left = aiCars.filter((ai) => !hasFinished(ai)).map((ai) => ({ ai, p: ai.crossedStart ? progressOf(ai.pathIdx, ai.lap) : 0.02 }));
    for (const { ai, p } of left) race.results.push({ name: ai.name, color: ai.colors.top, time: gone * Math.max(1, race.totalLaps / Math.max(p, 0.02)) });
    race.outOfFuel = true;
    finalizeRace();
}

// ── the truck: day cab, plated deck with a winch, a boom with a hook, and
// a wheel lift that folds down and slides under the car's front tyres ──
let towModel = null;
const LIFT = { x: -2.5, y: 0.46, len: 2.62 }; // hinge of the wheel lift and its reach, in metres
function buildTowTruck() {
    if (towModel) return void (towModel.root.visible = false);
    const cm = carMaterials(), root = new THREE.Group(), tilt = new THREE.Group(), std = (o) => new THREE.MeshStandardMaterial(o);
    const Y = "#f2a900", K = "#17171a", half = 1.04, wh = { f: 1.9, b: -1.35, r: 0.44, w: 0.28 }, R = 0.55;
    const paint = rescuePaint(0xffb000), white = std({ color: 0xdedbd0, roughness: 0.42 }), yellow = std({ color: 0xe59a00, roughness: 0.45 });
    const black = [], chrome = [], steel = [], yel = [], red = [], orange = [], cones = [], sleeves = [];
    const both = (fn) => [1, -1].forEach(fn), T = tubeBetween;
    const cyl = (r, len, x, y, z, axis, r2 = r, seg = 18) => {
        const g = new THREE.CylinderGeometry(r2, r, len, seg);
        if (axis === "x") g.rotateZ(Math.PI / 2);
        if (axis === "z") g.rotateX(Math.PI / 2);
        return g.translate(x, y, z);
    };

    // ── cab, and the lockers under the deck
    tilt.add(mesh(profileBody([[0.7, 0.44], [0.7, 2.18, 0.1], [1.66, 2.18, 0.22], [2.1, 1.36, 0.08], [2.84, 1.2, 0.18], [2.9, 0.44]], half, [[wh.f, wh.r, R]]), paint));
    tilt.add(mesh(profileBody([[-2.55, 0.5], [-2.55, 1.02], [0.62, 1.02], [0.62, 0.5]], half, [[wh.b, wh.r, R]], 0.05, 0.04), white));
    // livery; the far side is drawn second, and there the words swap doors to stay in order
    let far = false;
    flanks(tilt, [-2.5, 0.6, 0.5, 1.0], half, (g, rect, text) => {
        g.beginPath();
        g.rect(-2.5, 0.5, 3.1, 0.5);
        g.arc(wh.b, wh.r, R + 0.03, 0, 7);
        g.clip("evenodd");
        rect(-2.5, 0.6, 0.94, 0.05, K);
        // locker doors with seams, hinges and latches
        for (const [a, b] of [[-0.68, -0.08], [-0.03, 0.56]]) {
            rect(a, b, 0.53, 0.39, "#8f8c84");
            rect(a + 0.012, b - 0.012, 0.542, 0.366, "#e2dfd5");
            rect((a + b) / 2 - 0.07, (a + b) / 2 + 0.07, 0.56, 0.035, "#2b2b2e");
            for (const x of [a + 0.08, b - 0.12]) rect(x, x + 0.04, 0.89, 0.02, "#55555a");
        }
        text("PIGLET", far ? 0.265 : -0.38, 0.76, 0.2, K);
        text("RECOVERY", far ? -0.38 : 0.265, 0.76, 0.16, K);
        far = true;
        // reflective tape along the bottom
        for (let x = -2.5, i = 0; x < 0.6; x += 0.15, i++) rect(x, x + 0.15, 0.5, 0.028, i % 2 ? "#f4f2ea" : "#c4231d");
        text("24 H", -2.2, 0.74, 0.22, "#b3161b");
    });
    flanks(tilt, [0.74, 2.8, 0.44, 2.1], half, (g, rect, text) => {
        g.beginPath();
        g.rect(0.74, 0.44, 2.06, 1.66);
        g.arc(wh.f, wh.r, R + 0.03, 0, 7);
        g.clip("evenodd");
        // sweeping black stripe over the door and the bonnet
        g.fillStyle = K;
        g.beginPath();
        g.moveTo(0.74, 0.98); g.lineTo(2.78, 1.1); g.lineTo(2.78, 1.15); g.lineTo(0.74, 1.12);
        g.fill();
        g.fillStyle = "#f4f2ea";
        g.beginPath();
        g.moveTo(0.74, 0.93); g.lineTo(2.78, 1.07); g.lineTo(2.78, 1.085); g.lineTo(0.74, 0.96);
        g.fill();
        g.strokeStyle = "rgba(20,12,0,.85)";
        g.lineWidth = 0.013;
        g.beginPath(); // door shut line, following the arch
        g.moveTo(0.86, 0.56); g.lineTo(0.86, 2.06); g.lineTo(1.64, 2.06); g.lineTo(2.02, 1.34); g.lineTo(2.02, 1.12); g.lineTo(1.62, 1.0); g.lineTo(1.4, 0.82); g.lineTo(1.34, 0.56);
        g.closePath();
        g.stroke();
        g.beginPath(); // bonnet
        g.moveTo(2.06, 1.24); g.lineTo(2.78, 1.13);
        g.stroke();
        text("OINK", 1.1, 0.75, 0.2, K);
    });
    const glass = sideGlass([[0.98, 1.36], [1.96, 1.36], [1.6, 2.02], [0.98, 2.02]], half);
    glass.push(crossPanel([2.07, 1.42], [1.72, 2.08], 0.9, 0.82, true, 0.012), box(0.02, 0.46, 1.3, 0.69, 1.78, 0));
    tilt.add(mesh(mergeParts(glass), cm.glass, false));

    // ── nose: grille, badge, bumper with a push bar, fog lamps, plate
    black.push(box(0.04, 0.32, 1.12, 2.9, 0.92, 0), box(0.16, 0.24, half * 2 + 0.04, 2.95, 0.54, 0), box(5.1, 0.16, 0.9, 0.1, 0.42, 0));
    for (let i = 0; i < 6; i++) chrome.push(box(0.025, 0.02, 1.08, 2.925, 0.79 + i * 0.052, 0));
    chrome.push(box(0.03, 0.34, 0.025, 2.93, 0.92, 0.55), box(0.03, 0.34, 0.025, 2.93, 0.92, -0.55), cyl(0.07, 0.03, 2.94, 0.92, 0, "x"));
    both((s) => {
        black.push(T([3.05, 0.42, s * 0.42], [3.12, 1.02, s * 0.42], 0.032), T([3.12, 1.02, s * 0.42], [3.06, 1.08, s * 0.3], 0.032));
        chrome.push(cyl(0.075, 0.05, 3.05, 0.56, s * 0.7, "x"));
        orange.push(box(0.05, 0.13, 0.12, 2.9, 0.9, s * 0.93), box(0.1, 0.05, 0.02, 2.62, 0.98, s * (half + 0.012)));
        // mirrors on their arms, door handles, grab rails, steps, wipers, mudflaps
        black.push(box(0.09, 0.36, 0.17, 2.06, 1.66, s * 1.27), box(0.09, 0.12, 0.15, 2.06, 1.4, s * 1.27), T([1.96, 1.82, s * 1.02], [2.06, 1.8, s * 1.22], 0.016, 6), T([2.02, 1.44, s * 1.02], [2.06, 1.46, s * 1.22], 0.016, 6));
        chrome.push(box(0.15, 0.03, 0.03, 0.98, 1.2, s * (half + 0.025)), T([0.79, 1.3, s * (half + 0.05)], [0.79, 1.95, s * (half + 0.05)], 0.014, 6), box(0.01, 0.3, 0.13, 2.01, 1.66, s * 1.27));
        steel.push(box(0.62, 0.035, 0.2, 1.02, 0.4, s * 1.0));
        black.push(box(0.05, 0.12, 0.05, 0.8, 0.44, s * 0.98), box(0.05, 0.12, 0.05, 1.24, 0.44, s * 0.98));
        black.push(T([2.12, 1.4, s * 0.5], [1.88, 1.82, s * 0.24], 0.011, 5), box(0.02, 0.32, 0.4, wh.b - 0.66, 0.3, s * 0.82));
        // wheel arch lips
        for (const [x, m] of [[wh.f, 1], [wh.b, 1]]) black.push(new THREE.TorusGeometry(R + 0.012, 0.024, 6, 26, Math.PI * m).translate(x, wh.r, s * (half + 0.004)));
    });
    // sun visor, air horns, aerial
    black.push(box(0.17, 0.025, 1.7, 1.81, 2.1, 0, -0.6), T([0.84, 2.18, 0.85], [0.7, 2.85, 0.85], 0.008, 5));
    for (const z of [0.86, 0.7]) chrome.push(cyl(0.02, 0.34, 1.42, 2.27, z, "x"), cyl(0.026, 0.12, 1.65, 2.27, z, "x", 0.065));

    // ── behind the cab: headboard, exhaust stack, fuel tank, spare wheel
    both((s) => black.push(box(0.07, 1.0, 0.07, 0.5, 1.52, s * 0.92)));
    black.push(box(0.07, 0.07, 1.9, 0.5, 2.0, 0), box(0.05, 0.05, 1.8, 0.5, 1.5, 0));
    for (let i = -4; i <= 4; i++) steel.push(T([0.5, 1.05, i * 0.19], [0.5, 1.98, i * 0.19], 0.011, 5));
    chrome.push(cyl(0.065, 1.35, 0.6, 1.72, -0.72, "y"), T([0.6, 2.38, -0.72], [0.5, 2.52, -0.72], 0.065, 14));
    for (let i = 0; i < 7; i++) black.push(cyl(0.08, 0.025, 0.6, 1.3 + i * 0.1, -0.72, "y"));

    // ── deck: tread plate, kerb rails, winch, tools
    const plate = makeCanvas(128), pg = plate.getContext("2d");
    pg.fillStyle = "#5c5e62";
    pg.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        pg.save();
        pg.translate(x * 32 + 16, y * 32 + 16);
        pg.rotate((x + y) % 2 ? 0.8 : -0.8);
        pg.fillStyle = "#34363a";
        pg.fillRect(-11, -2, 24, 7);
        pg.fillStyle = "#a9acb1";
        pg.fillRect(-12, -4, 24, 6);
        pg.restore();
    }
    const deckT = canvasTex(plate, { repeat: true });
    deckT.repeat.set(9, 6);
    tilt.add(mesh(new THREE.PlaneGeometry(3.12, 1.94).rotateX(-Math.PI / 2).translate(-0.98, 1.032, 0), std({ map: deckT, roughness: 0.45, metalness: 0.55 }), false));
    both((s) => {
        yel.push(box(3.1, 0.07, 0.05, -0.98, 1.06, s * 0.99));
        for (let i = 0; i < 5; i++) steel.push(new THREE.TorusGeometry(0.04, 0.011, 5, 10).translate(-2.3 + i * 0.6, 1.11, s * 0.95));
    });
    // winch: drum wound with cable between two cheeks, motor on one side
    black.push(box(0.5, 0.06, 0.95, -0.02, 1.06, 0), box(0.34, 0.36, 0.04, -0.02, 1.25, 0.34), box(0.34, 0.36, 0.04, -0.02, 1.25, -0.34), cyl(0.1, 0.24, -0.02, 1.25, 0.48, "z"));
    for (let i = 0; i < 13; i++) steel.push(new THREE.TorusGeometry(0.125, 0.026, 6, 18).translate(-0.02, 1.25, -0.29 + i * 0.048));
    // toolbox, jerry can, extinguisher, coiled chain, shovel, cones
    red.push(box(0.5, 0.26, 0.34, -0.75, 1.17, -0.74), cyl(0.065, 0.36, 0.36, 1.28, 0.8, "y"), new THREE.SphereGeometry(0.065, 12, 6).translate(0.36, 1.46, 0.8));
    black.push(cyl(0.02, 0.08, 0.36, 1.53, 0.8, "y"), T([0.36, 1.54, 0.8], [0.28, 1.3, 0.86], 0.012, 5));
    chrome.push(box(0.16, 0.025, 0.03, -0.75, 1.315, -0.74), box(0.05, 0.05, 0.01, -0.9, 1.22, -0.565), box(0.05, 0.05, 0.01, -0.6, 1.22, -0.565));
    yel.push(box(0.17, 0.38, 0.32, 0.32, 1.24, -0.4), cyl(0.03, 0.07, 0.32, 1.46, -0.3, "y"));
    black.push(T([0.32, 1.47, -0.52], [0.32, 1.47, -0.38], 0.014, 5));
    for (let i = 0; i < 9; i++) steel.push(new THREE.TorusGeometry(0.13 - (i % 3) * 0.03, 0.02, 5, 12).rotateX(Math.PI / 2 + 0.12 * Math.sin(i * 2)).translate(-1.95 + 0.02 * Math.cos(i * 3), 1.06 + i * 0.012, -0.72));
    yel.push(T([-1.7, 1.1, 0.86], [-0.55, 1.12, 0.86], 0.018, 6));
    steel.push(box(0.3, 0.025, 0.2, -1.83, 1.1, 0.84));
    for (let i = 0; i < 3; i++) {
        const y = 1.045 + i * 0.075;
        cones.push(cyl(0.12, 0.34, -1.25, y + 0.19, -0.74, "y", 0.03, 16), box(0.3, 0.025, 0.3, -1.25, y + 0.012, -0.74));
    }
    sleeves.push(cyl(0.079, 0.075, -1.25, 1.045 + 0.15 + 0.2, -0.74, "y", 0.061, 16));

    // ── boom: twin box girders from a pivot frame, cross braces, two rams, sheave
    const A = [-0.32, 1.22], B = [-2.85, 2.28], at = (t, z, up = 0) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t) + up, z * (1 - t * 0.72)], slope = Math.atan2(A[1] - B[1], A[0] - B[0]);
    both((s) => {
        const arm = new THREE.BoxGeometry(Math.hypot(A[0] - B[0], A[1] - B[1]), 0.15, 0.08).rotateZ(slope).rotateY(0), p = arm.attributes.position;
        for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + (A[0] + B[0]) / 2, p.getY(i) + (A[1] + B[1]) / 2, p.getZ(i) + s * lerp(0.13, 0.46, clamp((p.getX(i) + (A[0] - B[0]) / 2) / (A[0] - B[0]), 0, 1)));
        arm.computeVertexNormals();
        yel.push(arm);
        black.push(box(0.3, 0.32, 0.05, -0.34, 1.18, s * 0.53), cyl(0.05, 0.1, -0.32, 1.22, s * 0.54, "z"));
        // rams: painted barrel, bright rod
        black.push(T([-1.15, 1.06, s * 0.3], [-1.42, 1.44, s * 0.27], 0.055, 12));
        chrome.push(T([-1.42, 1.44, s * 0.27], [-1.62, 1.72, s * 0.25], 0.03, 10));
    });
    for (let i = 0; i < 5; i++) {
        const t = 0.12 + i * 0.18;
        yel.push(T(at(t, 0.44), at(t, -0.44), 0.026, 6), T(at(t, 0.44), at(t + 0.18, -0.44), 0.018, 5));
    }
    black.push(cyl(0.13, 0.07, B[0] - 0.05, B[1] + 0.02, 0, "z"), box(0.26, 0.26, 0.03, B[0] - 0.02, B[1], 0.07), box(0.26, 0.26, 0.03, B[0] - 0.02, B[1], -0.07));
    steel.push(T([-0.08, 1.37, 0], [B[0] + 0.02, B[1] + 0.15, 0], 0.013, 5)); // cable, drum to sheave

    // ── tail: hazard board, lamps, plate
    black.push(box(0.1, 0.2, half * 1.94, -2.6, 0.42, 0));
    const hz = makeCanvas(512, 112);
    chevrons(hz.getContext("2d"), 512, 112, Y, K, 34);
    tilt.add(mesh(crossPanel([-2.55, 0.56], [-2.55, 0.98], 0.98, 0.98, false, 0.012), decalMat(hz), false));
    const num = makeCanvas(256, 56), ng = num.getContext("2d");
    ng.fillStyle = "#f3efdf";
    ng.fillRect(0, 0, 256, 56);
    ng.fillStyle = "#111";
    ng.font = '700 52px "Barlow Condensed", "Arial Narrow", sans-serif';
    ng.textAlign = "center";
    ng.textBaseline = "middle";
    ng.fillText("P1G  T0W", 128, 31);
    const numM = decalMat(num);
    tilt.add(mesh(crossPanel([-2.655, 0.36], [-2.655, 0.48], 0.27, 0.27, false), numM, false), mesh(crossPanel([3.035, 0.42], [3.035, 0.54], 0.27, 0.27, true), numM, false));
    const headM = addLamps(tilt, 2.88, 0.92, 0.75, 0.115), tailM = tailLamps();
    headM.emissiveIntensity = 5;
    tailM.emissiveIntensity = 3;
    tilt.add(mesh(mergeParts([1, -1].flatMap((s) => [box(0.03, 0.12, 0.17, -2.665, 0.43, s * 0.86), box(0.04, 0.05, 0.12, 0.45, 2.06, s * 0.78)])), tailM, false));
    // work lamps on the headboard, aimed at the job
    both((s) => black.push(box(0.09, 0.13, 0.18, 0.44, 2.12, s * 0.5)));
    tilt.add(mesh(mergeParts([1, -1].map((s) => box(0.012, 0.1, 0.15, 0.39, 2.115, s * 0.5))), std({ color: 0xffffff, emissive: 0xfff1d0, emissiveIntensity: 5 }), false));

    for (const [list, m] of [[black, cm.black], [chrome, cm.chrome], [steel, cm.steel], [yel, yellow], [red, std({ color: 0xb01812, roughness: 0.4 })], [cones, std({ color: 0xf04a0c, roughness: 0.55 })], [sleeves, white], [orange, std({ color: 0xff7a00, roughness: 0.2, emissive: 0xff6a00, emissiveIntensity: 0.6 })]]) tilt.add(mesh(mergeParts(list), m));
    const beacons = lightBar(tilt, 1.16, 2.19, 0.8, 0xff8a00, 0xff8a00);
    beacons.forEach((b, i) => {
        b.pool.position.y = 0.16; // clear of the road where it isn't quite flat
        tilt.add(b.pool);
        // a second pair on the headboard, over the job
        tilt.add(mesh(cyl(0.06, 0.12, 0.5, 2.1, i ? 0.92 : -0.92, "y", 0.05), b.mat, false));
    });

    // ── hook on its cable: swings a little
    const hook = new THREE.Group();
    hook.position.set(B[0] - 0.17, B[1], 0);
    hook.add(mesh(mergeParts([T([0, 0, 0], [0, -0.62, 0], 0.013, 5), cyl(0.035, 0.1, 0, -0.78, 0, "y")]), cm.steel), mesh(mergeParts([box(0.13, 0.2, 0.1, 0, -0.68, 0)]), yellow), mesh(new THREE.TorusGeometry(0.085, 0.026, 8, 18, 4.3).rotateZ(2.6).translate(-0.01, -0.91, 0), cm.steel));
    tilt.add(hook);
    // ── wheel lift, drawn lying down, hinged at the tail
    const lift = new THREE.Group(), L = LIFT.len;
    lift.position.set(LIFT.x, LIFT.y, 0);
    const lk = [box(1.3, 0.15, 0.2, -0.65, 0, 0), box(0.12, 0.22, 0.3, 0, 0, 0)], ly = [box(0.14, 0.11, 1.75, -L, -0.01, 0)];
    both((s) => { // L-shaped arms that hold the tyres
        ly.push(box(0.62, 0.08, 0.07, -L - 0.26, 0, s * 0.5), box(0.62, 0.08, 0.07, -L - 0.26, 0, s * 0.86));
        lk.push(box(0.09, 0.09, 0.44, -L - 0.55, 0.01, s * 0.68));
    });
    lift.add(mesh(mergeParts(lk), cm.black), mesh(mergeParts([box(L - 1.2, 0.1, 0.14, -1.2 - (L - 1.2) / 2, 0, 0)]), cm.chrome), mesh(mergeParts(ly), yellow), mesh(mergeParts([1, -1].map((s) => box(0.012, 0.05, 0.16, -L - 0.602, 0.01, s * 0.68))), tailM, false));
    tilt.add(lift);

    const wheels = [];
    for (const [x, w, z] of [[wh.f, wh.w, half - 0.15], [wh.b, wh.w, half - 0.15], [wh.b, wh.w, half - 0.47]]) for (const s of [1, -1]) {
        const g = makeWheel(wh.r, w, "muscle", 0xcfd1d4), hub = new THREE.Group();
        if (s < 0) g.rotation.y = Math.PI;
        hub.position.set(x, wh.r, s * z);
        hub.add(g);
        tilt.add(hub);
        wheels.push({ hub, spin: g.userData.spin, side: s, front: x === wh.f });
    }
    // the spare, flat on the deck under the boom
    const spare = makeWheel(wh.r * 0.92, 0.24, "muscle", 0xcfd1d4);
    spare.rotation.x = -Math.PI / 2;
    spare.position.set(-2.1, 1.17, 0.12);
    tilt.add(spare);

    root.scale.setScalar(M);
    root.add(tilt);
    root.visible = false;
    scene.add(root);
    towModel = { root, tilt, beacons, wheels, lift, hook, r: wh.r, sway: 0, lastV: 0 };
}
function updateTowView(dt) {
    if (!towModel) return;
    const q = rescue.truck, m = towModel;
    m.root.visible = !!q && (gameState === STATE.RACING || gameState === STATE.PAUSED);
    if (!m.root.visible) return;
    m.root.position.set(q.col, q.y * HS, q.row);
    m.root.rotation.y = -q.angle;
    m.tilt.rotation.z = q.pitch;
    q.wheelRot += (q.speed / (m.r * M)) * dt * PACE;
    for (const w of m.wheels) w.spin.rotation.z = -q.wheelRot * w.side;
    // the wheel lift folds down on the way, slides under and comes up with the car
    const down = rescue.on === "come" ? smooth(0.3, 0.62, rescue.t / TOW.come) : 1, up = Math.abs(car.lift || 0) / TOW.lift;
    m.lift.rotation.z = lerp(-1.42, Math.asin((LIFT.y - lerp(0.13, 0.42, up)) / LIFT.len), down);
    // the hook hangs back when the truck pulls away
    const acc = dt ? clamp((q.speed - m.lastV) / dt, -12, 12) : 0;
    m.lastV = q.speed;
    m.sway = lerp(m.sway, acc * 0.02, Math.min(1, dt * 4));
    m.hook.rotation.z = -m.sway + 0.05 * Math.sin(uTime.value * 3.1);
    m.hook.rotation.x = 0.04 * Math.sin(uTime.value * 2.3);
    flashBeacons(m);
}
