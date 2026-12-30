"use strict";
// ── More worlds: night, snow, motorway and off-road ────────────────────
// surf: what the road is made of. 0 racing tarmac, 1 packed snow, 2 dirt,
// 3 motorway. wall: what lines it. lamps: street lights. city: how many of
// the windows on the skyline are lit (leave out for no skyline).
// how well tyres push and brake: tarmac, snow, dirt, motorway
const traction = () => [1, 0.6, 0.82][currentLevel.look.surf || 0];
const looseRoad = (look = currentLevel.look) => look.surf === 1 || look.surf === 2;
Object.assign(LOOKS, {
    2201: { // a city circuit after dark
        sunEl: 34, sun: [0.55, 0.7, 1.0], sunI: 0.55, zenith: [0.006, 0.011, 0.032], horizon: [0.042, 0.05, 0.092], cloud: 0.26, fog: 0.0024, expo: 1.35, lights: true, stars: 1, lamps: [1.0, 0.72, 0.42], city: 0.42,
        base: 0, alt: 0, steep: 1, shore: 3, tint: [0.85, 0.95, 0.75], altTint: [1, 1, 0.8], rockTint: [0.9, 0.92, 0.95],
        mountains: { h: 16, base: 3 }, snowLine: 999, water: [0.01, 0.02, 0.035],
        trees: { oak: 0.8, birch: 0.5 }, treeDensity: 0.3, forest: 0.25, bushes: 0.4, rocks: 0.05,
        grass: 0.95, grassH: 0.3, grassCol: [0.08, 0.13, 0.04], grassTip: [0.26, 0.34, 0.13], flowers: 0, dust: [92, 88, 82], kerb: [0.62, 0.03, 0.03],
    },
    3303: { // deep winter
        sunEl: 19, sun: [1.0, 0.87, 0.72], sunI: 3.1, zenith: [0.16, 0.3, 0.55], horizon: [0.72, 0.8, 0.9], cloud: 0.5, fog: 0.0034, surf: 1, snowfall: 0.35, snowy: 0.85, crest: 2,
        base: 4, alt: 4, steep: 2, shore: 4, verge: 4, tint: [0.9, 0.94, 1.0], altTint: [0.84, 0.9, 1.0], rockTint: [0.9, 0.95, 1.05],
        mountains: { h: 150, base: 12 }, snowLine: 999, water: [0.05, 0.12, 0.16],
        trees: { spruce: 1, dead: 0.06 }, treeDensity: 0.5, forest: 0.8, bushes: 0.06, rocks: 0.2,
        grass: 0.09, grassH: 0.34, grassCol: [0.2, 0.17, 0.1], grassTip: [0.55, 0.48, 0.34], flowers: 0, dust: [236, 241, 248], kerb: [0.6, 0.03, 0.03],
    },
    6066: { // a circuit beside the motorway
        sunEl: 44, sun: [1.0, 0.95, 0.87], sunI: 4.2, zenith: [0.12, 0.27, 0.56], horizon: [0.68, 0.77, 0.86], cloud: 0.56, fog: 0.0023, lamps: [1.0, 0.72, 0.42], city: 0,
        base: 0, alt: 1, steep: 0, shore: 1, tint: [0.92, 0.95, 0.74], altTint: [1.0, 0.95, 0.8], rockTint: [1, 0.98, 0.94],
        mountains: { h: 14, base: 3 }, snowLine: 999, water: [0.04, 0.09, 0.09],
        trees: { oak: 0.5, birch: 0.7 }, treeDensity: 0.26, forest: 0.35, bushes: 0.6, rocks: 0.04,
        grass: 0.9, grassH: 0.46, grassCol: [0.13, 0.17, 0.05], grassTip: [0.46, 0.45, 0.2], flowers: 0.02, dust: [150, 142, 128], kerb: [0.6, 0.03, 0.03],
    },
    7707: { // a rally stage
        sunEl: 29, sun: [1.0, 0.86, 0.66], sunI: 4.4, zenith: [0.13, 0.27, 0.56], horizon: [0.78, 0.76, 0.72], cloud: 0.44, fog: 0.003, surf: 2, road: [1.2, 0.94, 0.7], wall: "wood", crest: 2.6,
        base: 0, alt: 1, steep: 1, shore: 1, tint: [0.98, 0.95, 0.66], altTint: [1.15, 0.92, 0.7], rockTint: [1.05, 0.94, 0.82],
        mountains: { h: 70, base: 8 }, snowLine: 999, water: [0.07, 0.07, 0.04],
        trees: { pine: 0.5, birch: 0.6, dead: 0.1 }, treeDensity: 0.45, forest: 0.7, bushes: 0.7, rocks: 0.35,
        grass: 0.85, grassH: 0.5, grassCol: [0.15, 0.16, 0.045], grassTip: [0.52, 0.46, 0.19], flowers: 0.02, dust: [176, 140, 98], kerb: [0.6, 0.03, 0.03],
    },
});

// ── The courses ────────────────────────────────────────────────────────
// Like the ones in core.js, but each road point also carries its height.
// mood: what is different from the usual look of that world.
LEVELS.push(
    {
        name: "LAMPLIGHT PARK", desc: "Back streets under the lamps", world: 2201, seed: 2201, rev: "b", laps: 6, trackWidth: 6.2, amp: 0.4, lift: 0.3, gripMul: 1, pit: -54,
        pts: [[172, 62, 17], [172, 30, 12], [140, 21, 9], [105, 28, 13], [101, 63, 11], [138, 66, 15], [137, 98, 22], [99, 101, 23], [57, 99, 25], [68, 62, 28], [24, 62, 28], [28, 97, 28], [21, 137, 28], [98, 138, 25], [144, 142, 28], [143, 179, 28], [171, 177, 26], [173, 139, 18]],
    },
    {
        name: "SNOWBALL LANE", desc: "White, wide and very slippery", world: 3303, seed: 3303, rev: "b", laps: 6, trackWidth: 6.6, amp: 0.6, lift: 0.32, gripMul: 0.44, pit: -20,
        pts: [[98, 29, 21], [176, 27, 27], [173, 75, 28], [139, 75, 24], [132, 132, 21], [179, 131, 17], [179, 170, 13], [142, 176, 12], [98, 176, 10], [103, 129, 13], [106, 72, 20], [21, 82, 25], [25, 21, 19], [63, 24, 18]],
    },
    {
        name: "RING ROAD", desc: "Join the motorway and mind the traffic", world: 6066, seed: 6066, rev: "b", laps: 6, trackWidth: 8, amp: 0.35, lift: 0.3, gripMul: 1, pit: -20,
        pts: [[65, 98, 16], [113, 98, 14], [110, 25, 12], [126, 21, 13], [150, 31, 13], [160, 47, 13], [160, 73, 13], [160, 102, 13], [160, 141, 13], [150, 158, 13], [128, 174, 13], [111, 178, 8], [71, 177, 8], [70, 136, 8], [27, 143, 14], [22, 98, 10]],
        motorway: { x: 160 },
    },
    {
        name: "MUDDY PADDOCK", desc: "Dirt, ruts and your first big jump", world: 7707, seed: 7707, rev: "b", laps: 6, trackWidth: 6.4, amp: 0.65, lift: 0.3, gripMul: 0.66, pit: -60,
        pts: [[175, 138, 8], [174, 178, 8], [138, 175, 11], [99, 177, 10], [98, 132, 12], [98, 97, 13], [61, 103, 8], [27, 100, 7], [22, 61, 7], [56, 60, 10], [57, 22, 9], [102, 22, 7], [136, 22, 7], [178, 32, 7], [178, 98, 7]],
        jumps: [[108, 22]],
    },
    {
        name: "BUTTERCUP HILL", desc: "A loop over itself in the early sun", world: 1976, seed: 19762, laps: 6, trackWidth: 6.3, amp: 0.5, lift: 0.2, gripMul: 1, pit: -20,
        pts: [[176, 102, 7], [171, 174, 15], [137, 172, 22], [133, 137, 20], [67, 143, 20], [22, 142, 20], [22, 175, 20], [61, 173, 16], [98, 168, 14], [100, 98, 9], [106, 63, 7], [106, 26, 7], [141, 23, 13], [169, 22, 13], [177, 60, 8]],
        mood: { sunEl: 17, sun: [1.0, 0.84, 0.62], sunI: 4, fog: 0.0042, horizon: [0.86, 0.8, 0.72] },
    },
    {
        name: "NEEDLE WOOD", desc: "Dry for once, and full of blind bends", world: 5150, seed: 51502, rev: "b", laps: 6, trackWidth: 5.6, amp: 0.55, lift: 0.25, gripMul: 0.98, pit: -46,
        pts: [[24, 72, 11], [24, 30, 14], [60, 29, 17], [59, 71, 16], [97, 72, 16], [106, 28, 19], [143, 20, 15], [134, 79, 12], [137, 123, 14], [179, 133, 17], [180, 174, 21], [139, 173, 19], [107, 173, 22], [106, 125, 16], [66, 122, 22], [58, 170, 27], [20, 175, 13], [23, 126, 10]],
        mood: { wet: 0, sunEl: 36, sun: [1.0, 0.93, 0.8], sunI: 4, cloud: 0.4, fog: 0.0036, zenith: [0.1, 0.25, 0.58], horizon: [0.66, 0.77, 0.88] },
    },
    {
        name: "EMBER RIDGE", desc: "Racing the last light of the day", world: 9099, seed: 90992, rev: "b", laps: 6, trackWidth: 5.4, amp: 0.7, lift: 0.28, gripMul: 0.95, pit: -56,
        pts: [[148, 99, 7], [145, 60, 9], [144, 23, 13], [179, 22, 11], [174, 61, 19], [148, 64, 19], [114, 56, 17], [117, 19, 22], [88, 22, 22], [52, 27, 15], [52, 58, 24], [53, 103, 16], [24, 104, 7], [19, 60, 7], [51, 63, 7], [85, 63, 7], [80, 141, 7], [23, 135, 9], [26, 175, 7], [115, 174, 10], [142, 174, 7], [145, 137, 7]],
        mood: { sunEl: 11, cloud: 0.4 },
    },
    {
        name: "WET JUNCTION", desc: "Rush hour, in the rain", world: 6066, seed: 60662, rev: "b", laps: 6, trackWidth: 8, amp: 0.35, lift: 0.3, gripMul: 0.86, pit: -55,
        pts: [[67, 176, 14], [26, 174, 11], [27, 139, 9], [66, 137, 10], [69, 101, 15], [68, 64, 11], [66, 25, 15], [26, 18, 14], [21, 58, 18], [66, 62, 11], [111, 58, 9], [116, 24, 9], [126, 24, 13], [150, 31, 13], [160, 55, 13], [160, 81, 13], [160, 108, 13], [160, 145, 13], [150, 162, 13], [128, 176, 13]],
        motorway: { x: 160 },
        mood: { wet: 1, cloud: 0.86, sunI: 1.7, sun: [0.9, 0.95, 1.0], zenith: [0.3, 0.35, 0.41], horizon: [0.62, 0.67, 0.71], fog: 0.0062, lights: true },
    },
    {
        name: "PALM POINT", desc: "Tight corners, warm evening sand", world: 8311, seed: 83113, laps: 6, trackWidth: 6, amp: 0.45, lift: 0.02, gripMul: 0.94, pit: -63,
        pts: [[136, 179, 8], [172, 179, 8], [170, 121, 10], [135, 125, 8], [137, 71, 11], [178, 81, 8], [178, 27, 9], [135, 21, 13], [101, 24, 20], [94, 78, 13], [60, 78, 8], [24, 68, 8], [21, 179, 13], [67, 176, 17]],
        mood: { sunEl: 14, sun: [1.0, 0.74, 0.46], sunI: 4.2, horizon: [0.96, 0.74, 0.56], zenith: [0.12, 0.26, 0.55] },
    },
    {
        name: "DUST DEVIL", desc: "Midday heat and a long jump", world: 4242, seed: 42423, laps: 6, trackWidth: 6, amp: 0.62, lift: 0.3, gripMul: 0.88, pit: -63,
        pts: [[176, 141, 25], [177, 179, 7], [140, 174, 9], [58, 179, 13], [63, 135, 12], [97, 142, 7], [135, 136, 7], [136, 103, 7], [142, 67, 7], [101, 61, 7], [99, 94, 7], [57, 94, 9], [66, 66, 10], [57, 24, 7], [104, 24, 14], [134, 26, 10], [179, 21, 15], [176, 59, 21]],
        jumps: [[92, 180]],
        mood: { sunEl: 58, sun: [1.0, 0.95, 0.84], sunI: 4.7, zenith: [0.08, 0.25, 0.6], horizon: [0.8, 0.78, 0.72], fog: 0.0021 },
    },
    {
        name: "EAGLE PASS", desc: "Up one side and down the other", world: 7007, seed: 70073, rev: "b", laps: 6, trackWidth: 5.8, amp: 0.85, lift: 0.32, gripMul: 0.92, pit: -48,
        pts: [[24, 130, 23], [25, 176, 28], [57, 175, 18], [68, 131, 27], [98, 127, 30], [95, 176, 29], [135, 172, 37], [139, 74, 40], [132, 24, 40], [173, 23, 40], [173, 72, 33], [142, 76, 37], [101, 78, 30], [97, 24, 38], [59, 21, 40], [28, 23, 33], [21, 77, 24]],
        mood: { cloud: 0.6, snowLine: 26 },
    },
    {
        name: "NEON RAIN", desc: "The city after a downpour", world: 2201, seed: 22013, rev: "b", laps: 6, trackWidth: 5.8, amp: 0.4, lift: 0.3, gripMul: 0.88, pit: -20,
        pts: [[104, 25, 28], [61, 25, 26], [22, 26, 23], [30, 63, 23], [67, 62, 27], [67, 96, 20], [61, 170, 24], [94, 173, 22], [95, 141, 22], [141, 134, 22], [179, 137, 23], [179, 179, 21], [137, 173, 26], [143, 135, 25], [134, 101, 28], [172, 105, 25], [173, 59, 26], [174, 21, 28], [139, 24, 28]],
        mood: { wet: 1, city: 0.6, cloud: 0.6 },
    },
    {
        name: "FROSTBITE", desc: "Rose-coloured snow and real ice", world: 3303, seed: 33033, rev: "b", laps: 6, trackWidth: 6.2, amp: 0.6, lift: 0.32, gripMul: 0.42, pit: -20,
        pts: [[101, 22, 7], [59, 24, 13], [20, 23, 12], [25, 55, 17], [66, 65, 22], [57, 100, 18], [107, 105, 24], [101, 66, 28], [144, 57, 20], [136, 99, 22], [139, 140, 17], [104, 133, 19], [60, 135, 16], [64, 171, 22], [96, 180, 23], [143, 180, 28], [175, 175, 21], [179, 136, 25], [176, 102, 32], [180, 66, 16], [180, 26, 9], [136, 25, 8]],
        mood: { sunEl: 8, sun: [1.0, 0.58, 0.42], sunI: 3.4, zenith: [0.13, 0.19, 0.42], horizon: [0.92, 0.66, 0.6], snowfall: 0.15 },
    },
    {
        name: "BADGER BOG", desc: "It has rained all week", world: 7707, seed: 77073, laps: 6, trackWidth: 6, amp: 0.65, lift: 0.3, gripMul: 0.6, pit: -58,
        pts: [[179, 60, 21], [178, 21, 16], [143, 25, 14], [60, 21, 16], [57, 65, 17], [97, 64, 13], [100, 97, 20], [133, 140, 14], [97, 141, 21], [58, 140, 14], [21, 135, 7], [24, 103, 7], [55, 95, 9], [64, 142, 8], [60, 170, 15], [105, 178, 10], [179, 174, 7], [176, 97, 17]],
        jumps: [[143, 181], [126, 24]],
        mood: { wet: 0.8, cloud: 0.82, sunI: 2.2, sun: [0.95, 0.95, 0.92], zenith: [0.3, 0.36, 0.42], horizon: [0.68, 0.7, 0.7], fog: 0.0058, road: [0.95, 0.78, 0.6] },
    },
    {
        name: "HARVEST KNOT", desc: "Golden fields, tied in a knot", world: 1976, seed: 19764, rev: "b", laps: 6, trackWidth: 6.3, amp: 0.5, lift: 0.2, gripMul: 0.98, pit: -20,
        pts: [[28, 99, 11], [29, 67, 13], [22, 22, 18], [58, 22, 24], [145, 22, 24], [133, 102, 24], [139, 143, 19], [145, 178, 18], [168, 173, 7], [177, 140, 13], [134, 137, 12], [96, 142, 8], [108, 178, 7], [59, 176, 8], [22, 178, 9], [25, 134, 7]],
        mood: { sunEl: 20, sun: [1.0, 0.8, 0.5], sunI: 4.6, horizon: [0.92, 0.78, 0.58], tint: [1.3, 1.1, 0.55], grassCol: [0.24, 0.19, 0.05], grassTip: [0.66, 0.52, 0.2] },
    },
    {
        name: "STORM HARBOUR", desc: "Round the headland as the weather turns", world: 8311, seed: 83114, rev: "b", laps: 6, trackWidth: 5.8, amp: 0.45, lift: 0.02, gripMul: 0.86, pit: -31,
        pts: [[98, 21, 16], [62, 24, 22], [30, 23, 16], [26, 78, 22], [28, 129, 15], [67, 120, 20], [57, 179, 22], [136, 173, 12], [137, 75, 8], [96, 81, 10], [96, 126, 11], [141, 123, 13], [179, 128, 18], [179, 73, 17], [179, 24, 15], [143, 27, 13]],
        mood: { wet: 0.8, cloud: 0.84, sunI: 1.9, sun: [0.9, 0.95, 1.0], zenith: [0.22, 0.29, 0.37], horizon: [0.56, 0.64, 0.69], water: [0.02, 0.1, 0.13], fog: 0.0045 },
    },
    {
        name: "MIDNIGHT EXPRESS", desc: "Tail lights, lorries and a late exit", world: 6066, seed: 60664, rev: "b", laps: 6, trackWidth: 7, amp: 0.35, lift: 0.3, gripMul: 0.96, pit: -44,
        pts: [[118, 102, 27], [116, 59, 26], [87, 59, 23], [57, 60, 28], [56, 24, 27], [26, 23, 28], [26, 62, 28], [22, 102, 28], [56, 99, 28], [84, 100, 28], [84, 60, 28], [86, 24, 28], [117, 24, 22], [128, 20, 13], [152, 31, 13], [162, 49, 13], [162, 75, 13], [162, 102, 13], [162, 140, 13], [152, 157, 13], [130, 174, 13], [114, 177, 18], [86, 178, 24], [87, 139, 26], [114, 139, 21]],
        motorway: { x: 162 },
        mood: { lights: true, stars: 1, expo: 1.35, sunEl: 34, sun: [0.55, 0.7, 1.0], sunI: 0.55, zenith: [0.006, 0.011, 0.032], horizon: [0.042, 0.05, 0.092], city: 0.45, cloud: 0.3, fog: 0.0026 },
    },
    {
        name: "WIDOWMAKER", desc: "Three jumps, and hairpins behind them", world: 7707, seed: 77074, laps: 6, trackWidth: 5.5, amp: 0.65, lift: 0.3, gripMul: 0.64, pit: -65,
        pts: [[22, 121, 29], [21, 180, 21], [61, 170, 10], [62, 130, 11], [97, 130, 7], [106, 180, 9], [138, 176, 14], [144, 121, 18], [172, 129, 26], [177, 75, 32], [171, 20, 32], [138, 29, 28], [134, 72, 32], [96, 76, 24], [99, 22, 31], [64, 23, 32], [27, 22, 32], [28, 72, 32]],
        jumps: [[177, 71], [20, 141], [68, 23]],
        mood: { sunEl: 9, sun: [1.0, 0.6, 0.34], sunI: 4.4, zenith: [0.12, 0.17, 0.38], horizon: [0.95, 0.62, 0.42] },
    },
    {
        name: "RATTLESNAKE", desc: "Two jumps under a desert moon", world: 4242, seed: 42425, laps: 6, trackWidth: 5, amp: 0.62, lift: 0.3, gripMul: 0.86, pit: -20,
        pts: [[87, 50, 23], [19, 54, 32], [22, 88, 36], [25, 113, 33], [49, 118, 24], [52, 83, 27], [84, 84, 34], [82, 148, 29], [85, 174, 27], [54, 180, 7], [21, 178, 12], [19, 147, 18], [53, 145, 21], [83, 144, 13], [116, 147, 14], [144, 144, 11], [142, 176, 14], [178, 181, 9], [176, 88, 7], [143, 86, 7], [148, 50, 10], [145, 24, 10], [181, 26, 18], [178, 53, 9], [114, 54, 14]],
        jumps: [[68, 50], [181, 130]],
        mood: { lights: true, stars: 1, expo: 1.35, sunEl: 34, sun: [0.55, 0.7, 1.0], sunI: 0.55, zenith: [0.006, 0.011, 0.032], horizon: [0.042, 0.05, 0.092], sunI: 0.9, cloud: 0.15, fog: 0.002 },
    },
    {
        name: "WITCHWOOD", desc: "Fog, headlights and corner after corner", world: 5150, seed: 51505, rev: "b", laps: 6, trackWidth: 5, amp: 0.55, lift: 0.25, gripMul: 0.9, pit: -12,
        pts: [[180, 84, 28], [181, 115, 29], [175, 174, 21], [148, 180, 15], [147, 150, 12], [114, 148, 15], [88, 147, 15], [85, 115, 11], [86, 84, 19], [89, 56, 18], [113, 56, 25], [145, 51, 26], [145, 87, 34], [151, 113, 36], [115, 114, 31], [120, 181, 31], [55, 177, 20], [20, 180, 26], [26, 144, 23], [50, 143, 30], [51, 112, 36], [20, 120, 36], [25, 54, 36], [19, 24, 34], [88, 19, 30], [118, 23, 36], [179, 25, 36], [179, 50, 36]],
        jumps: [[181, 116]],
        mood: { lights: true, fog: 0.022, sunI: 1.1, sun: [0.75, 0.86, 1.0], zenith: [0.13, 0.17, 0.22], horizon: [0.3, 0.35, 0.38] },
    },
    {
        name: "AVALANCHE", desc: "Above the snow line all the way", world: 7007, seed: 70075, laps: 6, trackWidth: 5, amp: 0.85, lift: 0.32, gripMul: 0.74, pit: -58,
        pts: [[180, 115, 16], [180, 144, 14], [178, 177, 7], [82, 178, 22], [82, 151, 16], [53, 146, 22], [27, 143, 31], [23, 181, 27], [49, 179, 32], [55, 145, 38], [50, 117, 30], [53, 84, 40], [86, 86, 38], [116, 84, 30], [111, 149, 34], [149, 151, 30], [146, 117, 34], [142, 51, 44], [84, 55, 44], [84, 21, 44], [113, 21, 44], [144, 25, 39], [174, 23, 30], [181, 53, 20], [178, 81, 26]],
        mood: { snowLine: 9, snowfall: 0.25, cloud: 0.55 },
    },
    {
        name: "BLACKOUT", desc: "The lamps are off. Learn the road", world: 2201, seed: 22015, laps: 6, trackWidth: 5, amp: 0.4, lift: 0.3, gripMul: 0.92, pit: -20,
        pts: [[178, 116, 7], [174, 85, 7], [175, 49, 7], [148, 51, 8], [82, 51, 13], [48, 51, 9], [54, 19, 7], [19, 25, 7], [19, 55, 7], [26, 80, 7], [50, 82, 11], [55, 113, 14], [87, 115, 12], [87, 87, 11], [81, 53, 11], [83, 23, 19], [116, 22, 28], [143, 22, 36], [144, 84, 36], [113, 80, 36], [116, 145, 36], [83, 142, 36], [81, 181, 31], [114, 179, 21], [146, 178, 18], [178, 181, 10], [175, 147, 11]],
        mood: { lamps: undefined, city: 0.05, sunI: 0.7, cloud: 0.12 },
    },
    {
        name: "WHITEOUT", desc: "A blizzard at night, on ice", world: 3303, seed: 33035, laps: 6, trackWidth: 5.8, amp: 0.6, lift: 0.32, gripMul: 0.4, pit: -57,
        pts: [[53, 99, 18], [56, 143, 11], [53, 174, 12], [87, 178, 7], [113, 176, 7], [148, 181, 13], [146, 142, 11], [178, 143, 7], [178, 99, 7], [149, 101, 7], [115, 102, 7], [113, 58, 7], [147, 59, 9], [176, 58, 7], [181, 23, 7], [149, 24, 10], [115, 25, 9], [83, 22, 8], [85, 62, 11], [83, 100, 7], [88, 135, 12], [24, 139, 21], [19, 101, 28], [21, 20, 23], [53, 21, 14], [57, 57, 22]],
        jumps: [[18, 66]],
        mood: { lights: true, stars: 1, expo: 1.35, sunEl: 34, sun: [0.55, 0.7, 1.0], sunI: 0.55, zenith: [0.006, 0.011, 0.032], horizon: [0.042, 0.05, 0.092], snowfall: 1, fog: 0.024, cloud: 0.9, horizon: [0.13, 0.15, 0.19], lamps: [0.42, 0.31, 0.2], sunI: 0.36, crest: 1.5 },
    },
    {
        name: "JUDGEMENT NIGHT", desc: "Everything you have learned, at once", world: 9099, seed: 90995, rev: "b", laps: 6, trackWidth: 5, amp: 0.7, lift: 0.28, gripMul: 0.9, pit: -35,
        pts: [[19, 87, 20], [22, 52, 16], [22, 24, 21], [86, 20, 12], [114, 19, 11], [174, 19, 21], [176, 84, 26], [175, 115, 25], [181, 144, 26], [144, 148, 21], [120, 142, 13], [119, 112, 13], [118, 84, 11], [112, 53, 8], [85, 52, 17], [85, 82, 24], [89, 120, 20], [143, 118, 19], [148, 147, 26], [147, 176, 20], [113, 176, 11], [82, 181, 7], [85, 144, 7], [51, 146, 16], [53, 175, 24], [26, 175, 31], [19, 150, 23], [21, 118, 25]],
        jumps: [[80, 20]],
        mood: { sunEl: 3.5, sun: [1.0, 0.34, 0.2], sunI: 3.6, zenith: [0.05, 0.05, 0.17], horizon: [0.75, 0.27, 0.24], fog: 0.0045, stars: 0.5 },
    },
);

// ── Cups: one world each, and every cup is harder than the last ────────
const CUPS = [
    { name: "Meadow cup", desc: "Wide roads and friendly rivals", seeds: [1976, 19762, 19764] },
    { name: "Seaside cup", desc: "Sand, spray and a freight train", seeds: [8311, 83113, 83114] },
    { name: "Motorway cup", desc: "Share the road with people going to work", seeds: [6066, 60662, 60664] },
    { name: "Dirt cup", desc: "Loose ground and big jumps", seeds: [7707, 77073, 77074] },
    { name: "Desert cup", desc: "Heat, dust and long drops", seeds: [42423, 4242, 42425] },
    { name: "City cup", desc: "Narrow streets after dark", seeds: [2201, 22013, 22015] },
    { name: "Alpine cup", desc: "Hairpins with nothing beside them", seeds: [70073, 7007, 70075] },
    { name: "Forest cup", desc: "Tight, twisting and hard to see through", seeds: [51502, 5150, 51505] },
    { name: "Snow cup", desc: "All of that again, on ice", seeds: [3303, 33033, 33035] },
    { name: "Sundown cup", desc: "The longest, hardest three of all", seeds: [90992, 9099, 90995] },
];
const CUP_RACES = 3;
{
    const all = CUPS.flatMap((c) => c.seeds.map((q) => LEVELS.find((l) => l.seed === q)));
    LEVELS.splice(0, LEVELS.length, ...all);
}
LEVELS.forEach((l, i) => {
    l.world ??= l.seed;
    l.look = { ...LOOKS[l.world], ...l.mood };
    l.aiSpeed = 13 + (i / (LEVELS.length - 1)) * 4.6; // rivals get quicker from first to last
});
currentLevel = LEVELS[0];
const cupLevels = (c) => LEVELS.slice(c * CUP_RACES, (c + 1) * CUP_RACES);
// Best result in each cup, 1 to 8, or 0. The first two open the next one
const cupBest = (c) => clamp(Math.round(+loadPref("cup2_" + c, "0")) || 0, 0, FIELD);
const cupOpen = (c) => c === 0 || (cupBest(c - 1) > 0 && cupBest(c - 1) <= 2);
