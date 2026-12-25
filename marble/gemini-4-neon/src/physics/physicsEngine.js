// High-precision 360Hz-substepped 3D Rigid-Body Marble Physics Engine.
// Features analytic smooth twin-rail splines, vortex surface-of-revolution,
// double-start Archimedes screw, rotating Ferris cradle lift, oscillating diverter,
// geared obstacle pinwheels, true rolling spin coupling, and sphere-sphere collisions.

import {
  MARBLE_RADIUS,
  RAIL_RADIUS,
  SCREW,
  VORTEX,
  DIVERTER,
  OBSTACLE_BOARD,
  RAMP_GATE,
  FERRIS_WHEEL,
  TRACKS,
  SPAWN_SLOTS,
} from './machineLayout.js';
import { closestPointOnSegment } from './vec3.js';

const R = MARBLE_RADIUS;
const INV_INERTIA_FACTOR = 2.5 / (R * R); // 1 / (2/5 * R^2) for unit-mass solid sphere
const TANGENTIAL_EFF_MASS = 2 / 7;        // 1 / (1 + 5/2) exact solid sphere rolling coupling
const FIXED_SUB_DT = 1 / 360;             // 360 Hz internal physics substep

// Scratch object reused across segment closest-point queries (zero GC pressure)
const _segOut = { x: 0, y: 0, z: 0, t: 0 };

export class MarblePhysicsEngine {
  constructor(options = {}) {
    this.gravity = options.gravity ?? 9.81;
    this.simTime = 0;
    this.accumulator = 0;
    this.marbles = [];
    this.nextMarbleId = 1;
    this.totalCycles = 0;
    this.watchdogInterventions = 0;
    this.onImpact = options.onImpact ?? null; // Optional callback(intensity, kind) for audio

    this.targetMarbleCount = options.marbleCount ?? 18;
    this.spawnInitialMarbles(this.targetMarbleCount);
  }

  createMarble(slotIndex) {
    const slot = SPAWN_SLOTS[slotIndex % SPAWN_SLOTS.length];
    // Slight non-overlapping jitter if wrapping around slots
    const layer = Math.floor(slotIndex / SPAWN_SLOTS.length);
    const jitterX = layer > 0 ? ((slotIndex * 1.37) % 1 - 0.5) * 0.14 : 0;
    const jitterY = layer * 0.52;
    const id = this.nextMarbleId++;
    return {
      id,
      styleIndex: (id - 1) % 6, // Visual material variety
      x: slot.x + jitterX,
      y: slot.y + jitterY,
      z: slot.z,
      vx: slot.vx,
      vy: slot.vy,
      vz: slot.vz,
      wx: 0,
      wy: 0,
      wz: 0,
      // Unit orientation quaternion (x, y, z, w) for true rolling visuals
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      // Circulation & anti-jam telemetry
      hasVisitedTop: slot.y > 7.5,
      hasVisitedBottom: slot.y < 2.2,
      cycles: 0,
      stuckTimer: 0,
      lastMoveX: slot.x,
      lastMoveY: slot.y,
      lastMoveZ: slot.z,
      inElevator: false,
    };
  }

  spawnInitialMarbles(count) {
    this.marbles = [];
    this.nextMarbleId = 1;
    this.totalCycles = 0;
    this.watchdogInterventions = 0;
    for (let i = 0; i < count; i++) {
      this.marbles.push(this.createMarble(i));
    }
  }

  setMarbleCount(count) {
    const clamped = Math.max(1, Math.min(50, Math.round(count)));
    this.targetMarbleCount = clamped;
    while (this.marbles.length > clamped) {
      this.marbles.pop();
    }
    // Spawn new marbles safely at open spawn slots without overlapping existing marbles
    let attempts = 0;
    while (this.marbles.length < clamped && attempts < 80) {
      attempts++;
      const slotIdx = (this.nextMarbleId + attempts) % SPAWN_SLOTS.length;
      const slot = SPAWN_SLOTS[slotIdx];
      let clear = true;
      for (let i = 0; i < this.marbles.length; i++) {
        const m = this.marbles[i];
        const dx = m.x - slot.x;
        const dy = m.y - slot.y;
        const dz = m.z - slot.z;
        if (dx * dx + dy * dy + dz * dz < (2.4 * R) ** 2) {
          clear = false;
          break;
        }
      }
      if (clear || attempts > 40) {
        const m = this.createMarble(slotIdx);
        if (!clear) m.y += 0.55;
        this.marbles.push(m);
      }
    }
  }

  reset(marbleCount = this.targetMarbleCount) {
    this.simTime = 0;
    this.accumulator = 0;
    this.targetMarbleCount = marbleCount;
    this.spawnInitialMarbles(marbleCount);
  }

  step(frameDt, speedMultiplier = 1.0) {
    const clampedDt = Math.min(frameDt, 0.05) * Math.max(0, speedMultiplier);
    if (clampedDt <= 0) return;

    this.accumulator += clampedDt;
    const maxSubsteps = 24;
    let steps = 0;

    while (this.accumulator >= FIXED_SUB_DT && steps < maxSubsteps) {
      this.substep(FIXED_SUB_DT);
      this.accumulator -= FIXED_SUB_DT;
      steps++;
    }
    if (steps === maxSubsteps) {
      this.accumulator = 0;
    }
  }

  substep(dt) {
    this.simTime += dt;
    const t = this.simTime;
    const g = this.gravity;
    const drag = 1 - 0.018 * dt;
    const marbles = this.marbles;
    const count = marbles.length;

    // 1. Integrate gravity & advance marble positions
    for (let i = 0; i < count; i++) {
      const m = marbles[i];
      m.inElevator = false;
      m.vy -= g * dt;
      m.vx *= drag;
      m.vy *= drag;
      m.vz *= drag;
      m.wx *= drag;
      m.wy *= drag;
      m.wz *= drag;

      // Clamp extreme velocities for numerical stability at high gravity
      const speedSq = m.vx * m.vx + m.vy * m.vy + m.vz * m.vz;
      if (speedSq > 225) {
        const s = 15 / Math.sqrt(speedSq);
        m.vx *= s;
        m.vy *= s;
        m.vz *= s;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
    }

    // 2. Resolve static & kinematic machine colliders for each marble
    for (let i = 0; i < count; i++) {
      const m = marbles[i];
      this.collideTracks(m);
      this.collideScrew(m, t);
      this.collideDiverter(m, t);
      this.collideVortex(m);
      this.collideObstacleBoard(m, t);
      this.collideRampGate(m, t);
      this.collideFerrisWheel(m, t);
      this.collideFloor(m);
    }

    // 3. Resolve marble-to-marble collisions (2 iterations for crisp stacking/queuing)
    this.collideMarbles();
    this.collideMarbles();

    // 4. Integrate quaternion orientation from angular velocity + update cycle/watchdog tracking
    for (let i = 0; i < count; i++) {
      const m = marbles[i];
      // dq/dt = 0.5 * (0, wx, wy, wz) * q
      const halfDt = 0.5 * dt;
      const dqx = (m.wx * m.qw + m.wy * m.qz - m.wz * m.qy) * halfDt;
      const dqy = (m.wy * m.qw + m.wz * m.qx - m.wx * m.qz) * halfDt;
      const dqz = (m.wz * m.qw + m.wx * m.qy - m.wy * m.qx) * halfDt;
      const dqw = (-m.wx * m.qx - m.wy * m.qy - m.wz * m.qz) * halfDt;
      m.qx += dqx;
      m.qy += dqy;
      m.qz += dqz;
      m.qw += dqw;
      const qLen = Math.sqrt(m.qx * m.qx + m.qy * m.qy + m.qz * m.qz + m.qw * m.qw);
      if (qLen > 1e-8) {
        const inv = 1 / qLen;
        m.qx *= inv;
        m.qy *= inv;
        m.qz *= inv;
        m.qw *= inv;
      }

      this.updateCirculationAndWatchdog(m, dt);
    }
  }

  // Core impulse contact solver with true solid-sphere rolling friction coupling
  resolveContact(m, nx, ny, nz, pen, svx, svy, svz, restitution, friction, soundKind = 'brass') {
    if (pen <= 0) return;

    // Positional separation (stiff projection)
    const corr = pen * 0.88;
    m.x += nx * corr;
    m.y += ny * corr;
    m.z += nz * corr;

    // Contact offset relative to marble center: r_c = -R * n
    const rcx = -R * nx;
    const rcy = -R * ny;
    const rcz = -R * nz;

    // Surface point velocity of marble: v + w x r_c
    const vpx = m.vx + (m.wy * rcz - m.wz * rcy);
    const vpy = m.vy + (m.wz * rcx - m.wx * rcz);
    const vpz = m.vz + (m.wx * rcy - m.wy * rcx);

    // Relative velocity vs surface
    const rvx = vpx - svx;
    const rvy = vpy - svy;
    const rvz = vpz - svz;

    const vn = rvx * nx + rvy * ny + rvz * nz;
    if (vn >= 0) return;

    // Suppress micro-bounce jitter on low-speed resting contacts
    const e = -vn > 0.42 ? restitution : 0;
    const jn = -(1 + e) * vn;

    m.vx += jn * nx;
    m.vy += jn * ny;
    m.vz += jn * nz;

    // Optional acoustic trigger on notable impacts
    if (this.onImpact && -vn > 1.35) {
      this.onImpact(Math.min(1, (-vn - 1.0) / 7.0), soundKind);
    }

    // Tangential friction impulse (couples linear velocity and angular spin accurately)
    if (friction > 0) {
      const tvx = rvx - vn * nx;
      const tvy = rvy - vn * ny;
      const tvz = rvz - vn * nz;
      const vt = Math.sqrt(tvx * tvx + tvy * tvy + tvz * tvz);
      if (vt > 1e-5) {
        const jStick = TANGENTIAL_EFF_MASS * vt;
        const jt = Math.min(jStick, friction * jn);
        const invVt = -jt / vt;
        const jtx = tvx * invVt;
        const jty = tvy * invVt;
        const jtz = tvz * invVt;

        m.vx += jtx;
        m.vy += jty;
        m.vz += jtz;

        // dw = (r_c x J_t) / I
        m.wx += (rcy * jtz - rcz * jty) * INV_INERTIA_FACTOR;
        m.wy += (rcz * jtx - rcx * jtz) * INV_INERTIA_FACTOR;
        m.wz += (rcx * jty - rcy * jtx) * INV_INERTIA_FACTOR;
      }
    }
  }

  // Helper: sphere vs capsule segment collision
  collideCapsule(m, ax, ay, az, bx, by, bz, capRadius, svx, svy, svz, restitution, friction, kind = 'brass') {
    closestPointOnSegment(m.x, m.y, m.z, ax, ay, az, bx, by, bz, _segOut);
    const dx = m.x - _segOut.x;
    const dy = m.y - _segOut.y;
    const dz = m.z - _segOut.z;
    const sumR = R + capRadius;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < sumR * sumR && distSq > 1e-12) {
      const dist = Math.sqrt(distSq);
      const inv = 1 / dist;
      this.resolveContact(m, dx * inv, dy * inv, dz * inv, sumR - dist, svx, svy, svz, restitution, friction, kind);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 1. TWIN-RAIL SPLINE TRACK COLLIDERS + GLASS GUARDRAILS
  // ---------------------------------------------------------------------------
  collideTracks(m) {
    const px = m.x, py = m.y, pz = m.z;
    const railSumR = R + RAIL_RADIUS;
    const railSumRSq = railSumR * railSumR;

    for (let tIdx = 0; tIdx < TRACKS.length; tIdx++) {
      const track = TRACKS[tIdx];
      const bb = track.aabb;
      if (px < bb.minX || px > bb.maxX || py < bb.minY || py > bb.maxY || pz < bb.minZ || pz > bb.maxZ) {
        continue;
      }

      const frames = track.frames;
      const n = frames.length;

      // Find closest centerline segment on this track (smooth & fast!)
      let bestDistSq = 1.0;
      let bestSeg = -1;
      let bestT = 0;
      let bestCx = 0, bestCy = 0, bestCz = 0;

      for (let i = 0; i < n - 1; i++) {
        const a = frames[i].p;
        const b = frames[i + 1].p;
        // Quick segment midpoint reject
        const mx = (a.x + b.x) * 0.5 - px;
        const my = (a.y + b.y) * 0.5 - py;
        const mz = (a.z + b.z) * 0.5 - pz;
        if (mx * mx + my * my + mz * mz > 1.2) continue;

        closestPointOnSegment(px, py, pz, a.x, a.y, a.z, b.x, b.y, b.z, _segOut);
        const dx = px - _segOut.x;
        const dy = py - _segOut.y;
        const dz = pz - _segOut.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSeg = i;
          bestT = _segOut.t;
          bestCx = _segOut.x;
          bestCy = _segOut.y;
          bestCz = _segOut.z;
        }
      }

      if (bestSeg === -1) continue;

      // Test twin brass rails on the winning segment (and immediate neighbors for smooth seam transitions)
      const segStart = Math.max(0, bestSeg - 1);
      const segEnd = Math.min(n - 2, bestSeg + 1);
      for (let i = segStart; i <= segEnd; i++) {
        const fA = frames[i];
        const fB = frames[i + 1];

        // Left brass rail
        closestPointOnSegment(
          m.x, m.y, m.z,
          fA.leftRail.x, fA.leftRail.y, fA.leftRail.z,
          fB.leftRail.x, fB.leftRail.y, fB.leftRail.z,
          _segOut
        );
        let dx = m.x - _segOut.x;
        let dy = m.y - _segOut.y;
        let dz = m.z - _segOut.z;
        let dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < railSumRSq && dSq > 1e-12) {
          const d = Math.sqrt(dSq);
          this.resolveContact(m, dx / d, dy / d, dz / d, railSumR - d, 0, 0, 0, track.restitution, track.friction, 'brass');
        }

        // Right brass rail
        closestPointOnSegment(
          m.x, m.y, m.z,
          fA.rightRail.x, fA.rightRail.y, fA.rightRail.z,
          fB.rightRail.x, fB.rightRail.y, fB.rightRail.z,
          _segOut
        );
        dx = m.x - _segOut.x;
        dy = m.y - _segOut.y;
        dz = m.z - _segOut.z;
        dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < railSumRSq && dSq > 1e-12) {
          const d = Math.sqrt(dSq);
          this.resolveContact(m, dx / d, dy / d, dz / d, railSumR - d, 0, 0, 0, track.restitution, track.friction, 'brass');
        }
      }

      // Smooth analytic side guardrails (keeps marbles securely banked even at 2.5x gravity)
      const f0 = frames[bestSeg];
      const f1 = frames[bestSeg + 1];
      const rx = f0.right.x + (f1.right.x - f0.right.x) * bestT;
      const ry = f0.right.y + (f1.right.y - f0.right.y) * bestT;
      const rz = f0.right.z + (f1.right.z - f0.right.z) * bestT;
      const ux = f0.up.x + (f1.up.x - f0.up.x) * bestT;
      const uy = f0.up.y + (f1.up.y - f0.up.y) * bestT;
      const uz = f0.up.z + (f1.up.z - f0.up.z) * bestT;

      const relX = m.x - bestCx;
      const relY = m.y - bestCy;
      const relZ = m.z - bestCz;
      const lat = relX * rx + relY * ry + relZ * rz;
      const vert = relX * ux + relY * uy + relZ * uz;

      // Only engage guardrails if marble is genuinely inside the track's vertical corridor
      if (vert > -0.22 && vert < track.guardHeight + 0.16) {
        // Don't block marbles entering/exiting very start or end of open tracks
        const nearStart = track.openStart && bestSeg === 0 && bestT < 0.25;
        const nearEnd = track.openEnd && bestSeg === n - 2 && bestT > 0.75;
        if (!nearStart && !nearEnd) {
          const maxLat = track.guardOffset - R; // e.g. 0.048 allowance before touching glass
          const maxBand = maxLat + 0.42;        // Robust capture even on energetic marble-marble impacts
          if (track.guardLeft && lat < -maxLat && lat > -maxBand) {
            this.resolveContact(m, rx, ry, rz, -maxLat - lat, 0, 0, 0, 0.20, 0.05, 'glass');
          }
          if (track.guardRight && lat > maxLat && lat < maxBand) {
            this.resolveContact(m, -rx, -ry, -rz, lat - maxLat, 0, 0, 0, 0.20, 0.05, 'glass');
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. ARCHIMEDES GLASS-CYLINDER HELICAL SCREW ELEVATOR
  // ---------------------------------------------------------------------------
  collideScrew(m, t) {
    const dx = m.x - SCREW.x;
    const dz = m.z - SCREW.z;
    const rSq = dx * dx + dz * dz;
    if (rSq > 1.25 * 1.25 || m.y < 0.25 || m.y > 10.45) return;

    const r = Math.sqrt(rSq);
    const invR = r > 1e-6 ? 1 / r : 1;
    const radX = r > 1e-6 ? dx * invR : 1;
    const radZ = r > 1e-6 ? dz * invR : 0;

    // A. Central machined brass shaft
    const coreMinR = SCREW.coreRadius + R;
    if (r < coreMinR) {
      this.resolveContact(m, radX, 0, radZ, coreMinR - r, 0, 0, 0, 0.15, 0.05, 'brass');
    }

    // B. Sloped bottom intake floor (nudges arriving marbles gently inward against the screw shaft)
    if (r < SCREW.glassOuterRadius && m.y < SCREW.intakeFloorY + R + 0.15) {
      // Gently sloped downward toward -X (the core)
      const floorY = SCREW.intakeFloorY + Math.max(0, dx - 0.56) * 0.16;
      const pen = floorY + R - m.y;
      if (pen > 0) {
        const nx = -0.158, ny = 0.987, nz = 0;
        this.resolveContact(m, nx, ny, nz, pen, 0, 0, 0, 0.12, 0.05, 'brass');
      }
    }

    // C. Outer transparent borosilicate glass cylinder (with intake & top discharge cutouts)
    const inIntakeCutout = m.y < 1.32 && dx > 0.20 && Math.abs(dz) < 0.36;
    const inDischargeCutout = m.y > 9.36 && dx > 0.16 && Math.abs(dz) < 0.40;
    const glassMaxR = SCREW.glassInnerRadius - R;
    if (!inIntakeCutout && !inDischargeCutout && r > glassMaxR && r < SCREW.glassOuterRadius + R) {
      this.resolveContact(m, -radX, 0, -radZ, r - glassMaxR, 0, 0, 0, 0.15, 0.04, 'glass');
    }

    // D. Twin vertical brass guide rods along the +X rising channel
    const rodX = SCREW.guideRodX;
    this.collideCapsule(
      m,
      rodX, SCREW.guideRodYMin, SCREW.z - SCREW.guideRodZOffset,
      rodX, SCREW.guideRodYMax, SCREW.z - SCREW.guideRodZOffset,
      SCREW.guideRodRadius, 0, 0, 0, 0.12, 0.04, 'brass'
    );
    this.collideCapsule(
      m,
      rodX, SCREW.guideRodYMin, SCREW.z + SCREW.guideRodZOffset,
      rodX, SCREW.guideRodYMax, SCREW.z + SCREW.guideRodZOffset,
      SCREW.guideRodRadius, 0, 0, 0, 0.12, 0.04, 'brass'
    );

    // Subtle intake-throat centering cheeks below the vertical guide rods (y in [0.65, 1.30])
    if (m.y >= 0.60 && m.y < 1.32 && dx > 0.25 && dx < 1.05) {
      const maxDz = 0.065;
      if (dz < -maxDz && dz > -0.35) {
        this.resolveContact(m, 0, 0, 1, -maxDz - dz, 0, 0, 0, 0.12, 0.04, 'brass');
      } else if (dz > maxDz && dz < 0.35) {
        this.resolveContact(m, 0, 0, -1, dz - maxDz, 0, 0, 0, 0.12, 0.04, 'brass');
      }
    }

    // E. Double-start rotating helical brass auger blade
    if (r < SCREW.bladeRadius + R * 0.65 && m.y >= SCREW.yBottom && m.y <= SCREW.ejectYTop) {
      const phi = Math.atan2(dz, dx);
      const flightSpacing = SCREW.pitch / SCREW.starts; // 1.02
      const liftVelY = (SCREW.pitch * SCREW.omega) / (2 * Math.PI);
      // Continuous phase of blade height at this azimuth:
      // y_blade(k) = yBottom + flightSpacing * (k + (phi + omega * t) / (2*pi / starts))
      const phaseOffset = ((phi + SCREW.omega * t) / (2 * Math.PI)) * SCREW.pitch;
      const relH = m.y - SCREW.yBottom - phaseOffset;
      const kFloor = Math.floor(relH / flightSpacing);

      // Check blade flight immediately below (kFloor) and just above (kFloor + 1)
      const halfThick = SCREW.bladeThickness * 0.5;
      for (let dk = 0; dk <= 1; dk++) {
        const yBlade = SCREW.yBottom + phaseOffset + (kFloor + dk) * flightSpacing;
        if (yBlade < SCREW.yBottom - 0.1 || yBlade > SCREW.ejectYTop) continue;
        const dy = m.y - yBlade;
        const clearH = R + halfThick;

        if (dy > -0.08 && dy < clearH) {
          // Marble rests on TOP of this rising helical flight!
          m.inElevator = true;
          // True upward normal tilted slightly outward toward the twin vertical guide rods
          // so the marble stays cleanly cradled inside the +X vertical channel as it ascends.
          const nx = 0.14 * radX;
          const ny = 0.99;
          const nz = 0.14 * radZ;
          // Gentle centering velocity toward z = SCREW.z when rising along the +X channel
          const centerVz = dx > 0.25 ? -dz * 3.5 : 0;
          this.resolveContact(
            m,
            nx, ny, nz,
            clearH - dy,
            0, liftVelY, centerVz,
            0.05, 0.08, 'brass'
          );
          // Clamp downward velocity below lift speed while seated on rising flight
          if (m.vy < liftVelY * 0.85) {
            m.vy = liftVelY;
          }
          // Keep marble seated smoothly against the twin guide rods in +X channel
          if (dx > 0.20 && m.y > 1.15 && m.y < SCREW.ejectYStart) {
            m.vz *= 0.86;
          }
        } else if (dy < -0.08 && dy > -clearH && m.y < 1.35) {
          // Underside of blade right at the intake: gently hold incoming marble back until flight passes
          this.resolveContact(m, 0.65, -0.76, 0, clearH + dy, 0, liftVelY, 0, 0.10, 0.04, 'brass');
        }
      }
    }

    // F. Top Stationary Brass Discharge Ejector Collar (launches marble smoothly onto Upper Bridge)
    if (m.y > SCREW.ejectYStart && r < 0.95) {
      m.inElevator = true;
      const ejectProgress = Math.min(1, (m.y - SCREW.ejectYStart) / 0.35);
      // Sloped ejector collar pushing toward +X onto upper_bridge (-3.26, 9.64, -1.60)
      const targetX = SCREW.x + 0.56 + ejectProgress * 0.42;
      if (m.x < targetX) {
        this.resolveContact(m, 0.84, 0.54, 0, (targetX - m.x) * 0.7, 1.35, 0.15, -dz * 4.0, 0.08, 0.05, 'brass');
      }
      // Keep aligned in Z as it exits into upper_bridge
      if (Math.abs(dz) > 0.05) {
        const sgn = dz > 0 ? -1 : 1;
        this.resolveContact(m, 0, 0, sgn, Math.abs(dz) - 0.05, 0, 0, 0, 0.12, 0.04, 'glass');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. UPPER GEARED OSCILLATING DIVERTER CHAMBER
  // ---------------------------------------------------------------------------
  collideDiverter(m, t) {
    if (m.x < DIVERTER.xStart - 0.05 || m.x > DIVERTER.xEnd + 0.02) return;
    if (m.y < DIVERTER.yEnd - 0.55 || m.y > DIVERTER.yStart + 0.65) return;
    const dz = m.z - DIVERTER.zCenter;
    if (Math.abs(dz) > 0.85) return;

    const spanX = DIVERTER.xEnd - DIVERTER.xStart;
    const u = Math.max(0, Math.min(1, (m.x - DIVERTER.xStart) / spanX));

    // A. Sloped brass chamber floor (strictly within [xStart, xEnd], zero flat overhang!)
    const floorCenterY = DIVERTER.yStart + (DIVERTER.yEnd - DIVERTER.yStart) * u;
    const slope = (DIVERTER.yEnd - DIVERTER.yStart) / spanX; // negative
    const invLen = 1 / Math.sqrt(1 + slope * slope);
    const fnx = -slope * invLen; // positive (+X)
    const fny = 1 * invLen;
    if (m.y < floorCenterY) {
      this.resolveContact(m, fnx, fny, 0, (floorCenterY - m.y) * fny, 0, 0, 0, 0.14, 0.08, 'brass');
    }
    // Clear glass top cover over diverter chamber prevents bounces over walls during vane flips
    if (m.y > floorCenterY + 0.32) {
      this.resolveContact(m, -fnx, -fny, 0, (m.y - (floorCenterY + 0.32)) * fny, 0, 0, 0, 0.12, 0.04, 'glass');
    }

    // B. Downstream brass splitter apex nose (x >= pivotX)
    if (m.x >= DIVERTER.pivotX - 0.04 && m.x <= DIVERTER.xEnd) {
      this.collideCapsule(
        m,
        DIVERTER.pivotX, floorCenterY, DIVERTER.pivotZ,
        DIVERTER.xEnd, DIVERTER.yEnd, DIVERTER.pivotZ,
        0.036, 0, 0, 0, 0.22, 0.05, 'brass'
      );
    }

    // C. Pivoting brass diverter vane (resolved BEFORE outer walls so walls always contain!)
    const ang = DIVERTER.angleAt(t);
    const angVel = DIVERTER.angularVelocityAt(t);
    const tipX = DIVERTER.pivotX - Math.cos(ang) * DIVERTER.vaneLength;
    const tipZ = DIVERTER.pivotZ + Math.sin(ang) * DIVERTER.vaneLength;
    const tipY = DIVERTER.yStart + (DIVERTER.yEnd - DIVERTER.yStart) * ((tipX - DIVERTER.xStart) / spanX);
    const pivY = DIVERTER.yStart + (DIVERTER.yEnd - DIVERTER.yStart) * ((DIVERTER.pivotX - DIVERTER.xStart) / spanX);

    closestPointOnSegment(m.x, m.y, m.z, DIVERTER.pivotX, pivY, DIVERTER.pivotZ, tipX, tipY, tipZ, _segOut);
    const vx = m.x - _segOut.x;
    const vy = m.y - _segOut.y;
    const vz = m.z - _segOut.z;
    const sumR = R + DIVERTER.vaneThickness;
    const dSq = vx * vx + vy * vy + vz * vz;
    if (dSq < sumR * sumR && dSq > 1e-12) {
      const d = Math.sqrt(dSq);
      const lever = _segOut.t * DIVERTER.vaneLength;
      const svx = Math.sin(ang) * lever * angVel;
      const svz = Math.cos(ang) * lever * angVel;
      this.resolveContact(m, vx / d, vy / d, vz / d, sumR - d, svx, 0, svz, 0.24, 0.05, 'brass');
    }

    // D. Flaring glass outer side walls (recompute dz after vane push so walls ALWAYS hold marble in!)
    if (m.x <= DIVERTER.xEnd - 0.02) {
      const dzNow = m.z - DIVERTER.zCenter;
      const halfW = DIVERTER.halfWidthStart + (DIVERTER.halfWidthEnd - DIVERTER.halfWidthStart) * u;
      const wallSlope = (DIVERTER.halfWidthEnd - DIVERTER.halfWidthStart) / spanX;
      const wInv = 1 / Math.sqrt(1 + wallSlope * wallSlope);
      const maxDz = halfW - R;
      if (dzNow < -maxDz) {
        this.resolveContact(m, wallSlope * wInv, 0, 1 * wInv, (-maxDz - dzNow) * wInv, 0, 0, 0, 0.20, 0.05, 'glass');
      } else if (dzNow > maxDz) {
        this.resolveContact(m, wallSlope * wInv, 0, -1 * wInv, (dzNow - maxDz) * wInv, 0, 0, 0, 0.20, 0.05, 'glass');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. CRYSTAL GLASS VORTEX FUNNEL + CATCH CUP
  // ---------------------------------------------------------------------------
  collideVortex(m) {
    const dx = m.x - VORTEX.x;
    const dz = m.z - VORTEX.z;
    const rhoSq = dx * dx + dz * dz;
    if (rhoSq > (VORTEX.rimRadius + 0.45) ** 2) return;
    if (m.y < VORTEX.catchCup.y - 0.5 || m.y > VORTEX.collarTopY + 0.5) return;

    const rho = Math.sqrt(rhoSq);
    const invRho = rho > 1e-6 ? 1 / rho : 1;
    const radX = rho > 1e-6 ? dx * invRho : 1;
    const radZ = rho > 1e-6 ? dz * invRho : 0;

    // A. Sculpted hyperbolic glass vortex surface (y >= yHole - 0.2)
    if (m.y > VORTEX.yHole - 0.22 && rho >= VORTEX.holeRadius - 0.04 && rho <= VORTEX.rimRadius + 0.12) {
      const ySurf = VORTEX.surfaceY(rho);
      const slope = VORTEX.surfaceSlope(rho); // dy/drho > 0
      const invN = 1 / Math.sqrt(1 + slope * slope);
      // Inward & upward unit surface normal
      const nx = -slope * radX * invN;
      const ny = invN;
      const nz = -slope * radZ * invN;

      // Signed perpendicular distance from surface to marble center
      const signedDist = (m.y - ySurf) * invN;
      if (signedDist < R && signedDist > -0.35) {
        // Low rolling friction on smooth crystal glass so marbles orbit gracefully 3-5 turns!
        this.resolveContact(m, nx, ny, nz, R - signedDist, 0, 0, 0, 0.16, 0.055, 'glass');
        // Subtle tangential rolling energy decay ensures graceful spiral-in without infinite orbits
        const tangX = -radZ;
        const tangZ = radX;
        const vTang = m.vx * tangX + m.vz * tangZ;
        const decay = 0.00055 * vTang;
        m.vx -= tangX * decay;
        m.vz -= tangZ * decay;
      }
    }

    // B. Outer transparent glass retaining rim collar (keeps fast marbles inside the bowl)
    if (m.y > VORTEX.yHole + 1.15 && m.y < VORTEX.collarTopY + 0.25 && rho > VORTEX.rimRadius - R) {
      const phi = Math.atan2(dz, dx);
      const inEntrySlot =
        m.y > VORTEX.entrySlotYMin &&
        phi >= VORTEX.entrySlotAngleMin &&
        phi <= VORTEX.entrySlotAngleMax;
      if (!inEntrySlot && rho < VORTEX.rimRadius + 0.35) {
        this.resolveContact(m, -radX, 0, -radZ, rho - (VORTEX.rimRadius - R), 0, 0, 0, 0.22, 0.04, 'glass');
      }
    }

    // C. Sculpted Brass Catch Cup directly beneath the vortex exit hole
    const cup = VORTEX.catchCup;
    if (m.y < VORTEX.yHole + 0.15 && rho < cup.radius + 0.30) {
      // Sloped & gently trough-curved cup floor tilted cleanly toward routeA_return
      const alongExit = dx * cup.exitDirX + dz * cup.exitDirZ;
      const perpExit = -dx * cup.exitDirZ + dz * cup.exitDirX;
      const floorY = cup.y - alongExit * 0.34 + (perpExit * perpExit) * 0.45;
      if (m.y < floorY) {
        // Compute analytic normal of tilted trough floor
        const gx = -cup.exitDirX * 0.34 + 0.90 * perpExit * (-cup.exitDirZ);
        const gz = -cup.exitDirZ * 0.34 + 0.90 * perpExit * (cup.exitDirX);
        const invG = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
        this.resolveContact(m, -gx * invG, invG, -gz * invG, (floorY - m.y) * invG, 0, 0, 0, 0.10, 0.08, 'brass');
        // Gently absorb excess lateral swirl from vortex plunge so marble exits cleanly onto routeA_return
        const vPerp = -m.vx * cup.exitDirZ + m.vz * cup.exitDirX;
        m.vx += cup.exitDirZ * vPerp * 0.12;
        m.vz -= cup.exitDirX * vPerp * 0.12;
      }

      // Rounded brass catch-cup rim wall on rear/sides EXCEPT smooth exit opening toward routeA_return
      const exitDot = radX * cup.exitDirX + radZ * cup.exitDirZ;
      if (m.y < cup.y + cup.wallHeight && exitDot < 0.65 && rho > cup.radius - R) {
        this.resolveContact(m, -radX, 0, -radZ, rho - (cup.radius - R), 0, 0, 0, 0.14, 0.04, 'brass');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. GLASS-WALLED ROTATING OBSTACLE BOARD (Pachinko + 3 Geared Pinwheels)
  // ---------------------------------------------------------------------------
  collideObstacleBoard(m, t) {
    const B = OBSTACLE_BOARD;
    const rx = m.x - B.origin.x;
    const ry = m.y - B.origin.y;
    const rz = m.z - B.origin.z;

    const u = rx * B.uHat.x + ry * B.uHat.y + rz * B.uHat.z;
    const v = rx * B.vHat.x + ry * B.vHat.y + rz * B.vHat.z;
    const w = rx * B.wHat.x + ry * B.wHat.y + rz * B.wHat.z;

    const halfW = B.width * 0.5;
    if (u < -halfW - 0.35 || u > halfW + 0.35 || v < -0.10 || v > B.length + 0.02 || w < -0.45 || w > 0.90) {
      return;
    }

    // A. Inclined brass deck floor (marble center rides on w = 0)
    if (w < 0) {
      this.resolveContact(m, B.wHat.x, B.wHat.y, B.wHat.z, -w, 0, 0, 0, 0.24, 0.10, 'brass');
    }

    // B. Clear glass top cover ceiling + upper backstop wall (prevents bounces over top/sides)
    if (w > 0.34 && v > 0.10 && v < B.length - 0.08) {
      this.resolveContact(m, -B.wHat.x, -B.wHat.y, -B.wHat.z, w - 0.34, 0, 0, 0, 0.15, 0.04, 'glass');
    }
    if (v < R && v > -0.25 && Math.abs(u) > 0.30) {
      this.resolveContact(m, B.vHat.x, B.vHat.y, B.vHat.z, R - v, 0, 0, 0, 0.22, 0.05, 'glass');
    }

    // C. Side glass walls & lower V-funnel brass cheeks (strictly within v <= B.length)
    if (v >= 0 && v <= B.length) {
      let wallHalfW = halfW;
      let wallNxU = 1, wallNxV = 0;
      if (v > B.funnelVStart) {
        const fProg = Math.min(1, (v - B.funnelVStart) / (B.length - B.funnelVStart));
        wallHalfW = halfW + (B.exitHalfWidth - halfW) * fProg;
        const du = halfW - B.exitHalfWidth;
        const dv = B.length - B.funnelVStart;
        const inv = 1 / Math.sqrt(du * du + dv * dv);
        // True inward normal to narrowing V-funnel walls: (+dv, -du) on left, (-dv, -du) on right
        wallNxU = dv * inv;
        wallNxV = -du * inv;
      }
      const maxU = wallHalfW - R / wallNxU;
      if (u < -maxU) {
        const nx = B.uHat.x * wallNxU + B.vHat.x * wallNxV;
        const ny = B.uHat.y * wallNxU + B.vHat.y * wallNxV;
        const nz = B.uHat.z * wallNxU + B.vHat.z * wallNxV;
        this.resolveContact(m, nx, ny, nz, (-maxU - u) * wallNxU, 0, 0, 0, 0.22, 0.04, 'glass');
      } else if (u > maxU) {
        const nx = -B.uHat.x * wallNxU + B.vHat.x * wallNxV;
        const ny = -B.uHat.y * wallNxU + B.vHat.y * wallNxV;
        const nz = -B.uHat.z * wallNxU + B.vHat.z * wallNxV;
        this.resolveContact(m, nx, ny, nz, (u - maxU) * wallNxU, 0, 0, 0, 0.22, 0.04, 'glass');
      }
    }

    // D. 4 Stationary polished chrome deflector pegs
    if (w > -0.25 && w < 0.45) {
      for (let i = 0; i < B.pegs.length; i++) {
        const peg = B.pegs[i];
        let du = u - peg.u;
        const dv = v - peg.v;
        const sumR = R + peg.radius;
        const dSq = du * du + dv * dv;
        if (dSq < sumR * sumR && dSq > 1e-10) {
          // Break unstable exact-pole balance when marble lands directly upslope of a peg
          if (dv < 0 && Math.abs(du) < 0.065) {
            du += du >= 0 ? 0.075 : -0.075;
          }
          const d = Math.sqrt(du * du + dv * dv);
          const nu = du / d;
          const nv = dv / d;
          const nx = B.uHat.x * nu + B.vHat.x * nv;
          const ny = B.uHat.y * nu + B.vHat.y * nv;
          const nz = B.uHat.z * nu + B.vHat.z * nv;
          this.resolveContact(m, nx, ny, nz, Math.max(0, sumR - Math.sqrt(dSq)), 0, 0, 0, 0.42, 0.05, 'steel');
        }
      }

      // E. 3 Geared Rotating Brass Pinwheel Obstacles
      for (let i = 0; i < B.spinners.length; i++) {
        const sp = B.spinners[i];
        const du = u - sp.u;
        const dv = v - sp.v;
        const maxReach = sp.bladeLength + sp.bladeRadius + R;
        if (du * du + dv * dv > maxReach * maxReach) continue;

        // Hub cylinder
        const hubSumR = R + sp.hubRadius;
        const hubDSq = du * du + dv * dv;
        if (hubDSq < hubSumR * hubSumR && hubDSq > 1e-10) {
          const d = Math.sqrt(hubDSq);
          const nu = du / d, nv = dv / d;
          this.resolveContact(
            m,
            B.uHat.x * nu + B.vHat.x * nv,
            B.uHat.y * nu + B.vHat.y * nv,
            B.uHat.z * nu + B.vHat.z * nv,
            hubSumR - d, 0, 0, 0, 0.35, 0.08, 'brass'
          );
        }

        // Rotating paddle blades
        const baseAngle = sp.phase + sp.omega * t;
        const bladeStep = (Math.PI * 2) / sp.blades;
        const bladeSumR = R + sp.bladeRadius;
        const bladeSumRSq = bladeSumR * bladeSumR;

        for (let b = 0; b < sp.blades; b++) {
          const ang = baseAngle + b * bladeStep;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          // Closest point along 2D blade segment [0, bladeLength] in (u, v)
          const proj = Math.max(0, Math.min(sp.bladeLength, du * ca + dv * sa));
          const cu = du - proj * ca;
          const cv = dv - proj * sa;
          const dSq = cu * cu + cv * cv;
          if (dSq < bladeSumRSq && dSq > 1e-10) {
            const d = Math.sqrt(dSq);
            const nu = cu / d, nv = cv / d;
            const nx = B.uHat.x * nu + B.vHat.x * nv;
            const ny = B.uHat.y * nu + B.vHat.y * nv;
            const nz = B.uHat.z * nu + B.vHat.z * nv;

            // Exact tangential velocity of rotating blade at radius proj:
            // d/dt (proj * (cos ang, sin ang)) = omega * proj * (-sin ang, cos ang)
            const svu = -sa * proj * sp.omega;
            const svv = ca * proj * sp.omega;
            const svx = B.uHat.x * svu + B.vHat.x * svv;
            const svy = B.uHat.y * svu + B.vHat.y * svv;
            const svz = B.uHat.z * svu + B.vHat.z * svv;

            this.resolveContact(m, nx, ny, nz, bladeSumR - d, svx, svy, svz, 0.45, 0.08, 'brass');
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 6. OVERHEAD ROTATING BRASS PADDLE GATE (Cascading Ramp Tier 2)
  // ---------------------------------------------------------------------------
  collideRampGate(m, t) {
    const G = RAMP_GATE;
    if (Math.abs(m.z - G.z) > 0.40) return;
    const dx = m.x - G.x;
    const dy = m.y - G.y;
    const maxR = G.bladeLength + G.bladeRadius + R;
    if (dx * dx + dy * dy > maxR * maxR) return;

    const baseAngle = G.omega * t;
    const step = (Math.PI * 2) / G.blades;
    const sumR = R + G.bladeRadius;
    const sumRSq = sumR * sumR;

    for (let b = 0; b < G.blades; b++) {
      const ang = baseAngle + b * step;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const proj = Math.max(0.08, Math.min(G.bladeLength, dx * ca + dy * sa));
      const cx = dx - proj * ca;
      const cy = dy - proj * sa;
      const dSq = cx * cx + cy * cy;
      if (dSq < sumRSq && dSq > 1e-10) {
        const d = Math.sqrt(dSq);
        // Tangential blade velocity in XY plane
        const svx = -sa * proj * G.omega;
        const svy = ca * proj * G.omega;
        this.resolveContact(m, cx / d, cy / d, 0, sumR - d, svx, svy, 0, 0.30, 0.06, 'brass');
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. GEARED ROTARY FERRIS LIFT WHEEL (Mechanical Elevator #2)
  // ---------------------------------------------------------------------------
  collideFerrisWheel(m, t) {
    const W = FERRIS_WHEEL;
    const dx = m.x - W.x;
    if (Math.abs(dx) > W.halfWidth + R + 0.35) return;

    const dy = m.y - W.y;
    const dz = m.z - W.z;
    const rhoSq = dy * dy + dz * dz;
    if (rhoSq > (W.shieldRadius + R + 0.35) ** 2) return;

    const rho = Math.sqrt(rhoSq);
    const invRho = rho > 1e-6 ? 1 / rho : 1;
    const rY = rho > 1e-6 ? dy * invRho : -1;
    const rZ = rho > 1e-6 ? dz * invRho : 0;
    const theta = Math.atan2(dy, dz); // -pi/2 bottom, 0 front (+Z), +pi/2 top, +pi back (-Z)

    const inWheelDepth = Math.abs(dx) < W.halfWidth + 0.08;

    // A. Side brass cheek walls (keep marble centered at x = W.x while inside wheel)
    // Open intake window on the +X cheek at bottom (-125° to -55°) for routeB_zigzag entry!
    if (rho > 0.78 && rho < W.shieldRadius + 0.15) {
      const inIntakeWindow = theta > -Math.PI * 0.72 && theta < -Math.PI * 0.28 && rho > 0.95;
      const inUnloadWindow = theta > Math.PI * 0.56 && theta < Math.PI * 0.98;
      const maxDx = W.halfWidth - R;

      // Solid -X cheek wall
      if (dx < -maxDx && dx > -W.halfWidth - 0.25) {
        this.resolveContact(m, 1, 0, 0, -maxDx - dx, 0, 0, 0, 0.12, 0.05, 'brass');
      }
      // +X cheek wall (solid everywhere except bottom intake & rear unload transition)
      if (!inIntakeWindow && !inUnloadWindow && dx > maxDx && dx < W.halfWidth + 0.25) {
        this.resolveContact(m, -1, 0, 0, dx - maxDx, 0, 0, 0, 0.12, 0.05, 'brass');
      }
    }

    if (!inWheelDepth) return;

    // B. Outer transparent curved glass retention shield (bottom -> front +Z -> top!)
    if (theta >= W.shieldAngleMin && theta <= W.shieldAngleMax) {
      const maxRho = W.shieldRadius - R;
      if (rho > maxRho && rho < W.shieldRadius + 0.30) {
        this.resolveContact(m, 0, -rY, -rZ, rho - maxRho, 0, 0, 0, 0.12, 0.04, 'glass');
      }
    }

    // C. Inner drum collar so marbles never drop inward into the spokes
    const innerDrumR = 0.88 + R;
    if (rho < innerDrumR && rho > 0.50) {
      this.resolveContact(m, 0, rY, rZ, innerDrumR - rho, 0, 0, 0, 0.12, 0.05, 'brass');
    }

    // D. 6 Rotating Forked Copper Scoop Cradles
    // Each scoop sits at angle theta_k(t) = W.omega * t + k * (2*pi / 6)
    const scoopStep = (Math.PI * 2) / W.scoopCount;
    const baseAngle = W.omega * t;
    const paddleRadius = 0.048;
    const sumR = R + paddleRadius;
    const sumRSq = sumR * sumR;

    for (let k = 0; k < W.scoopCount; k++) {
      const sk = baseAngle + k * scoopStep;
      const cs = Math.cos(sk);
      const ss = Math.sin(sk);
      // Scoop blade runs radially from r=0.92 to r=1.48, slightly cupped forward (+8 deg)
      // so marbles rest snugly in the pocket while rising and tip smoothly out past theta = +98 deg!
      const p1z = W.z + cs * 0.90;
      const p1y = W.y + ss * 0.90;
      const tipAng = sk + 0.16;
      const p2z = W.z + Math.cos(tipAng) * 1.48;
      const p2y = W.y + Math.sin(tipAng) * 1.48;

      closestPointOnSegment(W.x, m.y, m.z, W.x, p1y, p1z, W.x, p2y, p2z, _segOut);
      const cy = m.y - _segOut.y;
      const cz = m.z - _segOut.z;
      const dSq = cy * cy + cz * cz;
      if (dSq < sumRSq && dSq > 1e-10) {
        const d = Math.sqrt(dSq);
        const ny = cy / d;
        const nz = cz / d;
        // Exact tangential velocity of rotating scoop at contact point:
        // d/dt (r cos θ, r sin θ) = ω (-r sin θ, r cos θ) -> (vz, vy) = (-ω * (y-Wy), +ω * (z-Wz))
        const locY = _segOut.y - W.y;
        const locZ = _segOut.z - W.z;
        const svy = W.omega * locZ;
        const svz = -W.omega * locY;

        if (theta > -Math.PI * 0.65 && theta < Math.PI * 0.68) {
          m.inElevator = true;
        }
        this.resolveContact(m, 0, ny, nz, sumR - d, 0, svy, svz, 0.08, 0.12, 'brass');
      }
    }

    // E. Top-Rear Stationary Discharge Guide Lip (tips marbles cleanly onto routeB_return!)
    if (theta > Math.PI * 0.50 && theta < Math.PI * 0.85 && rho > 0.95 && rho < 1.55) {
      m.inElevator = true;
      // Gently encourage marble backward (-Z) onto routeB_return starting at (-3.85, 3.74, +0.90)
      if (m.vz > -1.35) {
        m.vz -= 4.5 * FIXED_SUB_DT;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 8. BASE PLINTH FLOOR (Safety catch plane)
  // ---------------------------------------------------------------------------
  collideFloor(m) {
    if (m.y < R) {
      this.resolveContact(m, 0, 1, 0, R - m.y, 0, 0, 0, 0.35, 0.25, 'brass');
    }
  }

  // ---------------------------------------------------------------------------
  // 9. MARBLE-TO-MARBLE COLLISIONS (True elastic clacking + rolling spin transfer)
  // ---------------------------------------------------------------------------
  collideMarbles() {
    const marbles = this.marbles;
    const count = marbles.length;
    const minDist = 2 * R;
    const minDistSq = minDist * minDist;

    for (let i = 0; i < count; i++) {
      const a = marbles[i];
      for (let j = i + 1; j < count; j++) {
        const b = marbles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq >= minDistSq || dSq < 1e-12) continue;

        const d = Math.sqrt(dSq);
        const invD = 1 / d;
        const nx = dx * invD;
        const ny = dy * invD;
        const nz = dz * invD;
        const pen = minDist - d;

        // Symmetric positional separation
        const halfCorr = pen * 0.48;
        a.x -= nx * halfCorr;
        a.y -= ny * halfCorr;
        a.z -= nz * halfCorr;
        b.x += nx * halfCorr;
        b.y += ny * halfCorr;
        b.z += nz * halfCorr;

        // Relative velocity at contact point (including spin!)
        const rvx = (b.vx + (b.wy * (-R * nz) - b.wz * (-R * ny))) - (a.vx + (a.wy * (R * nz) - a.wz * (R * ny)));
        const rvy = (b.vy + (b.wz * (-R * nx) - b.wx * (-R * nz))) - (a.vy + (a.wz * (R * nx) - a.wx * (R * nz)));
        const rvz = (b.vz + (b.wx * (-R * ny) - b.wy * (-R * nx))) - (a.vz + (a.wx * (R * ny) - a.wy * (R * nx)));

        const vn = rvx * nx + rvy * ny + rvz * nz;
        if (vn >= 0) continue;

        const e = -vn > 0.35 ? 0.68 : 0.0;
        // Two equal unit-mass spheres -> effective normal mass is 0.5
        const jn = -0.5 * (1 + e) * vn;
        a.vx -= jn * nx;
        a.vy -= jn * ny;
        a.vz -= jn * nz;
        b.vx += jn * nx;
        b.vy += jn * ny;
        b.vz += jn * nz;

        if (this.onImpact && -vn > 0.9) {
          this.onImpact(Math.min(1, (-vn - 0.6) / 6.0), 'marble');
        }

        // Tangential friction impulse between marbles
        const tvx = rvx - vn * nx;
        const tvy = rvy - vn * ny;
        const tvz = rvz - vn * nz;
        const vt = Math.sqrt(tvx * tvx + tvy * tvy + tvz * tvz);
        if (vt > 1e-5) {
          const jt = Math.min(vt / 7, 0.14 * jn);
          const invVt = jt / vt;
          const jtx = tvx * invVt;
          const jty = tvy * invVt;
          const jtz = tvz * invVt;
          a.vx += jtx;
          a.vy += jty;
          a.vz += jtz;
          b.vx -= jtx;
          b.vy -= jty;
          b.vz -= jtz;

          // Spin impulse
          const rAx = R * nx, rAy = R * ny, rAz = R * nz;
          a.wx += (rAy * jtz - rAz * jty) * INV_INERTIA_FACTOR;
          a.wy += (rAz * jtx - rAx * jtz) * INV_INERTIA_FACTOR;
          a.wz += (rAx * jty - rAy * jtx) * INV_INERTIA_FACTOR;
          b.wx += (rAy * jtz - rAz * jty) * INV_INERTIA_FACTOR;
          b.wy += (rAz * jtx - rAx * jtz) * INV_INERTIA_FACTOR;
          b.wz += (rAx * jty - rAy * jtx) * INV_INERTIA_FACTOR;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 10. CIRCULATION TELEMETRY & ZERO-STUCK SAFETY WATCHDOG
  // ---------------------------------------------------------------------------
  updateCirculationAndWatchdog(m, dt) {
    // Track complete bottom->top->bottom cycles
    if (m.y > 8.9) {
      if (m.hasVisitedBottom) {
        m.cycles++;
        this.totalCycles++;
        m.hasVisitedBottom = false;
      }
      m.hasVisitedTop = true;
    } else if (m.y < 1.35) {
      m.hasVisitedBottom = true;
    }

    // Check if marble somehow escaped the machine bounding volume (e.g. extreme user gravity)
    const outOfBounds =
      m.y < 0.36 || m.y > 11.2 || m.x < -5.8 || m.x > 6.2 || m.z < -4.2 || m.z > 4.6;

    if (outOfBounds) {
      this.watchdogInterventions++;
      // Smoothly return marble into the main collector feed stream
      const slot = SPAWN_SLOTS[0];
      m.x = slot.x;
      m.y = slot.y + 0.12;
      m.z = slot.z;
      m.vx = slot.vx;
      m.vy = slot.vy;
      m.vz = slot.vz;
      m.wx = m.wy = m.wz = 0;
      m.stuckTimer = 0;
      return;
    }

    // Track meaningful displacement for stuck-marble failsafe
    const mdx = m.x - m.lastMoveX;
    const mdy = m.y - m.lastMoveY;
    const mdz = m.z - m.lastMoveZ;
    if (mdx * mdx + mdy * mdy + mdz * mdz > 0.14 * 0.14) {
      m.lastMoveX = m.x;
      m.lastMoveY = m.y;
      m.lastMoveZ = m.z;
      m.stuckTimer = 0;
    } else {
      // Allow brief natural queueing right in front of the Screw or Ferris intake
      const nearScrewQueue = m.y < 1.45 && Math.abs(m.z - SCREW.z) < 0.55 && m.x > -3.7 && m.x < -0.5;
      const nearFerrisQueue = m.y < 1.95 && Math.abs(m.z - FERRIS_WHEEL.z) < 0.65 && m.x > -4.2 && m.x < -2.1;
      const timeout = nearScrewQueue || nearFerrisQueue ? 6.5 : 2.8;
      m.stuckTimer += dt;
      if (m.stuckTimer > timeout) {
        this.watchdogInterventions++;
        // If near an intake queue, apply a clean micro-nudge toward the intake; otherwise return to upper bridge
        if (nearScrewQueue) {
          m.vx -= 1.4;
          m.vy += 0.35;
        } else if (nearFerrisQueue) {
          m.vx -= 1.2;
          m.vy += 0.35;
        } else {
          // Gently return to upper crown bridge
          m.x = -3.05;
          m.y = 9.65;
          m.z = -1.60;
          m.vx = 1.1;
          m.vy = -0.2;
          m.vz = 0;
        }
        m.stuckTimer = 0;
      }
    }
  }
}
