// Headless physics verification & stress test for the Chronos IV Marble Machine.
// Instruments watchdog events with exact (x, y, z) coordinates to verify 100% natural,
// continuous circulation without escapes or stuck marbles across gravity & count regimes.

import { MarblePhysicsEngine } from '../src/physics/physicsEngine.js';

function runScenario(label, { gravity, marbleCount, durationSeconds, speed = 1.0 }) {
  const engine = new MarblePhysicsEngine({ gravity, marbleCount });

  // Instrument watchdog interventions to print exact failure locations if any occur
  const events = [];
  const origUpdate = engine.updateCirculationAndWatchdog.bind(engine);
  engine.updateCirculationAndWatchdog = (m, dt) => {
    const before = engine.watchdogInterventions;
    const snap = { id: m.id, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz, t: engine.simTime };
    origUpdate(m, dt);
    if (engine.watchdogInterventions > before) {
      events.push(snap);
    }
  };

  const fps = 60;
  const dt = 1 / fps;
  const totalFrames = Math.round(durationSeconds * fps);
  let visitedRouteA = 0;
  let visitedRouteB = 0;
  let visitedVortex = 0;
  let visitedFerris = 0;
  let visitedScrewMid = 0;

  const t0 = performance.now();
  for (let f = 0; f < totalFrames; f++) {
    engine.step(dt, speed);
    if (f % 15 === 0) {
      for (const m of engine.marbles) {
        if (m.x > 3.8 && m.z < -0.5 && m.y > 4.5 && m.y < 8.0) visitedRouteA++;
        if (m.x > 1.5 && m.z > 0.5 && m.y > 2.6 && m.y < 4.5) visitedVortex++;
        if (m.x > -2.0 && m.x < 0.6 && m.z > 0.5 && m.y > 6.5 && m.y < 8.2) visitedRouteB++;
        if (m.x < -3.3 && m.z > 0.5 && m.y > 2.2 && m.y < 4.1) visitedFerris++;
        if (m.x < -3.0 && m.z < -1.0 && m.y > 4.0 && m.y < 8.5) visitedScrewMid++;
      }
    }
  }
  const elapsedMs = performance.now() - t0;

  const minCycles = Math.min(...engine.marbles.map((m) => m.cycles));
  const maxCycles = Math.max(...engine.marbles.map((m) => m.cycles));

  console.log(`\n=== Scenario: ${label} ===`);
  console.log(`  Gravity=${gravity} m/s², Marbles=${marbleCount}, SimTime=${engine.simTime.toFixed(1)}s, WallTime=${elapsedMs.toFixed(0)}ms`);
  console.log(`  Total Laps=${engine.totalCycles} (per marble: min=${minCycles}, max=${maxCycles})`);
  console.log(`  Zone hits -> ScrewMid:${visitedScrewMid}, SpiralA:${visitedRouteA}, Vortex:${visitedVortex}, BoardB:${visitedRouteB}, Ferris:${visitedFerris}`);
  console.log(`  Watchdog Interventions: ${events.length}`);
  if (events.length > 0) {
    console.log('  First 10 watchdog events:');
    for (const ev of events.slice(0, 10)) {
      console.log(
        `    t=${ev.t.toFixed(2)}s marble#${ev.id} pos=(${ev.x.toFixed(2)}, ${ev.y.toFixed(2)}, ${ev.z.toFixed(2)}) vel=(${ev.vx.toFixed(2)}, ${ev.vy.toFixed(2)}, ${ev.vz.toFixed(2)})`
      );
    }
  }

  return { events, totalCycles: engine.totalCycles, minCycles, visitedRouteA, visitedVortex, visitedRouteB, visitedFerris, visitedScrewMid };
}

const results = [
  runScenario('Default Earth (18 marbles, 90s)', { gravity: 9.81, marbleCount: 18, durationSeconds: 90 }),
  runScenario('High Gravity (18 marbles, 18 m/s², 60s)', { gravity: 18.0, marbleCount: 18, durationSeconds: 60 }),
  runScenario('Low Gravity (15 marbles, 4.0 m/s², 90s)', { gravity: 4.0, marbleCount: 15, durationSeconds: 90 }),
  runScenario('High Density (36 marbles, 9.81 m/s², 60s)', { gravity: 9.81, marbleCount: 36, durationSeconds: 60 }),
];

const totalInterventions = results.reduce((acc, r) => acc + r.events.length, 0);
console.log(`\nSUMMARY: Total watchdog interventions across all 4 scenarios = ${totalInterventions}`);
if (totalInterventions > 0) {
  process.exitCode = 1;
}
