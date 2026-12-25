// Chronos IV — Interactive 3D Kinetic Marble Machine Simulator
// WebGL PBR renderer, real-time studio shadows, OrbitControls + presets,
// 360Hz physics loop, acoustic synthesizer, and minimalist HUD bindings.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MarblePhysicsEngine } from './physics/physicsEngine.js';
import { createStudioEnvironment, createMaterials } from './scene/materials.js';
import { buildMarbleMachine } from './scene/machineBuilder.js';
import { SoundEngine } from './audio/soundEngine.js';

// ---------------------------------------------------------------------------
// 1. RENDERER, SCENE & STUDIO ATMOSPHERE
// ---------------------------------------------------------------------------
const container = document.getElementById('canvas-container');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07090e);
scene.fog = new THREE.FogExp2(0x07090e, 0.026);

// Procedural HDR-like studio light-box reflections for realistic brass, chrome & borosilicate glass
scene.environment = createStudioEnvironment(renderer);

// ---------------------------------------------------------------------------
// 2. CAMERA & DAMPED INTERACTIVE ORBIT CONTROLS
// ---------------------------------------------------------------------------
const camera = new THREE.PerspectiveCamera(41, window.innerWidth / window.innerHeight, 0.15, 120);
camera.position.set(11.4, 9.0, 15.6);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.85, 4.35, 0.25);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 3.2;
controls.maxDistance = 34;
controls.maxPolarAngle = Math.PI * 0.495; // Keep camera gracefully above studio floor
controls.autoRotate = false;
controls.autoRotateSpeed = 0.55;
controls.update();

// Curated architectural camera presets (framed cleanly clear of HUD panels!)
const CAMERA_PRESETS = {
  overview: { pos: new THREE.Vector3(11.4, 9.0, 15.6), target: new THREE.Vector3(0.85, 4.35, 0.25) },
  screw: { pos: new THREE.Vector3(-9.2, 6.8, 4.6), target: new THREE.Vector3(-3.6, 5.1, -1.3) },
  vortex: { pos: new THREE.Vector3(7.6, 7.2, 7.6), target: new THREE.Vector3(3.65, 3.55, 1.85) },
  obstacles: { pos: new THREE.Vector3(-0.35, 10.6, 6.8), target: new THREE.Vector3(-0.45, 7.05, 1.75) },
  ferris: { pos: new THREE.Vector3(-8.2, 3.9, 6.2), target: new THREE.Vector3(-3.65, 2.55, 1.35) },
};

let activeCameraMode = 'overview';
let cameraTransition = null;
let followMarbleId = null;

function flyToPreset(name) {
  activeCameraMode = name;
  updateCameraPills(name);

  if (name === 'follow') {
    cameraTransition = null;
    // Pick a lively marble high on the circuit to follow
    if (physics.marbles.length > 0) {
      const sorted = [...physics.marbles].sort((a, b) => b.y - a.y);
      followMarbleId = sorted[Math.floor(sorted.length * 0.25)].id;
    }
    controls.autoRotate = false;
    syncAutoOrbitButton();
    return;
  }

  followMarbleId = null;
  const preset = CAMERA_PRESETS[name];
  if (!preset) return;
  cameraTransition = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: preset.pos.clone(),
    endTarget: preset.target.clone(),
    progress: 0,
  };
}

// Cancel automated preset transition or follow-cam seamlessly when the user takes manual control
controls.addEventListener('start', () => {
  cameraTransition = null;
  if (activeCameraMode === 'follow') {
    followMarbleId = null;
    activeCameraMode = 'custom';
    updateCameraPills('');
  }
});

// ---------------------------------------------------------------------------
// 3. STUDIO 3-POINT + RIM REAL-TIME SHADOW LIGHTING RIG
// ---------------------------------------------------------------------------
// Soft sky/floor ambient bounce
const hemiLight = new THREE.HemisphereLight(0xd9e8ff, 0x1c1610, 0.52);
scene.add(hemiLight);

// Hero Key Directional Light (warm gallery spotlight casting razor-clean 2048px shadows)
const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.75);
keyLight.position.set(11, 18, 12);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 4;
keyLight.shadow.camera.far = 42;
keyLight.shadow.camera.left = -9.5;
keyLight.shadow.camera.right = 9.5;
keyLight.shadow.camera.top = 11.5;
keyLight.shadow.camera.bottom = -4.5;
keyLight.shadow.bias = -0.00035;
keyLight.shadow.normalBias = 0.022;
keyLight.shadow.radius = 2.4;
scene.add(keyLight);

// Cool Architectural Fill Light (front-left) for metal specular contrast
const fillLight = new THREE.DirectionalLight(0xb2d2ff, 0.95);
fillLight.position.set(-14, 9, 10);
scene.add(fillLight);

// Warm Amber Rim Light (rear-right) making brass bevels & borosilicate glass glow
const rimLight = new THREE.DirectionalLight(0xffcb80, 1.45);
rimLight.position.set(10, 11, -13);
scene.add(rimLight);

// Dedicated warm gallery accent point lights near the Vortex Funnel & Obstacle Board
const vortexAccent = new THREE.PointLight(0xffe6bc, 3.2, 13, 1.7);
vortexAccent.position.set(4.5, 6.2, 4.6);
scene.add(vortexAccent);

const screwAccent = new THREE.PointLight(0xd4ebff, 2.6, 13, 1.7);
screwAccent.position.set(-2.2, 6.5, 1.6);
scene.add(screwAccent);

// ---------------------------------------------------------------------------
// 4. BUILD PROCEDURAL MATERIALS, 3D MACHINE & 360HZ PHYSICS ENGINE
// ---------------------------------------------------------------------------
const soundEngine = new SoundEngine();
const materials = createMaterials();
const machine = buildMarbleMachine(scene, materials);

const state = {
  gravity: 9.8,
  marbleCount: 18,
  speed: 1.0,
  paused: false,
};

const physics = new MarblePhysicsEngine({
  gravity: state.gravity,
  marbleCount: state.marbleCount,
  onImpact: (intensity, kind) => soundEngine.playImpact(intensity, kind),
});

// Sync initial frame before first paint
machine.updateVisuals(physics.simTime, physics.marbles);

// ---------------------------------------------------------------------------
// 5. MINIMALIST HUD BINDINGS & KEYBOARD SHORTCUTS
// ---------------------------------------------------------------------------
const elFps = document.getElementById('stat-fps');
const elCycles = document.getElementById('stat-cycles');
const panelEl = document.getElementById('control-panel');
const btnCollapse = document.getElementById('btn-collapse');
const sliderGravity = document.getElementById('slider-gravity');
const valGravity = document.getElementById('val-gravity');
const sliderMarbles = document.getElementById('slider-marbles');
const valMarbles = document.getElementById('val-marbles');
const sliderSpeed = document.getElementById('slider-speed');
const valSpeed = document.getElementById('val-speed');
const btnPlay = document.getElementById('btn-play');
const playLabel = document.getElementById('play-label');
const btnReset = document.getElementById('btn-reset');
const btnOrbit = document.getElementById('btn-orbit');
const btnAudio = document.getElementById('btn-audio');
const camPills = document.querySelectorAll('.cam-pill');
const gravPresetBtns = document.querySelectorAll('.micro-btn');

function updateCameraPills(activeName) {
  camPills.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === activeName);
  });
}

function syncGravityPresets(val) {
  gravPresetBtns.forEach((btn) => {
    const presetVal = parseFloat(btn.dataset.gravity);
    btn.classList.toggle('active', Math.abs(presetVal - val) < 0.15);
  });
}

function setGravity(val) {
  state.gravity = val;
  physics.gravity = val;
  sliderGravity.value = val.toFixed(1);
  valGravity.textContent = `${val.toFixed(1)} m/s²`;
  syncGravityPresets(val);
}

function syncAutoOrbitButton() {
  btnOrbit.setAttribute('aria-pressed', String(controls.autoRotate));
}

sliderGravity.addEventListener('input', () => {
  setGravity(parseFloat(sliderGravity.value));
});

gravPresetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    setGravity(parseFloat(btn.dataset.gravity));
  });
});

sliderMarbles.addEventListener('input', () => {
  const count = parseInt(sliderMarbles.value, 10);
  state.marbleCount = count;
  valMarbles.textContent = String(count);
  physics.setMarbleCount(count);
});

sliderSpeed.addEventListener('input', () => {
  const spd = parseFloat(sliderSpeed.value);
  state.speed = spd;
  valSpeed.textContent = `${spd.toFixed(2)}×`;
});

btnPlay.addEventListener('click', () => {
  state.paused = !state.paused;
  playLabel.textContent = state.paused ? 'Resume' : 'Pause';
});

btnReset.addEventListener('click', () => {
  physics.reset(state.marbleCount);
  elCycles.textContent = '0';
});

btnOrbit.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  if (controls.autoRotate && activeCameraMode === 'follow') {
    followMarbleId = null;
    activeCameraMode = 'overview';
    updateCameraPills('overview');
  }
  syncAutoOrbitButton();
});

btnAudio.addEventListener('click', () => {
  const next = !soundEngine.enabled;
  soundEngine.setEnabled(next);
  btnAudio.setAttribute('aria-pressed', String(next));
  btnAudio.textContent = next ? 'Sound On' : 'Sound Off';
});

btnCollapse.addEventListener('click', () => {
  panelEl.classList.toggle('collapsed');
});

camPills.forEach((btn) => {
  btn.addEventListener('click', () => flyToPreset(btn.dataset.cam));
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    btnPlay.click();
  } else if (e.key === 'r' || e.key === 'R') {
    flyToPreset('overview');
  } else if (e.key === 'h' || e.key === 'H') {
    panelEl.classList.toggle('collapsed');
  } else if (e.key === 'f' || e.key === 'F') {
    flyToPreset(activeCameraMode === 'follow' ? 'overview' : 'follow');
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------------------------------------------------------------------------
// 6. MAIN ANIMATION LOOP
// ---------------------------------------------------------------------------
let lastTime = performance.now();
let fpsFrames = 0;
let fpsLastUpdate = lastTime;
const _followTarget = new THREE.Vector3();
const _followCamGoal = new THREE.Vector3();

function animate(now) {
  requestAnimationFrame(animate);

  const frameDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // Step 360Hz rigid-body physics
  if (!state.paused) {
    physics.step(frameDt, state.speed);
  }

  // Sync mechanical parts (screw, gears, diverter, pinwheels, Ferris wheel) + rolling marbles
  machine.updateVisuals(physics.simTime, physics.marbles);

  // Smooth eased camera preset transitions
  if (cameraTransition) {
    cameraTransition.progress = Math.min(1, cameraTransition.progress + frameDt * 1.9);
    const t = 1 - Math.pow(1 - cameraTransition.progress, 3); // Cubic ease-out
    camera.position.lerpVectors(cameraTransition.startPos, cameraTransition.endPos, t);
    controls.target.lerpVectors(cameraTransition.startTarget, cameraTransition.endTarget, t);
    if (cameraTransition.progress >= 1) {
      cameraTransition = null;
    }
  } else if (activeCameraMode === 'follow' && physics.marbles.length > 0) {
    let tracked = physics.marbles.find((m) => m.id === followMarbleId);
    if (!tracked) {
      tracked = physics.marbles[0];
      followMarbleId = tracked.id;
    }
    _followTarget.set(tracked.x, tracked.y, tracked.z);
    // Offset camera cleanly outward from sculpture center so marble is always framed nicely
    const outX = tracked.x * 0.55 + 2.4;
    const outZ = tracked.z * 0.55 + 4.2;
    _followCamGoal.set(tracked.x + outX * 0.72, tracked.y + 2.0, tracked.z + outZ * 0.72);
    const smooth = 1 - Math.exp(-3.6 * frameDt);
    controls.target.lerp(_followTarget, smooth);
    camera.position.lerp(_followCamGoal, smooth * 0.65);
  }

  controls.update();
  renderer.render(scene, camera);

  // Update lightweight HUD telemetry every 250ms
  fpsFrames++;
  if (now - fpsLastUpdate >= 250) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastUpdate));
    elFps.textContent = String(fps);
    elCycles.textContent = String(physics.totalCycles);
    fpsFrames = 0;
    fpsLastUpdate = now;
  }
}

// Expose read-only diagnostics handle for verification
window.__marbleSim = {
  getStats: () => ({
    simTime: physics.simTime,
    marbles: physics.marbles.length,
    totalCycles: physics.totalCycles,
    watchdogInterventions: physics.watchdogInterventions,
    gravity: physics.gravity,
    speed: state.speed,
  }),
  flyToPreset,
};

requestAnimationFrame(animate);
