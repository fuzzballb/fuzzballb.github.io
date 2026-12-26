"use strict";
// ── Explosions and tyres ───────────────────────────────────────────────
// Rendered to buffers from scratch once, then played back with variations.
const smoother = (sr, hz) => {
    // smooth random wandering, roughly -1..1
    const k = 1 - Math.exp((-6.2832 * hz) / sr), gain = 0.9 / Math.sqrt(k / (2 - k) / 3);
    let a = 0;
    return () => (a += (Math.random() * 2 - 1 - a) * k) * gain;
};

// big = a whole car going up: a second bang, flying metal and a long tail
function renderBlast(ctx, big) {
    const sr = ctx.sampleRate, N = Math.round(sr * (big ? 4.4 : 2)), buf = ctx.createBuffer(2, N, sr);
    const bangs = big ? [[0, 1], [0.17, 0.75], [0.42, 0.35]] : [[0, 1]], sub = new Float32Array(N);
    for (const [at, amp] of bangs) {
        let ph = 0;
        for (let i = Math.round(at * sr); i < N; i++) {
            const t = i / sr - at;
            ph += (6.2832 * (29 + 85 * Math.exp(-t * 11))) / sr;
            sub[i] += Math.sin(ph) * Math.min(1, t * 400) * Math.exp(-t * (big ? 3.4 : 6)) * amp;
        }
    }
    const bits = [];
    if (big) for (let k = 0; k < 34; k++) bits.push({ t: 0.35 + Math.pow(Math.random(), 1.5) * 2.5, f: 380 + Math.random() * 2300, a: 0.03 + Math.random() * 0.09, d: 14 + Math.random() * 40, pan: Math.random() });
    let peak = 0;
    for (let c = 0; c < 2; c++) {
        const o = buf.getChannelData(c), churn = smoother(sr, 16);
        let a = 0, b = 0, hp = 0;
        for (let i = 0; i < N; i++) {
            const t = i / sr, w = Math.random() * 2 - 1;
            let env = 0, crack = 0;
            for (const [at, amp] of bangs) {
                const u = t - at;
                if (u < 0) continue;
                env += amp * Math.min(1, u * 700) * (Math.exp(-u * (big ? 3.6 : 6.5)) + (big ? 0.24 : 0.12) * Math.exp(-u * 1.25));
                crack += amp * Math.exp(-u * 75);
            }
            // the fireball: bright at first, dark and rolling after that
            const fc = 85 + 6500 * Math.exp(-t * 10) + 900 * Math.exp(-t * 2.1), k = 1 - Math.exp((-6.2832 * fc) / sr);
            a += (w - a) * k;
            b += (a - b) * k;
            const body = (b * 0.9) / Math.sqrt(k) * env * (0.75 + 0.5 * churn());
            hp += (w - hp) * 0.25;
            // burning: sparse snaps
            const snap = big && t > 0.3 && Math.random() < 0.0009 * Math.exp(-(t - 0.3) * 0.8) ? (Math.random() * 2 - 1) * 1.6 : 0;
            o[i] = Math.tanh(1.9 * (body + sub[i] * 0.85 + (w - hp) * crack * 0.9)) * 0.9 + snap * 0.22;
        }
        // panels and wheels coming down
        for (const p of bits) {
            const s = Math.round(p.t * sr), g = p.a * (c ? p.pan : 1 - p.pan) * 1.4;
            for (const [m, l] of [[1, 1], [1.58, 0.7], [2.41, 0.5], [3.13, 0.3]]) {
                const st = (6.2832 * p.f * m) / sr, n = Math.min(N, s + Math.round((sr * 5) / p.d));
                for (let i = s; i < n; i++) o[i] += Math.sin((i - s) * st) * Math.exp((-(i - s) / sr) * p.d * (0.7 + 0.3 * m)) * l * g;
            }
        }
        // echo off the trees and hills
        for (const [dt, g] of [[0.13 + c * 0.021, 0.24], [0.29 - c * 0.027, 0.18], [0.52 + c * 0.033, 0.12]]) {
            const d = Math.round(dt * sr);
            let z = 0;
            const src = o.slice(0, N - d);
            for (let i = d; i < N; i++) o[i] += (z += (src[i - d] - z) * 0.09) * g * 2;
        }
        for (let i = 0; i < N; i++) {
            o[i] *= Math.min(1, (N - i) / (sr * 0.5));
            peak = Math.max(peak, Math.abs(o[i]));
        }
    }
    for (let c = 0; c < 2; c++) {
        const o = buf.getChannelData(c);
        for (let i = 0; i < N; i++) o[i] *= 0.95 / peak;
    }
    return buf;
}
const blasts = {};
function readyBlasts() {
    if (audio.ctx) for (const big of [true, false]) blasts[big] ||= renderBlast(audio.ctx, big);
}
function sfxExplosion(vol, big = false) {
    if (!audio.ctx || !audio.sfxGain || vol < 0.02) return;
    readyBlasts();
    const t = audio.ctx.currentTime, s = audio.ctx.createBufferSource(), f = audio.ctx.createBiquadFilter(), g = audio.ctx.createGain();
    s.buffer = blasts[big];
    s.playbackRate.value = (big ? 0.92 : 1.02) + Math.random() * 0.2;
    f.type = "lowpass"; // far away only the thump is left
    f.frequency.value = 500 + 17000 * vol * vol;
    g.gain.value = (big ? 1.7 : 1.15) * vol;
    s.connect(f); f.connect(g); g.connect(audio.sfxGain);
    s.start(t);
}

// A seamless loop: the end is blended into the start
function loopOf(ctx, secs, make) {
    const sr = ctx.sampleRate, N = Math.round(sr * secs), F = Math.round(sr * 0.3), x = new Float32Array(N + F), next = make(sr);
    for (let i = 0; i < N + F; i++) x[i] = next(i / sr);
    for (let i = 0; i < F; i++) x[i] = x[i] * Math.sin((i / F) * 1.5708) + x[N + i] * Math.cos((i / F) * 1.5708);
    let s = 0;
    for (let i = 0; i < N; i++) s += x[i] * x[i];
    const k = 0.2 / Math.sqrt(s / N), b = ctx.createBuffer(1, N, sr), o = b.getChannelData(0);
    for (let i = 0; i < N; i++) o[i] = Math.tanh(x[i] * k);
    return b;
}
// Rubber sticking and slipping: four tyres, each with its own wavering note
// and the breath of torn rubber around it
const squealLoop = (ctx) => loopOf(ctx, 3.7, (sr) => {
    const v = [610, 688, 835, 1010].map((f, i) => ({ f, ph: i, slow: smoother(sr, 5), fast: smoother(sr, 70), amp: smoother(sr, 9), y1: 0, y2: 0 }));
    return () => {
        let s = 0;
        for (const q of v) {
            const f = q.f * (1 + 0.045 * q.slow() + 0.022 * q.fast()), w = (6.2832 * f) / sr;
            q.ph += w;
            const tone = Math.sin(q.ph) + 0.55 * Math.sin(2 * q.ph + 0.6) + 0.34 * Math.sin(3 * q.ph) + 0.16 * Math.sin(4 * q.ph + 1) + 0.08 * Math.sin(5 * q.ph);
            // resonance fed with noise
            const r = 0.991, y = (Math.random() * 2 - 1) * 0.16 + 2 * r * Math.cos(w * 1.02) * q.y1 - r * r * q.y2;
            q.y2 = q.y1;
            q.y1 = y;
            s += (tone * 0.55 + y * 0.8) * Math.max(0.08, 0.55 + 0.6 * q.amp());
        }
        return s;
    };
});
// The dull tearing under it, also what a wet or barely sliding tyre does
const scrubLoop = (ctx) => loopOf(ctx, 2.9, (sr) => {
    const grain = smoother(sr, 38), swell = smoother(sr, 6);
    let a = 0, b = 0, c = 0;
    return () => {
        const w = Math.random() * 2 - 1;
        a += (w - a) * 0.16;
        b += (a - b) * 0.16;
        c += (b - c) * 0.028;
        return (b - c) * (0.7 + 0.45 * grain() + 0.3 * swell());
    };
});
const tyres = { mine: null, theirs: null };
function initTyres() {
    const ctx = audio.ctx, sq = squealLoop(ctx), sc = scrubLoop(ctx);
    const layer = (buffer, out, offset) => {
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = buffer;
        s.loop = true;
        g.gain.value = 0;
        s.connect(g); g.connect(out);
        s.start(0, offset);
        return { s, g };
    };
    for (const [k, at] of [["mine", 0], ["theirs", 1.6]]) {
        const pan = ctx.createStereoPanner();
        pan.connect(audio.masterBus);
        tyres[k] = { pan, squeal: layer(sq, pan, at), scrub: layer(sc, pan, at) };
    }
}
// level 0..1, fast 0..1 (speed), vol for distance
function setTyres(k, level, fast = 0, vol = 1, pan = 0) {
    const y = tyres[k];
    if (!y) return;
    const t = audio.ctx.currentTime, wet = currentLevel.look.wet || looseRoad(), set = (p, v, tau) => p.setTargetAtTime(v, t, tau);
    const push = level * (0.45 + 0.55 * fast) * vol;
    set(y.squeal.g.gain, smooth(0.12, 0.75, level) * push * (wet ? 0.07 : 0.62), level ? 0.045 : 0.07);
    set(y.scrub.g.gain, push * (wet ? 0.7 : 0.42), 0.04);
    // harder and faster slides cry higher; a dying one drops away
    set(y.squeal.s.playbackRate, 0.74 + 0.24 * fast + 0.16 * level, 0.09);
    set(y.scrub.s.playbackRate, 0.7 + 0.7 * fast, 0.09);
    set(y.pan.pan, pan, 0.05);
}
function silenceTyres() {
    setTyres("mine", 0);
    setTyres("theirs", 0);
}
function updateTyres(onTrack) {
    setTyres("mine", onTrack && airClearance(car) < 0.1 && !(car.wreck > 0) ? Math.max(car.skid || 0, car.van ? 0.7 * car.van.skid : 0) : 0, clamp(Math.abs(car.speed) / 25, 0, 1));
    // the loudest rival nearby
    let best = null, bv = 0;
    for (const a of aiCars) {
        const v = (a.wreck > 0 ? 0 : a.skid || 0) * Math.pow(clamp(1 - Math.hypot(a.col - car.col, a.row - car.row) / 30, 0, 1), 1.6);
        if (v > bv) { bv = v; best = a; }
    }
    const m = cam.matrixWorld.elements, dx = best ? best.col - m[12] : 0, dz = best ? best.row - m[14] : 0;
    setTyres("theirs", best ? best.skid : 0, best ? clamp(best.speed / 25, 0, 1) : 0, best ? (bv / best.skid) * 0.55 : 0, clamp((dx * m[0] + dz * m[2]) / (Math.hypot(dx, dz) + 4), -0.8, 0.8));
}

// ── The pits ───────────────────────────────────────────────────────────
// A mechanic in full flight: "ai ai ai ai!" A buzzing throat through three
// moving resonances, gliding from "ah" to "ee" and falling as he does
function renderAiAi(ctx) {
    const sr = ctx.sampleRate, cries = [[0, 0.27, 415], [0.29, 0.27, 440], [0.58, 0.28, 395], [0.88, 0.62, 350]], N = Math.round(sr * 1.6), b = ctx.createBuffer(1, N, sr), o = b.getChannelData(0);
    const slow = smoother(sr, 7), z = [[0, 0], [0, 0], [0, 0]];
    let ph = 0, breath = 0, peak = 0, last0 = 0;
    for (let i = 0; i < N; i++) {
        const t = i / sr, k = cries.findIndex(([at, len]) => t >= at && t < at + len);
        let src = 0, u = 1;
        if (k >= 0) {
            const [at, len, f0] = cries[k];
            u = (t - at) / len;
            const last = k === cries.length - 1;
            const f = f0 * (1 + 0.16 * Math.sin(Math.min(1, u * 1.5) * Math.PI) - (last ? 0.42 * u * u : 0.1 * u)) * (1 + 0.012 * slow() + 0.018 * Math.sin(t * 40));
            ph = (ph + f / sr) % 1;
            // vocal folds: open slowly, snap shut
            const glot = ph < 0.62 ? Math.sin((ph / 0.62) * Math.PI * 0.5) ** 2 * 2 - 0.8 : -0.8;
            breath += ((Math.random() * 2 - 1) - breath) * 0.5;
            src = (glot + breath * 0.18) * Math.min(1, u * 14) * Math.min(1, (1 - u) * (last ? 2.2 : 7));
        }
        // lips brighten the sound, or the "ee" would drown in its own hum
        const lip = src - last0 * 0.93;
        last0 = src;
        const g = smooth(0.3, 0.72, u), F = [[lerp(860, 340, g), 95, 1], [lerp(1350, 2350, g), 130, lerp(0.8, 1.5, g)], [lerp(2750, 3150, g), 190, lerp(0.4, 1.1, g)]];
        let y = 0;
        F.forEach(([f, bw, amp], q) => {
            const r = Math.exp((-Math.PI * bw) / sr), c = 2 * r * Math.cos((6.2832 * f) / sr), v = lip * (1 - r) * 2 * Math.sin((6.2832 * f) / sr) + c * z[q][0] - r * r * z[q][1];
            z[q][1] = z[q][0];
            z[q][0] = v;
            y += v * amp;
        });
        o[i] = y;
        peak = Math.max(peak, Math.abs(y));
    }
    for (let i = 0; i < N; i++) o[i] = Math.tanh((o[i] / peak) * 1.7) * 0.8;
    return b;
}
// A wheel gun: a rattling burst with an air motor's whine
function renderGun(ctx) {
    const sr = ctx.sampleRate, N = Math.round(sr * 0.42), b = ctx.createBuffer(1, N, sr), o = b.getChannelData(0);
    let ph = 0, lp = 0, hit = 0;
    for (let i = 0; i < N; i++) {
        const t = i / sr, up = Math.min(1, t * 16), env = up * Math.min(1, (0.42 - t) * 14), w = Math.random() * 2 - 1;
        ph += (6.2832 * (480 + 700 * up)) / sr;
        hit = (hit + 34 / sr) % 1;
        lp += (w - lp) * 0.35;
        o[i] = env * (0.22 * Math.sin(ph) + 0.12 * Math.sin(ph * 2.01) + (w - lp) * 0.3 + lp * 1.1 * Math.exp(-hit * 7));
    }
    return b;
}
const pitSounds = {};
function readyPitSounds() {
    if (!audio.ctx) return;
    pitSounds.ai ||= renderAiAi(audio.ctx);
    pitSounds.gun ||= renderGun(audio.ctx);
}
function playPit(id, vol, rate) {
    if (!audio.ctx || !audio.sfxGain || vol < 0.03) return;
    readyPitSounds();
    const s = audio.ctx.createBufferSource(), g = audio.ctx.createGain();
    s.buffer = pitSounds[id];
    s.playbackRate.value = rate;
    g.gain.value = vol;
    s.connect(g); g.connect(audio.sfxGain);
    s.start();
}
const sfxAiAi = (vol) => playPit("ai", vol * 1.25, 0.94 + Math.random() * 0.16);
const sfxWheelGun = (vol) => playPit("gun", vol * 0.4, 0.92 + Math.random() * 0.18);
