// Procedural horological 3D geometry builders:
// - Involute-profile beveled spur gears with spoked cutouts
// - Solid double-start helical Archimedes auger blade
// - Thick-walled borosilicate glass vortex funnel (exact analytic LatheGeometry)
// - Twin-rail brass tracks with glass guardrails, cross-ties, and stanchions

import * as THREE from 'three';
import { RAIL_RADIUS } from '../physics/machineLayout.js';

/**
 * Generates an extruded, beveled spur gear BufferGeometry centered in the XY plane
 * (axle along Z). Pitch radius = module * teeth / 2.
 */
export function createSpurGearGeometry(teeth, moduleSize, thickness, options = {}) {
  const pitchR = (moduleSize * teeth) * 0.5;
  const addendum = moduleSize * 0.92;
  const dedendum = moduleSize * 1.15;
  const outerR = pitchR + addendum;
  const rootR = Math.max(0.14, pitchR - dedendum);
  const boreR = options.boreRadius ?? Math.min(rootR * 0.24, 0.14);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  // Tooth angle fractions around each tooth center (at angle k * step)
  // At angle 0, a tooth peak points straight along +X (matching computeMeshedPhase!)
  const halfRoot = step * 0.30;
  const halfPitch = step * 0.24;
  const halfTip = step * 0.135;

  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const pts = [
      [rootR, a - halfRoot],
      [pitchR, a - halfPitch],
      [outerR, a - halfTip],
      [outerR, a + halfTip],
      [pitchR, a + halfPitch],
      [rootR, a + halfRoot],
    ];
    for (let p = 0; p < pts.length; p++) {
      const [r, ang] = pts[p];
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (i === 0 && p === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();

  // Central axle bore
  const boreHole = new THREE.Path();
  boreHole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(boreHole);

  // Horological arched spoke cutouts for larger gears (lightweight, intricate aesthetic!)
  if (rootR > 0.42 && options.spokes !== false) {
    const spokeCount = teeth >= 28 ? 6 : 5;
    const innerSpokeR = Math.max(boreR + 0.12, rootR * 0.36);
    const outerSpokeR = rootR * 0.78;
    if (outerSpokeR - innerSpokeR > 0.11) {
      const sector = (Math.PI * 2) / spokeCount;
      const margin = 0.20;
      for (let s = 0; s < spokeCount; s++) {
        const a0 = s * sector + margin;
        const a1 = (s + 1) * sector - margin;
        if (a1 <= a0 + 0.15) continue;
        const hole = new THREE.Path();
        hole.absarc(0, 0, outerSpokeR, a0, a1, false);
        hole.absarc(0, 0, innerSpokeR, a1, a0, true);
        hole.closePath();
        shape.holes.push(hole);
      }
    }
  }

  const bevel = Math.min(0.016, thickness * 0.12);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, thickness - bevel * 2),
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  // Center gear along Z
  geom.translate(0, 0, -(thickness - bevel * 2) * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a solid, thick-walled double-start helical brass auger blade matching
 * y_blade(phi_local, k) = yBottom + (pitch/starts) * (k + phi_local / (2*pi/starts))
 * in local coordinates where rotation.y = +omega * t lifts marbles straight up!
 */
export function createHelicalAugerGeometry(screw) {
  const { coreRadius, bladeRadius, bladeThickness, yBottom, ejectYTop, starts, pitch } = screw;
  const rInner = coreRadius - 0.02;
  const rOuter = bladeRadius;
  const halfT = bladeThickness * 0.5;
  const totalHeight = ejectYTop - yBottom;
  const totalTurns = totalHeight / pitch;
  const segsPerTurn = 44;
  const segs = Math.ceil(totalTurns * segsPerTurn);

  const positions = [];
  const indices = [];
  let vertOffset = 0;

  for (let startIdx = 0; startIdx < starts; startIdx++) {
    const startPhase = (startIdx / starts) * Math.PI * 2;
    const baseVertex = vertOffset;

    for (let i = 0; i <= segs; i++) {
      const frac = i / segs;
      const yCenter = yBottom + frac * totalHeight;
      // Exact local angle matching physicsEngine: y = yBottom + (pitch / (2*pi)) * (phi_local + startPhase_shift)
      const phi = (frac * totalHeight * Math.PI * 2) / pitch - startPhase;
      const c = Math.cos(phi);
      const s = Math.sin(phi);

      // 4 cross-section vertices per slice:
      // 0: inner top, 1: outer top, 2: outer bottom, 3: inner bottom
      positions.push(
        rInner * c, yCenter + halfT, rInner * s,
        rOuter * c, yCenter + halfT * 0.72, rOuter * s,
        rOuter * c, yCenter - halfT * 0.72, rOuter * s,
        rInner * c, yCenter - halfT, rInner * s
      );
      vertOffset += 4;
    }

    for (let i = 0; i < segs; i++) {
      const a = baseVertex + i * 4;
      const b = a + 4;
      // Top face (0 -> 1 -> b1 -> b0)
      indices.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
      // Outer rim face (1 -> 2 -> b2 -> b1)
      indices.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
      // Bottom face (2 -> 3 -> b3 -> b2)
      indices.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
      // Inner seam face
      indices.push(a + 3, b + 3, b + 0, a + 3, b + 0, a + 0);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a thick-walled borosilicate crystal glass vortex funnel LatheGeometry
 * matching VORTEX.surfaceY(rho) with a smooth retaining upper collar.
 */
export function createVortexFunnelGeometry(vortex) {
  const pts = [];
  const wallT = 0.075;
  const steps = 42;

  // Inner surface: from throat hole -> outer rim
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rho = vortex.holeRadius + (vortex.rimRadius - vortex.holeRadius) * t;
    pts.push(new THREE.Vector2(rho, vortex.surfaceY(rho)));
  }
  // Smooth inner retaining vertical glass collar up to collarTopY
  pts.push(new THREE.Vector2(vortex.rimRadius, vortex.collarTopY - 0.03));
  pts.push(new THREE.Vector2(vortex.rimRadius + wallT * 0.5, vortex.collarTopY));
  pts.push(new THREE.Vector2(vortex.rimRadius + wallT, vortex.collarTopY - 0.03));
  pts.push(new THREE.Vector2(vortex.rimRadius + wallT, vortex.surfaceY(vortex.rimRadius) - 0.04));

  // Outer surface returning back down to the throat hole
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const rho = vortex.holeRadius + (vortex.rimRadius - vortex.holeRadius) * t;
    pts.push(new THREE.Vector2(rho + wallT * 0.9, vortex.surfaceY(rho) - wallT));
  }
  // Rounded throat lip
  pts.push(new THREE.Vector2(vortex.holeRadius, vortex.surfaceY(vortex.holeRadius) - wallT * 0.45));
  pts.push(new THREE.Vector2(vortex.holeRadius, vortex.surfaceY(vortex.holeRadius)));

  const geom = new THREE.LatheGeometry(pts, 72);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a curved extruded glass ribbon strip running along one side of a track.
 */
export function createGuardRibbonGeometry(frames, sideSign, latOffset, yBottom, yTop) {
  const n = frames.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < n; i++) {
    const f = frames[i];
    const bx = f.right.x * sideSign * latOffset;
    const by = f.right.y * sideSign * latOffset;
    const bz = f.right.z * sideSign * latOffset;

    const pBotX = f.p.x + bx + f.up.x * yBottom;
    const pBotY = f.p.y + by + f.up.y * yBottom;
    const pBotZ = f.p.z + bz + f.up.z * yBottom;

    const pTopX = f.p.x + bx + f.up.x * yTop;
    const pTopY = f.p.y + by + f.up.y * yTop;
    const pTopZ = f.p.z + bz + f.up.z * yTop;

    positions.push(pBotX, pBotY, pBotZ, pTopX, pTopY, pTopZ);
    const u = i / Math.max(1, n - 1);
    uvs.push(u, 0, u, 1);
  }

  for (let i = 0; i < n - 1; i++) {
    const a = i * 2;
    const b = a + 2;
    indices.push(a, b, b + 1, a, b + 1, a + 1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a sleek extruded tube along any array of {x, y, z} points.
 */
export function createRailTubeGeometry(points, radius = RAIL_RADIUS, radialSegments = 10) {
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const tubularSegments = Math.min(260, Math.max(24, points.length * 2));
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}
