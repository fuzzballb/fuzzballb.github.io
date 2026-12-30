"use strict";
// ── Time trial: alone against your own best lap ────────────────────────
// A lap is stored as one flat list of whole numbers, G.keys per sample.
const G = { every: 60, longest: 5 * 60000, keys: 7 }; // ms between samples; ms; time, col, row, height, heading, steering, distance
let ghost = null; // the lap to beat: {time, car, d}
let ghostRun = null; // the one on track now (a new best takes over at the line)
let lapLog = null, ghostAt = 0, ghostGap = null;
const ghostCar = {}, ghostModels = new Map();
let ghostMat = null, ghostDepth = null;

const ghostKey = (l) => "ghost1_" + (l.custom ? l.id + "_" + l.hash : l.seed + (l.rev || ""));
const lapFmt = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(2).padStart(5, "0")}`;
function readGhost(l) {
    try {
        const g = JSON.parse(loadPref(ghostKey(l), "null"));
        const ok = g && g.time > 0 && Array.isArray(g.d) && g.d.length >= G.keys * 2 && g.d.length % G.keys === 0 && g.d.every(Number.isFinite);
        return ok ? g : null;
    } catch (e) {
        return null;
    }
}
// Only the time, for the list of tracks (it is redrawn all the time)
const ghostTimes = new Map();
function ghostTime(l) {
    const k = ghostKey(l);
    if (!ghostTimes.has(k)) ghostTimes.set(k, readGhost(l)?.time ?? Infinity);
    return ghostTimes.get(k);
}
function resetTrial() {
    ghost = trial() ? readGhost(currentLevel) : null;
    ghostRun = lapLog = ghostGap = null;
    ghostAt = 0;
    showGhost(null);
}
// The car crosses the line: a lap ends (time given) and the next one starts
function trialLine(time) {
    if (time) {
        logLap(time, true);
        const best = !ghost || time < ghost.time, by = ghost ? (time - ghost.time) / 1000 : 0;
        if (best && lapLog) {
            ghost = { time: Math.round(time), car: CAR_TYPES[ui.carSelIdx].name, d: lapLog };
            ghostTimes.set(ghostKey(currentLevel), ghost.time);
            savePref(ghostKey(currentLevel), JSON.stringify(ghost));
            sfxFanfare(true);
        } else sfxLap();
        say(best ? "best" : "slower");
        toast(`${lapFmt(time)}${best ? (by ? `, new best by ${(-by).toFixed(2)} s` : ", the ghost will drive this lap") : `, ${by.toFixed(2)} s behind your best`}`, 3200);
    }
    lapLog = [];
    ghostRun = ghost;
    ghostAt = 0;
    ghostGap = null;
    logLap(0, true);
}
function logLap(t, force) {
    if (!lapLog) return;
    const n = lapLog.length;
    if (t > G.longest) return void (lapLog = null); // parked somewhere: not a lap worth keeping
    if (!force && t - lapLog[n - G.keys] < G.every) return;
    let a = car.angle;
    if (n) a = lapLog[n - G.keys + 4] / 1000 + angDiff(car.angle - lapLog[n - G.keys + 4] / 1000);
    lapLog.push(Math.round(t), Math.round(car.col * 100), Math.round(car.row * 100), Math.round(altitude(car) * 100), Math.round(a * 1000), Math.round(car.steer * 20), Math.round(car.s * 10));
}
// Distance from the line, forgiving a sample just before it
const lapDist = (s, t, whole) => {
    const d = ((s % trackLen) + trackLen) % trackLen;
    return t < whole * 0.2 && d > trackLen * 0.8 ? d - trackLen : t > whole * 0.8 && d < trackLen * 0.2 ? d + trackLen : d;
};
function updateTrial() {
    if (!trial() || gameState !== STATE.RACING || !race.raceStarted) return;
    const t = performance.now() - race.lapStartTime;
    logLap(t);
    if (!ghostRun) return;
    // how far ahead or behind: when was the ghost where you are now?
    const { d, time } = ghostRun, K = G.keys, n = d.length / K, mine = lapDist(car.s, playerPathIdx < racePath.length / 2 && race.checkpointsPassed === 0 ? 0 : time / 2, time);
    const at = (i) => lapDist(d[i * K + 6] / 10, d[i * K], time);
    while (ghostAt < n - 2 && at(ghostAt + 1) < mine) ghostAt++;
    while (ghostAt > 0 && at(ghostAt) > mine) ghostAt--;
    const a = at(ghostAt), b = at(ghostAt + 1), u = b > a ? clamp((mine - a) / (b - a), 0, 1) : 0;
    ghostGap = (t - lerp(d[ghostAt * K], d[ghostAt * K + K], u)) / 1000;
}

// ── what it looks like ──
function ghostModel(name) {
    const t = CAR_TYPES.find((c) => c.name === name) || CAR_TYPES[ui.carSelIdx];
    if (ghostModels.has(t)) return ghostModels.get(t);
    if (!ghostMat) {
        // first its depth, so you never see the seats through the doors
        ghostDepth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
        ghostMat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide,
            uniforms: { tint: { value: new THREE.Color() }, k: { value: 1 }, fog: { value: 0 } },
            vertexShader: "varying vec3 vN, vP; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); vP = p.xyz; vN = normalMatrix*normal; gl_Position = projectionMatrix*p; }",
            fragmentShader: `varying vec3 vN, vP; uniform vec3 tint; uniform float k, fog;
void main(){ vec3 n = normalize(vN), v = normalize(-vP); float d = abs(dot(n,v)), rim = pow(1.-d, 2.2), up = .5+.5*normalize(mat3(viewMatrix)*vec3(.3,1.,.2)).y*n.y;
 gl_FragColor = vec4(mix(tint*(.35+.8*up), vec3(.75,.9,1.15), .25+.6*rim), (.3+.5*rim)*k*exp(-pow(length(vP)*fog,1.25))); }`,
        });
    }
    const m = buildCarModel(t.shape, t.colors, t.num, t.num ?? 5, false), solid = [];
    m.beacons?.forEach((b) => b.pool.removeFromParent());
    m.blob.removeFromParent();
    m.blob = undefined;
    m.beacons = undefined;
    m.root.traverse((o) => {
        if (o.isLight || (o.isMesh && [].concat(o.material).some((x) => x.transparent || x.alphaTest))) o.visible = false;
        else if (o.isMesh) solid.push(o);
    });
    for (const o of solid) {
        o.castShadow = o.receiveShadow = false;
        o.material = ghostMat;
        o.renderOrder = 4;
        o.customDepthMaterial = undefined;
        const pre = new THREE.Mesh(o.geometry, ghostDepth);
        pre.renderOrder = 3;
        o.add(pre);
    }
    m.tint = new THREE.Color(t.colors.top);
    ghostModels.set(t, m);
    return m;
}
function showGhost(m) {
    for (const x of ghostModels.values()) x.root.visible = x === m;
}
// Before the race, so nothing has to be built halfway through it
function readyGhost() {
    for (const m of ghostModels.values()) m.root.removeFromParent();
    if (!trial() || gameState !== STATE.LOADING) return;
    for (const m of new Set([ghostModel(CAR_TYPES[ui.carSelIdx].name), ghostModel(readGhost(currentLevel)?.car)])) {
        scene.add(m.root);
        m.root.visible = true; // warmUp draws it once
    }
}
function poseGhost(dt) {
    if (!trial()) return;
    const t = (gameState === STATE.PAUSED ? race.pausedAt : performance.now()) - race.lapStartTime;
    if (!ghostRun || !race.raceStarted || t > ghostRun.time) return showGhost(null);
    const { d, time, car: name } = ghostRun, K = G.keys, n = d.length / K, g = ghostCar;
    let i = Math.min(n - 2, Math.floor((t / time) * (n - 1)));
    while (i < n - 2 && d[(i + 1) * K] < t) i++;
    while (i > 0 && d[i * K] > t) i--;
    const p = i * K, q = p + K, span = Math.max(1, d[q] - d[p]), u = clamp((t - d[p]) / span, 0, 1), mix = (k) => lerp(d[p + k], d[q + k], u);
    g.col = mix(1) / 100;
    g.row = mix(2) / 100;
    g.angle = mix(4) / 1000;
    g.steer = mix(5) / 20;
    g.speed = (Math.hypot(d[q + 1] - d[p + 1], d[q + 2] - d[p + 2]) / 100 / span) * 1000 / PACE;
    if (!i) g.pi = undefined;
    locate(g);
    const h = mix(3) / 100;
    g.airborne = h - getTerrainHeight(g.col, g.row, g) > 0.25;
    g.jumpBaseH = h;
    g.airHeight = 0;
    g.vertVel = ((d[q + 3] - d[p + 3]) / 100 / span) * 1000 / PACE;
    const m = ghostModel(name), near = Math.hypot(g.col - car.col, g.row - car.row);
    showGhost(m);
    poseCar(g, m, dt || 1e-4);
    ghostMat.uniforms.tint.value.copy(m.tint);
    // fades when it drives through you, or it would block the view
    ghostMat.uniforms.k.value = lerp(camMode === 2 ? 0.05 : 0.3, 1, smooth(1, 4.5, near));
    ghostMat.uniforms.fog.value = scene.fog ? scene.fog.density : 0;
    m.root.visible = ghostMat.uniforms.k.value > 0.02;
}
