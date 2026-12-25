import * as THREE from 'three';
import { makeRng, sat, smooth } from './util.js';

/* ---------- facade tile array: rgb = albedo, a = material mask ----------
   mask 0   : wall, multiplied by the building tint
   mask 128 : detail that keeps its own colour
   mask 255 : glass (reflective, lights up as the storm darkens the city)   */
const S = 256;
export const TILE = {
  GLASS: 0, RIBBON: 1, BRICK: 2, STUCCO: 3, OFFICE: 4, SHOP: 5, SIDING: 6, SIDEDOOR: 7,
  INTERIOR: 8, ROOF: 9, SHINGLE: 10, METAL: 11, DECO: 12, PANEL: 13, STUDS: 14, GARAGE: 15,
  DOCK: 16, COLUMN: 17, SEATS: 18, BILLBOARD: 19, GRID: 20,
};

export function facadeArray(anisotropy) {
  const layers = Object.keys(TILE).length;
  const data = new Uint8Array(S * S * 4 * layers);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); };
  const C = mk(), M = mk();
  const rng = makeRng(77);
  const R = (col, m, x, y, w, h) => { C.fillStyle = col; C.fillRect(x, y, w, h); if (m >= 0) { M.fillStyle = `rgb(${m},${m},${m})`; M.fillRect(x, y, w, h); } };
  const g = (v) => `rgb(${v | 0},${v | 0},${v | 0})`;
  const speckle = (n, amt) => { for (let i = 0; i < n; i++) { C.fillStyle = `rgba(${rng() < .5 ? '0,0,0' : '255,255,255'},${rng() * amt})`; const s = rng.range(1, 5); C.fillRect(rng() * S, rng() * S, s * 2, s); } };
  const glass = (x, y, w, h, a = '#7fa9c4', b = '#35566f') => {
    const gr = C.createLinearGradient(x, y, x + w * .4, y + h); gr.addColorStop(0, a); gr.addColorStop(1, b);
    R(gr, 255, x, y, w, h);
    C.fillStyle = 'rgba(255,255,255,.10)'; C.beginPath(); C.moveTo(x + w * .15, y + h); C.lineTo(x + w * .55, y); C.lineTo(x + w * .8, y); C.lineTo(x + w * .4, y + h); C.fill();
  };
  const win = (x, y, w, h, frame = '#f3f1ea', cross = true, f = 7) => {
    R('rgba(0,0,0,.35)', 0, x - f, y - f + 5, w + f * 2 + 4, h + f * 2 + 2);
    R(frame, 128, x - f, y - f, w + f * 2, h + f * 2);
    glass(x, y, w, h);
    // half-drawn blind gives every window some life
    R('rgba(236,226,205,.55)', -1, x, y, w, h * rng.range(.12, .4));
    if (cross) { R(frame, 128, x + w / 2 - 2, y, 4, h); R(frame, 128, x, y + h * .45, w, 4); }
    R(frame, 128, x - f - 4, y + h + f - 1, w + f * 2 + 8, 7);
  };
  const brick = (bh = 11, bw = 30) => {
    R('#b9b2a8', 0, 0, 0, S, S);
    for (let y = 0, r = 0; y < S; y += bh, r++) for (let x = -(r % 2) * bw / 2; x < S; x += bw) R(g(rng.range(205, 255)), 0, x + 1, y + 1, bw - 2, bh - 2);
  };
  const siding = () => { for (let y = 0; y < S; y += 16) { R(g(248), 0, 0, y, S, 16); R(g(196), 0, 0, y + 13, S, 3); } };
  const corr = () => { for (let x = 0; x < S; x += 16) { R(g(240), 0, x, 0, 8, S); R(g(192), 0, x + 8, 0, 5, S); R(g(160), 0, x + 13, 0, 3, S); } };

  const draw = {
    GLASS() {
      R(g(215), 0, 0, 0, S, S);
      for (let i = 0; i < 4; i++) { glass(i * 64 + 3, 0, 58, 196, '#8fc0dc', '#3a6a8c'); R('#38556a', 128, i * 64 + 3, 200, 58, 50); }
      R(g(240), 0, 0, 194, S, 7); R(g(240), 0, 0, 249, S, 7);
    },
    RIBBON() {
      R(g(235), 0, 0, 0, S, S); speckle(120, .06);
      glass(0, 62, S, 128, '#77a8b8', '#27424f');
      for (let i = 0; i < 6; i++) R('#28363d', 128, i * 43 + 1, 62, 3, 128);
      R(g(170), 0, 0, 190, S, 7); R(g(255), 0, 0, 54, S, 8);
    },
    BRICK() { brick(); speckle(200, .08); R(g(240), 0, 0, 240, S, 16); R(g(150), 0, 0, 236, S, 4); win(34, 62, 68, 118); win(154, 62, 68, 118); },
    STUCCO() {
      R(g(246), 0, 0, 0, S, S); speckle(400, .05);
      win(52, 54, 152, 152, '#ffffff', false); R('#fff', 128, 126, 54, 5, 152);
      R(g(220), 0, 24, 206, 208, 14); R(g(120), 0, 24, 220, 208, 6);
      for (let x = 28; x < 230; x += 13) R('#2f3438', 128, x, 158, 3, 48);
      R('#2f3438', 128, 24, 154, 208, 5);
    },
    OFFICE() {
      R(g(228), 0, 0, 0, S, S); speckle(300, .07);
      for (let i = 0; i < 3; i++) { const x = 18 + i * 80; R(g(150), 0, x - 4, 36, 68, 184); glass(x, 40, 60, 176, '#89aebd', '#2f4c5c'); R('#d9d6cc', 128, x + 28, 40, 4, 176); }
      for (let i = 0; i < 4; i++) R(g(252), 0, i * 80 - 6, 0, 16, S);
      R(g(200), 0, 0, 232, S, 6);
    },
    SHOP() {
      R('#4a4540', 128, 0, 0, S, S);
      R('#262a2e', 128, 0, 0, S, 48); C.font = 'bold 30px Arial'; C.fillStyle = '#ffe9b0'; C.textAlign = 'center';
      const x0 = 128; C.fillText('MARKET', x0, 34);
      for (let i = 0; i < 8; i++) R(i % 2 ? g(255) : '#f8f4ea', i % 2 ? 0 : 128, i * 32, 48, 32, 40);
      R('rgba(0,0,0,.45)', -1, 0, 88, S, 8);
      glass(8, 96, 150, 126, '#cfd9c8', '#5d7480'); glass(172, 96, 72, 154, '#b9cfd2', '#45606c');
      for (let i = 0; i < 5; i++) R(['#d9634b', '#e8b64c', '#5aa287', '#5077b3', '#d98cb0'][i], 128, 18 + i * 28, 176 + (i % 2) * 10, 20, 46 - (i % 2) * 10);
      R('#24282b', 128, 158, 88, 14, 168); R('#dedbd2', 128, 178, 170, 5, 26);
    },
    SIDING() { siding(); win(82, 62, 92, 106); R('#33474f', 128, 48, 54, 24, 122); R('#33474f', 128, 184, 54, 24, 122); for (let y = 60; y < 170; y += 10) { R('#233238', 128, 50, y, 20, 3); R('#233238', 128, 186, y, 20, 3); } },
    SIDEDOOR() { siding(); R('#fff', 128, 60, 62, 86, 194); R('#a8392d', 128, 70, 74, 66, 182); glass(84, 86, 38, 44, '#ffe3a1', '#c88d45'); R('#e9c46a', 128, 122, 168, 7, 9); win(180, 84, 46, 76); R(g(120), 0, 50, 246, 106, 10); },
    INTERIOR() {
      R('#6d665d', 128, 0, 0, S, S);
      const gr = C.createLinearGradient(0, 24, 0, 228); gr.addColorStop(0, '#3b3530'); gr.addColorStop(1, '#8c7f6e'); R(gr, 128, 0, 24, S, 206);
      R('#b9b2a5', 128, 0, 228, S, 28); R('#a29b8f', 128, 0, 0, S, 24); R('#958d80', 128, 0, 0, 18, S); R('#958d80', 128, 238, 0, 18, S);
      R('#7f4f35', 128, 40, 176, 74, 52); R('#2e4a63', 128, 150, 140, 60, 88); R('#c9b36b', 128, 60, 96, 34, 44); R('#d8d2c4', 128, 160, 150, 18, 24);
      for (let i = 0; i < 14; i++) R('#59311f', 128, rng() * S, 222 + rng() * 6, 3, 22);
      speckle(260, .12);
    },
    ROOF() { R(g(214), 0, 0, 0, S, S); speckle(1500, .13); R(g(170), 0, 0, 0, S, 3); R(g(170), 0, 0, 0, 3, S); },
    SHINGLE() { for (let y = 0, r = 0; y < S; y += 20, r++) for (let x = -(r % 2) * 16; x < S; x += 32) { R(g(rng.range(188, 255)), 0, x, y, 31, 20); R(g(120), 0, x, y + 17, 32, 3); } },
    METAL() { corr(); speckle(160, .1); R(g(150), 0, 0, 250, S, 6); },
    DECO() {
      R(g(236), 0, 0, 0, S, S); speckle(400, .06);
      R(g(255), 0, 0, 0, 26, S); R(g(255), 0, 230, 0, 26, S); R(g(165), 0, 26, 0, 6, S); R(g(165), 0, 224, 0, 6, S);
      for (const x of [48, 138]) { R('#a98d58', 128, x - 5, 38, 80, 172); glass(x, 44, 70, 160, '#8ba7a6', '#2b3f49'); R('#a98d58', 128, x + 33, 44, 4, 160); R('#c7a96b', 128, x, 176, 70, 28); }
      R(g(180), 0, 26, 222, 204, 5);
    },
    PANEL() { R(g(240), 0, 0, 0, S, S); speckle(500, .06); R(g(178), 0, 0, 0, S, 4); R(g(178), 0, 0, 0, 4, S); R(g(205), 0, 126, 0, 3, S); },
    STUDS() { R('#c9a26a', 128, 0, 0, S, S); for (let i = 0; i < 6; i++) { R('#e0bd86', 128, i * 44 + 4, 0, 14, S); R('#8a6436', 128, i * 44 + 18, 0, 5, S); } R('#d5b077', 128, 0, 0, S, 14); R('#d5b077', 128, 0, 242, S, 14); speckle(200, .12); },
    GARAGE() { siding(); R('#fff', 128, 22, 66, 212, 190); for (let i = 0; i < 5; i++) { R('#e4e0d6', 128, 32, 76 + i * 36, 192, 33); R('#bdb8ab', 128, 32, 106 + i * 36, 192, 3); } for (let i = 0; i < 4; i++) glass(42 + i * 46, 82, 34, 20); },
    DOCK() { corr(); R('#3c4247', 128, 40, 60, 176, 196); for (let i = 0; i < 9; i++) { R('#cfd3d2', 128, 50, 70 + i * 21, 156, 18); } for (let i = 0; i < 10; i++) R(i % 2 ? '#1c1c1c' : '#f0b21d', 128, 40 + i * 17.6, 46, 17.6, 14); },
    COLUMN() { R(g(150), 0, 0, 0, S, S); glass(98, 60, 60, 150, '#6f8790', '#263640'); for (const x of [8, 184]) { const gr = C.createLinearGradient(x, 0, x + 64, 0); gr.addColorStop(0, g(200)); gr.addColorStop(.35, g(255)); gr.addColorStop(1, g(170)); R(gr, 0, x, 0, 64, S); for (let i = 1; i < 5; i++) R('rgba(0,0,0,.12)', -1, x + i * 13, 0, 3, S); } },
    SEATS() { for (let y = 0; y < S; y += 32) { R('#b7b4ad', 128, 0, y, S, 32); for (let x = 0; x < S; x += 16) R(g(rng.range(190, 255)), 0, x + 2, y + 6, 12, 17); } },
    BILLBOARD() { R('#f7c531', 128, 0, 0, S, S); R('#d8372a', 128, 0, 168, S, 88); C.textAlign = 'center'; C.fillStyle = '#1c2a3a'; C.font = '900 58px Arial'; C.fillText('BREEZY', 128, 82); C.font = '900 44px Arial'; C.fillText('SHAKES', 128, 136); C.fillStyle = '#fff'; C.font = 'bold 30px Arial'; C.fillText('BLOWN AWAY!', 128, 222); },
    GRID() { R('#2a3138', 128, 0, 0, S, S); glass(6, 6, 244, 244, '#a7d3df', '#477a92'); for (let i = 1; i < 4; i++) { R(g(245), 0, i * 64 - 4, 0, 8, S); R(g(245), 0, 0, i * 64 - 4, S, 8); } R(g(245), 0, 0, 0, S, 6); R(g(245), 0, 0, 0, 6, S); },
  };
  let li = 0;
  for (const k of Object.keys(TILE)) {
    M.fillStyle = '#000'; M.fillRect(0, 0, S, S); C.fillStyle = '#fff'; C.fillRect(0, 0, S, S);
    draw[k]();
    const c = C.getImageData(0, 0, S, S).data, m = M.getImageData(0, 0, S, S).data;
    const off = li * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const s = (y * S + x) * 4, d = off + ((S - 1 - y) * S + x) * 4;
      data[d] = c[s]; data[d + 1] = c[s + 1]; data[d + 2] = c[s + 2]; data[d + 3] = m[s];
    }
    li++;
  }
  const t = new THREE.DataArrayTexture(data, S, S, layers);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
  return t;
}

/* ---------- tileable noise: r = fbm, g = finer fbm, b = ridged, a = white ---------- */
export function noiseTexture() {
  const n = 256, rng = makeRng(9), out = new Uint8Array(n * n * 4);
  const P = 64, lat = new Float32Array(P * P * 4); for (let i = 0; i < lat.length; i++) lat[i] = rng();
  const vn = (x, y, p, c) => {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const h = (a, b) => lat[((((b % p) + p) % p) * P + (((a % p) + p) % p)) * 4 + c];
    const a = h(xi, yi), b = h(xi + 1, yi), d = h(xi, yi + 1), e = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (d - a) * fy + (a - b - d + e) * fx * fy;
  };
  const fbm = (u, v, f0, oct, c) => { let s = 0, a = .5, f = f0, t = 0; for (let i = 0; i < oct; i++) { s += a * vn(u * f, v * f, f, c); t += a; a *= .5; f *= 2; } return s / t; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4;
    out[i] = sat((fbm(u, v, 4, 5, 0) - .5) * 1.9 + .5) * 255;
    out[i + 1] = sat((fbm(u, v, 8, 4, 1) - .5) * 1.9 + .5) * 255;
    out[i + 2] = sat(1 - Math.abs(fbm(u, v, 6, 4, 2) - .5) * 5) * 255;
    out[i + 3] = rng() * 255;
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  t.userData.data = out;
  return t;
}

/* 2x2 atlas of soft smoke puffs. r = density-shaded brightness, a = alpha */
export function puffTexture(noise) {
  const nd = noise.userData.data, n = 256, h = 128, out = new Uint8Array(n * n * 4);
  const smp = (x, y, c) => nd[(((y | 0) & 255) * 256 + ((x | 0) & 255)) * 4 + c] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const qx = x < h ? 0 : 1, qy = y < h ? 0 : 1, lx = (x - qx * h + .5) / h * 2 - 1, ly = (y - qy * h + .5) / h * 2 - 1;
    const ox = qx * 91 + qy * 37, oy = qy * 113 + qx * 53;
    const a1 = smp(x * .9 + ox, y * .9 + oy, 0), a2 = smp(x * 1.7 + oy, y * 1.7 + ox, 1);
    const d = Math.hypot(lx, ly) + (a1 - .5) * .55 + (a2 - .5) * .22;
    const a = 1 - smooth(.12, .82, d), edge = 1 - smooth(.8, .98, Math.hypot(lx, ly));
    const i = (y * n + x) * 4;
    out[i] = out[i + 1] = out[i + 2] = sat(.62 + (a1 - .5) * .7 + (a2 - .5) * .35 + ly * .16) * 255;
    out[i + 3] = sat(a * edge) * 255;
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
