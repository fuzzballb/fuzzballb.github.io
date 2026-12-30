"use strict";
// ── Constants ──────────────────────────────────────────────────────────
const MAP_SIZE = 200;
const MAX_ELEVATION = 12;
const WATER_LEVEL = 3;
const WATER_H = 0.3; // heightMap value where water starts
const HS = 0.41; // world units per elevation unit (matches the old iso projection)
const PACE = 1.2; // the whole race runs this much faster, so cars, jumps, shots and train stay in tune
const KMH = 5.4 * PACE; // 1 tile ~ 1.5 m, so tiles/s -> km/h
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};
const angDiff = (a) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
};

// ── Game States ────────────────────────────────────────────────────────
const STATE = {
    LOADING: 0,
    TITLE: 1,
    MENU: 2,
    CARSEL: 3,
    TRACKSEL: 4,
    HOWTO: 5,
    RACING: 6,
    PAUSED: 7,
    STANDINGS: 8,
    CHAMPION: 9,
    EDIT: 10,
    CUPSEL: 11,
};
let gameState = STATE.LOADING;
let raceMode = "quick"; // 'quick' | 'champ' | 'trial' | 'test' | 'random' (random picks a track at car-select confirm)
const trial = () => raceMode === "trial"; // alone with a ghost: no rivals, weapons, caravans or trains
// Menu/carousel selection per screen
const ui = {
    menuPage: "main",
    menuIdx: 0,
    carSelIdx: 0,
    trackSelIdx: 0,
    cupIdx: 0,
    pauseIdx: 0,
};
const champ = { cup: 0, raceIdx: 0, points: {}, lastRacePts: {} };
const CHAMP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

function loadPref(key, fallback) {
    try {
        const v = localStorage.getItem("skidders_" + key);
        return v === null ? fallback : v;
    } catch (e) {
        return fallback;
    }
}
function savePref(key, val) {
    try {
        localStorage.setItem("skidders_" + key, val);
    } catch (e) {}
}

// ── Levels ─────────────────────────────────────────────────────────────
// Each level is a curated seed + theme. amp/lift reshape the height
// map (lift low = more water, amp high = mountains). gripMul lets
// loose-surface tracks slide more.
// pts: the road, starting on the finish line. Where it crosses itself the
// later leg goes over on a bridge. hills: [how far round, height] keys.
// rail: a north-south railway at x; the road jumps it at crossing number
// `jump` and bridges it everywhere else. pit: where the pit lane begins,
// from the start line. pitPts: the road moved over to make room for it. ramp: a plain jump, how far round.
const LEVELS = [
    {
        name: "MEADOW LOOP",
        desc: "Bridges, bends and rolling fields",
        seed: 1976,
        laps: 3,
        pit: -10,
        pts: [[70, 172], [110, 173], [150, 168], [177, 145], [172, 112], [145, 101], [105, 100], [66, 103], [34, 92], [24, 62], [44, 34], [76, 30], [100, 38], [126, 28], [150, 38], [146, 62], [124, 78], [112, 100], [106, 124], [84, 138], [52, 134], [28, 144], [36, 168]],
        hills: [[0, 7], [0.14, 10], [0.27, 6], [0.4, 13], [0.55, 21], [0.66, 19], [0.8, 11], [0.92, 7]],
        trackWidth: 7,
        amp: 0.5,
        lift: 0.2,
        aiSpeed: 13,
        gripMul: 1.0,
        stars: 1,
    },
    {
        name: "SANDY SHORES",
        desc: "Flat out by the sea, over the train",
        seed: 8311,
        laps: 3,
        pit: -26,
        pts: [[152, 172], [120, 173], [92, 173], [58, 172], [32, 158], [34, 132], [58, 118], [66, 96], [54, 76], [64, 56], [92, 55], [120, 52], [142, 32], [170, 30], [183, 52], [168, 74], [138, 80], [124, 98], [140, 116], [168, 116], [184, 136], [178, 164]],
        hills: [[0, 10], [0.17, 10], [0.32, 6], [0.44, 15], [0.52, 19], [0.65, 24], [0.8, 14], [0.92, 9]],
        rail: { x: 90, jump: 0 },
        trackWidth: 6,
        amp: 0.45,
        lift: 0.02,
        aiSpeed: 14,
        gripMul: 0.95,
        stars: 1,
    },
    {
        name: "CANYON CROSS",
        desc: "Leap the freight train, dive under the bridge",
        seed: 4242,
        laps: 3,
        pit: -14,
        pts: [[45, 170], [78, 168], [100, 150], [104, 124], [104, 98], [104, 66], [114, 40], [138, 31], [166, 32], [182, 54], [172, 80], [180, 108], [184, 140], [166, 166], [138, 160], [130, 134], [128, 110], [104, 96], [74, 94], [62, 70], [72, 44], [50, 24], [24, 40], [26, 72], [36, 100], [24, 126], [20, 154]],
        hills: [[0, 9], [0.12, 12], [0.22, 17], [0.33, 21], [0.45, 30], [0.58, 20], [0.68, 9], [0.8, 18], [0.92, 12]],
        rail: { x: 148, jump: 0 },
        trackWidth: 6,
        amp: 0.62,
        lift: 0.3,
        aiSpeed: 15,
        gripMul: 0.88,
        stars: 2,
    },
    {
        name: "ALPINE RUSH",
        desc: "Switchbacks to the summit, then hold on",
        seed: 7007,
        laps: 3,
        pit: -8,
        pts: [[52, 174], [100, 175], [150, 174], [177, 161], [150, 147], [112, 146], [88, 132], [112, 118], [150, 119], [178, 106], [182, 78], [170, 56], [130, 58], [90, 58], [56, 58], [40, 75], [54, 94], [80, 94], [93, 74], [94, 44], [80, 22], [48, 20], [22, 34], [18, 68], [24, 104], [44, 126], [26, 150], [28, 168]],
        hills: [[0, 7], [0.16, 9], [0.26, 17], [0.37, 26], [0.48, 36], [0.58, 32], [0.7, 42], [0.8, 30], [0.92, 13]],
        trackWidth: 6,
        amp: 0.85,
        lift: 0.32,
        aiSpeed: 15,
        gripMul: 0.92,
        stars: 2,
    },
    {
        name: "TWISTY PINES",
        desc: "Narrow, twisting, never flat",
        seed: 5150,
        laps: 3,
        pit: -20,
        pitPts: [[66, 175], [108, 175], [132, 167], [156, 180], [183, 166], [168, 143], [183, 120], [160, 104], [140, 120], [122, 140], [94, 150], [74, 138], [86, 122], [112, 112], [120, 90], [146, 76], [174, 74], [182, 48], [162, 26], [138, 36], [118, 52], [86, 52], [54, 54], [38, 72], [54, 92], [76, 82], [80, 52], [74, 26], [46, 18], [22, 34], [19, 66], [22, 100], [44, 118], [30, 142], [27, 164]],
        pts: [[66, 180], [108, 180], [132, 168], [156, 180], [183, 166], [168, 143], [183, 120], [160, 104], [140, 120], [122, 142], [94, 154], [74, 140], [86, 122], [112, 112], [120, 90], [146, 76], [174, 74], [182, 48], [162, 26], [138, 36], [118, 52], [86, 52], [54, 54], [38, 72], [54, 92], [76, 82], [80, 52], [74, 26], [46, 18], [22, 34], [19, 66], [22, 100], [44, 118], [30, 142], [26, 166]],
        hills: [[0, 7], [0.1, 13], [0.2, 9], [0.3, 17], [0.42, 12], [0.55, 24], [0.66, 17], [0.76, 28], [0.88, 14]],
        ramp: 0.02,
        trackWidth: 5,
        amp: 0.55,
        lift: 0.25,
        aiSpeed: 16,
        gripMul: 1.0,
        stars: 3,
    },
    {
        name: "GRAND GAUNTLET",
        desc: "Bridge, train, summit, survive",
        seed: 9099,
        laps: 3,
        pit: -18,
        pitPts: [[50, 175], [86, 175], [122, 175], [160, 175], [184, 157], [168, 138], [146, 124], [158, 102], [182, 86], [180, 58], [156, 46], [122, 48], [88, 48], [56, 50], [40, 70], [56, 92], [78, 82], [83, 48], [76, 24], [48, 17], [23, 34], [19, 72], [22, 106], [46, 122], [76, 116], [97, 130], [86, 149], [54, 144], [24, 149], [26, 170]],
        pts: [[50, 178], [86, 178], [122, 178], [160, 177], [184, 158], [168, 138], [146, 124], [158, 102], [182, 86], [180, 58], [156, 46], [122, 48], [88, 48], [56, 50], [40, 70], [56, 92], [78, 82], [83, 48], [76, 24], [48, 17], [23, 34], [19, 72], [22, 106], [46, 122], [76, 116], [97, 130], [86, 150], [54, 146], [24, 152], [26, 172]],
        hills: [[0, 10], [0.14, 10], [0.25, 20], [0.36, 30], [0.48, 24], [0.6, 36], [0.72, 20], [0.82, 26], [0.92, 12]],
        rail: { x: 122, jump: 0 },
        trackWidth: 5,
        amp: 0.7,
        lift: 0.28,
        aiSpeed: 17,
        gripMul: 0.9,
        stars: 3,
    },
];

// ── Looks ──────────────────────────────────────────────────────────────
// Light, land and planting per track. Colours are linear-ish RGB 0..1.
// Ground layers: 0 grass 1 dirt 2 rock 3 sand 4 snow 5 forest floor
const LOOKS = {
    1976: { // bright summer morning
        sunEl: 38, sun: [1.0, 0.93, 0.8], sunI: 4.4, zenith: [0.1, 0.25, 0.62], horizon: [0.62, 0.76, 0.92], cloud: 0.46, fog: 0.0021,
        base: 0, alt: 0, steep: 1, shore: 3, tint: [0.95, 1.0, 0.75], altTint: [1.25, 1.12, 0.62], rockTint: [1, 0.95, 0.88],
        mountains: { h: 38, base: 6 }, snowLine: 999, water: [0.03, 0.1, 0.11],
        trees: { oak: 1, birch: 0.35 }, treeDensity: 0.45, forest: 0.55, bushes: 0.5, rocks: 0.08,
        grass: 1, grassH: 0.42, grassCol: [0.12, 0.19, 0.045], grassTip: [0.4, 0.45, 0.16], flowers: 0.06, dust: [140, 120, 88], kerb: [0.62, 0.03, 0.03],
    },
    8311: { // seaside noon
        sunEl: 52, sun: [1.0, 0.95, 0.86], sunI: 4.7, zenith: [0.05, 0.24, 0.62], horizon: [0.6, 0.82, 0.95], cloud: 0.3, fog: 0.0017, sea: true,
        base: 3, alt: 0, steep: 3, shore: 3, tint: [1.0, 0.97, 0.9], altTint: [1.1, 1.1, 0.72], rockTint: [1.1, 1.0, 0.85],
        mountains: { h: 30, base: 3 }, snowLine: 999, water: [0.0, 0.22, 0.26],
        trees: { palm: 1 }, treeDensity: 0.16, forest: 0.1, bushes: 0.4, rocks: 0.1,
        grass: 0.55, grassH: 0.5, grassCol: [0.2, 0.24, 0.07], grassTip: [0.62, 0.58, 0.28], flowers: 0, dust: [205, 182, 138], kerb: [0.02, 0.2, 0.5],
    },
    4242: { // red desert, late afternoon
        sunEl: 24, sun: [1.0, 0.78, 0.52], sunI: 4.8, zenith: [0.13, 0.27, 0.56], horizon: [0.92, 0.74, 0.56], cloud: 0.32, fog: 0.0016,
        base: 1, alt: 3, steep: 2, shore: 1, tint: [1.55, 0.83, 0.5], altTint: [1.15, 0.72, 0.46], rockTint: [1.6, 0.78, 0.48],
        mountains: { h: 120, base: 10, mesa: 34 }, snowLine: 999, water: [0.06, 0.1, 0.07],
        trees: { cactus: 1, dead: 0.25 }, treeDensity: 0.13, forest: 0, bushes: 0.35, rocks: 0.5,
        grass: 0.22, grassH: 0.34, grassCol: [0.3, 0.2, 0.07], grassTip: [0.68, 0.5, 0.24], flowers: 0, dust: [190, 124, 78], kerb: [0.62, 0.05, 0.02],
    },
    7007: { // high alps, crisp
        sunEl: 32, sun: [1.0, 0.95, 0.88], sunI: 4.6, zenith: [0.045, 0.16, 0.5], horizon: [0.62, 0.78, 0.96], cloud: 0.38, fog: 0.0019, crest: 5,
        base: 0, alt: 2, steep: 2, shore: 2, tint: [0.72, 0.84, 0.66], altTint: [0.9, 0.9, 0.88], rockTint: [0.95, 0.97, 1.02],
        mountains: { h: 210, base: 14 }, snowLine: 34, water: [0.02, 0.11, 0.13],
        trees: { spruce: 1 }, treeDensity: 0.42, forest: 0.7, bushes: 0.12, rocks: 0.4,
        grass: 0.75, grassH: 0.3, grassCol: [0.09, 0.17, 0.05], grassTip: [0.32, 0.4, 0.15], flowers: 0.03, dust: [165, 160, 152], kerb: [0.6, 0.03, 0.03],
    },
    5150: { // after the rain, mist in the pines
        sunEl: 21, sun: [1.0, 0.86, 0.68], sunI: 2.7, zenith: [0.3, 0.38, 0.47], horizon: [0.68, 0.72, 0.74], cloud: 0.8, fog: 0.0095, wet: 1,
        base: 5, alt: 0, steep: 5, shore: 1, tint: [0.8, 0.8, 0.72], altTint: [0.62, 0.78, 0.5], rockTint: [0.8, 0.85, 0.85],
        mountains: { h: 48, base: 8 }, snowLine: 999, water: [0.03, 0.06, 0.05],
        trees: { pine: 0.7, spruce: 0.6 }, treeDensity: 0.95, forest: 1, bushes: 0.4, rocks: 0.15,
        grass: 0.6, grassH: 0.4, grassCol: [0.05, 0.1, 0.03], grassTip: [0.2, 0.28, 0.1], flowers: 0, dust: [96, 84, 66], kerb: [0.6, 0.25, 0.02],
    },
    9099: { // sunset, headlights on
        sunEl: 7.5, sun: [1.0, 0.5, 0.24], sunI: 4.4, zenith: [0.1, 0.13, 0.33], horizon: [0.98, 0.52, 0.3], cloud: 0.55, fog: 0.0036, lights: true,
        base: 0, alt: 1, steep: 2, shore: 3, tint: [0.92, 0.88, 0.64], altTint: [1, 0.86, 0.66], rockTint: [1, 0.92, 0.85],
        mountains: { h: 78, base: 8 }, snowLine: 60, water: [0.04, 0.06, 0.09],
        trees: { oak: 0.6, pine: 0.6 }, treeDensity: 0.4, forest: 0.6, bushes: 0.4, rocks: 0.2,
        grass: 0.9, grassH: 0.42, grassCol: [0.12, 0.17, 0.045], grassTip: [0.46, 0.43, 0.17], flowers: 0.02, dust: [150, 128, 100], kerb: [0.62, 0.03, 0.03],
    },
};
for (const l of LEVELS) l.look = LOOKS[l.seed];
let currentLevel = LEVELS[0];

// ── Car Types ──────────────────────────────────────────────────────────
const CAR_TYPES = [
    {
        name: "ZIPPY",
        num: 7,
        desc: "The balanced little legend",
        shape: "compact",
        cylinders: 4,
        colors: {
            top: "#e03030",
            side: "#cc2828",
            dark: "#b02020",
            stroke: "#801818",
        },
        stats: {
            maxSpeed: 25,
            accel: 18,
            brake: 30,
            turnSpeed: 2.5,
            grip: 9,
        },
    },
    {
        name: "STING",
        num: 4,
        desc: "Slot-car grip, rocket pace",
        shape: "formula",
        cylinders: 6,
        colors: {
            top: "#f0d020",
            side: "#d0b018",
            dark: "#b09010",
            stroke: "#806808",
        },
        stats: {
            maxSpeed: 28,
            accel: 15,
            brake: 30,
            turnSpeed: 2.7,
            grip: 13,
        },
    },
    {
        name: "BRUISER",
        num: 8,
        desc: "V8 muscle, loves to slide",
        shape: "muscle",
        cylinders: 8,
        colors: {
            top: "#8030c0",
            side: "#6828a8",
            dark: "#582090",
            stroke: "#381460",
        },
        stats: {
            maxSpeed: 27,
            accel: 20,
            brake: 26,
            turnSpeed: 2.2,
            grip: 6,
        },
    },
    {
        name: "TRUFFLE",
        desc: "The fastest pig in racing",
        shape: "pig",
        cylinders: 2,
        colors: {
            top: "#f088a8",
            side: "#d87090",
            dark: "#c05878",
            stroke: "#904050",
        },
        stats: {
            maxSpeed: 22,
            accel: 24,
            brake: 34,
            turnSpeed: 3.0,
            grip: 14,
        },
    },
    {
        name: "RAZOR",
        desc: "Nineties supercar, straight off the Amiga",
        shape: "wedge",
        cylinders: 8,
        colors: {
            top: "#ec0f18",
            side: "#cc0d15",
            dark: "#a80b12",
            stroke: "#6c070c",
        },
        stats: {
            maxSpeed: 28,
            accel: 19,
            brake: 28,
            turnSpeed: 2.3,
            grip: 8,
        },
    },
    {
        name: "BUTTERCUP",
        desc: "Prime beef on monster tyres",
        shape: "cow",
        cylinders: 8,
        colors: {
            top: "#f5b70a",
            side: "#d69c06",
            dark: "#a87a04",
            stroke: "#6b4d02",
        },
        stats: {
            maxSpeed: 25,
            accel: 21,
            brake: 27,
            turnSpeed: 2.3,
            grip: 11,
        },
    },
    {
        name: "PATROL",
        num: 99,
        desc: "Police car, built for the chase",
        shape: "police",
        cylinders: 8,
        colors: {
            top: "#eef0f2",
            side: "#cfd3d8",
            dark: "#a4aab2",
            stroke: "#5c636c",
        },
        stats: {
            maxSpeed: 27,
            accel: 20,
            brake: 31,
            turnSpeed: 2.5,
            grip: 9,
        },
    },
    {
        name: "MEDIC",
        num: 12,
        desc: "Ambulance, always in a hurry",
        shape: "ambulance",
        cylinders: 6,
        colors: {
            top: "#e4dd14",
            side: "#c2bc10",
            dark: "#97920c",
            stroke: "#56530a",
        },
        stats: {
            maxSpeed: 24,
            accel: 18,
            brake: 29,
            turnSpeed: 2.4,
            grip: 9,
        },
    },
    {
        name: "BIG RED",
        num: 18,
        desc: "Fire engine with a ladder on top",
        shape: "firetruck",
        cylinders: 8,
        colors: {
            top: "#d01218",
            side: "#ae0f14",
            dark: "#860b10",
            stroke: "#4c0608",
        },
        stats: {
            maxSpeed: 23,
            accel: 16,
            brake: 27,
            turnSpeed: 2.1,
            grip: 10,
        },
    },
];

// ── Custom Cars ────────────────────────────────────────────────────────
// User-made cars: a folder under resources/cars/ with car.obj
// (low-poly body, no wheels), car.mtl (colors) and car.txt
// (stats), listed in resources/cars/cars.txt. See
// resources/cars/README.txt. Loaded async at boot; the game
// runs fine without them (e.g. when opened via file://).
const CUSTOM_TRI_LIMIT = 20000; // the GPU does the work now

function parseCarProps(text, folder) {
    const raw = {};
    for (let line of text.split("\n")) {
        const hash = line.indexOf("#");
        if (hash >= 0) line = line.slice(0, hash);
        const colon = line.indexOf(":");
        if (colon < 0) continue;
        const key = line.slice(0, colon).trim();
        if (key) raw[key] = line.slice(colon + 1).trim();
    }
    const num = (key, def, lo, hi) => {
        const v = parseFloat(raw[key]);
        return isFinite(v)
            ? Math.max(lo, Math.min(hi, v))
            : def;
    };
    // Stat ranges keep the car-select bars inside their tracks
    const stats = {
        maxSpeed: num("maxSpeed", 24, 20, 29),
        accel: num("accel", 18, 13, 26),
        brake: num("brake", 30, 20, 40),
        turnSpeed: num("turnSpeed", 2.5, 1.8, 3.2),
        grip: num("grip", 9, 5, 15),
    };
    // The engine synth only has 2/4/6/8-cylinder firing orders
    const cyl = num("cylinders", 4, 2, 8);
    const cylinders = [2, 4, 6, 8].reduce((a, b) =>
        Math.abs(b - cyl) < Math.abs(a - cyl) ? b : a,
    );
    return {
        name: (raw.name || folder).toUpperCase().slice(0, 14),
        desc: raw.desc || "Custom machine",
        cylinders,
        stats,
        scale: num("scale", 1, 0.4, 2.5),
        wheels: {
            r: num("wheelRadius", 6, 3, 10),
            front: num("wheelFront", 0.65, 0.2, 1.1),
            back: num("wheelBack", -0.6, -1.1, -0.2),
            side: num("wheelSide", 0.45, 0.2, 0.8),
        },
        ride: num("ride", 0.45, 0, 1.2),
    };
}

// Only newmtl + Kd matter: materials are flat colors, the
// renderer's own lighting does the rest.
function parseMTL(text) {
    const mats = new Map();
    let cur = null;
    for (const line of text.split("\n")) {
        const p = line.trim().split(/\s+/);
        if (p[0] === "newmtl") cur = p[1];
        else if (p[0] === "Kd" && cur) {
            const ch = (v) =>
                (
                    "0" +
                    Math.round(
                        Math.max(
                            0,
                            Math.min(1, parseFloat(v) || 0),
                        ) * 255,
                    ).toString(16)
                ).slice(-2);
            mats.set(cur, "#" + ch(p[1]) + ch(p[2]) + ch(p[3]));
        }
    }
    return mats;
}

// Wavefront OBJ → custom mesh in car-local [fwd, side, up]
// space. Blender's default export (Forward -Z, Up +Y) maps as
// fwd = -z, side = x, up = y. The body is centered, dropped to
// the ground and normalized to 2 local units long so creators
// never fight Blender units; `scale:` in car.txt fine-tunes.
function parseOBJ(text, mats, props) {
    const verts = [];
    const tris = [];
    let kd = "#888888";
    for (const line of text.split("\n")) {
        const p = line.trim().split(/\s+/);
        if (p[0] === "v") {
            verts.push([
                parseFloat(p[1]),
                parseFloat(p[2]),
                parseFloat(p[3]),
            ]);
        } else if (p[0] === "usemtl") {
            kd = mats.get(p[1]) || "#888888";
        } else if (p[0] === "f") {
            const idx = p.slice(1).map((tok) => {
                let i = parseInt(tok.split("/")[0], 10);
                if (i < 0) i += verts.length + 1;
                return i - 1;
            });
            // fan-triangulate quads / n-gons
            for (let i = 2; i < idx.length; i++) {
                const tri = [idx[0], idx[i - 1], idx[i]].map(
                    (j) => verts[j],
                );
                if (
                    tri.some(
                        (v) =>
                            !v || v.some((n) => !isFinite(n)),
                    )
                )
                    throw new Error(
                        "bad face: " + line.trim(),
                    );
                tris.push({ p: tri, kd });
            }
        }
    }
    if (!tris.length) throw new Error("no faces in .obj");
    if (tris.length > CUSTOM_TRI_LIMIT)
        throw new Error(
            tris.length +
                " triangles (limit " +
                CUSTOM_TRI_LIMIT +
                ")",
        );
    const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris)
        for (const v of t.p)
            for (let a = 0; a < 3; a++) {
                if (v[a] < lo[a]) lo[a] = v[a];
                if (v[a] > hi[a]) hi[a] = v[a];
            }
    const s =
        (2.0 / Math.max(1e-6, hi[2] - lo[2])) * props.scale;
    const cx = (lo[0] + hi[0]) / 2,
        cz = (lo[2] + hi[2]) / 2;
    for (const t of tris)
        t.p = t.p.map((v) => [
            -(v[2] - cz) * s,
            (v[0] - cx) * s,
            (v[1] - lo[1]) * s,
        ]);
    return {
        custom: true,
        tris,
        wheels: props.wheels,
        ride: props.ride,
        bounds: {
            fNose: (cz - lo[2]) * s,
            fTail: (cz - hi[2]) * s,
            maxW:
                Math.max(
                    Math.abs(lo[0] - cx),
                    Math.abs(hi[0] - cx),
                ) * s,
        },
    };
}

// UI palette (carousel text, stat bars, PLAYER_COLORS) derived
// from the model's most-used color; the body itself is painted
// per-face from the .mtl.
function deriveCarColors(tris) {
    const count = new Map();
    for (const t of tris)
        count.set(t.kd, (count.get(t.kd) || 0) + 1);
    let top = "#888888",
        best = -1;
    for (const [c, n] of count)
        if (n > best) {
            best = n;
            top = c;
        }
    const shade = (f) => {
        const ch = (i) =>
            (
                "0" +
                Math.min(
                    255,
                    Math.round(
                        parseInt(top.slice(i, i + 2), 16) * f,
                    ),
                ).toString(16)
            ).slice(-2);
        return "#" + ch(1) + ch(3) + ch(5);
    };
    return {
        top,
        side: shade(0.85),
        dark: shade(0.7),
        stroke: shade(0.5),
    };
}

function buildCustomCar(folder, propsText, objText, mtlText) {
    const props = parseCarProps(propsText || "", folder);
    const mats = mtlText ? parseMTL(mtlText) : new Map();
    const mesh = parseOBJ(objText, mats, props);
    return {
        name: props.name,
        desc: props.desc,
        custom: true,
        shape: mesh,
        cylinders: props.cylinders,
        colors: deriveCarColors(mesh.tris),
        stats: props.stats,
    };
}

// Replace-by-name so re-adding an edited car updates it in
// place; jump the carousel to it when the player is choosing.
function addCustomCar(entry) {
    const i = CAR_TYPES.findIndex(
        (c) => c.custom && c.name === entry.name,
    );
    const idx = i >= 0 ? i : CAR_TYPES.length;
    CAR_TYPES[idx] = entry;
    if (gameState === STATE.CARSEL) ui.carSelIdx = idx;
    return idx;
}

async function loadCustomCars() {
    const base = "resources/cars/";
    try {
        const resp = await fetch(base + "cars.txt");
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        const folders = (await resp.text())
            .split("\n")
            .map((l) => l.split("#")[0].trim())
            .filter(Boolean);
        for (const folder of folders) {
            try {
                const [pResp, oResp] = await Promise.all([
                    fetch(base + folder + "/car.txt"),
                    fetch(base + folder + "/car.obj"),
                ]);
                if (!pResp.ok)
                    throw new Error("car.txt missing");
                if (!oResp.ok)
                    throw new Error("car.obj missing");
                const propsText = await pResp.text();
                const objText = await oResp.text();
                const mtlName = (objText.match(
                    /^\s*mtllib\s+(.+)$/m,
                ) || [, "car.mtl"])[1].trim();
                let mtlText = null;
                const mResp = await fetch(
                    base + folder + "/" + mtlName,
                ).catch(() => null);
                if (mResp && mResp.ok)
                    mtlText = await mResp.text();
                else
                    console.warn(
                        "Custom car '" +
                            folder +
                            "': no .mtl, using gray",
                    );
                const entry = buildCustomCar(
                    folder,
                    propsText,
                    objText,
                    mtlText,
                );
                addCustomCar(entry);
                console.info(
                    "Loaded custom car:",
                    entry.name,
                );
            } catch (e) {
                console.warn(
                    "Skipping custom car '" +
                        folder +
                        "': " +
                        e.message,
                );
            }
        }
    } catch (e) {
        console.info(
            "No custom cars loaded (" + e.message + ")",
        );
    }
}

// Drag & drop: works even when the game is opened straight
// from disk (file://), where fetch() is blocked and the
// manifest loader above can't run. Drop a car folder (or its
// car.obj / car.mtl / car.txt) anywhere on the page; the car
// is added to the carousel and remembered in localStorage.
const noticeDrop = (text) => toast(text, 4000);

function storeCustomCar(folder, props, obj, mtl) {
    try {
        const all = JSON.parse(loadPref("customcars", "[]"));
        const i = all.findIndex((c) => c.folder === folder);
        const rec = { folder, props, obj, mtl };
        if (i >= 0) all[i] = rec;
        else all.push(rec);
        savePref("customcars", JSON.stringify(all));
    } catch (e) {
        console.warn(
            "Could not store custom car:",
            e.message,
        );
    }
}

function restoreStoredCars() {
    let all = [];
    try {
        all = JSON.parse(loadPref("customcars", "[]"));
    } catch (e) {}
    for (const rec of all) {
        try {
            addCustomCar(
                buildCustomCar(
                    rec.folder,
                    rec.props,
                    rec.obj,
                    rec.mtl,
                ),
            );
            console.info(
                "Restored custom car:",
                rec.folder,
            );
        } catch (e) {
            console.warn(
                "Skipping stored custom car '" +
                    rec.folder +
                    "': " +
                    e.message,
            );
        }
    }
}

window.addEventListener("dragover", (e) =>
    e.preventDefault(),
);
window.addEventListener("drop", (e) => {
    e.preventDefault();
    // Snapshot everything synchronously: the DataTransfer is
    // neutered the moment this handler returns, so entries
    // grabbed after an `await` come back null.
    const loose = [...e.dataTransfer.files];
    const entries = [...e.dataTransfer.items]
        .map((it) =>
            it.webkitGetAsEntry ? it.webkitGetAsEntry() : null,
        )
        .filter(Boolean);
    const files = [];
    let folderName = null;
    let sawDirectory = false;
    const walk = (entry, depth) =>
        new Promise((res) => {
            if (entry.isFile)
                entry.file((f) => {
                    files.push(f);
                    res();
                }, () => res());
            else if (entry.isDirectory && depth < 3) {
                sawDirectory = true;
                if (!folderName) folderName = entry.name;
                const rd = entry.createReader();
                // readEntries returns batches; keep calling
                // until it comes back empty
                const next = () =>
                    rd.readEntries(async (ents) => {
                        if (!ents.length) return res();
                        for (const en of ents)
                            await walk(en, depth + 1);
                        next();
                    }, () => res());
                next();
            } else res();
        });
    (async () => {
        for (const en of entries) await walk(en, 0);
        // On file:// pages Chrome's FileSystemEntry API fails
        // (EncodingError), but the plain File objects still
        // read fine — fall back to those.
        if (!files.length) files.push(...loose);
        // Prefer the canonical names so a folder that also
        // holds a README or other strays still works.
        const pick = (ext, preferred) =>
            files.find(
                (f) => f.name.toLowerCase() === preferred,
            ) ||
            files.find(
                (f) =>
                    f.name.toLowerCase().endsWith(ext) &&
                    !/readme/i.test(f.name),
            );
        try {
            const obj = pick(".obj", "car.obj");
            if (!obj)
                throw new Error(
                    sawDirectory
                        ? "can't read folders here - open it and drop the 3 files"
                        : "no .obj file in the drop",
                );
            const mtl = pick(".mtl", "car.mtl");
            const txt = pick(".txt", "car.txt");
            const folder =
                folderName ||
                obj.name.replace(/\.obj$/i, "");
            const objText = await obj.text();
            const mtlText = mtl ? await mtl.text() : null;
            const propsText = txt ? await txt.text() : "";
            if (!mtlText)
                console.warn(
                    "Dropped car: no .mtl, using gray",
                );
            const entry = buildCustomCar(
                folder,
                propsText,
                objText,
                mtlText,
            );
            addCustomCar(entry);
            storeCustomCar(
                folder,
                propsText,
                objText,
                mtlText,
            );
            noticeDrop(
                entry.name + " is in the garage",
                "#40e080",
            );
            console.info(
                "Loaded dropped custom car:",
                entry.name,
            );
        } catch (err) {
            noticeDrop(
                "Couldn't load that car: " + err.message,
                "#ff5050",
            );
            console.warn(
                "Dropped car failed:",
                err.message,
            );
        }
    })();
});

// ── AI Driver Pool ─────────────────────────────────────────────────────
const AI_POOL = [
    {
        name: "BAZZA",
        num: 2,
        shape: "muscle",
        colors: {
            top: "#2080e0",
            side: "#1860b0",
            dark: "#1050a0",
            stroke: "#0a3070",
        },
    },
    {
        name: "RIKKI",
        num: 3,
        shape: "compact",
        colors: {
            top: "#20c040",
            side: "#18a030",
            dark: "#108020",
            stroke: "#086018",
        },
    },
    {
        name: "MAUDE",
        num: 5,
        shape: "formula",
        colors: {
            top: "#e0a020",
            side: "#c08018",
            dark: "#a06010",
            stroke: "#705008",
        },
    },
    {
        name: "VINNIE",
        num: 6,
        shape: "muscle",
        colors: {
            top: "#d04898",
            side: "#b03880",
            dark: "#902868",
            stroke: "#601848",
        },
    },
    {
        name: "PEARL",
        num: 9,
        shape: "compact",
        colors: {
            top: "#20c0b0",
            side: "#18a094",
            dark: "#108078",
            stroke: "#086058",
        },
    },
    {
        name: "DUSTY",
        num: 1,
        shape: "formula",
        colors: {
            top: "#c87838",
            side: "#a86028",
            dark: "#885020",
            stroke: "#583414",
        },
    },
    {
        name: "BORIS",
        num: 4,
        shape: "wedge",
        colors: {
            top: "#9fd020",
            side: "#84b018",
            dark: "#648810",
            stroke: "#405808",
        },
    },
    {
        name: "GUS",
        num: 8,
        shape: "muscle",
        colors: {
            top: "#e8e6da",
            side: "#c8c6ba",
            dark: "#98968c",
            stroke: "#605e56",
        },
    },
    {
        name: "OLGA",
        num: 12,
        shape: "pig",
        colors: {
            top: "#5c7896",
            side: "#4a627c",
            dark: "#384c62",
            stroke: "#22303e",
        },
    },
];

// ── Perlin Noise ───────────────────────────────────────────────────────
function createNoise(seed) {
    const p = new Uint8Array(512);
    const perm = new Uint8Array(256);
    for (let i = 0; i < 256; i++) perm[i] = i;
    // Fisher-Yates shuffle with seed
    let s = seed;
    for (let i = 255; i > 0; i--) {
        s = (s * 16807 + 0) % 2147483647;
        const j = s % (i + 1);
        [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];

    function fade(t) {
        return t * t * t * (t * (t * 6 - 15) + 10);
    }
    function lerp(a, b, t) {
        return a + t * (b - a);
    }

    const GRAD = [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
    ];

    function grad(hash, x, y) {
        const g = GRAD[hash & 7];
        return g[0] * x + g[1] * y;
    }

    function noise2D(x, y) {
        const xi = Math.floor(x) & 255,
            yi = Math.floor(y) & 255;
        const xf = x - Math.floor(x),
            yf = y - Math.floor(y);
        const u = fade(xf),
            v = fade(yf);

        const aa = p[p[xi] + yi],
            ab = p[p[xi] + yi + 1];
        const ba = p[p[xi + 1] + yi],
            bb = p[p[xi + 1] + yi + 1];

        return lerp(
            lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u),
            lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u),
            v,
        );
    }

    return function fbm(
        x,
        y,
        octaves = 6,
        lacunarity = 2,
        gain = 0.5,
    ) {
        let value = 0,
            amplitude = 1,
            frequency = 1,
            maxAmp = 0;
        for (let i = 0; i < octaves; i++) {
            value +=
                amplitude * noise2D(x * frequency, y * frequency);
            maxAmp += amplitude;
            amplitude *= gain;
            frequency *= lacunarity;
        }
        return (value / maxAmp + 1) * 0.5; // normalize to 0..1
    };
}

