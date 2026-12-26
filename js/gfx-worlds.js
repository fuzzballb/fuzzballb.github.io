"use strict";
// ── Street lamps, motorway signs, the city and falling snow ────────────
const LAMP_N = 512;
let lampTex = null, cityGroup = null, snowMesh = null;
const GW = {};
function roadsideMaterials() {
    if (GW.pole) return GW;
    const std = (o) => new THREE.MeshStandardMaterial(o);
    GW.pole = std({ color: 0x74787c, roughness: 0.5, metalness: 0.7 });
    GW.stake = std({ color: 0xe8500c, roughness: 0.6 });
    GW.band = std({ color: 0x15161a, roughness: 0.6 });
    GW.head = std({ color: 0x201a12, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
    const signs = [["SKIDBOROUGH", "2 km"], ["Tyrewick   Oldgate", "Next exit"], ["PIGLET SERVICES", "Fuel and mud"], ["RACE EXIT", "Skidders only"]];
    const c = makeCanvas(1024, 1024), g = c.getContext("2d");
    signs.forEach(([a, b], i) => {
        g.fillStyle = "#12447f";
        g.fillRect(0, i * 256, 1024, 256);
        g.strokeStyle = g.fillStyle = "#f4f4ef";
        g.lineWidth = 9;
        g.strokeRect(14, i * 256 + 14, 996, 228);
        g.textBaseline = "middle";
        g.font = '600 104px "Barlow Condensed","Arial Narrow",sans-serif';
        g.fillText(a, 60, i * 256 + 88, 700);
        g.font = '500 76px "Barlow Condensed","Arial Narrow",sans-serif';
        g.fillText(b, 60, i * 256 + 182, 700);
        g.lineWidth = 22; // arrow, over to the right for the exit
        g.save();
        g.translate(880, i * 256 + 130);
        if (i === 3) g.rotate(0.85);
        g.translate(-880, -i * 256 - 130);
        g.beginPath();
        g.moveTo(880, i * 256 + 200);
        g.lineTo(880, i * 256 + 70);
        g.moveTo(828, i * 256 + 118);
        g.lineTo(880, i * 256 + 62);
        g.lineTo(932, i * 256 + 118);
        g.stroke();
        g.restore();
    });
    GW.sign = std({ map: canvasTex(c), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
    GW.sign.emissiveMap = GW.sign.map;
    return GW;
}
// Called while the barriers go up, with the same little helpers
function buildRoadside({ at, add, instances, tf, G }) {
    const look = currentLevel.look, m = roadsideMaterials(), n = racePath.length, dark = !!look.lights, pools = [];
    m.head.emissive.setRGB(...(look.lamps || [1, 1, 1]));
    m.head.emissiveIntensity = dark ? 16 : 0;
    m.sign.emissiveIntensity = dark ? 0.5 : 0;
    if (look.lamps) {
        const poles = [], arms = [], heads = [], H = 5.2, gap = Math.round(15 / pathStep);
        for (let i = Math.round(8 / pathStep), k = 0; i < n - 6; i += gap, k++) {
            // outside of a bend, else left and right in turn
            const c = pathCurv[i], first = Math.abs(c) > 0.012 ? -Math.sign(c) : k % 2 ? 1 : -1;
            for (const s of [first, -first]) {
                const [x, z] = at(i, s * (wallDist + 0.75));
                if (deckAt[i] || roadDist(x, z) < wallDist + 0.5 || byMotorway(x, wallDist - motor?.half + 2) || x < 2 || z < 2 || x > 198 || z > 198 || bridges.some((b) => Math.hypot(x - racePath[b.c][0], z - racePath[b.c][1]) < b.half + 4)) continue;
                const y = worldY(x, z), a = -Math.atan2(-pathN[i][1] * s, -pathN[i][0] * s), reach = 3, [hx, hz] = at(i, s * (wallDist + 0.75 - reach));
                poles.push(tf(x, y + H / 2, z));
                arms.push(tf((x + hx) / 2, y + H - 0.02, (z + hz) / 2, a));
                heads.push(tf(hx, y + H - 0.09, hz, a));
                keepClear.push([x, z, 1.6]);
                pools.push([...at(i, s * (wallDist - reach - 0.4)), 1]);
                break;
            }
        }
        instances(new THREE.CylinderGeometry(0.05, 0.085, H, 8), m.pole, poles);
        instances(new THREE.BoxGeometry(3, 0.07, 0.07), m.pole, arms);
        instances(new THREE.BoxGeometry(0.62, 0.07, 0.24), m.head, heads);
        // the start is floodlit
        if (dark) for (const ds of [-14, -5, 3]) pools.push([...at(Math.round(ds / pathStep), 0), 1.2]);
    }
    // orange stakes show where a snowed-over road ends
    if (look.surf === 1) {
        const stakes = [], tops = [];
        for (let i = 0; i < n; i += Math.round(4.5 / pathStep)) for (const s of [1, -1]) {
            const [x, z] = at(i, s * (halfW + 0.7));
            if (deckAt[i] || Math.abs(groundDist(x, z) - halfW - 0.7) > 0.3 || ramps.some((l) => Math.abs(l / pathStep - i) < 10)) continue;
            const y = worldY(x, z);
            stakes.push(tf(x, y + 0.4, z));
            tops.push(tf(x, y + 0.72, z));
        }
        instances(new THREE.CylinderGeometry(0.028, 0.028, 0.95, 6), m.stake, stakes);
        instances(new THREE.CylinderGeometry(0.034, 0.034, 0.2, 6), m.band, tops);
    }
    paintLamps(dark && look.lamps ? pools : []);
    terrU.uLamp.value.set(...(dark && look.lamps ? look.lamps : [0, 0, 0])).multiplyScalar(2.7);
    if (motor) buildMotorway(add, instances, tf, G, m, pools, dark);
}
// Pools of light, painted into one small texture that ground and grass read
function paintLamps(pools) {
    const d = new Uint8Array(LAMP_N * LAMP_N), k = MAP_SIZE / LAMP_N, R = 17;
    for (const [px, pz, p] of pools) {
        const lim = (v) => clamp(Math.round(v / k), 0, LAMP_N - 1);
        for (let y = lim(pz - R); y <= lim(pz + R); y++)
            for (let x = lim(px - R); x <= lim(px + R); x++) {
                const q = Math.hypot((x + 0.5) * k - px, (y + 0.5) * k - pz) / R;
                if (q < 1) d[y * LAMP_N + x] = Math.min(255, d[y * LAMP_N + x] + (150 * p * Math.pow(1 - q * q, 2)) / (1 + q * q * 4));
            }
    }
    if (lampTex) lampTex.dispose();
    lampTex = new THREE.DataTexture(d, LAMP_N, LAMP_N, THREE.RedFormat);
    lampTex.minFilter = lampTex.magFilter = THREE.LinearFilter;
    lampTex.needsUpdate = true;
    terrU.tLamp.value = lampTex;
}

// ── a skyline outside the map ──
function buildCity() {
    if (cityGroup) disposeTree(cityGroup);
    cityGroup = null;
    const look = currentLevel.look;
    if (look.city === undefined) return;
    if (!GW.city) {
        GW.uLit = { value: 0 };
        GW.city = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.1 });
        GW.city.onBeforeCompile = (sh) => {
            sh.uniforms.uLit = GW.uLit;
            sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vB; varying vec3 vBn; varying float vId;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec3 bs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vB = position*bs; vBn = normal; vId = fract(instanceMatrix[3].x*.371+instanceMatrix[3].z*.193);");
            sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vB; varying vec3 vBn; varying float vId; uniform float uLit; float bh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*4375.85); }")
                .replace("#include <roughnessmap_fragment>", `float roughnessFactor = roughness; vec3 glow = vec3(0.);
if (abs(vBn.y) < .5) {
  vec2 q = vec2(abs(vBn.x) > .5 ? vB.z : vB.x, vB.y) / vec2(1.5+vId*.9, 2.1), id = floor(q), f = fract(q); float px = max(fwidth(q.x), fwidth(q.y));
  float w = smoothstep(.16,.16+px,f.x)*smoothstep(.84+px,.84,f.x)*smoothstep(.22,.22+px,f.y)*smoothstep(.8+px,.8,f.y); w = mix(w, .4, smoothstep(.4,1.2,px));
  float h = bh(id+vId*91.), lit = mix(step(1.-uLit,h), uLit, smoothstep(.5,1.6,px));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045,.06,.08), w*.85); roughnessFactor = mix(roughnessFactor, .18, w);
  glow = mix(vec3(1.,.68,.34), vec3(.75,.88,1.), step(.72,fract(h*17.)))*w*lit*(.35+fract(h*53.)*.9)*step(.001,uLit);
}`)
                .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += glow;");
        };
    }
    GW.uLit.value = look.city;
    cityGroup = new THREE.Group();
    const r = rng(currentLevel.seed + 41), list = [], cols = [], centre = r() * 6.283;
    for (let i = 0; i < 620; i++) {
        // thick and tall towards the centre of town, low suburbs elsewhere
        const a = r() * 6.283, down = Math.pow(0.5 + 0.5 * Math.cos(a - centre), 3), rad = 142 + Math.pow(r(), 1.3) * 330;
        if (r() > 0.3 + down) continue;
        const x = 100 + Math.cos(a) * rad, z = 100 + Math.sin(a) * rad, w = 8 + r() * 11, d = 8 + r() * 11, h = 7 + r() * 13 + down * Math.pow(r(), 2.2) * 95 * smooth(130, 260, rad);
        if (x > -16 && x < 216 && z > -16 && z < 216) continue;
        const y = naturalElev(x, z) * HS;
        if (y < terrU.uWaterY.value + 0.3) continue;
        list.push(new THREE.Matrix4().compose(new V3(x, y + h / 2 - 3, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.floor(r() * 3) * 0.5), new V3(w, h + 6, d)));
        cols.push(new THREE.Color().setHSL([0.08, 0.05, 0.6, 0.1][(r() * 4) | 0], 0.06 + r() * 0.16, 0.2 + r() * 0.32));
    }
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), GW.city, list.length);
    list.forEach((q, i) => {
        m.setMatrixAt(i, q);
        m.setColorAt(i, cols[i]);
    });
    m.computeBoundingSphere();
    cityGroup.add(m);
    scene.add(cityGroup);
}

// ── snowflakes, in a box that travels with the camera ──
const snowU = { uTime, uAmt: { value: 0 }, uPx: { value: 900 }, uCol: { value: new V3(1, 1, 1) } };
function drawSnow() {
    const look = currentLevel.look, amt = look.snowfall || 0;
    if (!snowMesh) {
        if (!amt) return;
        const n = 5200, p = new Float32Array(n * 3), r = rng(77), g = new THREE.BufferGeometry();
        for (let i = 0; i < p.length; i++) p[i] = r();
        g.setAttribute("position", new THREE.BufferAttribute(p, 3));
        snowMesh = new THREE.Points(g, new THREE.ShaderMaterial({
            uniforms: snowU, transparent: true, depthWrite: false,
            vertexShader: `uniform float uTime, uAmt, uPx; varying float vA; void main(){ vec3 B = vec3(34.,20.,34.);
vec3 q = position*B; float k = fract(position.x*91.7); q += vec3(uTime*(1.2+uAmt*3.)+sin(uTime*1.3+k*20.)*.5, -uTime*(1.7+k), uTime*.8+cos(uTime+k*31.)*.5);
q = cameraPosition + mod(q-cameraPosition, B) - B*.5; vec4 v = viewMatrix*vec4(q,1.); gl_Position = projectionMatrix*v; float d = -v.z;
gl_PointSize = clamp(uPx*(.045+.05*k)*(.7+uAmt*.5)/max(d,.1), 1.6, 20.); vA = step(fract(position.z*57.3), uAmt)*smoothstep(.8,2.2,d)*smoothstep(17.,11.,d); if (vA <= 0.) gl_Position = vec4(2.,2.,2.,1.); }`,
            fragmentShader: "uniform vec3 uCol; varying float vA; void main(){ float r = length(gl_PointCoord-.5); gl_FragColor = vec4(uCol, vA*.8*smoothstep(.5,.15,r)); }",
        }));
        snowMesh.frustumCulled = false;
        snowMesh.renderOrder = 20;
        scene.add(snowMesh);
    }
    snowMesh.visible = amt > 0;
    snowU.uAmt.value = amt;
    snowU.uPx.value = (renderer.domElement.height / 2) / Math.tan((cam.fov * Math.PI) / 360);
    // as bright as the day around them
    snowU.uCol.value.set(...look.horizon).multiplyScalar(0.55).addScalar(look.lights ? 0.4 : 0.45);
}
