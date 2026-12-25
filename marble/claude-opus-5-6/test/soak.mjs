// Headless soak test. usage: node test/soak.mjs [seconds] [gravity,...] [count,...]
import { World } from '../src/physics.js';
import { TRACKS } from '../src/layout.js';

const secs = +(process.argv[2] || 120);
const gs = (process.argv[3] || '9.81').split(',').map(Number);
const ns = (process.argv[4] || '90').split(',').map(Number);
const verbose = process.argv.includes('-v');
let failed = 0;

for (const g of gs) for (const n of ns) {
  const w = new World(); w.g = w.gGoal = g; w.prefill(n);
  const t0 = performance.now(); let lift0 = 0, tw = 0, vmax = 0;
  const last = new Map(), lost = {};
  w.onRemove = (i) => { const l = last.get(w.id[i]); if (l) { const k = `L${w.loop[i]} last touched (${l.map((v) => v.toFixed(1)).join(', ')})`; lost[k] = (lost[k] || 0) + 1; } };
  const where = {}; let samples = 0;
  while (w.time < secs) {
    w.advance(1 / 60); w.events.length = 0;
    if (w.time > secs * 0.3 && !tw) { tw = w.time; lift0 = w.lifted; }
    for (let i = 0; i < w.n; i++) vmax = Math.max(vmax, Math.hypot(w.vx[i], w.vy[i], w.vz[i]));
    for (let i = 0; i < w.n; i++) if (w.drag[i] > 0.01 || Math.hypot(w.px[i], w.pz[i]) < 0.45 || Math.hypot(w.px[i] - 6, w.py[i] - 3.4) < 1.72) last.set(w.id[i], [w.px[i], w.py[i], w.pz[i]]);
    if (verbose && ++samples % 60 === 0) for (let i = 0; i < w.n; i++) {
      let best = 0.5, nm = Math.hypot(w.px[i], w.pz[i]) < 0.47 ? 'lift' : 'other';
      if (nm !== 'lift') for (const t of TRACKS) for (let k = 0; k < t.n; k += 4) { const d = Math.hypot(t.P[k][0] - w.px[i], t.P[k][1] - w.py[i], t.P[k][2] - w.pz[i]); if (d < best) { best = d; nm = t.name; } }
      where[nm] = (where[nm] || 0) + 1;
    }
  }
  const ms = performance.now() - t0, rate = (w.lifted - lift0) / (w.time - tw);
  let minLaps = 1e9, sum = 0; for (let i = 0; i < w.n; i++) { minLaps = Math.min(minLaps, w.laps[i]); sum += w.laps[i]; }
  if (w.rescues) failed++;
  console.log(`g=${g} n=${n}  rescues=${w.rescues}  lifts/s=${rate.toFixed(2)}  laps min/avg=${minLaps}/${(sum / w.n).toFixed(1)}  vmax=${vmax.toFixed(1)}  cpu=${(ms / w.time / 10).toFixed(1)}% of real time`);
  if (verbose) console.log('  avg occupancy', Object.fromEntries(Object.entries(where).map(([k, v]) => [k, +(v / (samples / 60)).toFixed(1)])));
  for (const [k, v] of Object.entries(lost).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log('    lost', v, k);
  const sum2 = {}; for (const r of w.rescueLog) { const k = `${r.why} loop${r.loop} (${r.x.toFixed(1)}, ${r.y.toFixed(1)}, ${r.z.toFixed(1)})`; sum2[k] = (sum2[k] || 0) + 1; }
  for (const [k, v] of Object.entries(sum2).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log('   ', v, k);
}
process.exitCode = failed ? 1 : 0;
