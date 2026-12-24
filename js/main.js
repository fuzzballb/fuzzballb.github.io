"use strict";
// ── Loop, loading and boot ─────────────────────────────────────────────
function worldSteps() {
    return [
        ["Shaping the land", () => { mapBg = null; applySky(currentLevel.look); buildTerrain(); }],
        ["Putting up the barriers", buildTrackside],
        ["Building bridges", buildBridges],
        ["Planting trees", () => { plantNature(); buildGrass(); }],
        ["Warming the tyres", () => { markGrid(); flushSkids(true); buildWeapons(); if (weaponsOn) readyBlasts(); renderer.compile(scene, cam); }],
    ];
}
function cycleQuality() {
    const order = ["auto", "0", "1", "2", "3"];
    qualityPref = order[(order.indexOf(qualityPref) + 1) % 5];
    savePref("quality", qualityPref);
    setQuality(qualityPref === "auto" ? 2 : +qualityPref);
    perf.reset();
}
function setQuality(i) {
    qIdx = i;
    resizeGfx();
    if (heightTex) buildGrass();
}
// Auto quality: step down if the frame rate can't hold
const perf = {
    t: 0, n: 0, reset() { this.t = this.n = 0; },
    tick(dt) {
        if (qualityPref !== "auto" || dt > 0.25 || document.hidden) return;
        this.t += dt;
        this.n++;
        if (this.t < 3) return;
        const fps = this.n / this.t;
        this.reset();
        if (fps < 44 && qIdx > 0) setQuality(qIdx - 1);
    },
};
let lastTime = 0, fpsS = 60, frameErr = 0;
function gameLoop(ts) {
    requestAnimationFrame(gameLoop);
    const dt = clamp((ts - lastTime) / 1000, 0, 0.1), raw = (ts - lastTime) / 1000;
    lastTime = ts;
    scheduleMusic();
    if (gameState === STATE.LOADING) {
        drawMenus();
        drawHud();
        // one job per frame, after the progress bar has been painted
        if (loadQueue.length && (gameLoop.wait = !gameLoop.wait)) return;
        if (loadQueue.length) loadQueue.shift().fn();
        perf.reset();
        return;
    }
    if (gameState === STATE.EDIT) {
        perf.reset();
        drawMenus();
        drawHud();
        editorFrame();
        return;
    }
    perf.tick(raw);
    if (raw > 0) fpsS = lerp(fpsS, 1 / raw, 0.05);
    handleMenuGamepad();
    if (gameState === STATE.CARSEL) {
        uTime.value += dt;
        showroomEngine(dt);
        renderShowroom(dt);
    } else {
        const paused = gameState === STATE.PAUSED;
        if (!paused) simulate(dt);
        renderWorld(paused ? 0 : dt);
    }
    drawMenus();
    drawHud();
    drawTuning();
    if (debug.showFPS) toast(Math.round(fpsS) + " fps, " + Math.round(renderer.info.render.triangles / 1000) + "k triangles, " + renderer.info.render.calls + " draws, " + Q().name, 400);
}
function renderWorld(dt) {
    uTime.value += dt;
    for (const m of raceModels) {
        poseCar(m.obj, m.model, dt || 1e-4);
        m.model.root.visible = !(m.obj === car && camMode === 2 && gameState === STATE.RACING && race.results.length < 0);
        // just repaired: flickers while nothing can hurt it
        if (m.obj.grace > 0 && !m.obj.stun && uTime.value % 0.16 < 0.06) m.model.root.visible = false;
        if (m.obj === car) m.model.body.visible = true;
    }
    poseVans(dt || 1e-4);
    flushSkids();
    if (dt || cs.cut) updateCamera(dt || 0.016);
    updateWeaponsView();
    updateWrecks(dt * PACE);
    updateFx(dt);
    updateTreeLOD();
    updateTrackside();
    updateBridges(dt);
    finalMat.uniforms.expo.value = currentLevel.look.expo || 1;
    finalMat.uniforms.dim.value = 1;
    renderFrame(scene, cam);
}
// Leaving the tab pauses the race instead of losing it
document.addEventListener("visibilitychange", () => {
    if (document.hidden && gameState === STATE.RACING && !race.finished) enterPause();
    if (document.hidden) silenceEngines();
});
window.addEventListener("blur", () => keys.clear());

// Debug handle (console): window.SKID
window.SKID = {
    get state() { return gameState; }, set state(s) { gameState = s; },
    get level() { return currentLevel; }, get path() { return racePath; },
    get playerPathIdx() { return playerPathIdx; },
    get checkpoints() { return checkpoints; },
    race, car, aiCars, champ, wrongWay, LEVELS, CAR_TYPES, startLevel, finalizeRace, enterTitle, generateWorld,
};

queueLoad("Surveying the tracks", () => { loadTracks(); allTracks().forEach(trackInfo); });
queueLoad("Mixing the asphalt", () => { resizeGfx(); setGroundTextures(); });
queueLoad("Growing the trees", () => { buildSpecies(); initFx(); carMaterials(); });
currentLevel = LEVELS[demoLevelIdx++];
queueWorld(() => {
    showDemo();
    gameState = STATE.TITLE;
    openSharedTrack();
});
restoreStoredCars();
loadCustomCars();
// liveries are painted with the web font, so wait for it (briefly)
Promise.race([document.fonts ? Promise.all(["500 20px", "600 20px", "italic 700 20px"].map((f) => document.fonts.load(f + ' "Barlow Condensed"'))) : 0, new Promise((r) => setTimeout(r, 2500))])
    .catch(() => {}).then(() => requestAnimationFrame(gameLoop));
