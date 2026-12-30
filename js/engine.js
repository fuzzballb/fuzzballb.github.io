"use strict";
// ── Engines ────────────────────────────────────────────────────────────
// Every engine is played cylinder by cylinder: each firing sends a pressure
// pulse down its exhaust bank, the pipes ring, the silencer colours it, the
// intake breathes. Uneven V8 banks burble and a twin thumps without samples.

// Runs on the audio thread, so it may not use anything from outside itself
function engineDSP() {
    const PROFILES = {
        // fire: firing angles over two turns, bank: which pipe, w: pulse width
        // len: pipe metres, form: body resonances [Hz, Q, gain], lp: tone [closed, open]
        compact: { fire: [0, 0.25, 0.5, 0.75], bank: [0, 1, 1, 0], w: 0.05, len: [1.15, 1.2], refl: 0.62, bal: 0.92, form: [[128, 1.6, 1.0], [410, 2.2, 0.75], [1150, 1.8, 0.32]], lp: [900, 5200], rasp: 0.4, intake: [330, 0.8], pops: 1, whine: 0, drive: 1.5, gain: 1.15 },
        muscle: { fire: [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875], bank: [0, 1, 0, 0, 1, 0, 1, 1], w: 0.045, len: [1.9, 2.25], refl: 0.6, bal: 0.62, form: [[72, 1.3, 1.5], [185, 1.8, 1.0], [620, 1.6, 0.35]], lp: [650, 3600], rasp: 0.34, intake: [210, 0.9], pops: 0.7, whine: 0, drive: 1.7, gain: 0.85 },
        formula: { fire: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], bank: [0, 1, 0, 1, 0, 1], w: 0.07, len: [0.62, 0.64], refl: 0.55, bal: 0.94, form: [[260, 1.4, 0.8], [780, 1.8, 0.9], [2100, 1.7, 0.4]], lp: [1500, 8200], rasp: 0.32, intake: [620, 0.7], pops: 0.9, whine: 0.05, drive: 1.5, gain: 1 },
        twin: { fire: [0, 0.375], bank: [0, 0], w: 0.042, len: [0.85, 0.85], refl: 0.6, bal: 1, form: [[95, 1.5, 1.2], [270, 2, 1.0], [900, 1.8, 0.4]], lp: [900, 4200], rasp: 0.45, intake: [260, 1], pops: 0.8, whine: 0, drive: 1.6, gain: 0.8 },
        six: { fire: [0, 1 / 6, 2 / 6, 3 / 6, 4 / 6, 5 / 6], bank: [0, 0, 0, 1, 1, 1], w: 0.05, len: [1.4, 1.55], refl: 0.6, bal: 0.8, form: [[105, 1.5, 1.0], [330, 2, 0.9], [980, 1.8, 0.35]], lp: [800, 5000], rasp: 0.45, intake: [280, 0.8], pops: 0.8, whine: 0, drive: 1.5, gain: 1 },
    };
    // state-variable filter: low, band and high from one update
    class SVF {
        constructor(sr) { this.sr = sr; this.a = this.b = 0; this.lo = this.bp = 0; this.set(500, 1); }
        set(f, q) {
            const g = Math.tan(Math.PI * Math.min(f, this.sr * 0.42) / this.sr), k = 1 / q;
            this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
        }
        run(x) {
            const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3;
            this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b;
            this.lo = v2; this.bp = v1 * this.k;
            return v2;
        }
    }
    // open-ended pipe: the pulse comes back inverted and duller
    class Pipe {
        constructor(sr, metres, refl) { this.buf = new Float32Array(Math.max(4, Math.round((2 * metres / 480) * sr))); this.i = 0; this.z = 0; this.r = refl; }
        run(x) {
            const d = this.buf[this.i];
            this.z += (d - this.z) * 0.45;
            const y = x - this.z * this.r;
            this.buf[this.i] = y;
            if (++this.i === this.buf.length) this.i = 0;
            return y;
        }
    }
    return class Voice {
        constructor(sr) {
            this.sr = sr;
            this.kind = "";
            this.rpm = 1000; this.load = 0; this.vol = 0; this.pan = 0; this.far = 0;
            this.t = { rpm: 1000, red: 7000, load: 0, vol: 0, pan: 0, far: 0 };
            this.seed = (Math.random() * 4294967296) >>> 0;
            this.setKind("compact");
        }
        setKind(kind) {
            if (kind === this.kind || !PROFILES[kind]) return;
            const p = (this.p = PROFILES[kind]), sr = this.sr;
            this.kind = kind;
            this.n = p.fire.length;
            this.age = new Float64Array(this.n).fill(9);
            this.amp = new Float64Array(this.n);
            // no two cylinders are quite alike
            this.trim = p.fire.map((_, i) => 1 + 0.13 * Math.sin(i * 12.9898 + 4.1));
            this.pipes = p.len.map((l) => new Pipe(sr, l, p.refl));
            this.form = p.form.map(([f, q]) => { const s = new SVF(sr); s.set(f, q); return s; });
            this.tone = new SVF(sr); this.air = new SVF(sr); this.hiss = new SVF(sr); this.dist = new SVF(sr);
            this.air.set(p.intake[0], 2.2);
            this.hiss.set(1900, 0.8);
            this.phase = 0; this.next = 0; this.pop = 0; this.popE = 0; this.dcX = this.dcY = 0; this.wp = 0; this.wasLoad = 0; this.drift = 0;
        }
        rnd() { // fast noise, -1..1
            this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
            return this.seed / 2147483648 - 1;
        }
        render(L, R, n) {
            const t = this.t, p = this.p, sr = this.sr;
            if (t.vol < 0.0005 && this.vol < 0.0005) { this.vol = 0; this.rpm = t.rpm; return; }
            const kR = 1 - Math.exp(-1 / (0.028 * sr)), kL = 1 - Math.exp(-1 / (0.022 * sr)), kV = 1 - Math.exp(-1 / (0.05 * sr));
            // slow per-block things: tone follows throttle, revs and distance
            const rn = Math.min(1, this.rpm / t.red), open = Math.min(1, this.load * 0.72 + rn * 0.38);
            this.tone.set(p.lp[0] + (p.lp[1] - p.lp[0]) * open * open, 0.75);
            this.dist.set(9000 * Math.exp(-2.6 * t.far) + 350, 0.7);
            if (this.wasLoad > 0.5 && t.load < 0.15 && rn > 0.55) this.popE = p.pops; // lifted off: unburnt fuel
            this.wasLoad = t.load > 0.5 ? 1 : t.load < 0.15 ? 0 : this.wasLoad;
            if (t.load > 0.3) this.popE = 0;
            this.popE *= Math.exp(-n / (0.55 * sr));
            this.drift += (this.rnd() * 0.012 * (1 - rn) - this.drift) * Math.min(1, n / (0.06 * sr)); // idle hunts a little
            const popFade = Math.exp(-1 / (0.0045 * sr)), hiR = 0.35 + 0.65 * rn;
            for (let i = 0; i < n; i++) {
                this.rpm += (t.rpm - this.rpm) * kR;
                this.load += (t.load - this.load) * kL;
                this.vol += (t.vol - this.vol) * kV;
                this.pan += (t.pan - this.pan) * kV;
                const dp = (this.rpm * (1 + this.drift)) / 120 / sr, load = this.load;
                this.phase += dp;
                if (this.phase >= 1 && this.next >= this.n) { this.phase -= 1; this.next = 0; }
                while (this.next < this.n && this.phase >= p.fire[this.next]) {
                    const k = this.next++;
                    this.age[k] = this.phase - p.fire[k];
                    this.amp[k] = this.trim[k] * (0.42 + 0.58 * load) * (1 + this.rnd() * (0.07 + 0.16 * (1 - load) * (1 - rn)));
                    if (this.popE > 0.04 && Math.abs(this.rnd()) < this.popE * 0.3) this.pop = 1.1 + 0.9 * Math.abs(this.rnd());
                }
                // pressure pulses, one after another down each bank
                let a = 0, b = 0, breathe = 0;
                const w = p.w * (1 - 0.25 * load);
                for (let k = 0; k < this.n; k++) {
                    const g = this.age[k];
                    if (g > 0.75) continue;
                    this.age[k] = g + dp;
                    const x = g / w;
                    if (x < 9) {
                        const e = x * Math.exp(1 - x) * this.amp[k];
                        if (p.bank[k]) b += e; else a += e;
                    }
                    if (g > 0.25 && g < 0.5) breathe += Math.sin((g - 0.25) * 12.566);
                }
                const nz = this.rnd(), jet = a + b;
                // gas rushing out is noisy, and more so when it is worked hard
                const rasp = nz * jet * p.rasp * (0.12 + 0.5 * load * hiR);
                let crack = 0;
                if (this.pop > 0.002) { crack = (nz * 0.8 + 0.5) * this.pop; this.pop *= popFade; }
                const pipe = this.pipes[0].run(a + rasp + crack) + this.pipes[1].run(b + crack * 0.6) * p.bal;
                let y = pipe * 0.42;
                for (let f = 0; f < this.form.length; f++) { this.form[f].run(pipe); y += this.form[f].bp * p.form[f][2]; }
                this.tone.run(y);
                y = this.tone.lo;
                this.air.run(breathe * (0.5 + 0.35 * nz));
                y += this.air.bp * p.intake[1] * load * load * 0.8;
                this.hiss.run(nz);
                y += this.hiss.bp * (0.012 + 0.05 * load * rn); // air, valves, belts
                if (p.whine) { this.wp += dp * 21; this.wp -= Math.floor(this.wp); y += Math.sin(this.wp * 6.28318) * p.whine * (0.4 + load) * rn; }
                const o = y - this.dcX + 0.996 * this.dcY;
                this.dcX = y; this.dcY = o;
                let s = Math.tanh(o * p.drive * (0.75 + 0.35 * load)) * p.gain;
                if (t.far > 0.02) { this.dist.run(s); s = this.dist.lo; }
                s *= this.vol;
                L[i] += s * Math.sqrt(0.5 - 0.5 * this.pan) * 1.414;
                R[i] += s * Math.sqrt(0.5 + 0.5 * this.pan) * 1.414;
            }
        }
    };
}

// ── Hooking it up ──────────────────────────────────────────────────────
const ENGINE_SPEC = { // idle, redline and how eagerly the revs move
    compact: { idle: 1000, red: 7400, up: 9, gears: [0.24, 0.4, 0.58, 0.79, 1.1] },
    muscle: { idle: 780, red: 6200, up: 7, gears: [0.29, 0.5, 0.77, 1.12] },
    formula: { idle: 2600, red: 12200, up: 16, gears: [0.24, 0.37, 0.51, 0.66, 0.84, 1.08] },
    twin: { idle: 1050, red: 6800, up: 10, gears: [0.32, 0.6, 1.12] },
    six: { idle: 900, red: 7200, up: 9, gears: [0.24, 0.4, 0.58, 0.79, 1.1] },
};
const engineKind = (t) => ENGINE_SPEC[t.shape] ? t.shape : { 2: "twin", 4: "compact", 6: "six", 8: "muscle" }[t.cylinders] || "compact";
const ENGINE_VOICES = 5; // the player and the four nearest rivals
const newDrive = () => ({ gear: 0, rpm: 0, cut: 0, blip: 0, kind: "", red: 7000, load: 0, vol: 0, pan: 0, far: 0 });
const drives = Array.from({ length: ENGINE_VOICES }, newDrive);

function initEngines() {
    const ctx = audio.ctx, sr = ctx.sampleRate;
    const bus = ctx.createGain();
    bus.gain.value = _tuneAudio.masterVolume;
    const warmth = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
    low.type = "highpass"; low.frequency.value = 32;
    warmth.type = "lowshelf"; warmth.frequency.value = 110;
    presence.type = "peaking"; presence.frequency.value = 2400; presence.Q.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.006; comp.release.value = 0.16;
    // a touch of open air: short scattered echoes off barriers and trees
    const ir = ctx.createBuffer(2, Math.round(sr * 0.7), sr);
    for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let z = 0;
        for (let i = Math.round(sr * 0.018); i < d.length; i++) {
            const t = i / sr;
            z += ((Math.random() * 2 - 1) - z) * (0.5 * Math.exp(-t * 4) + 0.06);
            d[i] = z * Math.exp(-t * 8);
        }
    }
    const echo = ctx.createConvolver(), wet = ctx.createGain();
    echo.buffer = ir;
    wet.gain.value = 0.22;
    low.connect(warmth); warmth.connect(presence); presence.connect(comp); comp.connect(bus);
    presence.connect(echo); echo.connect(wet); wet.connect(bus);
    // Closed whenever the engines are off. The sound card does the fading, so
    // it works even while the page is too busy (loading a track) to make sound.
    const gate = ctx.createGain();
    gate.gain.value = 0;
    bus.connect(gate); gate.connect(audio.masterBus);
    audio.engineNodes = { gate, bus, warmth, presence, send: null };

    const fallback = () => {
        const Voice = engineDSP(), voices = drives.map(() => new Voice(sr));
        const sp = ctx.createScriptProcessor(1024, 0, 2);
        sp.onaudioprocess = (e) => {
            const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1);
            L.fill(0); R.fill(0);
            for (let o = 0; o < L.length; o += 128) for (const v of voices) v.render(L.subarray(o, o + 128), R.subarray(o, o + 128), 128);
        };
        sp.connect(low);
        audio.engineNodes.node = sp;
        audio.engineNodes.send = (list) => list.forEach((d, i) => { voices[i].setKind(d.kind); Object.assign(voices[i].t, d); });
    };
    if (!ctx.audioWorklet) return fallback();
    const code = `const Voice = (${engineDSP.toString()})();
registerProcessor("engines", class extends AudioWorkletProcessor {
    constructor() {
        super();
        this.v = Array.from({ length: ${ENGINE_VOICES} }, () => new Voice(sampleRate));
        this.port.onmessage = (e) => e.data.forEach((d, i) => { this.v[i].setKind(d.kind); Object.assign(this.v[i].t, d); });
    }
    process(_, [out]) {
        for (const v of this.v) v.render(out[0], out[1], out[0].length);
        return true;
    }
});`;
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    ctx.audioWorklet.addModule(url).then(() => {
        const node = new AudioWorkletNode(ctx, "engines", { numberOfInputs: 0, outputChannelCount: [2] });
        node.connect(low);
        audio.engineNodes.node = node;
        audio.engineNodes.send = (list) => node.port.postMessage(list);
    }).catch(fallback).finally(() => URL.revokeObjectURL(url));
}

function sendEngines(open = 1) {
    const E = audio.engineNodes;
    if (!E) return;
    if (E.open !== open) E.gate.gain.setTargetAtTime((E.open = open), audio.ctx.currentTime, 0.012);
    if (!E.send) return;
    E.bus.gain.value = _tuneAudio.masterVolume;
    E.presence.gain.value = _tuneAudio.presenceGain;
    E.warmth.gain.value = _tuneAudio.warmthGain;
    E.send(drives.map(({ kind, rpm, red, load, vol, pan, far }) => ({ kind: kind || "compact", rpm, red, load, vol, pan, far })));
}
function muteEngines() {
    for (const d of drives) d.vol = d.load = 0;
    sendEngines(0);
}

// Gearbox and clutch: turns how a car is moving into revs and throttle
function runDrive(d, kind, s, gas, slip, air, dt) {
    const E = ENGINE_SPEC[kind], g = E.gears;
    if (d.kind !== kind) { Object.assign(d, newDrive(), { kind, red: E.red, rpm: E.idle }); }
    if (!air && d.cut <= 0) {
        if (d.gear < g.length - 1 && s > g[d.gear] * 0.94) { d.gear++; d.cut = 0.085; }
        else if (d.gear > 0 && s < g[d.gear - 1] * 0.7) { d.gear--; d.blip = 0.13; }
    }
    d.cut -= dt;
    d.blip -= dt;
    let want = E.red * (s / g[d.gear]);
    want += E.red * clamp(slip * 0.016, 0, 0.13) * gas; // tyres spinning up
    if (d.gear === 0) want = Math.max(want, E.idle + (E.red * 0.46 - E.idle) * gas); // clutch slipping off the line
    if (air) want = E.idle + (E.red - E.idle) * (0.3 + 0.7 * gas);
    if (want > E.red) want = E.red * (0.965 + Math.random() * 0.035); // bouncing off the limiter
    want = Math.max(want, E.idle);
    d.rpm += (want - d.rpm) * (1 - Math.exp(-dt * E.up * (want < d.rpm ? 1.6 : 2)));
    d.load = d.cut > 0 ? 0.2 : d.blip > 0 ? 0.65 : gas;
}

// In the showroom each car introduces itself with a couple of blips
const intro = { key: "", t: 9 };
function showroomEngine(dt) {
    const t = CAR_TYPES[ui.carSelIdx], kind = engineKind(t), E = ENGINE_SPEC[kind], P = drives[0];
    if (intro.key !== t.name) Object.assign(intro, { key: t.name, t: -0.12 });
    intro.t += dt;
    for (const d of drives) d.vol = d.load = 0;
    if (intro.t > 0 && intro.t < 3.2) {
        const gas = between(intro.t, 0.35, 0.6) || between(intro.t, 1.0, 1.5);
        if (P.kind !== kind) Object.assign(P, newDrive(), { kind, red: E.red, rpm: E.idle });
        P.rpm += ((gas ? E.red * 0.85 : E.idle) - P.rpm) * (1 - Math.exp(-dt * (gas ? 6 : 3.2)));
        P.load = gas ? 1 : 0;
        P.vol = 0.7 * clamp((3.2 - intro.t) / 1.1, 0, 1);
    }
    sendEngines();
}

function driveEngines(dt) {
    intro.key = "";
    const racing = gameState === STATE.RACING, wait = racing && isCountingDown();
    const m = cam.matrixWorld.elements;
    const hear = (d, o, reach, level) => {
        const dx = o.col - m[12], dz = o.row - m[14], ref = racing ? car : demoFocus() || o;
        const near = Math.hypot(o.col - ref.col, o.row - ref.row), side = dx * m[0] + dz * m[2];
        const f = clamp(near / reach, 0, 1);
        d.far = f;
        d.vol = level * Math.pow(1 - f, 1.7);
        d.pan = clamp(side / (Math.hypot(dx, dz) + 4), -0.8, 0.8);
        // doppler as it goes past the player
        const rv = near > 0.5 ? ((o.vx - ref.vx) * (o.col - ref.col) + (o.vy - ref.vy) * (o.row - ref.row)) / near : 0;
        d.send = 1 - clamp((rv * 1.5) / 343, -0.15, 0.15);
    };
    const P = drives[0];
    if (racing) {
        const kind = engineKind(CAR_TYPES[ui.carSelIdx]), gas = car.throttle || 0;
        const lift = car.handbrake && car.speed > 4 ? 0.35 : 1;
        if (wait) {
            // on the grid the revs are free: blip it all you like
            if (P.kind !== kind) runDrive(P, kind, 0, 0, 0, false, dt);
            const E = ENGINE_SPEC[kind], want = gas ? E.red * (0.72 + 0.03 * Math.sin(performance.now() * 0.02)) : E.idle;
            P.gear = 0;
            P.rpm += (want - P.rpm) * (1 - Math.exp(-dt * (gas ? 7 : 4)));
            P.load = gas;
        } else runDrive(P, kind, Math.abs(car.speed) / car.maxSpeed, gas * lift, car.slip || 0, airClearance(car) > 0.4, dt);
        P.vol = car.wreck > 0 || dry(car) || towed(car) ? 0 : 1; // blown up or out of fuel: silence
        P.pan = P.far = 0;
    } else P.vol = P.load = 0;
    // everyone's engine runs on, but only the nearest get a voice; they keep it while they are
    const ref = racing ? car : demoFocus(), away = (o) => (ref ? Math.hypot(o.col - ref.col, o.row - ref.row) : 0);
    const loud = [...aiCars].sort((a, b) => away(a) - away(b)).slice(0, ENGINE_VOICES - 1), free = [];
    for (let i = 1; i < ENGINE_VOICES; i++) if (!loud.includes(drives[i].of)) free.push(drives[i]);
    for (const o of loud) if (!drives.some((d) => d.of === o)) free.pop().of = o;
    for (const d of free) d.of = null;
    for (const ai of aiCars) {
        const base = (ai.drive ||= newDrive()), d = drives.find((q) => q.of === ai);
        runDrive(base, engineKind(ai), wait ? 0 : ai.speed / ai.maxSpeed, wait ? 0.12 : ai.throttle || 0, ai.slip || 0, airClearance(ai) > 0.4, dt);
        if (!d) continue;
        d.kind = base.kind; d.red = base.red; d.load = base.load;
        hear(d, ai, 34, racing ? 0.6 : 0.5);
        if (ai.wreck > 0) d.vol = 0;
        d.rpm = base.rpm * d.send;
    }
    for (const d of free) if (!d.of) d.vol = d.load = 0;
    sendEngines();
}
