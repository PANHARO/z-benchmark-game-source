import * as THREE from 'three';
import { N, PITCH, WORLD, WATER_Y, TAU, clamp, groundY, rnd, islandSdf, makeRng } from './util.js';
import { instGeo, writeMat } from './city.js';
import { TILE as T } from './textures.js';

const G = 25, FREE = 0, SLEEP = 1, GROUP = 2;
const RN = 330, RC = WORLD / RN; // rubble height-field resolution

/** irregular lump used for small rubble */
function shardGeo() {
  const g = new THREE.IcosahedronGeometry(.62, 0), p = g.attributes.position, r = makeRng(3), h = new Map();
  for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(2) + p.getY(i).toFixed(2) + p.getZ(i).toFixed(2); if (!h.has(k)) h.set(k, [r.range(.6, 1.35), r.range(.5, 1.2), r.range(.6, 1.35)]); const s = h.get(k); p.setXYZ(i, p.getX(i) * s[0], p.getY(i) * s[1], p.getZ(i) * s[2]); }
  g.computeVertexNormals(); return g;
}

export class Physics {
  constructor(scene, city, debrisMat, shardMat, fx, on) {
    this.city = city; this.fx = fx; this.on = on; this.active = []; this.groups = []; this.rollers = []; this.time = 0;
    this.rub = new Float32Array(RN * RN); this.pools = {}; this.crumbling = new Set();
    const caps = { box: 2600, wedge: 220, cyl: 120, cone: 16, pyr: 40, dome: 40, shard: 1300 };
    for (const k in caps) {
      const n = caps[k], shard = k === 'shard', g = instGeo(shard ? shardGeo() : city.shapeGeos[k], n, !shard), m = new THREE.InstancedMesh(g, shard ? shardMat : debrisMat, n);
      m.instanceMatrix.array.fill(0); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = !shard; scene.add(m);
      this.pools[k] = { mesh: m, cap: n, slots: new Array(n).fill(null), cur: 0, used: 0 };
    }
    this.rubbleAt = this.rubbleAt.bind(this);
  }

  /* ---------------- rubble height-field: settled debris piles up ---------------- */
  rubbleAt(x, z) { const i = ((x + WORLD / 2) / RC) | 0, j = ((z + WORLD / 2) / RC) | 0; return i < 0 || j < 0 || i >= RN || j >= RN ? 0 : this.rub[j * RN + i]; }
  pile(b, s) {
    const i0 = ((b.x + WORLD / 2) / RC) | 0, j0 = ((b.z + WORLD / 2) / RC) | 0, v = b.vol * .05 * s;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = i0 + i, c = j0 + j; if (a < 0 || c < 0 || a >= RN || c >= RN) continue; const k = c * RN + a; this.rub[k] = clamp(this.rub[k] + v * (i || j ? .45 : 1), 0, 5.5); }
  }

  /* ---------------- pools ---------------- */
  slot(pool) {
    for (let n = 0; n < pool.cap; n++) { const i = pool.cur; pool.cur = (pool.cur + 1) % pool.cap; const b = pool.slots[i]; if (!b) return i; if (b.state === SLEEP && n < pool.cap && pool.used >= pool.cap * .97) { this.free(b); return i; } }
    for (let n = 0; n < 60; n++) { const i = pool.cur; pool.cur = (pool.cur + 1) % pool.cap; const b = pool.slots[i]; if (b && b.state !== GROUP) { this.free(b); return i; } }
    return -1;
  }
  free(b) {
    if (b.dead) return; b.dead = true; if (b.state === SLEEP && b.vol > 1) this.pile(b, -1);
    b.mesh.instanceMatrix.array.fill(0, b.idx * 16, b.idx * 16 + 16); b.mesh.instanceMatrix.needsUpdate = true;
    if (b.pool) { b.pool.slots[b.idx] = null; b.pool.used--; } if (b.prop) b.prop.state = 2;
  }
  body(o) {
    const b = { kind: 'cell', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0, sx: 1, sy: 1, sz: 1, rad: .5, vol: 1, m: 1, state: FREE, age: 0, life: 1e9, still: 0, cap: 0, exit: 0, flung: 0, fade: 1, dying: 0, j: Math.random(), gen: 0, grow: 0, pts: 0, dead: false, hitT: 0, pool: null, prop: null, mesh: null, idx: 0, tint: null, M: null, rx: 0, ry: 0, rz: 0, yaw: 0, ...o };
    b.exit = rnd(2.6, 7.5); this.active.push(b); return b;
  }
  attr(pool, i, data, tint) {
    const g = pool.mesh.geometry.attributes; g.iColor.array.set(tint, i * 3); g.iColor.addUpdateRange(i * 3, 3); g.iColor.needsUpdate = true;
    if (data) { g.aData.array.set(data, i * 4); g.aData.addUpdateRange(i * 4, 4); g.aData.needsUpdate = true; }
  }
  chunk(shape, x, y, z, sx, sy, sz, yaw, data, tint, M, o) {
    const pool = this.pools[shape], i = this.slot(pool); if (i < 0) return null; this.attr(pool, i, data, tint);
    const vol = sx * sy * sz, b = this.body({ pool, mesh: pool.mesh, idx: i, x, y, z, sx, sy, sz, qy: Math.sin(yaw / 2), qw: Math.cos(yaw / 2), yaw, rad: Math.max(.18, Math.min(sx, sy, sz) * .42), vol, m: M.m * clamp(Math.cbrt(vol / 45), .45, 1.5), M, tint, data, shape, grow: M.grow, ...o });
    pool.slots[i] = b; pool.used++; this.put(b); return b;
  }
  fromCell(c, o = {}) { return this.chunk(c.shape, c.x, c.y, c.z, c.sx, c.sy, c.sz, c.yaw, [c.ts, c.tt, c.mask, c.w], c.tint, c.M, o); }
  shards(x, y, z, M, n, spd, size = 1, up = 0) {
    const pool = this.pools.shard; if (pool.used > pool.cap * .92) n = Math.ceil(n * .3);
    for (let k = 0; k < n; k++) {
      const i = this.slot(pool); if (i < 0) return; const tint = M.shards[(Math.random() * M.shards.length) | 0]; this.attr(pool, i, null, tint);
      const s = size * rnd(.35, 1.25), a = Math.random() * TAU, thin = M.snd === 'glass' || M.snd === 'wood';
      const b = this.body({ kind: 'shard', pool, mesh: pool.mesh, idx: i, x: x + rnd(-1.5, 1.5), y: y + rnd(-1.2, 1.2), z: z + rnd(-1.5, 1.5), vx: Math.cos(a) * spd * Math.random(), vy: up + rnd(-.2, .8) * spd, vz: Math.sin(a) * spd * Math.random(), sx: s * (M.snd === 'wood' ? 2 : 1), sy: s * (thin ? .22 : .8), sz: s * (thin ? .6 : 1), rad: s * .22, vol: .1, m: .55, M, tint, life: rnd(4, 10), wx: rnd(-9, 9), wy: rnd(-9, 9), wz: rnd(-9, 9) });
      pool.slots[i] = b; pool.used++;
    }
  }
  put(b) { const f = b.fade; writeMat(b.mesh.instanceMatrix.array, b.idx, b.x, b.y, b.z, b.qx, b.qy, b.qz, b.qw, b.sx * f, b.sy * f, b.sz * f); b.mesh.instanceMatrix.needsUpdate = true; }

  /* ---------------- making things come apart ---------------- */
  /** tear one cell out of its building */
  detach(c, tor, how = 'wind') {
    if (!c.alive) return; this.city.hide(c); this.on.cell(c, how);
    if (c.mat === 'fuel') { this.explode(c.x, c.y, c.z, 1); this.on.fuel(c); }
    let vx = rnd(-3, 3), vy = rnd(0, 4), vz = rnd(-3, 3);
    if (tor && how !== 'fall') { const dx = c.x - tor.ax(c.y), dz = c.z - tor.az(c.y), d = Math.hypot(dx, dz) + .01, s = tor.vt * .4; vx += -dz / d * s; vz += dx / d * s; vy += tor.vt * .16; }
    const spin = { wx: rnd(-2.5, 2.5), wy: rnd(-2.5, 2.5), wz: rnd(-2.5, 2.5), vx, vy, vz };
    if (c.core && c.sx * c.sz > 30) { // a whole floor core: split it in four
      for (const i of [-1, 1]) for (const k of [-1, 1]) this.chunk('box', c.x + i * c.sx / 4, c.y, c.z + k * c.sz / 4, c.sx / 2 * rnd(.6, .96), c.sy * (Math.random() < .6 ? .2 : .7), c.sz / 2 * rnd(.6, .96), 0, [T.INTERIOR, T.PANEL, i * k > 0 ? 15 : 0, Math.random() * .98], [1, 1, 1], c.M, { ...spin, vx: vx + i * 3, vz: vz + k * 3 });
    } else if (!this.panelize(c, spin)) this.fromCell(c, spin);
    if (Math.random() < .8) this.shards(c.x, c.y, c.z, c.M, c.orn ? 1 : 2 + (Math.random() * 2 | 0), 9, .9, 3);
    this.fx.dustCell(c, 1); this.on.crash(c.M.snd, c.x, c.y, c.z, c.orn ? .3 : 1);
  }
  /** rip a room into a facade panel and a floor slab instead of one solid block */
  panelize(c, v) {
    const p = this.pools.box; if (c.shape !== 'box' || c.orn || Math.random() > .55 || Math.min(c.sx, c.sz) < 2.4 || c.sy < 2 || p.used > p.cap * .8) return false;
    const alongX = c.mask & 3, dir = alongX ? (c.mask & 1 ? 1 : -1) : (c.mask & 4 ? 1 : -1), sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), o = .4, lx = alongX ? dir * (c.sx * .5 - o) : 0, lz = alongX ? 0 : dir * (c.sz * .5 - o), slab = c.mat === 'wood' ? T.STUDS : T.PANEL;
    this.chunk('box', c.x + lx * cs + lz * sn, c.y, c.z - lx * sn + lz * cs, alongX ? .7 : c.sx * .97, c.sy * .97, alongX ? c.sz * .97 : .7, c.yaw, [c.ts, slab, c.mask, c.w], c.tint, c.M, { ...v, gen: 0 });
    this.chunk('box', c.x - lx * .2, c.y - c.sy * .4, c.z - lz * .2, c.sx * rnd(.6, .95), .55, c.sz * rnd(.6, .95), c.yaw, [slab, c.tt === T.SHINGLE ? slab : c.tt, 15, .5], c.tint, c.M, { ...v, vx: v.vx * .6, vz: v.vz * .6, wx: -v.wx, wz: -v.wz, gen: 1 });
    return true;
  }
  fracture(b) {
    if (b.gen > 0 || b.dead || b.kind !== 'cell' || Math.max(b.sx, b.sz) < 2.6) return false;
    const p = this.pools[b.shape]; if (b.shape !== 'box' || p.used > p.cap * .85) { b.gen = 1; return false; }
    const lx = b.sx >= b.sz, n = Math.max(b.sx, b.sz) > 6 ? 3 : 2, data = [b.data[0], b.data[1], b.data[2] & 12, b.data[3]];
    for (let i = 0; i < n; i++) {
      const u = ((i + .5) / n - .5) * (lx ? b.sx : b.sz), k = rnd(.7, 1);
      this.chunk('box', b.x + (lx ? u : rnd(-.5, .5)), b.y + rnd(0, .8), b.z + (lx ? rnd(-.5, .5) : u), lx ? b.sx / n * .94 : b.sx * k, b.sy * rnd(.45, .9), lx ? b.sz * k : b.sz / n * .94, b.yaw, data, b.tint, b.M, { gen: 1, vx: b.vx * .7 + rnd(-5, 5), vy: Math.abs(b.vy) * .28 + rnd(0, 4), vz: b.vz * .7 + rnd(-5, 5), wx: rnd(-4, 4), wy: rnd(-3, 3), wz: rnd(-4, 4), qx: b.qx, qy: b.qy, qz: b.qz, qw: b.qw, cap: b.cap });
    }
    this.shards(b.x, b.y, b.z, b.M, 3, 9, .9, 4); this.free(b); return true;
  }
  explode(x, y, z, k) {
    this.fx.explosion(x, y, z, k); this.on.boom(x, y, z, k);
    this.blast(x, z, 15 * k, 26 * k, y); this.push(x, y, z, 24 * k, 34);
  }
  /** instantaneous radial damage to structures */
  blast(x, z, r, dmg, y = -1, tor = null) {
    this.eachBuilding(x, z, r, (b) => { for (const c of b.cells) { if (!c.alive) continue; const d = y < 0 ? Math.hypot(c.x - x, c.z - z) : Math.hypot(c.x - x, c.y - y, c.z - z), f = 1 - (d - c.rad) / r; if (f <= 0) continue; const e = dmg * Math.min(1, f * 1.3) - c.M.armor * b.armorK * .5; if (e > 0) { c.hp -= e; if (c.hp <= 0) this.queue.push([c, tor]); } } });
  }
  push(x, y, z, r, s, up = .6) {
    for (const b of this.active) { if (b.state === GROUP || b.dead) continue; const dx = b.x - x, dy = b.y - y, dz = b.z - z, d = Math.hypot(dx, dy, dz) + .1; if (d > r) continue; const f = s * (1 - d / r) / Math.max(.6, b.m); if (b.state === SLEEP) this.wake(b); b.vx += dx / d * f; b.vz += dz / d * f; b.vy += (dy / d * .5 + up) * f; b.cap = 0; b.flung = 1.2; }
  }
  eachBuilding(x, z, r, fn) {
    const i0 = Math.max(0, Math.floor((x - r) / PITCH + N / 2)), i1 = Math.min(N - 1, Math.floor((x + r) / PITCH + N / 2)), j0 = Math.max(0, Math.floor((z - r) / PITCH + N / 2)), j1 = Math.min(N - 1, Math.floor((z + r) / PITCH + N / 2));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const b of this.city.byBlock[j * N + i]) if (b.alive && Math.abs(x - b.x) < r + b.hw && Math.abs(z - b.z) < r + b.hd) fn(b);
  }
  queue = [];

  /** continuous wind damage from one vortex */
  windDamage(tor, dt) {
    const P = tor.power * tor.boost;
    this.eachBuilding(tor.x, tor.z, tor.radAt(tor.H) * 1.2 + 6, (b) => {
      let worked = false, blocked = false;
      for (const c of b.cells) {
        if (!c.alive || c.y > tor.H * 1.05) continue; const r = Math.min(tor.radAt(c.y) * 1.12, tor.R * (1.15 + .8 * c.y / tor.H)) + 1, dx = c.x - tor.ax(c.y), dz = c.z - tor.az(c.y), d = Math.hypot(dx, dz) - c.rad * .7; if (d > r) continue;
        const f = d > 0 ? 1 - d * d / (r * r) * .65 : 1, e = P * f * (1 - .3 * c.y / tor.H) - c.M.armor * b.armorK * (tor.sat ? .6 : 1);
        if (e > 0) { c.hp -= e * dt; worked = true; if (c.hp <= 0) this.queue.push([c, tor]); } else blocked = true;
      }
      if (blocked && !worked && !tor.sat) { if (Math.random() < dt * 7) { const c = b.cells[(Math.random() * b.cells.length) | 0]; if (c.alive && c.y < 25) this.shards(c.x, c.y, c.z, c.M, 1, 7, .6, 2); } this.on.tooStrong(b); }
    });
  }
  flushQueue() {
    let n = 0; const q = this.queue;
    while (q.length && n < 34) { const [c, tor] = q.shift(); if (c.alive) { this.detach(c, tor, tor ? 'wind' : 'blast'); n++; } }
    if (q.length > 900) q.length = 900;
  }

  /* ---------------- structural integrity ---------------- */
  structure(dt, tor) {
    for (const b of this.city.buildings) {
      if (b.crumble > 0) { b.crumble -= dt; if (b.crumble <= 0) { let k = 0; for (const c of b.cells) if (c.alive) { if (k++ < 14) this.detach(c, null, 'fall'); } if (k > 14) b.crumble = .09; } }
      if (!b.check || this.time < b.checkT) continue; b.check = false; b.checkT = this.time + .09;
      if (!b.leveled && b.alive / b.total < .34) { b.leveled = true; b.crumble = .5; this.on.leveled(b); if (b.wheel) this.releaseWheel(b, tor); }
      if (b.crumble > 0) continue;
      let failed = false;
      for (let f = 0; f < b.nf - 1 && !failed; f++) {
        if (!b.floorN[f] || b.floorA[f] / b.floorN[f] >= .46) continue; let above = 0, top = 0; for (const c of b.cells) if (c.alive && c.floor > f) { above++; top = Math.max(top, c.floor); }
        if (!above) continue; failed = true; if (top - f >= 3 && above >= 12) this.topple(b, f + 1, tor); else for (const c of b.cells) if (c.alive && c.floor > f) this.detach(c, null, 'fall');
      }
      if (!failed) for (let f = 1; f < b.nf; f++) for (const c of b.floors[f]) { if (!c.alive) continue; let ok = false; for (const d of c.below) if (d.alive) { ok = true; break; } if (!ok) { let s = 0; for (const d of c.side) if (d.alive) s++; if (s < 1 || c.orn) this.detach(c, null, 'fall'); else if (!c.weak) { c.weak = true; c.hp *= .5; } } }
    }
  }
  /** everything from floor f upward keels over as one rigid piece */
  topple(b, f0, tor) {
    const cells = b.cells.filter((c) => c.alive && c.floor >= f0); let cx = 0, cz = 0, y0 = 1e9, top = 0, sx = 0, sz = 0, n = 0;
    for (const c of cells) { cx += c.x; cz += c.z; y0 = Math.min(y0, c.y - c.sy / 2); top = Math.max(top, c.y); } cx /= cells.length; cz /= cells.length;
    for (const c of b.floors[f0 - 1]) if (!c.alive && !c.orn) { sx += c.x - cx; sz += c.z - cz; n++; }
    let dx = n ? sx / n : 0, dz = n ? sz / n : 0; const a = tor ? Math.atan2(tor.z - cz, tor.x - cx) : 0; dx += Math.cos(a) * 1.2 - Math.sin(a) * 2 + rnd(-1, 1); dz += Math.sin(a) * 1.2 + Math.cos(a) * 2 + rnd(-1, 1); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const half = Math.min(b.hw, b.hd) * .55, g = { b, x: cx + dx * half, y: y0, z: cz + dz * half, vy: 0, ang: .02, w: .1, kx: dz, kz: -dx, dx, dz, h: Math.max(8, top - y0), list: [], t: 0, slam: false, n: cells.length };
    for (const c of cells) { this.city.hide(c); this.on.cell(c, 'fall'); if (c.mat === 'fuel') this.on.fuel(c); const o = this.fromCell(c, { state: GROUP, rx: c.x - g.x, ry: c.y - g.y, rz: c.z - g.z }); if (o) g.list.push(o); }
    this.groups.push(g); this.on.topple(b, cells.length, g); for (let i = 0; i < 10; i++) this.fx.dust(cx + rnd(-b.hw, b.hw), y0 + rnd(-2, 2), cz + rnd(-b.hd, b.hd), rnd(-7, 7), rnd(0, 4), rnd(-7, 7), rnd(5, 9), rnd(1.6, 3), .62, .56, .5, .55);
  }
  stepGroups(dt, tor) {
    for (let gi = this.groups.length - 1; gi >= 0; gi--) {
      const g = this.groups[gi]; g.t += dt; g.w += Math.sin(Math.min(g.ang, 1.6) + .05) * G / (g.h * .62) * 1.7 * dt; g.ang += g.w * dt;
      if (g.y > 0) { g.vy = Math.max(g.vy - 15 * dt, -13); g.y = Math.max(0, g.y + g.vy * dt); for (const c of g.b.cells) if (c.alive && c.y + c.sy * .3 > g.y) this.detach(c, null, 'fall'); } else g.vy = 0;
      const s = Math.sin(g.ang / 2), qw = Math.cos(g.ang / 2), qx = g.kx * s, qz = g.kz * s, sa = Math.sin(g.ang), ca = Math.cos(g.ang); let out = 0, hitN = 0;
      for (let i = g.list.length - 1; i >= 0; i--) {
        const b = g.list[i]; if (b.dead) { g.list.splice(i, 1); continue; }
        // rodrigues about a horizontal axis (kx,0,kz)
        const dot = (g.kx * b.rx + g.kz * b.rz) * (1 - ca), crx = -g.kz * b.ry, cry = g.kz * b.rx - g.kx * b.rz, crz = g.kx * b.ry;
        const ox = b.rx * ca + crx * sa + g.kx * dot, oy = b.ry * ca + cry * sa, oz = b.rz * ca + crz * sa + g.kz * dot;
        b.x = g.x + ox; b.y = g.y + oy; b.z = g.z + oz; const yy = Math.sin(b.yaw / 2), yw = Math.cos(b.yaw / 2);
        b.qx = qx * yw - qz * yy; b.qy = qw * yy; b.qz = qz * yw + qx * yy; b.qw = qw * yw;
        let hit = b.y < b.sy * .45 + this.rubbleAt(b.x, b.z) * .5, wind = false;
        if (!hit && (i + gi + this.tick) % 5 === 0) { const c = this.cellAt(b.x, b.y, b.z, g.b); if (c) { hit = true; for (const d of [c, ...c.side]) { d.hp -= Math.max(.4, 4 + g.w * 6 - d.M.armor * .6) * (d === c ? 1 : .5); if (d.hp <= 0) this.queue.push([d, null]); } } }
        if (!hit && tor.presence > .4) { const rx = b.x - tor.ax(b.y), rz = b.z - tor.az(b.y), rr = tor.radAt(b.y) * .85; if (rx * rx + rz * rz < rr * rr && Math.random() < dt * 1.1) wind = true; }
        if (hit || wind || g.t > 9) {
          g.list.splice(i, 1); b.state = FREE; const sp = Math.hypot(ox, oy, oz) * g.w; b.vx = g.w * -g.kz * oy * (hit ? .5 : 1) + rnd(-4, 4); b.vz = g.w * g.kx * oy * (hit ? .5 : 1) + rnd(-4, 4); b.vy = hit ? rnd(1, 4 + sp * .2) : g.w * (g.kz * ox - g.kx * oz); b.wx = rnd(-3, 3); b.wy = rnd(-2, 2); b.wz = rnd(-3, 3); b.age = .3;
          if (hit) { out++; hitN += sp; if (out < 9) { this.fx.dust(b.x, Math.max(1, b.y), b.z, g.dx * sp * .3 + rnd(-9, 9), rnd(1, 7), g.dz * sp * .3 + rnd(-9, 9), rnd(5, 11), rnd(1.8, 3.6), .60, .55, .49, .6); this.fracture(b); } }
        } else this.put(b);
      }
      if (hitN > 40) { this.on.slam(g.x + g.dx * g.h * .5, g.z + g.dz * g.h * .5, clamp(hitN / 260, .15, 1.2), g.n); }
      if (!g.list.length) this.groups.splice(gi, 1);
    }
  }
  cellAt(x, y, z, not) {
    const i = Math.floor(x / PITCH + N / 2), j = Math.floor(z / PITCH + N / 2); if (i < 0 || j < 0 || i >= N || j >= N) return null;
    for (const b of this.city.byBlock[j * N + i]) { if (b === not || !b.alive || y > b.h || Math.abs(x - b.x) > b.hw + .5 || Math.abs(z - b.z) > b.hd + .5) continue; for (const c of b.cells) if (c.alive && Math.abs(y - c.y) < c.sy * .5 + .4 && Math.abs(x - c.x) < c.sx * .5 + .5 && Math.abs(z - c.z) < c.sz * .5 + .5) return c; }
    return null;
  }

  /* ---------------- props ---------------- */
  grab(p, v = {}) {
    p.state = 1; const d = p.def, long = p.type === 'bus' || p.type === 'truck';
    return this.body({ kind: 'prop', prop: p, mesh: p.mesh, idx: p.idx, x: p.x, y: p.y, z: p.z, qy: Math.sin(p.yaw / 2), qw: Math.cos(p.yaw / 2), sx: p.s, sy: p.s, sz: p.s, rad: d.r * .55, vol: long ? 5 : 1.5, m: d.m, grow: d.grow, wx: rnd(-2, 2), wy: rnd(-2, 2), wz: rnd(-2, 2), vy: 5, ...v });
  }
  props(tor) {
    const r = tor.R * 1.45 + 1.6, far = r + 3;
    for (const p of this.city.props) {
      if (p.state !== 0) continue; const y = p.y > 6 ? p.y : 0, dx = p.x - tor.ax(y), dz = p.z - tor.az(y); if (dx > far || dx < -far || dz > far || dz < -far || p.def.pts === 0 || p.type === 'gondola') { if (y < 6 || p.type !== 'heli') continue; }
      const d = Math.hypot(dx, dz), rr = y ? tor.radAt(y) * 1.5 + 3 : r; if (d > rr + p.def.r || y > tor.H) continue;
      if (p.def.tier > tor.level) { this.on.tooStrong({ name: p.def.name, x: p.x, z: p.z, h: p.def.h, mat: 'brick', prop: true }); continue; }
      if (d > rr * .7 && Math.random() < .8) continue;
      const s = tor.vt * .35; this.grab(p, { vx: -dz / (d + .1) * s, vz: dx / (d + .1) * s, vy: 6 }); this.on.prop(p);
    }
  }
  releaseWheel(b, tor) {
    const w = b.wheel; if (w.state) return; w.state = 1; b.base.state = 0; this.grab(b.base, { vy: 3 });
    const dir = tor && tor.x > w.x ? -1 : 1; this.rollers.push({ p: w, x: w.x, z: w.z, y: w.y, v: 4, dir, a: 0, t: 0, tip: 0 });
    b.gondolas.forEach((g, i) => { if (g.state === 0) this.grab(g, { vx: rnd(-14, 14), vy: rnd(4, 18), vz: rnd(-14, 14) }); });
  }
  stepRollers(dt) {
    for (let i = this.rollers.length - 1; i >= 0; i--) {
      const r = this.rollers[i], g = groundY(r.x, r.z), rest = 14.3 + g; r.t += dt; r.y += (rest - r.y) * Math.min(1, dt * 5); r.v = Math.min(24, r.v + 9 * dt); r.x += r.dir * r.v * dt; r.a -= r.dir * r.v / 14.3 * dt;
      const wob = Math.sin(r.t * 2.2) * .07; if (Math.random() < dt * 40) this.fx.dust(r.x, .8, r.z, rnd(-4, 4), 3, rnd(-4, 4), 5, 1.6, .5, .45, .38, .5);
      for (let k = -2; k <= 2; k++) { const c = this.cellAt(r.x + r.dir * (12 - Math.abs(k) * 2), 14 + k * 5.5, r.z + (k & 1 ? 5.5 : -5.5)); if (c) { r.v *= .82; for (const d of [c, ...c.side, ...c.below]) { d.hp -= 22; if (d.hp <= 0) this.queue.push([d, null]); } this.on.slam(c.x, c.z, .35, 10); } }
      if (r.t > 11 || islandSdf(r.x, r.z) > 4 || (r.t > 1.5 && r.v < 4)) r.tip += dt * (.4 + r.tip * 3);
      const tip = r.tip, y = (r.y - g) * Math.cos(Math.min(tip, 1.52)) + g + .6; // q = rotX(tip+wob) * rotZ(a)
      const hx = (Math.min(tip, 1.52) + wob) / 2, hz = r.a / 2, sx = Math.sin(hx), cx = Math.cos(hx), sz = Math.sin(hz), cz = Math.cos(hz); writeMat(r.p.mesh.instanceMatrix.array, r.p.idx, r.x, y, r.z, sx * cz, -sx * sz, cx * sz, cx * cz, 1, 1, 1); r.p.mesh.instanceMatrix.needsUpdate = true;
      if (tip > 1.52) { this.on.slam(r.x, r.z, 1, 60); for (let k = 0; k < 14; k++) this.fx.dust(r.x + rnd(-12, 12), 1, r.z + rnd(-12, 12), rnd(-9, 9), rnd(2, 6), rnd(-9, 9), 8, 2.4, .6, .55, .48, .6); this.rollers.splice(i, 1); }
    }
  }

  /* ---------------- integration ---------------- */
  wake(b) { b.state = FREE; b.still = 0; b.age = .2; if (b.vol > 1) this.pile(b, -1); }
  step(dt, tors) {
    this.time += dt; this.tick = (this.tick ?? 0) + 1; this.stepGroups(dt, tors[0]); this.stepRollers(dt); this.flushQueue();
    const act = this.active; let w = 0, orbit = 0;
    for (let i = 0; i < act.length; i++) {
      const b = act[i]; if (b.dead) continue; act[w++] = b;
      if (b.state === GROUP) continue;
      // nearest vortex
      let tor = tors[0], bd = 1e9; for (const t of tors) { const dx = b.x - t.ax(b.y), dz = b.z - t.az(b.y), d = Math.hypot(dx, dz) - t.R; if (d < bd) { bd = d; tor = t; } }
      const lim = 1.75 + tor.level * .75, r = tor.radAt(b.y);
      if (b.state === SLEEP) {
        b.age += dt; if (tor.presence > .3 && bd < tor.R * 1.1 + 2 && b.m < lim && Math.random() < dt * 5) this.wake(b); else if (b.life < b.age) { b.dying = 1; b.state = FREE; } else continue;
      }
      b.age += dt; if (b.flung > 0) b.flung -= dt; if (b.hitT > 0) b.hitT -= dt;
      if (b.dying) { b.fade -= dt * 2.2; if (b.fade <= 0) { this.free(b); continue; } }
      let ay = -G, wind = false;
      const dx = b.x - tor.ax(b.y), dz = b.z - tor.az(b.y), d = Math.hypot(dx, dz) + .01, ux = dx / d, uz = dz / d, reach = r * 2.4 + 5 + tor.pull;
      if (tor.presence > .25 && b.flung <= 0 && d < reach && b.y < tor.H * 1.15 && b.m < lim) {
        wind = true; const k = 1 / Math.max(.5, b.m), tx = -uz, tz = ux, vt = b.vx * tx + b.vz * tz, vr = b.vx * ux + b.vz * uz;
        if (b.cap || d < r * 1.7 + 1.5) {
          if (!b.cap) { b.cap = .01; } b.cap += dt; orbit++;
          const want = r * (.75 + b.j * .95) + b.rad, Vt = tor.vt * (.62 + .38 * (1 - b.j)), at = (Vt - vt) * 2.6 * k, ar = -vt * vt / d + (want - d) * 9 - vr * 5;
          b.vx += (tx * at + ux * ar) * dt; b.vz += (tz * at + uz * ar) * dt;
          const up = tor.vt * (.2 + .22 * b.j) * (b.m > 1.4 ? .75 : 1); ay = (up - b.vy) * 2.6;
          b.wx += rnd(-14, 14) * dt; b.wy += (3 - b.wy) * dt; b.wz += rnd(-14, 14) * dt;
          if (b.cap > b.exit || b.y > tor.H * .93) {
            if (Math.random() < .62 || b.kind === 'shard') { if (!b.dying) { b.dying = 1; if (b.kind !== 'shard') this.on.absorb(b); } }
            else { const s = tor.vt * rnd(.75, 1.15); b.vx = tx * s + ux * s * .5; b.vz = tz * s + uz * s * .5; b.vy = rnd(4, 16); b.flung = 4; b.cap = 0; b.exit = rnd(3, 7); }
          }
        } else { // inflow: things on the ground get dragged toward the funnel
          const f = 1 - (d - r) / (reach - r), s = tor.vt * f * f; b.vx += ((-ux * .75 + tx * .8) * s - b.vx) * 1.5 * k * dt; b.vz += ((-uz * .75 + tz * .8) * s - b.vz) * 1.5 * k * dt; ay += s * .45 * k;
        }
      } else if (b.cap) b.cap = 0;
      b.vy += ay * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      // spin
      const hx = b.wx * dt * .5, hy = b.wy * dt * .5, hz = b.wz * dt * .5, { qx, qy, qz, qw } = b;
      b.qx += hx * qw + hy * qz - hz * qy; b.qy += hy * qw + hz * qx - hx * qz; b.qz += hz * qw + hx * qy - hy * qx; b.qw -= hx * qx + hy * qy + hz * qz; const il = 1 / Math.hypot(b.qx, b.qy, b.qz, b.qw); b.qx *= il; b.qy *= il; b.qz *= il; b.qw *= il;
      // projectiles smash into whatever is still standing
      const sp2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (!wind && b.kind !== 'shard' && b.hitT <= 0 && b.age > .5 && sp2 > 260 && (i + this.tick) % 2 === 0) {
        const c = this.cellAt(b.x, b.y, b.z, null); if (c) { const sp = Math.sqrt(sp2); c.hp -= b.m * sp * .055; b.hitT = .35; b.vx *= -.3; b.vz *= -.3; b.vy *= .5; this.shards(b.x, b.y, b.z, c.M, 3, 10, .8, 2); this.fx.dust(b.x, b.y, b.z, 0, 1, 0, 4, 1.2, .6, .56, .5, .5); this.on.crash(c.M.snd, b.x, b.y, b.z, .6); if (c.hp <= 0) this.queue.push([c, null]); this.fracture(b); if (b.dead) continue; }
      }
      const land = Math.abs(b.x) < 268 && Math.abs(b.z) < 268, gy = land ? 0 : groundY(b.x, b.z), h = gy + (b.kind === 'shard' ? this.rubbleAt(b.x, b.z) * .9 : this.rubbleAt(b.x, b.z));
      if (gy < WATER_Y - .4 && b.y < WATER_Y) { this.fx.splash(b.x, b.z, Math.min(3, b.rad + .6)); this.free(b); continue; }
      if (b.y < h + b.rad) {
        const imp = -b.vy; b.y = Math.max(b.y, h + b.rad - Math.max(0, imp) * dt); if (b.y < h + b.rad) b.y += (h + b.rad - b.y) * Math.min(1, dt * 14);
        if (imp > 0) b.vy = imp > 4 ? imp * .27 : 0;
        const fr = Math.exp(-(wind ? 1.2 : 4.5) * dt); b.vx *= fr; b.vz *= fr; b.wx *= fr; b.wy *= fr; b.wz *= fr;
        if (imp > 13 && b.kind !== 'shard') { this.fx.dust(b.x, h + .8, b.z, rnd(-4, 4), rnd(1, 3), rnd(-4, 4), 2.5 + b.rad * 2.2, rnd(1, 2), .56, .5, .43, .5); this.on.crash(b.M ? b.M.snd : 'metal', b.x, b.y, b.z, Math.min(1, b.rad * .5)); if (imp > 19 && this.fracture(b)) continue; }
        if (sp2 < 3 && !wind) { b.still += dt; if (b.still > .35) { if (b.kind === 'shard') { b.dying = b.age > b.life ? 1 : 0; if (!b.dying) { b.state = SLEEP; } } else { b.state = SLEEP; if (b.vol > 1) this.pile(b, 1); } } } else b.still = 0;
      }
      if (Math.abs(b.x) > 380 || Math.abs(b.z) > 380 || b.y < -30) { this.free(b); continue; }
      this.put(b);
    }
    act.length = w; this.orbiting = orbit;
  }
  reset() {
    for (const b of this.active) if (!b.dead) { b.dead = true; if (b.pool) b.pool.slots[b.idx] = null; }
    this.active.length = 0; this.groups.length = 0; this.rollers.length = 0; this.queue.length = 0; this.rub.fill(0);
    for (const k in this.pools) { const p = this.pools[k]; p.used = 0; p.cur = 0; p.slots.fill(null); p.mesh.instanceMatrix.array.fill(0); p.mesh.instanceMatrix.needsUpdate = true; }
    for (const c of this.city.cells) c.weak = false;
  }
}
