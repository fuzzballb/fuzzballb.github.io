"use strict";
// ── Race flow, scoring and menu navigation ─────────────────────────────
let countdown = { active: false, startTime: 0, lights: 0, go: false, goTime: 0 };
const loadQueue = [];
let loadTotal = 1;
let demoLevelIdx = 0;

function formatTime(ms) {
    const totalSec = ms / 1000;
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return min + ":" + sec.toFixed(1).padStart(4, "0");
}

function startCountdown() {
    countdown.active = true;
    countdown.startTime = performance.now();
    countdown.lights = 0;
    countdown.go = false;
    countdown.goTime = 0;
}

function updateCountdown() {
    if (!countdown.active) return;
    const elapsed = (performance.now() - countdown.startTime) / 1000;
    const prevLights = countdown.lights;
    if (elapsed < 1) countdown.lights = 0;
    else if (elapsed < 2) countdown.lights = 1;
    else if (elapsed < 3) countdown.lights = 2;
    else if (elapsed < 4) countdown.lights = 3;
    else {
        // GO!
        if (!countdown.go) {
            countdown.go = true;
            countdown.goTime = performance.now();
            race.raceStartAbsolute = performance.now();
            sfxBeep(660, 0.5, "square", 0.3);
        }
        // Hide GO after 1 second
        if (performance.now() - countdown.goTime > 1000) {
            countdown.active = false;
        }
    }
    if (countdown.lights > prevLights) {
        sfxBeep(330, 0.18, "square", 0.3);
    }
}

function isCountingDown() {
    return countdown.active && !countdown.go;
}

function finalizeRace() {
    if (race.finished) return;
    // Fill in DNF entries for anyone who hasn't finished
    if (!race.results.find(r => r.name === 'Player')) {
        race.results.push({
            name: 'Player',
            color: PLAYER_COLORS.top,
            time: Infinity,
        });
    }
    for (const ai of aiCars) {
        if (!race.results.find(r => r.name === ai.name)) {
            race.results.push({
                name: ai.name,
                color: ai.colors.top,
                time: Infinity,
            });
        }
    }
    race.finished = true;
    race.finishedAt = performance.now();

    // Championship points by finishing order
    const sorted = [...race.results].sort((a, b) => {
        const aDnf = !isFinite(a.time);
        const bDnf = !isFinite(b.time);
        if (aDnf && !bDnf) return 1;
        if (!aDnf && bDnf) return -1;
        return a.time - b.time;
    });
    const place = sorted.findIndex((r) => r.name === "Player") + 1, was = bestPlace(currentLevel);
    if (isFinite(sorted[place - 1].time) && raceMode !== "test" && (!was || place < was)) savePref("place_" + trackKey(currentLevel), place);
    champ.lastRacePts = {};
    if (raceMode === 'champ') {
        for (let i = 0; i < sorted.length; i++) {
            const pts = !isFinite(sorted[i].time)
                ? 0
                : CHAMP_POINTS[i] || 0;
            champ.lastRacePts[sorted[i].name] = pts;
            champ.points[sorted[i].name] =
                (champ.points[sorted[i].name] || 0) + pts;
        }
    }
    const playerRank = sorted.findIndex(
        (r) => r.name === 'Player',
    );
    sfxFanfare(playerRank === 0);
}

function resetRace() {
    race.lap = 0;
    race.totalLaps = trial() ? Infinity : currentLevel.laps || 6;
    race.lapStartTime = 0;
    race.bestTime = Infinity;
    race.nextCheckpoint = 0;
    race.checkpointsPassed = 0;
    race.raceStarted = false;
    race.raceStartAbsolute = 0;
    race.firstFinishTime = 0;
    race.finished = false;
    race.results = [];
    race.newRecord = false;
    race.playerPos = 1;
    race.carCount = 1 + aiCars.length;
    wrongWay.acc = 0;
    wrongWay.show = false;
    playerPathIdx = startLineIdx;
    resetTrain();
    resetTraffic();
    resetWeapons();
    resetTrial();
    clearFx();
    startCountdown();
}

function nearestRacePathIdxTo(col, row) {
    let best = 0,
        bestDist = Infinity;
    for (let j = 0; j < racePath.length; j++) {
        const dx = racePath[j][0] - col,
            dy = racePath[j][1] - row;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
            bestDist = d;
            best = j;
        }
    }
    return best;
}

function nearestRacePathIdxNear(col, row, fromIdx, windowSize) {
    const total = racePath.length;
    if (!total) return 0;
    let best = fromIdx,
        bestDist = Infinity;
    for (let o = -windowSize; o <= windowSize; o++) {
        const j = (fromIdx + o + total) % total;
        const dx = racePath[j][0] - col,
            dy = racePath[j][1] - row;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
            bestDist = d;
            best = j;
        }
    }
    // Lost the thread entirely (>10 tiles off) — re-snap globally
    if (bestDist > (pit ? 600 : 100)) return nearestRacePathIdxTo(col, row);
    return best;
}

function progressOf(idx, lap) {
    const total = racePath.length || 1;
    const rel = (idx - startLineIdx + total) % total;
    return lap + (rel / total) * 0.999;
}

function updatePlayerProgress(dt) {
    const prevIdx = playerPathIdx;
    playerPathIdx = nearestRacePathIdxNear(
        car.col,
        car.row,
        prevIdx,
        30,
    );

    // Wrong-way detector: accumulate signed path-index movement
    const total = racePath.length || 1;
    let delta = playerPathIdx - prevIdx;
    if (delta > total / 2) delta -= total;
    if (delta < -total / 2) delta += total;
    if (Math.abs(car.speed) > 4) {
        wrongWay.acc = Math.max(
            -40,
            Math.min(10, wrongWay.acc + delta),
        );
        if (delta > 0) wrongWay.acc = Math.min(10, wrongWay.acc + 0.5);
    } else {
        wrongWay.acc += wrongWay.acc < 0 ? 0.2 : 0;
    }
    wrongWay.show = wrongWay.acc < -12;

    // Live positions
    const entries = [
        {
            isPlayer: true,
            prog: progressOf(playerPathIdx, race.lap),
            finished: race.results.find(
                (r) => r.name === "Player",
            ),
        },
    ];
    for (const ai of aiCars) {
        entries.push({
            isPlayer: false,
            prog: progressOf(ai.pathIdx, ai.lap),
            finished: race.results.find(
                (r) => r.name === ai.name,
            ),
        });
    }
    // Finishers rank by finish time, others by progress
    entries.sort((a, b) => {
        if (a.finished && b.finished)
            return a.finished.time - b.finished.time;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.prog - a.prog;
    });
    race.playerPos =
        entries.findIndex((e) => e.isPlayer) + 1;
    race.carCount = entries.length;
}

function segmentsIntersect(p1x, p1y, p2x, p2y, p3x, p3y, p4x, p4y) {
    const d1x = p2x - p1x,
        d1y = p2y - p1y;
    const d2x = p4x - p3x,
        d2y = p4y - p3y;
    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) < 0.0001) return false;
    const t = ((p3x - p1x) * d2y - (p3y - p1y) * d2x) / denom;
    const u = ((p3x - p1x) * d1y - (p3y - p1y) * d1x) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function updateCheckpoints() {
    if (checkpoints.length === 0) return;
    const cp = checkpoints[race.nextCheckpoint];

    // Gate line endpoints using actual measured edge distances
    const g1c = cp.col + cp.nx * cp.dPos,
        g1r = cp.row + cp.ny * cp.dPos;
    const g2c = cp.col - cp.nx * cp.dNeg,
        g2r = cp.row - cp.ny * cp.dNeg;

    // Check if car's movement path (prevPos -> curPos) crosses the gate line
    if (
        segmentsIntersect(
            car.prevCol,
            car.prevRow,
            car.col,
            car.row,
            g1c,
            g1r,
            g2c,
            g2r,
        )
    ) {
        if (race.nextCheckpoint === 0) {
            if (
                race.raceStarted &&
                race.checkpointsPassed >= race.totalCheckpoints - 1
            ) {
                const lapTime =
                    performance.now() - race.lapStartTime;
                if (lapTime < race.bestTime)
                    race.bestTime = lapTime;
                // Track record (persisted per level)
                const rec = trial() ? 0 : recordOf(currentLevel); // the ghost has its own
                if (trial()) trialLine(lapTime);
                else if (race.lap + 1 < race.totalLaps) sfxLap();
                // test drives of an unfinished track don't count
                if (lapTime < rec && raceMode !== "test") {
                    savePref(recKey(currentLevel), lapTime);
                    race.newRecord = true;
                }
                race.lap++;
                // Check if player finished the race
                if (race.lap >= race.totalLaps && !race.finished) {
                    const playerFinished = race.results.find(r => r.name === 'Player');
                    if (!playerFinished) {
                        race.results.push({
                            name: 'Player',
                            color: PLAYER_COLORS.top,
                            time: performance.now() - race.raceStartAbsolute,
                        });
                        if (race.firstFinishTime === 0) {
                            race.firstFinishTime = performance.now();
                        }
                    }
                    // Only finalize now if everyone has already finished
                    if (race.results.length >= 1 + aiCars.length) {
                        finalizeRace();
                    }
                }
            }
            if (trial() && !race.raceStarted) trialLine(0);
            race.raceStarted = true;
            race.lapStartTime = performance.now();
            race.checkpointsPassed = 0;
        } else {
            race.checkpointsPassed++;
        }
        race.nextCheckpoint =
            (race.nextCheckpoint + 1) % checkpoints.length;
    }
}

function queueLoad(label, fn) {
    loadQueue.push({ label, fn });
}

function resultsContinue() {
    if (raceMode === "champ") {
        gameState = STATE.STANDINGS;
    } else if (raceMode === "test") {
        openEditor();
    } else {
        // Back to track select; the raced world (skid marks and
        // all) stays as the backdrop with a fresh demo grid
        showDemo();
        gameState = STATE.TRACKSEL;
    }
}

function standingsContinue() {
    sfxMenuSelect();
    champ.raceIdx++;
    if (champ.raceIdx >= CUP_RACES) {
        const place = Object.entries(champ.points).sort((a, b) => b[1] - a[1]).findIndex((e) => e[0] === "Player") + 1 || FIELD, was = cupBest(champ.cup), shut = !cupOpen(champ.cup + 1);
        if (!was || place < was) savePref("cup2_" + champ.cup, place);
        champ.opened = champ.cup + 1 < CUPS.length && shut && cupOpen(champ.cup + 1);
        showDemo();
        gameState = STATE.CHAMPION;
    } else {
        startLevel(cupLevels(champ.cup)[champ.raceIdx], "champ");
    }
}

function enterTitle() {
    raceMode = "quick";
    silenceEngines();
    gameState = STATE.LOADING;
    currentLevel = LEVELS[demoLevelIdx++ % LEVELS.length];
    loadQueue.length = 0;
    queueWorld(() => {
        showDemo();
        gameState = STATE.TITLE;
    });
}

function enterPause() {
    ui.pauseIdx = 0;
    race.pausedAt = performance.now();
    gameState = STATE.PAUSED;
    silenceEngines();
}

function resumePause() {
    // Shift all wall-clock timestamps by the paused duration
    if (race.pausedAt) {
        const delta = performance.now() - race.pausedAt;
        if (race.lapStartTime) race.lapStartTime += delta;
        if (race.raceStartAbsolute) race.raceStartAbsolute += delta;
        if (race.firstFinishTime) race.firstFinishTime += delta;
        if (countdown.active) countdown.startTime += delta;
        race.pausedAt = 0;
    }
    gameState = STATE.RACING;
}

// Main menu and its "Tracks" page: [label, current value, action]
const pickCar = (mode) => () => {
    raceMode = mode;
    gameState = STATE.CARSEL;
};
const openPage = (page, idx = 0) => () => {
    ui.menuPage = page;
    ui.menuIdx = idx;
};
const MENU_PAGES = {
    main: { title: "Super Skidders", items: [
        ["Quick race", null, pickCar("quick")],
        ["Championship", null, pickCar("champ")],
        ["Time trial", null, pickCar("trial")],
        ["Tracks", null, openPage("tracks")],
        ["Difficulty", () => difficulty().name, () => cycleDifficulty()],
        ["Weapons", () => (weaponsOn ? "On" : "Off"), () => toggleWeapons()],
        ["Caravans", () => (caravansOn ? "On" : "Off"), () => toggleCaravans()],
        ["Mixed cars", () => (mixedOn ? "On" : "Off"), () => toggleMixed()],
        ["Pit stops", () => (pitsOn ? "On" : "Off"), () => togglePits()],
        ["How to play", null, () => (gameState = STATE.HOWTO)],
        ["Graphics", () => qualityName(), () => cycleQuality()],
        ["Sound", () => (audio.soundOn ? "On" : "Off"), () => toggleSound()],
        ["Commentator", () => (voice.on ? "On" : "Off"), () => toggleCommentator()],
        ["Voice", () => speaker().name, () => nextVoice(), () => voice.on],
    ] },
    tracks: { title: "Tracks", items: [
        ["Random track", null, pickCar("random")],
        ["Track editor", null, () => openEditor()],
        ["Back", null, openPage("main", 3)],
    ] },
};
// Some only show when they are of use
const menuItems = () => MENU_PAGES[ui.menuPage].items.filter((i) => !i[3] || i[3]());
function menuKey(k) {
    const items = menuItems(), count = items.length;
    if (k === "ArrowUp" || k === "w" || k === "W") {
        ui.menuIdx = (ui.menuIdx + count - 1) % count;
        sfxMenuMove();
    } else if (k === "ArrowDown" || k === "s" || k === "S") {
        ui.menuIdx = (ui.menuIdx + 1) % count;
        sfxMenuMove();
    } else if (k === "Enter" || k === " ") {
        sfxMenuSelect();
        items[ui.menuIdx][2]();
    } else if (k === "Escape") {
        sfxMenuMove();
        if (ui.menuPage === "main") gameState = STATE.TITLE;
        else openPage("main", 3)();
    }
}

function carSelKey(k) {
    if (k === "ArrowLeft" || k === "a" || k === "A") {
        ui.carSelIdx =
            (ui.carSelIdx + CAR_TYPES.length - 1) % CAR_TYPES.length;
        sfxMenuMove();
    } else if (k === "ArrowRight" || k === "d" || k === "D") {
        ui.carSelIdx = (ui.carSelIdx + 1) % CAR_TYPES.length;
        sfxMenuMove();
    } else if (k === "Enter" || k === " ") {
        sfxMenuSelect();
        if (raceMode === "champ") {
            // straight to the hardest cup that is open
            ui.cupIdx = CUPS.findLastIndex((_, i) => cupOpen(i));
            gameState = STATE.CUPSEL;
        } else if (raceMode === "random") {
            startLevel(
                Math.floor(Math.random() * LEVELS.length),
                "quick",
            );
        } else {
            gameState = STATE.TRACKSEL;
        }
    } else if (k === "Escape") {
        sfxMenuMove();
        gameState = STATE.MENU;
    }
}

function cupSelKey(k) {
    const n = CUPS.length;
    if (k === "ArrowUp" || k === "w" || k === "W" || k === "ArrowLeft") {
        ui.cupIdx = (ui.cupIdx + n - 1) % n;
        sfxMenuMove();
    } else if (k === "ArrowDown" || k === "s" || k === "S" || k === "ArrowRight") {
        ui.cupIdx = (ui.cupIdx + 1) % n;
        sfxMenuMove();
    } else if (k === "Enter" || k === " ") {
        if (!cupOpen(ui.cupIdx)) {
            toast("Finish first or second in the " + CUPS[ui.cupIdx - 1].name + " to open this one", 2600);
            return;
        }
        sfxMenuSelect();
        Object.assign(champ, { cup: ui.cupIdx, raceIdx: 0, points: {}, lastRacePts: {}, opened: false });
        startLevel(cupLevels(champ.cup)[0], "champ");
    } else if (k === "Escape") {
        sfxMenuMove();
        gameState = STATE.CARSEL;
    }
}

function trackSelKey(k) {
    const n = allTracks().length;
    const cols = 3;
    if (k === "ArrowLeft" || k === "a" || k === "A") {
        ui.trackSelIdx = (ui.trackSelIdx + n - 1) % n;
        sfxMenuMove();
    } else if (k === "ArrowRight" || k === "d" || k === "D") {
        ui.trackSelIdx = (ui.trackSelIdx + 1) % n;
        sfxMenuMove();
    } else if (k === "ArrowUp" || k === "w" || k === "W") {
        ui.trackSelIdx = ui.trackSelIdx >= cols ? ui.trackSelIdx - cols : ui.trackSelIdx + cols * Math.floor((n - 1 - ui.trackSelIdx) / cols);
        sfxMenuMove();
    } else if (k === "ArrowDown" || k === "s" || k === "S") {
        ui.trackSelIdx = ui.trackSelIdx + cols < n ? ui.trackSelIdx + cols : ui.trackSelIdx % cols;
        sfxMenuMove();
    } else if (k === "Enter" || k === " ") {
        sfxMenuSelect();
        const l = allTracks()[ui.trackSelIdx];
        // a home-made track with problems goes back to the drawing board
        if (trackInfo(l).ok) startLevel(l, trial() ? "trial" : "quick");
        else editTrack(l);
    } else if ((k === "e" || k === "E") && allTracks()[ui.trackSelIdx].custom) {
        sfxMenuSelect();
        editTrack(allTracks()[ui.trackSelIdx]);
    } else if (k === "Escape") {
        sfxMenuMove();
        gameState = STATE.CARSEL;
    }
}

function isCheckpointPassed(i) {
    if (!race.raceStarted) return false;
    if (i === 0) return false; // start/finish handled separately
    // Passed if index is behind nextCheckpoint in circular order
    if (race.nextCheckpoint === 0) {
        // We've wrapped around, so all non-zero are passed
        return race.checkpointsPassed >= race.totalCheckpoints - 1
            ? true
            : i <= race.checkpointsPassed;
    }
    return i < race.nextCheckpoint;
}

function ordinal(n) {
    return n + (["th", "st", "nd", "rd"][n % 10 > 3 ? 0 : n % 10] || "th");
}

// Records start fresh whenever the layouts change
const recordOf = (lvl) => parseFloat(loadPref(recKey(lvl), "Infinity"));

const editTrack = (l) => guarded(() => openEditor(cleanTrack(l.data), true));

// Takes a level, or the number of a built-in one
function startLevel(which, mode) {
    if (mode) raceMode = mode;
    currentLevel = typeof which === "number" ? LEVELS[which] : which;
    ui.trackSelIdx = Math.max(0, trackIndex());
    gameState = STATE.LOADING;
    silenceEngines();
    loadQueue.length = 0;
    queueWorld(() => {
        initCar();
        initAICars(false);
        buildRaceCars();
        resetRace();
        gameState = STATE.RACING;
        cutCamera();
        if (pitsHere() && !pit) toast("No room for a pit lane on this track", 3500);
    });
}

function queueWorld(done) {
    queueLoad("Laying the tarmac", () => generateWorld(currentLevel.seed));
    for (const [label, fn] of worldSteps()) queueLoad(label, fn);
    queueLoad("Rolling out the grid", () => {
        done();
        warmUp();
    });
    loadTotal = loadQueue.length;
}

function showDemo() {
    initAICars(true);
    buildRaceCars();
    clearFx();
    cutCamera();
}
