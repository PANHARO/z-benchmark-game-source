// Builds every visible part of the machine procedurally from the shared layout.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  R, TRACKS, BOXES, SCREW as S, WHEEL as W, FUNNEL as F, BOARD as B, STARS, PINS, DECK, BOXES as STATIC_BOXES,
  profileRadius, profileWall, screwCore, screwTilt, track,
} from './layout.js';

const TAU = Math.PI * 2;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* --------------------------------------------------------------- materials */
export function makeMaterials() {
  const metal = (color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, ...extra });
  const glass = (tint, base, side = THREE.DoubleSide, haze = 0.7, gloss = 1.25) => {
    // Thin-walled glass: no bulk refraction, but a strong Fresnel rim, full-strength
    // highlights, and absorption that deepens where the wall is seen edge-on.
    const m = new THREE.MeshStandardMaterial({ color: tint, metalness: 0, roughness: 0.04, transparent: true, side, depthWrite: false });
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float gNV = abs(dot(normalize(vViewPosition), normal));
        float gF = pow(1.0 - gNV, 3.0);
        float gA = clamp(${base.toFixed(3)} + gF * 0.42, 0.0, 0.75);
        gl_FragColor = vec4(totalDiffuse * gA * ${haze.toFixed(2)} + totalSpecular * ${gloss.toFixed(2)}, gA);`);
    };
    return m;
  };
  return {
    steel: metal(0xd9dde3, 0.16),
    brass: metal(0xf0c06a, 0.2),
    brassSatin: metal(0xe6b45e, 0.34),
    copper: metal(0xe89a72, 0.24),
    dark: new THREE.MeshStandardMaterial({ color: 0x3b424b, metalness: 0.85, roughness: 0.36 }),
    glass: glass(0xcfe9e6, 0.05),
    glassPane: glass(0x9fc4c0, 0.02, THREE.FrontSide, 0.5, 0.75),
    deck: new THREE.MeshStandardMaterial({ color: 0xaaa79f, metalness: 0, roughness: 0.82 }),
    deckSide: new THREE.MeshStandardMaterial({ color: 0x2a2e35, metalness: 0.4, roughness: 0.4 }),
  };
}

/* ---------------------------------------------------------- geometry kit */
class Bag { // collects geometry per material, then merges into one draw call each
  constructor() { this.m = {}; }
  add(mat, g, matrix) {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (matrix) g.applyMatrix4(matrix);
    (this.m[mat] || (this.m[mat] = [])).push(g);
  }
  build(mats, group, opts = {}) {
    for (const [k, list] of Object.entries(this.m)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mats[k]);
      const clear = k.startsWith('glass');
      mesh.castShadow = !clear; mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 2;
      Object.assign(mesh, opts);
      group.add(mesh);
    }
  }
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(1, 1, 1));
const between = (a, b) => {
  const d = b.clone().sub(a), l = d.length();
  return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()), V3(1, 1, 1)).scale(V3(1, l, 1));
};
const rod = (bag, mat, a, b, r, seg = 10) => bag.add(mat, new THREE.CylinderGeometry(r, r, 1, seg), between(a, b));
const ball = (bag, mat, p, r) => bag.add(mat, new THREE.SphereGeometry(r, 12, 8), at(p.x, p.y, p.z));
const cyl = (bag, mat, x, y, z, r, h, axis = 'y', seg = 40, r2 = r) => bag.add(mat, new THREE.CylinderGeometry(r2, r, h, seg), at(x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, 0));

const local = (t, k, u, v) => {
  const P = t.P[k], U = t.U[k], N = t.V[k];
  return V3(P[0] + U[0] * u + N[0] * v, P[1] + U[1] * u + N[1] * v, P[2] + U[2] * u + N[2] * v);
};

// Round bar swept along a track at a fixed offset in its cross-section.
function sweepRod(t, u, v, r, seg = 7, step = 2, from = 0, to = t.n - 1) {
  const ks = []; for (let k = from; k < to; k += step) ks.push(k); ks.push(to);
  const pos = [], nor = [], idx = [];
  for (const k of ks) {
    const c = local(t, k, u, v), U = t.U[k], N = t.V[k];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU, x = Math.cos(a), y = Math.sin(a);
      const n = V3(U[0] * x + N[0] * y, U[1] * x + N[1] * y, U[2] * x + N[2] * y);
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < ks.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = a + seg, d = b + seg;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx); return g;
}

// Grid surface with analytic smooth normals from finite differences.
function surface(nu, nv, fn, flip = false) {
  const pos = [], idx = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = fn(i / nu, j / nv); pos.push(p.x, p.y, p.z); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const ringXY = (r0, r1, h) => { // flat ring in the xy plane, extruded along z
  const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, TAU, false);
  const o = new THREE.Path(); o.absarc(0, 0, r0, 0, TAU, true); s.holes.push(o);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 72 });
  g.translate(0, 0, -h / 2); return g;
};

const collar = (r0, r1, h) => { // smooth turned ring around y
  const b = 0.012, q = [[r0, -h], [r1 - b, -h], [r1 - b, -h], [r1, -h + b], [r1, -h + b], [r1, h - b], [r1, h - b], [r1 - b, h], [r1 - b, h], [r0, h], [r0, h], [r0, -h]], parts = [];
  for (let i = 0; i < q.length; i += 2) parts.push(new THREE.LatheGeometry([new THREE.Vector2(...q[i]), new THREE.Vector2(...q[i + 1])], 72));
  return mergeGeometries(parts);
};

// Spur gear in the xy plane with true tooth counts, so meshing pairs keep exact ratios.
function gear(N, m, h, { bore = 0.08, spokes = 5, hub = 0.22, rim = 0.16 } = {}) {
  const r = (N * m) / 2, ra = r + m * 0.92, rf = r - m * 1.12, s = new THREE.Shape(), p = TAU / N;
  for (let i = 0; i < N; i++) {
    const a = i * p;
    const pt = (rr, f, first) => { const q = a + f * p; first ? s.moveTo(Math.cos(q) * rr, Math.sin(q) * rr) : s.lineTo(Math.cos(q) * rr, Math.sin(q) * rr); };
    pt(rf, -0.34, i === 0); pt(r - m * 0.3, -0.265); pt(r + m * 0.3, -0.2); pt(ra, -0.115); pt(ra, 0.115); pt(r + m * 0.3, 0.2); pt(r - m * 0.3, 0.265); pt(rf, 0.34);
  }
  s.closePath();
  const b = new THREE.Path(); b.absarc(0, 0, bore, 0, TAU, true); s.holes.push(b);
  const ri = rf - rim;
  if (spokes && ri > hub + 0.08) for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * TAU, a1 = ((i + 1) / spokes) * TAU, w = 0.055;
    const o = new THREE.Path(), d0 = Math.asin(w / ri), d1 = Math.asin(Math.min(0.9, w / hub));
    o.absarc(0, 0, ri, a0 + d0, a1 - d0, false);
    if (a1 - d1 > a0 + d1) o.absarc(0, 0, hub, a1 - d1, a0 + d1, true); else o.lineTo(Math.cos((a0 + a1) / 2) * hub, Math.sin((a0 + a1) / 2) * hub);
    o.closePath(); s.holes.push(o);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: m * 0.07, bevelThickness: m * 0.09, bevelSegments: 1, curveSegments: 20 });
  g.translate(0, 0, -h / 2); return g;
}
// Angle of gear 2 meshing with gear 1, where gear 2 sits at direction `dir` from gear 1.
const mesh2 = (a1, N1, N2, dir) => dir + Math.PI - (0.5 - ((dir - a1) * N1) / TAU) * (TAU / N2);

/* --------------------------------------------------------------- assembly */
export function buildMachine(mats) {
  const group = new THREE.Group(), st = new Bag(), spin = [];
  const moving = (bag, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); bag.build(mats, g); group.add(g); return g; };

  /* tracks */
  for (const t of TRACKS) {
    const p = t.profile;
    if (p.kind === 'rods') {
      const lead = t.name === 'spiral' || t.name === 'outB' ? 1 : 0;
      p.rods.forEach(([u, v], i) => st.add(i < 2 ? 'steel' : 'brass', sweepRod(t, u, v, i < 2 ? p.rodR : i < 4 ? 0.022 : 0.016, i < 2 ? 9 : 7, 2, i < 2 ? 0 : lead)));
      const every = Math.round(0.72 / t.ds), hw = 0.238; // cradle ties below the rails
      for (let k = Math.min(every >> 1, t.n >> 1); k < t.n - 2; k += every) {
        const pts = []; for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 + i / 8); pts.push(local(t, k, Math.cos(a) * hw, 0.03 + Math.sin(a) * 0.235)); }
        st.add('steel', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0145, 5, false));
      }
      for (const e of [0, t.n - 1]) for (const [u, v] of p.rods.slice(0, 2)) ball(st, 'steel', local(t, e, u, v), p.rodR);
    } else {
      const th = 0.02, nk = Math.min(t.n - 1, Math.round(t.len / 0.09)), K = (f) => Math.round(f * (t.n - 1));
      const tubeKind = p.kind === 'tube';
      const section = (f, j, off) => {
        const k = K(f), s = k * t.ds, r0 = profileRadius(p, s), r = r0 + off, w = profileWall(p, s);
        let u, v;
        if (tubeKind) { const a = j * TAU; u = Math.cos(a) * r; v = Math.sin(a) * r; }
        else {
          const arc = Math.PI * r, L = arc + 2 * w, q = j * L;
          if (q < w) { u = -r; v = w - q; } else if (q > w + arc) { u = r; v = q - w - arc; } else { const a = Math.PI + (q - w) / r; u = Math.cos(a) * r; v = Math.sin(a) * r; }
        }
        return local(t, k, u, v + r0 - R);
      };
      const nj = tubeKind ? 28 : 22;
      st.add('glass', surface(nk, nj, (f, j) => section(f, j, th)));
      if (!tubeKind) { // polished brass lips on the open channels
        for (const j of [0, 1]) {
          const pts = []; for (let i = 0; i <= nk; i++) pts.push(section(i / nk, j, th / 2));
          st.add('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), nk, 0.016, 6, false));
        }
        for (const f of [0, 1]) {
          const pts = []; for (let i = 0; i <= 16; i++) pts.push(section(f, i / 16, th / 2));
          st.add('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.016, 6, false));
        }
      } else for (let s = 0; s <= t.len; s += t.len / 9) { // couplings
        const k = Math.min(t.n - 1, Math.round(s / t.ds)), pts = [];
        for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, r0 = profileRadius(p, k * t.ds), r = r0 + 0.026; pts.push(local(t, k, Math.cos(a) * r, Math.sin(a) * r + r0 - R)); }
        st.add('brass', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 36, 0.02, 6, true));
      }
    }
  }

  /* automatic support posts: never crosses a marble's path */
  const blocked = (x, z, top, own) => {
    if (Math.hypot(x, z) < 1.5) return true;
    if (Math.abs(x - W.x) < 2.05 && z < -1.62 && z > -3.0) return true;
    if (x > B.x0 - 0.35 && x < B.x1 + 0.35 && Math.abs(z) < 0.62 && top > B.y0 - 0.2) return true;
    if (x < DECK.x0 + 0.3 || x > DECK.x1 - 0.3 || Math.abs(z) > DECK.z1 - 0.3) return true;
    for (const t of TRACKS) for (let k = 0; k < t.n; k += 2) {
      const [a, b, c] = t.P[k];
      if (b < top - 0.12 && Math.abs(a - x) < 0.5 && Math.hypot(a - x, c - z) < 0.36) return true;
    }
    return posts.some((q) => Math.hypot(q[0] - x, q[1] - z) < 0.5) && own !== 'force';
  };
  const posts = [];
  const post = (x, y, z) => {
    posts.push([x, z]);
    rod(st, 'dark', V3(x, 0, z), V3(x, y, z), 0.026, 10);
    cyl(st, 'brass', x, 0.025, z, 0.085, 0.05, 'y', 20, 0.07);
  };
  for (const name of ['approach', 'wheelIn', 'rampA', 'rampB', 'rampC', 'landA', 'feedA', 'inA', 'coil', 'bendB', 'inB', 'catch', 'outB', 'spiral']) {
    const t = track(name), p = t.profile; let lastS = -9;
    const sMin = name === 'spiral' ? t.len - 3.2 : 0.15, off = p.kind === 'rods' ? -0.205 : -R - 0.045;
    for (let k = Math.round(sMin / t.ds); k < t.n - 2; k++) {
      const s = k * t.ds; if (s - lastS < 1.55) continue;
      const q = local(t, k, 0, off);
      if (q.y < 0.3 || blocked(q.x, q.z, q.y)) continue;
      post(q.x, q.y, q.z); ball(st, 'brass', q, 0.042); lastS = s;
    }
  }

  /* spiral colonnade */
  {
    const t = track('spiral'), rc = 2.64;
    for (const deg of [30, 90, 150, 210, 270, 328]) {
      const a = (deg / 180) * Math.PI, x = Math.cos(a) * rc, z = Math.sin(a) * rc; let top = 0;
      for (let k = 60; k < t.n; k++) {
        const P = t.P[k], Q = t.P[k - 1], w = (v) => Math.atan2(Math.sin(v - a), Math.cos(v - a));
        const d1 = w(Math.atan2(P[2], P[0])), d0 = w(Math.atan2(Q[2], Q[0]));
        if (d0 < 0 && d1 >= 0 && Math.abs(d1) < 0.5 && Math.hypot(P[0], P[2]) < 2.3) {
          const c = local(t, k, 0, -0.205), y = c.y - 0.05;
          rod(st, 'dark', V3(x, y, z), V3(c.x, c.y, c.z), 0.018, 8); ball(st, 'brass', V3(x, y, z), 0.045); top = Math.max(top, y);
        }
      }
      rod(st, 'dark', V3(x, 0, z), V3(x, top + 0.12, z), 0.032, 12); ball(st, 'brass', V3(x, top + 0.14, z), 0.05);
      cyl(st, 'brass', x, 0.03, z, 0.11, 0.06, 'y', 24, 0.09);
    }
  }

  /* screw lift */
  {
    const b = new Bag(), pts = [V3(0.0, 0.3, 0)];
    for (let y = 0.3; y <= S.y1 + 0.02; y += y > S.flareY - 0.1 ? 0.03 : 0.6) pts.push(V3(screwCore(y), y, 0));
    const last = pts[pts.length - 1]; pts.push(V3(last.x - 0.02, last.y + 0.04, 0), V3(0.12, last.y + 0.1, 0), V3(0.12, S.guideTop + 0.05, 0));
    b.add('steel', new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x, p.y)), 40));
    const k = S.lead / TAU, y0 = S.y0, y1 = S.y1, turns = (y1 - y0) / S.lead, nu = Math.round(turns * 44);
    const blade = (off) => (f, j) => {
      const y = y0 + (y1 - y0) * f, th = y / k, r = 0.17 + (S.blade - 0.17) * j;
      return V3(Math.cos(th) * r, y + screwTilt(y) * (r - S.rhoM) + off, Math.sin(th) * r);
    };
    const h = S.thick / 2;
    b.add('brass', surface(nu, 4, blade(h), true)); b.add('brass', surface(nu, 4, blade(-h)));
    b.add('brass', surface(nu, 2, (f, j) => { const p = blade(-h + 2 * h * j)(f, 1); const c = 1 + 0.012 * Math.sin(Math.PI * j); return V3(p.x * c, p.y, p.z * c); }, true));
    const g = moving(b, S.x, 0, S.z); spin.push((w) => { g.rotation.y = w.phi; });

    for (const s of [-1, 1]) {
      for (const z of [-1, 1]) rod(st, 'steel', V3(s * S.guideRho, 0.05, z * S.guideZ), V3(s * S.guideRho, S.guideTop, z * S.guideZ), S.guideR, 14);
      rod(st, 'steel', V3(s * 0.57, S.yFeed + 0.38, 0), V3(s * 0.57, S.yOut - 0.5, 0), 0.025, 12);
    }
    // cup, collars and crown
    const cup = [[0.24, 0.5], [0.6, 0.5], [0.63, 0.55], [0.63, 0.7], [0.6, 0.72], [S.blade + 0.2, S.y0 + 0.04], [S.rhoM, S.y0 - 0.01], [0.215, S.y0 - 0.035], [0.215, 0.5]];
    st.add('brassSatin', new THREE.LatheGeometry(cup.map((p) => new THREE.Vector2(...p)), 56));
    for (const a of [45, 135, 225, 315]) { const q = (a / 180) * Math.PI; rod(st, 'dark', V3(Math.cos(q) * 0.52, 0, Math.sin(q) * 0.52), V3(Math.cos(q) * 0.52, 0.52, Math.sin(q) * 0.52), 0.035); }
    const tb = 1.32, tt = 9.02, tr = 0.7;
    st.add('glass', new THREE.CylinderGeometry(tr, tr, tt - tb, 56, 1, true), at(0, (tb + tt) / 2, 0));
    for (const y of [tb, tt]) st.add('brass', collar(tr - 0.05, tr + 0.035, 0.045), at(0, y, 0));
    for (let y = tb + 1.54; y < tt - 1; y += 1.54) st.add('brass', new THREE.TorusGeometry(0.62, 0.016, 8, 56), at(0, y, 0, Math.PI / 2, 0, 0));
    for (const s of [-1, 1]) for (const y of [tb, tt]) rod(st, 'brass', V3(s * 0.57, y, 0), V3(s * tr, y, 0), 0.02);
    st.add('brass', new THREE.LatheGeometry([[0.0, 0.34], [0.05, 0.3], [0.03, 0.22], [0.12, 0.17], [0.3, 0.12], [0.58, 0.08], [0.6, 0.04], [0.58, 0], [0, 0]].map((p) => new THREE.Vector2(...p)), 48), at(0, S.guideTop, 0));
  }

  /* screw gear train, on the deck */
  {
    const m = 0.08, N1 = 28, N2 = 12, N3 = 22, y = 0.3, h = 0.1;
    // Gears are built in xy; laying them flat (−90° about x) maps angle a to −a in (x,z).
    const flat = (N, x, z, mat, o) => { const b = new Bag(); b.add(mat, gear(N, m, h, o)); cyl(b, 'dark', 0, 0, 0, 0.1, 0.22, 'z', 20); const g = moving(b, x, y, z); g.rotation.x = -Math.PI / 2; return g; };
    const d12 = ((N1 + N2) * m) / 2, d23 = ((N2 + N3) * m) / 2, a12 = -Math.PI / 2 - 0.2, a23 = -0.35;
    const x2 = Math.cos(a12) * d12, z2 = -Math.sin(a12) * d12, x3 = x2 + Math.cos(a23) * d23, z3 = z2 - Math.sin(a23) * d23;
    const g1 = flat(N1, 0, 0, 'brass', { bore: 0.2, hub: 0.3, spokes: 6 }), g2 = flat(N2, x2, z2, 'steel', { spokes: 0 }), g3 = flat(N3, x3, z3, 'brassSatin', { spokes: 5 });
    for (const [x, z] of [[x2, z2], [x3, z3]]) { cyl(st, 'dark', x, 0.12, z, 0.09, 0.24); cyl(st, 'brass', x, 0.38, z, 0.045, 0.1, 'y', 20); }
    cyl(st, 'dark', x3, 0.1, z3, 0.34, 0.2, 'y', 48);
    spin.push((w) => { const a1 = w.phi, a2 = mesh2(a1, N1, N2, a12); g1.rotation.z = a1; g2.rotation.z = a2; g3.rotation.z = mesh2(a2, N2, N3, a23); });
  }

  /* bucket wheel */
  {
    const b = new Bag(), c = Math.cos(W.lean), s = Math.sin(W.lean), l = -W.rim * c + Math.sqrt((W.rim * c) ** 2 + W.tip ** 2 - W.rim ** 2);
    b.add('brassSatin', new THREE.CylinderGeometry(W.rim, W.rim, 0.36, 96, 1, true), at(0, 0, 0, Math.PI / 2, 0, 0));
    b.add('brassSatin', surface(96, 1, (f, j) => V3(Math.cos(f * TAU) * (W.rim - 0.03), Math.sin(f * TAU) * (W.rim - 0.03), (j - 0.5) * 0.36)));
    for (const z of [-1, 1]) b.add('brass', ringXY(1.4, W.flangeR, 0.014), at(0, 0, z * (W.flangeZ + 0.012)));
    for (let i = 0; i < W.n; i++) {
      const a = (i / W.n) * TAU, mx = W.rim + (l * c) / 2, my = (l * s) / 2;
      b.add('steel', new THREE.CapsuleGeometry(W.halfT, l, 4, 8).scale(1, 1, W.zHalf / W.halfT), new THREE.Matrix4().makeRotationZ(a).multiply(at(mx, my, 0, 0, 0, W.lean - Math.PI / 2)));
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      for (const z of [-1, 1]) rod(b, 'steel', V3(Math.cos(a) * 0.2, Math.sin(a) * 0.2, z * 0.13), V3(Math.cos(a) * 1.44, Math.sin(a) * 1.44, z * 0.16), 0.026);
    }
    cyl(b, 'brass', 0, 0, 0, 0.27, 0.36, 'z'); cyl(b, 'steel', 0, 0, 0, 0.07, 1.3, 'z', 24); cyl(b, 'dark', 0, 0, 0, 0.18, 0.4, 'z');
    const gN = 46, m = 0.07, gz = -0.47, bg = gear(gN, m, 0.09, { spokes: 6, hub: 0.3, rim: 0.18 }); b.add('brass', bg, at(0, 0, gz));
    const g = moving(b, W.x, W.y, W.z); spin.push((w) => { g.rotation.z = w.wheel.angle; });

    // drive train: motor pinion → idler → wheel gear
    const N2 = 16, N3 = 20, dir2 = -0.75, dir3 = -0.9, d2 = ((gN + N2) * m) / 2, d3 = ((N2 + N3) * m) / 2;
    const p2 = [W.x + Math.cos(dir2) * d2, W.y + Math.sin(dir2) * d2], p3 = [p2[0] + Math.cos(dir3) * d3, p2[1] + Math.sin(dir3) * d3], z = W.z + gz;
    const mk = (N, p, mat, o) => { const q = new Bag(); q.add(mat, gear(N, m, 0.09, o)); cyl(q, 'steel', 0, 0, 0, 0.05, 0.3, 'z', 20); return moving(q, p[0], p[1], z); };
    const g2 = mk(N2, p2, 'steel', { spokes: 0 }), g3 = mk(N3, p3, 'copper', { spokes: 5, hub: 0.18, rim: 0.1 });
    spin.push((w) => { const a2 = mesh2(w.wheel.angle, gN, N2, dir2); g2.rotation.z = a2; g3.rotation.z = mesh2(a2, N2, N3, dir3); });
    cyl(st, 'dark', p3[0], p3[1], z - 0.42, 0.33, 0.56, 'z', 48); cyl(st, 'brass', p3[0], p3[1], z - 0.72, 0.28, 0.05, 'z', 48);
    rod(st, 'dark', V3(p3[0] - 0.22, 0, z - 0.42), V3(p3[0] - 0.1, p3[1], z - 0.42), 0.04); rod(st, 'dark', V3(p3[0] + 0.22, 0, z - 0.42), V3(p3[0] + 0.1, p3[1], z - 0.42), 0.04);
    rod(st, 'dark', V3(p2[0], 0, z - 0.16), V3(p2[0], p2[1], z - 0.16), 0.035); cyl(st, 'brass', p2[0], p2[1], z - 0.16, 0.09, 0.08, 'z', 24);
    // A-frame bearings
    for (const q of [0.62, -0.72]) {
      for (const s2 of [-1, 1]) { rod(st, 'dark', V3(W.x + s2 * 0.95, 0, W.z + q * 1.12), V3(W.x, W.y, W.z + q), 0.04, 12); cyl(st, 'brass', W.x + s2 * 0.95, 0.03, W.z + q * 1.12, 0.12, 0.06, 'y', 24, 0.1); }
      cyl(st, 'brass', W.x, W.y, W.z + q, 0.15, 0.1, 'z', 36);
      rod(st, 'dark', V3(W.x - 0.66, 1.05, W.z + q * 1.08), V3(W.x + 0.66, 1.05, W.z + q * 1.08), 0.022);
    }
    // stays for the vertical arc
    const arc = track('wheelArc');
    for (const f of [0.16, 0.5, 0.86]) {
      const k = Math.round(f * (arc.n - 1)), q = local(arc, k, 0, -0.205), x = W.x + 2.16 + (0.86 - f) * 0.02;
      rod(st, 'dark', q, V3(8.16, q.y, W.z), 0.02); ball(st, 'brass', q, 0.042); ball(st, 'brass', V3(8.16, q.y, W.z), 0.045);
    }
    rod(st, 'dark', V3(8.16, 0, W.z), V3(8.16, local(arc, Math.round(0.86 * (arc.n - 1)), 0, -0.2).y + 0.12, W.z), 0.034); cyl(st, 'brass', 8.16, 0.03, W.z, 0.11, 0.06, 'y', 24, 0.09);
  }

  /* funnel */
  {
    const prof = []; for (const [r, y] of F.pts) prof.push(new THREE.Vector2(r, y));
    st.add('glass', new THREE.LatheGeometry(prof, 80), at(F.x, 0, F.z));
    const y = F.top, r = F.rMax;
    st.add('brass', new THREE.TorusGeometry(r + 0.005, 0.03, 10, 96), at(F.x, y, F.z, Math.PI / 2, 0, 0));
    st.add('brass', new THREE.TorusGeometry(F.throat + 0.02, 0.024, 8, 40), at(F.x, 7.3, F.z, Math.PI / 2, 0, 0));
    st.add('brass', new THREE.TorusGeometry(F.throat + 0.02, 0.024, 8, 40), at(F.x, B.y1 + 0.06, F.z, Math.PI / 2, 0, 0));
    for (const s of [-1, 1]) for (const z of [-1, 1]) {
      const x = F.x + s * 1.66, zz = z * 0.32, k = Math.sqrt(r * r - 0.32 * 0.32), xt = F.x + s * k;
      rod(st, 'dark', V3(x, 0, zz), V3(x, 6.9, zz), 0.036, 14); rod(st, 'dark', V3(x, 6.9, zz), V3(xt, y - 0.02, zz), 0.036, 14); ball(st, 'dark', V3(x, 6.9, zz), 0.037); ball(st, 'brass', V3(xt, y, zz), 0.05);
      cyl(st, 'brass', x, 0.03, zz, 0.11, 0.06, 'y', 24, 0.09);
      for (const yb of [6.45, 4.3]) rod(st, 'brass', V3(x, yb, zz), V3(F.x + s * 1.5, yb, z * 0.23), 0.02);
    }
  }

  /* static boxes: board panes and frame, ramp stops */
  for (const b of STATIC_BOXES) {
    const g = new THREE.BoxGeometry(b.hx * 2, b.hy * 2, b.hz * 2), M = at(b.x, b.y, b.z, 0, 0, b.rz);
    if (b.mat === 'glass') {
      st.add('glassPane', g, M);
      const w = b.hx, h = b.hy, z = b.z;
      for (const [x0, y0, x1, y1] of [[-w, h, w, h], [w, -h, w, h], [-w, -0.0, -w, h]]) rod(st, 'brass', V3(b.x + x0, b.y + y0, z), V3(b.x + x1, b.y + y1, z), 0.02, 8);
    } else if (b.mat === 'stop') {
      st.add('brass', new THREE.CylinderGeometry(0.27, 0.27, 0.06, 48), at(b.x, b.y - 0.02, 0, 0, 0, Math.PI / 2));
      rod(st, 'dark', V3(b.x + Math.sign(b.x - 6) * 0.09, 0, 0), V3(b.x + Math.sign(b.x - 6) * 0.09, b.y, 0), 0.03);
      rod(st, 'dark', V3(b.x + Math.sign(b.x - 6) * 0.09, b.y - 0.02, 0), V3(b.x, b.y - 0.02, 0), 0.05);
      cyl(st, 'brass', b.x + Math.sign(b.x - 6) * 0.09, 0.03, 0, 0.1, 0.06, 'y', 24, 0.08);
    } else st.add('dark', g, M);
  }
  for (const p of PINS) { cyl(st, 'steel', p.x, p.y, 0, p.r, B.gap * 2, 'z', 18); for (const s of [-1, 1]) cyl(st, 'brass', p.x, p.y, s * (B.gap + 0.05), 0.062, 0.03, 'z', 18); }

  /* clutch-driven stars and their gears */
  {
    const m = 0.0751, dx = STARS[1].x - STARS[0].x, dy = STARS[1].y - STARS[0].y, dir = Math.atan2(dy, dx), d = Math.hypot(dx, dy), N = 20, mm = d / N;
    const gz = -0.42; let a0 = 0;
    const gears = STARS.map((s, i) => {
      const b = new Bag();
      const arm = new THREE.Shape(), h = s.halfT; // stadium outline: identical to the physics shape
      arm.moveTo(0, -h); arm.lineTo(s.arm, -h); arm.absarc(s.arm, 0, h, -Math.PI / 2, Math.PI / 2); arm.lineTo(0, h); arm.closePath();
      for (let q = 0; q < s.n; q++) {
        const e = new THREE.ExtrudeGeometry(arm, { depth: 0.3, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 }); e.translate(0, 0, -0.15);
        b.add(i ? 'copper' : 'brass', e, new THREE.Matrix4().makeRotationZ((q / s.n) * TAU));
      }
      cyl(b, 'steel', 0, 0, 0, 0.085, 0.34, 'z', 28);
      const g = moving(b, s.x, s.y, s.z); spin.push((w) => { g.rotation.z = w.stars[i].angle; });
      cyl(st, 'steel', s.x, s.y, -0.14, 0.04, 0.72, 'z', 18); cyl(st, 'brass', s.x, s.y, B.gap + 0.055, 0.1, 0.035, 'z', 28);
      const q = new Bag(); q.add(i ? 'copper' : 'brass', gear(N, mm, 0.07, { spokes: 5, hub: 0.18, rim: 0.1 })); return moving(q, s.x, s.y, gz);
    });
    const Np = 10, dp = ((N + Np) * mm) / 2, dirP = 1.35, px = STARS[1].x + Math.cos(dirP) * dp, py = STARS[1].y + Math.sin(dirP) * dp;
    const pb = new Bag(); pb.add('steel', gear(Np, mm, 0.07, { spokes: 0, bore: 0.05 })); const pg = moving(pb, px, py, gz);
    cyl(st, 'dark', px, py, gz - 0.36, 0.22, 0.5, 'z', 40); cyl(st, 'brass', px, py, gz - 0.63, 0.18, 0.04, 'z', 40); cyl(st, 'steel', px, py, gz - 0.06, 0.045, 0.2, 'z', 18);
    rod(st, 'dark', V3(px, py, gz - 0.36), V3(F.x + 1.66, py + 0.1, -0.32), 0.035);
    spin.push((w, dt) => { a0 += STARS[0].omega * w.drive * dt; gears[0].rotation.z = a0; const a1 = mesh2(a0, N, N, dir); gears[1].rotation.z = a1; pg.rotation.z = mesh2(a1, N, Np, dirP); });
  }

  /* plinth */
  {
    const w = DECK.x1 - DECK.x0, d = DECK.z1 - DECK.z0, cx = (DECK.x0 + DECK.x1) / 2;
    const slab = (inset, r) => {
      const s = new THREE.Shape(), a = w / 2 - inset, b = d / 2 - inset;
      s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2);
      s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, 1.5 * Math.PI); return s;
    };
    const ex = (sh, depth, bevel) => new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 40 });
    const lay = (y) => at(cx, y, 0, -Math.PI / 2, 0, 0);
    st.add('deck', ex(slab(0.05, 1.9), 0.1, 0.03), lay(-0.13));
    st.add('brass', ex(slab(0.02, 1.93), 0.03, 0), lay(-0.2));
    st.add('deckSide', ex(slab(0.1, 1.85), 0.3, 0.02), lay(-0.52));
  }

  st.build(mats, group);
  return { group, update: (w, dt) => { for (const f of spin) f(w, dt); } };
}
