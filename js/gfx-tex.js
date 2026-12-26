"use strict";
// ── Procedural textures ────────────────────────────────────────────────
// Everything is painted at load time, so the game ships no image files.
const TEX = 512;
function rng(seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5;
        s >>>= 0;
        return s / 4294967296;
    };
}
// Tileable fractal value noise, 0..1
function tileNoise(size, period, oct, seed, ridged = false) {
    const out = new Float32Array(size * size);
    let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
        const P = period << o;
        if (P > size) break;
        const r = rng(seed + o * 77 + 1), g = new Float32Array(P * P);
        for (let i = 0; i < g.length; i++) g[i] = r();
        const ix0 = new Int32Array(size), ix1 = new Int32Array(size), fx = new Float32Array(size);
        for (let x = 0; x < size; x++) {
            const f = (x / size) * P, i = Math.floor(f), t = f - i;
            ix0[x] = i % P;
            ix1[x] = (i + 1) % P;
            fx[x] = t * t * (3 - 2 * t);
        }
        for (let y = 0; y < size; y++) {
            const a = ix0[y] * P, b = ix1[y] * P, v = fx[y];
            for (let x = 0; x < size; x++) {
                const u = fx[x], i = ix0[x], j = ix1[x];
                const n = (g[a + i] * (1 - u) + g[a + j] * u) * (1 - v) + (g[b + i] * (1 - u) + g[b + j] * u) * v;
                out[y * size + x] += amp * (ridged ? 1 - Math.abs(n * 2 - 1) : n);
            }
        }
        tot += amp;
        amp *= 0.55;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
}
function makeCanvas(w, h = w) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}
// draw fn at every wrapped position so strokes tile
function wrapDraw(g, S, x, y, r, fn) {
    for (const ox of x < r ? [0, S] : x > S - r ? [0, -S] : [0])
        for (const oy of y < r ? [0, S] : y > S - r ? [0, -S] : [0]) {
            g.save();
            g.translate(x + ox, y + oy);
            fn(g);
            g.restore();
        }
}

// Each layer returns {rgb: 0..255 canvas data, h: height 0..1, rough: fn}
function layerFrom(colorAt, h, rough) {
    const S = TEX, alb = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) {
        const c = colorAt(i);
        alb[i * 4] = clamp(c[0], 0, 255);
        alb[i * 4 + 1] = clamp(c[1], 0, 255);
        alb[i * 4 + 2] = clamp(c[2], 0, 255);
        alb[i * 4 + 3] = clamp(h[i] * 255, 0, 255);
    }
    return { alb, h, rough };
}
function strokesLayer(seed, bg, count, len, wid, colFn, rough) {
    const S = TEX, cv = makeCanvas(S), g = cv.getContext("2d", { willReadFrequently: true }), r = rng(seed);
    const hc = makeCanvas(S), hg = hc.getContext("2d", { willReadFrequently: true });
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);
    hg.fillStyle = "#000";
    hg.fillRect(0, 0, S, S);
    g.lineCap = hg.lineCap = "round";
    for (let i = 0; i < count; i++) {
        const x = r() * S, y = r() * S, a = r() * 6.283, l = len * (0.5 + r()), k = i / count, b = (r() - 0.5) * l * 0.7, w = wid * (0.6 + r() * 0.8);
        const col = colFn(k, r);
        for (const [ctx, c] of [[g, col], [hg, `rgb(${[0, 0, 0].map(() => (40 + 200 * k) | 0)})`]])
            wrapDraw(ctx, S, x, y, len * 1.6, (q) => {
                q.rotate(a);
                q.strokeStyle = c;
                q.lineWidth = w;
                q.beginPath();
                q.moveTo(0, 0);
                q.quadraticCurveTo(l * 0.5, b, l, b * 0.4);
                q.stroke();
            });
    }
    const d = g.getImageData(0, 0, S, S).data, hd = hg.getImageData(0, 0, S, S).data;
    const h = new Float32Array(S * S);
    for (let i = 0; i < h.length; i++) h[i] = hd[i * 4] / 255;
    return layerFrom((i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], h, rough);
}
function groundLayers() {
    const S = TEX, N = S * S, L = [];
    const big = tileNoise(S, 4, 5, 11), fine = tileNoise(S, 32, 4, 12), grain = tileNoise(S, 128, 2, 13), ridge = tileNoise(S, 5, 6, 14, true);
    // 0 grass
    L.push(strokesLayer(1, "#39401d", 15000, 20, 1.5, (k, r) => {
        const v = 0.45 + k * 0.65 + r() * 0.12, dry = r() < 0.16;
        return dry ? `rgb(${150 * v | 0},${138 * v | 0},${78 * v | 0})` : `rgb(${(88 + r() * 22) * v | 0},${(112 + r() * 14) * v | 0},${46 * v | 0})`;
    }, 0.92));
    // 1 dirt with pebbles
    {
        const h = new Float32Array(N), peb = new Float32Array(N), r = rng(5);
        for (let k = 0; k < 900; k++) {
            const cx = r() * S, cy = r() * S, R = 1.5 + r() * r() * 9, sq = 0.6 + r() * 0.4, a = r() * 6.28, ca = Math.cos(a), sa = Math.sin(a), t = 0.75 + r() * 0.5;
            for (let y = -R | 0; y <= R; y++)
                for (let x = -R | 0; x <= R; x++) {
                    const u = (x * ca + y * sa) / R, v = (-x * sa + y * ca) / (R * sq), q = u * u + v * v;
                    if (q < 1) {
                        const i = (((cy + y + S) | 0) % S) * S + (((cx + x + S) | 0) % S);
                        peb[i] = t;
                        h[i] = 0.55 + 0.45 * Math.sqrt(1 - q);
                    }
                }
        }
        for (let i = 0; i < N; i++) if (!peb[i]) h[i] = 0.5 * big[i] + 0.25 * fine[i];
        L.push(layerFrom((i) => {
            const v = 0.62 + big[i] * 0.4 + (grain[i] - 0.5) * 0.35;
            return peb[i] ? [142 * peb[i] * v, 132 * peb[i] * v, 118 * peb[i] * v] : [128 * v, 102 * v, 74 * v];
        }, h, 0.94));
    }
    // 2 rock
    {
        const h = new Float32Array(N), crack = tileNoise(S, 7, 4, 21, true);
        for (let i = 0; i < N; i++) h[i] = clamp(ridge[i] * 0.95 - Math.pow(crack[i], 9) * 0.6 + (fine[i] - 0.5) * 0.3, 0, 1);
        L.push(layerFrom((i) => {
            const v = 0.42 + h[i] * 0.72 + (grain[i] - 0.5) * 0.24, w = big[i];
            return [(126 + w * 16) * v, (122 + w * 10) * v, 116 * v];
        }, h, 0.86));
    }
    // 3 sand, wind ripples
    {
        const h = new Float32Array(N);
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                h[i] = 0.5 + 0.22 * Math.sin(((x + 0.0) / S) * 6.2832 * 14 + big[i] * 14 + Math.sin((y / S) * 6.2832 * 2) * 1.2) * (0.4 + fine[i]) + (grain[i] - 0.5) * 0.25;
            }
        L.push(layerFrom((i) => {
            const v = 0.86 + (h[i] - 0.5) * 0.2 + (grain[i] - 0.5) * 0.2 + (big[i] - 0.5) * 0.12;
            return [206 * v, 178 * v, 134 * v];
        }, h, 0.95));
    }
    // 4 snow
    {
        const h = new Float32Array(N);
        for (let i = 0; i < N; i++) h[i] = big[i] * 0.8 + fine[i] * 0.15 + grain[i] * 0.05;
        L.push(layerFrom((i) => {
            const v = 0.94 + (h[i] - 0.5) * 0.12;
            return [236 * v, 242 * v, 250 * v];
        }, h, 0.72));
    }
    // 5 forest floor: needles, twigs, moss
    L.push(strokesLayer(8, "#2c2117", 12000, 17, 1.4, (k, r) => {
        const v = 0.4 + k * 0.7, m = r();
        return m < 0.2 ? `rgb(${72 * v | 0},${92 * v | 0},${36 * v | 0})` : m < 0.3 ? `rgb(${150 * v | 0},${116 * v | 0},${72 * v | 0})` : `rgb(${(112 + r() * 30) * v | 0},${(76 + r() * 16) * v | 0},${46 * v | 0})`;
    }, 0.9));
    // 6 asphalt: bitumen with exposed stones
    {
        const h = new Float32Array(N), st = new Float32Array(N), r = rng(31);
        for (let k = 0; k < 26000; k++) {
            const cx = (r() * S) | 0, cy = (r() * S) | 0, R = 1 + r() * 2.1, t = 0.5 + r() * 0.75;
            for (let y = -2; y <= 2; y++)
                for (let x = -2; x <= 2; x++)
                    if (x * x + y * y <= R * R) {
                        const i = ((cy + y + S) % S) * S + ((cx + x + S) % S);
                        st[i] = t;
                        h[i] = 0.62 + 0.3 * r();
                    }
        }
        for (let i = 0; i < N; i++) if (!st[i]) h[i] = 0.22 + grain[i] * 0.2;
        L.push(layerFrom((i) => {
            const v = (st[i] ? 62 + 42 * st[i] : 50 + 14 * grain[i]) * (0.9 + big[i] * 0.2);
            return [v, v * 0.985, v * 0.97];
        }, h, 0.9));
    }
    return L;
}
function buildGroundArrays() {
    const L = groundLayers(), S = TEX, n = L.length, bump = [2.6, 2.4, 5, 1.6, 1.4, 2.6, 1.5];
    const A = new Uint8Array(S * S * 4 * n), B = new Uint8Array(S * S * 4 * n);
    L.forEach((l, k) => {
        A.set(l.alb, k * S * S * 4);
        const o = k * S * S * 4, h = l.h, b = bump[k];
        for (let y = 0; y < S; y++)
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                const dx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * b;
                const dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * b;
                const q = 1 / Math.sqrt(dx * dx + dy * dy + 1);
                B[o + i * 4] = 128 - dx * q * 127;
                B[o + i * 4 + 1] = 128 - dy * q * 127;
                B[o + i * 4 + 2] = clamp((l.rough + (0.5 - h[i]) * 0.12) * 255, 0, 255);
                B[o + i * 4 + 3] = clamp(150 + h[i] * 105, 0, 255);
            }
    });
    const mk = (d, srgb) => {
        const t = new THREE.DataArrayTexture(d, S, S, n);
        t.format = THREE.RGBAFormat;
        t.type = THREE.UnsignedByteType;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = 8;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
        return t;
    };
    return { alb: mk(A, true), nrm: mk(B, false) };
}
function canvasTex(cv, { repeat = false, srgb = true, aniso = 8, once = false } = {}) {
    const t = new THREE.CanvasTexture(cv);
    t.userData.once = once; // goes with the world it was painted for, see disposeTree
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    return t;
}
// Alpha-cut foliage: fills transparent texels with a mean colour so
// mipmaps don't bleed black around the leaves
function foliageTex(cv, r, g, b) {
    const c = cv.getContext("2d"), im = c.getImageData(0, 0, cv.width, cv.height), d = im.data;
    const out = new Uint8Array(d.length);
    for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3] / 255;
        out[i] = d[i] * a + r * (1 - a);
        out[i + 1] = d[i + 1] * a + g * (1 - a);
        out[i + 2] = d[i + 2] * a + b * (1 - a);
        out[i + 3] = d[i + 3];
    }
    // flip to texture orientation (row 0 = bottom)
    const w = cv.width * 4, f = new Uint8Array(out.length);
    for (let y = 0; y < cv.height; y++) f.set(out.subarray(y * w, y * w + w), (cv.height - 1 - y) * w);
    const t = new THREE.DataTexture(f, cv.width, cv.height, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
}
function leafClusterTex(seed, hue, count, lw, ll) {
    const S = 512, cv = makeCanvas(S), g = cv.getContext("2d"), r = rng(seed);
    g.strokeStyle = "rgb(70,54,36)";
    for (let i = 0; i < 9; i++) {
        const a = r() * 6.28;
        g.lineWidth = 3 - i * 0.2;
        g.beginPath();
        g.moveTo(S / 2, S / 2);
        g.quadraticCurveTo(S / 2 + Math.cos(a) * 90, S / 2 + Math.sin(a) * 90, S / 2 + Math.cos(a + 0.3) * 190, S / 2 + Math.sin(a + 0.3) * 190);
        g.stroke();
    }
    for (let i = 0; i < count; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * 205, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
        const k = 0.5 + 0.5 * (i / count) + (r() - 0.5) * 0.2, l = ll * (0.7 + r() * 0.6), w = lw * (0.7 + r() * 0.6);
        g.save();
        g.translate(x, y);
        g.rotate(a + (r() - 0.5) * 2.2);
        g.fillStyle = `rgb(${hue[0] * k * (0.9 + r() * 0.25) | 0},${hue[1] * k | 0},${hue[2] * k | 0})`;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(l * 0.45, -w, l, 0);
        g.quadraticCurveTo(l * 0.45, w, 0, 0);
        g.fill();
        g.strokeStyle = `rgba(255,255,220,.16)`;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(l, 0);
        g.stroke();
        g.restore();
    }
    return foliageTex(cv, hue[0] * 0.75, hue[1] * 0.75, hue[2] * 0.75);
}
// A needle-covered bough pointing up the texture
function boughTex(seed, hue, dense) {
    const W = 256, H = 512, cv = makeCanvas(W, H), g = cv.getContext("2d"), r = rng(seed);
    g.lineCap = "round";
    const twig = (x0, y0, x1, y1, w, nl) => {
        g.strokeStyle = "rgb(66,48,34)";
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
        const L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), n = (L / 2.2 * dense) | 0;
        for (let i = 0; i < n; i++) {
            const t = r(), k = 0.45 + r() * 0.65, s = r() < 0.5 ? 1 : -1, q = a + s * (0.5 + r() * 0.5), l = nl * (0.6 + r() * 0.6) * (1.1 - t * 0.5);
            g.strokeStyle = `rgb(${hue[0] * k | 0},${hue[1] * k | 0},${hue[2] * k | 0})`;
            g.lineWidth = 2.3;
            const x = lerp(x0, x1, t), y = lerp(y0, y1, t);
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l);
            g.stroke();
        }
    };
    for (let i = 0; i < 17; i++) {
        const t = i / 17, y = H - 26 - t * (H - 70), l = 112 * (1 - t * 0.85) * (0.75 + r() * 0.3);
        for (const s of [-1, 1]) twig(W / 2, y, W / 2 + s * l, y - l * (0.5 + r() * 0.3), 2.4, 19);
    }
    twig(W / 2, H - 4, W / 2, 26, 5, 19);
    return foliageTex(cv, hue[0] * 0.65, hue[1] * 0.65, hue[2] * 0.65);
}
function palmTex() {
    const W = 256, H = 512, cv = makeCanvas(W, H), g = cv.getContext("2d"), r = rng(3);
    for (let i = 0; i < 74; i++) {
        const t = i / 74, y = H - 10 - t * (H - 40), l = 120 * Math.sin(Math.PI * clamp(t * 0.86 + 0.13, 0, 1));
        for (const s of [-1, 1]) {
            const k = 0.6 + r() * 0.5;
            g.fillStyle = `rgb(${92 * k | 0},${118 * k | 0},${44 * k | 0})`;
            g.beginPath();
            g.moveTo(W / 2, y);
            g.quadraticCurveTo(W / 2 + s * l * 0.6, y - 24, W / 2 + s * l, y - 14 + r() * 14);
            g.quadraticCurveTo(W / 2 + s * l * 0.5, y - 12, W / 2, y + 6);
            g.fill();
        }
    }
    g.strokeStyle = "rgb(150,140,80)";
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(W / 2, H);
    g.lineTo(W / 2, 16);
    g.stroke();
    return foliageTex(cv, 74, 92, 38);
}
function barkTex(seed, c, birch) {
    const S = 256, n = tileNoise(S, 8, 5, seed, true), cv = makeCanvas(S), g = cv.getContext("2d"), im = g.createImageData(S, S), r = rng(seed);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const v = birch ? 0.82 + n[y * S + x] * 0.25 : 0.35 + n[y * S + ((x * 3) % S)] * 0.85;
            const i = (y * S + x) * 4;
            im.data[i] = c[0] * v;
            im.data[i + 1] = c[1] * v;
            im.data[i + 2] = c[2] * v;
            im.data[i + 3] = 255;
        }
    g.putImageData(im, 0, 0);
    if (birch)
        for (let i = 0; i < 60; i++) {
            g.fillStyle = `rgba(30,26,24,${0.4 + r() * 0.5})`;
            g.fillRect(r() * S, r() * S, 10 + r() * 50, 1 + r() * 5);
        }
    return canvasTex(cv, { repeat: true });
}
function puffTex() {
    const S = 128, n = tileNoise(S, 4, 5, 90), cv = makeCanvas(S), g = cv.getContext("2d"), im = g.createImageData(S, S);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const d = Math.hypot(x - 63.5, y - 63.5) / 63.5, i = (y * S + x) * 4;
            im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
            im.data[i + 3] = 255 * clamp(smooth(1, 0.15, d) * (0.25 + n[y * S + x] * 1.35) - 0.12, 0, 1);
        }
    g.putImageData(im, 0, 0);
    return canvasTex(cv);
}
function waterNormalTex() {
    const S = 256, h = tileNoise(S, 6, 5, 55), d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const i = y * S + x, k = 4;
            const dx = (h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)]) * k, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * k;
            const q = 1 / Math.sqrt(dx * dx + dy * dy + 1);
            d[i * 4] = 128 - dx * q * 127;
            d[i * 4 + 1] = 128 - dy * q * 127;
            d[i * 4 + 2] = 255 * q;
            d[i * 4 + 3] = 255;
        }
    const t = new THREE.DataTexture(d, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
}
