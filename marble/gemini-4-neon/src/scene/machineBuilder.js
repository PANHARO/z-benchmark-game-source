// Procedural 3D Sculpture Builder for the Chronos IV Kinetic Brass & Glass Marble Machine.
// Constructs every static, mechanical, and dynamic mesh strictly from machineLayout.js.

import * as THREE from 'three';
import {
  MARBLE_RADIUS,
  RAIL_GAUGE,
  RAIL_RADIUS,
  MARBLE_RAIL_LIFT,
  SCREW,
  VORTEX,
  DIVERTER,
  OBSTACLE_BOARD,
  RAMP_GATE,
  FERRIS_WHEEL,
  TRACKS,
  GEARS,
} from '../physics/machineLayout.js';
import {
  createSpurGearGeometry,
  createHelicalAugerGeometry,
  createVortexFunnelGeometry,
  createGuardRibbonGeometry,
  createRailTubeGeometry,
} from './gearGeometry.js';

function enableShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

// Engraved brushed-brass nameplate texture for the front of the slate plinth
function createNameplateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 1024, 192);
  grad.addColorStop(0, '#c89b4b');
  grad.addColorStop(0.5, '#e6c172');
  grad.addColorStop(1, '#b98b3c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 192);

  // Fine hairline engraved border
  ctx.strokeStyle = '#3c2a0d';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 988, 156);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(28, 28, 968, 136);

  ctx.fillStyle = '#241806';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 50px Georgia, "Times New Roman", serif';
  ctx.fillText('C H R O N O S   I V', 512, 78);
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#3b280b';
  ctx.fillText('KINETIC BRASS & BOROSILICATE AUTOMATON · MMXXVI', 512, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildMarbleMachine(scene, materials) {
  const root = new THREE.Group();
  root.name = 'ChronosIV_MarbleMachine';
  scene.add(root);

  const animators = [];

  // ---------------------------------------------------------------------------
  // 1. ARCHITECTURAL SLATE PLINTH & GALLERY STAGE
  // ---------------------------------------------------------------------------
  buildPlinth(root, materials);

  // ---------------------------------------------------------------------------
  // 2. TWIN-RAIL BRASS TRACKS, GLASS GUARDRAILS, CROSS-TIES & STANCHIONS
  // ---------------------------------------------------------------------------
  buildAllTracks(root, materials);

  // ---------------------------------------------------------------------------
  // 3. ARCHIMEDES GLASS-CYLINDER HELICAL SCREW ELEVATOR
  // ---------------------------------------------------------------------------
  const screwAnim = buildScrewElevator(root, materials);
  animators.push(screwAnim);

  // ---------------------------------------------------------------------------
  // 4. UPPER CROWN OSCILLATING DIVERTER CHAMBER
  // ---------------------------------------------------------------------------
  const diverterAnim = buildDiverterChamber(root, materials);
  animators.push(diverterAnim);

  // ---------------------------------------------------------------------------
  // 5. GRAND HELICAL SPIRAL CENTRAL COLUMN & CANTILEVER ARMS
  // ---------------------------------------------------------------------------
  buildSpiralColumn(root, materials);

  // ---------------------------------------------------------------------------
  // 6. CRYSTAL GLASS VORTEX FUNNEL & SCULPTED BRASS CATCH CUP
  // ---------------------------------------------------------------------------
  buildVortexAssembly(root, materials);

  // ---------------------------------------------------------------------------
  // 7. GLASS-WALLED ROTATING OBSTACLE BOARD (+ 3 GEARED PINWHEELS)
  // ---------------------------------------------------------------------------
  const boardAnim = buildObstacleBoard(root, materials);
  animators.push(boardAnim);

  // ---------------------------------------------------------------------------
  // 8. OVERHEAD ROTATING BRASS PADDLE GATE (Cascading Ramp Tier 2)
  // ---------------------------------------------------------------------------
  const gateAnim = buildRampGate(root, materials);
  animators.push(gateAnim);

  // ---------------------------------------------------------------------------
  // 9. GEARED ROTARY FERRIS LIFT WHEEL (Mechanical Elevator #2)
  // ---------------------------------------------------------------------------
  const ferrisAnim = buildFerrisWheel(root, materials);
  animators.push(ferrisAnim);

  // ---------------------------------------------------------------------------
  // 10. VISIBLE HOROLOGICAL MESHING GEAR TRAINS & BEARINGS
  // ---------------------------------------------------------------------------
  const gearAnim = buildGearTrains(root, materials);
  animators.push(gearAnim);

  // ---------------------------------------------------------------------------
  // 11. DYNAMIC MARBLE MESH POOL
  // ---------------------------------------------------------------------------
  const marbleGroup = new THREE.Group();
  marbleGroup.name = 'Marbles';
  root.add(marbleGroup);

  const marbleGeo = new THREE.SphereGeometry(MARBLE_RADIUS, 32, 24);
  const marbleMeshes = new Map();

  function syncMarbles(marbles) {
    const activeIds = new Set();
    for (let i = 0; i < marbles.length; i++) {
      const m = marbles[i];
      activeIds.add(m.id);
      let mesh = marbleMeshes.get(m.id);
      if (!mesh) {
        const mat = materials.marbleMaterials[m.styleIndex % materials.marbleMaterials.length];
        mesh = new THREE.Mesh(marbleGeo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        marbleGroup.add(mesh);
        marbleMeshes.set(m.id, mesh);
      }
      mesh.position.set(m.x, m.y, m.z);
      mesh.quaternion.set(m.qx, m.qy, m.qz, m.qw);
    }

    // Cleanly remove any retired marbles when user lowers Marble Count
    for (const [id, mesh] of marbleMeshes.entries()) {
      if (!activeIds.has(id)) {
        marbleGroup.remove(mesh);
        marbleMeshes.delete(id);
      }
    }
  }

  function updateVisuals(simTime, marbles) {
    for (let i = 0; i < animators.length; i++) {
      animators[i](simTime);
    }
    syncMarbles(marbles);
  }

  return {
    root,
    marbleMeshes,
    updateVisuals,
  };
}

// ============================================================================
// SUB-BUILDERS
// ============================================================================

function buildPlinth(root, mat) {
  const group = new THREE.Group();
  group.name = 'Plinth';

  // Seamless dark gallery cyclorama floor blending cleanly into infinite fog
  const studioFloorMat = new THREE.MeshStandardMaterial({
    color: 0x07090e,
    metalness: 0.06,
    roughness: 0.78,
    envMapIntensity: 0.35,
  });
  const studioFloor = new THREE.Mesh(new THREE.CircleGeometry(64, 64), studioFloorMat);
  studioFloor.rotation.x = -Math.PI * 0.5;
  studioFloor.position.y = -0.82;
  studioFloor.receiveShadow = true;
  group.add(studioFloor);

  // Chamfered architectural dark-slate plinth using extruded rounded rectangle
  const w = 13.8;
  const d = 9.6;
  const rad = 0.72;
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.5 + rad, -d * 0.5);
  shape.lineTo(w * 0.5 - rad, -d * 0.5);
  shape.quadraticCurveTo(w * 0.5, -d * 0.5, w * 0.5, -d * 0.5 + rad);
  shape.lineTo(w * 0.5, d * 0.5 - rad);
  shape.quadraticCurveTo(w * 0.5, d * 0.5, w * 0.5 - rad, d * 0.5);
  shape.lineTo(-w * 0.5 + rad, d * 0.5);
  shape.quadraticCurveTo(-w * 0.5, d * 0.5, -w * 0.5, d * 0.5 - rad);
  shape.lineTo(-w * 0.5, -d * 0.5 + rad);
  shape.quadraticCurveTo(-w * 0.5, -d * 0.5, -w * 0.5 + rad, -d * 0.5);

  const plinthGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.66,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 3,
  });
  plinthGeo.rotateX(Math.PI * 0.5);
  const plinthMesh = new THREE.Mesh(plinthGeo, mat.plinth);
  plinthMesh.position.set(0.15, -0.08, 0.25);
  plinthMesh.receiveShadow = true;
  plinthMesh.castShadow = true;
  group.add(plinthMesh);

  // Recessed brushed-brass perimeter inlay band wrapping the plinth side
  const trimGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: false,
  });
  trimGeo.rotateX(Math.PI * 0.5);
  const trimMesh = new THREE.Mesh(trimGeo, mat.brass);
  trimMesh.scale.set(1.012, 1, 1.016);
  trimMesh.position.set(0.15, -0.34, 0.25);
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  group.add(trimMesh);

  // Four corner machined brass leveling feet & top decorative brass bolts
  const footGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.14, 24);
  const boltGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 6);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const fx = 0.15 + sx * (w * 0.5 - 0.72);
      const fz = 0.25 + sz * (d * 0.5 - 0.72);
      const foot = new THREE.Mesh(footGeo, mat.brassTurned);
      foot.position.set(fx, -0.76, fz);
      foot.castShadow = true;
      group.add(foot);

      const bolt = new THREE.Mesh(boltGeo, mat.brassTurned);
      bolt.position.set(fx, 0.025, fz);
      bolt.castShadow = true;
      group.add(bolt);
    }
  }

  // Front engraved brushed-brass nameplate
  const plateMat = new THREE.MeshStandardMaterial({
    map: createNameplateTexture(),
    metalness: 0.86,
    roughness: 0.28,
    envMapIntensity: 1.3,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.44, 0.045), plateMat);
  plate.position.set(0.15, -0.38, 0.25 + d * 0.5 + 0.075);
  plate.rotation.x = -0.05;
  plate.castShadow = true;
  group.add(plate);

  root.add(group);
}

function buildAllTracks(root, mat) {
  const trackGroup = new THREE.Group();
  trackGroup.name = 'Tracks';

  const tieGeo = new THREE.BoxGeometry(RAIL_GAUGE + 0.08, 0.036, 0.055);
  const pillarBaseGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.08, 16);
  const pillarCapGeo = new THREE.CylinderGeometry(0.10, 0.08, 0.08, 16);

  for (const track of TRACKS) {
    const frames = track.frames;
    const leftPts = frames.map((f) => f.leftRail);
    const rightPts = frames.map((f) => f.rightRail);

    // Gleaming twin cylindrical brass rails
    const leftMesh = new THREE.Mesh(createRailTubeGeometry(leftPts, RAIL_RADIUS, 10), mat.brass);
    const rightMesh = new THREE.Mesh(createRailTubeGeometry(rightPts, RAIL_RADIUS, 10), mat.brass);
    leftMesh.castShadow = true;
    leftMesh.receiveShadow = true;
    rightMesh.castShadow = true;
    rightMesh.receiveShadow = true;
    trackGroup.add(leftMesh, rightMesh);

    // Machined gunmetal cross-ties every ~0.58 units along the rails
    let accum = 0.2;
    const m4 = new THREE.Matrix4();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();

    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1].p;
      const b = frames[i].p;
      accum += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (accum >= 0.56) {
        accum = 0;
        const f = frames[i];
        const tie = new THREE.Mesh(tieGeo, mat.gunmetal);
        tie.position.set(
          f.p.x - f.up.x * (MARBLE_RAIL_LIFT + 0.03),
          f.p.y - f.up.y * (MARBLE_RAIL_LIFT + 0.03),
          f.p.z - f.up.z * (MARBLE_RAIL_LIFT + 0.03)
        );
        xAxis.set(f.right.x, f.right.y, f.right.z);
        yAxis.set(f.up.x, f.up.y, f.up.z);
        zAxis.set(f.tangent.x, f.tangent.y, f.tangent.z);
        m4.makeBasis(xAxis, yAxis, zAxis);
        tie.quaternion.setFromRotationMatrix(m4);
        tie.castShadow = true;
        tie.receiveShadow = true;
        trackGroup.add(tie);
      }
    }

    // Sleek crystal glass side guardrails + brass top trim wire
    const visGlassTop = Math.min(0.28, track.guardHeight * 0.55);
    const visGlassBot = -0.14;
    const latOff = track.guardOffset + 0.015;

    for (const [guardType, sideSign] of [[track.guardLeft, -1], [track.guardRight, 1]]) {
      if (!guardType) continue;
      if (guardType === 'glass') {
        const ribbonGeo = createGuardRibbonGeometry(frames, sideSign, latOff, visGlassBot, visGlassTop);
        const ribbonMesh = new THREE.Mesh(ribbonGeo, mat.railGlass);
        ribbonMesh.renderOrder = 4;
        trackGroup.add(ribbonMesh);
      }
      // Slender polished brass top trim rail along the top of the glass/wire guard
      const topWirePts = frames.map((f) => ({
        x: f.p.x + f.right.x * sideSign * latOff + f.up.x * (guardType === 'glass' ? visGlassTop : 0.08),
        y: f.p.y + f.right.y * sideSign * latOff + f.up.y * (guardType === 'glass' ? visGlassTop : 0.08),
        z: f.p.z + f.right.z * sideSign * latOff + f.up.z * (guardType === 'glass' ? visGlassTop : 0.08),
      }));
      const wireMesh = new THREE.Mesh(createRailTubeGeometry(topWirePts, 0.018, 7), mat.brass);
      wireMesh.castShadow = true;
      trackGroup.add(wireMesh);
    }

    // Architectural vertical support stanchions from track underside to plinth (y = 0)
    for (const sup of track.supports) {
      const idx = Math.round(sup.t * (frames.length - 1));
      const f = frames[idx];
      const topY = f.p.y - MARBLE_RAIL_LIFT - 0.05;
      if (topY < 0.25) continue;

      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, topY, 14), mat.gunmetal);
      col.position.set(f.p.x, topY * 0.5, f.p.z);
      col.castShadow = true;
      col.receiveShadow = true;
      trackGroup.add(col);

      const base = new THREE.Mesh(pillarBaseGeo, mat.brassTurned);
      base.position.set(f.p.x, 0.04, f.p.z);
      base.castShadow = true;
      trackGroup.add(base);

      const cap = new THREE.Mesh(pillarCapGeo, mat.brassTurned);
      cap.position.set(f.p.x, topY - 0.02, f.p.z);
      cap.castShadow = true;
      trackGroup.add(cap);
    }
  }

  root.add(trackGroup);
}

function buildScrewElevator(root, mat) {
  const group = new THREE.Group();
  group.name = 'ArchimedesScrewElevator';
  group.position.set(SCREW.x, 0, SCREW.z);

  // Rotating assembly: central turned brass shaft + double-start helical auger
  const rotor = new THREE.Group();
  const shaftH = SCREW.yTop + 0.55;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(SCREW.coreRadius, SCREW.coreRadius, shaftH, 32),
    mat.brassTurned
  );
  shaft.position.y = shaftH * 0.5;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  rotor.add(shaft);

  // Finial cap on top of rotating brass shaft
  const finial = new THREE.Mesh(new THREE.SphereGeometry(SCREW.coreRadius * 0.92, 24, 16), mat.brass);
  finial.position.y = shaftH;
  finial.castShadow = true;
  rotor.add(finial);

  // Double-start machined helical brass blade
  const augerMesh = new THREE.Mesh(createHelicalAugerGeometry(SCREW), mat.brass);
  augerMesh.castShadow = true;
  augerMesh.receiveShadow = true;
  rotor.add(augerMesh);
  group.add(rotor);

  // Transparent refractive borosilicate glass outer cylinder!
  const cylH = SCREW.yTop - SCREW.yBottom;
  const glassCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(SCREW.glassOuterRadius, SCREW.glassOuterRadius, cylH, 48, 1, true),
    mat.heroGlass
  );
  glassCyl.position.y = SCREW.yBottom + cylH * 0.5;
  glassCyl.renderOrder = 2;
  group.add(glassCyl);

  // Machined brass flanged base ring, mid reinforcement ring & crown ring
  const collarGeo = new THREE.TorusGeometry(SCREW.glassOuterRadius + 0.03, 0.08, 16, 48);
  collarGeo.rotateX(Math.PI * 0.5);
  for (const cy of [SCREW.yBottom + 0.02, 5.25, SCREW.yTop - 0.02]) {
    const collar = new THREE.Mesh(collarGeo, mat.brassTurned);
    collar.position.y = cy;
    collar.castShadow = true;
    collar.receiveShadow = true;
    group.add(collar);
  }

  // Heavy dark gunmetal pedestal flange on plinth
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.18, 0.42, 36), mat.gunmetal);
  ped.position.y = 0.21;
  ped.castShadow = true;
  ped.receiveShadow = true;
  group.add(ped);

  // 4 slender architectural brass tension tie-rods framing the glass cylinder
  const tieGeo = new THREE.CylinderGeometry(0.032, 0.032, cylH + 0.3, 12);
  for (const ang of [Math.PI * 0.35, Math.PI * 0.85, -Math.PI * 0.85, -Math.PI * 0.35]) {
    const r = SCREW.glassOuterRadius + 0.12;
    const rod = new THREE.Mesh(tieGeo, mat.brass);
    rod.position.set(Math.cos(ang) * r, SCREW.yBottom + cylH * 0.5, Math.sin(ang) * r);
    rod.castShadow = true;
    group.add(rod);
  }

  // Twin inner vertical brass guide rods along the +X marble ascent channel
  const gRodH = SCREW.guideRodYMax - SCREW.guideRodYMin;
  const gRodGeo = new THREE.CylinderGeometry(SCREW.guideRodRadius, SCREW.guideRodRadius, gRodH, 14);
  for (const sgn of [-1, 1]) {
    const gRod = new THREE.Mesh(gRodGeo, mat.chrome);
    gRod.position.set(
      SCREW.guideRodX - SCREW.x,
      SCREW.guideRodYMin + gRodH * 0.5,
      sgn * SCREW.guideRodZOffset
    );
    gRod.castShadow = true;
    group.add(gRod);
  }

  // Sculpted brass top discharge hood & ejector ramp collar
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.54), mat.brassTurned);
  hood.position.set(0.62, SCREW.ejectYStart - 0.14, 0);
  hood.rotation.z = -0.34;
  hood.castShadow = true;
  group.add(hood);

  // Crown dome bridge cap tying the central shaft to the upper frame
  const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 24), mat.gunmetal);
  crownCap.position.y = SCREW.yTop + 0.12;
  crownCap.castShadow = true;
  group.add(crownCap);

  for (const ang of [Math.PI * 0.35, Math.PI * 0.85, -Math.PI * 0.85, -Math.PI * 0.35]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.08), mat.gunmetal);
    spoke.position.set(Math.cos(ang) * 0.55, SCREW.yTop + 0.12, Math.sin(ang) * 0.55);
    spoke.rotation.y = -ang;
    spoke.castShadow = true;
    group.add(spoke);
  }

  root.add(group);

  return (simTime) => {
    rotor.rotation.y = SCREW.omega * simTime;
  };
}

function buildDiverterChamber(root, mat) {
  const group = new THREE.Group();
  group.name = 'DiverterChamber';

  const spanX = DIVERTER.xEnd - DIVERTER.xStart;
  const dy = DIVERTER.yEnd - DIVERTER.yStart;
  const lenX = Math.hypot(spanX, dy);
  const slopeAng = Math.atan2(dy, spanX);
  const cx = (DIVERTER.xStart + DIVERTER.xEnd) * 0.5;
  const cy = (DIVERTER.yStart + DIVERTER.yEnd) * 0.5;

  // Tapered machined brass floor plate
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-lenX * 0.5, -DIVERTER.halfWidthStart - 0.04);
  floorShape.lineTo(lenX * 0.5, -DIVERTER.halfWidthEnd - 0.04);
  floorShape.lineTo(lenX * 0.5, DIVERTER.halfWidthEnd + 0.04);
  floorShape.lineTo(-lenX * 0.5, DIVERTER.halfWidthStart + 0.04);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.07, bevelEnabled: false });
  floorGeo.rotateX(Math.PI * 0.5);
  const floorMesh = new THREE.Mesh(floorGeo, mat.darkSteel);
  floorMesh.position.set(cx, cy - MARBLE_RADIUS, DIVERTER.zCenter);
  floorMesh.rotation.z = slopeAng;
  floorMesh.castShadow = true;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Flaring crystal glass side walls + brass edge rails
  const wallH = 0.46;
  for (const side of [-1, 1]) {
    const p1 = new THREE.Vector3(DIVERTER.xStart, DIVERTER.yStart - MARBLE_RADIUS, DIVERTER.zCenter + side * DIVERTER.halfWidthStart);
    const p2 = new THREE.Vector3(DIVERTER.xEnd, DIVERTER.yEnd - MARBLE_RADIUS, DIVERTER.zCenter + side * DIVERTER.halfWidthEnd);
    const segLen = p1.distanceTo(p2);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen, wallH, 0.025), mat.railGlass);
    wall.position.set(mid.x, mid.y + wallH * 0.5, mid.z);
    const yaw = -Math.atan2(p2.z - p1.z, p2.x - p1.x);
    wall.rotation.order = 'YXZ';
    wall.rotation.y = yaw;
    wall.rotation.z = slopeAng;
    wall.renderOrder = 4;
    group.add(wall);
  }

  // Clear glass top cover over diverter chamber
  const topCover = new THREE.Mesh(new THREE.BoxGeometry(lenX * 0.94, 0.022, DIVERTER.halfWidthEnd * 1.7), mat.railGlass);
  topCover.position.set(cx, cy + 0.34, DIVERTER.zCenter);
  topCover.rotation.z = slopeAng;
  topCover.renderOrder = 5;
  group.add(topCover);

  // Downstream brass apex splitter wedge
  const pivY = DIVERTER.yStart + dy * ((DIVERTER.pivotX - DIVERTER.xStart) / spanX);
  const apex = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.075), mat.brassTurned);
  apex.position.set((DIVERTER.pivotX + DIVERTER.xEnd) * 0.5, pivY - 0.04, DIVERTER.zCenter);
  apex.castShadow = true;
  group.add(apex);

  // Pivoting burnished-copper diverter vane!
  const vanePivot = new THREE.Group();
  vanePivot.position.set(DIVERTER.pivotX, pivY - 0.03, DIVERTER.zCenter);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.56, 18), mat.brassTurned);
  hub.position.y = 0.04;
  hub.castShadow = true;
  vanePivot.add(hub);

  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(DIVERTER.vaneLength, 0.34, DIVERTER.vaneThickness * 1.6),
    mat.copper
  );
  blade.position.set(-DIVERTER.vaneLength * 0.5, 0, 0);
  blade.castShadow = true;
  vanePivot.add(blade);

  // Decorative top crank arm showing oscillating linkage above the glass roof
  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.07), mat.brass);
  crank.position.set(0.14, 0.34, 0);
  crank.castShadow = true;
  vanePivot.add(crank);

  group.add(vanePivot);

  // Structural support column from diverter down to plinth
  const colH = cy - MARBLE_RADIUS - 0.05;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, colH, 16), mat.gunmetal);
  col.position.set(cx, colH * 0.5, DIVERTER.zCenter);
  col.castShadow = true;
  group.add(col);

  root.add(group);

  return (simTime) => {
    // In physicsEngine: tipX = pivotX - cos(ang)*L, tipZ = pivotZ + sin(ang)*L.
    // Under Three.js rotation.y = +ang, local (-L, 0, 0) maps to (-L cos(ang), 0, +L sin(ang))! Exact match!
    vanePivot.rotation.y = DIVERTER.angleAt(simTime);
  };
}

function buildSpiralColumn(root, mat) {
  const cx = 3.40;
  const cz = -1.40;
  const group = new THREE.Group();
  group.name = 'GrandSpiralTower';
  group.position.set(cx, 0, cz);

  // Central fluted architectural gunmetal & brass pylon
  const colH = 8.65;
  const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, colH, 24), mat.gunmetal);
  pylon.position.y = colH * 0.5;
  pylon.castShadow = true;
  pylon.receiveShadow = true;
  group.add(pylon);

  // Decorative stepped brass rings & crown spire finial
  for (const ry of [0.55, 2.6, 4.65, 6.7, 8.55]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 24), mat.brassTurned);
    ring.position.y = ry;
    ring.castShadow = true;
    group.add(ring);
  }
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 24), mat.brass);
  spire.position.y = colH + 0.36;
  spire.castShadow = true;
  group.add(spire);

  // Radial cantilevered brass bracket arms supporting the 2.25-turn spiral every 60 degrees
  const spiralTrack = TRACKS.find((t) => t.id === 'routeA_spiral');
  if (spiralTrack) {
    const frames = spiralTrack.frames;
    const armCount = 13;
    for (let i = 0; i < armCount; i++) {
      const idx = Math.round((i / (armCount - 1)) * (frames.length - 1));
      const f = frames[idx];
      const dx = f.p.x - cx;
      const dz = f.p.z - cz;
      const armLen = Math.hypot(dx, dz) - 0.12;
      const ang = Math.atan2(dz, dx);
      const yArm = f.p.y - MARBLE_RAIL_LIFT - 0.07;

      const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.065, 0.075), mat.brass);
      arm.position.set(Math.cos(ang) * (armLen * 0.5 + 0.1), yArm, Math.sin(ang) * (armLen * 0.5 + 0.1));
      arm.rotation.y = -ang;
      arm.castShadow = true;
      arm.receiveShadow = true;
      group.add(arm);

      // Diagonal underside strut brace for authentic architectural bridge feel
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.95, 10), mat.gunmetal);
      brace.position.set(Math.cos(ang) * 0.62, yArm - 0.34, Math.sin(ang) * 0.62);
      brace.rotation.y = -ang;
      brace.rotation.z = -0.82;
      brace.castShadow = true;
      group.add(brace);
    }
  }

  root.add(group);
}

function buildVortexAssembly(root, mat) {
  const group = new THREE.Group();
  group.name = 'VortexFunnelAssembly';
  group.position.set(VORTEX.x, 0, VORTEX.z);

  // TRUE REFRACTIVE CRYSTAL GLASS VORTEX FUNNEL!
  const funnelMesh = new THREE.Mesh(createVortexFunnelGeometry(VORTEX), mat.heroGlass);
  funnelMesh.renderOrder = 2;
  group.add(funnelMesh);

  // Gleaming brushed-brass upper trim ring & lower mounting collar around the glass bowl
  const outerTrim = new THREE.Mesh(
    new THREE.TorusGeometry(VORTEX.rimRadius + 0.06, 0.052, 16, 72),
    mat.brassTurned
  );
  outerTrim.rotation.x = Math.PI * 0.5;
  outerTrim.position.y = VORTEX.collarTopY - 0.02;
  outerTrim.castShadow = true;
  group.add(outerTrim);

  const lowerRing = new THREE.Mesh(
    new THREE.TorusGeometry(VORTEX.rimRadius + 0.08, 0.065, 16, 64),
    mat.gunmetal
  );
  lowerRing.rotation.x = Math.PI * 0.5;
  lowerRing.position.y = VORTEX.surfaceY(VORTEX.rimRadius) - 0.08;
  lowerRing.castShadow = true;
  group.add(lowerRing);

  // Throat brass ring encircling the vortex exit hole
  const throatRing = new THREE.Mesh(
    new THREE.TorusGeometry(VORTEX.holeRadius + 0.05, 0.042, 14, 36),
    mat.brass
  );
  throatRing.rotation.x = Math.PI * 0.5;
  throatRing.position.y = VORTEX.yHole - 0.04;
  throatRing.castShadow = true;
  group.add(throatRing);

  // 3 sculpted architectural tripod legs anchoring the vortex funnel to the slate plinth
  const legTopY = VORTEX.surfaceY(VORTEX.rimRadius) - 0.08;
  const legAngles = [Math.PI * 0.18, Math.PI * 0.85, -Math.PI * 0.52];
  for (const ang of legAngles) {
    const rTop = VORTEX.rimRadius + 0.08;
    const rBot = VORTEX.rimRadius + 0.25;
    const pTop = new THREE.Vector3(Math.cos(ang) * rTop, legTopY, Math.sin(ang) * rTop);
    const pBot = new THREE.Vector3(Math.cos(ang) * rBot, 0, Math.sin(ang) * rBot);
    const legLen = pTop.distanceTo(pBot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, legLen, 14), mat.gunmetal);
    leg.position.copy(pTop).add(pBot).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pTop.clone().sub(pBot).normalize());
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.08, 16), mat.brassTurned);
    foot.position.set(pBot.x, 0.04, pBot.z);
    foot.castShadow = true;
    group.add(foot);
  }

  // Sculpted Burnished-Brass Catch Cup directly beneath the vortex exit hole!
  const cup = VORTEX.catchCup;
  const cupGroup = new THREE.Group();
  cupGroup.position.set(0, cup.y - MARBLE_RADIUS, 0);

  // Sloped saucer disk floor
  const cupFloor = new THREE.Mesh(new THREE.CylinderGeometry(cup.radius, cup.radius * 0.9, 0.08, 32), mat.brassTurned);
  cupFloor.rotation.z = -cup.exitDirX * 0.30;
  cupFloor.rotation.x = cup.exitDirZ * 0.30;
  cupFloor.castShadow = true;
  cupFloor.receiveShadow = true;
  cupGroup.add(cupFloor);

  // Open-arc curved brass catch rim (leaves the exit facing routeA_return wide open!)
  const exitAng = Math.atan2(cup.exitDirZ, cup.exitDirX);
  const gapHalf = 0.72;
  const arcLen = Math.PI * 2 - gapHalf * 2;
  const cupRim = new THREE.Mesh(
    new THREE.CylinderGeometry(cup.radius + 0.02, cup.radius + 0.02, cup.wallHeight, 36, 1, true, 0, arcLen),
    mat.brass
  );
  // Three.js CylinderGeometry theta=0 starts at +Z and sweeps toward +X!
  // Map world exit direction (cos exitAng, sin exitAng) to CylinderGeometry start angle:
  const cylExitTheta = Math.atan2(cup.exitDirX, cup.exitDirZ);
  cupRim.rotation.y = cylExitTheta + gapHalf;
  cupRim.position.y = cup.wallHeight * 0.5;
  cupRim.castShadow = true;
  cupRim.receiveShadow = true;
  cupGroup.add(cupRim);

  // Central pedestal supporting the Catch Cup from the plinth
  const cupPedH = cup.y - MARBLE_RADIUS - 0.04;
  const cupPed = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, cupPedH, 18), mat.gunmetal);
  cupPed.position.y = -cupPedH * 0.5;
  cupPed.castShadow = true;
  cupGroup.add(cupPed);

  group.add(cupGroup);
  root.add(group);
}

function buildObstacleBoard(root, mat) {
  const B = OBSTACLE_BOARD;
  const boardGroup = new THREE.Group();
  boardGroup.name = 'ObstacleBoard';

  // Local right-handed basis: +X = uHat, +Y = vHat (down-slope), +Z = -wHat (into board!)
  // So marbles sit at z = 0, brass plate is at z = +MARBLE_RADIUS, glass top cover at z = -0.34!
  const m4 = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(B.uHat.x, B.uHat.y, B.uHat.z),
    new THREE.Vector3(B.vHat.x, B.vHat.y, B.vHat.z),
    new THREE.Vector3(-B.wHat.x, -B.wHat.y, -B.wHat.z)
  );
  boardGroup.position.set(B.origin.x, B.origin.y, B.origin.z);
  boardGroup.quaternion.setFromRotationMatrix(m4);

  const halfW = B.width * 0.5;
  const plateZ = MARBLE_RADIUS;

  // Tapered machined dark-steel deck plate matching the straight upper + V-funnel lower outline
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-halfW - 0.05, -0.06);
  deckShape.lineTo(halfW + 0.05, -0.06);
  deckShape.lineTo(halfW + 0.05, B.funnelVStart);
  deckShape.lineTo(B.exitHalfWidth + 0.05, B.length + 0.04);
  deckShape.lineTo(-B.exitHalfWidth - 0.05, B.length + 0.04);
  deckShape.lineTo(-halfW - 0.05, B.funnelVStart);
  deckShape.closePath();

  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  const deckMesh = new THREE.Mesh(deckGeo, mat.darkSteel);
  deckMesh.position.z = plateZ;
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  boardGroup.add(deckMesh);

  // Subtle decorative brass inlay strips across the obstacle deck
  for (const vy of [0.55, 1.35, 2.05]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(B.width - 0.24, 0.025, 0.012), mat.brass);
    strip.position.set(0, vy, plateZ - 0.004);
    boardGroup.add(strip);
  }

  // Crystal glass side walls + brass V-funnel cheek rails + upper backstop cheeks
  const wallH = 0.58;
  const wallZ = plateZ - wallH * 0.5;
  for (const sgn of [-1, 1]) {
    // Upper straight glass wall
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, B.funnelVStart + 0.04, wallH), mat.railGlass);
    sideGlass.position.set(sgn * (halfW + 0.02), B.funnelVStart * 0.5, wallZ);
    sideGlass.renderOrder = 4;
    boardGroup.add(sideGlass);

    // Brass top trim edge on glass wall
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.055, B.funnelVStart + 0.06, 0.045), mat.brass);
    trim.position.set(sgn * (halfW + 0.02), B.funnelVStart * 0.5, plateZ - wallH);
    trim.castShadow = true;
    boardGroup.add(trim);

    // Angled solid brass V-funnel lower cheeks
    const du = halfW - B.exitHalfWidth;
    const dv = B.length - B.funnelVStart;
    const fLen = Math.hypot(du, dv);
    const fAng = Math.atan2(du, dv);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.065, fLen, wallH * 0.88), mat.brassTurned);
    cheek.position.set(
      sgn * (halfW + B.exitHalfWidth) * 0.5,
      (B.funnelVStart + B.length) * 0.5,
      plateZ - wallH * 0.44
    );
    cheek.rotation.z = sgn * fAng;
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    boardGroup.add(cheek);

    // Upper backstop glass wings flanking the entrance mouth
    const wingW = halfW - 0.30;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.045, wallH * 0.85), mat.railGlass);
    wing.position.set(sgn * (0.30 + wingW * 0.5), -0.02, plateZ - wallH * 0.425);
    wing.renderOrder = 4;
    boardGroup.add(wing);
  }

  // Sleek slim crystal-glass protective top retainer strips (lets direct shadows & light pour onto the brass pinwheels!)
  const glassCanopy = new THREE.Mesh(new THREE.BoxGeometry(B.width + 0.02, B.funnelVStart - 0.25, 0.024), mat.railGlass);
  glassCanopy.position.set(0, B.funnelVStart * 0.5 + 0.08, -0.35);
  glassCanopy.renderOrder = 5;
  boardGroup.add(glassCanopy);

  // 3 Polished Chrome Deflector Pegs with Turned Brass Collars
  for (const peg of B.pegs) {
    const pegMesh = new THREE.Mesh(new THREE.CylinderGeometry(peg.radius, peg.radius, 0.44, 20), mat.chrome);
    pegMesh.rotation.x = Math.PI * 0.5;
    pegMesh.position.set(peg.u, peg.v, plateZ - 0.22);
    pegMesh.castShadow = true;
    boardGroup.add(pegMesh);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(peg.radius * 1.45, peg.radius * 1.6, 0.06, 20), mat.brassTurned);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(peg.u, peg.v, plateZ - 0.03);
    boardGroup.add(collar);
  }

  // 3 Geared Rotating Brass Pinwheel Obstacles + Exact Meshing Rear Drive Gears!
  const spinnerGroups = [];
  for (let i = 0; i < B.spinners.length; i++) {
    const sp = B.spinners[i];
    const spGroup = new THREE.Group();
    spGroup.position.set(sp.u, sp.v, 0);

    // Front pinwheel hub + rounded brass paddles (sitting in marble plane z = 0..plateZ)
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(sp.hubRadius, sp.hubRadius, 0.46, 22), mat.brassTurned);
    hub.rotation.x = Math.PI * 0.5;
    hub.position.z = plateZ - 0.23;
    hub.castShadow = true;
    spGroup.add(hub);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(sp.hubRadius * 0.8, 16, 12), mat.copper);
    cap.position.z = plateZ - 0.46;
    spGroup.add(cap);

    const bladeStep = (Math.PI * 2) / sp.blades;
    for (let b = 0; b < sp.blades; b++) {
      const ang = b * bladeStep;
      const bladeWrap = new THREE.Group();
      bladeWrap.rotation.z = ang;

      const paddle = new THREE.Mesh(
        new THREE.BoxGeometry(sp.bladeLength, sp.bladeRadius * 2.0, 0.34),
        i === 2 ? mat.copper : mat.brass
      );
      paddle.position.set(sp.bladeLength * 0.5, 0, plateZ - 0.19);
      paddle.castShadow = true;
      bladeWrap.add(paddle);

      // Rounded tip cylinder matching capsule physics collider!
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(sp.bladeRadius, sp.bladeRadius, 0.34, 12), mat.chrome);
      tip.rotation.x = Math.PI * 0.5;
      tip.position.set(sp.bladeLength, 0, plateZ - 0.19);
      tip.castShadow = true;
      bladeWrap.add(tip);

      spGroup.add(bladeWrap);
    }

    // Rear drive axle & visible meshing involute spur gear directly behind the deck plate!
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 14), mat.chrome);
    axle.rotation.x = Math.PI * 0.5;
    axle.position.z = plateZ + 0.18;
    spGroup.add(axle);

    const rearGear = new THREE.Mesh(
      createSpurGearGeometry(sp.teeth, sp.module, 0.14),
      i === 1 ? mat.copper : mat.brassTurned
    );
    rearGear.position.z = plateZ + 0.25;
    rearGear.castShadow = true;
    rearGear.receiveShadow = true;
    spGroup.add(rearGear);

    boardGroup.add(spGroup);
    spinnerGroups.push({ group: spGroup, sp });
  }

  // Two twin dark-steel architectural stanchions supporting the upper corners of the board to plinth
  for (const sgn of [-1, 1]) {
    const worldPt = B.localToWorld(sgn * (halfW - 0.08), 0.32, -plateZ - 0.10);
    const legH = worldPt.y;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.085, legH, 16), mat.gunmetal);
    leg.position.set(worldPt.x, legH * 0.5, worldPt.z);
    leg.castShadow = true;
    leg.receiveShadow = true;
    root.add(leg);

    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.08, 16), mat.brassTurned);
    foot.position.set(worldPt.x, 0.04, worldPt.z);
    root.add(foot);
  }

  root.add(boardGroup);

  return (simTime) => {
    for (let i = 0; i < spinnerGroups.length; i++) {
      const { group, sp } = spinnerGroups[i];
      group.rotation.z = sp.phase + sp.omega * simTime;
    }
  };
}

function buildRampGate(root, mat) {
  const G = RAMP_GATE;
  const group = new THREE.Group();
  group.name = 'OverheadRampGate';
  group.position.set(G.x, G.y, G.z);

  // Sleek brass & gunmetal archway straddling Tier 2 ramp
  for (const sgn of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.72, 12), mat.gunmetal);
    post.position.set(0, -0.26, sgn * 0.34);
    post.castShadow = true;
    group.add(post);

    const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 16), mat.brassTurned);
    bearing.rotation.x = Math.PI * 0.5;
    bearing.position.set(0, 0, sgn * 0.34);
    group.add(bearing);
  }

  // Rotating 4-blade turnstile rotor
  const rotor = new THREE.Group();
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.84, 16), mat.chrome);
  axle.rotation.x = Math.PI * 0.5;
  rotor.add(axle);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(G.hubRadius, G.hubRadius, 0.44, 18), mat.brassTurned);
  hub.rotation.x = Math.PI * 0.5;
  hub.castShadow = true;
  rotor.add(hub);

  const step = (Math.PI * 2) / G.blades;
  for (let b = 0; b < G.blades; b++) {
    const bw = new THREE.Group();
    bw.rotation.z = b * step;
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(G.bladeLength, G.bladeRadius * 1.9, 0.42), mat.copper);
    paddle.position.x = G.bladeLength * 0.5;
    paddle.castShadow = true;
    bw.add(paddle);
    rotor.add(bw);
  }

  // Small decorative pinion gear on the front face of the turnstile axle
  const sideGear = new THREE.Mesh(createSpurGearGeometry(14, 0.032, 0.07, { spokes: false }), mat.brass);
  sideGear.position.z = 0.40;
  sideGear.castShadow = true;
  rotor.add(sideGear);

  group.add(rotor);
  root.add(group);

  return (simTime) => {
    rotor.rotation.z = G.omega * simTime;
  };
}

function buildFerrisWheel(root, mat) {
  const W = FERRIS_WHEEL;
  const group = new THREE.Group();
  group.name = 'FerrisLiftWheel';
  group.position.set(W.x, W.y, W.z);

  // Heavy arched gunmetal A-frame pedestal anchoring the Ferris wheel axle down to the plinth
  const axleY = W.y;
  for (const dz of [-0.68, 0.68]) {
    const pTop = new THREE.Vector3(-0.34, 0, 0);
    const pBot = new THREE.Vector3(-0.42, -axleY, dz);
    const legLen = pTop.distanceTo(pBot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.088, legLen, 16), mat.gunmetal);
    leg.position.copy(pTop).add(pBot).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pTop.clone().sub(pBot).normalize());
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
  }
  // Front-side slender axle brace on +X side (clears the bottom intake window!)
  const frontPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.072, axleY, 14), mat.gunmetal);
  frontPost.position.set(0.46, -axleY * 0.5, -0.35);
  frontPost.rotation.x = -0.14;
  frontPost.castShadow = true;
  group.add(frontPost);

  const hubBearing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.96, 24), mat.gunmetal);
  hubBearing.rotation.z = Math.PI * 0.5;
  hubBearing.castShadow = true;
  group.add(hubBearing);

  // Stationary outer curved transparent borosilicate glass retention shield!
  const arcSpan = W.shieldAngleMax - W.shieldAngleMin;
  const shieldPts = [];
  const segs = 36;
  const wHalf = W.halfWidth + 0.02;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const th = W.shieldAngleMin + (arcSpan * i) / segs;
    const z = Math.cos(th) * W.shieldRadius;
    const y = Math.sin(th) * W.shieldRadius;
    positions.push(-wHalf, y, z, wHalf, y, z);
    shieldPts.push({ y, z });
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 2;
    indices.push(a, b, b + 1, a, b + 1, a + 1);
  }
  const shieldGeo = new THREE.BufferGeometry();
  shieldGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shieldGeo.setIndex(indices);
  shieldGeo.computeVertexNormals();
  const shieldMesh = new THREE.Mesh(shieldGeo, mat.heroGlass);
  shieldMesh.renderOrder = 3;
  group.add(shieldMesh);

  // Brass mounting edge strips along the glass retention shield
  for (const sgn of [-1, 1]) {
    const curvePts = shieldPts.map((pt) => new THREE.Vector3(sgn * wHalf, pt.y, pt.z));
    const edgeTube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 40, 0.026, 8, false),
      mat.brass
    );
    edgeTube.castShadow = true;
    group.add(edgeTube);
  }

  // Stationary -X retaining brass back-plate arc & +X upper cheek arc
  const cheekGeo = new THREE.RingGeometry(0.84, W.shieldRadius + 0.01, 48, 1, -Math.PI * 0.58, Math.PI * 1.15);
  cheekGeo.rotateY(Math.PI * 0.5); // maps local (cos, sin) -> (z, y)! Wait: rotateY(+pi/2) maps +X -> -Z!
  // Let's use rotateY(-Math.PI * 0.5) so local +X maps to +Z, local +Y stays +Y!
  const cheekGeoFixed = new THREE.RingGeometry(0.86, W.shieldRadius, 48, 1, -Math.PI * 0.62, Math.PI * 1.25);
  cheekGeoFixed.rotateY(-Math.PI * 0.5);
  const backCheek = new THREE.Mesh(cheekGeoFixed, mat.railGlass);
  backCheek.position.x = -W.halfWidth;
  backCheek.renderOrder = 4;
  group.add(backCheek);

  // Rotating Wheel Rotor: twin spoked brass rims, inner drum collar, and 6 forked copper scoops!
  const rotor = new THREE.Group();

  // Inner brass drum collar
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, W.halfWidth * 1.85, 36), mat.brassTurned);
  drum.rotation.z = Math.PI * 0.5;
  drum.castShadow = true;
  drum.receiveShadow = true;
  rotor.add(drum);

  // Twin spoked brass rim rings at x = ±(halfWidth - 0.02)
  const rimGeo = new THREE.TorusGeometry(W.rimRadius, 0.048, 14, 56);
  rimGeo.rotateY(Math.PI * 0.5);
  for (const sgn of [-1, 1]) {
    const rim = new THREE.Mesh(rimGeo, mat.brass);
    rim.position.x = sgn * (W.halfWidth - 0.02);
    rim.castShadow = true;
    rotor.add(rim);
  }

  // Central polished chrome drive axle extending to the left ring gear
  const wheelAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.15, 18), mat.chrome);
  wheelAxle.rotation.z = Math.PI * 0.5;
  wheelAxle.position.x = -0.14;
  wheelAxle.castShadow = true;
  rotor.add(wheelAxle);

  // 6 Spoke struts + 6 Forked Burnished-Copper Scoop Cradles (matching exact physics angle!)
  const scoopStep = (Math.PI * 2) / W.scoopCount;
  for (let k = 0; k < W.scoopCount; k++) {
    const sk = k * scoopStep;
    const tipAng = sk + 0.16;

    // Twin radial brass spokes
    for (const sgn of [-1, 1]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.075, W.rimRadius - 0.12), mat.brassTurned);
      const midR = W.rimRadius * 0.5;
      spoke.position.set(sgn * (W.halfWidth - 0.02), Math.sin(sk) * midR, Math.cos(sk) * midR);
      spoke.rotation.x = -sk;
      spoke.castShadow = true;
      rotor.add(spoke);
    }

    // Twin-prong forked copper scoop cradle (leaves a clean central slot for the stationary brass discharge tongue!)
    const p1z = Math.cos(sk) * 0.90;
    const p1y = Math.sin(sk) * 0.90;
    const p2z = Math.cos(tipAng) * 1.48;
    const p2y = Math.sin(tipAng) * 1.48;
    const midY = (p1y + p2y) * 0.5;
    const midZ = (p1z + p2z) * 0.5;
    const scoopLen = Math.hypot(p2y - p1y, p2z - p1z);
    const bladeTilt = Math.atan2(p2y - p1y, p2z - p1z);

    for (const prongX of [-0.15, 0.15]) {
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, scoopLen), mat.copper);
      prong.position.set(prongX, midY, midZ);
      prong.rotation.x = -bladeTilt;
      prong.castShadow = true;
      prong.receiveShadow = true;
      rotor.add(prong);
    }

    // Outer tip crossbar linking the twin copper prongs
    const tipBar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.38, 12), mat.copper);
    tipBar.rotation.z = Math.PI * 0.5;
    tipBar.position.set(0, p2y, p2z);
    tipBar.castShadow = true;
    rotor.add(tipBar);
  }

  group.add(rotor);
  root.add(group);

  return (simTime) => {
    // Remember right-hand rule around +X: rotation.x = -theta lifts front (+Z) upward!
    rotor.rotation.x = -W.omega * simTime;
  };
}

function buildGearTrains(root, mat) {
  const gearGroup = new THREE.Group();
  gearGroup.name = 'HorologicalGearTrains';

  const animatedGears = [];
  const matLookup = {
    brass: mat.brassTurned,
    copper: mat.copper,
    steel: mat.chrome,
  };

  for (const g of GEARS) {
    const holder = new THREE.Group();
    holder.position.set(g.x, g.y, g.z);

    const meshMat = matLookup[g.material] || mat.brassTurned;
    const gearMesh = new THREE.Mesh(createSpurGearGeometry(g.teeth, g.module, g.thickness), meshMat);
    gearMesh.castShadow = true;
    gearMesh.receiveShadow = true;

    // Central turned hub collar on each gear
    const hubR = Math.min(g.module * g.teeth * 0.18, 0.24);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(hubR, hubR, g.thickness + 0.09, 20),
      g.material === 'steel' ? mat.brass : mat.gunmetal
    );
    hub.rotation.x = Math.PI * 0.5;
    hub.castShadow = true;
    gearMesh.add(hub);

    // Orient XY-plane spur gear into its exact layout plane (XZ or YZ)
    if (g.plane === 'XZ') {
      gearMesh.rotation.x = Math.PI * 0.5;
      // Add vertical axle pin down to plinth
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, g.y + 0.16, 16), mat.chrome);
      axle.position.set(g.x, (g.y + 0.16) * 0.5, g.z);
      axle.castShadow = true;
      gearGroup.add(axle);
    } else if (g.plane === 'YZ') {
      gearMesh.rotation.y = -Math.PI * 0.5;
      // Add horizontal pillow-block bearing pedestal for non-Ferris vertical gears
      if (g.id !== 'ferris_ring_gear') {
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 16), mat.chrome);
        axle.rotation.z = Math.PI * 0.5;
        axle.position.set(g.x + 0.06, g.y, g.z);
        gearGroup.add(axle);

        const standH = Math.max(0.1, g.y);
        const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, standH, 14), mat.gunmetal);
        stand.position.set(g.x + 0.18, standH * 0.5, g.z);
        stand.castShadow = true;
        gearGroup.add(stand);
      }
    }

    holder.add(gearMesh);
    gearGroup.add(holder);
    animatedGears.push({ holder, g });
  }

  // Stylized compact brass-and-gunmetal electric drive motor housing feeding the base gear train!
  const motorHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.72, 24), mat.gunmetal);
  motorHousing.position.set(-1.35, 0.36, -0.58);
  motorHousing.castShadow = true;
  motorHousing.receiveShadow = true;
  gearGroup.add(motorHousing);

  const motorCap = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.14, 24), mat.brassTurned);
  motorCap.position.set(-1.35, 0.76, -0.58);
  motorCap.castShadow = true;
  gearGroup.add(motorCap);

  root.add(gearGroup);

  return (simTime) => {
    for (let i = 0; i < animatedGears.length; i++) {
      const { holder, g } = animatedGears[i];
      const theta = g.phase + g.omega * simTime;
      if (g.plane === 'XZ') {
        holder.rotation.y = -theta;
      } else if (g.plane === 'YZ') {
        holder.rotation.x = -theta;
      }
    }
  };
}
