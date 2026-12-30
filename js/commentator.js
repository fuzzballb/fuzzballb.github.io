"use strict";
// ── Commentator (optional, switched on in the menu) ────────────────────
// Recorded lines, resources/commentator/<name>_<number>.mp3, numbered in the
// order below. p: a line cuts off one of lower p (5: any), and p 1 waits for a
// quiet moment. gap: seconds before he brings the same subject up again.
const SECONDS = ["less than one second", "one second", ...["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "more than ten"].map((n) => n + " seconds")];
const COMMENTS = {
    // menus
    idle: { p: 1, gap: 8, say: ["What are you waiting for?", "Everything is AI nowadays.", "See something you recognize? Let me call my lawyer!", "Are you still there?", "This game isn't going to play itself. At least, not yet!"] },
    potato: { p: 5, gap: 0, say: ["Absolute potato!"] },
    ultra: { p: 5, gap: 0, say: ["What are you, OpenAI?"] },
    cat: { p: 4, gap: 0, say: ["What are you? A cat?"] },
    carnage: { p: 5, gap: 0, say: ["Absolute carnage!"] },
    on: { p: 4, gap: 0, say: ["Hey, I'm back! Good to see you!", "Hello, hello! You missed me, yes?", "Ah, finally! It was so quiet without me!"] },
    off: { p: 4, gap: 0, say: ["Oh no, what are you doing?!", "No, wait!", "Wait, wait! I was not finished!", "Fine! I go drink tea. Alone."] },
    pig: { p: 2, gap: 120, say: ["You take the pig? Ha! I like you already!", "The pig! Very fast. Also very good breakfast."] },
    hard: { p: 5, gap: 0, say: ["Seems you like a challenge!"] },
    veryhard: { p: 5, gap: 0, say: ["Are you sure?"] },
    caravans: { p: 5, gap: 0, say: ["Are we going on vacation?"] },
    nocaravans: { p: 5, gap: 0, say: ["Vacation is cancelled! Back to work!"] },
    mixed: { p: 5, gap: 0, say: ["Mixed cars, that sounds fair!"] },
    pits: { p: 5, gap: 0, say: ["Your car will thank you for this!"] },
    nopits: { p: 5, gap: 0, say: ["No pit stop strategy for you!"] },
    // the start
    start: { p: 2, gap: 45, say: ["I will be your race engineer for today!", "Welcome, my friends! Many cars, one road. What can go wrong?", "Engines are hot, my tea is hot. We are ready!", "My grandmother is watching today. So please, drive nice!"] },
    solo: { p: 2, gap: 45, say: ["Only you and the clock today. And the clock never gets tired!", "No other cars. So this time, no excuses!"] },
    go: { p: 2, gap: 20, say: ["Go, go, go! Davai!", "And they are off! Pedal to the floor!", "Green light! Go, go!"] },
    // places won and lost
    first: { p: 2, gap: 25, say: ["First place! Now, don't look back!", "You are the leader! Everybody follows you now!", "Number one! My heart, it goes boom boom boom!"] },
    pass: { p: 1, gap: 14, say: ["Nice pass! Bye bye!", "And he is behind you! Beautiful!", "Ha! He did not see that coming!"] },
    passed: { p: 1, gap: 16, say: ["Hey! He just passed you! You let him do this?", "Oh, somebody is in a hurry. Go, get him back!", "He took your place! In my village, this is war!"] },
    last: { p: 2, gap: 40, say: ["Ah, that could have been better.", "Last place. It's okay, somebody must do it.", "Look on the good side. Now nobody is behind you!"] },
    ahead: { p: 1, gap: 50, say: ["You are driving your own race now. Nobody will catch you!", "So far ahead! You can stop for soup and still win!", "The others? I need binoculars to see them!"] },
    back: { p: 1, gap: 70, say: ["Come on, it's time for some overtakes!"] },
    behind: { p: 1, gap: 75, say: ["The others are so far away. Maybe send them a postcard!", "Don't give up! Maybe they all run out of fuel!"] },
    lastlap: { p: 2, gap: 20, say: ["Last lap! Now it is everything or nothing!", "Final lap! Drive like the police is behind you!"] },
    record: { p: 2, gap: 20, say: ["New lap record! My mother is crying!", "Fastest lap ever! Write this down, write this down!"] },
    // driving
    crash: { p: 2, gap: 14, say: ["Ouch! That wall was there yesterday also!", "Oof! The car is not a hammer!", "Oh! I felt this in my teeth!", "Don't worry. The other side is still pretty."] },
    bump: { p: 1, gap: 22, say: ["Hey, hey! This is racing, not wrestling!", "Oh, you gave him a little kiss!"] },
    air: { p: 1, gap: 30, say: ["He is flying! Somebody call the airport!", "Look at that jump! In Russia, even the cars do ballet!"] },
    slide: { p: 1, gap: 30, say: ["Look at this slide! Beautiful!", "Sideways! My favourite direction!"] },
    grass: { p: 1, gap: 25, say: ["This is grass. The road is over there!", "Are you looking for mushrooms? Come back!"] },
    parked: { p: 1, gap: 25, say: ["Are you parking? This is a race!", "Hello? The pedal on the right, please!"] },
    wrong: { p: 3, gap: 15, say: ["My friend, the race goes the other way!", "Turn around! Turn around! Wrong way!"] },
    train: { p: 3, gap: 15, say: ["That was a train, my friend! A train does not brake for you!", "You against the train. The train wins again!"] },
    turbo: { p: 1, gap: 28, say: ["Turboooow!", "Turbo! Hold on to your hat!", "Whoosh! Like a rocket from Baikonur!"] },
    // weapons
    oil: { p: 3, gap: 9, say: ["Watch out! Oil slick!", "Watch out, oil!", "Careful! Oil on the road!", "Oil slick! Go around, go around!"] },
    oiled: { p: 2, gap: 14, say: ["Whoa! Like figure skating! I give it a nine!", "I told you! Oil is slippery!", "And he spins! Hello! And goodbye!"] },
    oilhit: { p: 2, gap: 14, say: ["Ha ha! He found your oil!", "Look, he is dancing in your oil! Wonderful!"] },
    mine: { p: 3, gap: 9, say: ["Watch out! A mine!", "Mine on the road! Go around!"] },
    missile: { p: 3, gap: 12, say: ["Missile! Behind you! Do something!", "A missile is coming, and it knows your name!"] },
    wrecked: { p: 3, gap: 6, say: ["Boom! Well. It was a nice car.", "And he explodes! No problem, we have glue!", "Oh! That will not fit in the garage anymore!"] },
    wreck: { p: 2, gap: 8, say: ["Boom! One problem less!", "Ka-boom! He will walk home today!", "Direct hit! Remind me to never make you angry!"] },
    // pit stops
    fuel: { p: 3, gap: 20, say: ["Your fuel is almost gone! Go to the pit!", "The tank is almost empty! Like my fridge!"] },
    tyres: { p: 3, gap: 20, say: ["Soon, these tyres will be slicks!", "Your tyres are finished! Bald, like my uncle! Go to the pit!", "New tyres, please! Quickly, to the pit!"] },
    armour: { p: 3, gap: 20, say: ["This car has seen better days!", "Your car is falling apart! Go to the pit!", "I see pieces of you all over the track! Pit stop, please!"] },
    missed: { p: 3, gap: 20, say: ["No fuel? Do you think this car runs on air?"] },
    pit: { p: 2, gap: 20, say: ["Pit stop! Quick, quick, quick!", "Good boys, fast hands! Look at them work!"] },
    pitdone: { p: 2, gap: 10, say: ["All done! Go, go, go!", "Good as new! Almost. Now drive!"] },
    crew: { p: 3, gap: 8, say: ["Ay ay ay! That was Sergei! He has a family!", "You must stop in front of the man! In front!"] },
    empty: { p: 3, gap: 20, say: ["That's what you get when you don't put fuel in your car!", "No fuel! The engine is sleeping now.", "And it's empty! Next time, look at the little needle!"] },
    tow: { p: 3, gap: 20, say: ["Here comes the tow truck. How embarrassing!", "Your taxi is here! A little big, but it's free!"] },
    // the flag
    win: { p: 4, gap: 0, say: ["You win! You win! Cake for everybody!", "Victory! I knew it! I always said it! Since one minute!", "First place! Tonight we dance on the table!"] },
    podium: { p: 4, gap: 0, say: ["Not bad, not bad! But not first.", "A good race! Next time, a little bit more gas!"] },
    finlast: { p: 4, gap: 0, say: ["You are last. But you are last with style!", "Finally! We almost turned off the lights!"] },
    late: { p: 4, gap: 0, say: ["Too late! Everybody went home already!"] },
    champion: { p: 4, gap: 0, say: ["Champion! They will build a statue of you! A small one!", "The cup is yours! I'm not crying. You are crying!"] },
    nochamp: { p: 4, gap: 0, say: ["No cup this time. But I still like you!"] },
    best: { p: 3, gap: 0, say: ["Your best lap! The ghost is very ashamed!", "Faster than ever! Yes! Yes!"] },
    slower: { p: 1, gap: 30, say: ["Too slow! Even the ghost is laughing!"] },
    // nothing going on: how things stand, or a chat
    place: { p: 1, gap: 40, say: ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"].map((n) => `You are currently in ${n} place.`) },
    gapfront: { p: 1, gap: 30, say: SECONDS.map((n) => `The car in front is ${n} away.`) },
    gapback: { p: 1, gap: 30, say: SECONDS.map((n) => `The car behind is ${n} away.`) },
    chat: { p: 1, gap: 32, say: ["What a beautiful day for racing, no?", "My cousin also drives like this. He has no licence now.", "I love this job. I sit, I shout, they pay me!", "Do you smell that? Rubber! Better than flowers!", "I had a car like this once. The goat ate it."] },
};

const voice = {
    on: loadPref("commentator", "off") === "on",
    files: new Map(), // name of the recording: its data, on the way or in
    bags: {}, told: {}, // lines still to be used, and when each subject last came up
    flips: 0, flipAt: 0, // switched on and off, over and over
    idle: 0, idled: 0, // seconds without a key or the mouse in the menus, and lines spent on that
    now: null, quietAt: 0, // {p, src}: what he is saying; when he last stopped
};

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
    for (const [k, c] of Object.entries(COMMENTS)) {
        if (!voice.on) return;
        await Promise.all(c.say.map((_, i) => recording(`${k}_${i + 1}`).catch(() => {})));
    }
}
// Something worth mentioning. Says it, or lets it go: old news is no news
function say(k, force, pick) {
    if ((!voice.on && !force) || !audio.ctx || !audio.voiceGain || !audio.soundOn) return false;
    const c = COMMENTS[k], t = performance.now() / 1000;
    if (!c) return false;
    if (!force) {
        if (t - (voice.told[k] ?? -1e9) < c.gap) return false;
        if (voice.now ? c.p < 5 && voice.now.p >= c.p : c.p < 2 && t - voice.quietAt < 3) return false;
    }
    hush();
    // every line once before any comes back, and never the same one twice in a row
    let bag = voice.bags[k];
    if (pick) bag = { left: [pick] };
    else if (!bag || !bag.left.length) {
        const all = c.say.map((_, i) => i + 1), was = bag ? bag.was : 0;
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
    recording(`${k}_${i}`).then((b) => audio.ctx.decodeAudioData(b.slice(0))).then((buf) => {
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
        if ((voice.idle += dt) > 10 && voice.idled < COMMENTS.idle.say.length && say("idle")) {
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
