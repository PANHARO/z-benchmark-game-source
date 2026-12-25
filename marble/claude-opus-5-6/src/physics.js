// Rigid-sphere dynamics with rolling, sliding friction, spin and restitution.
// Fixed small substeps + a sequential-impulse solver; every collider is an exact analytic
// shape (swept rails, tubes, a surface of revolution, a helicoid), so there are no mesh
// seams for a marble to catch on.
import {
  R, TRACKS, BOXES, CAPS, SCREW as S, WHEEL, STARS, FUNNEL, DECK,
  profileRadius, profileWall, screwCore, screwCoreSlope, screwTilt,
} from './layout.js';

const TAU = Math.PI * 2;
const INV_I = 2.5 / (R * R);          // solid sphere, unit mass
const STEP = 1 / 480;
const MARGIN = 0.03;
const CRR = 0.006;                    // Coulomb rolling resistance
const AIR = 0.006;                    // quadratic air drag
export const MAX = 160;

/* ------------------------------------------------- static broadphase grid */
const CELL = 0.3, GX = -9.3, GY = -0.3, GZ = -4.2;
const NX = 64, NY = 38, NZ = 28;

function buildGrid() {
  const cells = Array.from({ length: NX * NY * NZ }, () => null);
  const put = (ix, iy, iz, type, id, k) => {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= NX || iy >= NY || iz >= NZ) return;
    const c = ix + NX * (iy + NY * iz);
    const list = cells[c] || (cells[c] = []);
    if (type === 0) {
      for (const e of list) if (e[0] === 0 && e[1] === id && k >= e[2] - 4 && k <= e[3] + 4) {
        e[2] = Math.min(e[2], k); e[3] = Math.max(e[3], k); return;
      }
      list.push([0, id, k, k]);
    } else list.push([type, id, 0, 0]);
  };
  const cover = (x0, y0, z0, x1, y1, z1, near, fn) => {
    for (let iz = Math.floor((z0 - GZ) / CELL); iz <= (z1 - GZ) / CELL; iz++)
      for (let iy = Math.floor((y0 - GY) / CELL); iy <= (y1 - GY) / CELL; iy++)
        for (let ix = Math.floor((x0 - GX) / CELL); ix <= (x1 - GX) / CELL; ix++)
          if (near(GX + (ix + 0.5) * CELL, GY + (iy + 0.5) * CELL, GZ + (iz + 0.5) * CELL)) fn(ix, iy, iz);
  };
  const diag = CELL * 0.8661;
  TRACKS.forEach((t, id) => {
    for (let k = 0; k < t.n; k++) {
      const [x, y, z] = t.P[k], q = 0.42 + (t.profile.flare || 0) + (t.profile.wall || 0) + (t.profile.scoop || 0);
      cover(x - q, y - q, z - q, x + q, y + q, z + q,
        (a, b, c) => Math.hypot(a - x, b - y, c - z) < q + diag, (i, j, l) => put(i, j, l, 0, id, k));
    }
  });
  BOXES.forEach((b, id) => {
    const c = Math.abs(Math.cos(b.rz)), s = Math.abs(Math.sin(b.rz)), q = R + 0.06;
    const ex = b.hx * c + b.hy * s + q, ey = b.hx * s + b.hy * c + q, ez = b.hz + q;
    cover(b.x - ex, b.y - ey, b.z - ez, b.x + ex, b.y + ey, b.z + ez, () => true, (i, j, l) => put(i, j, l, 1, id));
  });
  CAPS.forEach((c, id) => {
    const q = c.r + R + 0.05, lo = [0, 1, 2].map((i) => Math.min(c.a[i], c.b[i]) - q), hi = [0, 1, 2].map((i) => Math.max(c.a[i], c.b[i]) + q);
    cover(...lo, ...hi, () => true, (i, j, l) => put(i, j, l, 2, id));
  });
  const start = new Int32Array(cells.length + 1), flat = [];
  cells.forEach((l, i) => { start[i] = flat.length / 4; if (l) for (const e of l) flat.push(...e); });
  start[cells.length] = flat.length / 4;
  return { start, data: Int32Array.from(flat) };
}

/* ----------------------------------------------------------------- rotors */
class Rotor {
  constructor(d, arms, o) {
    Object.assign(this, { x: d.x, y: d.y, z: d.z, halfT: d.halfT, zHalf: d.zHalf, target: d.omega, w: d.omega, angle: 0, arms, invI: 0, rim: 0, flangeR: 0, flangeZ: 0, mat: 'rotor' }, o);
    this.bound = Math.max(...arms.map((a) => Math.hypot(a[2], a[3]))) + d.halfT;
  }
}
function wheelArms() {
  const W = WHEEL, c = Math.cos(W.lean), s = Math.sin(W.lean);
  const l = -W.rim * c + Math.sqrt((W.rim * c) ** 2 + W.tip ** 2 - W.rim ** 2);
  return Array.from({ length: W.n }, (_, i) => {
    const a = (i / W.n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
    const x1 = W.rim + l * c, y1 = l * s;
    return [W.rim * ca, W.rim * sa, x1 * ca - y1 * sa, x1 * sa + y1 * ca];
  });
}
const starArms = (d) => Array.from({ length: d.n }, (_, i) => {
  const a = (i / d.n) * TAU; return [0, 0, Math.cos(a) * d.arm, Math.sin(a) * d.arm];
});

/* ------------------------------------------------------------------ world */
const MAXC = MAX * 14;
export class World {
  constructor() {
    this.n = 0; this.g = this.gGoal = 9.81; this.time = 0; this.phi = 0; this.drive = 1;
    const f = () => new Float64Array(MAX);
    this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.wx = f(); this.wy = f(); this.wz = f(); this.drag = f();
    this.q = new Float64Array(MAX * 4); this.id = new Int32Array(MAX); this.loop = new Int8Array(MAX);
    this.ax = f(); this.ay = f(); this.az = f(); this.at = f(); this.floorT = f();
    this.laps = new Int32Array(MAX); this.inTop = new Uint8Array(MAX);
    this.nextId = 0; this.lifted = 0; this.rescues = 0; this.rescueLog = []; this.spawnQ = [0, 0]; this.spawnT = [0, 0];
    this.wheel = new Rotor(WHEEL, wheelArms(), { rim: WHEEL.rim, flangeR: WHEEL.flangeR, flangeZ: WHEEL.flangeZ, mu: 0.22, e: 0.1 });
    // The stars run through a slip clutch: marbles can knock them off speed, so they can never crush one.
    this.stars = STARS.map((d) => new Rotor(d, starArms(d), { invI: 1 / 0.9, mu: 0.2, e: 0.3 }));
    this.rotors = [this.wheel, ...this.stars];
    this.grid = buildGrid();
    this.pairs = new Int32Array(MAX * 40); this.np = 0; this.pairAge = 99;
    const c = () => new Float64Array(MAXC);
    this.ci = new Int32Array(MAXC); this.cj = new Int32Array(MAXC); this.cr = new Int32Array(MAXC);
    this.nx = c(); this.ny = c(); this.nz = c(); this.tg = c(); this.sx = c(); this.sy = c(); this.sz = c();
    this.mu = c(); this.jn = c(); this.jx = c(); this.jy = c(); this.jz = c(); this.arm = c(); this.pen = c();
    this.nc = 0;
    this.events = []; // audible hits: {v, mat, i, x}
  }

  /* population ---------------------------------------------------------- */
  add(x, y, z, loop) {
    if (this.n >= MAX) return -1;
    const i = this.n++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = this.vy[i] = this.vz[i] = this.wx[i] = this.wy[i] = this.wz[i] = 0;
    const a = Math.random() * TAU, b = Math.acos(2 * Math.random() - 1);
    this.q[i * 4] = Math.sin(b / 2) * Math.cos(a); this.q[i * 4 + 1] = Math.sin(b / 2) * Math.sin(a); this.q[i * 4 + 2] = 0; this.q[i * 4 + 3] = Math.cos(b / 2);
    this.id[i] = this.nextId++; this.loop[i] = loop; this.laps[i] = 0; this.inTop[i] = 0;
    this.ax[i] = x; this.ay[i] = y; this.az[i] = z; this.at[i] = 0; this.floorT[i] = 0;
    this.pairAge = 99;
    return i;
  }
  remove(i) {
    const l = --this.n;
    if (i !== l) {
      for (const a of [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.wx, this.wy, this.wz, this.id, this.loop, this.ax, this.ay, this.az, this.at, this.floorT, this.laps, this.inTop]) a[i] = a[l];
      for (let k = 0; k < 4; k++) this.q[i * 4 + k] = this.q[l * 4 + k];
    }
    this.pairAge = 99;
  }
  free(x, y, z, d) {
    for (let i = 0; i < this.n; i++) if ((this.px[i] - x) ** 2 + (this.py[i] - y) ** 2 + (this.pz[i] - z) ** 2 < d * d) return false;
    return true;
  }
  counts() { const c = [0, 0]; for (let i = 0; i < this.n; i++) c[this.loop[i]]++; return c; }
  // Loop B has the longer return queue, so it carries slightly more marbles.
  split(target) { const a = Math.round(target * 0.42); return [a, target - a]; }
  setCount(target) {
    const want = this.split(target);
    const have = this.counts();
    for (let l = 0; l < 2; l++) {
      const d = want[l] - have[l];
      this.spawnQ[l] = Math.max(0, d);
      for (let k = d; k < 0; k++) { // retire from the highest index down
        for (let i = this.n - 1; i >= 0; i--) if (this.loop[i] === l) { this.onRemove?.(i); this.remove(i); break; }
      }
    }
  }
  total() { return this.n + this.spawnQ[0] + this.spawnQ[1]; }
  // Start mid-performance: marbles already distributed along both circuits.
  prefill(target) {
    this.n = 0; this.spawnQ = [0, 0];
    const want = this.split(target);
    for (let l = 0; l < 2; l++) { // marbles already riding the screw
      const y0 = (l ? S.lead / 2 : 0) + ((this.phi / TAU) * S.lead) % S.lead, take = Math.min(10, Math.ceil(want[l] * 0.2));
      for (let k = 0; k < take; k++) { this.add(l ? -S.rhoM : S.rhoM, y0 + S.lead * (2 + Math.floor((k * 8) / take)) + R + S.thick / 2 + 0.03, 0, l); want[l]--; }
    }
    const lay = (name, loop, from, to, gap, max) => {
      const t = TRACKS.find((q) => q.name === name); let c = 0;
      const L = to < 0 ? t.len + to : to;
      const step = Math.max(gap, (L - from) / Math.max(1, max));
      for (let s = from; s <= L && c < max && want[loop] > 0; s += step) {
        const k = Math.min(t.n - 1, Math.round(s / t.ds)), p = t.P[k];
        if (!this.free(p[0], p[1], p[2], 2 * R + 0.01)) continue;
        const i = this.add(p[0], p[1], p[2], loop);
        const v = 0.8 * Math.sqrt(this.g / 9.81);
        this.vx[i] = t.T[k][0] * v; this.vy[i] = t.T[k][1] * v; this.vz[i] = t.T[k][2] * v;
        c++; want[loop]--;
      }
    };
    lay('spiral', 0, 2, -1, 1.5, Math.ceil(want[0] * 0.75));
    lay('rampA', 0, 0.3, -0.4, 0.9, 3);
    lay('feedA', 0, 0.3, -0.2, 0.4, want[0]);
    lay('coil', 1, 1, -0.5, 0.7, Math.ceil(want[1] * 0.45));
    lay('inB', 1, 0.2, -0.2, 0.45, 5);
    lay('bendB', 1, 0.2, -0.2, 0.45, Math.ceil(want[1] * 0.6));
    lay('outB', 1, 0.6, -0.4, 0.8, 3);
    this.spawnQ = want;
  }

  /* contacts ------------------------------------------------------------ */
  // Static/kinematic contact: normal points from the surface to the marble.
  hit(i, nx, ny, nz, gap, mu, e, sx, sy, sz, mat, rotor, arm) {
    if (this.nc >= MAXC) return;
    const vn = (this.vx[i] - sx) * nx + (this.vy[i] - sy) * ny + (this.vz[i] - sz) * nz;
    if (gap > 0 && -vn * this.dt < gap * 0.6 && gap > 0.012) return;
    const c = this.nc++;
    this.ci[c] = i; this.cj[c] = -1; this.cr[c] = rotor; this.arm[c] = arm;
    this.nx[c] = nx; this.ny[c] = ny; this.nz[c] = nz; this.sx[c] = sx; this.sy[c] = sy; this.sz[c] = sz;
    this.mu[c] = mu; this.jn[c] = this.jx[c] = this.jy[c] = this.jz[c] = 0;
    this.tg[c] = this.targetVel(vn, gap, e); this.pen[c] = gap;
    if (-vn > 0.5 && gap < -vn * this.dt) this.events.length < 64 && this.events.push({ v: -vn, mat, i, x: this.px[i], y: this.py[i] });
  }
  targetVel(vn, gap, e) {
    const dt = this.dt;
    if (-vn > this.vRest && gap <= -vn * dt) return -e * vn;
    return gap >= 0 ? -gap / dt : 0;
  }
  // Overlap is resolved by nudging positions directly, never by adding velocity,
  // so a marble squeezed by the machinery cannot be flung out by the solver.
  project() {
    const { px, py, pz, nx, ny, nz } = this;
    for (let c = 0; c < this.nc; c++) {
      const p = -this.pen[c] - 0.0006; if (p <= 0) continue;
      const i = this.ci[c], j = this.cj[c], m = Math.min(0.004, p * 0.2) * (j < 0 ? 1 : 0.5);
      px[i] += nx[c] * m; py[i] += ny[c] * m; pz[i] += nz[c] * m;
      if (j >= 0) { px[j] -= nx[c] * m; py[j] -= ny[c] * m; pz[j] -= nz[c] * m; }
    }
  }

  collideTrack(i, t, a, b) {
    const px = this.px[i], py = this.py[i], pz = this.pz[i], P = t.P;
    let best = 1e9, bk = -1, bt = 0;
    const lo = Math.max(0, a - 1), hi = Math.min(t.n - 2, b);
    for (let k = lo; k <= hi; k++) {
      const A = P[k], B = P[k + 1];
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2];
      const f = ((px - A[0]) * ex + (py - A[1]) * ey + (pz - A[2]) * ez) / (ex * ex + ey * ey + ez * ez);
      if ((k === 0 && f < 0) || (k === t.n - 2 && f > 1)) { // beyond an open end
        const E = f < 0 ? A : B, d = (px - E[0]) ** 2 + (py - E[1]) ** 2 + (pz - E[2]) ** 2;
        if (d < best) { best = d; bk = -1; } continue;
      }
      const c = f < 0 ? 0 : f > 1 ? 1 : f;
      const dx = px - A[0] - ex * c, dy = py - A[1] - ey * c, dz = pz - A[2] - ez * c, d = dx * dx + dy * dy + dz * dz;
      if (d < best) { best = d; bk = k; bt = c; }
    }
    if (bk < 0) return;
    const A = P[bk], B = P[bk + 1], g = 1 - bt;
    const Ua = t.U[bk], Ub = t.U[bk + 1], Va = t.V[bk], Vb = t.V[bk + 1];
    const Ux = Ua[0] * g + Ub[0] * bt, Uy = Ua[1] * g + Ub[1] * bt, Uz = Ua[2] * g + Ub[2] * bt;
    const Vx = Va[0] * g + Vb[0] * bt, Vy = Va[1] * g + Vb[1] * bt, Vz = Va[2] * g + Vb[2] * bt;
    const dx = px - A[0] * g - B[0] * bt, dy = py - A[1] * g - B[1] * bt, dz = pz - A[2] * g - B[2] * bt;
    const u = dx * Ux + dy * Uy + dz * Uz, v = dx * Vx + dy * Vy + dz * Vz, p = t.profile;
    if (p.kind === 'rods') {
      let touching = false;
      for (const r of p.rods) {
        const du = u - r[0], dv = v - r[1], d = Math.sqrt(du * du + dv * dv), gap = d - p.rodR - R;
        if (gap < MARGIN && d > 1e-6) {
          const nu = du / d, nv = dv / d;
          this.hit(i, Ux * nu + Vx * nv, Uy * nu + Vy * nv, Uz * nu + Vz * nv, gap, p.mu, p.e, 0, 0, 0, 'rail', -1, 0);
          if (gap < 0.01) touching = true;
        }
      }
      if (touching && p.drag > this.drag[i]) this.drag[i] = p.drag;
      return;
    }
    const rad = profileRadius(p, (bk + bt) * t.ds), w = v - (rad - R); // the floor stays level where a mouth widens
    let nu, nv, gap;
    if (p.kind === 'tube' || w <= 0) {
      const d = Math.sqrt(u * u + w * w);
      if (d >= rad || d < 1e-6) return;
      gap = rad - d - R; nu = -u / d; nv = -w / d;
    } else {
      if (w > profileWall(p, (bk + bt) * t.ds) + 0.05 || Math.abs(u) >= rad) return;
      gap = rad - Math.abs(u) - R; nu = u > 0 ? -1 : 1; nv = 0;
    }
    if (gap < MARGIN) {
      this.hit(i, Ux * nu + Vx * nv, Uy * nu + Vy * nv, Uz * nu + Vz * nv, gap, p.mu, p.e, 0, 0, 0, 'glass', -1, 0);
      if (gap < 0.01 && p.drag > this.drag[i]) this.drag[i] = p.drag;
    }
  }

  collideBox(i, b) {
    const c = Math.cos(b.rz), s = Math.sin(b.rz), X = this.px[i] - b.x, Y = this.py[i] - b.y, z = this.pz[i] - b.z;
    const x = X * c + Y * s, y = -X * s + Y * c;
    const qx = Math.max(-b.hx, Math.min(b.hx, x)), qy = Math.max(-b.hy, Math.min(b.hy, y)), qz = Math.max(-b.hz, Math.min(b.hz, z));
    let nx = x - qx, ny = y - qy, nz = z - qz, d = Math.hypot(nx, ny, nz), gap;
    if (d > 1e-7) { gap = d - R; if (gap > MARGIN) return; nx /= d; ny /= d; nz /= d; }
    else { // centre inside: leave through the nearest face
      const ax = b.hx - Math.abs(x), ay = b.hy - Math.abs(y), az = b.hz - Math.abs(z);
      nx = ny = nz = 0;
      if (ax < ay && ax < az) { nx = Math.sign(x) || 1; gap = -ax - R; } else if (ay < az) { ny = Math.sign(y) || 1; gap = -ay - R; } else { nz = Math.sign(z) || 1; gap = -az - R; }
    }
    this.hit(i, nx * c - ny * s, nx * s + ny * c, nz, gap, b.mu, b.e, 0, 0, 0, b.mat, -1, 0);
  }

  collideCap(i, c) {
    const a = c.a, ex = c.b[0] - a[0], ey = c.b[1] - a[1], ez = c.b[2] - a[2];
    const X = this.px[i] - a[0], Y = this.py[i] - a[1], Z = this.pz[i] - a[2];
    const f = Math.max(0, Math.min(1, (X * ex + Y * ey + Z * ez) / (ex * ex + ey * ey + ez * ez)));
    const x = X - ex * f, y = Y - ey * f, z = Z - ez * f, d = Math.sqrt(x * x + y * y + z * z), gap = d - c.r - R;
    if (gap < MARGIN && d > 1e-7) this.hit(i, x / d, y / d, z / d, gap, c.mu, c.e, 0, 0, 0, c.mat, -1, 0);
  }

  collideRotor(i, r, ri) {
    const dz = this.pz[i] - r.z; if (Math.abs(dz) > r.zHalf + R) return;
    const X = this.px[i] - r.x, Y = this.py[i] - r.y, D = Math.hypot(X, Y);
    if (D > r.bound + R + MARGIN) return;
    const c = Math.cos(r.angle), s = Math.sin(r.angle), x = X * c + Y * s, y = -X * s + Y * c;
    const emit = (nx, ny, gap) => { // local 2D normal
      const wx = nx * c - ny * s, wy = nx * s + ny * c, rx = X - wx * R, ry = Y - wy * R;
      this.hit(i, wx, wy, 0, gap, r.mu, r.e, -r.w * ry, r.w * rx, 0, r.mat, r.invI ? ri : -1, rx * wy - ry * wx);
    };
    for (const a of r.arms) {
      const ex = a[2] - a[0], ey = a[3] - a[1], ax = x - a[0], ay = y - a[1];
      const f = Math.max(0, Math.min(1, (ax * ex + ay * ey) / (ex * ex + ey * ey)));
      const qx = ax - ex * f, qy = ay - ey * f, d = Math.hypot(qx, qy), gap = d - r.halfT - R;
      if (gap < MARGIN && d > 1e-7) emit(qx / d, qy / d, gap);
    }
    if (r.rim) { const gap = D - r.rim - R; if (gap < MARGIN) emit(x / D, y / D, gap); }
    if (r.flangeR && D < r.flangeR) {
      const gap = r.flangeZ - Math.abs(dz) - R;
      if (gap < MARGIN) this.hit(i, 0, 0, dz > 0 ? -1 : 1, gap, 0.1, 0.1, -r.w * Y, r.w * X, 0, r.mat, -1, 0);
    }
  }

  // Archimedean screw: rotating core with a trumpet flare, helicoid blade, and a fixed cup floor.
  collideScrew(i) {
    const X = this.px[i] - S.x, Z = this.pz[i] - S.z, rho2 = X * X + Z * Z;
    if (rho2 > 0.9 * 0.9) return;
    const y = this.py[i], rho = Math.sqrt(rho2) || 1e-6, ex = X / rho, ez = Z / rho, W = this.screwW;
    // surface velocity for rotation about +y at (x,z): W × r = (W z, 0, −W x)
    if (y < S.y0 + 0.25 && rho < 0.62) { // cup floor, dished toward the core
      const k = 0.25, l = 1 / Math.sqrt(1 + k * k), h = S.y0 + (rho - S.rhoM) * k;
      const gap = (y - h) * l - R;
      if (gap < MARGIN) this.hit(i, -ex * k * l, l, -ez * k * l, gap, 0.15, 0.1, 0, 0, 0, 'rail', -1, 0);
    }
    { // core
      let m = screwCoreSlope(y); m = screwCoreSlope(y + (R * m) / Math.sqrt(1 + m * m));
      const l = 1 / Math.sqrt(1 + m * m), yc = y + R * m * l, rc = screwCore(yc);
      const gap = (rho - rc + m * (yc - y)) * l - R;
      if (gap < MARGIN) this.hit(i, ex * l, -m * l, ez * l, gap, 0.1, 0.1, W * Z, 0, -W * X, 'rail', -1, 0);
    }
    if (rho > S.blade + R + S.thick) return;
    const th = Math.atan2(Z, X), rc = Math.min(rho, S.blade);
    const tilt = screwTilt(y), k = S.lead / TAU;
    const base = k * (this.phi + th) + tilt * (rc - S.rhoM);
    const m = Math.floor((y - base) / S.lead);
    for (let q = m; q <= m + 1; q++) {
      const ys = base + q * S.lead;
      if (ys < S.y0 || ys > S.y1) continue;
      let nx, ny, nz, d;
      const tx = -ez, tz = ex; // e_theta
      if (rho <= S.blade) {
        const st = k / rho; // ∂y/(ρ∂θ)
        nx = -tilt * ex - st * tx; ny = 1; nz = -tilt * ez - st * tz;
        const l = 1 / Math.hypot(nx, ny, nz), sg = y > ys ? 1 : -1;
        nx *= l * sg; ny *= l * sg; nz *= l * sg; d = Math.abs(y - ys) * l;
      } else { // blade edge, treated as a rounded helix
        const st = k / S.blade, l = 1 / Math.sqrt(1 + st * st);
        const dy = y - ys, along = dy * st * l;
        nx = ex * (rho - S.blade) - tx * l * along; ny = dy - st * l * along; nz = ez * (rho - S.blade) - tz * l * along;
        d = Math.hypot(nx, ny, nz); if (d < 1e-7) continue;
        nx /= d; ny /= d; nz /= d;
      }
      const gap = d - S.thick / 2 - R;
      if (gap < MARGIN) this.hit(i, nx, ny, nz, gap, 0.1, 0.05, W * ez * rc, 0, -W * ex * rc, 'rail', -1, 0);
    }
  }

  collideFunnel(i) {
    const F = FUNNEL, y = this.py[i];
    if (y < F.y0 || y > F.top + 0.3) return;
    const X = this.px[i] - F.x, Z = this.pz[i] - F.z, rho = Math.sqrt(X * X + Z * Z);
    if (rho > F.rMax + 0.3) return;
    const p = F.pts; let best = 1e9, bx = 0, by = 0;
    for (let k = 0; k < p.length - 1; k++) {
      const a = p[k], b = p[k + 1], ex = b[0] - a[0], ey = b[1] - a[1];
      const f = Math.max(0, Math.min(1, ((rho - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey)));
      const dx = rho - a[0] - ex * f, dy = y - a[1] - ey * f, d = dx * dx + dy * dy;
      if (d < best) { best = d; bx = dx; by = dy; }
    }
    const d = Math.sqrt(best), gap = d - F.half - R;
    if (gap > MARGIN || d < 1e-7 || rho < 1e-6) return;
    const nr = bx / d;
    this.hit(i, (nr * X) / rho, by / d, (nr * Z) / rho, gap, F.mu, F.e, 0, 0, 0, 'glass', -1, 0);
    if (gap < 0.01 && F.drag > this.drag[i]) this.drag[i] = F.drag;
  }

  detect() {
    this.nc = 0;
    const G = this.grid;
    for (let i = 0; i < this.n; i++) {
      const x = this.px[i], y = this.py[i], z = this.pz[i];
      this.drag[i] = AIR;
      const ix = Math.floor((x - GX) / CELL), iy = Math.floor((y - GY) / CELL), iz = Math.floor((z - GZ) / CELL);
      if (ix >= 0 && iy >= 0 && iz >= 0 && ix < NX && iy < NY && iz < NZ) {
        const c = ix + NX * (iy + NY * iz);
        for (let e = G.start[c]; e < G.start[c + 1]; e++) {
          const ty = G.data[e * 4], id = G.data[e * 4 + 1];
          if (ty === 0) this.collideTrack(i, TRACKS[id], G.data[e * 4 + 2], G.data[e * 4 + 3]);
          else if (ty === 1) this.collideBox(i, BOXES[id]);
          else this.collideCap(i, CAPS[id]);
        }
      }
      if (x * x + z * z < 0.81) this.collideScrew(i);
      else if (x > 3.5) { if (z < -1.8) this.collideRotor(i, this.wheel, 0); }
      else if (x < -2.6) {
        this.collideFunnel(i);
        if (Math.abs(z) < 0.4 && y > 3.2 && y < 6.7) for (let r = 1; r < this.rotors.length; r++) this.collideRotor(i, this.rotors[r], r);
      }
      if (y < R + MARGIN) this.hit(i, 0, 1, 0, y - R, 0.4, 0.35, 0, 0, 0, 'deck', -1, 0);
    }
    // marble–marble
    if (++this.pairAge > 5) {
      this.pairAge = 0; this.np = 0; const reach = (2 * R + 0.16) ** 2;
      for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) {
        const dy = this.py[i] - this.py[j]; if (dy > 0.46 || dy < -0.46) continue;
        const dx = this.px[i] - this.px[j], dz = this.pz[i] - this.pz[j];
        if (dx * dx + dy * dy + dz * dz < reach && this.np < MAX * 20 - 1) { this.pairs[this.np * 2] = i; this.pairs[this.np * 2 + 1] = j; this.np++; }
      }
    }
    for (let k = 0; k < this.np; k++) {
      const i = this.pairs[k * 2], j = this.pairs[k * 2 + 1];
      const dx = this.px[i] - this.px[j], dy = this.py[i] - this.py[j], dz = this.pz[i] - this.pz[j], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const gap = d - 2 * R; if (gap > MARGIN || d < 1e-7 || this.nc >= MAXC) continue;
      const nx = dx / d, ny = dy / d, nz = dz / d;
      const vn = (this.vx[i] - this.vx[j]) * nx + (this.vy[i] - this.vy[j]) * ny + (this.vz[i] - this.vz[j]) * nz;
      const c = this.nc++;
      this.ci[c] = i; this.cj[c] = j; this.cr[c] = -1; this.nx[c] = nx; this.ny[c] = ny; this.nz[c] = nz;
      this.mu[c] = 0.08; this.jn[c] = this.jx[c] = this.jy[c] = this.jz[c] = 0; this.tg[c] = this.targetVel(vn, gap, 0.6); this.pen[c] = gap;
      if (-vn > 0.4 && gap < -vn * this.dt && this.events.length < 64) this.events.push({ v: -vn, mat: 'marble', i, x: this.px[i], y: this.py[i] });
    }
  }

  solve() {
    const { vx, vy, vz, wx, wy, wz, nx, ny, nz } = this;
    for (let it = 0; it < 5; it++) for (let c = 0; c < this.nc; c++) {
      const i = this.ci[c], j = this.cj[c], X = nx[c], Y = ny[c], Z = nz[c];
      if (j < 0) {
        const r = this.cr[c], rot = r >= 0 ? this.rotors[r] : null;
        let sx = this.sx[c], sy = this.sy[c], sz = this.sz[c], k = 1;
        if (rot) { // two-way coupling with a clutch-driven rotor
          const dw = rot.w - rot.w0; k = 1 / (1 + this.arm[c] ** 2 * rot.invI);
          const rx = this.px[i] - rot.x - X * R, ry = this.py[i] - rot.y - Y * R; sx -= dw * ry; sy += dw * rx;
        }
        let ax = vx[i] - sx, ay = vy[i] - sy, az = vz[i] - sz;
        const old = this.jn[c], jn = Math.max(0, old - (ax * X + ay * Y + az * Z - this.tg[c]) * k), dn = jn - old;
        this.jn[c] = jn; vx[i] += dn * X; vy[i] += dn * Y; vz[i] += dn * Z;
        if (rot) rot.w -= dn * this.arm[c] * rot.invI;
        if (jn <= 0) { this.jx[c] = this.jy[c] = this.jz[c] = 0; continue; }
        // contact-point slip, including spin: v + ω × (−R n)
        ax = vx[i] - sx - R * (wy[i] * Z - wz[i] * Y); ay = vy[i] - sy - R * (wz[i] * X - wx[i] * Z); az = vz[i] - sz - R * (wx[i] * Y - wy[i] * X);
        const an = ax * X + ay * Y + az * Z, q = 2 / 7;
        let fx = this.jx[c] - (ax - an * X) * q, fy = this.jy[c] - (ay - an * Y) * q, fz = this.jz[c] - (az - an * Z) * q;
        const m = Math.sqrt(fx * fx + fy * fy + fz * fz), lim = this.mu[c] * jn;
        if (m > lim) { const s = lim / m; fx *= s; fy *= s; fz *= s; }
        const dx = fx - this.jx[c], dy = fy - this.jy[c], dz = fz - this.jz[c];
        this.jx[c] = fx; this.jy[c] = fy; this.jz[c] = fz;
        vx[i] += dx; vy[i] += dy; vz[i] += dz;
        const h = -R * INV_I; wx[i] += h * (Y * dz - Z * dy); wy[i] += h * (Z * dx - X * dz); wz[i] += h * (X * dy - Y * dx);
      } else {
        const old = this.jn[c];
        const vn = (vx[i] - vx[j]) * X + (vy[i] - vy[j]) * Y + (vz[i] - vz[j]) * Z;
        const jn = Math.max(0, old - (vn - this.tg[c]) * 0.5), dn = jn - old;
        this.jn[c] = jn;
        vx[i] += dn * X; vy[i] += dn * Y; vz[i] += dn * Z; vx[j] -= dn * X; vy[j] -= dn * Y; vz[j] -= dn * Z;
        if (jn <= 0) { this.jx[c] = this.jy[c] = this.jz[c] = 0; continue; }
        const Wx = wx[i] + wx[j], Wy = wy[i] + wy[j], Wz = wz[i] + wz[j];
        const ax = vx[i] - vx[j] - R * (Wy * Z - Wz * Y), ay = vy[i] - vy[j] - R * (Wz * X - Wx * Z), az = vz[i] - vz[j] - R * (Wx * Y - Wy * X);
        const an = ax * X + ay * Y + az * Z, q = 1 / 7;
        let fx = this.jx[c] - (ax - an * X) * q, fy = this.jy[c] - (ay - an * Y) * q, fz = this.jz[c] - (az - an * Z) * q;
        const m = Math.sqrt(fx * fx + fy * fy + fz * fz), lim = this.mu[c] * jn;
        if (m > lim) { const s = lim / m; fx *= s; fy *= s; fz *= s; }
        const dx = fx - this.jx[c], dy = fy - this.jy[c], dz = fz - this.jz[c];
        this.jx[c] = fx; this.jy[c] = fy; this.jz[c] = fz;
        vx[i] += dx; vy[i] += dy; vz[i] += dz; vx[j] -= dx; vy[j] -= dy; vz[j] -= dz;
        const h = -R * INV_I, ox = h * (Y * dz - Z * dy), oy = h * (Z * dx - X * dz), oz = h * (X * dy - Y * dx);
        wx[i] += ox; wy[i] += oy; wz[i] += oz; wx[j] += ox; wy[j] += oy; wz[j] += oz;
      }
    }
    for (let c = 0; c < this.nc; c++) { // rolling resistance
      if (this.cj[c] >= 0 || this.jn[c] <= 0) continue;
      const i = this.ci[c], w = Math.sqrt(wx[i] ** 2 + wy[i] ** 2 + wz[i] ** 2); if (w < 1e-9) continue;
      const k = Math.max(0, 1 - (CRR * this.jn[c] * 2.5) / (R * w)); wx[i] *= k; wy[i] *= k; wz[i] *= k;
    }
  }

  // Gravity glides to a new value in about a second. When it weakens, speeds are bled off by √g:
  // otherwise marbles carrying Jupiter momentum would sail straight off a Moon-gravity track.
  easeGravity(dt) {
    const old = this.g, k = Math.log(this.gGoal / old), step = 2.4 * dt;
    this.g = Math.abs(k) <= step ? this.gGoal : old * Math.exp(Math.sign(k) * step);
    if (this.g >= old) return;
    const f = Math.sqrt(this.g / old);
    for (let i = 0; i < this.n; i++) for (const a of [this.vx, this.vy, this.vz, this.wx, this.wy, this.wz]) a[i] *= f;
  }

  substep(dt) {
    this.dt = dt; this.time += dt;
    if (this.g !== this.gGoal) this.easeGravity(dt);
    // In weak gravity everything rolls slower by √g, so the motor governor slows the lifts to match.
    // In strong gravity it speeds up a little to keep pace with the faster runs.
    this.drive = Math.pow(this.g / 9.81, this.g < 9.81 ? 0.5 : 0.25);
    this.vRest = 0.12 * Math.sqrt(this.g / 9.81);
    this.screwW = S.rps * TAU * this.drive;
    this.phi += this.screwW * dt;
    this.wheel.w = this.wheel.w0 = WHEEL.omega * this.drive; this.wheel.angle += this.wheel.w * dt;
    for (const s of this.stars) {
      s.w += (s.target * this.drive - s.w) * Math.min(1, dt * 8); s.w0 = s.w;
      s.angle += s.w * dt;
    }
    const { vx, vy, vz, wx, wy, wz, px, py, pz, q } = this, gdt = this.g * dt;
    for (let i = 0; i < this.n; i++) vy[i] -= gdt;
    this.detect(); this.solve();
    for (let i = 0; i < this.n; i++) {
      const sp = Math.sqrt(vx[i] ** 2 + vy[i] ** 2 + vz[i] ** 2), k = 1 / (1 + this.drag[i] * sp * dt);
      vx[i] *= k; vy[i] *= k; vz[i] *= k;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
      const a = i * 4, hx = wx[i] * dt * 0.5, hy = wy[i] * dt * 0.5, hz = wz[i] * dt * 0.5;
      const x = q[a], y = q[a + 1], z = q[a + 2], w = q[a + 3];
      const X = x + hx * w + hy * z - hz * y, Y = y + hy * w + hz * x - hx * z, Zz = z + hz * w + hx * y - hy * x, Ww = w - hx * x - hy * y - hz * z;
      const l = 1 / Math.sqrt(X * X + Y * Y + Zz * Zz + Ww * Ww);
      q[a] = X * l; q[a + 1] = Y * l; q[a + 2] = Zz * l; q[a + 3] = Ww * l;
    }
    this.project();
  }

  spawnPoint(loop) { const t = TRACKS.find((q) => q.name === (loop ? 'outB' : 'spiral')), k = Math.round((loop ? 1.0 : 1.6) / t.ds); return t.P[k]; }

  // Advances by `time` seconds. Returns the time actually simulated.
  advance(time, budgetMs = 1e9) {
    if (time <= 0) return 0;
    const n = Math.max(1, Math.ceil(time / STEP)), dt = time / n, t0 = budgetMs < 1e8 ? performance.now() : 0;
    let done = 0;
    for (let k = 0; k < n; k++) {
      this.substep(dt); done += dt;
      if (budgetMs < 1e8 && (k & 3) === 3 && performance.now() - t0 > budgetMs) break;
    }
    this.housekeeping(done);
    return done;
  }

  housekeeping(dt) {
    const slow = Math.sqrt(9.81 / this.g);
    for (let l = 0; l < 2; l++) { // feed waiting marbles in one at a time
      this.spawnT[l] -= dt;
      if (this.spawnQ[l] > 0 && this.spawnT[l] <= 0) {
        const p = this.spawnPoint(l);
        if (this.free(p[0], p[1] + 0.3, p[2], 0.42)) { this.spawnQ[l]--; const i = this.add(p[0], p[1] + 0.3, p[2], l); this.spawnT[l] = (l ? 0.5 : 0.7) * slow; this.onSpawn?.(i); }
      }
    }
    for (let i = this.n - 1; i >= 0; i--) {
      const x = this.px[i], y = this.py[i], z = this.pz[i];
      const top = y > 9.2 && x * x + z * z < 1 ? 1 : 0;
      if (top && !this.inTop[i]) { this.lifted++; this.laps[i]++; }
      if (y < 5) this.inTop[i] = 0; else if (top) this.inTop[i] = 1;
      if ((x - this.ax[i]) ** 2 + (y - this.ay[i]) ** 2 + (z - this.az[i]) ** 2 > 0.04) { this.ax[i] = x; this.ay[i] = y; this.az[i] = z; this.at[i] = 0; } else this.at[i] += dt;
      this.floorT[i] = y < R + 0.1 ? this.floorT[i] + dt : 0;
      // Safety net: return anything that left the machine or stopped moving.
      const bad = !(y > -2 && y < 14 && Math.abs(x) < 14 && Math.abs(z) < 10);
      if (bad || this.floorT[i] > 1.5 * slow || this.at[i] > 25 * Math.max(1, slow)) {
        this.rescues++; if (this.rescueLog.length < 400) this.rescueLog.push({ t: this.time, x: this.ax[i], y: this.ay[i], z: this.az[i], why: bad ? 'bounds' : this.floorT[i] > 0 ? 'floor' : 'stall', loop: this.loop[i] });
        const l = this.loop[i]; this.onRemove?.(i); this.remove(i); this.spawnQ[l]++;
      }
    }
  }
}
