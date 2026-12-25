import * as THREE from 'three';
import { lin, makeRng, TAU } from './util.js';

/* Every prop is a hand-assembled low-poly mesh merged into one buffer.
   part = [geometry, hexColour, {p, r, s, tint, glow, sway, gloss}]            */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function assemble(parts) {
  let n = 0; const gs = [];
  for (const [g0, hex, o = {}] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    const s = o.s ?? 1, p = o.p ?? [0, 0, 0], r = o.r ?? [0, 0, 0];
    _m.compose(_p.fromArray(p), _q.setFromEuler(_e.set(r[0], r[1], r[2])), Array.isArray(s) ? _s.fromArray(s) : _s.setScalar(s));
    g.applyMatrix4(_m); if (!o.smooth) g.computeVertexNormals();
    gs.push([g, lin(hex), o]); n += g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), fx = new Float32Array(n * 4);
  let k = 0;
  for (const [g, c, o] of gs) {
    const m = g.attributes.position.count; pos.set(g.attributes.position.array, k * 3); nor.set(g.attributes.normal.array, k * 3);
    for (let i = 0; i < m; i++) { const j = k + i; col[j * 3] = c[0]; col[j * 3 + 1] = c[1]; col[j * 3 + 2] = c[2]; fx[j * 4] = o.tint ?? 0; fx[j * 4 + 1] = o.glow ?? 0; fx[j * 4 + 2] = o.sway ?? 0; fx[j * 4 + 3] = o.gloss ?? 0; }
    k += m;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aCol', new THREE.BufferAttribute(col, 3)); out.setAttribute('aFx', new THREE.BufferAttribute(fx, 4));
  return out;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 7) => new THREE.ConeGeometry(r, h, n);
const rng = makeRng(5);
function blob(r, d = 1, j = .18) {
  const g = new THREE.IcosahedronGeometry(r, d), p = g.attributes.position, h = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
    if (!h.has(k)) h.set(k, 1 + (rng() - .5) * 2 * j); const s = h.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
  }
  return g;
}
/** box whose top face is pinched: car cabins, boat hulls (pinch<0) */
function taper(x, y, z, tx, tz, oz = 0) {
  const g = box(x, y, z), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * tx, p.getY(i), p.getZ(i) * tz + oz);
  return g;
}
const wheels = (w, zs, r = .36) => zs.flatMap((z) => [-1, 1].flatMap((s) => [[cyl(r, r, .28, 10), 0x15171a, { p: [s * w, r, z], r: [0, 0, Math.PI / 2] }], [cyl(r * .5, r * .5, .3, 6), 0xb9bdc2, { p: [s * w, r, z], r: [0, 0, Math.PI / 2], gloss: 1 }]]));
const lights = (w, y, zf, zb) => [-1, 1].flatMap((s) => [[box(.34, .18, .08), 0xfff2cf, { p: [s * w, y, zf], glow: 1.6 }], [box(.34, .16, .08), 0xff2413, { p: [s * w, y, zb], glow: 1.3 }]]);

// cars point toward +z
const sedan = (extra = []) => assemble([
  [box(1.86, .52, 4.3), 0xffffff, { p: [0, .62, 0], tint: 1, gloss: 1 }], [taper(1.8, .22, 4.1, .92, .96), 0xffffff, { p: [0, .98, 0], tint: 1, gloss: 1 }],
  [taper(1.62, .56, 2.3, .8, .62), 0x18222b, { p: [0, 1.34, -.22], gloss: 1 }], [box(1.26, .06, 1.36), 0xffffff, { p: [0, 1.64, -.22], tint: 1, gloss: 1 }],
  [box(1.9, .2, .16), 0x2a2d31, { p: [0, .46, 2.16] }], [box(1.9, .2, .16), 0x2a2d31, { p: [0, .46, -2.16] }],
  ...wheels(.86, [1.35, -1.35]), ...lights(.62, .74, 2.15, -2.15), ...extra]);

export const PROP_GEO = {
  car: () => sedan(),
  taxi: () => sedan([[box(.7, .24, .34), 0xfff0b8, { p: [0, 1.8, -.22], glow: 1.2 }], [box(1.9, .1, 2.9), 0x16181a, { p: [0, .84, 0] }]]),
  suv: () => assemble([[box(1.98, .72, 4.5), 0xffffff, { p: [0, .8, 0], tint: 1, gloss: 1 }], [taper(1.9, .74, 3.1, .86, .84, -.1), 0x18222b, { p: [0, 1.52, -.42], gloss: 1 }], [box(1.6, .07, 2.4), 0xffffff, { p: [0, 1.92, -.5], tint: 1, gloss: 1 }], [box(2, .22, .18), 0x2a2d31, { p: [0, .55, 2.26] }], ...wheels(.92, [1.4, -1.4], .43), ...lights(.68, .92, 2.26, -2.26)]),
  truck: () => assemble([[box(2.2, 1.5, 1.7), 0xffffff, { p: [0, 1.45, 2.5], tint: 1, gloss: 1 }], [box(2.0, .62, .1), 0x18222b, { p: [0, 1.75, 3.36], gloss: 1 }], [box(2.4, 2.5, 5), 0xeeeae0, { p: [0, 2.05, -.95] }], [box(2.44, .5, 5.02), 0xffffff, { p: [0, 2.0, -.95], tint: 1 }], [box(2, .3, 6.8), 0x26292d, { p: [0, .62, 0] }], ...wheels(1.02, [2.3, -1.6, -2.7], .5), ...lights(.8, .95, 3.38, -3.48)]),
  bus: () => assemble([[box(2.5, 2.3, 9.4), 0xffffff, { p: [0, 1.75, 0], tint: 1, gloss: 1 }], [box(2.54, .78, 8.4), 0x18222b, { p: [0, 2.18, 0], gloss: 1 }], [box(2.2, 1.1, .1), 0x18222b, { p: [0, 2.05, 4.68], gloss: 1 }], [box(2.3, .16, 8.8), 0xf4f1e8, { p: [0, 2.96, 0] }], [box(1.4, .3, .1), 0xffa62b, { p: [0, 2.74, 4.72], glow: 1.6 }], ...wheels(1.16, [3, -2.8], .52), ...lights(.9, .95, 4.72, -4.72)]),
  tree: () => assemble([[cyl(.2, .34, 2.6, 6), 0x5b3d26, { p: [0, 1.3, 0], sway: .3 }], [blob(1.75), 0xffffff, { p: [0, 3.7, 0], tint: 1, sway: .5 }], [blob(1.25), 0xf0f0e2, { p: [1.0, 3.0, .5], tint: 1, sway: .5 }], [blob(1.2), 0xdfe4d0, { p: [-.9, 3.2, -.6], tint: 1, sway: .5 }], [blob(1.0), 0xffffff, { p: [.1, 4.9, .3], tint: 1, sway: .55 }]]),
  pine: () => assemble([[cyl(.16, .28, 1.6, 6), 0x4d3321, { p: [0, .8, 0], sway: .2 }], [cone(1.75, 2.6), 0xffffff, { p: [0, 2.4, 0], tint: 1, sway: .4 }], [cone(1.35, 2.3), 0xffffff, { p: [0, 3.9, 0], r: [0, .5, 0], tint: 1, sway: .45 }], [cone(.9, 2.1), 0xffffff, { p: [0, 5.3, 0], r: [0, 1, 0], tint: 1, sway: .5 }]]),
  palm: () => assemble([[cyl(.13, .26, 5.6, 6), 0x8a6a46, { p: [.25, 2.8, 0], r: [0, 0, -.09], sway: .4 }], ...Array.from({ length: 8 }, (_, i) => { const a = i / 8 * TAU, g = taper(.62, .06, 2.7, 1, 1); g.translate(0, 0, 1.3); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const z = p.getZ(k); p.setY(k, p.getY(k) + .35 - z * z * .22); if (z > 2) p.setX(k, p.getX(k) * .15); } return [g, i % 2 ? 0x4f8f2e : 0x67a83a, { p: [.5, 5.5, 0], r: [0, a, 0], sway: .45 }]; }), [blob(.26, 0), 0x6b4a22, { p: [.5, 5.3, .1], sway: .4 }]]),
  lamp: () => assemble([[cyl(.07, .12, 6, 6), 0x39424a, { p: [0, 3, 0] }], [box(.1, .1, 1.9), 0x39424a, { p: [0, 5.95, .85] }], [box(.36, .12, .8), 0x39424a, { p: [0, 5.92, 1.7] }], [box(.28, .07, .66), 0xffdf9e, { p: [0, 5.83, 1.7], glow: 3 }], [cyl(.2, .24, .4, 6), 0x2c343a, { p: [0, .2, 0] }]]),
  signal: () => assemble([[cyl(.1, .14, 5.6, 6), 0x2f373d, { p: [0, 2.8, 0] }], [box(.12, .12, 5), 0x2f373d, { p: [0, 5.4, 2.4] }], ...[2.6, 4.6].flatMap((z) => [[box(.42, 1.1, .36), 0x20262a, { p: [0, 5, z] }], [box(.46, .22, .22), 0xff3a22, { p: [0, 5.34, z], glow: 1.4 }], [box(.46, .22, .22), 0x5a4a10, { p: [0, 5.02, z] }], [box(.46, .22, .22), 0x2cff8a, { p: [0, 4.7, z], glow: .9 }]])]),
  bench: () => assemble([[box(1.9, .1, .55), 0xa8703f, { p: [0, .5, 0] }], [box(1.9, .5, .09), 0xa8703f, { p: [0, .86, -.27] }], [box(.1, .5, .5), 0x333b40, { p: [-.75, .25, 0] }], [box(.1, .5, .5), 0x333b40, { p: [.75, .25, 0] }]]),
  hydrant: () => assemble([[cyl(.17, .2, .7, 8), 0xd8372a, { p: [0, .35, 0] }], [cyl(.08, .19, .2, 8), 0xd8372a, { p: [0, .8, 0] }], [box(.6, .16, .16), 0xe8c24a, { p: [0, .5, 0] }]]),
  dumpster: () => assemble([[taper(2.3, 1.2, 1.4, 1.06, 1.15), 0x2f7d5a, { p: [0, .75, 0] }], [box(2.5, .1, 1.7), 0x23282b, { p: [0, 1.4, 0] }]]),
  umbrella: () => assemble([[cyl(.04, .04, 2.2, 5), 0xf2efe6, { p: [0, 1.1, 0] }], [cone(1.4, .6, 8), 0xffffff, { p: [0, 2.3, 0], tint: 1 }], [box(.7, .12, 1.7), 0xffffff, { p: [1, .3, 0] }]]),
  cow: () => assemble([[box(.85, .85, 1.7), 0xf6f3ec, { p: [0, 1.05, 0] }], [box(.87, .5, .6), 0x23201e, { p: [.01, 1.24, .3] }], [box(.88, .4, .4), 0x23201e, { p: [-.01, 1.0, -.5] }], [box(.5, .5, .62), 0xf6f3ec, { p: [0, 1.5, 1.05] }], [box(.42, .26, .2), 0xe9a6a0, { p: [0, 1.38, 1.4] }], [box(.95, .12, .12), 0x23201e, { p: [0, 1.7, .9] }], ...[[-.3, .6], [.3, .6], [-.3, -.6], [.3, -.6]].map(([x, z]) => [box(.2, .7, .2), 0xe6e1d6, { p: [x, .35, z] }])]),
  boat: () => assemble([[taper(2.2, 1.1, 6, 1.25, 1.12), 0xffffff, { p: [0, .5, 0], tint: 1, gloss: 1 }], [box(2.3, .12, 5.6), 0xb98650, { p: [0, 1.08, 0] }], [box(1.4, .9, 1.8), 0xf6f3ec, { p: [0, 1.55, -1] }], [box(1.44, .32, 1.6), 0x1b2a35, { p: [0, 1.7, -1], gloss: 1 }], [cyl(.07, .09, 7.4, 5), 0xd8d2c2, { p: [0, 4.6, .5] }], [(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.8, .35, 0, 8, .4, .5, 1.8, -2.7, 0, 1.8, .35, .5, 1.8, -2.7, 0, 8, .4, 0, 1.8, .7, 0, 7.4, .6, -.3, 1.8, 2.8, 0, 1.8, .7, -.3, 1.8, 2.8, 0, 7.4, .6], 3)); return g; })(), 0xfaf6ea, {}]]),
  heli: () => assemble([[blob(1.25, 1, .02), 0xd8372a, { p: [0, 1.5, .5], s: [1, 1, 1.35], gloss: 1 }], [blob(1.0, 1, .02), 0x18222b, { p: [0, 1.6, 1.25], gloss: 1 }], [taper(.5, .5, 4.4, .7, 1), 0xd8372a, { p: [0, 1.8, -2.7] }], [box(.12, 1.4, .8), 0xf2efe6, { p: [0, 2.4, -4.7] }], [cyl(.1, .1, .8, 6), 0x2a2d31, { p: [0, 2.9, .3] }], [box(.3, .06, 9), 0x1c1f22, { p: [0, 3.3, .3] }], [box(9, .06, .3), 0x1c1f22, { p: [0, 3.3, .3] }], [box(.12, .12, 3.2), 0x2a2d31, { p: [.8, .2, .4] }], [box(.12, .12, 3.2), 0x2a2d31, { p: [-.8, .2, .4] }], [box(.3, .3, .3), 0xffffff, { p: [0, .5, 1.5], glow: 4 }]]),
  gondola: () => assemble([[cyl(.95, .8, 1.3, 8), 0xffffff, { p: [0, 0, 0], tint: 1, gloss: 1 }], [cyl(1.0, 1.0, .5, 8), 0xffe7b0, { p: [0, .35, 0], glow: .5 }], [cone(1.15, .55, 8), 0xffffff, { p: [0, .95, 0], tint: 1 }]]),
  wheel: () => {
    const p = []; for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; for (const z of [-1, 1]) { p.push([box(3.72, .28, .2), 0xf6f3ec, { p: [Math.cos(a) * 14, Math.sin(a) * 14, z], r: [0, 0, a + Math.PI / 2] }], [box(.24, .24, .16), [0xffd34d, 0xff5d8f, 0x58e0ff][i % 3], { p: [Math.cos(a) * 14.2, Math.sin(a) * 14.2, z * 1.12], glow: 2.6 }]); if (i % 2 === 0) p.push([box(13.8, .13, .1), 0xd9d5cb, { p: [Math.cos(a) * 7, Math.sin(a) * 7, z], r: [0, 0, a] }]); } }
    p.push([cyl(1.1, 1.1, 2.8, 12), 0xd8372a, { r: [Math.PI / 2, 0, 0] }]); return assemble(p);
  },
  wheelbase: () => assemble([-1, 1].flatMap((z) => [-1, 1].map((x) => [box(.7, 18, .5), 0x2f6f9f, { p: [x * 4, 8, z * 1.9], r: [0, 0, x * .45] }])).concat([[box(12, .8, 7), 0xb9b2a5, { p: [0, .4, 0] }], [box(3, 2.4, 2), 0xd8372a, { p: [6.5, 1.4, 3] }]])),
  pylon: () => assemble([...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [box(.22, 13, .22), 0x9aa3a8, { p: [x * .75, 6.4, z * .75], r: [z * .1, 0, -x * .1] }]), ...[3, 6, 9].map((y) => [box(2.4 - y * .14, .14, 2.4 - y * .14), 0x9aa3a8, { p: [0, y, 0] }]), [box(7, .24, .24), 0x9aa3a8, { p: [0, 10.6, 0] }], [box(5, .24, .24), 0x9aa3a8, { p: [0, 12.4, 0] }], ...[-3.2, 3.2].map((x) => [cyl(.12, .2, .8, 6), 0x5b8f86, { p: [x, 10.1, 0] }])]),
  transformer: () => assemble([[box(2.4, 2, 1.7), 0x6f7c80, { p: [0, 1.1, 0] }], ...[-.8, -.3, .2, .7].map((x) => [box(.14, 1.7, 2.1), 0x5b676b, { p: [x, 1.1, 0] }]), ...[-.7, 0, .7].map((x) => [cyl(.1, .18, .9, 6), 0x9b5134, { p: [x, 2.5, 0] }]), [box(.5, .4, .06), 0xffc21f, { p: [0, 1.2, 1.08], glow: .4 }]]),
};

/** gameplay values: r = radius, m = mass, tier = EF level needed, pts, grow */
export const PROP_DEF = {
  car: { name: 'Car', r: .9, h: 1.7, m: 1.5, tier: 0, pts: 60, grow: 2.2 }, taxi: { name: 'Taxi', r: .9, h: 1.9, m: 1.5, tier: 0, pts: 80, grow: 2.2 },
  suv: { name: 'SUV', r: 1, h: 2, m: 1.8, tier: 0, pts: 70, grow: 2.6 }, truck: { name: 'Truck', r: 1.4, h: 3.3, m: 2.6, tier: 1, pts: 150, grow: 5 },
  bus: { name: 'Bus', r: 1.5, h: 3, m: 3.0, tier: 1, pts: 200, grow: 6 }, tree: { name: 'Tree', r: 1.3, h: 5.5, m: 1.0, tier: 0, pts: 20, grow: .9 },
  pine: { name: 'Pine', r: 1.1, h: 6, m: 1.0, tier: 0, pts: 20, grow: .9 }, palm: { name: 'Palm', r: .8, h: 6, m: .9, tier: 0, pts: 25, grow: .9 },
  lamp: { name: 'Street light', r: .5, h: 6, m: 1.1, tier: 0, pts: 20, grow: .5 }, signal: { name: 'Traffic light', r: .5, h: 6, m: 1.2, tier: 0, pts: 30, grow: .7 },
  bench: { name: 'Bench', r: .4, h: 1, m: .7, tier: 0, pts: 10, grow: .3 }, hydrant: { name: 'Hydrant', r: .3, h: .9, m: .9, tier: 0, pts: 40, grow: .5 },
  dumpster: { name: 'Dumpster', r: .8, h: 1.5, m: 1.5, tier: 0, pts: 30, grow: 1 }, umbrella: { name: 'Parasol', r: .6, h: 2.5, m: .5, tier: 0, pts: 15, grow: .3 },
  cow: { name: 'Cow', r: .6, h: 1.8, m: 1.0, tier: 0, pts: 500, grow: 3 }, boat: { name: 'Sailboat', r: 1.3, h: 7, m: 2.0, tier: 0, pts: 250, grow: 5 },
  heli: { name: 'News chopper', r: 1.4, h: 3, m: 1.6, tier: 0, pts: 1500, grow: 14 }, gondola: { name: 'Gondola', r: .9, h: 1.6, m: 1.1, tier: 0, pts: 80, grow: 1 },
  wheel: { name: 'Ferris wheel', r: 2, h: 28, m: 5, tier: 2, pts: 0, grow: 0 }, wheelbase: { name: 'Ferris wheel', r: 2, h: 16, m: 4, tier: 2, pts: 0, grow: 0 },
  pylon: { name: 'Pylon', r: .9, h: 13, m: 1.6, tier: 1, pts: 120, grow: 3 }, transformer: { name: 'Transformer', r: 1, h: 3, m: 1.8, tier: 0, pts: 150, grow: 3 },
};
export const CAR_COLORS = [0xc92f28, 0x2b62b8, 0xe9e6de, 0x1c2126, 0xe8a51c, 0x2f8f6b, 0x7fb7d6, 0x8b929a, 0xd96a2b, 0x7a2f52].map(lin);
export const LEAF = [0x4f9a34, 0x6cb03c, 0x3e8238, 0x89b83e, 0xd98a2c, 0xc9562c, 0xe0b23a].map(lin);
export const BLOSSOM = lin(0xf0a3b8);
