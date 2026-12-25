// Machine layout: the single source of truth shared by the physics and the renderer.
// 1 unit = 1 m. y is up. Every track curve is the path of a resting marble's centre.

export const R = 0.15;            // marble radius
export const DS = 0.06;           // curve sample spacing
const TAU = Math.PI * 2;
const rad = (d) => (d * Math.PI) / 180;

/* ------------------------------------------------------------------ curves */

// Monotone cubic interpolation (Fritsch–Carlson): height profiles never overshoot,
// so a track can never develop an accidental uphill dip.
function pchip(keys) {
  const n = keys.length;
  const x = keys.map((k) => k[0]), y = keys.map((k) => k[1]);
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i];
      const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (s) => {
    let i = 0;
    while (i < n - 2 && s > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = Math.min(1, Math.max(0, (s - x[i]) / h));
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

class Path {
  constructor(x, z, headingDeg) {
    this.x = x; this.z = z; this.h = rad(headingDeg); this.s = 0;
    this.raw = [[x, z, 0]]; // x, z, curvature
  }
  forward(L) {
    const n = Math.max(1, Math.round(L / 0.02));
    for (let i = 1; i <= n; i++)
      this.raw.push([this.x + (Math.cos(this.h) * L * i) / n, this.z + (Math.sin(this.h) * L * i) / n, 0]);
    this.x += Math.cos(this.h) * L; this.z += Math.sin(this.h) * L; this.s += L;
    return this;
  }
  turn(r, deg) {
    const a = rad(deg), sg = Math.sign(a), L = Math.abs(a) * r;
    const cx = this.x - Math.sin(this.h) * r * sg, cz = this.z + Math.cos(this.h) * r * sg;
    const n = Math.max(1, Math.round(L / 0.02)), h0 = this.h;
    for (let i = 1; i <= n; i++) {
      const h = h0 + (a * i) / n;
      this.raw.push([cx + Math.sin(h) * r * sg, cz - Math.cos(h) * r * sg, sg / r]);
    }
    this.h = h0 + a;
    const e = this.raw[this.raw.length - 1];
    this.x = e[0]; this.z = e[1]; this.s += L;
    return this;
  }
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Builds a uniformly sampled 3D curve with a banked frame (T tangent, U lateral, V "up").
function buildCurve(path, heights, { bank = 0.45, arc = null } = {}) {
  const pts = [], ups = [];
  const y = pchip(heights);
  const raw = path.raw;
  // smooth curvature so the banking eases in and out like a real railway transition
  const W = 22, k = raw.map((p) => p[2]);
  const pre = [0]; for (const v of k) pre.push(pre[pre.length - 1] + v);
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i) s += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
    const a = Math.max(0, i - W), b = Math.min(raw.length, i + W + 1);
    const kap = (pre[b] - pre[a]) / (b - a);
    const p = raw[Math.max(0, i - 1)], q = raw[Math.min(raw.length - 1, i + 1)];
    const tx = q[0] - p[0], tz = q[1] - p[1], tl = Math.hypot(tx, tz) || 1;
    const c = Math.min(0.6, Math.abs(kap * bank)) * Math.sign(kap);
    pts.push([raw[i][0], y(s), raw[i][1]]);
    ups.push([(-tz / tl) * c, 1, (tx / tl) * c]);
  }
  if (arc) {
    // vertical arc around a horizontal z axis: "up" points at the hub
    const n = Math.round(((arc.a1 - arc.a0) * arc.r) / 0.02);
    for (let i = 1; i <= n; i++) {
      const a = arc.a0 + ((arc.a1 - arc.a0) * i) / n;
      pts.push([arc.x + Math.cos(a) * arc.r, arc.y + Math.sin(a) * arc.r, arc.z]);
      ups.push([-Math.cos(a), -Math.sin(a), 0]);
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const len = cum[cum.length - 1], n = Math.max(2, Math.round(len / DS) + 1), ds = len / (n - 1);
  const P = [], UP = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = Math.min(len, i * ds);
    while (j < pts.length - 2 && cum[j + 1] < t) j++;
    const f = (t - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const mix = (a, b) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    P.push(mix(pts[j], pts[j + 1])); UP.push(mix(ups[j], ups[j + 1]));
  }
  const T = [], U = [], V = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
    const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const d = dot(UP[i], t);
    const v = norm([UP[i][0] - t[0] * d, UP[i][1] - t[1] * d, UP[i][2] - t[2] * d]);
    T.push(t); V.push(v); U.push(cross(t, v));
  }
  return { P, T, U, V, n, ds, len };
}

/* ----------------------------------------------------------------- profiles */

const ROD = 0.028;
const dRail = R + ROD;
export const RAILS = {
  kind: 'rods', rodR: ROD,
  rods: [[-0.105, -Math.sqrt(dRail ** 2 - 0.105 ** 2)], [0.105, -Math.sqrt(dRail ** 2 - 0.105 ** 2)],
    [-0.216, 0.035], [0.216, 0.035]],
  mu: 0.28, e: 0.2, drag: 0.16,
};
// Same rails with an extra pair of upper guards, used where marbles queue under load.
export const RAILS_HI = { ...RAILS, rods: [...RAILS.rods, [-0.255, 0.2], [0.255, 0.2]] };
// Fully caged feed: single file, so the lift can never flick a marble over its neighbours.
export const RAILS_CAGE = { ...RAILS, rods: [...RAILS_HI.rods, [-0.1, 0.33], [0.1, 0.33]] };
// Half-pipe / tube: `r` is the inner radius, `flare` widens the mouth.
const trough = (r, wall, o = {}) => ({ kind: 'trough', r, wall, mu: 0.25, e: 0.22, drag: 0.12, flare: 0, flareLen: 0.5, ...o });
const tube = (r, o = {}) => ({ kind: 'tube', r, wall: 0, mu: 0.22, e: 0.2, drag: 0.12, flare: 0, flareLen: 0.4, ...o });
export const profileRadius = (p, s) => {
  if (!p.flare || s >= p.flareLen) return p.r;
  const t = 1 - s / p.flareLen;
  return p.r + p.flare * t * t;
};

// Landing chutes start with tall side walls that taper down to the running height.
export const profileWall = (p, s) => {
  if (!p.scoop || s >= p.scoopLen) return p.wall;
  const t = s / p.scoopLen;
  return p.wall + p.scoop * (1 - t * t * (3 - 2 * t));
};

/* --------------------------------------------------------------- components */

export const DECK = { y: 0, x0: -8.7, x1: 9.3, z0: -3.9, z1: 3.9 };

export const SCREW = {
  x: 0, z: 0, core: 0.2, blade: 0.4, lead: 0.8, thick: 0.04, rps: 1.14,
  rhoM: 0.35, yFeed: 0.85, yOut: 9.5,
  y0: 0.67, y1: 10.12,                 // blade extent
  flareY: 9.46, flareH: 0.62, flareR: 0.36,
  guideR: 0.035, guideRho: 0.42, guideZ: 0.2, guideTop: 10.35,
  tiltIn: 0.16, tiltOut: -0.5, tiltY: 9.34, tiltH: 0.16,
};
export const screwCore = (y) => {
  const t = Math.min(1, Math.max(0, (y - SCREW.flareY) / SCREW.flareH));
  return SCREW.core + SCREW.flareR * t * t;
};
export const screwCoreSlope = (y) => {
  const t = (y - SCREW.flareY) / SCREW.flareH;
  return t <= 0 || t >= 1 ? 0 : (2 * SCREW.flareR * t) / SCREW.flareH;
};
export const screwTilt = (y) => {
  const t = Math.min(1, Math.max(0, (y - SCREW.tiltY) / SCREW.tiltH));
  return SCREW.tiltIn + (SCREW.tiltOut - SCREW.tiltIn) * t * t * (3 - 2 * t);
};

export const WHEEL = {
  x: 6.0, y: 3.4, z: -2.2, path: 1.7, rim: 1.5, tip: 1.745, n: 12, lean: rad(50),
  halfT: 0.025, zHalf: 0.17, flangeZ: 0.19, flangeR: 1.62, omega: 0.84,
};

export const FUNNEL = (() => {
  const x = -4.6, z = 0, rimY = 8.62, c = 0.4, rRim = 1.6, throat = 0.27, stemY = 6.62;
  const pts = [];
  // stem → throat → hyperbolic bowl → rolled lip. Bowl slope ∝ 1/ρ² gives stable orbits.
  const yAt = (r) => rimY - c * (1 / r - 1 / rRim);
  for (let i = 0; i <= 6; i++) pts.push([throat, stemY + ((yAt(throat) - stemY) * i) / 6]);
  for (let i = 1; i <= 46; i++) { const r = throat + (1.5 - throat) * Math.pow(i / 46, 1.6); pts.push([r, yAt(r)]); }
  const lr = 0.2, y0 = yAt(1.5);
  for (let i = 1; i <= 8; i++) { const a = (i / 8) * rad(82); pts.push([1.5 + Math.sin(a) * lr, y0 + (1 - Math.cos(a)) * lr + 0.012 * i]); }
  pts.push([pts[pts.length - 1][0] + 0.01, pts[pts.length - 1][1] + 0.1]);
  return { x, z, pts, throat, top: pts[pts.length - 1][1], rMax: pts[pts.length - 1][0], y0: stemY, half: 0.018, mu: 0.14, e: 0.25, drag: 0.045, yAt };
})();

export const BOARD = {
  x0: -6.1, x1: -3.1, y0: 3.15, y1: 6.62, gap: 0.19, wall: 0.05,
  floorL: 3.35, floorR: 3.78, mouthTop: 4.05,
};
const starRps = 0.2;
export const STARS = [
  { x: -5.35, y: 4.42, z: 0, dir: 1 },
  { x: -3.85, y: 4.5, z: 0, dir: -1 },
].map((s) => ({ ...s, arm: 0.36, halfT: 0.045, zHalf: 0.17, n: 4, omega: s.dir * starRps * TAU }));

// Pins are spaced so that two marbles side by side can never bridge a gap (4R + pin).
export const PINS = [6.15, 5.7, 5.25].flatMap((y, row) =>
  (row % 2 ? [-0.75, 0, 0.75] : [-1.125, -0.375, 0.375, 1.125]).map((dx) => ({ x: -4.6 + dx, y, r: 0.04 })));

/* ------------------------------------------------------------------- tracks */

const S = SCREW, W = WHEEL;
const tracks = [];
const sub = (c, a, b) => ({ P: c.P.slice(a, b), T: c.T.slice(a, b), U: c.U.slice(a, b), V: c.V.slice(a, b), n: b - a, ds: c.ds, len: (b - a - 1) * c.ds });
// Cut one continuous curve into consecutive pieces with different cross-sections.
const split = (c, loop, parts) => {
  let a = 0;
  parts.forEach(([name, sEnd, prof], i) => {
    const b = i === parts.length - 1 ? c.n - 1 : Math.round((sEnd < 0 ? c.len + sEnd : sEnd) / c.ds);
    add(name, sub(c, a, b + 1), prof, loop); a = b;
  });
};
const add = (name, curve, profile, loop) => { tracks.push({ name, ...curve, profile, loop }); return tracks[tracks.length - 1]; };

// Loop A · screw → spiral → wheel arc
{
  const a0 = -Math.PI / 2 - rad(2.9);
  const p = new Path(0.5, 0, 0).forward(0.5).turn(0.873, 131.1).turn(2.2, 2028.9)
    .forward(W.x + Math.cos(a0) * W.path);
  const yb = W.y + Math.sin(a0) * W.path, s1 = 0.5 + 0.873 * rad(131.1), s2 = s1 + 2.2 * rad(2028.9);
  const c = buildCurve(p, [[0, S.yOut], [0.5, S.yOut - 0.07], [s1, 9.08], [s2, 2.0], [p.s, yb]],
    { arc: { x: W.x, y: W.y, z: W.z, r: W.path, a0, a1: rad(76) } });
  split(c, 0, [['spiral', s2 + 2.4, RAILS], ['approach', s2 + 4.4, RAILS_CAGE], ['wheelIn', p.s + 1.1, RAILS_HI], ['wheelArc', 0, RAILS]]);
}
// wheel → U-turn → first ramp
{
  const p = new Path(4.36, W.z, 180).forward(0.46).turn(1.1, -180).forward(3.6);
  split(buildCurve(p, [[0, 4.28], [0.46, 4.2], [0.46 + 3.456, 3.95], [p.s, 3.6]]), 0, [
    ['catch', 4.0, trough(0.25, 0.3, { flare: 0.17, flareLen: 0.7, drag: 0.3 })], ['rampA', 0, RAILS]]);
}
add('rampB', buildCurve(new Path(7.86, 0, 180).forward(3.66), [[0, 3.05], [0.5, 2.96], [3.66, 2.6]]), trough(0.25, 0.16, { scoop: 0.42, scoopLen: 1.5, flare: 0.05, flareLen: 1.6 }), 0);
add('rampC', buildCurve(new Path(3.84, 0, 0).forward(3.66), [[0, 2.08], [0.5, 1.99], [3.66, 1.68]]), trough(0.25, 0.16, { scoop: 0.42, scoopLen: 1.5, flare: 0.05, flareLen: 1.6 }), 0);
split(buildCurve(new Path(7.86, 0, 180).forward(7.36), [[0, 1.31], [0.5, 1.22], [6.59, 1.05], [7.36, S.yFeed]]), 0, [
  ['landA', 1.4, trough(0.25, 0.12, { scoop: 0.42, scoopLen: 1.35, flare: 0.05, flareLen: 1.35 })], ['feedA', -2.2, RAILS_HI], ['inA', 0, RAILS_CAGE]]);

// Loop B · screw → funnel
{
  const p = new Path(-0.5, 0, 180).forward(0.5).turn(1.6, -53.6).turn(1.6, 53.6).forward(0.25);
  add('outB', buildCurve(p, [[0, S.yOut], [0.5, S.yOut - 0.06], [p.s, 9.3]]), RAILS, 1);
}
// board → glass coil → feed
{
  const p = new Path(-6.0, 0, 180).forward(0.2).turn(1.3, -180).forward(2.2).turn(1.3, -180).forward(2.2).turn(1.3, -180);
  const s1 = p.s;
  p.turn(1.6, -79.2).turn(1.6, 79.2).forward(2.56);
  split(buildCurve(p, [[0, 3.47], [s1, 1.52], [p.s - 0.75, 1.05], [p.s, S.yFeed]]), 1, [
    ['coil', s1, tube(0.215, { flare: 0.24, flareLen: 0.9 })], ['bendB', -2.2, RAILS_HI], ['inB', 0, RAILS_CAGE]]);
}
export const TRACKS = tracks;
export const track = (name) => tracks.find((t) => t.name === name);

/* ------------------------------------------------------- static primitives */
// Boxes: centre, half extents, rotation about z. Capsules: two endpoints + radius.
export const BOXES = [];
export const CAPS = [];
const box = (x, y, z, hx, hy, hz, rz = 0, o = {}) => BOXES.push({ x, y, z, hx, hy, hz, rz, mu: 0.2, e: 0.3, mat: 'brass', ...o });
const cap = (a, b, r, o = {}) => CAPS.push({ a, b, r, mu: 0.15, e: 0.25, mat: 'steel', ...o });

{ // peg board
  const B = BOARD, cx = (B.x0 + B.x1) / 2, w = (B.x1 - B.x0) / 2, cy = (B.y0 + B.y1) / 2, h = (B.y1 - B.y0) / 2;
  box(cx, cy, B.gap + 0.02, w, h, 0.02, 0, { mat: 'glass' });
  box(cx, cy, -B.gap - 0.02, w, h, 0.02, 0, { mat: 'glass' });
  box(B.x1 + B.wall / 2, cy, 0, B.wall / 2, h, B.gap + 0.04, 0, { mat: 'frame' });
  box(B.x0 - B.wall / 2, (B.mouthTop + B.y1) / 2, 0, B.wall / 2, (B.y1 - B.mouthTop) / 2, B.gap + 0.04, 0, { mat: 'frame' });
  const a = Math.atan2(B.floorR - B.floorL, B.x1 - B.x0), L = Math.hypot(3, B.floorR - B.floorL) / 2;
  box(cx + Math.sin(a) * 0.03, (B.floorL + B.floorR) / 2 - Math.cos(a) * 0.03, 0, L + 0.02, 0.03, B.gap, a, { mat: 'frame' });
  const t = FUNNEL.throat;
  for (const s of [-1, 1]) box(cx + s * (w + t) / 2, B.y1 + 0.02, 0, (w - t) / 2, 0.02, B.gap + 0.04, 0, { mat: 'frame' });
  for (const p of PINS) cap([p.x, p.y, -B.gap], [p.x, p.y, B.gap], p.r, { mat: 'pin', e: 0.45 });
}
// Ramp end stops. The drop is one marble wide, so a backlog stacks up and leaves in order
// instead of new arrivals cutting in front of a waiting marble.
box(7.91, 3.2, 0, 0.03, 0.5, 0.27, 0, { mat: 'stop', mu: 0.03 });
box(3.79, 2.2, 0, 0.03, 0.5, 0.27, 0, { mat: 'stop', mu: 0.03 });
box(7.91, 1.45, 0, 0.03, 0.42, 0.27, 0, { mat: 'stop', mu: 0.03 });
// screw cage: two slots (at ±x), each with a pair of guide rods and a retaining rod
for (const s of [-1, 1]) {
  for (const z of [-1, 1]) cap([s * S.guideRho, 0.5, z * S.guideZ], [s * S.guideRho, S.guideTop, z * S.guideZ], S.guideR, { mat: 'guide', mu: 0.08 });
  cap([s * 0.57, S.yFeed + 0.38, 0], [s * 0.57, S.yOut - 0.5, 0], 0.025, { mat: 'guide', mu: 0.08 });
}
