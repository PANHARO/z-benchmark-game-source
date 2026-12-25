export const N = 9, BLOCK = 42, ROAD = 14, PITCH = 56;
export const HALF = (N * PITCH) / 2;          // 252: centre line of the ring road
export const SHORE = 290;                     // half-extent of the island
export const WORLD = 660;                     // size covered by data textures

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => clamp(x, 0, 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;

export function makeRng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  return r;
}
export const rnd = (a, b) => a + (b - a) * Math.random();

/** signed distance to the island's rounded-square outline (negative = land) */
export function islandSdf(x, z) {
  const c = SHORE - 70;
  const dx = Math.max(Math.abs(x) - c, 0), dz = Math.max(Math.abs(z) - c, 0);
  const wob = Math.sin(x * 0.043 + 1.3) * 2.5 + Math.sin(z * 0.051) * 2.5 + Math.sin((x + z) * 0.021) * 3;
  return Math.hypot(dx, dz) - 70 + wob;
}
export function groundY(x, z) {
  const d = islandSdf(x, z);
  if (d < -14) return 0;
  return -5.5 * smooth(-14, 26, d);
}
export const WATER_Y = -1.3;

/** hex -> linear rgb triple */
export function lin(hex) {
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}
