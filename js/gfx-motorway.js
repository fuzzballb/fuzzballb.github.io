"use strict";
// ── The motorway's furniture and its traffic ───────────────────────────
let trafficGroup = null, trafficKinds = null;
function buildMotorway(add, instances, tf, G, m, pools, dark) {
    const mt = tracksideMaterials(), bm = bridgeMaterials(), y = motor.z * HS, { x: X, x2: X2, half, half2, y0, y1 } = motor;
    // ── concrete barriers: the middle, the far side, and the near side where the track isn't
    const prof = [[0.24, -0.15], [0.24, 0.08], [0.1, 0.28], [0.055, 0.8], [-0.055, 0.8], [-0.1, 0.28], [-0.24, 0.08], [-0.24, -0.15]];
    const wall = (x, open) => {
        let run = [];
        const flush = () => {
            if (run.length > 1) add(stripGeo(run, 0.4), mt.jersey);
            run = [];
        };
        for (let z = y0; z <= y1 + 0.01; z += 1) {
            if (open && groundDist(x, z) < wallDist - 0.5) flush();
            else run.push(prof.map(([o, h]) => [x + o, y + h, z]));
        }
        flush();
    };
    const mid = X + wallDist + 0.25, far = X2 + half2 + 1.2;
    wall(mid);
    wall(far);
    wall(X - wallDist, true);
    // ── lamps along the middle, one arm for each side
    const H = 6.6, poles = [], arms = [], heads = [];
    for (let z = y0 + 9; z < y1 - 5; z += 21) {
        poles.push(tf(mid, y + H / 2 + 0.3, z));
        arms.push(tf(mid, y + H + 0.28, z));
        for (const s of [1, -1]) heads.push(tf(mid + s * 3.1, y + H + 0.2, z));
        pools.push([X + 1.5, z, 1], [X2, z, 1]);
    }
    instances(new THREE.CylinderGeometry(0.06, 0.1, H, 8), m.pole, poles);
    instances(new THREE.BoxGeometry(6.3, 0.07, 0.07), m.pole, arms);
    instances(new THREE.BoxGeometry(0.7, 0.08, 0.28), m.head, heads);
    // ── signs over the near side; the last one is the exit
    const exit = racePath[motor.to][1], enter = racePath[motor.from][1], W = 11.4, h = 5.1;
    [[exit - 14, 3], [(enter + exit) / 2 - 6, 1], [enter - 6, 0], [Math.min(y1 - 14, exit + 30), 2]].forEach(([z, k], q) => {
        if (q === 1 && exit - enter < 75) return;
        const st = [], grp = new THREE.Group();
        for (const x of [mid, X - wallDist - 0.5]) st.push(tubeBetween([x, y - 0.3, z], [x, y + h + 1.2, z], 0.12, 8));
        if (groundDist(X - wallDist - 0.5, z) < wallDist + 0.2) st[1] = tubeBetween([mid, y + h - 1.2, z], [mid - 2.2, y + h + 0.5, z], 0.07, 8); // no room for a leg: it hangs from the middle
        for (const e of [0.95, 0.05]) st.push(tubeBetween([mid, y + h + e, z], [X - wallDist - 0.5, y + h + e, z], 0.075, 8));
        grp.add(mesh(THREE.mergeGeometries(st), m.pole));
        const w = 10.4, g = new THREE.PlaneGeometry(w, w / 4), uv = g.attributes.uv;
        for (let i = 0; i < 4; i++) uv.setY(i, 1 - (k + 1 - uv.getY(i)) / 4);
        const sx = X - (k === 3 ? 4.6 : -1.5);
        grp.add(mesh(g.rotateY(Math.PI).translate(sx, y + h + 0.6, z - 0.16), m.sign), mesh(new THREE.BoxGeometry(w, w / 4, 0.06).translate(sx, y + h + 0.6, z - 0.1), m.pole));
        G.add(grp);
    });
    // ── tunnel mouths
    const T = MOTOR.tall, l = X - half - 0.9, r = X2 + half2 + 0.9, ml = X + half + 0.9, mr = X2 - half2 - 0.9, lights = [];
    for (const [z, s] of [[y0, -1], [y1, 1]]) {
        const f = new THREE.Shape([[l - 9, -2], [r + 5, -2], [r + 5, T + 1], [r + 1, T + 3], [l - 3, T + 3], [l - 9, T + 0.2]].map((p) => new THREE.Vector2(...p)));
        for (const [a, b] of [[l, ml], [mr, r]]) f.holes.push(new THREE.Path([[a, -1.9], [a, T - 0.8], [a + 0.9, T], [b - 0.9, T], [b, T - 0.8], [b, -1.9]].map((p) => new THREE.Vector2(...p))));
        add(new THREE.ExtrudeGeometry(f, { depth: 1.3, bevelEnabled: false }).translate(0, y, z - 0.65), bm.wall);
        for (const [a, b] of [[l, ml], [mr, r]]) {
            add(new THREE.BoxGeometry(b - a, T + 2, 14).translate((a + b) / 2, y + (T - 2) / 2, z + s * 7.3), GMhole(), false);
            for (let k = 0; k < 4; k++) for (const q of [0.3, 0.7]) lights.push(tf(lerp(a, b, q), y + T - 0.12, z + s * (1.6 + k * 2.3)));
        }
    }
    instances(new THREE.BoxGeometry(0.22, 0.06, 1), bm.lamp, lights);
    buildTraffic(dark);
}
const GMhole = () => (GW.tunnel ||= new THREE.MeshBasicMaterial({ color: 0x0b0a09, side: THREE.BackSide }));

// ── vehicles: one shape per kind, drawn all at once ────────────────────
// Forward is +x, sizes in metres. White in the colour attribute is paint
function vehicleGeo(id) {
    const body = [], lamps = [], P = [1, 1, 1], glass = [0.018, 0.024, 0.03], dark = [0.02, 0.02, 0.022], grey = [0.16, 0.165, 0.17], white = [0.62, 0.62, 0.6];
    const tint = (g, c) => {
        g = g.index ? g.toNonIndexed() : g;
        g.deleteAttribute("uv");
        const n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) a.set(c, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
    };
    // a side view, extruded across the car
    const slab = (pts, w, c, bevel = 0.07, taper = 0) => {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))), { depth: w - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -w / 2 + bevel), p = g.attributes.position;
        if (taper) {
            const lo = Math.min(...pts.map((q) => q[1])), hi = Math.max(...pts.map((q) => q[1]));
            for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - taper * clamp((p.getY(i) - lo) / (hi - lo), 0, 1)));
            g.computeVertexNormals();
        }
        body.push(tint(g, c));
    };
    const box = (x, y, z, l, h, w, c) => body.push(tint(new THREE.BoxGeometry(l, h, w).translate(x, y, z), c));
    const wheels = (xs, r, w) => {
        for (const x of xs) for (const s of [1, -1]) {
            body.push(tint(new THREE.CylinderGeometry(r, r, 0.22, 18).rotateX(Math.PI / 2).translate(x, r, s * (w / 2 - 0.1)), dark));
            body.push(tint(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.24, 12).rotateX(Math.PI / 2).translate(x, r, s * (w / 2 - 0.1)), [0.34, 0.35, 0.36]));
        }
    };
    const lamp = (x, y, z, h, w, c) => lamps.push(tint(new THREE.BoxGeometry(0.05, h, w).translate(x, y, z), c));
    const pair = (x, y, z, h, w, c) => [1, -1].forEach((s) => lamp(x, y, s * z, h, w, c));
    const F = [1, 0.93, 0.78], R = [0.75, 0.02, 0.015];
    if (id === "hatch" || id === "estate") {
        const e = id === "estate", L = e ? 4.7 : 4.05, a = -L / 2, b = L / 2, w = 1.8;
        slab([[a, 0.32], [b, 0.3], [b, 0.62], [b - 0.25, 0.78], [b - 1.15, 0.95], [a + 0.1, 0.98], [a, 0.8]], w, P, 0.09);
        const back = e ? a + 0.12 : a + 0.15;
        slab([[b - 1.2, 0.93], [b - 2.05, 1.42], [back + 0.42, 1.43], [back, 0.95]], w - 0.16, glass, 0.05, 0.17);
        slab([[b - 1.98, 1.41], [b - 2.2, 1.48], [back + 0.6, 1.49], [back + 0.38, 1.41]], w - 0.42, P, 0.03);
        // pillars break up the windows
        for (const x of e ? [b - 2.55, b - 3.55] : [b - 2.6]) for (const s of [1, -1]) body.push(tint(new THREE.BoxGeometry(0.1, 0.52, 0.03).rotateX(s * -0.28).translate(x, 1.17, s * (w / 2 - 0.135)), dark));
        box(0, 0.3, 0, L - 0.4, 0.14, w - 0.12, dark);
        box(b + 0.0, 0.48, 0, 0.06, 0.16, 1.1, dark);
        box(b - 1.35, 1.0, w / 2 + 0.08, 0.16, 0.13, 0.2, P);
        box(b - 1.35, 1.0, -w / 2 - 0.08, 0.16, 0.13, 0.2, P);
        box(a - 0.01, 0.6, 0, 0.03, 0.12, 0.52, [0.6, 0.5, 0.08]);
        wheels([b - 0.82, a + 0.8], 0.33, w);
        pair(b - 0.03, 0.68, 0.66, 0.14, 0.34, F);
        pair(a - 0.02, 0.82, 0.7, 0.2, 0.24, R);
    } else if (id === "van") {
        const a = -2.75, b = 2.75, w = 2.02;
        slab([[a, 0.38], [b, 0.36], [b, 0.95], [b - 0.75, 1.22], [b - 1.5, 2.12], [b - 1.95, 2.3], [a + 0.05, 2.34], [a, 2.2]], w, P, 0.09);
        slab([[b - 0.82, 1.24], [b - 1.5, 2.04], [b - 1.56, 2.04], [b - 0.95, 1.2]], w - 0.3, glass, 0.02);
        for (const s of [1, -1]) slab([[b - 1.05, 1.24], [b - 1.6, 1.95], [b - 2.3, 1.95], [b - 2.3, 1.24]], 0.03, glass, 0.005), body[body.length - 1].translate(0, 0, s * (w / 2 + 0.005));
        box(0, 0.36, 0, 5.1, 0.16, w - 0.12, dark);
        box(b, 0.52, 0, 0.08, 0.26, w - 0.2, dark);
        box(a - 0.005, 1.3, 0, 0.02, 1.7, 0.03, dark);
        for (const s of [1, -1]) box(b - 1.2, 1.38, s * (w / 2 + 0.14), 0.16, 0.34, 0.22, dark);
        box(a - 0.02, 0.62, 0, 0.03, 0.12, 0.52, [0.6, 0.5, 0.08]);
        wheels([b - 0.95, a + 1.1], 0.36, w);
        pair(b - 0.02, 0.86, 0.78, 0.2, 0.28, F);
        pair(a - 0.02, 1.05, 0.93, 0.46, 0.14, R);
    } else if (id === "coach") {
        const a = -5.8, b = 5.8, w = 2.5;
        slab([[a, 0.4], [b, 0.4], [b + 0.02, 1.2], [b - 0.25, 3.25], [b - 0.5, 3.45], [a + 0.15, 3.45], [a, 3.2]], w, P, 0.12);
        for (const s of [1, -1]) box(-0.1, 2.35, s * (w / 2 + 0.002), 10.6, 1.05, 0.02, glass), box(0, 1.2, s * (w / 2 + 0.004), 11, 0.1, 0.02, grey);
        for (let k = 0; k < 7; k++) for (const s of [1, -1]) box(-4.4 + k * 1.5, 2.35, s * (w / 2 + 0.012), 0.07, 1.05, 0.02, dark);
        slab([[b + 0.02, 1.35], [b - 0.16, 3.0], [b - 0.22, 3.0], [b - 0.04, 1.35]], w - 0.2, glass, 0.01);
        box(a - 0.01, 2.5, 0, 0.03, 0.9, 2, glass);
        box(0, 0.4, 0, 11.2, 0.2, w - 0.14, dark);
        for (const s of [1, -1]) box(b + 0.12, 2.6, s * 1.2, 0.18, 0.5, 0.2, dark);
        wheels([b - 2.3, a + 2.2, a + 3.35], 0.5, w);
        pair(b + 0.03, 0.85, 0.95, 0.2, 0.36, F);
        pair(a - 0.02, 1.2, 1.1, 0.5, 0.16, R);
    } else {
        // tractor unit and trailer; the firm's colour is on the trailer
        const b = 7.25, a = -7.25, w = 2.5;
        slab([[b - 2.15, 0.6], [b, 0.5], [b, 1.6], [b - 0.2, 2.95], [b - 0.55, 3.2], [b - 1.6, 3.75], [b - 2.15, 3.8]], w - 0.06, white, 0.1);
        slab([[b + 0.015, 1.65], [b - 0.13, 2.7], [b - 0.2, 2.7], [b - 0.06, 1.65]], w - 0.3, glass, 0.01);
        for (const s of [1, -1]) box(b - 0.95, 2.1, s * (w / 2 - 0.025), 1, 0.8, 0.02, glass), box(b - 0.2, 2.25, s * (w / 2 + 0.16), 0.16, 0.7, 0.24, dark);
        box(b + 0.01, 1.05, 0, 0.06, 0.7, 1.9, dark);
        slab([[a, 1.15], [b - 2.55, 1.15], [b - 2.55, 3.95], [a, 3.95]], w, P, 0.03);
        for (const s of [1, -1]) box(-1.3, 1.17, s * (w / 2 + 0.003), 11.6, 0.1, 0.02, grey), box(-1, 0.72, s * (w / 2 - 0.08), 4.6, 0.5, 0.05, grey);
        box(a - 0.01, 2.55, 0, 0.03, 2.6, 0.05, dark);
        box(0, 0.98, 0, 14, 0.24, 1.2, dark);
        box(a + 0.05, 0.55, 0, 0.1, 0.14, 2.3, [0.5, 0.05, 0.03]);
        wheels([b - 1.25, b - 4.1, a + 1.1, a + 2.3, a + 3.5], 0.5, w);
        pair(b + 0.03, 0.75, 0.95, 0.22, 0.36, F);
        pair(a - 0.03, 1.0, 1.05, 0.16, 0.34, R);
    }
    const done = (l) => THREE.mergeGeometries(l).scale(M, M, M);
    return { body: done(body.map((g) => (g.index ? g.toNonIndexed() : g))), lamps: done(lamps) };
}
function buildTraffic(dark) {
    if (!trafficKinds) {
        const paint = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.08, vertexColors: true, envMapIntensity: 1.1 });
        paint.onBeforeCompile = (sh) => {
            sh.vertexShader = sh.vertexShader.replace("#include <color_vertex>", "vColor = mix(color.rgb, instanceColor.rgb, step(.99, color.r)*step(.99,color.b));");
        };
        const glow = new THREE.MeshBasicMaterial({ vertexColors: true }), c = makeCanvas(128, 64), g = c.getContext("2d"), im = g.createImageData(128, 64);
        // headlights on the road ahead, bright near the bumper
        for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
            const f = x / 127, w = 0.16 + f * 0.8, s = Math.abs(y / 31.5 - 1) / w, v = Math.max(0, 1 - s * s) * Math.pow(1 - f, 1.5) * smooth(0, 0.07, f) * 255;
            im.data.set([v, v * 0.88, v * 0.68, 255], (y * 128 + x) * 4);
        }
        g.putImageData(im, 0, 0);
        const beam = new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
        beam.color.setScalar(0.42);
        trafficGroup = new THREE.Group();
        trafficKinds = {};
        for (const t of VEHICLES) {
            const geo = vehicleGeo(t.id), k = (trafficKinds[t.id] = { body: new THREE.InstancedMesh(geo.body, paint, 40), lamps: new THREE.InstancedMesh(geo.lamps, glow, 40), beam: new THREE.InstancedMesh(new THREE.PlaneGeometry(11, 5.6).rotateX(-Math.PI / 2).translate(t.len / 2 + 5.5, 0.05, 0), beam, 40) });
            for (let i = 0; i < 40; i++) k.body.setColorAt(i, new THREE.Color(1, 1, 1));
            for (const q of [k.body, k.lamps, k.beam]) {
                q.frustumCulled = false; // they move; the few there are cost little
                trafficGroup.add(q);
            }
            k.body.castShadow = k.body.receiveShadow = true;
            k.glow = glow;
        }
        scene.add(trafficGroup);
    }
    trafficKinds.hatch.glow.color.setScalar(dark ? 7 : 0.75);
    for (const t of VEHICLES) trafficKinds[t.id].beam.visible = dark;
}
const tM = new THREE.Matrix4(), tQ = new THREE.Quaternion(), tY = new THREE.Vector3(0, 1, 0), tP = new THREE.Vector3(), tS = new THREE.Vector3(1, 1, 1), tC = new THREE.Color();
function drawTraffic() {
    if (!trafficKinds) return;
    trafficGroup.visible = !!motor && traffic.length > 0;
    if (!trafficGroup.visible) return;
    const count = {};
    for (const t of traffic) {
        const k = trafficKinds[t.type.id], i = (count[t.type.id] = (count[t.type.id] ?? -1) + 1);
        tM.compose(tP.set(t.col, motor.z * HS, t.row), tQ.setFromAxisAngle(tY, -t.angle), tS);
        for (const q of [k.body, k.lamps, k.beam]) q.setMatrixAt(i, tM);
        k.body.setColorAt(i, tC.set(t.paint));
    }
    for (const t of VEHICLES) {
        const k = trafficKinds[t.id], n = (count[t.id] ?? -1) + 1;
        for (const q of [k.body, k.lamps, k.beam]) {
            q.count = n;
            q.instanceMatrix.needsUpdate = true;
        }
        k.body.instanceColor.needsUpdate = true;
    }
}
