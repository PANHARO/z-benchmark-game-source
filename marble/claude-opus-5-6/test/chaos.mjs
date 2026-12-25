// A user fiddling with every control: random gravity, count and speed changes for a long time.
import { World } from '../src/physics.js';
const hours = +(process.argv[2] || 1), w = new World(); w.prefill(90);
let next = 0, r0 = 0; const last = new Map();
w.onRemove = (i) => { const l = last.get(w.id[i]); if (l) console.log('   lost id', w.id[i], 'g', w.g, 'near', l.map((v) => v.toFixed(2)).join(' ')); };
while (w.time < hours * 3600) {
  if (w.time > next) {
    if (w.rescues > r0) { console.log(`t=${w.time.toFixed(0)} g=${w.g.toFixed(2)} n=${w.n} +${w.rescues - r0}`, JSON.stringify(w.rescueLog.slice(-(w.rescues - r0)).map((r) => [r.why, r.loop, +r.x.toFixed(2), +r.y.toFixed(2), +r.z.toFixed(2)]))); r0 = w.rescues; }
    next = w.time + 10 + Math.random() * 50;
    if (Math.random() < 0.6) w.gGoal = [1.62, 3.71, 9.81, 24.79][Math.floor(Math.random() * 4)];
    const f = w.onRemove; w.onRemove = null; if (Math.random() < 0.5) w.setCount(10 + Math.floor(Math.random() * 131)); w.onRemove = f;
  }
  w.advance(1 / 60 * (0.1 + Math.random() * 2.9)); w.events.length = 0;
  for (let i = 0; i < w.n; i++) if (w.drag[i] > 0.01) last.set(w.id[i], [w.px[i], w.py[i], w.pz[i]]);
}
console.log(`${hours} h simulated · lifts=${w.lifted} · rescues=${w.rescues}`);
