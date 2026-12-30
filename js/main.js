"use strict";
// ── Loop, loading and boot ─────────────────────────────────────────────
function worldSteps() {
    return [
        ["Shaping the land", () => { mapBg = null; applySky(currentLevel.look); buildTerrain(); buildCity(); }],
        ["Putting up the barriers", buildTrackside],
        ["Opening the pit lane", buildPits],
        ["Building bridges", buildBridges],
        ["Planting trees", () => { plantNature(); buildGrass(); }],
        ["Warming the tyres", () => { markGrid(); flushSkids(true); buildWeapons(); buildPads(); buildOil(); buildTowTruck(); if (weaponsOn || pit) readyBlasts(); if (pit) readyPitSounds(); renderer.compile(scene, cam); }],
    ];
}
// Draws the whole world once behind the loading screen. Otherwise the browser
// prepares each shader when it first comes into view, and the race stutters
function warmUp() {
    const culled = [], hidden = [];
    scene.traverse((o) => {
        if (o.frustumCulled && o.isMesh) culled.push(o);
    });
    // scenery that is out of sight for now: the train, and trees too far or too near
    for (const g of [natureGroup, bridgeGroup, sideGroup, cityGroup, pit && towModel.root]) if (g) g.traverse((o) => o.visible || hidden.push(o));
    for (const o of culled) o.frustumCulled = false;
    for (const g of hidden) g.visible = true;
    updateCamera(0.016);
    renderFrame(scene, cam);
    for (const o of culled) o.frustumCulled = true;
    for (const g of hidden) g.visible = false;
    cutCamera();
    steady.skip = 40;
}
function cycleQuality() {
    const order = ["auto", ...QUALITY.map((_, i) => String(i))];
    qualityPref = order[(order.indexOf(qualityPref) + 1) % order.length];
    savePref("gfx2", qualityPref);
    setQuality(qualityPref === "auto" ? autoStart : +qualityPref);
    if (qualityPref !== "auto") say(QUALITY[qIdx].potato ? "potato" : qIdx === QUALITY.length - 1 ? "ultra" : "");
    perf.reset();
}
function setQuality(i) {
    qIdx = i;
    resizeGfx();
    applyDetail();
    detailTerrain();
    detailNature();
    if (heightTex) buildGrass();
}
// Shader and texture settings that depend on the quality level
let detailLite = false;
function applyDetail() {
    for (const u of [terrU.tAlb, terrU.tNrm]) {
        const t = u.value, an = Math.min(Q().anis, 8);
        if (!t || t.anisotropy === an) continue;
        t.anisotropy = an;
        t.needsUpdate = true;
    }
    sun.castShadow = !Q().potato;
    const lite = !!Q().lite;
    if (lite === detailLite) return;
    detailLite = lite;
    for (const m of [terrMat, grassMat, waterMat, skyMat]) {
        if (lite) m.defines = { ...m.defines, LITE: "" };
        else delete m.defines.LITE;
        m.needsUpdate = true;
    }
    renderer.shadowMap.type = shadowKind();
    for (const s of [scene, show.scene]) if (s) s.traverse((o) => o.material && [].concat(o.material).forEach((m) => (m.needsUpdate = true)));
}
// Auto quality: step down if the frame rate can't hold
const perf = {
    t: 0, n: 0, reset() { this.t = this.n = 0; },
    tick(dt) {
        if (qualityPref !== "auto" || dt > 1 || document.hidden) return;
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
    if (gameState !== STATE.CARSEL) steady.tick(raw);
    if (raw > 0) fpsS = lerp(fpsS, 1 / raw, 0.05);
    handleMenuGamepad();
    if (gameState === STATE.CARSEL) {
        uTime.value += dt;
        showroomEngine(dt);
        renderShowroom(dt);
    } else {
        const paused = gameState === STATE.PAUSED;
        if (!paused) {
            simulate(dt);
            updateTrial();
        }
        renderWorld(paused ? 0 : dt);
    }
    updateCommentator(dt);
    drawMenus();
    drawHud();
    drawTuning();
    if (debug.showFPS) toast(Math.round(fpsS) + " fps, " + Math.round(renderer.info.render.triangles / 1000) + "k triangles, " + renderer.info.render.calls + " draws, " + Q().name, 400);
}
function renderWorld(dt) {
    setShowroom(false);
    if (TS.crowd) TS.crowd.visible = !Q().potato;
    uTime.value += dt;
    for (const m of raceModels) {
        poseCar(m.obj, m.model, dt || 1e-4);
        m.model.root.visible = !(m.obj === car && camMode === 2 && gameState === STATE.RACING && race.results.length < 0);
        // just repaired: flickers while nothing can hurt it
        if (m.obj.grace > 0 && !m.obj.stun && uTime.value % 0.16 < 0.06) m.model.root.visible = false;
        if (m.obj === car) m.model.body.visible = true;
    }
    moveBeams();
    poseVans(dt || 1e-4);
    posePits();
    poseGhost(dt);
    flushSkids();
    if (dt || cs.cut) updateCamera(dt || 0.016);
    updateWeaponsView();
    updatePadsView();
    updateOilView();
    updateTowView(dt);
    updateWrecks(dt * PACE);
    updateFx(dt);
    drawAir(dt);
    drawSnow();
    drawTraffic();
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
queueLoad("Mixing the asphalt", () => { resizeGfx(); setGroundTextures(); applyDetail(); });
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
