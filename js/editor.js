"use strict";
// ── Track editor: map, height profile, settings ────────────────────────
const ED = {
    ready: false, data: null, plan: null, saved: "", sel: -1, undo: [], redo: [],
    view: { x: 100, y: 100, k: 4 }, drag: null, draw: null, hot: null, paint: true, land: null, landKey: "", stale: false, fit: true,
};
const EL = {}; // the editor's elements by data-id
const GROUND = { 1976: "#5f7d3c", 8311: "#c9b484", 4242: "#a9683f", 7007: "#6f8262", 5150: "#4a5a3d", 9099: "#6d7040", 2201: "#2c3b2c", 3303: "#d5dce4", 6066: "#6d8249", 7707: "#8a6f45" };

function buildEditor() {
    ED.ready = true;
    const range = (id, label, a, b, s) => `<label class="edr"><span>${label}</span><output data-id="${id}O"></output><input type="range" data-id="${id}" min="${a}" max="${b}" step="${s}"></label>`;
    $("editor").innerHTML = `<header><input data-id="name" maxlength="18" aria-label="Track name" spellcheck="false" autocomplete="off"><span data-id="state"></span>
<nav><button data-do="open">Open</button><button data-do="new">New</button><button data-do="share">Share</button><button data-do="save">Save</button><button data-do="test" class="hot">Test drive</button><button data-do="close" aria-label="Close editor">Close</button></nav></header>
<div class="edmap"><canvas data-id="map"></canvas><div class="tools"><button data-do="undo">Undo</button><button data-do="redo">Redo</button><button data-do="fit">Show all</button><button data-do="draw">Draw freehand</button></div><p data-id="tip"></p></div>
<div class="edprof"><canvas data-id="prof"></canvas></div>
<aside>
<section data-id="point"><h3>Road point</h3>${range("h", "Height", H_MIN, H_MAX, 0.5)}<div class="row"><button data-do="start">Start line here</button><button data-do="del">Delete point</button></div></section>
<section><h3>Extras</h3><div class="row"><button data-do="jump">Add jump</button><button data-do="rail">Add railway</button></div></section>
<section><h3>Track</h3><label class="edr"><span>Scenery</span><select data-id="look">${THEMES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
${range("width", "Road width", 5, 8, 0.5)}${range("laps", "Laps", 1, 9, 1)}${range("pace", "Rivals", 12, 18, 1)}${range("grip", "Grip", 0.4, 1, 0.02)}
<div class="row"><button data-do="reverse">Reverse direction</button><button data-do="seed">Reshape land</button></div></section>
<section><h3>Check</h3><div data-id="issues"></div></section></aside>
<div data-id="modal" class="edmodal" hidden></div>`;
    for (const e of $("editor").querySelectorAll("[data-id]")) EL[e.dataset.id] = e;
    $("editor").addEventListener("click", (e) => {
        const b = e.target.closest("[data-do]");
        if (b) editorDo(b.dataset.do, b);
    });
    EL.name.addEventListener("input", () => change((d) => (d.name = EL.name.value), "name"));
    EL.name.addEventListener("keydown", (e) => e.key === "Enter" && EL.name.blur());
    for (const id of ["width", "laps", "pace", "grip"]) EL[id].addEventListener("input", () => change((d) => (d[id] = +EL[id].value), id));
    EL.h.addEventListener("input", () => ED.sel >= 0 && change((d) => (d.pts[ED.sel][2] = +EL.h.value), "h" + ED.sel));
    EL.look.addEventListener("change", () => change((d) => {
        d.look = +EL.look.value;
        d.grip = LEVELS.find((l) => l.seed === d.look).gripMul;
    }));
    mapInput(EL.map);
    profileInput(EL.prof);
}

// ── opening, closing, saving ──
const editorDirty = () => ED.data && trackCode(ED.data) !== ED.saved;
function loadIntoEditor(d, saved) {
    ED.data = d;
    ED.saved = saved ? trackCode(d) : "";
    ED.undo.length = ED.redo.length = 0;
    ED.sel = -1;
    ED.fit = true;
    ED.tag = null;
    refresh();
}
function openEditor(d, saved) {
    if (!ED.ready) buildEditor();
    if (gameState === STATE.RACING || gameState === STATE.PAUSED) {
        silenceEngines();
        showDemo();
    }
    raceMode = "quick";
    gameState = STATE.EDIT;
    closeModal();
    if (d) return loadIntoEditor(d, saved);
    if (ED.data) return refresh();
    // pick up where the last visit stopped, saved or not
    try {
        const s = JSON.parse(loadPref("draft", "null")), t = cleanTrack(s.data);
        loadIntoEditor(t);
        ED.saved = s.saved || "";
        refresh();
    } catch (e) {
        loadIntoEditor(starterTrack());
        ED.saved = trackCode(ED.data);
        refresh();
    }
}
const starterTrack = () => cleanTrack({ name: "My track", look: 1976, seed: 1976, width: 6.5, pts: [[70, 160], [105, 160], [140, 158], [164, 138], [162, 106], [138, 88], [142, 58], [120, 38], [86, 42], [66, 66], [40, 82], [32, 116], [44, 148]].map((p, i) => [...p, 10 + 5 * Math.sin(i * 0.9)]) });
function saveDraft() {
    savePref("draft", JSON.stringify({ data: ED.data, saved: ED.saved }));
}
function saveInEditor() {
    if (!saveTrack(ED.data)) {
        toast("Couldn't save: the browser's storage is full or switched off", 4000);
        return false;
    }
    ED.saved = trackCode(ED.data);
    saveDraft();
    showState();
    toast(ED.plan.issues.some((e) => e.bad) ? "Saved. Fix the problems before racing it" : "Track saved");
    return true;
}
// Run `next` now, or after asking what to do with unsaved work
function guarded(next) {
    if (!editorDirty()) return next();
    modal(`<h2>Save your changes?</h2><p class="sub">${esc(ED.data.name)} has changes you haven't saved.</p>`, [["Save", () => saveInEditor() && next()], ["Don't save", next], ["Cancel", () => {}]]);
}
function closeEditor() {
    guarded(() => {
        ED.data = null;
        savePref("draft", "null");
        gameState = STATE.TRACKSEL;
        raceMode = "quick";
        ui.trackSelIdx = clamp(ui.trackSelIdx, 0, allTracks().length - 1);
    });
}
function testDrive() {
    const bad = ED.plan.issues.filter((e) => e.bad);
    if (bad.length) {
        lookAt(bad[0].at);
        return toast(bad[0].text, 3500);
    }
    saveDraft();
    startLevel(levelFrom(cleanTrack(ED.data)), "test");
}

// ── changes ──
// `tag` joins a stream of small changes (a slider, a drag) into one undo step
function change(fn, tag) {
    if (!tag || ED.tag !== tag) {
        ED.undo.push(JSON.stringify(ED.data));
        if (ED.undo.length > 200) ED.undo.shift();
    }
    ED.tag = tag || null;
    ED.redo.length = 0;
    fn(ED.data);
    ED.stale = true;
}
function step2(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(ED.data));
    ED.data = JSON.parse(from.pop());
    ED.tag = null;
    ED.sel = Math.min(ED.sel, ED.data.pts.length - 1);
    refresh();
}
function refresh() {
    ED.stale = false;
    cornerPasses = ED.drag ? 30 : 400;
    try {
        replan();
    } finally {
        cornerPasses = 400;
    }
}
function replan() {
    const d = ED.data, p = (ED.plan = planOf(levelFrom(d)));
    // keep "this road goes over" glued to its crossing as the road moves
    if (d.flips.length) {
        const used = new Set(), moved = d.flips.map((f) => {
            let best = null, bd = 30;
            for (const c of p.cross) {
                const q = Math.hypot(c.at[0] - f[0], c.at[1] - f[1]);
                if (q < bd && !used.has(c)) [bd, best] = [q, c];
            }
            if (best) used.add(best);
            return best ? best.at.map(round1) : f;
        });
        if (JSON.stringify(moved) !== JSON.stringify(d.flips)) {
            d.flips = moved;
            ED.plan = planOf(levelFrom(d));
        }
    }
    ED.fracs = pointFracs(d.pts);
    ED.paint = true;
    if (!ED.drag) saveDraft();
    showState();
}
const put2 = (id, v) => EL[id] !== document.activeElement && EL[id].value !== String(v) && (EL[id].value = v);
function showState() {
    const d = ED.data, bad = ED.plan.issues.filter((e) => e.bad).length;
    put2("name", d.name);
    put2("look", d.look);
    for (const id of ["width", "laps", "pace", "grip"]) EL[id].value = d[id];
    EL.widthO.textContent = (d.width * 3).toFixed(1).replace(".0", "") + " m";
    EL.lapsO.textContent = d.laps;
    EL.paceO.textContent = ["Sunday drivers", "Relaxed", "Fair", "Quick", "Hard", "Very hard", "Ruthless"][Math.round(d.pace) - 12];
    EL.gripO.textContent = d.grip > 0.96 ? "Dry" : d.grip > 0.89 ? "Dusty" : d.grip > 0.7 ? "Slippery" : d.grip > 0.5 ? "Loose" : "Ice";
    EL.point.classList.toggle("off", ED.sel < 0);
    for (const e of EL.point.querySelectorAll("input,button")) e.disabled = ED.sel < 0;
    if (ED.sel >= 0) {
        EL.h.value = d.pts[ED.sel][2];
        EL.hO.textContent = metres(d.pts[ED.sel][2]) + " m";
    } else EL.hO.textContent = "Pick a point";
    EL.state.textContent = (ED.plan.len * 1.5 / 1000).toFixed(2) + " km" + (editorDirty() ? ", not saved" : "");
    const list = ED.plan.issues.map((e, i) => `<button data-do="issue" data-i="${i}" class="${e.bad ? "bad" : ""}">${e.text}</button>`).join("");
    const html = list || '<p class="good">Ready to race.</p>';
    if (EL.issues.last !== html) EL.issues.innerHTML = EL.issues.last = html;
    const B = (k) => $("editor").querySelector(`[data-do="${k}"]`);
    B("undo").disabled = !ED.undo.length;
    B("redo").disabled = !ED.redo.length;
    B("test").classList.toggle("no", bad > 0);
    B("rail").textContent = d.rail ? "Remove railway" : "Add railway";
    B("draw").classList.toggle("on", !!ED.draw);
}
const metres = (h) => Math.round((h - H_MIN) * HS * 1.5);

function editorDo(what, b) {
    const d = ED.data, p = ED.plan;
    if (what === "undo") step2(ED.undo, ED.redo);
    else if (what === "redo") step2(ED.redo, ED.undo);
    else if (what === "fit") ED.fit = ED.paint = true;
    else if (what === "save") saveInEditor();
    else if (what === "test") testDrive();
    else if (what === "close") closeEditor();
    else if (what === "draw") {
        ED.draw = ED.draw ? null : [];
        ED.paint = true;
        showState();
    } else if (what === "del") deletePoint();
    else if (what === "start" && ED.sel >= 0) {
        change(() => (d.pts = d.pts.slice(ED.sel).concat(d.pts.slice(0, ED.sel))));
        ED.sel = 0;
    } else if (what === "reverse") {
        change(() => (d.pts = [d.pts[0], ...d.pts.slice(1).reverse()]));
        if (ED.sel > 0) ED.sel = d.pts.length - ED.sel;
    } else if (what === "seed") change(() => (d.seed = 1 + Math.floor(Math.random() * 99999)));
    else if (what === "jump") addJump();
    else if (what === "rail") {
        if (d.rail) change(() => (d.rail = null));
        else addRail();
    } else if (what === "issue") lookAt(p.issues[+b.dataset.i].at);
    else if (what === "open") guarded(openDialog);
    else if (what === "new") guarded(newDialog);
    else if (what === "share") shareDialog();
}
function deletePoint() {
    if (ED.sel < 0) return;
    if (ED.data.pts.length <= PT_MIN) return toast("A track needs at least " + PT_MIN + " points");
    change((d) => d.pts.splice(ED.sel, 1));
    ED.sel = -1;
}
// Try places until the checker is happy; near the selected point first
function addJump() {
    const d = ED.data, p = ED.plan, n = p.pts.length, from = ED.sel >= 0 ? Math.round(ED.fracs[ED.sel] * n) : Math.round(n * 0.1);
    const before = p.issues.filter((e) => e.bad).length;
    if (d.jumps.length >= 8) return toast("That's enough jumps");
    for (let o = 0; o < n / 2; o += Math.round(8 / p.step)) for (const s of [1, -1]) {
        const at = p.pts[(from + o * s + n * 2) % n].map(round1);
        // cheap look first: is it straight here at all?
        const i = (from + o * s + n * 2) % n;
        let m = 0;
        for (let q = -Math.round(14 / p.step); q < 26 / p.step; q++) m = Math.max(m, Math.abs(bendAt(p, i + q)));
        if (m > 0.034) continue;
        if (planOf(levelFrom({ ...d, jumps: [...d.jumps, at] })).issues.filter((e) => e.bad).length > before) continue;
        change(() => d.jumps.push(at));
        lookAt(at);
        return toast("Jump added. Drag it along the road to move it");
    }
    toast("No straight bit of road has room for a jump", 3000);
}
function bendAt(p, i) {
    const n = p.pts.length, a = p.T[(i - 3 + n * 2) % n], b = p.T[(i + 3) % n];
    return (a[0] * b[1] - a[1] * b[0]) / (6 * p.step);
}
function addRail() {
    const d = ED.data, base = ED.plan.issues.filter((e) => e.bad).length;
    let plain = null;
    // best: somewhere the road can jump the train; else bridges only
    for (let o = 0; o < 80; o += 4) for (const s of o ? [1, -1] : [1]) {
        const x = 100 + o * s, q = planOf(levelFrom({ ...d, rail: { x, jumpY: null } }));
        if (!q.rail.crossings.length) continue;
        if (!plain && q.issues.filter((e) => e.bad).length <= base) plain = { x, jumpY: null };
        for (const c of q.rail.crossings) {
            if (Math.abs(q.T[c][0]) < 0.8) continue;
            const r = { x, jumpY: round1(q.pts[c][1]) };
            if (planOf(levelFrom({ ...d, rail: r })).issues.filter((e) => e.bad).length > base) continue;
            change(() => (d.rail = r));
            return toast("Railway added. Drag the line to move it; click TRAIN or BRIDGE to swap", 4000);
        }
    }
    change(() => (d.rail = plain || { x: 100, jumpY: null }));
    toast(plain ? "Railway added, with bridges. No crossing here is straight enough to jump" : "Railway added. Drag the line to where it fits", 4000);
}
// Which crossing does what
function toggleCrossing(b) {
    change((d) => {
        if (b.kind === "rail") {
            d.rail.jumpY = b.jump ? null : round1(b.at[1]);
            return;
        }
        const i = d.flips.findIndex((f) => Math.hypot(f[0] - b.at[0], f[1] - b.at[1]) < 12);
        if (i >= 0) d.flips.splice(i, 1);
        else d.flips.push(b.at.map(round1));
    });
}

// ── dialogs ──
function modal(html, buttons, wide) {
    EL.modal.innerHTML = `<div class="${wide ? "wide" : ""}">${html}<div class="row">${buttons.map(([t], i) => `<button data-b="${i}" class="${i ? "" : "hot"}">${t}</button>`).join("")}</div></div>`;
    EL.modal.hidden = false;
    EL.modal.onclick = (e) => {
        const b = e.target.closest("[data-b]");
        if (!b) return;
        closeModal();
        buttons[+b.dataset.b][1]();
    };
    (EL.modal.querySelector("input") || EL.modal.querySelector(".hot")).focus();
}
const closeModal = () => {
    EL.modal.hidden = true;
    EL.modal.innerHTML = "";
};
const pick = (attr, l) => `<button ${attr}>${layoutSvg(l)}<strong>${trackName(l)}</strong></button>`;
function openDialog() {
    modal(`<h2>Open a track</h2><div class="picks">${customTracks.length ? customTracks.map((l, i) => `<div>${pick(`data-t="${i}"`, l)}<button class="x" data-x="${i}">Delete</button></div>`).join("") : '<p class="sub">You haven\'t saved any tracks yet.</p>'}</div>
<h3>Start from a copy of</h3><div class="picks small">${LEVELS.map((l, i) => `<div>${pick(`data-l="${i}"`, l)}</div>`).join("")}</div>
<h3>Paste a track link or code</h3><div class="row"><input data-code aria-label="Track link or code"><button data-paste>Open it</button></div>`, [["Cancel", () => {}]], true);
    const base = EL.modal.onclick;
    EL.modal.onclick = (e) => {
        const q = (a) => e.target.closest(`[data-${a}]`), t = q("t"), x = q("x"), l = q("l");
        if (t) loadIntoEditor(cleanTrack(customTracks[+t.dataset.t].data), true), closeModal();
        else if (l) loadIntoEditor(dataFrom(LEVELS[+l.dataset.l])), closeModal();
        else if (x) {
            const c = customTracks[+x.dataset.x];
            modal(`<h2>Delete ${trackName(c)}?</h2><p class="sub">This removes the track and its lap record. It can't be undone.</p>`, [["Keep it", openDialog], ["Delete", () => {
                deleteTrack(c.id);
                if (ED.data.id === c.id) ED.saved = "";
                refresh();
                openDialog();
            }]]);
        } else if (q("paste")) {
            try {
                loadIntoEditor(readTrackCode(EL.modal.querySelector("[data-code]").value));
                closeModal();
            } catch (err) {
                toast("That isn't a Super Skidders track link", 3000);
            }
        } else base(e);
    };
}
function newDialog() {
    modal('<h2>New track</h2><p class="sub">Start with a simple loop, draw the road yourself, or let the game come up with one.</p>', [
        ["Simple loop", () => loadIntoEditor(starterTrack())],
        ["Draw it", () => {
            loadIntoEditor(starterTrack());
            ED.draw = [];
            refresh();
        }],
        ["Surprise me", () => {
            const d = randomTrack();
            if (d) loadIntoEditor(d);
            else toast("No luck this time. Try again");
        }],
        ["Cancel", () => {}],
    ]);
}
function shareDialog() {
    const link = location.href.replace(/#.*$/, "") + "#track=" + trackCode(ED.data);
    modal(`<h2>Share this track</h2><p class="sub">Anyone who opens this link gets their own copy. The whole track is inside the link.</p><div class="row"><input readonly value="${esc(link)}" aria-label="Track link"></div>`, [["Copy link", () => {
        const ok = () => toast("Link copied"), no = () => {
            shareDialog();
            EL.modal.querySelector("input").select();
            toast("Press Ctrl+C to copy the link", 3000);
        };
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(ok, no);
        else no();
    }], ["Close", () => {}]]);
    EL.modal.querySelector("input").select();
}
// A shared link opens straight in the editor, not saved yet
function openSharedTrack() {
    if (!location.hash.startsWith("#track=")) return false;
    const code = location.hash;
    history.replaceState(null, "", location.pathname + location.search);
    try {
        const d = readTrackCode(code), show = () => {
            openEditor(d);
            toast("Shared track. Test drive it, or save it to keep it", 4000);
        };
        if (gameState === STATE.EDIT) guarded(show);
        else show();
        return true;
    } catch (e) {
        toast("That track link is damaged", 3500);
        return false;
    }
}
window.addEventListener("hashchange", () => {
    if (gameState !== STATE.LOADING && gameState !== STATE.RACING && gameState !== STATE.PAUSED) openSharedTrack();
});

// ── keys ──
function editorKey(e) {
    const k = e.key, field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "range";
    if (!EL.modal.hidden) {
        if (k === "Escape") closeModal();
        return;
    }
    if (field) return;
    const ctrl = e.ctrlKey || e.metaKey, low = k.toLowerCase();
    if (ctrl && low === "z") editorDo(e.shiftKey ? "redo" : "undo");
    else if (ctrl && low === "y") editorDo("redo");
    else if (ctrl && low === "s") editorDo("save");
    else if (ctrl || e.altKey) return;
    else if (k === "Delete" || k === "Backspace") deletePoint();
    else if (k === "Escape") {
        if (ED.draw) editorDo("draw");
        else if (ED.sel >= 0) ED.sel = -1;
        else return closeEditor();
        ED.paint = true;
        showState();
    } else if (k.startsWith("Arrow") && ED.sel >= 0 && e.target.type !== "range") {
        const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
        change((d) => movePoint(d.pts[ED.sel], d.pts[ED.sel][0] + v[0], d.pts[ED.sel][1] + v[1]), "nudge" + ED.sel);
    } else return;
    e.preventDefault();
}
const movePoint = (p, x, y) => {
    p[0] = round1(clamp(x, 8, MAP_SIZE - 8));
    p[1] = round1(clamp(y, 8, MAP_SIZE - 8));
};

// ── map: looking and touching ──
const toMap = (sx, sy) => [(sx - ED.w / 2) / ED.view.k + ED.view.x, (sy - ED.h / 2) / ED.view.k + ED.view.y];
const toScr = (x, y) => [(x - ED.view.x) * ED.view.k + ED.w / 2, (y - ED.view.y) * ED.view.k + ED.h / 2];
function lookAt([x, y]) {
    ED.ping = [x, y, performance.now()];
    // only move the map when the place is out of sight
    const [sx, sy] = toScr(x, y);
    if (sx < 40 || sy < 40 || sx > ED.w - 40 || sy > ED.h - 40) {
        ED.view.x = x;
        ED.view.y = y;
        ED.fit = false;
    }
    ED.paint = true;
}
function nearestOnRoad(x, y) {
    let b = 0, bd = 1e9;
    ED.plan.pts.forEach((p, i) => {
        const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
        if (d < bd) [bd, b] = [d, i];
    });
    return [b, Math.sqrt(bd)];
}
// Signs on the crossings
function badges() {
    const p = ED.plan, out = p.cross.map((c) => ({ kind: "road", at: c.at, text: "SWAP" }));
    if (p.rail) for (const c of p.rail.crossings) out.push({ kind: "rail", at: [p.rail.x, p.pts[c][1]], jump: c === p.rail.jump, text: c === p.rail.jump ? "TRAIN" : "BRIDGE" });
    return out;
}
function hitTest(sx, sy, touchy) {
    const d = ED.data, near = (q, r) => {
        const [x, y] = toScr(q[0], q[1]);
        return Math.hypot(x - sx, y - sy) < r;
    }, big = touchy ? 1.7 : 1;
    if (ED.sel >= 0 && near(d.pts[ED.sel], 13 * big)) return { kind: "pt", i: ED.sel };
    for (const b of badges()) {
        const [x, y] = toScr(...b.at);
        if (Math.abs(x - sx) < 30 && Math.abs(y - 0 - sy) < 12 * big) return { kind: "badge", b };
    }
    for (let i = 0; i < d.pts.length; i++) if (near(d.pts[i], 11 * big)) return { kind: "pt", i };
    for (let i = 0; i < d.jumps.length; i++) if (near(d.jumps[i], 16 * big)) return { kind: "jump", i };
    const [x, y] = toMap(sx, sy), [i, dist] = nearestOnRoad(x, y);
    if (dist < ED.plan.halfW) return { kind: "road", i };
    if (d.rail && Math.abs(x - d.rail.x) * ED.view.k < 9 * big) return { kind: "rail" };
    return null;
}
function mapInput(c) {
    const pos = (e) => {
        const r = c.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    };
    const fingers = new Map();
    c.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (document.activeElement) document.activeElement.blur();
        c.setPointerCapture(e.pointerId);
        const [sx, sy] = pos(e);
        fingers.set(e.pointerId, [sx, sy]);
        if (fingers.size === 2) {
            ED.drag = { kind: "pinch" };
            return;
        }
        if (ED.draw) {
            ED.draw = [toMap(sx, sy)];
            ED.drag = { kind: "draw" };
            return;
        }
        const d = ED.data, h = e.button ? null : hitTest(sx, sy, e.pointerType === "touch");
        ED.tag = null;
        if (!h) ED.drag = { kind: "pan", sx, sy, moved: false };
        else if (h.kind === "badge") toggleCrossing(h.b);
        else if (h.kind === "road") {
            // a new point, exactly where the road already runs
            if (d.pts.length >= PT_MAX) return toast("That's the most points a track can have");
            const f = h.i / ED.plan.pts.length, at = ED.plan.pts[h.i], k = ED.fracs.filter((q) => q <= f).length;
            const y = heightCurve(ED.fracs, d.pts.map((q) => q[2]))(f);
            change(() => d.pts.splice(k, 0, [round1(at[0]), round1(at[1]), round1(y)]), "drag");
            ED.sel = k;
            ED.drag = { kind: "pt", i: k, tag: "drag" };
        } else {
            if (h.kind === "pt") ED.sel = h.i;
            const [mx, my] = toMap(sx, sy), at = h.kind === "pt" ? d.pts[h.i] : h.kind === "jump" ? d.jumps[h.i] : [d.rail.x, my];
            ED.drag = { ...h, tag: "drag", sx, sy, ox: at[0] - mx, oy: at[1] - my, wait: true };
        }
        ED.paint = true;
        showState();
    });
    c.addEventListener("pointermove", (e) => {
        const [sx, sy] = pos(e), g = ED.drag;
        if (!g) {
            const h = ED.draw ? null : hitTest(sx, sy);
            const key = h ? h.kind + (h.i ?? "") : "";
            if (key !== ED.hot) {
                ED.hot = key;
                c.style.cursor = ED.draw ? "crosshair" : !h ? "grab" : h.kind === "road" ? "copy" : h.kind === "badge" ? "pointer" : h.kind === "rail" ? "ew-resize" : "move";
            }
            return;
        }
        const was = fingers.get(e.pointerId) || [sx, sy];
        if (g.kind === "pinch") {
            const other = [...fingers].find(([id]) => id !== e.pointerId);
            if (!other || !fingers.has(e.pointerId)) return;
            const o = other[1], a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(sx - o[0], sy - o[1]);
            zoomAt(o[0], o[1], b / Math.max(20, a));
            fingers.set(e.pointerId, [sx, sy]);
            return;
        }
        fingers.set(e.pointerId, [sx, sy]);
        const [x, y] = toMap(sx, sy), d = ED.data;
        if (g.kind === "pan") {
            if (!g.moved && Math.hypot(sx - g.sx, sy - g.sy) < 4) return;
            g.moved = true;
            ED.view.x = clamp(ED.view.x - (sx - was[0]) / ED.view.k, 0, MAP_SIZE);
            ED.view.y = clamp(ED.view.y - (sy - was[1]) / ED.view.k, 0, MAP_SIZE);
            ED.fit = false;
            ED.paint = true;
        } else if (g.kind === "draw") {
            const l = ED.draw[ED.draw.length - 1];
            if (Math.hypot(x - l[0], y - l[1]) > 1.5) ED.draw.push([x, y]);
            ED.paint = true;
        } else {
            // a click that trembles isn't a drag
            if (g.wait && Math.hypot(sx - g.sx, sy - g.sy) < 4) return;
            g.wait = false;
            if (g.kind === "pt") change(() => movePoint(d.pts[g.i], x + (g.ox || 0), y + (g.oy || 0)), g.tag);
            else if (g.kind === "jump") {
                const [i] = nearestOnRoad(x + g.ox, y + g.oy);
                change(() => (d.jumps[g.i] = ED.plan.pts[i].map(round1)), g.tag);
            } else if (g.kind === "rail") change(() => (d.rail.x = round1(clamp(x + g.ox, 20, 180))), g.tag);
        }
    });
    const done = (e) => {
        fingers.delete(e.pointerId);
        const g = ED.drag;
        if (!g || (g.kind === "pinch" && fingers.size)) return;
        ED.drag = null;
        ED.tag = null;
        if (g.kind === "draw") return finishDrawing();
        if (g.kind === "pan" && !g.moved) ED.sel = -1;
        if (g.kind === "jump" && !g.wait) dropJump(g.i, pos(e));
        ED.stale = true;
    };
    c.addEventListener("pointerup", done);
    c.addEventListener("pointercancel", done);
    c.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const h = hitTest(...pos(e));
        ED.drag = null;
        if (h && h.kind === "pt") {
            ED.sel = h.i;
            deletePoint();
        } else if (h && h.kind === "jump") change((d) => d.jumps.splice(h.i, 1));
    });
    c.addEventListener("wheel", (e) => {
        e.preventDefault();
        zoomAt(...pos(e), Math.exp(-e.deltaY * 0.0014));
    }, { passive: false });
}
// Dragged off the road: the jump is thrown away
function dropJump(i, [sx, sy]) {
    if (nearestOnRoad(...toMap(sx, sy))[1] < ED.plan.wallDist + 12) return;
    ED.data.jumps.splice(i, 1);
    toast("Jump removed");
}
function zoomAt(sx, sy, f) {
    const [x, y] = toMap(sx, sy), v = ED.view, k = clamp(v.k * f, Math.min(ED.w, ED.h) / 230, 24);
    v.x = clamp(x - (sx - ED.w / 2) / k, 0, MAP_SIZE);
    v.y = clamp(y - (sy - ED.h / 2) / k, 0, MAP_SIZE);
    v.k = k;
    ED.fit = false;
    ED.paint = true;
}
// Freehand loop -> evenly spaced road points
function finishDrawing() {
    const s = ED.draw;
    ED.draw = null;
    ED.paint = true;
    const loop = [...s, s[0]], acc = [0];
    for (let i = 1; i < loop.length; i++) acc.push(acc[i - 1] + Math.hypot(loop[i][0] - loop[i - 1][0], loop[i][1] - loop[i - 1][1]));
    const L = acc[acc.length - 1], gap = Math.hypot(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]);
    if (L < 200 || gap > L * 0.35) {
        ED.draw = [];
        showState();
        return toast("Draw one big loop that ends where it began", 3000);
    }
    const n = clamp(Math.round(L / 23), 6, PT_MAX), pts = [];
    for (let k = 0, j = 0; k < n; k++) {
        const t = (k / n) * L;
        while (acc[j + 1] < t) j++;
        const f = (t - acc[j]) / (acc[j + 1] - acc[j] || 1);
        pts.push([round1(clamp(lerp(loop[j][0], loop[j + 1][0], f), 14, MAP_SIZE - 14)), round1(clamp(lerp(loop[j][1], loop[j + 1][1], f), 14, MAP_SIZE - 14)), 10]);
    }
    change((d) => {
        d.jumps = [];
        d.flips = [];
        d.rail = null;
        d.pts = pts;
        d.pts = straightStart(d);
    });
    ED.sel = -1;
}

// ── height profile ──
const PH = { l: 46, r: 14, t: 12, b: 16 };
const profX = (t) => PH.l + t * (ED.pw - PH.l - PH.r);
const profY = (h) => ED.ph - PH.b - ((h - 3) / (H_MAX + 3 - 3)) * (ED.ph - PH.t - PH.b);
function profileInput(c) {
    let i = -1, oy = 0;
    const pos = (e) => {
        const r = c.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    }, find = (x, y) => {
        let b = -1, bd = 22;
        ED.data.pts.forEach((p, k) => {
            const d = Math.hypot(profX(ED.fracs[k]) - x, (profY(p[2]) - y) * 0.6);
            if (d < bd) [bd, b] = [d, k];
        });
        return b;
    };
    c.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (document.activeElement) document.activeElement.blur();
        const [x, y] = pos(e);
        i = find(x, y);
        ED.sel = i;
        ED.tag = null;
        ED.paint = true;
        if (i >= 0) {
            c.setPointerCapture(e.pointerId);
            oy = profY(ED.data.pts[i][2]) - y;
            ED.drag = { kind: "height" };
        }
        showState();
    });
    c.addEventListener("pointermove", (e) => {
        const [x, y] = pos(e);
        if (i < 0 || !ED.drag) {
            c.style.cursor = find(x, y) >= 0 ? "ns-resize" : "default";
            return;
        }
        const h = 3 + ((ED.ph - PH.b - (y + oy)) / (ED.ph - PH.t - PH.b)) * H_MAX;
        change((d) => (d.pts[i][2] = round1(clamp(h, H_MIN, H_MAX))), "height");
    });
    const done = () => {
        if (i < 0) return;
        i = -1;
        ED.drag = ED.tag = null;
        ED.stale = true;
    };
    c.addEventListener("pointerup", done);
    c.addEventListener("pointercancel", done);
}

// ── painting ──
function sizeCanvas(c) {
    const r = c.parentNode.getBoundingClientRect(), q = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * q), h = Math.round(r.height * q);
    if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
        ED.paint = true;
    }
    const g = c.getContext("2d");
    g.setTransform(q, 0, 0, q, 0, 0);
    return [g, r.width, r.height];
}
// The land underneath: water, heights
function landPicture() {
    const d = ED.data, key = d.look + "," + d.seed;
    if (ED.landKey === key) return ED.land;
    ED.landKey = key;
    const N = 100, c = makeCanvas(N), g = c.getContext("2d"), im = g.createImageData(N, N), col = new THREE.Color(GROUND[d.look]), rgb = [col.r, col.g, col.b].map((v) => Math.pow(v, 1 / 2.2) * 255);
    withTrack(levelFrom(d), () => {
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const e = naturalElev(x * 2 + 1, y * 2 + 1), wet = e < WATER_LEVEL, k = 0.62 + clamp((e - 3) / 14, 0, 1) * 0.3, o = (y * N + x) * 4;
            for (let q = 0; q < 3; q++) im.data[o + q] = wet ? [52, 104, 122][q] : rgb[q] * k;
            im.data[o + 3] = 255;
        }
    });
    g.putImageData(im, 0, 0);
    return (ED.land = c);
}
function drawMapView() {
    const [g, w, h] = sizeCanvas(EL.map), p = ED.plan, d = ED.data, n = p.pts.length;
    ED.w = w;
    ED.h = h;
    if (ED.fit) ED.view = { x: 100, y: 100, k: Math.min(w, h) / 208 };
    const k = ED.view.k, S = (q) => toScr(q[0], q[1]);
    g.fillStyle = "#14161a";
    g.fillRect(0, 0, w, h);
    const [x0, y0] = toScr(0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(landPicture(), x0, y0, 200 * k, 200 * k);
    g.strokeStyle = "rgba(255,255,255,.09)";
    g.lineWidth = 1;
    g.beginPath();
    for (let v = 0; v <= 200; v += 20) {
        g.moveTo(x0 + v * k, y0);
        g.lineTo(x0 + v * k, y0 + 200 * k);
        g.moveTo(x0, y0 + v * k);
        g.lineTo(x0 + 200 * k, y0 + v * k);
    }
    g.stroke();
    // railway
    if (p.rail) {
        const [rx, a] = toScr(p.rail.x, 0), b = toScr(0, 200)[1];
        g.strokeStyle = "#5a5148";
        g.lineWidth = 3.4 * k;
        g.beginPath();
        g.moveTo(rx, a);
        g.lineTo(rx, b);
        g.stroke();
        g.strokeStyle = "#d9d4c8";
        g.lineWidth = 2 * k;
        g.setLineDash([0.5 * k, 1.5 * k]);
        g.stroke();
        g.setLineDash([]);
    }
    const line = (from, count, width, style, off = 0, cap = "butt") => {
        g.beginPath();
        for (let o = 0; o <= count; o += 2) {
            const i = (from + Math.min(o, count) + n * 2) % n, q = p.pts[i], [x, y] = toScr(q[0] + p.N[i][0] * off, q[1] + p.N[i][1] * off);
            o ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.lineJoin = "round";
        g.lineCap = cap;
        g.lineWidth = width;
        g.strokeStyle = style;
        g.stroke();
    };
    const road = (from, count, deck) => {
        if (deck) line(from, count, (p.wallDist * 2 + 3) * k, "rgba(0,0,0,.35)");
        line(from, count, (p.wallDist * 2 + (deck ? 1 : 0)) * k, deck ? "#cfcabd" : "rgba(30,38,22,.42)");
        line(from, count, p.halfW * 2 * k + 3, "#f3f0e7");
        line(from, count, p.halfW * 2 * k, "#3d4046");
    };
    road(0, n);
    for (const b of p.bridges) road(b.a, (b.b - b.a + n) % n, true);
    // arrows: which way round
    g.fillStyle = "rgba(243,240,231,.5)";
    for (let i = Math.round(14 / p.step); i < n - 6; i += Math.round(26 / p.step)) {
        const [x, y] = S(p.pts[i]), [tx, ty] = p.T[i], r = 2 * k;
        g.beginPath();
        g.moveTo(x + tx * r, y + ty * r);
        g.lineTo(x - tx * r - ty * r * 0.8, y - ty * r + tx * r * 0.8);
        g.lineTo(x - tx * r + ty * r * 0.8, y - ty * r - tx * r * 0.8);
        g.fill();
    }
    // start line
    {
        const [tx, ty] = p.T[0], m = p.halfW * k / 5;
        g.save();
        g.translate(...S(p.pts[0]));
        g.transform(tx, ty, -ty, tx, 0, 0);
        for (let r = 0; r < 2; r++) for (let q = -5; q < 5; q++) {
            g.fillStyle = (r + q) & 1 ? "#111" : "#fff";
            g.fillRect((r - 1) * m, q * m, m, m);
        }
        g.restore();
    }
    // jumps
    for (const s of p.ramps) {
        const i = Math.round(s / p.step) % n, [tx, ty] = p.T[i], W = (p.halfW - 0.8) * k;
        g.save();
        g.translate(...S(p.pts[i]));
        g.transform(tx, ty, -ty, tx, 0, 0);
        for (let q = 0; q < 6; q++) {
            g.fillStyle = q & 1 ? "#f3f0e7" : "#d0251d";
            g.fillRect(-7 * k, -W + (q * W) / 3, 7 * k, W / 3);
        }
        g.restore();
    }
    // trouble
    for (const e of p.issues) {
        const [x, y] = S(e.at);
        g.beginPath();
        g.arc(x, y, Math.max(20, 9 * k), 0, 7);
        g.lineWidth = 4;
        g.strokeStyle = e.bad ? "#ff3b2d" : "#ffb22e";
        g.stroke();
    }
    // points
    d.pts.forEach((q, i) => {
        const [x, y] = S(q), on = i === ED.sel;
        g.beginPath();
        g.arc(x, y, on ? 9 : 6.5, 0, 7);
        g.fillStyle = on ? "#ffb22e" : i ? "#f3f0e7" : "#c4231d";
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = "#0c0d0f";
        g.stroke();
    });
    g.font = '600 13px "Barlow Condensed", sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const b of badges()) {
        const [x, y] = S(b.at);
        g.fillStyle = b.kind === "rail" && b.jump ? "#c4231d" : "#0c0d0f";
        g.fillRect(x - 27, y - 10, 54, 20);
        g.strokeStyle = "rgba(243,240,231,.7)";
        g.lineWidth = 1;
        g.strokeRect(x - 26.5, y - 9.5, 53, 19);
        g.fillStyle = "#f3f0e7";
        g.fillText(b.text, x, y + 0.5);
    }
    if (ED.draw && ED.draw.length > 1) {
        g.beginPath();
        ED.draw.forEach((q, i) => (i ? g.lineTo(...S(q)) : g.moveTo(...S(q))));
        g.lineWidth = 5;
        g.strokeStyle = "#ffb22e";
        g.stroke();
    }
    // "it's here"
    const t = ED.ping ? (performance.now() - ED.ping[2]) / 900 : 1;
    if (t < 1) {
        const [x, y] = S(ED.ping);
        g.beginPath();
        g.arc(x, y, 14 + 60 * t, 0, 7);
        g.lineWidth = 4;
        g.strokeStyle = `rgba(255,178,46,${1 - t})`;
        g.stroke();
        ED.paint = true;
    }
    EL.tip.textContent = ED.draw ? "Draw one loop, starting and ending in the same place. It may cross itself." : "Drag points to bend the road. Click the road to add a point, right-click one to delete it. Drag the land to move around, scroll to zoom.";
}
function drawProfile() {
    const [g, w, h] = sizeCanvas(EL.prof), p = ED.plan, n = p.elev.length;
    ED.pw = w;
    ED.ph = h;
    g.clearRect(0, 0, w, h);
    g.font = '500 13px "Barlow Condensed", sans-serif';
    g.textBaseline = "middle";
    g.textAlign = "right";
    for (let v = 5; v <= 45; v += 10) {
        g.fillStyle = "rgba(243,240,231,.55)";
        g.fillText(metres(v) + " m", PH.l - 8, profY(v));
        g.fillStyle = "rgba(243,240,231,.12)";
        g.fillRect(PH.l, profY(v), w - PH.l - PH.r, 1);
    }
    g.beginPath();
    g.moveTo(PH.l, h - PH.b);
    for (let i = 0; i < n; i += 3) g.lineTo(profX(i / n), profY(p.elev[i]));
    g.lineTo(w - PH.r, profY(p.elev[0]));
    g.lineTo(w - PH.r, h - PH.b);
    g.fillStyle = "rgba(243,240,231,.2)";
    g.fill();
    for (const b of p.bridges) {
        g.beginPath();
        const m = (b.b - b.a + n) % n;
        for (let o = 0; o <= m; o += 2) {
            const i = (b.a + o) % n;
            if (o && i > 1) g.lineTo(profX(i / n), profY(p.elev[i]));
            else g.moveTo(profX(i / n), profY(p.elev[i]));
        }
        g.lineWidth = 5;
        g.strokeStyle = "#cfcabd";
        g.stroke();
    }
    ED.data.pts.forEach((q, i) => {
        const x = profX(ED.fracs[i]), y = profY(q[2]), on = i === ED.sel;
        g.fillStyle = "rgba(243,240,231,.22)";
        g.fillRect(x - 0.5, y, 1, h - PH.b - y);
        g.beginPath();
        g.arc(x, y, on ? 8 : 5.5, 0, 7);
        g.fillStyle = on ? "#ffb22e" : i ? "#f3f0e7" : "#c4231d";
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = "#0c0d0f";
        g.stroke();
    });
}
function editorFrame() {
    if (ED.stale) refresh();
    const r = EL.map.parentNode.getBoundingClientRect();
    if (r.width !== ED.w || r.height !== ED.h) ED.paint = true;
    if (!ED.paint) return;
    ED.paint = false;
    drawMapView();
    drawProfile();
}
