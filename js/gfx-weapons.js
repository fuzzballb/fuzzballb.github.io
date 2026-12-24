"use strict";
// ── Weapons: models, explosions, trails ────────────────────────────────
const WG = { group: null, missiles: {}, mines: [], lamp: null };
function buildWeapons() {
    // the flash that lights up the scenery; only there when it can be needed
    if (!WG.flash) scene.add((WG.flash = new THREE.PointLight(0xff9a40, 0, 34, 1.7)));
    WG.flash.visible = weaponsOn;
    if (WG.group) return;
    WG.group = new THREE.Group();
    const std = (color, roughness, metalness) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const red = std(0xb3201a, 0.45, 0.1), dark = std(0x202326, 0.5, 0.7), black = std(0x08080a, 0.38, 0.25);
    const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.6, 0.9) });
    WG.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.4, 0.2) });
    const flameB = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 3.4, 9) });
    const ring = std(0x08080a, 0.38, 0.25);
    ring.side = THREE.DoubleSide;
    const glass = new THREE.MeshStandardMaterial({ color: 0x120605, roughness: 0.08, metalness: 0.2, emissive: 0xff2a10, emissiveIntensity: 1.6 });
    // nose along +x, like the cars; all three kinds are black and equally thick
    const R = 0.24, lay = (g) => g.rotateZ(-Math.PI / 2), tube = (len, x, r = R) => lay(new THREE.CylinderGeometry(r, r, len, 20)).translate(x, 0, 0);
    const dome = (r = R) => lay(new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    const cross = (len, span, x, turn = 0) => THREE.mergeGeometries([new THREE.BoxGeometry(len, span, 0.035), new THREE.BoxGeometry(len, 0.035, span)]).rotateX(turn).translate(x, 0, 0);
    const fire = (len) => new THREE.ConeGeometry(0.17, len, 10).rotateZ(Math.PI / 2).translate(-0.4 - len / 2, 0, 0);
    const KINDS = {
        // plain rocket, fired forwards or backwards: pointed
        front: [[tube(0.8, 0), black], [lay(new THREE.ConeGeometry(R, 0.42, 20)).translate(0.61, 0, 0), black], [cross(0.26, 0.86, -0.27), black], [fire(0.55), flame]],
        // seeker: round nose with a glowing eye, steering fins up front
        homing: [[tube(0.8, 0), black], [dome().translate(0.4, 0, 0), black], [dome(0.11).translate(0.56, 0, 0), glass], [cross(0.14, 0.72, 0.18, Math.PI / 4), black], [cross(0.24, 0.86, -0.28, Math.PI / 4), black], [fire(0.55), flame]],
        // orbiter: blunt, with a ring for a tail and a blue flame
        orbit: [[tube(0.6, 0), black], [dome().translate(0.3, 0, 0), black], [cross(0.1, 0.64, -0.3), black], [new THREE.CylinderGeometry(0.33, 0.33, 0.16, 24, 1, true).rotateZ(Math.PI / 2).translate(-0.3, 0, 0), ring], [fire(0.45), flameB]],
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

// ── Destroyed cars ─────────────────────────────────────────────────────
// The body is cut into chunks beforehand; blowing up hides the real car,
// throws the chunks and wheels about, and leaves a burnt-out shell.
const debris = [];
let charM = null;
function buildWreck(mo) {
    charM ||= new THREE.MeshStandardMaterial({ color: 0x0a0908, roughness: 0.95, metalness: 0.1, side: THREE.DoubleSide, emissive: 0xff3c08, emissiveIntensity: 0 });
    mo.root.updateMatrixWorld(true);
    const inv = mo.tilt.matrixWorld.clone().invert(), parts = [], box3 = new THREE.Box3(), m4 = new THREE.Matrix4();
    mo.body.traverse((q) => {
        if (!q.isMesh) return;
        const g = q.geometry.index ? q.geometry.toNonIndexed() : q.geometry.clone();
        g.applyMatrix4(m4.multiplyMatrices(inv, q.matrixWorld));
        g.computeBoundingBox();
        box3.union(g.boundingBox);
        parts.push([g, q.material]);
    });
    const lo = box3.min, size = box3.getSize(new V3()), low = lo.y + size.y * 0.42;
    const hulk = new THREE.Group(), chunks = new Map(), mats = new Map(), cell = (v, n) => clamp(Math.floor(v * n), 0, n - 1);
    for (const [g, mat] of parts) {
        const p = g.attributes.position, bins = new Map();
        for (let i = 0; i + 2 < p.count; i += 3) {
            const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
            // wavy borders, so the pieces look torn rather than sawn
            const tear = 0.06 * Math.sin(y * 17 + z * 11) + 0.04 * Math.sin(x * 23 + z * 7);
            const id = cell((x - lo.x) / size.x + tear, 4) * 3 + cell((z - lo.z) / size.z + tear, 3);
            for (const key of y < low + tear ? ["hulk", ...(y > low * 0.6 && id % 2 ? [id] : [])] : [id]) {
                if (!bins.has(key)) bins.set(key, []);
                bins.get(key).push(i, i + 1, i + 2);
            }
        }
        for (const [key, idx] of bins) {
            const n = new THREE.BufferGeometry();
            for (const k of ["position", "normal", "uv", "color"]) {
                const a = g.attributes[k];
                if (!a) continue;
                const out = new Float32Array(idx.length * a.itemSize);
                idx.forEach((v, j) => { for (let c = 0; c < a.itemSize; c++) out[j * a.itemSize + c] = a.getComponent(v, c); });
                n.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
            }
            if (key === "hulk") {
                hulk.add(mesh(n, charM));
                continue;
            }
            if (!mats.has(mat)) {
                const s = mat.clone(); // scorched, and visible from inside
                s.side = THREE.DoubleSide;
                s.color.multiplyScalar(0.55);
                if (s.emissive) s.emissiveIntensity = 0;
                mats.set(mat, s);
            }
            if (!chunks.has(key)) chunks.set(key, []);
            chunks.get(key).push(mesh(n, mats.get(mat)));
        }
        g.dispose();
    }
    hulk.visible = false;
    mo.tilt.add(hulk);
    const pieces = [], add = (g, at, r) => {
        g.scale.setScalar(M);
        g.visible = false;
        pieces.push({ g, at, r, v: new V3(), axis: new V3(), spin: 0, age: 0, col: 0, row: 0, pi: 0 });
    };
    for (const list of chunks.values()) {
        // turn about its own middle
        const b = new THREE.Box3(), g = new THREE.Group();
        for (const q of list) b.union(q.geometry.computeBoundingBox() || q.geometry.boundingBox);
        const at = b.getCenter(new V3());
        for (const q of list) {
            q.geometry.translate(-at.x, -at.y, -at.z);
            g.add(q);
        }
        add(g, at, 0.1);
    }
    for (const w of mo.wheels) {
        const g = new THREE.Group(), h = w.hub.clone(true);
        h.position.set(0, 0, 0);
        g.add(h);
        add(g, new V3(w.x, w.base, w.hub.position.z), w.base * M * 0.55);
    }
    return { hulk, pieces };
}
function blowUp(o) {
    const h = altitude(o), views = carViews().filter((m) => m.obj === o || m.obj === o.van);
    // fireball, then a column of black smoke
    for (let i = 0; i < 46; i++)
        emit({ x: o.col + rnd(1.6), y: h * HS + Math.random() * 0.6, z: o.row + rnd(1.6), vx: o.vx * 0.3 + rnd(13), vy: 1 + Math.random() * 6, vz: o.vy * 0.3 + rnd(13), s: 0.5, gs: 1.5 + Math.random() * 1.3, a: 0.9, life: 0.35 + Math.random() * 0.75, c: [10, 2.4 + Math.random() * 2.8, 0.45], drag: 3.2 });
    for (let i = 0; i < 28; i++)
        emit({ x: o.col + rnd(1.8), y: h * HS + 0.4, z: o.row + rnd(1.8), vx: o.vx * 0.2 + rnd(6), vy: 1.6 + Math.random() * 3.6, vz: o.vy * 0.2 + rnd(6), s: 0.6, gs: 2.6 + Math.random() * 1.4, a: 0.6, life: 1.4 + Math.random() * 1.6, c: [0.035, 0.032, 0.03], drag: 1.5 });
    spawnSparks(o.col, o.row, h + 1, 70, o.vx, o.vy);
    if (WG.flash) {
        WG.flash.position.set(o.col, h * HS + 1.6, o.row);
        WG.flash.intensity = 420;
    }
    for (const { obj, model } of views) if (model.wreck) throwPieces(obj, model.wreck, model.tilt);
}
function throwPieces(o, wreck, tilt) {
    tilt.updateWorldMatrix(true, false);
    for (const p of wreck.pieces) {
        p.g.position.copy(p.at).applyMatrix4(tilt.matrixWorld);
        tilt.getWorldQuaternion(p.g.quaternion);
        p.g.scale.setScalar(M);
        p.g.visible = true;
        const dx = p.g.position.x - o.col, dz = p.g.position.z - o.row, d = Math.hypot(dx, dz) || 1, k = 2 + Math.random() * 4.5;
        p.v.set(o.vx * 0.45 + (dx / d) * k + rnd(2), 3.5 + Math.random() * 5.5, o.vy * 0.45 + (dz / d) * k + rnd(2));
        p.axis.set(rnd(2), rnd(2), rnd(2)).normalize();
        p.spin = 5 + Math.random() * 11;
        p.age = 0;
        p.pi = o.pi;
        p.burns = Math.random() < 0.5;
        scene.add(p.g);
        if (!debris.includes(p)) debris.push(p);
    }
}
function clearWrecks() {
    for (const p of debris) p.g.removeFromParent();
    debris.length = 0;
    if (WG.flash) WG.flash.intensity = 0;
    for (const { model } of carViews()) showWreck(model, false);
}
function showWreck(mo, on) {
    mo.body.visible = !on;
    for (const w of mo.wheels) w.hub.visible = !on;
    if (mo.wreck) mo.wreck.hulk.visible = on;
}
const turnQ = new THREE.Quaternion();
function updateWrecks(dt) {
    for (const m of carViews()) {
        const on = m.obj.wreck > 0 && !!m.model.wreck;
        showWreck(m.model, on);
        for (const l of carLights) if (l.userData.car === m.obj) l.intensity = on ? 0 : BEAM;
    }
    if (charM) charM.emissiveIntensity = 0.05 + 0.04 * Math.sin(uTime.value * 23);
    if (WG.flash) WG.flash.intensity *= Math.exp(-dt * 7);
    for (let i = debris.length - 1; i >= 0; i--) {
        const p = debris[i], g = p.g;
        p.age += dt;
        // lies about for a while, then shrinks away
        if (p.age > 7) {
            g.removeFromParent();
            debris.splice(i, 1);
            continue;
        }
        if (p.age > 6) g.scale.setScalar(M * (7 - p.age));
        if (p.v.lengthSq() < 0.01) continue;
        p.v.y -= 12 * dt;
        g.position.addScaledVector(p.v, dt);
        g.quaternion.premultiply(turnQ.setFromAxisAngle(p.axis, p.spin * dt));
        p.col = g.position.x = clamp(g.position.x, 1, MAP_SIZE - 1);
        p.row = g.position.z = clamp(g.position.z, 1, MAP_SIZE - 1);
        locate(p);
        const floor = getTerrainHeight(p.col, p.row, p) * HS + p.r;
        if (g.position.y < floor) {
            g.position.y = floor;
            const hard = p.v.y < -1.2;
            p.v.set(p.v.x * 0.6, hard ? p.v.y * -0.38 : 0, p.v.z * 0.6);
            p.spin *= hard ? 0.6 : 0.3;
            if (!hard && Math.hypot(p.v.x, p.v.z) < 0.4) p.v.set(0, 0, 0);
        }
        if (p.burns && p.age < 1.6 && Math.random() < dt * 28) spawnBurn(p.col, p.row, g.position.y / HS, Math.random() < 0.5);
    }
}
