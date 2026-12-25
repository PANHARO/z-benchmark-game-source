// Single source of truth for the Chronos IV 3D Marble Machine geometry,
// track splines, elevators, vortex funnel, obstacle board, and meshing gear trains.
// Both the 480Hz physics engine and the procedural Three.js scene builder consume this file.

import { sampleCatmullRom, sub, cross, norm, len } from './vec3.js';

export const MARBLE_RADIUS = 0.23;
export const RAIL_GAUGE = 0.27;
export const RAIL_RADIUS = 0.044;
// Exact vertical offset of marble center above the plane passing through twin rail centers
export const MARBLE_RAIL_LIFT = Math.sqrt(
  (MARBLE_RADIUS + RAIL_RADIUS) ** 2 - (RAIL_GAUGE * 0.5) ** 2
);

// Helper to build a pre-sampled twin-rail spline descriptor with exact Frenet-up frames & AABB
function buildTrack(id, controlPoints, options = {}) {
  const {
    samplesPerSegment = 16,
    guardLeft = 'glass',   // 'glass' | 'wire' | false
    guardRight = 'glass',
    guardHeight = 0.34,
    guardOffset = MARBLE_RADIUS + 0.048,
    friction = 0.14,
    restitution = 0.22,
    isSpiral = false,
    rawPoints = null,
    openStart = false,
    openEnd = false,
    supports = [],
  } = options;

  const pts = rawPoints ? rawPoints : sampleCatmullRom(controlPoints, samplesPerSegment);
  const n = pts.length;
  const frames = [];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const tangent = norm(sub(next, prev));
    // Horizontal right binormal: tangent x +Y
    let right = cross(tangent, { x: 0, y: 1, z: 0 });
    if (len(right) < 1e-5) right = { x: 1, y: 0, z: 0 };
    else right = norm(right);
    const up = norm(cross(right, tangent));

    // Twin rail centers sit MARBLE_RAIL_LIFT below marble-center curve along -up
    const halfG = RAIL_GAUGE * 0.5;
    const leftRail = {
      x: p.x - up.x * MARBLE_RAIL_LIFT - right.x * halfG,
      y: p.y - up.y * MARBLE_RAIL_LIFT - right.y * halfG,
      z: p.z - up.z * MARBLE_RAIL_LIFT - right.z * halfG,
    };
    const rightRail = {
      x: p.x - up.x * MARBLE_RAIL_LIFT + right.x * halfG,
      y: p.y - up.y * MARBLE_RAIL_LIFT + right.y * halfG,
      z: p.z - up.z * MARBLE_RAIL_LIFT + right.z * halfG,
    };

    frames.push({ p, tangent, right, up, leftRail, rightRail });

    const pad = 0.55;
    if (p.x - pad < minX) minX = p.x - pad;
    if (p.y - pad < minY) minY = p.y - pad;
    if (p.z - pad < minZ) minZ = p.z - pad;
    if (p.x + pad > maxX) maxX = p.x + pad;
    if (p.y + pad > maxY) maxY = p.y + pad;
    if (p.z + pad > maxZ) maxZ = p.z + pad;
  }

  return {
    id,
    frames,
    aabb: { minX, minY, minZ, maxX, maxY, maxZ },
    guardLeft,
    guardRight,
    guardHeight,
    guardOffset,
    friction,
    restitution,
    isSpiral,
    openStart,
    openEnd,
    supports,
  };
}

// Build exact 2.25-turn descending helical brass spiral around (+3.40, -1.40)
function generateSpiralPoints() {
  const cx = 3.40;
  const cz = -1.40;
  const radius = 1.65;
  const startAngle = -Math.PI * 0.5; // (3.40, -3.05), tangent +X
  const endAngle = Math.PI * 4.0;    // 2.25 turns -> (5.05, -1.40), tangent +Z
  const yStart = 8.05;
  const yEnd = 4.72;
  const steps = 150;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const theta = startAngle + (endAngle - startAngle) * t;
    pts.push({
      x: cx + Math.cos(theta) * radius,
      y: yStart + (yEnd - yStart) * t,
      z: cz + Math.sin(theta) * radius,
    });
  }
  return pts;
}

// Exact Archimedes Glass-Cylinder Helical Screw Elevator parameters
export const SCREW = {
  x: -4.00,
  z: -1.60,
  coreRadius: 0.34,
  bladeRadius: 0.72,
  bladeThickness: 0.06,
  glassInnerRadius: 0.88,
  glassOuterRadius: 0.955,
  yBottom: 0.42,
  yTop: 10.15,
  starts: 2,          // Double-start helical brass auger
  pitch: 2.04,        // Vertical rise per full revolution (1.02 between adjacent flights)
  omega: 4.1,         // rad/s -> ~1.30 marbles/sec throughput
  guideRodX: -3.26,   // x = -4.00 + 0.74 (radial distance 0.778; clears blade 0.72, gap to core 0.394 < 0.46!)
  guideRodZOffset: 0.24,
  guideRodRadius: 0.044,
  guideRodYMin: 1.22,
  guideRodYMax: 9.62,
  intakeFloorY: 0.54, // Marble center rides at 0.77+
  ejectYStart: 9.54,
  ejectYTop: 9.98,
};

// Exact Crystal Glass Vortex Funnel parameters
export const VORTEX = {
  x: 3.20,
  z: 2.00,
  holeRadius: 0.44,
  rimRadius: 1.88,
  yHole: 2.62,
  height: 1.42,
  collarTopY: 4.62,
  // Entry slot on back-right where Track A2 glides in tangentially
  entrySlotAngleMin: -0.48,
  entrySlotAngleMax: 0.06,
  entrySlotYMin: 4.02,
  // Analytic surface height y(rho) of inner glass surface
  surfaceY(rho) {
    const u = Math.max(0, Math.min(1, (rho - this.holeRadius) / (this.rimRadius - this.holeRadius)));
    return this.yHole + this.height * (0.22 * u + 0.78 * (Math.log(1 + 9 * u) / Math.log(10)));
  },
  // Analytic derivative dy/drho for exact smooth contact normals
  surfaceSlope(rho) {
    const span = this.rimRadius - this.holeRadius;
    const u = Math.max(0.001, Math.min(1, (rho - this.holeRadius) / span));
    const du = 0.22 + (0.78 / Math.log(10)) * (9 / (1 + 9 * u));
    return (this.height / span) * du;
  },
  catchCup: {
    x: 3.20,
    y: 2.08,
    z: 2.00,
    radius: 0.58,
    wallHeight: 0.58,
    exitDirX: -0.66,
    exitDirZ: -0.75,
  },
};

// Exact Upper Geared Oscillating Diverter Chamber
export const DIVERTER = {
  xStart: -1.32,
  xEnd: -0.44,
  zCenter: -1.60,
  yStart: 9.04,       // Marble center height at xStart
  yEnd: 8.81,         // Marble center height at xEnd (slope ~14.6 deg)
  halfWidthStart: 0.33,
  halfWidthEnd: 0.68,
  pivotX: -0.58,
  pivotZ: -1.60,
  vaneLength: 0.54,
  vaneThickness: 0.042,
  maxAngle: 0.42,     // ~24 degrees
  omega: 0.85,        // Smooth oscillation angular frequency
  angleAt(t) {
    return this.maxAngle * Math.tanh(2.6 * Math.sin(this.omega * t));
  },
  angularVelocityAt(t) {
    const s = Math.sin(this.omega * t);
    const c = Math.cos(this.omega * t);
    const th = Math.tanh(2.6 * s);
    return this.maxAngle * 2.6 * this.omega * c * (1 - th * th);
  },
};

// Exact Glass-Walled Rotating Obstacle Board (Route B Hero Stage)
const boardTilt = (25 * Math.PI) / 180;
const cosB = Math.cos(boardTilt);
const sinB = Math.sin(boardTilt);

export const OBSTACLE_BOARD = {
  origin: { x: -0.75, y: 8.10, z: 0.50 }, // Top-center in marble-center plane
  tilt: boardTilt,
  uHat: { x: 1, y: 0, z: 0 },
  vHat: { x: 0, y: -sinB, z: cosB },
  wHat: { x: 0, y: cosB, z: sinB },
  width: 2.76,        // u in [-1.38, +1.38] — guaranteed >= 0.51 passage on ALL sides of every pinwheel!
  length: 3.05,       // v in [0, 3.05]
  funnelVStart: 1.92,
  exitHalfWidth: 0.37,
  // 3 geared rotating brass pinwheels (rear drive gears mesh with exact pitch radii!)
  // Spinner 1 (+2.6) & Spinner 2 (-2.6) pull marbles briskly DOWN-SLOPE through the center channel!
  spinners: [
    { u: -0.558, v: 0.90, blades: 4, bladeLength: 0.28, bladeRadius: 0.038, hubRadius: 0.12, omega: 2.6, teeth: 18, module: 0.062, phase: 0 },
    { u: 0.558, v: 0.90, blades: 4, bladeLength: 0.28, bladeRadius: 0.038, hubRadius: 0.12, omega: -2.6, teeth: 18, module: 0.062, phase: Math.PI / 18 },
    { u: 0.12, v: 1.9935, blades: 5, bladeLength: 0.27, bladeRadius: 0.036, hubRadius: 0.12, omega: 2.34, teeth: 20, module: 0.062, phase: 0 },
  ],
  // 3 polished chrome deflector pegs (all strictly above the V-funnel with >= 0.50 clearances!)
  pegs: [
    { u: 0.07, v: 0.32, radius: 0.068 },
    { u: -0.82, v: 1.48, radius: 0.068 },
    { u: 0.82, v: 1.48, radius: 0.068 },
  ],
  localToWorld(u, v, w = 0) {
    return {
      x: this.origin.x + this.uHat.x * u + this.vHat.x * v + this.wHat.x * w,
      y: this.origin.y + this.uHat.y * u + this.vHat.y * v + this.wHat.y * w,
      z: this.origin.z + this.uHat.z * u + this.vHat.z * v + this.wHat.z * w,
    };
  },
};

// Overhead Rotating Brass Turnstile / Paddle Gate over Cascading Ramp Tier 2
// Positioned so lower blade tip smoothly sweeps the upper crown of passing marbles in -X
export const RAMP_GATE = {
  x: -0.55,
  y: 5.34,
  z: 2.38,
  blades: 4,
  bladeLength: 0.34,
  bladeRadius: 0.036,
  hubRadius: 0.10,
  omega: -2.6,
};

// Exact Geared Rotary Ferris Lift Wheel (Mechanical Elevator #2, Front-Left)
export const FERRIS_WHEEL = {
  x: -3.85,
  y: 2.68,
  z: 1.65,
  pocketRadius: 1.28,
  rimRadius: 1.50,
  shieldRadius: 1.56, // Outer curved glass retention housing
  scoopCount: 6,
  halfWidth: 0.30,    // Cheek spacing in X
  omega: 1.38,        // rad/s rising up the front (+Z) face: theta increases -pi/2 -> 0 -> +pi/2 -> +pi
  shieldAngleMin: -Math.PI * 0.58,
  shieldAngleMax: Math.PI * 0.54,
  // Discharge lip where marbles tip backward (-Z) onto Elevated Transfer Bridge B
  unloadPoint: { x: -3.85, y: 3.74, z: 0.90 },
};

// Build all twin-rail brass tracks from exact handoff coordinates
const spiralPoints = generateSpiralPoints();

export const TRACKS = [
  // 1. Upper Crown Bridge: Archimedes Screw Top Discharge -> Oscillating Diverter
  buildTrack(
    'upper_bridge',
    [
      { x: -3.26, y: 9.64, z: -1.60 },
      { x: -2.60, y: 9.43, z: -1.60 },
      { x: -1.90, y: 9.21, z: -1.60 },
      { x: -1.30, y: 9.04, z: -1.60 },
    ],
    {
      samplesPerSegment: 10,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.68,
      openStart: true,
      openEnd: true,
      supports: [{ t: 0.45 }, { t: 0.92 }],
    }
  ),

  // 2. Route A Approach: Diverter Branch A (-Z) -> Grand Spiral Top Entry
  buildTrack(
    'routeA_approach',
    [
      { x: -0.44, y: 8.80, z: -1.94 },
      { x: 0.48, y: 8.58, z: -2.42 },
      { x: 1.92, y: 8.28, z: -2.90 },
      { x: 3.40, y: 8.05, z: -3.05 },
    ],
    {
      samplesPerSegment: 16,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.65,
      openStart: true,
      openEnd: true,
      supports: [{ t: 0.35 }, { t: 0.75 }],
    }
  ),

  // 3. Grand 2.25-Turn Helical Brass Spiral Tower
  buildTrack('routeA_spiral', [], {
    rawPoints: spiralPoints,
    guardLeft: 'glass',   // Outer glass containment rim on clockwise spiral
    guardRight: 'wire',   // Inner brass rail containment
    guardHeight: 0.90,
    friction: 0.10,
    isSpiral: true,
    openStart: true,
    openEnd: true,
  }),

  // 4. Spiral Exit -> Crystal Glass Vortex Funnel Tangential Launcher
  buildTrack(
    'routeA_vortex_feed',
    [
      { x: 5.05, y: 4.72, z: -1.40 },
      { x: 5.04, y: 4.50, z: -0.10 },
      { x: 4.92, y: 4.29, z: 1.10 },
      { x: 4.77, y: 4.14, z: 1.95 },
    ],
    {
      samplesPerSegment: 14,
      guardLeft: 'glass',
      guardRight: 'wire',
      guardHeight: 0.52,
      openStart: true,
      openEnd: true,
      supports: [{ t: 0.45 }],
    }
  ),

  // 5. Lower Return Track A: Vortex Catch Cup -> Main Collector
  buildTrack(
    'routeA_return',
    [
      { x: 2.95, y: 1.92, z: 1.72 },
      { x: 2.12, y: 1.68, z: 0.76 },
      { x: 1.15, y: 1.48, z: -0.34 },
      { x: 0.22, y: 1.34, z: -1.24 },
      { x: -0.62, y: 1.24, z: -1.60 },
    ],
    {
      samplesPerSegment: 16,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.62,
      openStart: false,
      openEnd: true,
      supports: [{ t: 0.32 }, { t: 0.68 }],
    }
  ),

  // 6. Route B Approach: Diverter Branch B (+Z) -> Obstacle Board Top Center
  buildTrack(
    'routeB_approach',
    [
      { x: -0.44, y: 8.80, z: -1.26 },
      { x: -0.42, y: 8.58, z: -0.58 },
      { x: -0.68, y: 8.35, z: 0.02 },
      { x: -0.75, y: 8.18, z: 0.42 },
    ],
    {
      samplesPerSegment: 14,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.52,
      openStart: true,
      openEnd: true,
      supports: [{ t: 0.5 }],
    }
  ),

  // 7. Route B Cascading 3-Tier Zig-Zag Brass Ramps -> Ferris Lift Wheel Intake
  buildTrack(
    'routeB_zigzag',
    [
      // Exit smoothly forward from Obstacle Board bottom at (-0.75, 6.81, +3.26) before turning right
      { x: -0.75, y: 6.76, z: 3.26 },
      { x: -0.52, y: 6.50, z: 3.60 },
      { x: 0.14, y: 6.20, z: 3.56 },
      { x: 0.78, y: 5.88, z: 3.26 },
      // Banked Hairpin 1 (right)
      { x: 1.08, y: 5.62, z: 2.84 },
      { x: 0.72, y: 5.34, z: 2.40 },
      // Tier 2 Long Straight Ramp (passes under Rotating Paddle Gate at x=-0.55, z=2.38)
      { x: -0.55, y: 4.92, z: 2.38 },
      { x: -1.78, y: 4.50, z: 2.36 },
      // Banked Hairpin 2 (left)
      { x: -2.20, y: 4.20, z: 1.98 },
      { x: -1.80, y: 3.90, z: 1.56 },
      // Tier 3 Left-to-Right
      { x: -0.65, y: 3.48, z: 1.54 },
      { x: 0.24, y: 3.12, z: 1.42 },
      // Banked Hairpin 3 (lower right)
      { x: 0.52, y: 2.84, z: 1.08 },
      { x: 0.14, y: 2.58, z: 0.78 },
      // Long smooth sweep into Ferris Wheel Bottom Loader at (-3.85, 1.40, +1.65)
      { x: -1.10, y: 2.18, z: 1.08 },
      { x: -2.45, y: 1.72, z: 1.52 },
      { x: -3.38, y: 1.45, z: 1.65 },
      { x: -3.82, y: 1.38, z: 1.65 },
    ],
    {
      samplesPerSegment: 14,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.65,
      friction: 0.11,
      openStart: false,
      openEnd: true,
      supports: [{ t: 0.18 }, { t: 0.44 }, { t: 0.68 }, { t: 0.86 }],
    }
  ),

  // 8. Elevated Transfer Bridge B: Ferris Wheel Top Discharge -> High Overpass drop onto Main Collector
  // Keeps rails strictly >= y=1.56 above main_collector (marble tops <= 1.31) for full unobstructed clearance!
  buildTrack(
    'routeB_return',
    [
      { x: -3.85, y: 3.74, z: 0.90 },
      { x: -3.45, y: 3.46, z: 0.30 },
      { x: -2.45, y: 2.94, z: -0.25 },
      { x: -1.45, y: 2.46, z: -0.82 },
      { x: -1.05, y: 2.10, z: -1.42 },
      { x: -1.58, y: 1.82, z: -1.60 },
    ],
    {
      samplesPerSegment: 16,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.62,
      openStart: false,
      openEnd: true,
      supports: [{ t: 0.28 }, { t: 0.62 }],
    }
  ),

  // 9. Main Collector Track -> Archimedes Screw Bottom Intake
  buildTrack(
    'main_collector',
    [
      { x: -0.58, y: 1.24, z: -1.60 },
      { x: -1.55, y: 1.08, z: -1.60 },
      { x: -2.58, y: 0.91, z: -1.60 },
      { x: -3.44, y: 0.77, z: -1.60 },
    ],
    {
      samplesPerSegment: 12,
      guardLeft: 'glass',
      guardRight: 'glass',
      guardHeight: 0.68,
      friction: 0.08,
      openStart: true,
      openEnd: true,
      supports: [{ t: 0.30 }, { t: 0.72 }],
    }
  ),
];

// ============================================================================
// EXACT MESHING GEAR TRAINS (mathematically computed center distances & phases)
// ============================================================================
// Meshing phase helper: given parent gear A and child gear B in a 2D plane,
// computes exact phase and omega so teeth interlock cleanly without clipping.
function computeMeshedPhase(parent, teethB, angleAB) {
  const omegaB = -parent.omega * (parent.teeth / teethB);
  const phaseB =
    angleAB +
    Math.PI +
    (parent.teeth * (angleAB - parent.phase) - Math.PI) / teethB;
  return { omega: omegaB, phase: phaseB };
}

// Train 1: Horizontal base drive train (XZ plane at y = 0.28) driving Archimedes Screw
const mBase = 0.078;
const gScrewBase = {
  id: 'screw_base_gear',
  plane: 'XZ',
  x: SCREW.x,
  y: 0.28,
  z: SCREW.z,
  teeth: 24,
  module: mBase,
  thickness: 0.22,
  material: 'brass',
  // Negated in atan2(z,x) convention so rotation.y = -(omega*t) matches auger rotation.y = +SCREW.omega*t
  omega: -SCREW.omega,
  phase: 0,
};
// G2 meshes along +Z from G1: dist = mBase * (24 + 16) / 2 = 1.56
const d12 = mBase * (24 + 16) * 0.5;
const mesh12 = computeMeshedPhase(gScrewBase, 16, Math.PI * 0.5);
const gBaseIdler = {
  id: 'base_idler_gear',
  plane: 'XZ',
  x: SCREW.x,
  y: 0.28,
  z: SCREW.z + d12, // -0.04
  teeth: 16,
  module: mBase,
  thickness: 0.22,
  material: 'copper',
  omega: mesh12.omega,
  phase: mesh12.phase,
};
// G3 meshes along +X from G2: dist = mBase * (16 + 28) / 2 = 1.716
const d23 = mBase * (16 + 28) * 0.5;
const mesh23 = computeMeshedPhase(gBaseIdler, 28, 0);
const gMotorCrown = {
  id: 'motor_crown_gear',
  plane: 'XZ',
  x: gBaseIdler.x + d23, // -2.284
  y: 0.28,
  z: gBaseIdler.z,
  teeth: 28,
  module: mBase,
  thickness: 0.24,
  material: 'brass',
  omega: mesh23.omega,
  phase: mesh23.phase,
};
// G3b small steel pinion meshing with G3 at +X/-Z for extra horological depth
const d34 = mBase * (28 + 14) * 0.5;
const angle34 = -0.58;
const mesh34 = computeMeshedPhase(gMotorCrown, 14, angle34);
const gMotorPinion = {
  id: 'motor_pinion_gear',
  plane: 'XZ',
  x: gMotorCrown.x + Math.cos(angle34) * d34,
  y: 0.28,
  z: gMotorCrown.z + Math.sin(angle34) * d34,
  teeth: 14,
  module: mBase,
  thickness: 0.24,
  material: 'steel',
  omega: mesh34.omega,
  phase: mesh34.phase,
};

// Train 2: Vertical Ferris Lift Wheel gear train (YZ plane at x = -4.24)
// In YZ plane local (u=z, v=y), rotation around +X has angle theta where (z,y) = (cos theta, sin theta)
const mFerris = 0.076;
const gFerrisRing = {
  id: 'ferris_ring_gear',
  plane: 'YZ',
  x: FERRIS_WHEEL.x - 0.36,
  y: FERRIS_WHEEL.y,
  z: FERRIS_WHEEL.z,
  teeth: 38, // r_p = 1.444
  module: mFerris,
  thickness: 0.16,
  material: 'brass',
  omega: FERRIS_WHEEL.omega,
  phase: 0,
};
// Pinion meshing down-and-back from Ferris ring gear
const dF1 = mFerris * (38 + 16) * 0.5; // 2.052
const angF1 = -Math.PI * 0.72; // toward -Z and -Y
const meshF1 = computeMeshedPhase(gFerrisRing, 16, angF1);
const gFerrisPinion = {
  id: 'ferris_pinion_gear',
  plane: 'YZ',
  x: gFerrisRing.x,
  y: gFerrisRing.y + Math.sin(angF1) * dF1,
  z: gFerrisRing.z + Math.cos(angF1) * dF1,
  teeth: 16,
  module: mFerris,
  thickness: 0.18,
  material: 'copper',
  omega: meshF1.omega,
  phase: meshF1.phase,
};
// Transfer gear meshing from Ferris pinion toward -Z
const dF2 = mFerris * (16 + 20) * 0.5; // 1.368
const angF2 = -Math.PI * 0.92;
const meshF2 = computeMeshedPhase(gFerrisPinion, 20, angF2);
const gFerrisTransfer = {
  id: 'ferris_transfer_gear',
  plane: 'YZ',
  x: gFerrisRing.x,
  y: gFerrisPinion.y + Math.sin(angF2) * dF2,
  z: gFerrisPinion.z + Math.cos(angF2) * dF2,
  teeth: 20,
  module: mFerris,
  thickness: 0.18,
  material: 'steel',
  omega: meshF2.omega,
  phase: meshF2.phase,
};

// Train 3: Spiral Tower Horological Base Escapement Gears (XZ plane at y = 0.34, under Grand Spiral)
const mSpiral = 0.072;
const gSpiralMain = {
  id: 'spiral_base_gear',
  plane: 'XZ',
  x: 3.40,
  y: 0.34,
  z: -1.40,
  teeth: 30,
  module: mSpiral,
  thickness: 0.20,
  material: 'brass',
  omega: -1.15,
  phase: 0,
};
const dS1 = mSpiral * (30 + 18) * 0.5;
const angS1 = Math.PI * 0.78;
const meshS1 = computeMeshedPhase(gSpiralMain, 18, angS1);
const gSpiralCompanion = {
  id: 'spiral_companion_gear',
  plane: 'XZ',
  x: gSpiralMain.x + Math.cos(angS1) * dS1,
  y: 0.34,
  z: gSpiralMain.z + Math.sin(angS1) * dS1,
  teeth: 18,
  module: mSpiral,
  thickness: 0.20,
  material: 'copper',
  omega: meshS1.omega,
  phase: meshS1.phase,
};

// Train 4: Obstacle Board Rear Drive Gears (Board's inclined UV plane)
// Spinner 1 & Spinner 2 mesh directly; Spinner 3 meshes with Spinner 2!
const s0 = OBSTACLE_BOARD.spinners[0];
const s1 = OBSTACLE_BOARD.spinners[1];
const s2 = OBSTACLE_BOARD.spinners[2];
const angS01 = Math.atan2(s1.v - s0.v, s1.u - s0.u);
const meshB01 = computeMeshedPhase({ omega: s0.omega, teeth: s0.teeth, phase: s0.phase }, s1.teeth, angS01);
s1.omega = meshB01.omega;
s1.phase = meshB01.phase;
const angS12 = Math.atan2(s2.v - s1.v, s2.u - s1.u);
const meshB12 = computeMeshedPhase({ omega: s1.omega, teeth: s1.teeth, phase: s1.phase }, s2.teeth, angS12);
s2.omega = meshB12.omega;
s2.phase = meshB12.phase;

export const GEARS = [
  gScrewBase,
  gBaseIdler,
  gMotorCrown,
  gMotorPinion,
  gFerrisRing,
  gFerrisPinion,
  gFerrisTransfer,
  gSpiralMain,
  gSpiralCompanion,
];

// Generate 45 cleanly seated, well-spaced spawn slots directly along the tracks & elevators
// so even maximum marble density starts gracefully seated with zero mid-air drops.
function buildSpawnSlots() {
  const slots = [];
  const sampleTrack = (trackId, fractions, speed = 1.4) => {
    const tr = TRACKS.find((t) => t.id === trackId);
    if (!tr) return;
    const n = tr.frames.length - 1;
    for (const frac of fractions) {
      const f = tr.frames[Math.round(frac * n)];
      slots.push({
        x: f.p.x,
        y: f.p.y + 0.01,
        z: f.p.z,
        vx: f.tangent.x * speed,
        vy: f.tangent.y * speed,
        vz: f.tangent.z * speed,
      });
    }
  };

  // Interleave slots across every zone so even 5-18 marbles span the whole sculpture!
  sampleTrack('upper_bridge', [0.22, 0.72], 1.3);
  sampleTrack('routeA_approach', [0.30, 0.78], 1.6);
  sampleTrack('routeA_spiral', [0.08, 0.22, 0.36, 0.50, 0.64, 0.78, 0.92], 2.0);
  sampleTrack('routeA_vortex_feed', [0.35, 0.85], 2.2);
  sampleTrack('routeA_return', [0.18, 0.50, 0.82], 1.5);
  sampleTrack('routeB_approach', [0.35], 1.4);
  sampleTrack('routeB_zigzag', [0.08, 0.18, 0.28, 0.38, 0.48, 0.58, 0.68, 0.78, 0.88, 0.95], 1.6);
  sampleTrack('routeB_return', [0.16, 0.42, 0.68], 1.6);
  sampleTrack('main_collector', [0.18, 0.45, 0.72], 1.3);

  // Additional spiral & ramp intermediate slots for high-count mode (up to 48)
  sampleTrack('routeA_spiral', [0.15, 0.29, 0.43, 0.57, 0.71, 0.85], 2.0);
  sampleTrack('routeB_zigzag', [0.13, 0.23, 0.33, 0.43, 0.53, 0.63, 0.73, 0.83], 1.6);

  // Reorder cleanly by stride so initial 18 marbles are evenly spread across all zones
  const interleaved = [];
  const stride = 3;
  for (let offset = 0; offset < stride; offset++) {
    for (let i = offset; i < slots.length; i += stride) {
      interleaved.push(slots[i]);
    }
  }
  return interleaved;
}

export const SPAWN_SLOTS = buildSpawnSlots();
