"use strict";
// ── Cars: player handling, AI drivers, contacts ────────────────────────
const car = {
    col: 0, row: 0, prevCol: 0, prevRow: 0, angle: 0, speed: 0,
    vx: 0, vy: 0, maxSpeed: 25, accel: 18, brake: 30, friction: 8,
    turnSpeed: 2.5, grip: 9, slip: 0,
    airHeight: 0, vertVel: 0, gravity: 30, jumpBaseH: 0, airborne: false,
    // visual state
    steer: 0, throttle: 0, braking: 0, handbrake: false, wheelRot: 0,
};
const aiCars = [];

function applyCarStats(typeIdx) {
    const t = CAR_TYPES[typeIdx];
    Object.assign(car, t.stats);
    PLAYER_COLORS = t.colors;
}
let PLAYER_COLORS = CAR_TYPES[0].colors;

function placeOnGrid(obj, slot) {
    obj.col = obj.prevCol = slot.col;
    obj.row = obj.prevRow = slot.row;
    obj.angle = slot.angle;
    obj.speed = obj.vx = obj.vy = obj.slip = 0;
    obj.airHeight = obj.vertVel = obj.jumpBaseH = 0;
    obj.airborne = false;
    obj.steer = obj.throttle = obj.braking = 0;
    obj.groundVel = 0;
    obj.prevH = obj.fh = undefined;
    obj.fv = 0;
    obj.wheelRot = 0;
    obj.draft = obj.wake = obj.passing = obj.turbo = obj.oily = obj.oilSpin = obj.lift = 0;
    obj.skidL = obj.skidR = null;
    obj.pi = slot.idx;
    obj.pitting = obj.push = 0;
    locate(obj);
    straighten(obj);
}

function initCar() {
    placeOnGrid(car, getStartFormation()[RIVALS]);
    applyCarStats(ui.carSelIdx);
    towing(car);
    hitchUp(car, CAR_TYPES[ui.carSelIdx].shape);
}

// Height over the ground right now; tiny hops don't count as flying
function airClearance(o) {
    if (!o.airborne) return 0;
    return o.jumpBaseH + o.airHeight - getTerrainHeight(o.col, o.row, o);
}

const altitude = (o) => (o.airborne ? o.jumpBaseH + o.airHeight : getTerrainHeight(o.col, o.row, o));

function updateCar(dt) {
    pollGamepad();
    const flying = airClearance(car) > 0.25;
    const onTrack = onTarmac(car.col, car.row, car);

    // ── steering
    let steer = 0, digital = false;
    if (keys.has("ArrowLeft") || keys.has("a")) { steer -= 1; digital = true; }
    if (keys.has("ArrowRight") || keys.has("d")) { steer += 1; digital = true; }
    if (touch.active) { steer = touch.steer; digital = true; }
    if (gamepadState.connected && Math.abs(gamepadState.steer) > 0) {
        steer = gamepadState.steer;
        digital = false;
    }
    if (car.wreck > 0) steer = 0;
    // keys ramp in over a few frames, so taps give fine corrections
    car.steer += (steer - car.steer) * Math.min(1, dt * (digital ? 13 : 24));
    const sf = Math.min(1, Math.abs(car.speed) / car.maxSpeed);
    const turnMul = 0.4 + 0.7 * smooth(0, 1, sf);
    const roll = Math.min(1, Math.abs(car.speed) / 3) * Math.sign(car.speed || 1);
    car.handbrake = keys.has(" ") || gamepadState.handbrake || touch.hand;
    const hb = car.handbrake && !flying && car.speed > 4;
    // the throttle and brake of the last step are close enough here; the handbrake swings the tail instead
    const under = hb ? 0 : understeer(car, car.throttle, car.braking);
    car.angle += car.steer * car.turnSpeed * turnMul * dt * roll * (flying ? 0.2 : 1) * (hb ? 1.25 : 1) * (1 - under) * (1 - 0.45 * oilK(car));
    if (!flying) car.angle += (car.oilSpin || 0) * dt;
    car.push = flying ? 0 : under * Math.abs(car.steer);

    // ── throttle and brakes
    let gas = keys.has("ArrowUp") || keys.has("w") || touch.gas ? 1 : 0;
    let brk = keys.has("ArrowDown") || keys.has("s") || touch.brake ? 1 : 0;
    if (gamepadState.connected) {
        if (gamepadState.accel > 0.05) gas = Math.max(gas, gamepadState.accel);
        if (gamepadState.brake > 0.05) brk = Math.max(brk, gamepadState.brake);
    }
    const dead = dry(car);
    if (dead) gas = 0;
    if (dazed(car)) {
        gas = brk = 0;
        car.speed *= Math.exp(-dt * (car.wreck > 0 ? 4 : 0.8));
    }
    car.throttle = gas;
    car.braking = brk > 0 && car.speed > 0.5 ? brk : 0;
    if (!flying) {
        const bite = (inPitLane(car) ? 1 : traction()) * lerp(1, 0.35, oilK(car)); // the pit lane is always swept
        if (brk > 0) car.speed -= car.brake * bite * brk * dt * (car.speed > 0 ? 1 : 0.45);
        else if (gas > 0) {
            // engine runs out of breath near the top end
            const revs = car.turbo > 0 ? Math.min(1, Math.abs(car.speed) / (car.maxSpeed * towTop(car) * turboTop(car))) : sf / towTop(car);
            const head = 1.15 * (1 - Math.pow(revs, 6)) * (1 + (towPull(car) - 1) * sf) * power(car);
            car.speed += car.accel * lerp(bite, 1, sf) * gas * head * dt * (car.speed < 0 ? 1.8 : 1);
        } else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), car.friction * (dead ? 0.45 : 1) * dt);
        if (dead && brk > 0) car.speed = Math.max(0, car.speed); // no reversing without an engine
        if (hb) car.speed -= car.speed * 0.55 * dt;
        const fast = car.maxSpeed * turboTop(car) * power(car);
        if (car.turbo > 0 && car.speed < fast) car.speed = Math.min(fast, car.speed + TURBO.push * turboK(car) * dt);
    }
    // in the box the brake holds the car instead of backing it out
    if (brk > 0 && car.speed < 0 && inPitLane(car) && inBox(car)) car.speed = 0;
    const top = (onTrack || flying ? car.maxSpeed * towTop(car) * turboTop(car) : car.maxSpeed * 0.5) * power(car);
    if (car.speed > top) car.speed += (top - car.speed) * Math.min(1, _tuneBounce.offDrag * dt);
    car.speed = Math.max(-car.maxSpeed * 0.3, car.speed);

    // ── hills
    if (!flying) {
        const h0 = getTerrainHeight(car.col, car.row, car);
        const h1 = getTerrainHeight(car.col + Math.cos(car.angle) * 0.6, car.row + Math.sin(car.angle) * 0.6, car);
        car.speed -= clamp(h1 - h0, -0.4, 0.4) * 16 * dt;
    }
    guideIn(dt);
    slide(car, dt, car.grip * (currentLevel.gripMul || 1) * (hb ? Math.max(0.12, 0.24 * tyreGrip(car)) : tyreGrip(car)) * oilGrip(car), flying, onTrack);
    if (car.slip > 3 && !flying) car.speed *= 1 - Math.min(0.5, car.slip * 0.02) * dt * (hb ? 1.5 : 3);

    hitBarrier(car, dt, true);
    updateVertical(car, dt, car.gravity, true);
    tyreEffects(car, dt, onTrack, hb);
    updateCheckpoints();
    // only now: a shove from another car between two steps must count as moving too
    car.prevCol = car.col;
    car.prevRow = car.row;
}

// The heading sets the wanted velocity; the real one catches up at the
// grip rate. The gap between the two is the slide.
function slide(o, dt, grip, flying, onTrack) {
    if (flying) grip *= 0.12;
    else if (!onTrack) grip *= 0.55;
    const hx = Math.cos(o.angle), hy = Math.sin(o.angle);
    const k = 1 - Math.exp(-grip * dt);
    o.vx += (hx * o.speed - o.vx) * k;
    o.vy += (hy * o.speed - o.vy) * k;
    o.slipSigned = o.vy * hx - o.vx * hy;
    o.slip = Math.abs(o.slipSigned);
    o.col = clamp(o.col + o.vx * dt, 1, MAP_SIZE - 1);
    o.row = clamp(o.row + o.vy * dt, 1, MAP_SIZE - 1);
    locate(o);
}

// Crash barriers: glance off and keep going instead of bouncing back
function hitBarrier(o, dt, isPlayer) {
    const { d, dir } = barrierAt(o, 0.85);
    o.scrape = Math.max(0, (o.scrape || 0) - dt * 5);
    if (d <= 0) return;
    // off the track but still on the motorway: that has barriers of its own
    const mw = motor && !o.deck && motorWall(o, 0.85), swap = mw && mw.d < d;
    if (swap && mw.d <= 0) return;
    // straight out from its own road, whatever else passes above or below
    const c = racePath[o.pi], q = racePath[(o.pi + 1) % racePath.length], l = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
    const nx = swap ? mw.nx : (-(q[1] - c[1]) / l) * dir, ny = swap ? 0 : ((q[0] - c[0]) / l) * dir, over = swap ? mw.d : d;
    o.col -= nx * over;
    o.row -= ny * over;
    const vn = o.vx * nx + o.vy * ny;
    if (vn <= 0) return;
    const v0 = Math.hypot(o.vx, o.vy);
    crash(o, vn);
    o.vx -= nx * vn * 1.28;
    o.vy -= ny * vn * 1.28;
    const keep = Math.max(0.35, 1 - (vn / (v0 + 0.01)) * 0.75);
    o.speed *= 1 - (1 - keep) * Math.min(1, vn / 5) - 0.35 * dt;
    // the barrier straightens the car along itself
    const along = Math.atan2(o.vy, o.vx);
    const da = angDiff(along - o.angle);
    if (Math.abs(da) < 1.4) o.angle += da * Math.min(0.5, 0.06 + vn * 0.03);
    o.scrape = 1;
    const force = Math.min(1, vn / 14);
    const cx = o.col + nx * 0.7, cy = o.row + ny * 0.7;
    const h = getTerrainHeight(o.col, o.row, o);
    if (vn > 1.2) spawnSparks(cx, cy, h + 1.2, Math.round(2 + force * 14), o.vx, o.vy);
    if (isPlayer && vn > 2.5) {
        const now = performance.now();
        if (!o.thudAt || now - o.thudAt > 250) {
            o.thudAt = now;
            sfxThud(0.25 + force * 0.75);
            triggerRumble(force * 0.6, force * 0.8, 200);
            shake(force);
            if (vn > 8) say("crash");
        }
    }
}

// Leave the ground when it drops away faster than gravity can follow
function updateVertical(o, dt, g, isPlayer) {
    const h = getTerrainHeight(o.col, o.row, o);
    if (!o.airborne) {
        const gv = o.prevH === undefined ? 0 : clamp((h - o.prevH) / dt, -40, 14);
        const was = o.groundVel || 0;
        const ramp = rampAt(o);
        const sf = o.speed / o.maxSpeed;
        const fwd = o.speed > 0 && isGoingForward(o);
        if (ramp && sf > 0.25 && fwd) launch(o, h, Math.min(ramp * (0.5 + Math.min(sf, 1.1)), 15));
        else {
            // a phantom car flies ballistically; once it is clearly above
            // the road, the real one has left the ground too
            o.fv = (o.fv || 0) - g * dt;
            o.fh = (o.fh ?? h) + o.fv * dt;
            if (o.fh <= h) {
                o.fh = h;
                o.fv = lerp(was, gv, 0.35);
            } else if (o.fh > h + 0.14) launch(o, o.fh, clamp(o.fv, -4, 11));
            o.groundVel = lerp(was, gv, 0.35);
        }
        o.prevH = h;
        if (!o.airborne) return;
    }
    o.vertVel -= g * dt;
    o.airHeight += o.vertVel * dt;
    if (o.jumpBaseH + o.airHeight <= h) {
        const impact = -o.vertVel;
        if (impact > 6) {
            spawnDust(o.col, o.row, h, Math.min(14, impact), [150, 145, 138]);
            o.squash = Math.min(1, impact / 16);
            if (isPlayer) {
                sfxThud(Math.min(1, impact / 18) * 0.6);
                shake(Math.min(0.6, impact / 26));
            }
        }
        o.airborne = false;
        o.airHeight = o.vertVel = o.jumpBaseH = 0;
        o.prevH = o.fh = h;
        o.groundVel = o.fv = 0;
    }
}
function launch(o, h, v) {
    o.vertVel = v;
    o.airHeight = 0.01;
    o.jumpBaseH = h;
    o.airborne = true;
}
function isGoingForward(o) {
    const i = Math.floor(o.s / pathStep) % racePath.length;
    return pathT[i][0] * o.vx + pathT[i][1] * o.vy > 0;
}

// Rubber on the road, smoke in the air
function tyreEffects(o, dt, onTrack, hb) {
    const flying = airClearance(o) > 0.1;
    const launchSpin = o.throttle > 0.6 && o.speed > 0.5 && o.speed < 6;
    const lock = o.braking > 0.6 && o.speed > 9;
    const level = flying ? 0 : Math.max(smooth(2.2, 6, o.slip), hb && o.speed > 5 ? 0.8 : 0, launchSpin ? 0.55 : 0, lock ? 0.4 : 0, smooth(0.1, 0.4, o.push || 0) * 0.6);
    o.skid = level;
    if (level < 0.05 || !onTrack) {
        o.skidL = o.skidR = null;
    } else {
        const c = Math.cos(o.angle), s = Math.sin(o.angle);
        const f = o.isVan ? 0 : -0.92, w = o.isVan ? 0.62 : 0.56;
        const L = [o.col + c * f + s * w, o.row + s * f - c * w], R = [o.col + c * f - s * w, o.row + s * f + c * w];
        if (o.skidL && Math.hypot(L[0] - o.skidL[0], L[1] - o.skidL[1]) < 2) {
            if (Math.hypot(L[0] - o.skidL[0], L[1] - o.skidL[1]) > 0.12) {
                if (!o.deck) {
                    addSkid(o.skidL, L, level);
                    addSkid(o.skidR, R, level);
                }
                o.skidL = L;
                o.skidR = R;
            }
        } else {
            o.skidL = L;
            o.skidR = R;
        }
        if (level > 0.25 && Math.random() < dt * 46 * level) spawnSmoke(Math.random() < 0.5 ? L : R, getTerrainHeight(o.col, o.row, o), level, o.vx, o.vy);
    }
    const loose = looseRoad();
    if (!flying && Math.abs(o.speed) > 5 && Math.random() < dt * (onTrack ? (loose && !o.deck ? 9 + 26 * level : 0) : 34))
        spawnDust(o.col - Math.cos(o.angle), o.row - Math.sin(o.angle), getTerrainHeight(o.col, o.row, o), 1, currentLevel.look.dust);
}

// ── Difficulty: how quick the rivals are, and how long they hold fire ──
const DIFFICULTY = [
    { id: "veryeasy", name: "Very easy", pace: 0.74, calm: 4, tow: 0.3 },
    { id: "easy", name: "Easy", pace: 0.84, calm: 2.4, tow: 0.6 },
    { id: "normal", name: "Normal", pace: 0.92, calm: 1.5, tow: 0.8 },
    { id: "hard", name: "Hard", pace: 1, calm: 1, tow: 1 },
    { id: "veryhard", name: "Very hard", pace: 1.1, calm: 0.65, tow: 1.2 },
];
let diffIdx = DIFFICULTY.findIndex((d) => d.id === loadPref("difficulty", "hard"));
if (diffIdx < 0) diffIdx = DIFFICULTY.findIndex((d) => d.id === "hard");
const difficulty = () => DIFFICULTY[diffIdx];
function cycleDifficulty() {
    diffIdx = (diffIdx + 1) % DIFFICULTY.length;
    savePref("difficulty", difficulty().id);
    say(difficulty().id); // he only has something to say about the hard ones
}

// Rivals all drive the same kind of car as you, unless this is on
let mixedOn = loadPref("mixed", "off") === "on";
function toggleMixed() {
    mixedOn = !mixedOn;
    savePref("mixed", mixedOn ? "on" : "off");
    if (mixedOn) say("mixed");
}

// ── AI ─────────────────────────────────────────────────────────────────
function initAICars(demo = false) {
    aiCars.length = 0;
    const slots = getStartFormation();
    const playerTop = CAR_TYPES[ui.carSelIdx].colors.top;
    let roster = AI_POOL.filter((d) => demo || d.colors.top !== playerTop);
    const turn = (l, k) => l.slice(k % l.length).concat(l.slice(0, k % l.length));
    // the same rivals for a whole cup, in another order on every grid
    if (raceMode === "champ" && !demo) roster = turn(turn(roster, champ.cup).slice(0, RIVALS), champ.raceIdx * 2);
    else roster = turn(roster, Math.max(0, trackIndex()));
    const count = demo ? FIELD : trial() ? 0 : RIVALS, own = CAR_TYPES[ui.carSelIdx];
    const pace = currentLevel.aiSpeed || 14, k = demo ? 1 : difficulty().pace;
    for (let i = 0; i < count; i++) {
        const drv = roster[i % roster.length];
        const ai = {
            ...drv, ...(demo || mixedOn ? {} : { shape: own.shape, cylinders: own.cylinders }),
            maxSpeed: (22.1 + (pace - 13) * 0.6 + (2 - i * 0.45) * 0.7) * k, // front row is quickest
            latGrip: (22.5 + (pace - 13) * 1.8 + (2 - i * 0.45) * 1.1) * k * k,
            grip: 8.5, lap: 0, crossedStart: false, reachedFarSide: false,
            wander: Math.random() * 100, lane: 0, pathIdx: slots[i].idx,
        };
        placeOnGrid(ai, slots[i]);
        towing(ai);
        hitchUp(ai, ai.shape);
        ai.lane = i % 2 ? -1.4 : 1.4;
        aiCars.push(ai);
    }
}

function updateAICars(dt) {
    const n = racePath.length;
    const racing = gameState === STATE.RACING;
    for (const ai of aiCars) {
        ai.pathIdx = nearestRacePathIdxNear(ai.col, ai.row, ai.pathIdx, 14);
        const flying = airClearance(ai) > 0.25;

        // ── pick a lane: own habit, plus getting around slower traffic
        ai.wander += dt;
        let want = Math.sin(ai.wander * 0.23) * 1.1;
        const field = racing ? [car, ...aiCars] : aiCars, others = field.concat(vansOf(field));
        const c = Math.cos(ai.angle), s = Math.sin(ai.angle);
        let boxed = 1;
        for (const o of others) {
            if (o === ai || o === ai.van) continue;
            const dx = o.col - ai.col, dy = o.row - ai.row;
            const fwd = dx * c + dy * s, lat = -dx * s + dy * c;
            if (fwd > 0 && fwd < 8 && Math.abs(lat) < 2.1) {
                want = ai.lane + (lat > 0 ? -2.6 : 2.6);
                if (fwd < 3.4 && Math.abs(lat) < 1.1 && o.speed < ai.speed) boxed = 0.9;
            }
        }
        const grip = Math.sqrt(ai.latGrip * tyreGrip(ai) * ((currentLevel.gripMul || 1) + (currentLevel.look.surf === 1 ? 0.17 : 0))), hunt = ai.pitting ? null : huntTow(ai, field, grip, dt);
        const dodge = dodgeTraffic(ai);
        if (hunt !== null) want = hunt;
        const pad = seekPad(ai);
        if (pad !== null) want = pad;
        if (dodge) want = dodge.lane;
        // most mines get spotted in time
        for (const m of mines) {
            const dx = m.col - ai.col, dy = m.row - ai.row, fwd = dx * c + dy * s, lat = -dx * s + dy * c;
            if (m.seen && fwd > 0 && fwd < 13 && Math.abs(lat) < 1.9) want = ai.lane + (lat > 0 ? -2.6 : 2.6);
        }
        for (const m of slicks) {
            const dx = m.col - ai.col, dy = m.row - ai.row, fwd = dx * c + dy * s, lat = -dx * s + dy * c;
            if (m.seen && fwd > 0 && fwd < 16 && Math.abs(lat) < 2.8) want = ai.lane + (lat > 0 ? -3.4 : 3.4);
        }
        const reach = dodge ? 12 : hunt === null && pad === null ? 3.2 : 6;
        ai.lane += (clamp(want, -reach, reach) - ai.lane) * Math.min(1, dt * (dodge ? 3.4 : hunt === null && Math.abs(ai.lane) < 3.2 ? 1.8 : 2.6)); // back on line quickly for the corner

        // ── steer at a point down the racing line
        const look = Math.round((3.2 + ai.speed * 0.26) / pathStep);
        const stop = pitDrive(ai, dt), t = stop && stop.p ? stop.p : linePoint(ai.pathIdx + look, ai.lane);
        const diff = angDiff(Math.atan2(t[1] - ai.row, t[0] - ai.col) - ai.angle);
        const turn = stop && stop.hold ? 0 : clamp(diff * 5.5, -2.9, 2.9);
        if (!flying) ai.angle += (turn * Math.min(1, ai.speed / 3) * (1 - 0.6 * oilK(ai)) + (ai.oilSpin || 0)) * dt;
        ai.steer = lerp(ai.steer, clamp(turn / 2.2, -1, 1), Math.min(1, dt * 10));

        // ── brake for what's coming
        let v = ai.maxSpeed * towTop(ai) * turboTop(ai);
        // quicker than hard: brake earlier, or they sail over a crest into the corner behind it
        const early = 1.5 + Math.max(0, difficulty().pace - 1) * 75;
        for (let k = 0; k < 44 / traction() + early / pathStep; k += 4) {
            const cap = lineSpeed[(ai.pathIdx + k) % n] * grip;
            v = Math.min(v, Math.sqrt(cap * cap + 2 * 17 * traction() * Math.max(0, k * pathStep - early)));
        }
        // gentle rubber band keeps the pack together
        if (racing && race.raceStarted) {
            const gap = progressOf(ai.pathIdx, ai.lap) - progressOf(playerPathIdx, race.lap);
            v *= 1 - clamp(gap * 0.22, -0.045, 0.06);
        }
        v = Math.min(v * boxed, ai.maxSpeed * power(ai) * turboTop(ai));
        if (dodge) v = Math.min(v, dodge.v);
        if (stop) v = stop.hold ? 0 : Math.min(v, stop.v);
        if (dazed(ai)) v = ai.wreck > 0 ? 0 : ai.speed * 0.9;
        const dv = v - ai.speed;
        ai.braking = dv < -1.5 ? 1 : 0;
        ai.throttle = dv > 0 ? 1 : 0;
        const bite = (ai.pitting ? 1 : traction()) * lerp(1, 0.35, oilK(ai));
        if (!flying) ai.speed += clamp(dv * (stop ? 14 : 4), -24 * bite, ((ai.speed < 6 ? 15 : 11 * towPull(ai)) + TURBO.push * turboK(ai)) * lerp(bite, 1, Math.min(1, ai.speed / ai.maxSpeed))) * dt;
        ai.speed = Math.max(0, ai.speed);

        const onTrack = onTarmac(ai.col, ai.row, ai);
        slide(ai, dt, ai.grip * tyreGrip(ai) * oilGrip(ai), flying, onTrack);
        hitBarrier(ai, dt, false);
        updateVertical(ai, dt, 30, false);
        tyreEffects(ai, dt, onTrack, false);

        // stuck against something: put it back on the line
        ai.stuck = ai.speed < 1.5 && !dazed(ai) && !(stop && inPitLane(ai)) ? (ai.stuck || 0) + dt : 0;
        if (ai.stuck > 3) {
            const p = linePoint(ai.pathIdx + 4), i = (ai.pathIdx + 4) % n;
            ai.col = p[0];
            ai.row = p[1];
            ai.angle = Math.atan2(pathT[i][1], pathT[i][0]);
            ai.speed = 6;
            ai.stuck = 0;
            ai.pi = i;
            locate(ai);
            straighten(ai);
        }

        // ── laps
        const rel = ai.pathIdx / n;
        if (rel > 0.4 && rel < 0.7) ai.reachedFarSide = true;
        if (checkpoints.length && !race.finished) {
            const cp = checkpoints[0];
            if (segmentsIntersect(ai.prevCol, ai.prevRow, ai.col, ai.row,
                cp.col + cp.nx * cp.dPos, cp.row + cp.ny * cp.dPos,
                cp.col - cp.nx * cp.dNeg, cp.row - cp.ny * cp.dNeg)) {
                if (ai.crossedStart && ai.reachedFarSide) {
                    ai.lap++;
                    ai.reachedFarSide = false;
                    if (racing && ai.lap >= race.totalLaps && !race.results.find((r) => r.name === ai.name)) {
                        race.results.push({ name: ai.name, color: ai.colors.top, time: performance.now() - race.raceStartAbsolute });
                        if (race.firstFinishTime === 0) race.firstFinishTime = performance.now();
                        if (race.results.length >= 1 + aiCars.length) finalizeRace();
                    }
                }
                ai.crossedStart = true;
            }
        }
        ai.prevCol = ai.col;
        ai.prevRow = ai.row;
    }
}

// Two circles per car (nose and tail) make contacts follow the body shape
function resolveCollisions() {
    const cars = gameState === STATE.RACING ? [car, ...aiCars] : aiCars, all = cars.concat(vansOf(cars));
    const R = 0.74, OFF = 0.72;
    for (let i = 0; i < all.length; i++)
        for (let j = i + 1; j < all.length; j++) {
            const a = all[i], b = all[j];
            if (a.van === b) continue;
            if (Math.abs(a.col - b.col) > 4 || Math.abs(a.row - b.row) > 4) continue;
            if (Math.abs(altitude(a) - altitude(b)) > 3) continue;
            for (const oa of [OFF, -OFF])
                for (const ob of [OFF, -OFF]) {
                    const ax = a.col + Math.cos(a.angle) * oa, ay = a.row + Math.sin(a.angle) * oa;
                    const bx = b.col + Math.cos(b.angle) * ob, by = b.row + Math.sin(b.angle) * ob;
                    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
                    if (d >= R * 2 || d < 0.001) continue;
                    const nx = dx / d, ny = dy / d, pen = R * 2 - d;
                    a.col -= nx * pen * 0.5;
                    a.row -= ny * pen * 0.5;
                    b.col += nx * pen * 0.5;
                    b.row += ny * pen * 0.5;
                    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
                    if (rel <= 0) continue;
                    crash(a, rel * 0.7);
                    crash(b, rel * 0.7);
                    const imp = rel * 0.62;
                    for (const [o, sgn, off] of [[a, -1, oa], [b, 1, ob]]) {
                        o.vx += nx * imp * sgn;
                        o.vy += ny * imp * sgn;
                        const c = Math.cos(o.angle), s = Math.sin(o.angle);
                        o.speed += (nx * c + ny * s) * imp * sgn * 0.8;
                        // off-centre hits turn the car a little
                        o.angle += clamp((c * ny - s * nx) * sgn * off * imp * 0.02, -0.12, 0.12);
                    }
                    if (rel > 3) {
                        const h = getTerrainHeight(a.col, a.row, a) + 1;
                        spawnSparks((ax + bx) / 2, (ay + by) / 2, h, Math.min(12, rel), a.vx, a.vy);
                        if (a === car && gameState === STATE.RACING) {
                            const now = performance.now();
                            if (!car.thudAt || now - car.thudAt > 250) {
                                car.thudAt = now;
                                sfxThud(Math.min(1, rel / 16));
                                triggerRumble(0.3, 0.45, 110);
                                shake(Math.min(0.5, rel / 24));
                                if (rel > 7) say("bump");
                            }
                        }
                    }
                }
        }
}

// ── The train ──────────────────────────────────────────────────────────
// Runs tunnel to tunnel for ever; `at` is how far the nose has come
const TRAIN = { wagon: 8, gap: 0.5, count: 13, speed: 14, at: 0, top: 6.4 };
const trainLen = () => TRAIN.count * (TRAIN.wagon + TRAIN.gap);
const trainHead = () => rail.y0 + TRAIN.at;
function resetTrain() {
    if (!rail) return;
    if (trial()) return void (TRAIN.at = 0); // waits out of sight
    if (rail.jump < 0) {
        TRAIN.at = 60;
        return;
    }
    // due at the jump just as the pack gets there for the first time
    const cycle = MAP_SIZE + trainLen() + 25, eta = 5.5 + 4 * (PACE - 1) + (rail.jump * pathStep) / 19;
    TRAIN.at = (((racePath[rail.jump][1] + 30 - rail.y0 - TRAIN.speed * eta) % cycle) + cycle) % cycle;
}
function moveTrain(dt) {
    if (!rail) return;
    TRAIN.at += TRAIN.speed * dt;
    if (TRAIN.at > MAP_SIZE + trainLen() + 25) TRAIN.at = 0;
    for (const o of [car, ...aiCars]) if (trainHits(o)) knockBack(o);
}
function trainHits(o) {
    if (towed(o) || rail.jump < 0 || o.deck || Math.abs(o.col - rail.x) > 1.9 || (o === car && gameState !== STATE.RACING)) return false;
    const h = trainHead();
    return o.row < h + 0.8 && o.row > h - trainLen() - 0.8 && altitude(o) < rail.z + TRAIN.top;
}
// Missed the jump: back to the run-up with enough speed to try again
function knockBack(o) {
    const h = altitude(o);
    crash(o, 16);
    spawnSparks(o.col, o.row, h + 1, 14, 0, TRAIN.speed);
    if (o === car) {
        sfxThud(1);
        triggerRumble(0.8, 1, 300);
        shake(1);
        cutCamera();
        say("train");
    }
    const n = racePath.length, i = (rail.jump - Math.round(30 / pathStep) + n) % n;
    placeOnGrid(o, { col: racePath[i][0], row: racePath[i][1], angle: Math.atan2(pathT[i][1], pathT[i][0]), idx: i });
    o.prevCol = o.col;
    o.prevRow = o.row;
    o.speed = 12;
    o.vx = pathT[i][0] * 12;
    o.vy = pathT[i][1] * 12;
    if (o === car) playerPathIdx = i;
    else o.pathIdx = i;
}

// ── Per-frame simulation ───────────────────────────────────────────────
function simulate(dt) {
    // small fixed-size steps: identical handling at 60, 144 or 30 fps
    const t = dt * PACE, n = Math.max(1, Math.ceil(t * 120 - 0.01));
    for (let i = 0; i < n; i++) step(t / n);
    updateEngineSound(dt);
    if (gameState === STATE.RACING) updateRumble(dt);
}
function step(dt) {
    if (!isCountingDown()) updateDrafts(dt);
    if (gameState === STATE.RACING) {
        updateCountdown();
        if (race.firstFinishTime > 0 && !race.finished && performance.now() - race.firstFinishTime >= finishWindow()) finalizeRace();
        const done = race.results.some((r) => r.name === "Player");
        if (isCountingDown()) {
            pollGamepad();
            car.throttle = keys.has("ArrowUp") || keys.has("w") || touch.gas ? 1 : gamepadState.accel;
        } else {
            if (rescue.on) moveTow(dt);
            else if (done) coast(car, dt);
            else {
                updateCar(dt);
                watchTank(dt);
            }
            updateAICars(dt);
            if (!race.finished) updatePlayerProgress(dt);
        }
    } else updateAICars(dt);
    if (!isCountingDown()) updateVans(dt);
    resolveCollisions();
    if (!(trial() && gameState === STATE.RACING)) moveTrain(dt);
    moveTraffic(dt);
    updatePits(dt);
    updateWeapons(dt);
    if (!isCountingDown()) updatePads(dt);
}
// After the flag the player's car is driven round by itself
function coast(o, dt) {
    const n = racePath.length;
    playerPathIdx = nearestRacePathIdxNear(o.col, o.row, playerPathIdx, 20);
    const t = linePoint(playerPathIdx + 14 + Math.round(o.speed * 0.5));
    const turn = clamp(angDiff(Math.atan2(t[1] - o.row, t[0] - o.col) - o.angle) * 4, -2.4, 2.4);
    o.angle += turn * dt;
    o.steer = lerp(o.steer, turn / 2.4, dt * 8);
    o.speed += (9 - o.speed) * Math.min(1, dt * 0.9);
    o.braking = o.speed > 11 ? 1 : 0;
    o.throttle = 0;
    slide(o, dt, 8, false, true);
    hitBarrier(o, dt, false);
    updateVertical(o, dt, 30, false);
    o.skid = 0;
    o.skidL = o.skidR = null;
}

// Which car the menus' TV camera follows
function demoFocus() {
    if (gameState === STATE.RACING || gameState === STATE.PAUSED) return car;
    let best = null, bp = -Infinity;
    for (const ai of aiCars) {
        const p = progressOf(ai.pathIdx, ai.lap);
        if (p > bp) {
            bp = p;
            best = ai;
        }
    }
    return best;
}
