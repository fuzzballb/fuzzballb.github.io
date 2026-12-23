"use strict";
// ── Weapons: models, explosions, trails ────────────────────────────────
const WG = { group: null, missiles: {}, mines: [], lamp: null };
function buildWeapons() {
    if (WG.group) return;
    WG.group = new THREE.Group();
    const std = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const white = std(0xe9e6dc, 0.4, 0.1), red = std(0xb3201a, 0.45, 0.1), dark = std(0x202326, 0.5, 0.7);
    const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.6, 0.9) });
    WG.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.4, 0.2) });
    const flameB = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 3.4, 9) });
    const olive = std(0x3b4038, 0.5, 0.3), yellow = std(0xe0a312, 0.45, 0.1), blue = std(0x1f5fa8, 0.35, 0.2);
    const ring = std(0x1f5fa8, 0.35, 0.2);
    ring.side = THREE.DoubleSide;
    const glass = new THREE.MeshStandardMaterial({ color: 0x120605, roughness: 0.08, metalness: 0.2, emissive: 0xff2a10, emissiveIntensity: 1.6 });
    // nose along +x, like the cars; all three kinds are equally thick
    const R = 0.12, lay = (g) => g.rotateZ(-Math.PI / 2), tube = (len, x, r = R) => lay(new THREE.CylinderGeometry(r, r, len, 14)).translate(x, 0, 0);
    const dome = () => lay(new THREE.SphereGeometry(R, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2));
    const cross = (len, span, x, turn = 0) => THREE.mergeGeometries([new THREE.BoxGeometry(len, span, 0.02), new THREE.BoxGeometry(len, 0.02, span)]).rotateX(turn).translate(x, 0, 0);
    const fire = (len) => new THREE.ConeGeometry(0.09, len, 8).rotateZ(Math.PI / 2).translate(-0.3 - len / 2, 0, 0);
    const KINDS = {
        // plain rocket, fired forwards or backwards: white with a red point
        front: [[tube(0.6, 0), white], [lay(new THREE.ConeGeometry(R, 0.25, 14)).translate(0.425, 0, 0), red], [cross(0.18, 0.46, -0.21), red], [fire(0.36), flame]],
        // seeker: dark, glowing eye in a round nose, steering fins up front
        homing: [[tube(0.62, 0), olive], [dome().translate(0.31, 0, 0), glass], [tube(0.05, 0.22, R + 0.004), yellow], [tube(0.05, -0.08, R + 0.004), yellow], [cross(0.1, 0.4, 0.12, Math.PI / 4), yellow], [cross(0.16, 0.46, -0.22, Math.PI / 4), yellow], [fire(0.36), flame]],
        // orbiter: blue, blunt at both ends, with a ring for a tail
        orbit: [[tube(0.46, 0), blue], [dome().translate(0.23, 0, 0), white], [tube(0.08, 0.02, R + 0.004), white], [cross(0.08, 0.33, -0.2), white], [new THREE.CylinderGeometry(0.17, 0.17, 0.1, 20, 1, true).rotateZ(Math.PI / 2).translate(-0.2, 0, 0), ring], [fire(0.3), flameB]],
    };
    const shell = new THREE.CylinderGeometry(0.34, 0.46, 0.2, 18).translate(0, 0.1, 0), lamp = new THREE.SphereGeometry(0.11, 10, 8).translate(0, 0.23, 0);
    const band = new THREE.CylinderGeometry(0.39, 0.41, 0.055, 18).translate(0, 0.12, 0);
    const make = (n, list, parts) => {
        for (let i = 0; i < n; i++) {
            const g = new THREE.Group();
            for (const [geo, mat] of parts) {
                const q = new THREE.Mesh(geo, mat);
                q.castShadow = mat.isMeshStandardMaterial === true;
                g.add(q);
            }
            g.visible = false;
            WG.group.add(g);
            list.push(g);
        }
    };
    // every slot can show any kind
    for (const k of ["front", "homing", "orbit"]) make(MAX_SHOTS, (WG.missiles[k] = []), KINDS[k]);
    WG.missiles.rear = WG.missiles.front;
    make(MAX_MINES, WG.mines, [[shell, dark], [band, red], [lamp, WG.lamp]]);
    scene.add(WG.group);
}
function updateWeaponsView() {
    if (!WG.group) return;
    for (const k of ["front", "homing", "orbit"]) for (const g of WG.missiles[k]) g.visible = false;
    shots.forEach((m, i) => {
        const g = WG.missiles[m.kind][i];
        g.visible = true;
        g.position.set(m.col, m.y * HS, m.row);
        g.rotation.set(0, -m.angle, 0);
        // the flame is always the last part
        g.children[g.children.length - 1].scale.x = 0.8 + Math.random() * 0.5;
    });
    WG.mines.forEach((g, i) => {
        const m = mines[i];
        g.visible = !!m;
        if (m) g.position.set(m.col, m.y * HS + 0.02, m.row);
    });
    const on = uTime.value % 0.7 < 0.35;
    WG.lamp.color.setRGB(on ? 8 : 0.5, on ? 0.4 : 0.03, on ? 0.2 : 0.02);
}
// heights are elevation units, like the rest of the effects
function spawnBlast(col, row, y, size) {
    for (let i = 0; i < 12 * size; i++)
        emit({ x: col + rnd(0.7), y: y * HS, z: row + rnd(0.7), vx: rnd(7 * size), vy: 0.6 + Math.random() * 2.4 * size, vz: rnd(7 * size), s: 0.25 * size, gs: 1.1 * size, a: 0.85, life: 0.25 + Math.random() * 0.4, c: [9, 2.6 + Math.random() * 2, 0.5], drag: 3 });
    for (let i = 0; i < 9 * size; i++)
        emit({ x: col + rnd(1), y: y * HS + 0.2, z: row + rnd(1), vx: rnd(3 * size), vy: 0.9 + Math.random() * 1.3, vz: rnd(3 * size), s: 0.35 * size, gs: 1.7 * size, a: 0.5, life: 0.9 + Math.random() * 0.9, c: [0.05, 0.048, 0.045], drag: 1.7 });
    spawnSparks(col, row, y + 0.5, Math.round(16 * size), 0, 0);
}
function spawnTrail(col, row, y) {
    emit({ x: col, y: y * HS - 0.2, z: row, vx: rnd(0.5), vy: 0.15, vz: rnd(0.5), s: 0.13, gs: 0.45, a: 0.4, life: 0.45 + Math.random() * 0.35, c: [0.75, 0.74, 0.72], drag: 1.5 });
}
function spawnBurn(col, row, y, fire) {
    if (fire) emit({ x: col + rnd(0.9), y: y * HS - 0.2, z: row + rnd(0.9), vx: rnd(0.6), vy: 1.2 + Math.random(), vz: rnd(0.6), s: 0.25, gs: 0.35, a: 0.8, life: 0.25 + Math.random() * 0.3, c: [8, 2.4, 0.4], drag: 1 });
    emit({ x: col + rnd(0.5), y: y * HS, z: row + rnd(0.5), vx: rnd(0.5), vy: 1 + Math.random() * 0.7, vz: rnd(0.5), s: 0.2, gs: fire ? 1.5 : 0.8, a: fire ? 0.5 : 0.35, life: 0.8 + Math.random() * 0.8, c: [0.05, 0.05, 0.05], drag: 1 });
}
function spawnDamageSmoke(o, bad) {
    const c = Math.cos(o.angle), s = Math.sin(o.angle), g = lerp(0.62, 0.16, Math.min(1, bad * 1.25));
    // drifts along with the car at first, so it hangs over the bonnet
    emit({ clear: true, x: o.col + c * 0.8 + rnd(0.4), y: altitude(o) * HS + 0.3, z: o.row + s * 0.8 + rnd(0.4), vx: o.vx * 0.7 + rnd(0.5), vy: 1 + Math.random() * 0.6, vz: o.vy * 0.7 + rnd(0.5), s: 0.22 + 0.16 * bad, gs: 0.8 + 0.9 * bad, a: 0.5 + 0.4 * bad, life: 0.9 + Math.random() * 0.6, c: [g, g, g], drag: 1.5 });
}
