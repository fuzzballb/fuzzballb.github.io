"use strict";
// ── Menus and race display (HTML over the 3D view) ─────────────────────
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const nice = (s) => s.toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase());
let toastT = 0;
function toast(t, ms = 1500) {
    $("toast").textContent = t;
    $("toast").classList.add("on");
    clearTimeout(toastT);
    toastT = setTimeout(() => $("toast").classList.remove("on"), ms);
}
// home-made names come from anyone, so they are always escaped
const trackName = (l) => (l.custom ? esc(l.name) : nice(l.name));
function layoutSvg(l) {
    const { pts } = trackInfo(l);
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (const [x, y] of pts) {
        a = Math.min(a, x);
        c = Math.max(c, x);
        b = Math.min(b, y);
        d = Math.max(d, y);
    }
    const path = "M" + pts.filter((_, k) => k % 5 === 0).map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z", s = pts[0], t = pts[4], len = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1, nx = -(t[1] - s[1]) / len, ny = (t[0] - s[0]) / len;
    return `<svg viewBox="${a - 6} ${b - 6} ${c - a + 12} ${d - b + 12}" fill="none" stroke-linejoin="round"><path d="${path}" stroke="currentColor" stroke-width="5"/><path d="M${s[0] - nx * 6} ${s[1] - ny * 6}L${s[0] + nx * 6} ${s[1] + ny * 6}" stroke="#c4231d" stroke-width="3.4"/></svg>`;
}
const list = (items, sel) => `<div class="list">${items.map((t, i) => `<button data-i="${i}" class="${i === sel ? "sel" : ""}">${t}</button>`).join("")}</div>`;
const keysHint = (...k) => `<p class="hint">${k.map(([a, b]) => `<span><kbd>${a}</kbd> ${b}</span>`).join("")}</p>`;
const sortedResults = () => [...race.results].sort((a, b) => (isFinite(a.time) ? a.time : 1e12) - (isFinite(b.time) ? b.time : 1e12));
const nameOf = (n) => (n === "Player" ? "You" : nice(n));
const qualityName = () => (qualityPref === "auto" ? "Auto (" + Q().name + ")" : Q().name);
function championColorOf(name) {
    if (name === "Player") return PLAYER_COLORS.top;
    const d = AI_POOL.find((p) => p.name === name);
    return d ? d.colors.top : "#ccc";
}

const SCREENS = {
    [STATE.LOADING]: () => {
        const f = clamp(1 - loadQueue.length / Math.max(1, loadTotal), 0, 1);
        return `<div class="cover"></div><div class="wall"><div class="logo"><span>Super</span>Skidders</div></div><div class="load"><p>${esc(loadQueue[0] ? loadQueue[0].label : "Ready")}</p><div class="kerb" style="clip-path:inset(0 ${(100 - f * 100).toFixed(0)}% 0 0)"></div></div>`;
    },
    [STATE.TITLE]: () => `<div class="wall"><div class="logo"><span>Super</span>Skidders</div><div class="kerb"></div><p class="press"><kbd>Enter</kbd> or click to start</p></div>`,
    [STATE.MENU]: () => {
        const p = MENU_PAGES[ui.menuPage];
        return `<div class="wall"><h2>${p.title}</h2>${list(menuItems().map(([name, value]) => name + (value ? ` <small>${value()}</small>` : "")), ui.menuIdx)}${keysHint(["↑ ↓", "choose"], ["Enter", "select"], ["Esc", "back"])}</div>`;
    },
    [STATE.CARSEL]: () => {
        const t = CAR_TYPES[ui.carSelIdx], s = t.stats, bar = (n, v) => `<span>${n}</span><i><i style="width:${(clamp(v, 0.06, 1) * 100).toFixed(0)}%"></i></i>`;
        return `<div class="garage"></div><div class="top"><h2>Choose your car</h2></div><button class="arrow l" data-k="ArrowLeft" aria-label="Previous car">◀</button><button class="arrow r" data-k="ArrowRight" aria-label="Next car">▶</button>
<div class="spec"><h2>${esc(nice(t.name))}</h2><p class="sub">${esc(t.desc)}</p><div class="bars">${bar("Speed", (s.maxSpeed - 19) / 10)}${bar("Acceleration", (s.accel - 12) / 14)}${bar("Grip", (s.grip - 4) / 11)}${bar("Turn-in", (s.turnSpeed - 1.6) / 1.6)}</div><p class="sub">${t.cylinders} cylinders</p><button class="go" data-k="Enter">${raceMode === "champ" ? "Choose cup" : raceMode === "random" ? "Race" : "Choose track"}</button></div>
<p class="hint foot"><span><kbd>← →</kbd> browse</span><span><kbd>Esc</kbd> back</span><span>Drop your own car files here to add them</span></p>`;
    },
    [STATE.TRACKSEL]: () => `<div class="wall full"><div><h2>${trial() ? "Time trial" : "Choose a track"}</h2><div class="tracks">${allTracks().map((l, i) => {
        const r = trial() ? ghostTime(l) : recordOf(l), q = trackInfo(l);
        const head = i % CUP_RACES === 0 && i <= LEVELS.length ? `<h3>${i < LEVELS.length ? CUPS[i / CUP_RACES].name : "Your own"}</h3>` : "";
        return `${head}<button data-i="${i}" class="${i === ui.trackSelIdx ? "sel" : ""}">${layoutSvg(l)}<strong>${trackName(l)}</strong><em><span>${q.ok ? l.desc : "Needs fixing first"}</span>${l.custom ? `<span class="ed" data-e="${i}">Edit</span>` : ""}</em><em><span>${trial() ? "" : l.laps + " laps, "}${(q.len * 1.5 / 1000).toFixed(2)} km</span><span>${isFinite(r) ? (trial() ? lapFmt : formatTime)(r) : ""}</span></em></button>`;
    }).join("")}</div>${keysHint(["Arrows", "choose"], ["Enter", trial() ? "drive" : "race"], ...(customTracks.length ? [["E", "edit your own"]] : []), ["Esc", "back"])}</div></div>`,
    [STATE.CUPSEL]: () => `<div class="wall"><h2>Championship</h2><div class="cupsel"><div class="list cups">${CUPS.map((c, i) => {
        const b = cupBest(i);
        return `<button data-i="${i}" class="${i === ui.cupIdx ? "sel" : ""}${cupOpen(i) ? "" : " shut"}">${c.name} <small>${cupOpen(i) ? (b ? "Best: " + ordinal(b) : "Open") : "Locked"}</small></button>`;
    }).join("")}</div><div class="cupinfo"><p class="sub">${CUPS[ui.cupIdx].desc}. ${cupOpen(ui.cupIdx) ? "" : "Finish first or second in the " + CUPS[ui.cupIdx - 1].name + " to open it."}</p><div class="courses">${cupLevels(ui.cupIdx).map((l) => `<div>${layoutSvg(l)}<span>${trackName(l)}</span><b class="p${bestPlace(l)}">${bestPlace(l) ? "Best: " + ordinal(bestPlace(l)) : "Not finished yet"}</b></div>`).join("")}</div></div></div>${keysHint(["↑ ↓", "choose"], ["Enter", "race"], ["Esc", "back"])}</div>`,
    [STATE.HOWTO]: () => `<div class="wall"><h2>How to play</h2><dl class="keys"><dt>Arrows or WASD</dt><dd>Drive</dd><dt>Space</dt><dd>Handbrake, for the big slides</dd><dt>V</dt><dd>Change camera</dd><dt>Shift</dt><dd>Fire, with weapons switched on (or F, or Enter)</dd><dt>1 to 6</dt><dd>Choose a weapon (or Q and E)</dd><dt>Esc or P</dt><dd>Pause</dd><dt>R</dt><dd>Restart the race</dd><dt>M</dt><dd>Sound on or off</dd><dt>Gamepad</dt><dd>Stick, triggers, A to slide, Y for camera, X to fire, LB to choose</dd></dl><p class="sub" style="margin-top:1.4em">Grass is slow and barriers cost you time. Hit ramps and crests flat out to fly. Tuck in behind another car for a tow, then swing out and pass. Pigs grip surprisingly well. Weapons restock a little every lap, and a wreck costs you a few seconds. An oil slick does no damage, but whoever drives through it loses all grip for a moment. Weapon races also have turbo pads where a straight opens up: drive over the blue arrows for a burst of speed.</p><p class="sub">With pit stops on, fuel, tyres and armour run down. Run dry and the engine dies: unless you can still roll into your box, a tow truck comes and your race is over. Take the lane beside the start, stop in the box marked YOU and wait for the gauges. Lift off near your box and the car is guided in. Brake in time, or your lollipop man goes flying.</p><p class="sub">In a time trial you drive alone, lap after lap, against a ghost of your best lap on that track.</p><div class="list"><button class="sel" data-k="Enter">Back</button></div></div>`,
    [STATE.PAUSED]: () => `<div class="wall pause"><h2>Paused</h2>${list(["Resume", trial() ? "Start again" : "Restart race", raceMode === "test" ? "Back to the editor" : "Quit to menu"], ui.pauseIdx)}</div>`,
    [STATE.STANDINGS]: () => {
        const e = Object.entries(champ.points).sort((a, b) => b[1] - a[1]), last = champ.raceIdx + 1 >= CUP_RACES;
        return `<div class="wall"><h2>Standings</h2><p class="sub">${CUPS[champ.cup].name}, after race ${champ.raceIdx + 1} of ${CUP_RACES}</p><table>${e.map(([n, p], i) => `<tr class="${n === "Player" ? "me" : ""}"><td>${i + 1}</td><td><i style="background:${championColorOf(n)}"></i>${nameOf(n)}</td><td class="n">+${champ.lastRacePts[n] || 0}</td><td class="n"><b>${p}</b></td></tr>`).join("")}</table><div class="list"><button class="sel" data-k="Enter">${last ? "Final result" : "Next: " + nice(cupLevels(champ.cup)[champ.raceIdx + 1].name)}</button></div></div>`;
    },
    [STATE.CHAMPION]: () => {
        const e = Object.entries(champ.points).sort((a, b) => b[1] - a[1]), w = e.length ? e[0][0] : "Player", me = w === "Player";
        return `<div class="wall"><div class="logo" style="font-size:clamp(3em,7vw,6.6em)">${me ? "Champion" : nameOf(w) + "<span>takes the title</span>"}</div><div class="kerb"></div><p class="sub">${CUPS[champ.cup].name}. ${me ? "Three tracks, and nobody could catch you." : "You finished " + ordinal(e.findIndex((x) => x[0] === "Player") + 1) + ". There's always next season."}${champ.opened ? ` <b>The ${CUPS[champ.cup + 1].name} is now open.</b>` : ""}</p><table>${e.map(([n, p], i) => `<tr class="${n === "Player" ? "me" : ""}"><td>${i + 1}</td><td><i style="background:${championColorOf(n)}"></i>${nameOf(n)}</td><td class="n"><b>${p}</b></td></tr>`).join("")}</table><div class="list"><button class="sel" data-k="Enter">Back to title</button></div></div>`;
    },
    [STATE.RACING]: () => {
        const done = race.results.some((r) => r.name === "Player");
        if (!race.finished && !(race.firstFinishTime > 0 && done)) return "";
        const ch = raceMode === "champ", rows = sortedResults(), wait = race.finished ? 0 : Math.ceil((finishWindow() - performance.now() + race.firstFinishTime) / 1000), pr = rows.findIndex((r) => r.name === "Player") + 1;
        return `<div class="wall race"><div class="res"><h2>${race.outOfFuel ? "Out of fuel" : pr === 1 ? "You win" : "You finished " + ordinal(pr)}</h2><p class="sub">${trackName(currentLevel)}${race.newRecord ? `. New lap record: ${formatTime(race.bestTime)}` : ""}</p><table><tr><th></th><th>Driver</th><th class="n">Time</th>${ch ? '<th class="n">Points</th>' : ""}</tr>${rows.map((r, i) => `<tr class="${r.name === "Player" ? "me" : ""}"><td>${i + 1}</td><td><i style="background:${r.color}"></i>${nameOf(r.name)}</td><td class="n">${isFinite(r.time) ? formatTime(r.time) : "Did not finish"}</td>${ch ? `<td class="n">${race.finished ? "+" + (champ.lastRacePts[r.name] || 0) : ""}</td>` : ""}</tr>`).join("")}</table>${race.finished ? `<div class="list" style="flex-direction:row"><button class="sel" data-k="Enter">Continue</button>${ch ? "" : '<button data-k="r">Race again</button>'}</div>` : `<p class="hint">Waiting for the others, ${wait} s</p>`}</div></div>`;
    },
};
let menuHtml = null;
function drawMenus() {
    if ($("editor").hidden === (gameState === STATE.EDIT)) $("editor").hidden = gameState !== STATE.EDIT;
    const html = SCREENS[gameState] ? SCREENS[gameState]() : "";
    if (html === menuHtml) return;
    menuHtml = html;
    const at = $("menu").querySelector(".tracks")?.scrollTop || 0;
    $("menu").innerHTML = html;
    const box = $("menu").querySelector(".tracks");
    if (box) {
        box.scrollTop = at;
        box.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    }
    $("menu").classList.toggle("on", !!html);
}
$("menu").addEventListener("click", (e) => {
    const b = e.target.closest("button"), ed = e.target.closest("[data-e]");
    if (ed) return editTrack(allTracks()[+ed.dataset.e]);
    if (b && b.dataset.k) return uiKey(b.dataset.k);
    if (b && b.dataset.i !== undefined) {
        const i = +b.dataset.i;
        if (gameState === STATE.MENU) ui.menuIdx = i;
        else if (gameState === STATE.CUPSEL) ui.cupIdx = i;
        else if (gameState === STATE.PAUSED) ui.pauseIdx = i;
        else if (gameState === STATE.TRACKSEL) ui.trackSelIdx = i;
        return uiKey("Enter");
    }
    if (gameState === STATE.TITLE) uiKey("Enter");
});
$("menu").addEventListener("pointermove", (e) => {
    const b = e.target.closest("button[data-i]");
    if (!b || (!e.movementX && !e.movementY)) return;
    const i = +b.dataset.i;
    if (gameState === STATE.MENU) ui.menuIdx = i;
    else if (gameState === STATE.CUPSEL) ui.cupIdx = i;
    else if (gameState === STATE.PAUSED) ui.pauseIdx = i;
    else if (gameState === STATE.TRACKSEL) ui.trackSelIdx = i;
});

// ── race display
const last = {};
const put = (id, v, prop = "textContent") => {
    if (last[id + prop] !== v) {
        last[id + prop] = v;
        $(id)[prop] = v;
    }
};
let mapBg = null, mapT = null;
function buildMap() {
    const S = 360, c = (mapBg = makeCanvas(S)), g = c.getContext("2d");
    let a = 1e9, b = 1e9, d = -1e9, e = -1e9;
    for (const [x, y] of racePath) {
        a = Math.min(a, x);
        d = Math.max(d, x);
        b = Math.min(b, y);
        e = Math.max(e, y);
    }
    const k = (S - 56) / Math.max(d - a, e - b), ox = S / 2 - ((a + d) / 2) * k, oy = S / 2 - ((b + e) / 2) * k;
    mapT = (x, y) => [x * k + ox, y * k + oy];
    const path = () => {
        g.beginPath();
        racePath.forEach((p, i) => (i ? g.lineTo(...mapT(...p)) : g.moveTo(...mapT(...p))));
        g.closePath();
    };
    g.lineJoin = "round";
    path();
    g.strokeStyle = "rgba(10,11,13,.55)";
    g.lineWidth = 19;
    g.stroke();
    path();
    g.strokeStyle = "rgba(243,240,231,.92)";
    g.lineWidth = 9;
    g.stroke();
    if (pit) {
        g.beginPath();
        for (let ds = 0; ds <= PIT.len; ds += 3) g.lineTo(...mapT(...pitPoint(ds, pitLine(ds, 0, false) + 2.5 * pitEase(ds))));
        g.strokeStyle = "#ffb22e";
        g.lineWidth = 4;
        g.stroke();
    }
    g.strokeStyle = "#12a5c9";
    g.lineWidth = 9;
    for (const p of pads) {
        g.beginPath();
        for (const o of [-3, 3]) g.lineTo(...mapT(...racePath[(p.i + Math.round(o / pathStep) + racePath.length) % racePath.length]));
        g.stroke();
    }
    const [x, y] = mapT(...racePath[0]), [nx, ny] = pathN[0];
    g.strokeStyle = "#c4231d";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(x - nx * 14, y - ny * 14);
    g.lineTo(x + nx * 14, y + ny * 14);
    g.stroke();
}
function drawHud() {
    const on = gameState === STATE.RACING;
    if ($("hud").hidden === on) $("hud").hidden = !on;
    if (!on) drawGauges();
    const tc = on && touch.active && !race.finished;
    if ($("touch").hidden === tc) $("touch").hidden = !tc;
    if (!on) {
        put("mid", "", "innerHTML");
        return;
    }
    const done = race.results.some((r) => r.name === "Player"), now = performance.now();
    const o = ordinal(race.playerPos);
    put("hPos", String(race.playerPos));
    put("hOf", o.slice(String(race.playerPos).length));
    $("hPos").parentNode.classList.toggle("first", race.playerPos === 1);
    const solo = trial(), fmt = solo ? lapFmt : formatTime;
    document.body.classList.toggle("solo", solo);
    put("hLap", solo ? String(race.lap + 1) : Math.min(race.lap + 1, race.totalLaps) + "/" + race.totalLaps);
    put("hTime", fmt(race.raceStarted && !done ? now - race.lapStartTime : 0));
    put("hBestT", solo ? "This run" : "Best");
    put("hRecT", solo ? "Ghost" : "Record");
    put("hBest", race.bestTime < Infinity ? fmt(race.bestTime) : "-");
    const rec = solo ? (ghost ? ghost.time : Infinity) : recordOf(currentLevel);
    put("hRec", isFinite(rec) ? fmt(rec) : "-");
    const gap = solo && ghostRun && ghostGap !== null ? ghostGap : null;
    put("hGap", gap === null ? "" : (gap < 0 ? "−" : "+") + Math.abs(gap).toFixed(2));
    $("hGap").classList.toggle("up", gap !== null && gap < 0);
    put("hSpd", String(Math.round(Math.hypot(car.vx, car.vy) * KMH)));
    $("hBar").style.transform = `scaleX(${clamp(Math.abs(car.speed) / car.maxSpeed, 0, 1).toFixed(3)})`;
    drawArms();
    drawGauges();
    const all = [{ n: "Player", p: progressOf(playerPathIdx, race.lap), c: PLAYER_COLORS.top }, ...aiCars.map((a) => ({ n: a.name, p: progressOf(a.pathIdx, a.lap), c: a.colors.top }))];
    for (const a of all) {
        const f = race.results.findIndex((r) => r.name === a.n);
        // before the first crossing the grid counts backwards from the line
        if (f >= 0) a.p = 1000 - f;
        else if (!race.raceStarted && a.p > 0.5 && a.p < 1) a.p -= 1;
    }
    all.sort((a, b) => b.p - a.p);
    put("hBoard", all.map((a) => `<li class="${a.n === "Player" ? "me" : ""}"><i style="background:${a.c}"></i>${nameOf(a.n)}</li>`).join(""), "innerHTML");
    // map
    if (!mapBg) buildMap();
    const g = $("map").getContext("2d");
    g.clearRect(0, 0, 360, 360);
    g.drawImage(mapBg, 0, 0);
    const dot = (o2, c, r) => {
        const [x, y] = mapT(o2.col, o2.row);
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fillStyle = c;
        g.fill();
        g.lineWidth = 3.5;
        g.strokeStyle = r > 9 ? "#fff" : "rgba(10,11,13,.85)";
        g.stroke();
    };
    for (const a of aiCars) dot(a, a.colors.top, 8.5);
    if (solo && [...ghostModels.values()].some((m) => m.root.visible)) dot(ghostCar, "rgba(200,228,255,.75)", 8.5);
    dot(car, PLAYER_COLORS.top, 11);
    // centre messages
    let mid = "";
    if (isCountingDown()) mid = `<b>${countdown.lights ? 4 - countdown.lights : ""}</b>${countdown.lights ? "" : `<b>${trackName(currentLevel)}</b><p>${raceMode === "champ" ? `Race ${champ.raceIdx + 1} of ${LEVELS.length}, ` : ""}${solo ? (ghost ? "Beat " + lapFmt(ghost.time) : "Time trial") : race.totalLaps + " laps"}</p>`}`;
    else if (countdown.active && countdown.go) mid = '<b class="go">Go!</b>';
    else if (rescue.on && !race.finished) mid = `<p>Out of fuel: your race is over</p>${touch.active ? "" : "<p><kbd>Enter</kbd> skip</p>"}`;
    else if (!race.finished && !done && race.firstFinishTime > 0) mid = `<p>Finish within</p><b class="warn">${Math.max(0, (finishWindow() - now + race.firstFinishTime) / 1000).toFixed(1)}</b>`;
    else if (wrongWay.show && !done && !race.finished) mid = '<b class="warn">Wrong way</b>';
    put("mid", mid, "innerHTML");
}
const ARM_ICON = {
    front: '<path d="M4 12h11M15 8l6 4-6 4zM4 9v6"/>',
    rear: '<path d="M20 12H9M9 8l-6 4 6 4zM20 9v6"/>',
    homing: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
    orbit: '<circle cx="12" cy="12" r="8" stroke-dasharray="9 3.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
    oil: '<path d="M12 3c3 4.2 5 6.8 5 9.2a5 5 0 0 1-10 0C7 9.8 9 7.2 12 3z"/><path d="M4 20.5h16"/>',
    mine: '<path d="M4 16.5h16l-3-5.5H7zM12 11V7.5"/><circle cx="12" cy="5.5" r="1.8" fill="currentColor"/>',
};
function drawArms() {
    const on = !!car.ammo;
    if ($("arms").hidden === on) $("arms").hidden = !on;
    document.body.classList.toggle("armed", on);
    if (!on) return;
    put("hArm", lockOn.on ? "Missile incoming" : car.wreck > 0 ? "Wrecked" : WEAPONS[car.weapon].name);
    $("arms").classList.toggle("alert", lockOn.on);
    put("hArms", WEAPONS.map((w, i) => `<li class="${i === car.weapon ? "sel" : ""}${car.ammo[i] ? "" : " out"}"><kbd>${i + 1}</kbd><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">${ARM_ICON[w.id]}</svg><b>${car.ammo[i]}</b></li>`).join(""), "innerHTML");
    $("hArmour").style.transform = `scaleX(${(car.armour / 100).toFixed(3)})`;
    $("hArmour").classList.toggle("low", car.armour < 45);
}
function drawTuning() {
    let t = $("tune");
    const on = debug.showTuning && (gameState === STATE.RACING || gameState === STATE.PAUSED);
    if (!on) return t && t.remove();
    if (!t) {
        t = document.createElement("div");
        t.id = "tune";
        document.body.append(t);
    }
    t.innerHTML = "Tuning (X closes)  I/K select  J/L adjust\n" + tuningParams.map((p, i) => `<span class="${i === debug.tuningSelected ? "s" : ""}">${p.label.padEnd(18)}${p.label.startsWith("-") ? "" : p.get().toFixed(p.step < 1 ? 2 : 0)}</span>`).join("\n");
}

// ── touch controls appear with the first touch
const touch = { active: false, steer: 0, gas: false, brake: false, hand: false };
window.addEventListener("touchstart", () => {
    if (!touch.active) {
        touch.active = true;
        document.body.classList.add("touching");
        document.body.classList.add("t");
    }
    ensureAudio();
}, { passive: true });
window.addEventListener("keydown", () => {
    if (touch.active) {
        touch.active = false;
        document.body.classList.remove("touching");
        document.body.classList.remove("t");
    }
});
const held = {};
for (const b of document.querySelectorAll("#touch button")) {
    const k = b.dataset.t, set = (v) => (e) => {
        e.preventDefault();
        if (k === "pause") {
            if (v) uiKey("Escape");
            return;
        }
        if (k === "fire" || k === "weap") {
            b.classList.toggle("on", v);
            if (v) k === "fire" ? fireWeapon(car) : cycleWeapon(1);
            return;
        }
        held[k] = v;
        b.classList.toggle("on", v);
        touch.steer = (held.right ? 1 : 0) - (held.left ? 1 : 0);
        touch.gas = !!held.gas;
        touch.brake = !!held.brake;
        touch.hand = !!held.hand;
    };
    b.addEventListener("pointerdown", set(true));
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(ev, set(false));
}
