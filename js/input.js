"use strict";
// ── Input Handling ─────────────────────────────────────────────────────
const keys = new Set();
const keyName = (k) => (k.length === 1 ? k.toLowerCase() : k);

// Debug overlays and tuning panel (Z/X/C during a race)
const debug = {
    showFPS: false,
    showTuning: false,
    showCheckpoints: false,
    tuningSelected: 0,
};
const fpsHistory = [];
const FPS_HISTORY_MAX = 120;

// Tuning panel: editable game constants
const tuningParams = [
    {
        label: "Max Speed",
        get: () => car.maxSpeed,
        set: (v) => (car.maxSpeed = v),
        min: 5,
        max: 60,
        step: 1,
    },
    {
        label: "Acceleration",
        get: () => car.accel,
        set: (v) => (car.accel = v),
        min: 5,
        max: 50,
        step: 1,
    },
    {
        label: "Brake",
        get: () => car.brake,
        set: (v) => (car.brake = v),
        min: 5,
        max: 60,
        step: 1,
    },
    {
        label: "Friction",
        get: () => car.friction,
        set: (v) => (car.friction = v),
        min: 1,
        max: 20,
        step: 1,
    },
    {
        label: "Turn Speed",
        get: () => car.turnSpeed,
        set: (v) => (car.turnSpeed = v),
        min: 0.5,
        max: 5,
        step: 0.1,
    },
    {
        label: "Gravity",
        get: () => car.gravity,
        set: (v) => (car.gravity = v),
        min: 5,
        max: 80,
        step: 1,
    },
    {
        label: "Bounce Push",
        get: () => _tuneBounce.push,
        set: (v) => (_tuneBounce.push = v),
        min: 0.2,
        max: 3,
        step: 0.1,
    },
    {
        label: "Bounce Speed %",
        get: () => _tuneBounce.speedMul,
        set: (v) => (_tuneBounce.speedMul = v),
        min: 0.1,
        max: 0.8,
        step: 0.05,
    },
    {
        label: "Bounce Angle",
        get: () => _tuneBounce.angleMul,
        set: (v) => (_tuneBounce.angleMul = v),
        min: 0.1,
        max: 0.8,
        step: 0.05,
    },
    {
        label: "Bounce Cooldown",
        get: () => _tuneBounce.cooldown,
        set: (v) => (_tuneBounce.cooldown = v),
        min: 0.1,
        max: 2,
        step: 0.1,
    },
    {
        label: "Off-track Drag",
        get: () => _tuneBounce.offDrag,
        set: (v) => (_tuneBounce.offDrag = v),
        min: 1,
        max: 10,
        step: 0.5,
    },
    {
        label: "--- AUDIO ---",
        get: () => 0,
        set: () => {},
        min: 0,
        max: 1,
        step: 1,
    },
    {
        label: "Volume",
        get: () => _tuneAudio.masterVolume,
        set: (v) => (_tuneAudio.masterVolume = v),
        min: 0.1,
        max: 2.0,
        step: 0.05,
    },
    {
        label: "Presence",
        get: () => _tuneAudio.presenceGain,
        set: (v) => (_tuneAudio.presenceGain = v),
        min: 0,
        max: 12,
        step: 0.5,
    },
    {
        label: "Warmth",
        get: () => _tuneAudio.warmthGain,
        set: (v) => (_tuneAudio.warmthGain = v),
        min: 0,
        max: 12,
        step: 0.5,
    },
];

const _tuneBounce = {
    push: 0.8,
    speedMul: 0.3,
    angleMul: 10.4,
    cooldown: 0.8,
    offDrag: 3,
};
const _tuneAudio = {
    masterVolume: 0.25,
    presenceGain: 1.5,
    warmthGain: 3,
};

window.addEventListener("keydown", (e) => {
    if (gameState === STATE.EDIT) return editorKey(e);
    keys.add(keyName(e.key));
    // Prevent page scroll
    if (
        [
            "ArrowUp",
            "ArrowDown",
            "ArrowLeft",
            "ArrowRight",
            " ",
        ].includes(e.key)
    )
        e.preventDefault();

    // by position: either shift fires, and number keys still work while it's held
    const num = /^Digit(\d)$/.exec(e.code);
    const k = e.key === "Shift" || e.code.startsWith("Shift") ? "Shift" : num ? num[1] : e.key;
    if (e.repeat && !k.startsWith("Arrow")) return;
    if (k === "m" || k === "M") {
        toggleSound();
        return;
    }
    if (k === "v" || k === "V") {
        cycleCamera();
        return;
    }

    uiKey(k);
});

// Single state dispatcher for UI keys. Keyboard events land
// here directly; the gamepad handler synthesizes key names
// (arrows/Enter/Escape) and routes them through here too, so
// per-state behavior only exists once.
function uiKey(k) {
    switch (gameState) {
        case STATE.TITLE:
            if (k === "Enter" || k === " ") {
                sfxMenuSelect();
                openPage("main")();
                gameState = STATE.MENU;
            }
            break;
        case STATE.MENU:
            menuKey(k);
            break;
        case STATE.CARSEL:
            carSelKey(k);
            break;
        case STATE.TRACKSEL:
            trackSelKey(k);
            break;
        case STATE.CUPSEL:
            cupSelKey(k);
            break;
        case STATE.HOWTO:
            if (k === "Enter" || k === "Escape" || k === " ") {
                sfxMenuMove();
                gameState = STATE.MENU;
            }
            break;
        case STATE.STANDINGS:
            if (k === "Enter" || k === " ") standingsContinue();
            break;
        case STATE.CHAMPION:
            if (k === "Enter" || k === "Escape" || k === " ")
                enterTitle();
            break;
        case STATE.RACING:
            raceKey(k);
            break;
        case STATE.PAUSED:
            pauseKey(k);
            break;
    }
}

function raceKey(k) {
    if (race.finished) {
        // still firing as the flag falls shouldn't skip the results
        if (car.ammo && performance.now() - race.finishedAt < 1200) return;
        if (k === "Enter" || k === " ") {
            sfxMenuSelect();
            resultsContinue();
            return;
        }
        if ((k === "r" || k === "R") && raceMode !== "champ") {
            sfxMenuSelect();
            startLevel(currentLevel);
            return;
        }
    }
    if ((k === "Escape" || k === "p" || k === "P") && !race.finished) {
        enterPause();
        sfxMenuMove();
        return;
    }
    if ((k === "r" || k === "R") && !race.finished) {
        startLevel(currentLevel);
        return;
    }
    if (k === "Shift" || k === "f" || k === "F" || k === "Enter") fireWeapon(car);
    if (k === "e" || k === "E") cycleWeapon(1);
    if (k === "q" || k === "Q") cycleWeapon(-1);
    if (k >= "1" && k <= String(WEAPONS.length)) cycleWeapon(0, k - 1);
    if (k === "z" || k === "Z") debug.showFPS = !debug.showFPS;
    if (k === "x" || k === "X") debug.showTuning = !debug.showTuning;
    if (k === "c" || k === "C") debug.showCheckpoints = !debug.showCheckpoints;
    // Tuning panel controls (I/K = up/down, J/L = adjust)
    if (debug.showTuning) {
        if (k === "i" || k === "I") {
            debug.tuningSelected =
                (debug.tuningSelected - 1 + tuningParams.length) %
                tuningParams.length;
            return;
        }
        if (k === "k" || k === "K") {
            debug.tuningSelected =
                (debug.tuningSelected + 1) % tuningParams.length;
            return;
        }
        if (k === "j" || k === "J" || k === "l" || k === "L") {
            const p = tuningParams[debug.tuningSelected];
            const dir = k === "l" || k === "L" ? 1 : -1;
            p.set(
                Math.round(
                    Math.max(
                        p.min,
                        Math.min(p.max, p.get() + p.step * dir),
                    ) * 100,
                ) / 100,
            );
            return;
        }
    }
}

function pauseKey(k) {
    if (k === "Escape" || k === "p" || k === "P") {
        resumePause();
        sfxMenuMove();
        return;
    }
    if (k === "ArrowUp" || k === "w" || k === "W") {
        ui.pauseIdx = (ui.pauseIdx + 2) % 3;
        sfxMenuMove();
    }
    if (k === "ArrowDown" || k === "s" || k === "S") {
        ui.pauseIdx = (ui.pauseIdx + 1) % 3;
        sfxMenuMove();
    }
    if (k === "Enter" || k === " ") {
        sfxMenuSelect();
        if (ui.pauseIdx === 0) resumePause();
        else if (ui.pauseIdx === 1)
            startLevel(currentLevel);
        else if (raceMode === "test") openEditor();
        else enterTitle();
    }
}

window.addEventListener("keyup", (e) => keys.delete(keyName(e.key)));

// ── Gamepad ───────────────────────────────────────────────────────────
const gamepadState = {
    steer: 0,
    accel: 0,
    brake: 0,
    handbrake: false,
    connected: false,
};

function pollGamepad() {
    const gamepads = navigator.getGamepads();
    let gp = null;
    for (let i = 0; i < gamepads.length; i++) {
        if (gamepads[i]) {
            gp = gamepads[i];
            break;
        }
    }
    if (!gp) {
        gamepadState.connected = false;
        return;
    }
    gamepadState.connected = true;

    gamepadState.gp = gp; // store ref for rumble

    // Left analog stick X axis for steering (axis 0 on standard gamepad)
    const deadzone = 0.15;
    let steer = gp.axes[0] || 0;
    if (Math.abs(steer) < deadzone) steer = 0;
    else
        steer =
            (steer - Math.sign(steer) * deadzone) / (1 - deadzone);
    gamepadState.steer = Math.sign(steer) * Math.pow(Math.abs(steer), 1.4);
    gamepadState.handbrake = !!(gp.buttons[0] && gp.buttons[0].pressed) || !!(gp.buttons[5] && gp.buttons[5].pressed);

    // Right trigger (axis 5 or button 7) for acceleration
    // Left trigger (axis 4 or button 6) for braking
    // Triggers: axes go from -1 (released) to 1 (pressed) on some, or buttons 6/7 have .value 0-1
    if (gp.buttons[7]) {
        gamepadState.accel = gp.buttons[7].value;
    } else {
        const rt = gp.axes[5];
        gamepadState.accel = rt !== undefined ? (rt + 1) / 2 : 0;
    }
    if (gp.buttons[6]) {
        gamepadState.brake = gp.buttons[6].value;
    } else {
        const lt = gp.axes[4];
        gamepadState.brake = lt !== undefined ? (lt + 1) / 2 : 0;
    }
}

let rumbleTimeout = 0;
function triggerRumble(strongMag, weakMag, duration) {
    if (!gamepadState.connected || !gamepadState.gp) return;
    const gp = gamepadState.gp;
    if (gp.vibrationActuator) {
        gp.vibrationActuator
            .playEffect("dual-rumble", {
                startDelay: 0,
                duration: duration,
                weakMagnitude: Math.min(1, weakMag),
                strongMagnitude: Math.min(1, strongMag),
            })
            .catch(() => {});
    }
}

function updateRumble(dt) {
    if (!gamepadState.connected) return;
    const speed = Math.abs(car.speed);
    if (speed < 1) return;

    const rd = roadDist(car.col, car.row, car);
    const onTrack = onTarmac(car.col, car.row, car);
    const onCurb = rd > halfW && rd < halfW + 0.9 && roadInfo(car.col, car.row, car).kerb > 0.5;

    // Terrain roughness: sample height changes for bumps
    const hHere = getTerrainHeight(car.col, car.row, car);
    const hAhead = getTerrainHeight(
        car.col + Math.cos(car.angle) * 0.3,
        car.row + Math.sin(car.angle) * 0.3,
        car,
    );
    const bump = Math.abs(hAhead - hHere);
    const speedFactor = speed / car.maxSpeed;

    rumbleTimeout -= dt;
    if (rumbleTimeout > 0) return;

    if (onCurb) {
        // Curb rumble: rhythmic
        triggerRumble(0.25 * speedFactor, 0.35 * speedFactor, 60);
        rumbleTimeout = 0.1;
    } else if (!onTrack && car.airHeight <= 0) {
        // Off-track: light rough terrain rumble
        const rough = Math.min(1, bump * 2 + 0.1) * speedFactor;
        triggerRumble(rough * 0.15, rough * 0.25, 80);
        rumbleTimeout = 0.08;
    } else if (bump > 0.3 && car.airHeight <= 0) {
        // On-track bump
        triggerRumble(
            bump * 0.1 * speedFactor,
            bump * 0.2 * speedFactor,
            50,
        );
        rumbleTimeout = 0.12;
    } else if (car.airHeight > 0 && car.vertVel < -2) {
        // Landing impact
        triggerRumble(0.4, 0.5, 120);
        rumbleTimeout = 0.2;
    }
}

window.addEventListener("gamepadconnected", (e) => {
    gamepadState.connected = true;
});
window.addEventListener("gamepaddisconnected", () => {
    gamepadState.connected = false;
});

// Gamepad menu navigation: edge-detect dpad/stick/buttons and
// feed them through the same handlers as the keyboard.
const padPrev = {};
function padEdge(id, pressed) {
    const was = padPrev[id] || false;
    padPrev[id] = pressed;
    return pressed && !was;
}

function handleMenuGamepad() {
    const gamepads = navigator.getGamepads
        ? navigator.getGamepads()
        : [];
    let gp = null;
    for (let i = 0; i < gamepads.length; i++) {
        if (gamepads[i]) {
            gp = gamepads[i];
            break;
        }
    }
    if (!gp) return;
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    const btn = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const synth = [];
    if (padEdge("up", btn(12) || ay < -0.6)) synth.push("ArrowUp");
    if (padEdge("down", btn(13) || ay > 0.6))
        synth.push("ArrowDown");
    if (padEdge("left", btn(14) || ax < -0.6))
        synth.push("ArrowLeft");
    if (padEdge("right", btn(15) || ax > 0.6))
        synth.push("ArrowRight");
    const inRace = gameState === STATE.RACING && !race.finished;
    if (padEdge("a", btn(0)) && !inRace) synth.push("Enter");
    if (padEdge("start", btn(9))) synth.push(inRace ? "Escape" : "Enter");
    if (padEdge("b", btn(1))) synth.push("Escape");
    if (padEdge("y", btn(3)) && gameState === STATE.RACING) cycleCamera();
    if (padEdge("x", btn(2)) && inRace) fireWeapon(car);
    if (padEdge("lb", btn(4)) && inRace) cycleWeapon(1);
    for (const k of synth) uiKey(k);
}
