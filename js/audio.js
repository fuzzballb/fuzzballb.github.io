"use strict";
// ── Sound: mix buses, effects, music (engines live in engine.js) ──────
// All WebAudio state: context, mix buses, engine synth nodes
const audio = {
    ctx: null,
    engineNodes: null, // set once the engine synth is up
    noiseBuffer: null,
    masterBus: null, // everything routes through here (mute)
    sfxGain: null,
    musicGain: null,
    skidGain: null,
    soundToast: 0,
    soundOn: loadPref("sound", "on") !== "off",
};

function initAudio() {
    if (audio.ctx) return;
    audio.ctx = new (
        window.AudioContext || window.webkitAudioContext
    )();
    const sampleRate = audio.ctx.sampleRate;

    // Master bus: one mute switch for everything
    audio.masterBus = audio.ctx.createGain();
    audio.masterBus.gain.value = audio.soundOn ? 1 : 0;
    audio.masterBus.connect(audio.ctx.destination);
    audio.sfxGain = audio.ctx.createGain();
    audio.sfxGain.gain.value = 0.5;
    audio.sfxGain.connect(audio.masterBus);
    audio.musicGain = audio.ctx.createGain();
    audio.musicGain.gain.value = 0.35;
    audio.musicGain.connect(audio.masterBus);

    // Shared noise buffer
    const noiseSize = sampleRate;
    audio.noiseBuffer = audio.ctx.createBuffer(1, noiseSize, sampleRate);
    const noiseData = audio.noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseSize; i++)
        noiseData[i] = Math.random() * 2 - 1;

    initEngines(); // js/engine.js

    // Terrain noise channel (gravel/grass crunch)
    const terrainNoise = audio.ctx.createBufferSource();
    terrainNoise.buffer = audio.noiseBuffer;
    terrainNoise.loop = true;
    const terrainGain = audio.ctx.createGain();
    terrainGain.gain.value = 0;
    const terrainFilter = audio.ctx.createBiquadFilter();
    terrainFilter.type = "bandpass";
    terrainFilter.frequency.value = 800;
    terrainFilter.Q.value = 0.8;
    terrainNoise.connect(terrainFilter);
    terrainFilter.connect(terrainGain);
    terrainGain.connect(audio.masterBus);
    terrainNoise.start();
    audio.engineNodes.terrainGain = terrainGain;
    audio.engineNodes.terrainFilter = terrainFilter;

    // Tyre squeal channel (player slide)
    const skidSrc = audio.ctx.createBufferSource();
    skidSrc.buffer = audio.noiseBuffer;
    skidSrc.loop = true;
    const skidFilter = audio.ctx.createBiquadFilter();
    skidFilter.type = "bandpass";
    skidFilter.frequency.value = 1300;
    skidFilter.Q.value = 1.4;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    skidSrc.connect(skidFilter);
    skidFilter.connect(audio.skidGain);
    audio.skidGain.connect(audio.masterBus);
    skidSrc.start();
}

function setSkidLevel(x) {
    if (!audio.skidGain || !audio.ctx) return;
    audio.skidGain.gain.setTargetAtTime(
        x * 0.3,
        audio.ctx.currentTime,
        0.05,
    );
}

function silenceEngines() {
    if (!audio.engineNodes) return;
    muteEngines();
    audio.engineNodes.terrainGain.gain.setTargetAtTime(
        0,
        audio.ctx.currentTime,
        0.05,
    );
    setSkidLevel(0);
}

function toggleSound() {
    audio.soundOn = !audio.soundOn;
    savePref("sound", audio.soundOn ? "on" : "off");
    if (audio.ctx && audio.masterBus) {
        audio.masterBus.gain.setTargetAtTime(
            audio.soundOn ? 1 : 0,
            audio.ctx.currentTime,
            0.03,
        );
    }
    audio.soundToast = performance.now();
}

// ── Sound Effects (all synthesized) ────────────────────────────────
function sfxBeep(freq, dur, type = "triangle", vol = 0.25, delay = 0) {
    if (!audio.ctx || !audio.sfxGain) return;
    const t = audio.ctx.currentTime + delay;
    const o = audio.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(audio.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.05);
}

function sfxMenuMove() {
    sfxBeep(600, 0.06, "triangle", 0.12);
}

function sfxMenuSelect() {
    sfxBeep(880, 0.1, "triangle", 0.15);
    sfxBeep(1320, 0.12, "triangle", 0.1, 0.07);
}

function sfxLap() {
    sfxBeep(660, 0.1, "triangle", 0.18);
    sfxBeep(990, 0.16, "triangle", 0.18, 0.1);
}

function sfxThud(intensity) {
    if (!audio.ctx || !audio.sfxGain) return;
    const t = audio.ctx.currentTime;
    const o = audio.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(35, t + 0.12);
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(0.5 * intensity, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g);
    g.connect(audio.sfxGain);
    o.start(t);
    o.stop(t + 0.2);
    if (audio.noiseBuffer) {
        const src = audio.ctx.createBufferSource();
        src.buffer = audio.noiseBuffer;
        const ng = audio.ctx.createGain();
        ng.gain.setValueAtTime(0.25 * intensity, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        const lp = audio.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 900;
        src.connect(lp);
        lp.connect(ng);
        ng.connect(audio.sfxGain);
        src.start(t);
        src.stop(t + 0.12);
    }
}

function sfxNoise(vol, dur, from, to, type = "lowpass", q = 0.8) {
    if (!audio.ctx || !audio.noiseBuffer || vol < 0.02) return;
    const t = audio.ctx.currentTime;
    const src = audio.ctx.createBufferSource();
    src.buffer = audio.noiseBuffer;
    src.loop = true;
    const f = audio.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(audio.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.05);
}
const sfxLaunch = (vol) => sfxNoise(0.55 * vol, 0.55, 2600, 500, "bandpass");
function sfxExplosion(vol) {
    sfxNoise(1.1 * vol, 1.1, 2200, 90);
    if (vol > 0.05) sfxThud(Math.min(1, vol * 1.2));
}

function sfxFanfare(win) {
    if (win) {
        const notes = [523, 659, 784, 1047, 784, 1047];
        notes.forEach((f, i) =>
            sfxBeep(f, 0.18, "triangle", 0.2, i * 0.13),
        );
    } else {
        sfxBeep(523, 0.15, "triangle", 0.18);
        sfxBeep(392, 0.3, "triangle", 0.18, 0.16);
    }
}

// ── Menu Music (tiny chiptune loop) ────────────────────────────────
const music = { step: 0, nextTime: 0, playing: false };
const MUSIC_TEMPO = 0.125; // seconds per 16th note (120 bpm)
const MUSIC_BARS = [
    { root: 45, minor: true }, // Am
    { root: 41, minor: false }, // F
    { root: 36, minor: false }, // C
    { root: 43, minor: false }, // G
];
const ARP_PATTERN = [
    0, 1, 2, 3, 2, 1, 0, 2, 1, 3, 2, 1, 0, 1, 2, 3,
];

function midiFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

function musicNote(freq, when, dur, type, vol) {
    const o = audio.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = audio.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    const lp = audio.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 3;
    lp.frequency.setValueAtTime(type === "sawtooth" ? 700 + 500 * Math.sin(when * 0.4) : 420, when);
    lp.frequency.exponentialRampToValueAtTime(220, when + dur);
    o.connect(lp);
    lp.connect(g);
    g.connect(audio.musicGain);
    o.start(when);
    o.stop(when + dur + 0.05);
}

function scheduleMusic() {
    if (!audio.ctx || !audio.musicGain || !audio.noiseBuffer) return;
    const inMenus =
        gameState === STATE.TITLE ||
        gameState === STATE.MENU ||
        gameState === STATE.CARSEL ||
        gameState === STATE.TRACKSEL ||
        gameState === STATE.HOWTO ||
        gameState === STATE.STANDINGS ||
        gameState === STATE.CHAMPION;
    if (!inMenus || !audio.soundOn) {
        music.playing = false;
        return;
    }
    const now = audio.ctx.currentTime;
    if (!music.playing) {
        music.playing = true;
        music.step = 0;
        music.nextTime = now + 0.1;
    }
    if (music.nextTime < now - 0.5) music.nextTime = now + 0.05;
    while (music.nextTime < now + 0.18) {
        const t = music.nextTime;
        const step = music.step % 16;
        const bar =
            MUSIC_BARS[Math.floor(music.step / 16) % MUSIC_BARS.length];
        const third = bar.minor ? 3 : 4;
        const chord = [
            bar.root + 12,
            bar.root + 12 + third,
            bar.root + 19,
            bar.root + 24,
        ];
        // Bass on 8ths, octave pop at the bar turnaround
        if (step % 2 === 0) {
            musicNote(
                midiFreq(bar.root + (step === 14 ? 12 : 0)),
                t,
                0.22,
                "triangle",
                0.5,
            );
        }
        // Arpeggio on 16ths
        musicNote(
            midiFreq(chord[ARP_PATTERN[step]]),
            t,
            0.24,
            "sawtooth",
            0.075,
        );
        // Hat on offbeats
        if (step % 4 === 2) {
            const src = audio.ctx.createBufferSource();
            src.buffer = audio.noiseBuffer;
            src.playbackRate.value = 2;
            const g = audio.ctx.createGain();
            g.gain.setValueAtTime(0.1, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
            const hp = audio.ctx.createBiquadFilter();
            hp.type = "highpass";
            hp.frequency.value = 6500;
            src.connect(hp);
            hp.connect(g);
            g.connect(audio.musicGain);
            src.start(t);
            src.stop(t + 0.06);
        }
        // Kick on quarters
        if (step % 4 === 0) {
            const o = audio.ctx.createOscillator();
            o.type = "sine";
            o.frequency.setValueAtTime(110, t);
            o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
            const g = audio.ctx.createGain();
            g.gain.setValueAtTime(0.45, t);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
            o.connect(g);
            g.connect(audio.musicGain);
            o.start(t);
            o.stop(t + 0.15);
        }
        music.step = (music.step + 1) % (16 * MUSIC_BARS.length);
        music.nextTime += MUSIC_TEMPO;
    }
}

function updateEngineSound(dt) {
    if (!audio.engineNodes) return;
    driveEngines(dt);
    const done = race.finished || race.results.some((r) => r.name === "Player");
    if (gameState !== STATE.RACING || done || isCountingDown()) {
        audio.engineNodes.terrainGain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
        setSkidLevel(0);
        return;
    }
    const speed = Math.abs(car.speed);

    // Terrain sound response
    const rd = roadDist(car.col, car.row, car);
    const onTrack = rd < halfW + 0.9;
    const onCurb = rd > halfW && rd < halfW + 0.9 && roadInfo(car.col, car.row, car).kerb > 0.5;
    const t = audio.ctx.currentTime;
    const speedFactor = speed / car.maxSpeed;

    if (onCurb && car.airHeight <= 0) {
        audio.engineNodes.terrainGain.gain.setTargetAtTime(
            0.08 * speedFactor,
            t,
            0.02,
        );
        audio.engineNodes.terrainFilter.frequency.setTargetAtTime(
            1200,
            t,
            0.02,
        );
        audio.engineNodes.terrainFilter.Q.setTargetAtTime(2, t, 0.02);
    } else if (!onTrack && car.airHeight <= 0) {
        const isWater = rawHeight(car.col, car.row) < WATER_LEVEL;
        if (isWater) {
            audio.engineNodes.terrainGain.gain.setTargetAtTime(
                0.1 * speedFactor,
                t,
                0.02,
            );
            audio.engineNodes.terrainFilter.frequency.setTargetAtTime(
                600,
                t,
                0.02,
            );
            audio.engineNodes.terrainFilter.Q.setTargetAtTime(
                0.5,
                t,
                0.02,
            );
        } else {
            audio.engineNodes.terrainGain.gain.setTargetAtTime(
                0.05 * speedFactor,
                t,
                0.03,
            );
            audio.engineNodes.terrainFilter.frequency.setTargetAtTime(
                2000,
                t,
                0.03,
            );
            audio.engineNodes.terrainFilter.Q.setTargetAtTime(1, t, 0.03);
        }
    } else {
        audio.engineNodes.terrainGain.gain.setTargetAtTime(0, t, 0.05);
    }

    // Tyre squeal from sliding
    const skidLvl =
        car.airHeight <= 0
            ? Math.min(1, Math.max(0, (car.slip - 2.5) / 6))
            : 0;
    setSkidLevel(skidLvl);
}

// Start audio on first user interaction (browser requirement)
function ensureAudio() {
    if (!audio.ctx) initAudio();
    else if (audio.ctx.state === "suspended") audio.ctx.resume();
}
window.addEventListener("keydown", ensureAudio, { once: false });
window.addEventListener("mousedown", ensureAudio, { once: false });
window.addEventListener("gamepadconnected", ensureAudio);
