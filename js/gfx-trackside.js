"use strict";
// ── Barriers, tyre walls, stands, gantry and spectators ────────────────
let sideGroup = null, gantryLamps = [], flagMesh = null, flagIdx = [];
const TS = {};
function tracksideMaterials() {
    if (TS.rail) return TS;
    const S = 256, n = tileNoise(S, 8, 5, 401), n2 = tileNoise(S, 3, 4, 402), cv = makeCanvas(S), g = cv.getContext("2d"), im = g.createImageData(S, S);
    for (let i = 0; i < n.length; i++) {
        const st = smooth(0.62, 0.78, n2[i] * 0.6 + n[(i * 5) % n.length] * 0.4), v = 168 + n[i] * 60;
        im.data.set([lerp(v, 120, st), lerp(v * 1.0, 84, st), lerp(v * 1.02, 58, st), 255], i * 4);
    }
    g.putImageData(im, 0, 0);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    TS.rail = std({ map: canvasTex(cv, { repeat: true }), roughness: 0.42, metalness: 0.72, side: THREE.DoubleSide });
    TS.wood = std({ map: TS.rail.map, color: 0x8a5f38, roughness: 0.9, side: THREE.DoubleSide });
    TS.jersey = std({ color: 0xb4b0a6, roughness: 0.92, side: THREE.DoubleSide });
    TS.straw = std({ color: 0xc9a045, roughness: 1 });
    TS.post = std({ color: 0x6d6a63, roughness: 0.6, metalness: 0.5 });
    TS.tyre = std({ color: 0xffffff, roughness: 0.85 });
    TS.steel = std({ color: 0x9a9da2, roughness: 0.4, metalness: 0.85 });
    TS.dark = std({ color: 0x1a1b1e, roughness: 0.6 });
    TS.concrete = std({ color: 0x9a968e, roughness: 0.9 });
    TS.seat = std({ color: 0x24508f, roughness: 0.6 });
    TS.roof = std({ color: 0xe6e6e2, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });
    // adverts for things that don't exist
    const ads = [["TREACLE TYRES", "#f2c21b", "#15161a"], ["SKID OIL", "#b3161b", "#ffffff"], ["PIGLET FUEL", "#f3f1ea", "#c42b62"], ["NORTHLINE", "#12355f", "#ffffff"], ["OLDGATE BRAKES", "#17181b", "#f28a1c"], ["SUPER SKIDDERS", "#e9e7df", "#b3161b"], ["MOLE & SONS TARMAC", "#2f6b3a", "#ffffff"], ["WOBBLE SPRINGS", "#e4572e", "#ffffff"]];
    const ac = makeCanvas(1024, 1024), a = ac.getContext("2d");
    ads.forEach(([t, bg, fg], i) => {
        a.fillStyle = bg;
        a.fillRect(0, i * 128, 1024, 128);
        a.fillStyle = fg;
        a.font = 'italic 700 104px "Barlow Condensed","Arial Narrow",sans-serif';
        a.textAlign = "center";
        a.textBaseline = "middle";
        a.fillText(t, 512, i * 128 + 70, 960);
        a.fillStyle = "rgba(60,48,34,.12)";
        a.fillRect(0, i * 128 + 100, 1024, 28);
    });
    TS.ads = std({ map: canvasTex(ac), roughness: 0.55 });
    TS.adBack = std({ color: 0x8d8a82, roughness: 0.8, side: THREE.BackSide });
    // people sway and cheer a little, each on their own beat
    TS.crowd = std({ roughness: 0.85, vertexColors: true });
    TS.crowd.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>
float ph = instanceMatrix[3].x*7.3+instanceMatrix[3].z*3.1; float ex = step(.6,fract(ph*.37));
transformed.y += abs(sin(uTime*(3.2+fract(ph)*2.)+ph))*.07*ex*step(.3,position.y); transformed.x += sin(uTime*1.3+ph)*.03*position.y;`)
            .replace("#include <color_vertex>", "vColor = mix(color.rgb, instanceColor.rgb, step(.99, color.r)*step(.99,color.b));");
    };
    return TS;
}
function personGeo() {
    const part = (g, c) => {
        g = g.index ? g.toNonIndexed() : g;
        const n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) a.set(c, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
    };
    const skin = [0.55, 0.32, 0.22], jean = [0.06, 0.08, 0.14], g = [];
    for (const s of [-1, 1]) {
        g.push(part(new THREE.CylinderGeometry(0.075, 0.06, 0.8, 6).translate(0, 0.4, s * 0.09), jean));
        g.push(part(new THREE.CylinderGeometry(0.05, 0.045, 0.56, 5).rotateX(s * -0.25).translate(0.03, 1.1, s * 0.27), [1, 1, 1]));
    }
    g.push(part(new THREE.CapsuleGeometry(0.17, 0.36, 3, 8).scale(0.72, 1, 1.12).translate(0, 1.1, 0), [1, 1, 1]));
    g.push(part(new THREE.SphereGeometry(0.115, 8, 7).scale(1, 1.15, 0.95).translate(0.01, 1.58, 0), skin));
    g.push(part(new THREE.SphereGeometry(0.122, 8, 5, 0, 6.3, 0, 1.5).translate(-0.015, 1.61, 0), [0.07, 0.045, 0.03]));
    const m = THREE.mergeGeometries(g);
    m.scale(M, M, M);
    m.userData.keep = true;
    return m;
}
// ribbon mesh from rows of points
function stripGeo(rows, uvScale = 1) {
    const n = rows[0].length, p = [], u = [], ix = [];
    rows.forEach((r, i) => r.forEach((q, j) => {
        p.push(q[0], q[1], q[2]);
        u.push(i * uvScale, j / (n - 1));
    }));
    for (let i = 0; i < rows.length - 1; i++)
        for (let j = 0; j < n - 1; j++) {
            const a = i * n + j;
            ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
}

function buildTrackside() {
    if (sideGroup) disposeTree(sideGroup);
    const mat = tracksideMaterials(), G = (sideGroup = new THREE.Group()), n = racePath.length, r = rng(currentLevel.seed + 9);
    keepClear.length = 0;
    const at = (i, off) => {
        i = ((i % n) + n) % n;
        return [racePath[i][0] + pathN[i][0] * off, racePath[i][1] + pathN[i][1] * off];
    };
    const add = (g, m, cast = true) => {
        const q = new THREE.Mesh(g, m);
        q.castShadow = cast;
        q.receiveShadow = true;
        G.add(q);
        return q;
    };
    const instances = (geo, m, list, colors, whole = false) => {
        if (!list.length) return null;
        if (!whole) {
            for (const c of byCell(list)) instances(geo, m, c.map((i) => list[i]), colors && c.map((i) => colors[i]), true);
            return null;
        }
        const q = new THREE.InstancedMesh(geo, m, list.length);
        list.forEach((x, i) => q.setMatrixAt(i, x));
        if (colors) colors.forEach((c, i) => q.setColorAt(i, c));
        q.castShadow = q.receiveShadow = true;
        q.computeBoundingSphere();
        G.add(q);
        return q;
    };
    const tf = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, "YXZ")), new V3(sx, sy, sz));

    // ── guard rails: a W-beam that follows the wall line exactly
    // room for a barrier here? Bridges have their own; the railway gets a gap
    const clearOf = (i, x, z, slack) => !deckAt[i % n] && groundDist(x, z) > wallDist - slack && (!rail || Math.abs(x - rail.x) > 3.9) && !byMotorway(x, wallDist - motor?.half - 0.4);
    // the pit lane brings its own walls
    const atPit = (i, side) => pit && side === pit.side && pitDs(i * pathStep) < PIT.len;
    const posts = [], bales = [], tyres = [], tyreCols = [], boards = [];
    const wall = currentLevel.look.wall, straw = wall === "wood";
    const prof = wall === "concrete" ? [[0.2, -0.1], [0.2, 0.08], [0.09, 0.26], [0.04, 0.72], [-0.14, 0.72], [-0.2, -0.1]] : straw ? [[0.02, 0.26], [0.05, 0.27], [0.05, 0.62], [0.02, 0.63]] : [[0, 0.32], [0.045, 0.36], [0.05, 0.41], [0, 0.47], [0.05, 0.53], [0.045, 0.58], [0, 0.62]];
    for (const side of [1, -1]) {
        let run = [], runIdx = [];
        const flush = () => {
            if (run.length > 3) {
                add(stripGeo(run, 0.22), wall === "concrete" ? mat.jersey : straw ? mat.wood : mat.rail);
                if (wall !== "concrete") for (let k = 1; k < run.length; k += 3) {
                    const [x, , z] = run[k][0];
                    posts.push(tf(x + pathN[runIdx[k] % n][0] * side * 0.05, worldY(x, z) + 0.2, z + pathN[runIdx[k] % n][1] * side * 0.05, -Math.atan2(pathT[runIdx[k] % n][1], pathT[runIdx[k] % n][0])));
                }
            }
            run = [];
            runIdx = [];
        };
        let last = null;
        for (let i = 0; i <= n; i += 2) {
            const [x, z] = at(i, side * wallDist);
            const ok = clearOf(i, x, z, 0.12) && !atPit(i, side) && x > 1 && z > 1 && x < 199 && z < 199;
            if (!ok) {
                flush();
                last = null;
                continue;
            }
            if (last && Math.hypot(x - last[0], z - last[1]) < 0.35 && i < n) continue;
            last = [x, z];
            const y = worldY(x, z), nx = pathN[i % n][0] * side, nz = pathN[i % n][1] * side;
            run.push(prof.map(([o, h]) => [x - nx * o, y + h * 0.95, z - nz * o]));
            runIdx.push(i);
        }
        flush();
        // tyre walls on the outside of real corners, adverts along the straights
        let acc = 0;
        for (let i = 0; i < n; i++) {
            const k = pathCurv[i], outside = -Math.sign(k) === side;
            const [x, z] = at(i, side * (wallDist - 0.32));
            if (!clearOf(i, x, z, 0.45) || atPit(i, side)) continue;
            if (outside && Math.abs(k) > 0.03 && ramps.every((l) => Math.abs(l / pathStep - i) > 14)) {
                acc += pathStep * (1 + Math.abs(k) * wallDist);
                while (acc > (straw ? 1.05 : 0.52)) {
                    acc -= straw ? 1.05 : 0.52;
                    const y = worldY(x, z), band = Math.floor(i / 7) % 2;
                    if (straw) {
                        for (let h = 0; h < 2; h++) bales.push(tf(x, y + 0.17 + h * 0.35, z, -Math.atan2(pathT[i][1], pathT[i][0]) + (r() - 0.5) * 0.25));
                        continue;
                    }
                    for (let h = 0; h < 3; h++) {
                        tyres.push(tf(x + (r() - 0.5) * 0.05, y + 0.09 + h * 0.175, z + (r() - 0.5) * 0.05, r() * 6));
                        tyreCols.push(new THREE.Color().setRGB(...(h === 1 ? (band ? [0.55, 0.03, 0.03] : [0.7, 0.7, 0.68]) : [0.022, 0.022, 0.024])));
                    }
                }
            }
        }
    }
    const pg = new THREE.BoxGeometry(0.07, 0.95, 0.09);
    instances(pg, straw ? mat.wood : mat.post, posts);
    instances(new THREE.BoxGeometry(0.98, 0.35, 0.46), mat.straw, bales);
    instances(new THREE.TorusGeometry(0.17, 0.088, 8, 14).rotateX(Math.PI / 2), mat.tyre, tyres, tyreCols);

    // ── adverts on frames behind the rail
    const bd = [];
    for (let i = 14, skip = 0; i < n; i += 2) {
        if (skip-- > 0) continue;
        if (Math.abs(pathCurv[i]) > 0.014 || r() < 0.4 || deckNear(i, 6)) continue;
        const side = r() < 0.5 ? 1 : -1, [x, z] = at(i, side * (wallDist + 0.75));
        if (roadDist(x, z) < wallDist + 0.6 || !between(x, 4, 196) || !between(z, 4, 196) || worldY(x, z) < terrU.uWaterY.value + 0.2) continue;
        const a = -Math.atan2(pathT[i][1], pathT[i][0]) + (side > 0 ? Math.PI : 0), k = (r() * 8) | 0;
        const g = new THREE.PlaneGeometry(5.4, 0.78), uv = g.attributes.uv;
        for (let q = 0; q < 4; q++) uv.setY(q, 1 - (k + 1 - uv.getY(q)) / 8);
        const lo = Math.min(worldY(...at(i - 5, side * (wallDist + 0.75))), worldY(...at(i + 5, side * (wallDist + 0.75))));
        g.rotateY(a).translate(x, Math.max(lo, worldY(x, z) - 0.25) + 0.86, z);
        bd.push(g);
        keepClear.push([x, z, 2.6]);
        for (const e of [-2.4, 0, 2.4]) boards.push(tf(x + pathT[i][0] * e + pathN[i][0] * side * 0.05, lo + 0.45, z + pathT[i][1] * e + pathN[i][1] * side * 0.05, 0, 1, 1.35, 1));
        skip = 9;
    }
    if (bd.length) {
        const g = THREE.mergeGeometries(bd);
        add(g, mat.ads);
        add(g, mat.adBack);
    }
    instances(new THREE.BoxGeometry(0.06, 0.95, 0.06), mat.dark, boards);

    // ── start gantry with the race lights
    const cp = checkpoints[0], gx = cp.col, gz = cp.row, ga = -Math.atan2(pathT[cp.idx][1], pathT[cp.idx][0]);
    const gantry = new THREE.Group(), sp = wallDist + 0.55, H = 4.3, reach = (s) => s * (sp + pitExt(cp.idx * pathStep, s));
    const y0 = worldY(gx, gz), tr = [];
    const truss = (a, b, w) => {
        const A = new V3(...a), d = new V3(...b).sub(A), L = d.length(), k = Math.round(L / 0.7), up = Math.abs(d.y) > L * 0.7;
        const c = up ? [[w, 0, w], [-w, 0, w], [w, 0, -w], [-w, 0, -w]] : [[w, w, 0], [-w, w, 0], [w, -w, 0], [-w, -w, 0]];
        const P = (q, t) => [A.x + d.x * t + q[0], A.y + d.y * t + q[1], A.z + d.z * t + q[2]];
        for (const q of c) tr.push(tubeBetween(P(q, 0), P(q, 1), 0.035, 6));
        for (let i = 0; i < k; i++) for (const [m, o] of [[0, 1], [1, 3], [3, 2], [2, 0]]) tr.push(tubeBetween(P(c[i % 2 ? m : o], i / k), P(c[i % 2 ? o : m], (i + 1) / k), 0.016, 4));
    };
    for (const s of [1, -1]) {
        const q = reach(s), [px, pz] = at(cp.idx, q), dy = worldY(px, pz) - y0;
        truss([0, dy - 0.2, q], [0, H + 0.25, q], 0.17);
        gantry.add(mesh(new THREE.BoxGeometry(0.9, 0.35, 0.9).translate(0, dy + 0.05, q), mat.concrete));
        keepClear.push([px, pz, 2.2]);
    }
    truss([0, H, reach(-1)], [0, H, reach(1)], 0.2);
    gantry.add(mesh(THREE.mergeGeometries(tr), mat.steel));
    const bc = makeCanvas(2048, 160), b = bc.getContext("2d");
    b.fillStyle = "#b3161b";
    b.fillRect(0, 0, 2048, 160);
    for (let i = 0; i < 64; i++) for (const yy of [0, 142]) {
        b.fillStyle = (i + (yy ? 1 : 0)) % 2 ? "#111" : "#f2f2ee";
        b.fillRect(i * 32, yy, 32, 18);
    }
    b.fillStyle = "#fff";
    b.font = 'italic 700 108px "Barlow Condensed","Arial Narrow",sans-serif';
    b.textAlign = "center";
    b.textBaseline = "middle";
    for (const [t, x] of [["START / FINISH", 380], ["SUPER SKIDDERS", 1024], [currentLevel.name, 1668]]) b.fillText(t, x, 86, 600);
    const bm = new THREE.MeshStandardMaterial({ map: canvasTex(bc, { once: true }), roughness: 0.6 });
    for (const s of [1, -1]) {
        const q = mesh(new THREE.PlaneGeometry(sp * 1.9, sp * 0.148).rotateY((s * Math.PI) / 2), bm);
        q.position.set(s * 0.24, H + 0.05, 0);
        gantry.add(q);
    }
    gantryLamps = [];
    const pod = [];
    for (let i = 0; i < 3; i++) {
        pod.push(new THREE.BoxGeometry(0.22, 1.05, 0.56).translate(-0.3, H - 1.1, (i - 1) * 0.72));
        for (const [yy, col] of [[-0.86, 0xff1508], [-1.34, 0x18ff4a]]) {
            const m = new THREE.MeshStandardMaterial({ color: 0x140404, roughness: 0.25, emissive: col, emissiveIntensity: 0 });
            const l = new THREE.Mesh(new THREE.SphereGeometry(0.175, 20, 12).scale(0.4, 1, 1), m);
            l.position.set(-0.42, H + yy, (i - 1) * 0.72);
            gantry.add(l);
            gantryLamps.push({ m, i, red: yy > -1 });
        }
    }
    gantry.add(mesh(THREE.mergeGeometries(pod), mat.dark));
    gantry.position.set(gx, y0, gz);
    gantry.rotation.y = ga;
    G.add(gantry);

    // ── grandstand opposite the grid
    const people = [], shirts = [], pcol = () => new THREE.Color().setHSL([0.0, 0.02, 0.58, 0.6, 0.11, 0.33, 0.62][(r() * 7) | 0], r() < 0.55 ? 0.08 : 0.35 + r() * 0.35, 0.05 + Math.pow(r(), 1.6) * 0.5);
    const person = (x, y, z, a) => {
        const s = 0.92 + r() * 0.16;
        people.push(tf(x, y, z, a, s, s * (0.94 + r() * 0.12), s));
        shirts.push(pcol());
    };
    const standAt = (i0, len, rows) => {
        let best = null;
        for (const s of [1, -1]) {
            let ok = 1e9;
            for (let o = -len / 2; o <= len / 2; o += 2) for (const e of [1.6, 5.5]) {
                const [x, z] = at(i0 + Math.round(o / pathStep), s * (wallDist + e));
                ok = Math.min(ok, roadDist(x, z) - wallDist - e * 0.8, x - 6, z - 6, 194 - x, 194 - z);
            }
            if (ok > 0 && (!best || ok > best.ok)) best = { s, ok };
        }
        if (!best) return;
        const i = ((i0 % n) + n) % n, s = best.s, base = at(i, s * (wallDist + 1.7)), a = -Math.atan2(pathT[i][1], pathT[i][0]) + (s < 0 ? Math.PI : 0);
        // local: +x along, +z away from the track
        const y = Math.max(...[-len / 2, 0, len / 2].map((o) => worldY(base[0] + pathT[i][0] * o, base[1] + pathT[i][1] * o))) + 0.35, grp = new THREE.Group();
        const conc = [], seat = [], st = [], rf = [], D = 0.62, R = 0.36;
        for (let k = 0; k < rows; k++) {
            conc.push(new THREE.BoxGeometry(len, 3 + k * R, D).translate(0, k * R - 1.5 - (k * R) / 2, k * D));
            seat.push(new THREE.BoxGeometry(len - 0.3, 0.06, 0.26).translate(0, (k + 0.0) * R + 0.24, k * D + 0.13), new THREE.BoxGeometry(len - 0.3, 0.2, 0.04).translate(0, k * R + 0.35, k * D + 0.27));
        }
        const topY = rows * R + 2.1, back = rows * D + 0.2;
        for (let q = 0; q <= 4; q++) {
            const x = lerp(-len / 2 + 0.2, len / 2 - 0.2, q / 4);
            st.push(tubeBetween([x, -1, back], [x, topY + 0.35, back], 0.07), tubeBetween([x, topY + 0.35, back], [x, topY - 0.05, -0.6], 0.05), tubeBetween([x, topY - 1.1, back], [x, topY + 0.18, back * 0.45], 0.035));
        }
        st.push(tubeBetween([-len / 2, 0.75, -0.42], [len / 2, 0.75, -0.42], 0.025), tubeBetween([-len / 2, 0.4, -0.42], [len / 2, 0.4, -0.42], 0.02));
        rf.push(new THREE.PlaneGeometry(len + 0.6, back + 1.3, 24, 1).rotateX(-Math.PI / 2).rotateX(-0.4 / (back + 0.6)).translate(0, topY + 0.22, back / 2 - 0.35));
        rf.push(new THREE.PlaneGeometry(len, topY - rows * R + 0.2).translate(0, (topY + rows * R) / 2, back + 0.05));
        for (const [gs, m] of [[conc, mat.concrete], [seat, mat.seat], [st, mat.steel], [rf, mat.roof]]) grp.add(mesh(THREE.mergeGeometries(gs), m));
        const adG = new THREE.PlaneGeometry(len, 0.62), uv = adG.attributes.uv, k = (r() * 8) | 0;
        for (let q = 0; q < 4; q++) uv.setY(q, 1 - (k + 1 - uv.getY(q)) / 8);
        grp.add(mesh(adG.rotateY(Math.PI).translate(0, -0.1, -0.325), mat.ads));
        grp.position.set(base[0], y, base[1]);
        grp.rotation.y = a;
        G.add(grp);
        for (let q = -2; q <= 2; q++) keepClear.push([base[0] + (pathT[i][0] * q * len) / 5 + pathN[i][0] * s * back * 0.5, base[1] + (pathT[i][1] * q * len) / 5 + pathN[i][1] * s * back * 0.5, back * 0.75 + 1]);
        const c = Math.cos(a), sn = Math.sin(a);
        for (let k2 = 0; k2 < rows; k2++) for (let x = -len / 2 + 0.4; x < len / 2 - 0.3; x += 0.42) if (r() < 0.8) {
            const lx = x + (r() - 0.5) * 0.12, lz = k2 * D + 0.05;
            person(base[0] + lx * c + lz * sn, y + k2 * R - (r() < 0.65 ? 0.3 : 0), base[1] - lx * sn + lz * c, a + Math.PI / 2 + (r() - 0.5) * 0.7);
        }
    };
    standAt(cp.idx - 8, 17, 7);
    // a second, smaller stand on the sharpest corner away from the start
    let bi = 0, bk = 0;
    for (let i = Math.round(n * 0.25); i < n * 0.8; i++) if (Math.abs(pathCurv[i]) > bk) {
        bk = Math.abs(pathCurv[i]);
        bi = i;
    }
    standAt(bi - 24, 9, 5);
    // knots of fans along the fence
    for (let i = 20; i < n - 10; i += 1) {
        if (r() > 0.045 || deckNear(i, 6)) continue;
        const s = r() < 0.5 ? 1 : -1, m = 2 + ((r() * 6) | 0);
        for (let k = 0; k < m; k++) {
            const [x, z] = at(i + ((r() * 7) | 0), s * (wallDist + 0.7 + r() * 1.1)), y = worldY(x, z);
            if (roadDist(x, z) < wallDist + 0.5 || y < terrU.uWaterY.value + 0.3 || !keepClear.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2])) continue;
            const [cx, cz] = at(i, 0);
            person(x, y, z, -Math.atan2(cz - z, cx - x) + (r() - 0.5) * 0.6);
        }
    }
    buildRoadside({ at, add, instances, tf, G });
    instances(TS.person || (TS.person = personGeo()), mat.crowd, people, shirts);

    // ── checkpoint flags: turn gold once you've passed them
    const fg = new THREE.PlaneGeometry(0.5, 1.7, 6, 10).translate(0.27, 1.95, 0), fm = [], pm = [];
    flagIdx = [];
    checkpoints.forEach((c, i) => {
        if (!i) return;
        for (const s of [1, -1]) {
            const [x, z] = at(c.idx, s * (wallDist + 0.35));
            if (roadDist(x, z) < wallDist + 0.1) continue;
            const y = worldY(x, z);
            fm.push(tf(x, y, z, -0.9));
            pm.push(tf(x, y + 1.45, z));
            flagIdx.push(i);
        }
    });
    if (!TS.flag) {
        TS.flag = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
        TS.flag.onBeforeCompile = (sh) => {
            sh.uniforms.uTime = uTime;
            sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat fx = position.x; transformed.z += sin(uTime*5.+fx*6.+position.y*1.6+instanceMatrix[3].x)*.11*fx/.5; transformed.x -= smoothstep(1.6,.7,position.y)*fx*.45;");
        };
    }
    flagMesh = instances(fg, TS.flag, fm, fm.map(() => new THREE.Color(0.3, 0.012, 0.012)), true); // whole: recoloured by index
    instances(new THREE.CylinderGeometry(0.022, 0.03, 2.9, 7), mat.steel, pm);

    // cones guiding the jump
    if (ramps.length) {
        // steel-edged lip and a boarded back, hiding the bare earth
        const deck = [], back = [], W = halfW - 0.55, N = 36;
        for (const lip of ramps) {
            const spot = (ds, d) => {
                const f = ((lip + ds + trackLen) % trackLen) / pathStep, i = Math.floor(f), a = at(i, d), b = at(i + 1, d), t = f - i;
                return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
            };
            const H = (ds, d) => worldY(...spot(ds, d));
            const pos = [], uv = [], bp = [], bu = [];
            const row = (k) => {
                const d = lerp(-W, W, k / N), base = Math.min(H(1.9, d), H(2.6, d)), y = (ds) => Math.max(base, H(-9.2, d)) + rampLift(ds, d) * HS + 0.085;
                const g = H(2.1, d) - 0.15, u = (k / N) * W;
                const P = (ds, y) => { const q = spot(ds, d); return [q[0], y, q[1]]; };
                const top = y(1.1);
                return { a: P(-0.85, y(-0.85)), b: P(1.1, top), c: P(1.1, g), u, h: top - g };
            };
            for (let k = 0; k < N; k++) {
                const p = row(k), q = row(k + 1);
                pos.push(...p.a, ...p.b, ...q.a, ...q.a, ...p.b, ...q.b);
                uv.push(p.u, 0, p.u, 1, q.u, 0, q.u, 0, p.u, 1, q.u, 1);
                bp.push(...p.b, ...p.c, ...q.b, ...q.b, ...p.c, ...q.c);
                bu.push(p.u, p.h, p.u, 0, q.u, q.h, q.u, q.h, p.u, 0, q.u, 0);
            }
            for (const [list, P, U] of [[deck, pos, uv], [back, bp, bu]]) {
                const g = new THREE.BufferGeometry();
                g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
                g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
                g.computeVertexNormals();
                list.push(g);
            }
        }
        if (!TS.lip) {
            const paint = (w, h, fn) => {
                const c = document.createElement("canvas");
                c.width = w;
                c.height = h;
                fn(c.getContext("2d"));
                const t = new THREE.CanvasTexture(c);
                t.colorSpace = THREE.SRGBColorSpace;
                t.wrapS = t.wrapT = THREE.RepeatWrapping;
                t.anisotropy = 8;
                return t;
            };
            const grime = (g, w, h, k) => {
                for (let i = 0; i < k; i++) {
                    g.fillStyle = `rgba(${Math.random() < 0.6 ? "20,18,16" : "190,180,165"},${Math.random() * 0.13})`;
                    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 26, 1 + Math.random() * 3);
                }
            };
            const lipT = paint(256, 256, (g) => {
                g.fillStyle = "#c9c4b8";
                g.fillRect(0, 0, 256, 256);
                g.fillStyle = "#a81f19";
                for (const x of [-128, 128]) {
                    g.beginPath();
                    g.moveTo(x, 256);
                    g.lineTo(x + 128, 256);
                    g.lineTo(x + 256, 0);
                    g.lineTo(x + 128, 0);
                    g.fill();
                }
                grime(g, 256, 256, 700);
            });
            const boardT = paint(256, 256, (g) => {
                for (let i = 0; i < 4; i++) {
                    g.fillStyle = `hsl(${30 + i * 2},${20 + i * 3}%,${30 + ((i * 7) % 9)}%)`;
                    g.fillRect(0, i * 64, 256, 64);
                    g.fillStyle = "rgba(0,0,0,.65)";
                    g.fillRect(0, i * 64, 256, 4);
                }
                grime(g, 256, 256, 1200);
            });
            TS.lip = new THREE.MeshStandardMaterial({ map: lipT, roughness: 0.6, side: THREE.DoubleSide });
            TS.board = new THREE.MeshStandardMaterial({ map: boardT, roughness: 0.85, side: THREE.DoubleSide });
        }
        add(THREE.mergeGeometries(deck), TS.lip);
        add(THREE.mergeGeometries(back), TS.board);
        const cone = [];
        for (const lip of ramps) for (const s of [1, -1]) for (let k = 0; k < 5; k++) {
            const [x, z] = at(Math.round((lip - 1 - k * 2) / pathStep), s * (halfW + 0.8));
            cone.push(tf(x, worldY(x, z), z));
        }
        const cg = THREE.mergeGeometries([new THREE.ConeGeometry(0.13, 0.5, 14).translate(0, 0.27, 0), new THREE.BoxGeometry(0.34, 0.035, 0.34).translate(0, 0.018, 0)].map((g) => g.toNonIndexed()));
        instances(cg, TS.cone || (TS.cone = new THREE.MeshStandardMaterial({ color: 0xe8450c, roughness: 0.6 })), cone);
    }
    scene.add(G);
}
const between = (x, a, b) => x > a && x < b;
function updateTrackside() {
    const cd = countdown.active && gameState !== STATE.TITLE;
    for (const l of gantryLamps) l.m.emissiveIntensity = !cd ? 0 : l.red ? (!countdown.go && l.i < countdown.lights ? 14 : 0) : countdown.go ? 14 : 0;
    if (flagMesh) {
        const key = gameState === STATE.RACING || gameState === STATE.PAUSED ? race.checkpointsPassed * 10 + race.lap + (race.raceStarted ? 1000 : 0) : -1;
        if (flagMesh.userData.key !== key) {
            flagMesh.userData.key = key;
            const c = new THREE.Color();
            flagIdx.forEach((i, k) => flagMesh.setColorAt(k, key >= 0 && isCheckpointPassed(i) ? c.setRGB(0.55, 0.3, 0.012) : c.setRGB(0.3, 0.012, 0.012)));
            flagMesh.instanceColor.needsUpdate = true;
        }
    }
}
