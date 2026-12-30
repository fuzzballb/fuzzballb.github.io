"use strict";
// ── Commentator (optional, switched on in the menu) ────────────────────
// Recorded lines, resources/commentator/<character>/<subject>_<number>.mp3,
// numbered in the order they have in js/voices/<character>.js. The subjects, and
// when they come up, are the same for everybody. p: a line cuts off one of lower
// p (5: any), and p 1 waits for a quiet moment. gap: seconds before the same
// subject comes up again.
const SECONDS = ["less than one second", "one second", ...["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "more than ten"].map((n) => n + " seconds")];
const COMMENTATORS = {}; // the characters, one file each in js/voices: what they are called and what they say
const SUBJECTS = {
    // menus
    idle: { p: 1, gap: 8 },
    potato: { p: 5, gap: 0 },
    ultra: { p: 5, gap: 0 },
    cat: { p: 4, gap: 0 },
    carnage: { p: 5, gap: 0 },
    on: { p: 4, gap: 0 },
    swap: { p: 5, gap: 0 }, // takes over from another character
    off: { p: 4, gap: 0 },
    pig: { p: 2, gap: 120 },
    hard: { p: 5, gap: 0 },
    veryhard: { p: 5, gap: 0 },
    caravans: { p: 5, gap: 0 },
    nocaravans: { p: 5, gap: 0 },
    mixed: { p: 5, gap: 0 },
    pits: { p: 5, gap: 0 },
    nopits: { p: 5, gap: 0 },
    // the start
    start: { p: 2, gap: 45 },
    solo: { p: 2, gap: 45 },
    go: { p: 2, gap: 20 },
    // places won and lost
    first: { p: 2, gap: 25 },
    pass: { p: 1, gap: 14 },
    passed: { p: 1, gap: 16 },
    last: { p: 2, gap: 40 },
    ahead: { p: 1, gap: 50 },
    back: { p: 1, gap: 70 },
    behind: { p: 1, gap: 75 },
    lastlap: { p: 2, gap: 20 },
    record: { p: 2, gap: 20 },
    // driving
    crash: { p: 2, gap: 14 },
    bump: { p: 1, gap: 22 },
    air: { p: 1, gap: 30 },
    slide: { p: 1, gap: 30 },
    grass: { p: 1, gap: 25 },
    parked: { p: 1, gap: 25 },
    wrong: { p: 3, gap: 15 },
    train: { p: 3, gap: 15 },
    turbo: { p: 1, gap: 28 },
    // weapons
    oil: { p: 3, gap: 9 },
    oiled: { p: 2, gap: 14 },
    oilhit: { p: 2, gap: 14 },
    mine: { p: 3, gap: 9 },
    missile: { p: 3, gap: 12 },
    wrecked: { p: 3, gap: 6 },
    wreck: { p: 2, gap: 8 },
    // pit stops
    fuel: { p: 3, gap: 20 },
    tyres: { p: 3, gap: 20 },
    armour: { p: 3, gap: 20 },
    missed: { p: 3, gap: 20 },
    pit: { p: 2, gap: 20 },
    pitdone: { p: 2, gap: 10 },
    crew: { p: 3, gap: 8 },
    empty: { p: 3, gap: 20 },
    tow: { p: 3, gap: 20 },
    // the flag
    win: { p: 4, gap: 0 },
    podium: { p: 4, gap: 0 },
    finlast: { p: 4, gap: 0 },
    late: { p: 4, gap: 0 },
    champion: { p: 4, gap: 0 },
    nochamp: { p: 4, gap: 0 },
    best: { p: 3, gap: 0 },
    slower: { p: 1, gap: 30 },
    // nothing going on: how things stand, or a chat
    place: { p: 1, gap: 40 },
    gapfront: { p: 1, gap: 30 },
    gapback: { p: 1, gap: 30 },
    chat: { p: 1, gap: 32 },
};

const voice = {
    on: loadPref("commentator", "off") === "on",
    who: loadPref("voice", "russian"), // one of COMMENTATORS
    files: new Map(), // name of the recording: its data, on the way or in
    bags: {}, told: {}, // lines still to be used, and when each subject last came up
    flips: 0, flipAt: 0, // switched on and off, over and over
    idle: 0, idled: 0, // seconds without a key or the mouse in the menus, and lines spent on that
    now: null, quietAt: 0, // {p, src}: what he is saying; when he last stopped
};

const speaker = () => COMMENTATORS[voice.who] || COMMENTATORS[(voice.who = "russian")];
function nextVoice() {
    const all = Object.keys(COMMENTATORS);
    voice.who = all[(all.indexOf(voice.who) + 1) % all.length];
    savePref("voice", voice.who);
    voice.told = {};
    voice.bags = {};
    voice.idled = 0;
    fetchLines();
    say("swap", true);
}
function toggleCommentator() {
    voice.on = !voice.on;
    savePref("commentator", voice.on ? "on" : "off");
    voice.told = {};
    if (voice.on) fetchLines();
    const t = performance.now();
    voice.flips = t - voice.flipAt < 5000 ? voice.flips + 1 : 1;
    voice.flipAt = t;
    if (voice.flips === 6) voice.flips = 0; // on and off three times
    say(voice.flips ? (voice.on ? "on" : "off") : "cat", true);
    if (!audio.soundOn) toast("The sound is off, so you won't hear the commentator", 2600);
}
function recording(name) {
    if (!voice.files.has(name)) {
        const job = fetch(`resources/commentator/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("HTTP " + r.status))));
        voice.files.set(name, job);
        job.catch(() => voice.files.delete(name)); // try again next time
    }
    return voice.files.get(name);
}
// All of them ahead of time, so a warning comes at once. Small, and only when he is on
async function fetchLines() {
    const { say } = speaker(), who = voice.who;
    for (const k in say) {
        if (!voice.on || voice.who !== who) return;
        await Promise.all(say[k].map((_, i) => recording(`${who}/${k}_${i + 1}`).catch(() => {})));
    }
}
// Something worth mentioning. Says it, or lets it go: old news is no news
function say(k, force, pick) {
    if ((!voice.on && !force) || !audio.ctx || !audio.voiceGain || !audio.soundOn) return false;
    const c = SUBJECTS[k], lines = speaker().say[k], t = performance.now() / 1000;
    if (!c || !lines) return false; // not every character has something to say about everything
    if (!force) {
        if (t - (voice.told[k] ?? -1e9) < c.gap) return false;
        if (voice.now ? c.p < 5 && voice.now.p >= c.p : c.p < 2 && t - voice.quietAt < 3) return false;
    }
    hush();
    // every line once before any comes back, and never the same one twice in a row
    let bag = voice.bags[k];
    if (pick) bag = { left: [pick] };
    else if (!bag || !bag.left.length) {
        const all = lines.map((_, i) => i + 1), was = bag ? bag.was : 0;
        bag = voice.bags[k] = { was, left: all.length > 1 ? all.filter((i) => i !== was) : all };
        // the first time ever he greets you, and warns you, the way he should
        if (!was) bag.left = [1];
    }
    const i = bag.left.splice(Math.floor(Math.random() * bag.left.length), 1)[0];
    bag.was = i;
    voice.told[k] = t;
    const me = (voice.now = { p: c.p, src: null }), done = () => {
        if (voice.now !== me) return;
        voice.now = null;
        voice.quietAt = performance.now() / 1000;
        duck(1);
    };
    recording(`${voice.who}/${k}_${i}`).then((b) => audio.ctx.decodeAudioData(b.slice(0))).then((buf) => {
        // cut off, or too late to be of use
        if (voice.now !== me || performance.now() / 1000 - t > 1.5) return done();
        me.src = audio.ctx.createBufferSource();
        me.src.buffer = buf;
        me.src.connect(audio.voiceGain);
        me.src.onended = done;
        me.src.start();
        duck(0.5);
    }).catch(done);
    return true;
}
// The rest of the sound makes room for him
function duck(k) {
    audio.duck.gain.setTargetAtTime(k, audio.ctx.currentTime, k < 1 ? 0.06 : 0.25);
}
function hush() {
    const n = voice.now;
    voice.now = null;
    if (!n) return;
    if (n.src) {
        n.src.onended = null;
        n.src.stop();
    }
    duck(1);
    voice.quietAt = performance.now() / 1000;
}

// ── watching the race ──────────────────────────────────────────────────
let seen = {}; // how things stood a frame ago
// True in the frame that something starts to be so
function news(k, v) {
    const was = seen[k];
    seen[k] = v;
    return !!v && !was;
}
// Worth waiting a few seconds for, if he is in the middle of something
function soon(k, v, wait = 6) {
    const t = performance.now() / 1000;
    if (news(k, v)) seen[k + "Until"] = t + wait;
    if (v && t < seen[k + "Until"] && say(k)) seen[k + "Until"] = 0;
}
// Seconds something has been going on without a break
function lasting(k, v, dt) {
    return (seen[k] = v ? (seen[k] || 0) + dt : 0);
}
// Is one of these lying in the road just ahead?
function lyingAhead(things) {
    const v = car.speed;
    return v > 7 && things.some((m) => {
        const d = (((m.s - car.s) % trackLen) + trackLen) % trackLen;
        return m.age > 0.4 && d > v * 0.7 && d < v * 2.2 && Math.abs(m.w - car.w) < 5;
    });
}
for (const ev of ["keydown", "pointermove", "pointerdown", "wheel"]) window.addEventListener(ev, () => (voice.idle = voice.idled = 0), { passive: true });
// When each car passed every bit of the lap, for the gaps between them in seconds
const MARKS = 60;
function timeCars(dt) {
    seen.clock = (seen.clock || 0) + dt;
    seen.marks ||= new Map();
    for (const o of racers()) {
        if (!(o === car ? race.raceStarted : o.crossedStart)) continue;
        const k = Math.floor((o === car ? progressOf(playerPathIdx, race.lap) : progressOf(o.pathIdx, o.lap)) * MARKS);
        if (!seen.marks.has(o)) seen.marks.set(o, { k: -1, at: [] });
        const m = seen.marks.get(o);
        // around the line the lap is counted a touch before or after the place on
        // it: a jump of half a lap, or a start at the end of one, isn't driving
        if (k > m.k && k < Math.max(0, m.k) + MARKS / 2) {
            m.at[k] = seen.clock;
            m.k = k;
        }
    }
}
// Seconds from one car to the next, at the last point they both passed
function gapTo(ahead, behind) {
    const a = seen.marks.get(ahead), b = seen.marks.get(behind);
    if (!a || !b) return null;
    for (let k = b.k; k > b.k - 4 && k >= 0; k--) if (a.at[k] !== undefined && b.at[k] !== undefined) return b.at[k] - a.at[k];
    return null;
}
function standings() {
    const at = (o) => (o === car ? progressOf(playerPathIdx, race.lap) : progressOf(o.pathIdx, o.lap));
    const run = racers().filter((o) => !hasFinished(o)).sort((a, b) => at(b) - at(a)), i = run.indexOf(car);
    const told = (k, g) => g !== null && g >= 0 && say(k, false, g < 0.75 ? 1 : g > 10.5 ? 12 : Math.round(g) + 1);
    const jobs = [
        () => say("place", false, race.playerPos),
        () => i > 0 && told("gapfront", gapTo(run[i - 1], car)),
        () => i < run.length - 1 && told("gapback", gapTo(car, run[i + 1])),
        () => say("chat"),
    ];
    // in turn, passing over what doesn't apply
    for (let n = 0; n < jobs.length; n++) {
        seen.turn = ((seen.turn ?? -1) + 1) % jobs.length;
        if (jobs[seen.turn]()) return;
    }
}
function updateCommentator(dt) {
    if (!voice.on || !audio.ctx) return;
    if (news("state" + gameState, true)) {
        const from = seen.state;
        for (const s of Object.values(STATE)) if (s !== gameState) seen["state" + s] = false;
        seen.state = gameState;
        if (gameState === STATE.PAUSED || gameState === STATE.LOADING || gameState === STATE.EDIT) hush();
        if (gameState === STATE.CHAMPION) {
            const e = Object.entries(champ.points).sort((a, b) => b[1] - a[1]);
            say(e.length && e[0][0] === "Player" ? "champion" : "nochamp");
        }
        if (from === undefined) fetchLines(); // was still on from last time
    }
    if (gameState === STATE.CARSEL && news("pig", CAR_TYPES[ui.carSelIdx].shape === "pig")) say("pig");
    if ([STATE.MENU, STATE.CARSEL, STATE.TRACKSEL, STATE.CUPSEL].includes(gameState)) {
        // each of them once, then he leaves you in peace
        if ((voice.idle += dt) > 10 && voice.idled < speaker().say.idle.length && say("idle")) {
            voice.idle = 0;
            voice.idled++;
        }
    } else voice.idle = voice.idled = 0;
    if (gameState === STATE.RACING) watchRace(dt);
}
function watchRace(dt) {
    // a new race, or the same one again
    if (seen.race !== countdown.startTime && isCountingDown() && !race.raceStartAbsolute) {
        const state = seen.state;
        hush();
        seen = { race: countdown.startTime, state, ["state" + state]: true, pos: 0 };
        say(trial() ? "solo" : "start");
    }
    if (isCountingDown()) return void (seen.race = countdown.startTime);
    soon("go", countdown.go, 1.5);

    // the flag
    const mine = race.results.findIndex((r) => r.name === "Player"), field = 1 + aiCars.length;
    if (news("done", mine >= 0) && !race.outOfFuel) {
        const place = [...race.results].sort((a, b) => a.time - b.time).findIndex((r) => r.name === "Player") + 1;
        say(!isFinite(race.results[mine].time) ? "late" : place === 1 ? "win" : place === field ? "finlast" : "podium");
    }
    if (mine >= 0 || race.finished) return;

    timeCars(dt);
    // trouble first
    const helped = towed(car), wreck = car.wreck > 0;
    if (news("wreck", wreck)) say("wrecked");
    if (news("lock", lockOn.on)) say("missile");
    if (news("dry", rescue.dry > 0)) say("empty");
    if (news("tow", helped)) say("tow");
    if (helped || wreck) return;
    if (car.ammo && lyingAhead(mines)) say("mine");
    if (car.ammo && lyingAhead(slicks)) say("oil");
    if (news("oily", car.oily > 0)) say("oiled");
    if (news("wrong", wrongWay.show)) say("wrong");
    for (const k of ["fuel", "tyres", "armour"]) soon(k, car.warned === k);
    // told to come in for fuel, and still drove past the pit lane
    const ds = pit ? pitDs(car.s) : 0, thirsty = lasting("thirsty", car.warned === "fuel", dt) > 4;
    soon("missed", thirsty && !inPitLane(car) && ds > PIT.taper && ds < PIT.len);
    if (news("serving", car.serving && !car.full)) say("pit");
    if (news("full", car.full)) say("pitdone");
    soon("record", race.newRecord);
    soon("lastlap", race.totalLaps > 1 && race.lap === race.totalLaps - 1);

    // places: once they have settled for a moment, and not in the scrum off the line
    const age = (performance.now() - race.raceStartAbsolute) / 1000, pos = race.playerPos;
    if (aiCars.length && race.raceStarted && age > 7) {
        if (!seen.pos) seen.pos = pos;
        if (lasting("moved", pos !== seen.pos && pos === seen.posNow, dt) > 0.7) {
            say(pos === 1 ? "first" : pos < seen.pos ? "pass" : pos === field ? "last" : "passed");
            seen.pos = pos;
        }
        seen.posNow = pos;
        if (age > 15 && aiCars.every((a) => a.crossedStart)) {
            const me = progressOf(playerPathIdx, race.lap), all = aiCars.map((a) => progressOf(a.pathIdx, a.lap));
            const secs = (d) => (d * trackLen) / 20; // about as fast as they all drive
            // for a second or two: on the line itself the sums are off for a moment
            if (lasting("far", pos === 1 && secs(me - Math.max(...all)) > 6, dt) > 1.5) say("ahead");
            if (lasting("back", pos === field, dt) > 14) say("back");
            if (lasting("lost", pos === field && secs(Math.min(...all) - me) > 8, dt) > 1.5) say("behind");
        }
    }
    // how it is being driven
    const v = Math.abs(car.speed), lane = inPitLane(car);
    if (lasting("air", car.airborne, dt) > 0.75) say("air");
    if (lasting("slide", !car.airborne && car.slip > 3.5 && v > 9 && !car.oily, dt) > 0.8) say("slide");
    if (lasting("grass", !lane && !car.airborne && v > 2 && !onTarmac(car.col, car.row, car), dt) > 2) say("grass");
    if (lasting("parked", !lane && v < 1 && !rescue.dry && !car.stun, dt) > 4) say("parked");
    if (news("turbo", car.turbo > 0)) say("turbo");
    if (!voice.now && performance.now() / 1000 - voice.quietAt > 14) aiCars.length ? age > 15 && standings() : say("chat");
}
