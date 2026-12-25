import * as THREE from 'three';
import { N, PITCH, HALF, TAU, makeRng, lin, clamp, islandSdf, groundY, WATER_Y } from './util.js';
import { TILE as T } from './textures.js';
import { PROP_GEO, PROP_DEF, CAR_COLORS, LEAF, BLOSSOM } from './props.js';
import { U } from './materials.js';

/* ------------ unit shapes every structure is assembled from ------------ */
function wedge() { // high edge at -z, slopes down to +z
  const A = [-.5, -.5, -.5], B = [.5, -.5, -.5], C = [-.5, -.5, .5], D = [.5, -.5, .5], E = [-.5, .5, -.5], F = [.5, .5, -.5];
  const P = [], Nn = [], Uv = [], s = Math.SQRT1_2;
  const quad = (a, b, c, d, n) => { for (const [v, u] of [[a, [0, 0]], [b, [1, 0]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [d, [0, 1]]]) { P.push(...v); Nn.push(...n); Uv.push(...u); } };
  quad(C, D, F, E, [0, s, s]); quad(B, A, E, F, [0, 0, -1]); quad(A, B, D, C, [0, -1, 0]);
  const tri = (a, b, c, n, ua, ub, uc) => { P.push(...a, ...b, ...c); Nn.push(...n, ...n, ...n); Uv.push(...ua, ...ub, ...uc); };
  tri(D, B, F, [1, 0, 0], [0, 0], [1, 0], [1, 1]); tri(A, C, E, [-1, 0, 0], [0, 0], [1, 0], [0, 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(Uv, 2));
  return g;
}
export const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  wedge,
  cyl: () => new THREE.CylinderGeometry(.5, .5, 1, 18),
  cone: () => new THREE.ConeGeometry(.5, 1, 18),
  pyr: () => { const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).toNonIndexed(); g.rotateY(Math.PI / 4); g.computeVertexNormals(); return g; },
  dome: () => { const g = new THREE.SphereGeometry(.5, 20, 8, 0, TAU, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 2 - .5); return g; },
};

/* structural materials: hp per cell, armour the wind has to beat, rewards, shard colours */
export const MAT = {
  wood: { hp: 1.0, armor: .3, pts: 15, grow: .8, m: .8, shards: [0xc9a26a, 0xe8dfcf, 0x8a6436].map(lin), snd: 'wood' },
  brick: { hp: 4, armor: 2.2, pts: 25, grow: 1.2, m: 1.25, shards: [0xa8543a, 0x8d4632, 0xc7bfb2].map(lin), snd: 'stone' },
  concrete: { hp: 8.5, armor: 5, pts: 35, grow: 1.7, m: 1.6, shards: [0xa7a29a, 0x7f7b75, 0xc4beb4].map(lin), snd: 'stone' },
  glass: { hp: 13, armor: 9, pts: 50, grow: 2.2, m: 1.7, shards: [0x9fd0e0, 0x6fa6bf, 0xb5b2ac].map(lin), snd: 'glass' },
  metal: { hp: 2.4, armor: 1.8, pts: 25, grow: 1.2, m: 1.0, shards: [0xaab2b6, 0x7d878c, 0xc26a35].map(lin), snd: 'metal' },
  fuel: { hp: 1.6, armor: 1.2, pts: 120, grow: 3, m: 1.6, shards: [0xd8d3c8, 0xc93a26, 0x3a3f43].map(lin), snd: 'metal' },
};

// S suburb, M midtown, D downtown, T Meridian Tower, C city hall, P pond park, F ferris park, K stadium, I industry, W power plant
const PLAN = ['SSSPSSIII', 'SMMSSMIIW', 'SMKMMMMIS', 'SMMDTDMMS', 'PSMDCDMPS', 'SMFDDDMMS', 'SSMMDMMSS', 'SPSMMMPSS', 'SSSSPSSSS'];
const TYPE = { D: 0, T: 0, C: 0, M: 1, S: 2, P: 3, I: 4, K: 5, W: 6, F: 7 };
const PAL = {
  glass: [0xd7e4ea, 0xa9c4cf, 0xcdbf9d, 0x8fb8b0, 0xf0ece2, 0x7f97ab, 0xc79a78],
  brick: [0xb5553c, 0xc97b4a, 0x9c4a3c, 0xd9a067, 0x8a5a4a, 0xbf6a55],
  stucco: [0xf2a98a, 0xf6d27a, 0x9fd3bb, 0x9cc6e6, 0xf3e3c6, 0xd9a3b7, 0xe98f6a, 0xc4d38a],
  office: [0xe6dcc8, 0xcfd2cf, 0xe3b98f, 0xb9c6c4, 0xf0e6d6],
  deco: [0xe9d6b0, 0xd9c9b6, 0xe8b994, 0xcdd3c0],
  house: [0xf4ead2, 0xa9cfdc, 0xf3c9a5, 0xf7dd8c, 0xb9d6a9, 0xe79a86, 0xd3c3e0, 0xffffff],
  roof: [0x8f3f30, 0x4b5a66, 0x6e4a38, 0x3f5b4d, 0xa65a34, 0x57504c],
  metal: [0x9fb6bf, 0xd2643c, 0xdcd6c6, 0x4f86a0, 0xe0b03f],
};

export function writeMat(a, i, x, y, z, qx, qy, qz, qw, sx, sy, sz) {
  const o = i * 16, x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
  a[o] = (1 - yy - zz) * sx; a[o + 1] = (xy + wz) * sx; a[o + 2] = (xz - wy) * sx; a[o + 3] = 0;
  a[o + 4] = (xy - wz) * sy; a[o + 5] = (1 - xx - zz) * sy; a[o + 6] = (yz + wx) * sy; a[o + 7] = 0;
  a[o + 8] = (xz + wy) * sz; a[o + 9] = (yz - wx) * sz; a[o + 10] = (1 - xx - yy) * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
export function instGeo(base, count, withData) {
  const g = new THREE.BufferGeometry(); if (base.index) g.setIndex(base.index);
  for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  if (withData) g.setAttribute('aData', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
  g.setAttribute('iColor', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  return g;
}

export class City {
  constructor(scene, bldMat, propMat) {
    this.scene = scene; this.bldMat = bldMat; this.propMat = propMat;
    this.cells = []; this.buildings = []; this.props = []; this.cars = []; this.meshes = []; this.propMesh = {};
    this.byBlock = Array.from({ length: N * N }, () => []); this.smokers = []; this.landmarks = [];
    this.dirty = new Set();
    this.build(); this.bake();
  }

  /* ---------------- construction helpers ---------------- */
  newBuilding(name, x, z, mat, extra = {}) {
    const b = { id: this.buildings.length, name, x, z, mat, cells: [], hw: 0, hd: 0, h: 0, alive: 0, total: 0, nf: 0, floorN: [], floorA: [], check: false, checkT: 0, leveled: false, landmark: null, hintT: 0, crumble: 0, armorK: 1, ...extra };
    this.buildings.push(b); return b;
  }
  add(b, shape, x, y, z, sx, sy, sz, o = {}) {
    const mat = o.mat ?? b.mat, M = MAT[mat], r = this.rng, tint = Array.isArray(o.tint) ? o.tint : lin(o.tint ?? 0xffffff), j = 1 + (r() - .5) * .07;
    const f = o.floor ?? 0, hp = M.hp * r.range(.55, 1.45) * (o.hp ?? 1);
    const c = { b, shape, x, y, z, sx, sy, sz, yaw: o.yaw ?? 0, floor: f, mat, M, hp0: hp, hp, tint: [tint[0] * j, tint[1] * j, tint[2] * j], ts: o.ts ?? T.PANEL, tt: o.tt ?? T.ROOF, mask: o.mask ?? 15, w: r() * .98 + (mat === 'wood' ? 1 : 0), alive: true, below: null, side: null, mesh: null, idx: 0, rad: Math.max(sx, sz) * .5, core: !!o.core, orn: !!o.orn };
    b.cells.push(c); this.cells.push(c);
    b.nf = Math.max(b.nf, f + 1); b.h = Math.max(b.h, y + sy / 2);
    const ext = c.yaw ? Math.hypot(sx, sz) / 2 : 0;
    b.hw = Math.max(b.hw, Math.abs(x - b.x) + (ext || sx / 2)); b.hd = Math.max(b.hd, Math.abs(z - b.z) + (ext || sz / 2));
    return c;
  }
  /** hollow storey-by-storey box: facade cells around one core chunk */
  shell(b, cx, cz, nx, nz, f0, nf, y0, cw, ch, cd, o) {
    for (let f = 0; f < nf; f++) {
      const y = y0 + ch * (f + .5), gnd = f0 + f === 0;
      for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
        if (i > 0 && i < nx - 1 && k > 0 && k < nz - 1) continue;
        const mask = (i === nx - 1 ? 1 : 0) | (i === 0 ? 2 : 0) | (k === nz - 1 ? 4 : 0) | (k === 0 ? 8 : 0);
        this.add(b, 'box', cx + (i - (nx - 1) / 2) * cw, y, cz + (k - (nz - 1) / 2) * cd, cw, ch, cd, { ...o, ts: gnd && o.gnd !== undefined ? o.gnd : o.ts, mask, floor: f0 + f });
      }
      if (nx > 2 && nz > 2) this.add(b, 'box', cx, y, cz, (nx - 2) * cw, ch * .98, (nz - 2) * cd, { ...o, ts: T.INTERIOR, mask: 0, floor: f0 + f, core: true, hp: 1.3 });
    }
    return y0 + nf * ch;
  }
  parapet(b, cx, cz, w, d, y, f, tint, t = .5, h = .8) {
    const o = { tint, ts: T.PANEL, tt: T.PANEL, floor: f, orn: true, hp: .3 }, yy = y + h / 2 - .2;
    this.add(b, 'box', cx, yy, cz + d / 2, w + t, h, t, o); this.add(b, 'box', cx, yy, cz - d / 2, w + t, h, t, o);
    this.add(b, 'box', cx + w / 2, yy, cz, t, h, d - t, o); this.add(b, 'box', cx - w / 2, yy, cz, t, h, d - t, o);
  }
  roofJunk(b, cx, cz, w, d, y, f) {
    const r = this.rng, o = { mat: 'metal', floor: f, orn: true, hp: .4 };
    for (let i = 0, n = r.int(1, 3); i < n; i++) this.add(b, 'box', cx + r.range(-.3, .3) * w, y + .7, cz + r.range(-.3, .3) * d, r.range(1.4, 2.8), 1.4, r.range(1.4, 2.4), { ...o, tint: 0xc9ccc8, ts: T.METAL, tt: T.PANEL });
    if (r.chance(.35)) {
      const x = cx + r.range(-.25, .25) * w, z = cz + r.range(-.25, .25) * d;
      this.add(b, 'cyl', x, y + 2.7, z, 2.6, 2.8, 2.6, { ...o, mat: 'wood', tint: 0xa87848, ts: T.PANEL, mask: 31 });
      this.add(b, 'cone', x, y + 4.7, z, 3, 1.2, 3, { ...o, tint: 0x5d4633, ts: T.PANEL, tt: T.PANEL, mask: 31 });
      this.add(b, 'box', x, y + .65, z, 1.8, 1.3, 1.8, { ...o, tint: 0x6b5a48 });
    }
  }
  prop(type, x, z, yaw = 0, o = {}) {
    const p = { type, def: PROP_DEF[type], x, y: o.y ?? 0, z, yaw, s: o.s ?? 1, tint: o.tint ?? [1, 1, 1], state: 0, mesh: null, idx: 0, home: null, ai: o.ai ?? null };
    this.props.push(p); return p;
  }
  tree(x, z, kind) {
    const r = this.rng, t = kind ?? (r.chance(.25) ? 'pine' : 'tree');
    const c = t === 'pine' ? lin(r.pick([0x2f6b3a, 0x3d7a40, 0x27594a])) : t === 'palm' ? [1, 1, 1] : r.chance(.12) ? BLOSSOM : LEAF[Math.min(LEAF.length - 1, Math.floor(r() * r() * LEAF.length * 1.25))];
    this.prop(t, x, z, r() * TAU, { s: r.range(.8, 1.3), tint: c });
  }

  /* ---------------- city generation ---------------- */
  build() {
    const r = this.rng = makeRng(20260), blocks = new Uint8Array(N * N * 4);
    const fn = { S: this.suburb, M: this.midtown, D: this.downtown, T: this.meridian, C: this.cityHall, P: this.park, F: this.ferris, K: this.stadium, I: this.industry, W: this.powerPlant };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = PLAN[j][i], cx = (i - (N - 1) / 2) * PITCH, cz = (j - (N - 1) / 2) * PITCH;
      blocks[(j * N + i) * 4] = TYPE[k]; blocks[(j * N + i) * 4 + 3] = 255;
      const before = this.buildings.length;
      fn[k].call(this, cx, cz, r);
      this.streetside(cx, cz, k, r);
      for (let n = before; n < this.buildings.length; n++) { this.buildings[n].block = j * N + i; this.byBlock[j * N + i].push(this.buildings[n]); }
    }
    const tx = new THREE.DataTexture(blocks, N, N, THREE.RGBAFormat); tx.magFilter = tx.minFilter = THREE.NearestFilter; tx.needsUpdate = true; U.uBlocks.value = tx;
    // coastline: palms, parasols, boats
    for (let i = 0; i < 420; i++) {
      const a = r() * TAU, d = r.range(262, 360), x = Math.cos(a) * d, z = Math.sin(a) * d, s = islandSdf(x, z);
      if (s < -11 && s > -26 && Math.max(Math.abs(x), Math.abs(z)) > 264) this.tree(x, z, 'palm');
      else if (s < -5 && s > -10) this.prop('umbrella', x, z, r() * TAU, { tint: lin(r.pick([0xe4572e, 0xf2c14e, 0x3aa6b9, 0xf28fb0])), y: groundY(x, z) });
    }
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * TAU + r() * .15, c = Math.cos(a), s = Math.sin(a), d = 318 / Math.max(Math.abs(c), Math.abs(s)) * r.range(.95, 1.05) * (Math.abs(c * s) > .4 ? .9 : 1);
      this.prop('boat', c * d, s * d, r() * TAU, { y: WATER_Y - .15, tint: lin(r.pick([0xffffff, 0xd94f3a, 0x2f6fa8, 0xf0c040])), s: r.range(.9, 1.4) });
    }
    // moving traffic
    for (let i = 0; i < 120; i++) {
      const t = r(), type = t < .52 ? 'car' : t < .66 ? 'taxi' : t < .84 ? 'suv' : t < .94 ? 'truck' : 'bus';
      const tint = type === 'taxi' ? lin(0xf5b81c) : type === 'bus' ? lin(r.pick([0xd8432e, 0x2c78b8, 0x3f9a63])) : r.pick(CAR_COLORS);
      this.cars.push(this.prop(type, 0, 0, 0, { tint, ai: { i: 0, j: 0, di: 0, dj: 0, turn: false, v: 0, max: r.range(9, 14), tx: 0, tz: 0, seed: r.int(1, 1e9) } }));
    }
    for (let i = 0; i < 2; i++) this.prop('heli', 0, 0, 0, { y: 60, ai: { heli: true, a: i * Math.PI, r: 95 + i * 45, h: 62 + i * 16 } });
  }

  streetside(cx, cz, k, r) {
    const green = 'SPF'.includes(k), dense = 'DTCM'.includes(k);
    for (let s = 0; s < 4; s++) {
      const c = [1, 0, -1, 0][s], q = [0, 1, 0, -1][s]; // outward normal
      const at = (u, d) => [cx + c * d - q * u, cz + q * d + c * u];
      for (let u = -15; u <= 15; u += 7.5) if (r.chance(green ? .62 : dense ? .55 : .15)) { const [x, z] = at(u + r.range(-.8, .8), 19.2); this.tree(x, z, dense ? 'tree' : undefined); }
      for (const u of [-11.2, 11.2]) { const [x, z] = at(u, 20.2); this.prop('lamp', x, z, Math.atan2(c, q)); }
      if (r.chance(.3)) { const [x, z] = at(r.range(-15, 15), 20.3); this.prop('hydrant', x, z, Math.atan2(c, q)); }
      if (dense || k === 'P' || k === 'F') { const [x, z] = at(r.range(-8, 8), 18.1); this.prop('bench', x, z, Math.atan2(c, q)); }
      if (dense || k === 'I') { const [x, z] = at(20.1, 20.1); this.prop('signal', x, z, Math.atan2(-q, c)); }
      for (let u = -13; u <= 13; u += 6.4) if (r.chance(dense ? .3 : .16)) { const [x, z] = at(u, 22.05); this.prop(r.chance(.7) ? 'car' : 'suv', x, z, Math.atan2(-q, c) + (r.chance(.12) ? Math.PI : 0), { tint: r.pick(CAR_COLORS) }); }
    }
  }

  suburb(cx, cz, r) {
    for (const sz of [-1, 1]) for (let l = -1; l <= 1; l++) {
      const lx = cx + l * 11.6;
      if (r.chance(.06)) { for (let i = 0; i < 4; i++) this.tree(lx + r.range(-4, 4), cz + sz * r.range(4, 14)); continue; }
      const nf = r.chance(.45) ? 2 : 1, ch = 3.1, cw = 3.7, hx = lx - 1.5, hz = cz + sz * 7.6, tint = lin(r.pick(PAL.house)), rf = lin(r.pick(PAL.roof));
      const b = this.newBuilding('House', hx, hz, 'wood');
      for (let f = 0; f < nf; f++) for (const i of [-1, 1]) for (const k of [-1, 1]) {
        const door = k === sz && f === 0 && i === -1;
        this.add(b, 'box', hx + i * cw / 2, ch * (f + .5), hz + k * cw / 2, cw, ch, cw, { ts: door ? T.SIDEDOOR : T.SIDING, tint, tt: T.STUDS, mask: (i > 0 ? 1 : 2) | (k > 0 ? 4 : 8), floor: f });
      }
      // gable roof in four wedges; garage; chimney
      const y = nf * ch, rh = r.range(2.1, 3), along = r.chance(.5), e = cw + .44;
      for (const i of [-1, 1]) for (const k of [-1, 1])
        this.add(b, 'wedge', hx + i * e / 2, y + rh / 2, hz + k * e / 2, e, rh, e, { yaw: along ? (k > 0 ? 0 : Math.PI) : (i > 0 ? Math.PI / 2 : -Math.PI / 2), ts: T.SIDING, tt: T.SHINGLE, tint: rf, mask: 3, floor: nf });
      this.add(b, 'box', lx + 3.95, 1.35, hz + sz * .6, 3.3, 2.7, 5.4, { ts: T.GARAGE, tint, tt: T.SHINGLE, mask: sz > 0 ? 5 : 9, floor: 0 });
      if (r.chance(.6)) this.add(b, 'box', hx + cw * .7, y + rh * .75, hz - sz * cw * .55, .9, rh * 1.3, .9, { mat: 'brick', ts: T.BRICK, tint: 0xa8543a, floor: nf, orn: true, hp: .3 });
      if (r.chance(.55)) this.tree(lx + r.range(-5, -4), cz + sz * r.range(13, 15.5));
      if (r.chance(.5)) this.tree(lx + r.range(3.5, 5.2), cz + sz * r.range(1, 2.4));
      if (r.chance(.5)) this.prop(r.chance(.6) ? 'car' : 'suv', lx + 3.9, cz + sz * 14.6, sz > 0 ? 0 : Math.PI, { tint: r.pick(CAR_COLORS) });
      if (r.chance(.1)) this.prop('cow', lx + r.range(-3, 0), cz + sz * 1.8, r() * TAU);
    }
  }

  midtown(cx, cz, r) {
    const styles = [['brick', T.BRICK, PAL.brick], ['brick', T.STUCCO, PAL.stucco], ['concrete', T.OFFICE, PAL.office], ['brick', T.DECO, PAL.deco], ['brick', T.STUCCO, PAL.stucco]];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const bx = cx + sx * 9, bz = cz + sz * 9;
      if (r.chance(.09)) { // pocket park
        for (let i = 0; i < 5; i++) this.tree(bx + r.range(-6, 6), bz + r.range(-6, 6));
        this.prop('bench', bx, bz, r() * TAU); if (r.chance(.3)) this.prop('cow', bx + 2, bz + 2, r() * TAU); continue;
      }
      const [mat, ts, pal] = r.pick(styles), nx = r.int(3, 4), nz = r.int(3, 4), cw = nx === 4 ? 3.75 : 4.4, cd = nz === 4 ? 3.75 : 4.4, ch = 3.5, nf = r.int(3, 8), tint = lin(r.pick(pal));
      const b = this.newBuilding(mat === 'concrete' ? 'Office block' : ts === T.DECO ? 'Hotel' : 'Apartments', bx, bz, mat), o = { ts, tint, gnd: r.chance(.7) ? T.SHOP : ts };
      const step = nf > 5 && r.chance(.5), f1 = step ? nf - 2 : nf;
      let y = this.shell(b, bx, bz, nx, nz, 0, f1, 0, cw, ch, cd, o);
      if (step) { this.parapet(b, bx, bz, nx * cw, nz * cd, y, f1, tint, .4, .6); y = this.shell(b, bx, bz, nx - 1, nz - 1, f1, 2, y, cw, ch, cd, o); }
      const w = (step ? nx - 1 : nx) * cw, d = (step ? nz - 1 : nz) * cd;
      this.parapet(b, bx, bz, w, d, y, nf, tint); this.roofJunk(b, bx, bz, w, d, y, nf);
      if (r.chance(.12)) {
        this.add(b, 'box', bx, y + 4, bz, .5, 8, .5, { mat: 'metal', tint: 0x4a5258, floor: nf, orn: true });
        this.add(b, 'box', bx, y + 7.2, bz, 9, 4.6, .4, { mat: 'metal', ts: T.BILLBOARD, tt: T.METAL, mask: 12, floor: nf, orn: true });
      }
    }
    for (let i = 0; i < 2; i++) if (r.chance(.6)) this.prop('dumpster', cx + r.range(-1, 1), cz + r.range(-14, 14), r.chance(.5) ? 0 : Math.PI / 2);
  }

  tower(cx, cz, nx, nz, floors, r) {
    const style = r.pick([[T.GLASS, 'glass', PAL.glass], [T.RIBBON, 'glass', PAL.glass], [T.GRID, 'glass', PAL.glass], [T.DECO, 'concrete', PAL.deco], [T.OFFICE, 'concrete', PAL.office], [T.GLASS, 'glass', PAL.glass]]);
    const tint = lin(r.pick(style[2])), b = this.newBuilding(floors > 15 ? 'Skyscraper' : 'Tower', cx, cz, style[1]), cw = 4.2, ch = 3.8, o = { ts: style[0], tint, gnd: T.SHOP };
    let f = 0, y = 0, a = nx, c = nz; const tiers = nx >= 5 && nz >= 4 ? r.int(1, 3) : r.int(1, 2);
    for (let t = 0; t < tiers; t++) {
      const n = t === tiers - 1 ? floors - f : Math.round((floors - f) * r.range(.45, .65)); if (n <= 0) break;
      y = this.shell(b, cx, cz, a, c, f, n, y, cw, ch, cw, o); f += n; this.parapet(b, cx, cz, a * cw, c * cw, y, f, tint, .5, 1);
      if (t < tiers - 1) { a = Math.max(2, a - (a > 4 ? 2 : 1)); c = Math.max(2, c - (c > 4 ? 2 : 1)); }
    }
    const w = a * cw, d = c * cw, k = r();
    if (k < .3) {
      this.add(b, 'pyr', cx, y + 3, cz, w, 6, d, { tint: r.pick([0x3f8a78, 0xc79a3c, 0x7a4a3a]), ts: T.METAL, tt: T.METAL, floor: f });
      this.add(b, 'box', cx, y + 9, cz, .35, 7, .35, { mat: 'metal', tint: 0xdddddd, floor: f + 1, orn: true });
    } else {
      this.roofJunk(b, cx, cz, w, d, y, f);
      if (k < .55) this.add(b, 'box', cx, y + 6, cz, .4, 12, .4, { mat: 'metal', tint: 0xd8432e, floor: f, orn: true });
    }
    return b;
  }
  downtown(cx, cz, r) {
    const k = r();
    if (k < .3) this.tower(cx, cz, 6, 6, r.int(17, 23), r);
    else if (k < .65) { const v = r.chance(.5); for (const s of [-1, 1]) this.tower(cx + (v ? s * 9 : 0), cz + (v ? 0 : s * 9), v ? 3 : 6, v ? 6 : 3, r.int(10, 19), r); }
    else for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.tower(cx + sx * 9, cz + sz * 9, 3, 3, r.int(8, 18), r);
  }
  meridian(cx, cz) {
    const b = this.newBuilding('Meridian Tower', cx, cz, 'glass', { landmark: 'tower' }); this.landmarks.push(b);
    const o = { ts: T.GRID, tint: lin(0xf3d9a4), gnd: T.SHOP }; let y = 0, f = 0;
    for (const [n, fl] of [[6, 7], [5, 8], [4, 7], [3, 6]]) { y = this.shell(b, cx, cz, n, n, f, fl, y, 4.3, 3.9, 4.3, o); f += fl; this.parapet(b, cx, cz, n * 4.3, n * 4.3, y, f, 0xf6e7c4, .8, 1.3); }
    this.add(b, 'pyr', cx, y + 5, cz, 12, 10, 12, { tint: 0xd9a63c, ts: T.METAL, tt: T.METAL, floor: f });
    this.add(b, 'cone', cx, y + 17, cz, 1.4, 16, 1.4, { tint: 0xf0e6d0, ts: T.PANEL, tt: T.PANEL, floor: f + 1, mask: 31 });
    for (const [x, z] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) this.tree(cx + x * 15.5, cz + z * 15.5, 'tree');
  }
  cityHall(cx, cz) {
    const b = this.newBuilding('City Hall', cx, cz, 'concrete', { landmark: 'hall' }); this.landmarks.push(b);
    const st = 0xf4ead6, o = { ts: T.COLUMN, tint: lin(st), hp: .8 };
    this.add(b, 'box', cx, .5, cz, 31, 1, 19, { ts: T.PANEL, tt: T.PANEL, tint: st, floor: 0, hp: 2.5 });
    let y = this.shell(b, cx, cz, 6, 3, 1, 2, 1, 4.5, 4.6, 5, o); this.parapet(b, cx, cz, 27, 15, y, 3, st, .9, 1);
    y = this.shell(b, cx, cz, 2, 2, 3, 1, y, 5, 4, 5, { ...o, ts: T.DECO });
    this.add(b, 'cyl', cx, y + 2, cz, 9, 4, 9, { ts: T.COLUMN, tint: st, mask: 31, floor: 4 });
    this.add(b, 'dome', cx, y + 6.4, cz, 9.6, 5, 9.6, { ts: T.METAL, tt: T.METAL, tint: 0x4fae96, mask: 31, floor: 5 });
    this.add(b, 'cyl', cx, y + 9.6, cz, 1.6, 2, 1.6, { ts: T.PANEL, tint: st, mask: 31, floor: 6 });
    this.add(b, 'cone', cx, y + 13, cz, 1.4, 5, 1.4, { ts: T.METAL, tt: T.METAL, tint: 0xe0b03f, mask: 31, floor: 7 });
    for (const s of [-1, 1]) { for (let i = -2; i <= 2; i++) this.tree(cx + i * 6.5, cz + s * 15, 'tree'); this.prop('bench', cx + s * 5, cz + 12.6, 0); }
    for (let i = 0; i < 3; i++) this.prop('taxi', cx - 8 + i * 6, cz + 12.2, Math.PI / 2, { tint: lin(0xf5b81c) });
  }
  park(cx, cz, r) {
    for (let i = 0; i < 46; i++) {
      const a = r() * TAU, d = r.range(9.6, 23), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.max(Math.abs(x), Math.abs(z)) > 17 || Math.abs(d - 12.5) < 1.8 || Math.min(Math.abs(x), Math.abs(z)) < 2.2 || (x > 10 && z < -10)) continue; this.tree(cx + x, cz + z);
    }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .3; this.prop('bench', cx + Math.cos(a) * 10.4, cz + Math.sin(a) * 10.4, -a - Math.PI / 2); }
    for (let i = 0; i < 4; i++) this.prop('cow', cx + r.range(-15, 9), cz + (r.chance(.5) ? 1 : -1) * r.range(10, 16), r() * TAU);
    const kx = cx + 14, kz = cz - 14, b = this.newBuilding('Bandstand', kx, kz, 'wood');
    for (let i = 0; i < 4; i++) this.add(b, 'box', kx + (i % 2 ? 1.7 : -1.7), 1.6, kz + (i > 1 ? 1.7 : -1.7), .4, 3.2, .4, { tint: 0xffffff, ts: T.PANEL, floor: 0 });
    this.add(b, 'pyr', kx, 4.1, kz, 5.2, 1.9, 5.2, { tint: 0xc8452f, ts: T.SHINGLE, tt: T.SHINGLE, floor: 1 });
  }
  ferris(cx, cz, r) {
    const b = this.newBuilding('Ferris Wheel', cx, cz, 'metal', { landmark: 'wheel', armorK: 2.2 }); this.landmarks.push(b);
    b.base = this.prop('wheelbase', cx, cz, 0); b.wheel = this.prop('wheel', cx, cz, 0, { y: 16.5 }); b.gondolas = [];
    for (let i = 0; i < 12; i++) b.gondolas.push(this.prop('gondola', cx, cz, 0, { y: 16, tint: lin([0xe4472f, 0xf6c12f, 0x2f9fc2, 0x55b368, 0xd9669a, 0xf08a35][i % 6]) }));
    // the legs carry the wheel's hit points
    for (const x of [-1, 1]) for (let f = 0; f < 3; f++) this.add(b, 'box', cx + x * (4.6 - f * 1.8), 2.6 + f * 4.6, cz, .6, 4.4, 3.6, { tint: 0x2f6f9f, ts: T.METAL, floor: f, hp: 1.6 });
    for (const [x, z, c] of [[-13, 12, 0xe4572e], [13, 12, 0x2f8fb0], [-13, -12, 0xf2c14e], [13, -12, 0x5aa66b]]) {
      const k = this.newBuilding('Kiosk', cx + x, cz + z, 'wood');
      this.add(k, 'box', cx + x, 1.4, cz + z, 3.6, 2.8, 3.6, { tint: c, ts: T.SHOP, floor: 0 }); this.add(k, 'pyr', cx + x, 3.7, cz + z, 4.6, 1.8, 4.6, { tint: c, ts: T.PANEL, tt: T.PANEL, floor: 1 });
    }
    for (let i = 0; i < 26; i++) { const x = r.range(-17, 17), z = r.range(-17, 17); if (Math.hypot(x, z) > 15 && Math.abs(Math.abs(x) - 13) > 3) this.tree(cx + x, cz + z); }
  }
  stadium(cx, cz) {
    const b = this.newBuilding('Stadium', cx, cz, 'concrete', { landmark: 'stadium', armorK: .75 }); this.landmarks.push(b);
    const n = 30, P = Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a); return [cx + 15.6 * Math.sign(c) * Math.sqrt(Math.abs(c)), cz + 13.4 * Math.sign(s) * Math.sqrt(Math.abs(s))]; });
    for (let i = 0; i < n; i++) {
      const [ax, az] = P[i], [bx, bz] = P[i + 1], x = (ax + bx) / 2, z = (az + bz) / 2, len = Math.hypot(bx - ax, bz - az) + .7;
      let ux = bz - az, uz = -(bx - ax); if (ux * (cx - x) + uz * (cz - z) < 0) { ux = -ux; uz = -uz; }
      const yaw = Math.atan2(ux, uz), tint = [0xd8432e, 0xf4efe2, 0x2f6fa8][i % 3], w = { yaw, hp: .8 };
      this.add(b, 'box', x, 1.7, z, len, 3.4, 4.2, { ...w, ts: T.PANEL, tt: T.SEATS, tint: 0xe9e2d2, floor: 0 });
      this.add(b, 'wedge', x, 6.2, z, len, 5.6, 4.2, { ...w, ts: T.OFFICE, tt: T.SEATS, tint, mask: 11, floor: 1 });
      if (i % 2 === 0) this.add(b, 'box', x - ux / len * .8, 10.4, z - uz / len * .8, len * 1.4, .35, 3.4, { ...w, mat: 'metal', ts: T.PANEL, tt: T.PANEL, tint: 0xffffff, floor: 2, orn: true });
    }
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.prop('lamp', cx + x * 16.5, cz + z * 16.5, Math.atan2(-x, -z), { s: 2.4 });
  }
  industry(cx, cz, r) {
    const k = r();
    const tanks = (x0, z0) => {
      const b = this.newBuilding('Fuel depot', x0, z0, 'fuel');
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const h = r.range(5, 7);
        this.add(b, 'cyl', x0 + x * 4, h / 2, z0 + z * 4, 6.4, h, 6.4, { ts: T.PANEL, tt: T.PANEL, tint: r.pick([0xf0ede4, 0xe4572e, 0xf0ede4]), mask: 31, floor: 0 });
        this.add(b, 'dome', x0 + x * 4, h + .5, z0 + z * 4, 6.4, 1, 6.4, { mat: 'metal', ts: T.PANEL, tt: T.PANEL, tint: 0xd8d3c8, mask: 31, floor: 1, orn: true });
      }
    };
    const ware = (x0, z0, nx, nz) => {
      const b = this.newBuilding('Warehouse', x0, z0, 'metal'), tint = lin(r.pick(PAL.metal)), nf = r.int(1, 2), y = this.shell(b, x0, z0, nx, nz, 0, nf, 0, 4.6, 4.6, 4.6, { ts: T.METAL, gnd: T.DOCK, tint, tt: T.METAL });
      for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) this.add(b, 'wedge', x0 + (j - (nx - 1) / 2) * 4.6, y + 1.1, z0 + (i - (nz - 1) / 2) * 4.6, 4.6, 2.2, 4.6, { ts: T.METAL, tt: T.METAL, tint: 0xb9c2c4, mask: 8 | (j === nx - 1 ? 1 : 0) | (j === 0 ? 2 : 0), floor: nf, hp: .7 });
    };
    const stack = (x, z) => {
      const b = this.newBuilding('Smokestack', x, z, 'brick');
      for (let f = 0; f < 6; f++) this.add(b, 'cyl', x, 2.25 + f * 4.5, z, 3.2 - f * .28, 4.5, 3.2 - f * .28, { ts: T.BRICK, tint: f === 5 ? 0xf2efe6 : f === 4 ? 0xc93a26 : 0xb0644a, mask: 31, floor: f });
      this.smokers.push({ x, y: 27.5, z, b, t: 0 });
    };
    if (k < .4) { ware(cx - 5, cz - 7, 5, 4); tanks(cx + 8, cz + 10); stack(cx + 13.5, cz - 12); ware(cx - 9, cz + 11, 3, 2); }
    else if (k < .75) { ware(cx, cz + 8, 7, 4); tanks(cx - 9, cz - 9); stack(cx + 6, cz - 12); stack(cx + 12, cz - 12); }
    else { tanks(cx - 9, cz - 9); tanks(cx + 9, cz + 9); ware(cx + 9, cz - 8, 3, 4); ware(cx - 9, cz + 9, 3, 3); }
    for (let i = 0; i < 4; i++) this.prop(r.chance(.5) ? 'truck' : 'dumpster', cx + (i - 1.5) * 9, cz + (r.chance(.5) ? 18.6 : -18.6), Math.PI / 2, { tint: r.pick(CAR_COLORS) });
  }
  powerPlant(cx, cz) {
    const b = this.newBuilding('Power Plant', cx, cz, 'concrete', { landmark: 'power', armorK: .7 }); this.landmarks.push(b);
    for (const [ox, oz] of [[-8.5, -8], [8.5, -8]]) {
      const prof = [7.6, 6.7, 6.0, 5.5, 5.3, 5.5, 5.9];
      for (let f = 0; f < 7; f++) for (let i = 0; i < 14; i++) {
        const a = (i + (f % 2) * .5) / 14 * TAU, R = prof[f];
        this.add(b, 'box', cx + ox + Math.cos(a) * R, 2 + f * 4, cz + oz + Math.sin(a) * R, .9, 4, TAU * R / 14 + .35, { yaw: -a, ts: T.PANEL, tt: T.PANEL, tint: f === 6 ? 0xc8452f : 0xe4ded0, floor: f, hp: .6 });
      }
      this.smokers.push({ x: cx + ox, y: 29, z: cz + oz, b, t: 0, big: true });
    }
    for (let i = 0; i < 6; i++) this.prop('transformer', cx - 13 + i * 5.2, cz + 7 + (i % 2) * 5, 0);
    for (const x of [-14, 14]) this.prop('pylon', cx + x, cz + 15.5, 0);
  }

  /* ---------------- bake into instanced meshes ---------------- */
  bake() {
    const groups = new Map(), geos = this.shapeGeos = {};
    for (const k in SHAPES) geos[k] = SHAPES[k]();
    for (const c of this.cells) {
      const key = Math.floor((c.b.block % N) / 3) + 3 * Math.floor(Math.floor(c.b.block / N) / 3) + c.shape;
      if (!groups.has(key)) groups.set(key, []); groups.get(key).push(c);
    }
    for (const list of groups.values()) {
      const g = instGeo(geos[list[0].shape], list.length, true), m = new THREE.InstancedMesh(g, this.bldMat, list.length); m.castShadow = m.receiveShadow = true;
      list.forEach((c, i) => {
        c.mesh = m; c.idx = i; writeMat(m.instanceMatrix.array, i, c.x, c.y, c.z, 0, Math.sin(c.yaw / 2), 0, Math.cos(c.yaw / 2), c.sx, c.sy, c.sz);
        g.attributes.aData.array.set([c.ts, c.tt, c.mask, c.w], i * 4); g.attributes.iColor.array.set(c.tint, i * 3);
      });
      m.userData = { lo: 1e9, hi: -1, orig: m.instanceMatrix.array.slice() }; m.computeBoundingSphere(); m.boundingSphere.radius += 6;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m); this.meshes.push(m);
    }
    const hit = (a, c, g) => Math.abs(a.x - c.x) < (a.sx + c.sx) / 2 + g && Math.abs(a.z - c.z) < (a.sz + c.sz) / 2 + g;
    for (const b of this.buildings) {
      const fl = Array.from({ length: b.nf }, () => []); b.total = b.alive = b.cells.length; b.floorN = new Array(b.nf).fill(0);
      for (const c of b.cells) { fl[c.floor].push(c); if (!c.orn) b.floorN[c.floor]++; }
      b.floorA = b.floorN.slice(); b.floors = fl;
      for (const c of b.cells) {
        c.below = c.floor ? fl[c.floor - 1].filter((d) => hit(c, d, -.15)) : [];
        c.side = fl[c.floor].filter((d) => d !== c && hit(c, d, .3));
        if (c.floor && !c.below.length) c.below = fl[c.floor - 1].slice().sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z)).slice(0, 2);
      }
      b.pts = Math.round(b.cells.reduce((s, c) => s + c.M.pts, 0) * (b.landmark ? 1.2 : .6) / 50) * 50 + (b.landmark ? 2500 : 0);
      b.reach = Math.hypot(b.hw, b.hd);
    }
    const byType = {}; for (const p of this.props) (byType[p.type] ??= []).push(p);
    for (const t in byType) {
      const l = byType[t], g = instGeo(PROP_GEO[t](), l.length, false), m = new THREE.InstancedMesh(g, this.propMat, l.length);
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      l.forEach((p, i) => { p.mesh = m; p.idx = i; p.home = { x: p.x, y: p.y, z: p.z, yaw: p.yaw }; g.attributes.iColor.array.set(p.tint, i * 3); this.place(p); });
      this.scene.add(m); this.propMesh[t] = m;
    }
    this.totalCells = this.cells.length;
    this.resetTraffic();
  }
  place(p) { writeMat(p.mesh.instanceMatrix.array, p.idx, p.x, p.y, p.z, 0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2), p.s, p.s, p.s); p.mesh.instanceMatrix.needsUpdate = true; }

  /** remove a cell from its building's static mesh */
  hide(c) {
    const b = c.b; c.alive = false; b.alive--; if (!c.orn) b.floorA[c.floor]--; b.check = true;
    c.mesh.instanceMatrix.array.fill(0, c.idx * 16, c.idx * 16 + 16);
    const u = c.mesh.userData; if (c.idx < u.lo) u.lo = c.idx; if (c.idx > u.hi) u.hi = c.idx; this.dirty.add(c.mesh);
  }
  flush() {
    for (const m of this.dirty) { const u = m.userData, a = m.instanceMatrix; a.addUpdateRange(u.lo * 16, (u.hi - u.lo + 1) * 16); a.needsUpdate = true; u.lo = 1e9; u.hi = -1; }
    this.dirty.clear();
  }
  reset() {
    for (const m of this.meshes) { const a = m.instanceMatrix; a.array.set(m.userData.orig); a.clearUpdateRanges(); a.needsUpdate = true; m.userData.lo = 1e9; m.userData.hi = -1; }
    this.dirty.clear();
    for (const c of this.cells) { c.alive = true; c.hp = c.hp0; }
    for (const b of this.buildings) { b.alive = b.total; b.floorA = b.floorN.slice(); b.check = b.leveled = false; b.hintT = b.crumble = 0; }
    for (const p of this.props) { Object.assign(p, p.home); p.state = 0; this.place(p); }
    this.resetTraffic();
  }

  /* ---------------- traffic ---------------- */
  resetTraffic() {
    for (const p of this.cars) {
      const a = p.ai, r = makeRng(a.seed); a.rng = r; a.i = r.int(0, N); a.j = r.int(0, N); this.pickTurn(a, null, r);
      const u = r(), [sx, sz] = this.lane(a, 0), [ex, ez] = this.lane(a, 1);
      p.x = sx + (ex - sx) * u; p.z = sz + (ez - sz) * u; p.yaw = Math.atan2(a.di, a.dj); a.turn = false; a.tx = ex; a.tz = ez; a.v = a.max;
    }
  }
  lane(a, end) { const x = -HALF + a.i * PITCH, z = -HALF + a.j * PITCH, d = end ? PITCH - 9 : 9; return [x + a.di * d - a.dj * 2.7, z + a.dj * d + a.di * 2.7]; }
  pickTurn(a, tor, r) {
    let best = null, bs = -1e9;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = a.i + di, nj = a.j + dj; if (ni < 0 || nj < 0 || ni > N || nj > N) continue;
      let s = r(); if (di === -a.di && dj === -a.dj) s -= 2;
      if (tor) { const d = Math.hypot(-HALF + ni * PITCH - tor.x, -HALF + nj * PITCH - tor.z); if (d < 130) s += d / 40; }
      if (s > bs) { bs = s; best = [di, dj]; }
    }
    a.di = best[0]; a.dj = best[1];
  }
  updateTraffic(dt, tor, rubble, time) {
    const seg = this._seg ??= new Map(); seg.clear();
    for (const p of this.cars) if (p.state === 0) { const a = p.ai, k = a.i * 1000 + a.j * 20 + (a.di + 1) * 3 + a.dj + 1 + (a.turn ? 500000 : 0); let l = seg.get(k); if (!l) seg.set(k, l = []); l.push(p); a.k = k; }
    for (const p of this.cars) {
      if (p.state !== 0) continue; const a = p.ai, dx = a.tx - p.x, dz = a.tz - p.z, d = Math.hypot(dx, dz);
      const td = Math.hypot(p.x - tor.x, p.z - tor.z), panic = tor.presence > .3 && td < 75 + tor.R * 3; let goal = a.max * (panic ? 1.75 : 1) * (a.turn ? .6 : 1);
      if (!a.turn) for (const q of seg.get(a.k)) { if (q === p) continue; const f = (q.x - p.x) * a.di + (q.z - p.z) * a.dj; if (f > 0 && f < 8.5) goal = Math.min(goal, Math.max(0, (f - 5.2) * 3)); }
      if (rubble(p.x + a.di * 3, p.z + a.dj * 3) > .9) goal = Math.min(goal, 1.5);
      a.v += clamp(goal - a.v, -22 * dt, 9 * dt);
      if (d < Math.max(.6, a.v * dt * 1.2)) {
        if (!a.turn) { a.i += a.di; a.j += a.dj; this.pickTurn(a, panic ? tor : null, a.rng); [a.tx, a.tz] = this.lane(a, 0); a.turn = true; } else { [a.tx, a.tz] = this.lane(a, 1); a.turn = false; }
      } else { p.x += dx / d * a.v * dt; p.z += dz / d * a.v * dt; }
      let e = Math.atan2(a.tx - p.x, a.tz - p.z) - p.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); p.yaw += e * Math.min(1, dt * (4 + a.v * .25));
      p.y += (rubble(p.x, p.z) * .8 - p.y) * Math.min(1, dt * 8); this.place(p);
    }
    for (const p of this.helis ??= this.props.filter((q) => q.type === 'heli')) {
      if (p.state !== 0) continue; const a = p.ai, R = a.r + tor.R * 3; a.a += dt * .17;
      p.x = tor.x * .6 + Math.cos(a.a) * R; p.z = tor.z * .6 + Math.sin(a.a) * R; p.y = a.h + Math.sin(time * .6 + a.r) * 4; p.yaw = Math.atan2(tor.x - p.x, tor.z - p.z); this.place(p);
    }
    for (const b of this.landmarks) if (b.wheel && b.wheel.state === 0) {
      const w = b.wheel, an = time * .14; writeMat(w.mesh.instanceMatrix.array, w.idx, w.x, w.y, w.z, 0, 0, Math.sin(an / 2), Math.cos(an / 2), 1, 1, 1); w.mesh.instanceMatrix.needsUpdate = true;
      b.gondolas.forEach((g, i) => { if (g.state !== 0) return; const q = an + i / 12 * TAU; g.x = w.x + Math.cos(q) * 14.6; g.y = w.y + Math.sin(q) * 14.6 - 1; g.z = w.z; this.place(g); });
    }
  }
}
