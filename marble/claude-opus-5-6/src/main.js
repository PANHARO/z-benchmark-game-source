import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { World } from './physics.js';
import { buildMachine, makeMaterials } from './machine.js';
import { Marbles } from './marbles.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { document.body.classList.add('nogl'); throw new Error('WebGL2 is unavailable'); }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
const HOME = new THREE.Vector3(0.3, 4.55, 0);
const HOME_DIR = new THREE.Vector3(0.36, 0.27, 1).normalize();

/* ------------------------------------------------------------- lighting */
const LOOKS = {
  day: { top: 0x2f424b, horizon: 0x91a5ab, low: 0x5f737b, env: 0.62, key: 0xffe9c8, keyI: 5.2, rimI: 0.9, shadow: 0.5, exposure: 0.82, bloom: 0.12 },
  night: { top: 0x07090d, horizon: 0x1a212b, low: 0x10151c, env: 0.26, key: 0xffcf96, keyI: 2.5, rimI: 0.55, shadow: 0.6, exposure: 0.95, bloom: 0.22 },
};
// A studio built from soft boxes, baked once into the reflection map.
function studioEnv() {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; void main(){ float h = normalize(p).y; vec3 c = mix(vec3(.30,.34,.38), vec3(.62,.70,.78), smoothstep(-.1,.9,h)); c = mix(vec3(.34,.33,.31), c, smoothstep(-.35,.02,h)); gl_FragColor = vec4(c,1.); }' }));
  s.add(dome);
  const soft = (x, y, z, w, h, i, col = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  soft(-11, 12, 9, 9, 5, 9, 0xfff3e2); soft(13, 7, 5, 2.2, 13, 7, 0xe6f0ff); soft(-14, 3, -5, 2.5, 12, 5); soft(2, 15, -7, 16, 2.4, 6); soft(4, 2, 16, 1.2, 9, 3);
  // black flags give metal the dark edges that make it read as metal
  soft(-6, 1, 14, 3, 14, 0.02); soft(12, 0, -9, 5, 14, 0.02); soft(-14, -1, 6, 3, 9, 0.03);
  const rt = pm.fromScene(s, 0.015, 0.1, 100); pm.dispose(); return rt.texture;
}
scene.environment = studioEnv();

const key = new THREE.DirectionalLight(0xffffff, 3);
key.position.set(-8.5, 17, 11.5); key.target.position.set(0.3, 2.6, 0); key.castShadow = true;
{ const n = matchMedia('(pointer: coarse)').matches ? 2048 : 4096; key.shadow.mapSize.set(n, n); } key.shadow.radius = 2.2; key.shadow.bias = -0.0003; key.shadow.normalBias = 0.018;
Object.assign(key.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 4, far: 42 });
const rim = new THREE.DirectionalLight(0xbfd6ff, 1); rim.position.set(9, 7, -12);
scene.add(key, key.target, rim);

const backdrop = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; void main(){ p = position; vec4 q = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = q.xyww; }',
  fragmentShader: `varying vec3 p; uniform vec3 top, horizon, low; float h(vec2 q){ return fract(sin(dot(q, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ float y = normalize(p).y; vec3 c = mix(horizon, top, smoothstep(0.0, 0.62, y)); c = mix(c, low, smoothstep(0.02, -0.55, y)); gl_FragColor = vec4(c + (h(gl_FragCoord.xy) - .5) / 200., 1.); }`,
}));
backdrop.frustumCulled = false; backdrop.renderOrder = -10; scene.add(backdrop);
const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.ShadowMaterial({ opacity: 0.3 }));
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.55; floor.receiveShadow = true; scene.add(floor);
const contact = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 0.5 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'varying vec2 u; uniform float k; void main(){ vec2 q = abs(u) * vec2(13., 7.5); float d = length(max(q - vec2(7., 2.), 0.)) - 1.9; gl_FragColor = vec4(0.,0.,0., k * exp(-max(d, 0.) * 1.5) * smoothstep(1., .7, max(abs(u.x), abs(u.y)))); }' }));
contact.rotation.x = -Math.PI / 2; contact.position.set(0.3, -0.545, 0); scene.add(contact);

/* -------------------------------------------------------------- content */
const mats = makeMaterials(), machine = buildMachine(mats), marbles = new Marbles(), world = new World(), sound = new Sound();
scene.add(machine.group, marbles.mesh);
let clock = 0;
world.onSpawn = (i) => marbles.spawned(world.id[i], clock);
world.onRemove = (i) => { if (world.id[i] === follow) setFollow(-1); marbles.removed(world, i); };
world.prefill(90);

/* ------------------------------------------------------------- pipeline */
const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.12, 0.35, 2.2);
composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, minDistance: 1.6, maxDistance: 64, maxPolarAngle: 1.54, zoomSpeed: 0.8, rotateSpeed: 0.75, autoRotate: !matchMedia('(prefers-reduced-motion: reduce)').matches, autoRotateSpeed: 0.35 });

let quality = Math.min(devicePixelRatio || 1, 2), W0 = 0, H0 = 0;
function resize() {
  W0 = innerWidth; H0 = innerHeight; camera.aspect = W0 / H0; camera.updateProjectionMatrix();
  renderer.setPixelRatio(quality); renderer.setSize(W0, H0, false); composer.setPixelRatio(quality); composer.setSize(W0, H0);
}
function homeView() { // frame the whole machine for any window shape, leaving room for the panel
  const tall = camera.aspect < 0.85, v = Math.tan((camera.fov * Math.PI) / 360), dist = Math.max(7.7 / v, (tall ? 7.6 : 10.6) / (v * camera.aspect));
  const dir = tall ? new THREE.Vector3(-1, 0.5, 0.8).normalize() : HOME_DIR; // a narrow screen looks along the machine
  const t = HOME.clone(); t.y -= W0 < 720 ? 2.2 : 1.0;
  return { pos: t.clone().addScaledVector(dir, Math.min(62, dist)), t };
}
addEventListener('resize', resize); resize();
{ const h = homeView(); camera.position.copy(h.pos); controls.target.copy(h.t); }

let look = 'day';
function setLook(name) {
  look = name; const L = LOOKS[name], u = backdrop.material.uniforms;
  u.top.value.set(L.top); u.horizon.value.set(L.horizon); u.low.value.set(L.low);
  scene.environmentIntensity = L.env; key.color.set(L.key); key.intensity = L.keyI; rim.intensity = L.rimI;
  floor.material.opacity = L.shadow; contact.material.uniforms.k.value = L.shadow * 1.3; renderer.toneMappingExposure = L.exposure; bloom.strength = L.bloom;
  document.documentElement.dataset.look = name; $('light').setAttribute('aria-pressed', name === 'night');
}

/* ------------------------------------------------------------- controls */
const state = { running: true, speed: 1 };
const GRAV = [[1.62, 'Moon'], [3.71, 'Mars'], [9.81, 'Earth'], [24.79, 'Jupiter']];
const LG = [Math.log(1.62), Math.log(24.79)];
const gToT = (g) => (Math.log(g) - LG[0]) / (LG[1] - LG[0]), tToG = (t) => Math.exp(LG[0] + t * (LG[1] - LG[0]));
const fill = (el) => el.style.setProperty('--f', (el.value - el.min) / (el.max - el.min));
function applyGravity(g) {
  for (const [v] of GRAV) if (Math.abs(gToT(g) - gToT(v)) < 0.018) g = v; // gentle detents
  world.gGoal = g; const el = $('gravity'); el.value = gToT(g) * 1000; fill(el);
  const n = GRAV.find(([v]) => v === g); $('gravityOut').textContent = `${g.toFixed(2)} m/s²`; el.setAttribute('aria-valuetext', `${g.toFixed(2)} metres per second squared${n ? ', ' + n[1] : ''}`);
  document.querySelectorAll('[data-g]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.g === g));
}
function applyCount(n) { world.setCount(n); $('count').value = n; $('countOut').textContent = n; fill($('count')); }
function applySpeed(s) { state.speed = s; $('speed').value = s; $('speedOut').textContent = `${s.toFixed(s < 1 ? 2 : 1)}×`; fill($('speed')); }
function setRunning(on) { state.running = on; const b = $('play'); b.classList.toggle('paused', !on); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); b.title = on ? 'Pause (Space)' : 'Play (Space)'; }
$('ticks').innerHTML = GRAV.map(([v, n]) => `<button type="button" data-g="${v}" style="--x:${gToT(v)}">${n}</button>`).join('');
$('ticks').addEventListener('click', (e) => { if (e.target.dataset.g) applyGravity(+e.target.dataset.g); });
$('gravity').addEventListener('input', (e) => applyGravity(tToG(e.target.value / 1000)));
$('count').addEventListener('input', (e) => applyCount(+e.target.value));
$('speed').addEventListener('input', (e) => applySpeed(+e.target.value));

let follow = -1, tween = null;
const tmp = new THREE.Vector3(), prev = new THREE.Vector3();
const indexOf = (id) => { for (let i = 0; i < world.n; i++) if (world.id[i] === id) return i; return -1; };
function setFollow(id) {
  follow = id; $('follow').setAttribute('aria-pressed', id >= 0); controls.enablePan = id < 0;
  if (id >= 0) { controls.autoRotate = false; tween = null; const i = indexOf(id); prev.copy(controls.target); followDist = Math.min(camera.position.distanceTo(controls.target), 5.5); }
}
let followDist = 5;
function goHome() { setFollow(-1); const h = homeView(); tween = { k: 0, p0: camera.position.clone(), t0: controls.target.clone(), pos: h.pos, t1: h.t }; }
function followAny() {
  if (follow >= 0) return goHome();
  let best = -1, bs = -1; // pick a lively marble high on the machine
  for (let i = 0; i < world.n; i++) { const s = Math.hypot(world.vx[i], world.vy[i], world.vz[i]) * (world.py[i] > 5 ? 1 : 0.3) * (Math.hypot(world.px[i], world.pz[i]) < 0.6 ? 0.1 : 1); if (s > bs) { bs = s; best = i; } }
  if (best >= 0) setFollow(world.id[best]);
}
function toggleSound() { const on = sound.toggle(); $('sound').setAttribute('aria-pressed', on); }
$('play').onclick = () => setRunning(!state.running);
$('follow').onclick = followAny; $('sound').onclick = toggleSound; $('home').onclick = goHome;
$('light').onclick = () => setLook(look === 'day' ? 'night' : 'day');
const hide = (h) => { document.body.classList.toggle('bare', h); }; $('hide').onclick = () => hide(true); $('show').onclick = () => { hide(false); $('hide').focus(); };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase();
  if (k === ' ') { if (e.target.tagName === 'BUTTON') return; e.preventDefault(); setRunning(!state.running); }
  else if (k === 'f') followAny(); else if (k === 'm') toggleSound(); else if (k === 'l') $('light').click(); else if (k === 'r') goHome();
  else if (k === 'h') hide(!document.body.classList.contains('bare')); else if (k === 'escape' && follow >= 0) goHome();
});

let down = null; const hint = $('hint');
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, performance.now()]; controls.autoRotate = false; tween = null; hint.classList.add('gone'); canvas.classList.add('grab'); });
addEventListener('pointerup', () => canvas.classList.remove('grab'));
canvas.addEventListener('wheel', () => { controls.autoRotate = false; tween = null; hint.classList.add('gone'); }, { passive: true });
canvas.addEventListener('pointerup', (e) => { // click a marble to ride along
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || performance.now() - down[2] > 400) return;
  let best = 26, id = -1;
  for (let i = 0; i < world.n; i++) { tmp.set(world.px[i], world.py[i], world.pz[i]).project(camera); if (tmp.z > 1) continue; const d = Math.hypot((tmp.x * 0.5 + 0.5) * W0 - e.clientX, (-tmp.y * 0.5 + 0.5) * H0 - e.clientY); if (d < best) { best = d; id = world.id[i]; } }
  if (id >= 0) setFollow(id);
});

/* ----------------------------------------------------------------- loop */
let last = performance.now(), acc = 0, frames = 0, slow = 0;
const stats = { fps: 0, physMs: 0 };
function adapt(ms) { // step resolution down if the GPU cannot hold a smooth rate
  acc += ms; if (++frames < 50) return; const avg = acc / frames; stats.fps = 1000 / avg; acc = frames = 0;
  if (avg > 21 && document.visibilityState === 'visible') { if (++slow >= 2) { slow = 0; if (quality > 0.8) { quality = Math.max(0.75, quality * 0.8); resize(); } else if (key.shadow.mapSize.x > 2048) { key.shadow.mapSize.set(2048, 2048); key.shadow.map?.dispose(); key.shadow.map = null; bloom.enabled = false; } } } else slow = 0;
}
function frame(now) {
  requestAnimationFrame(frame);
  const raw = now - last; last = now; const dt = Math.min(0.05, Math.max(0.001, raw / 1000)); if (raw < 200) adapt(raw);
  clock += dt;
  if (state.running) {
    const t0 = performance.now(); const did = world.advance(dt * state.speed, 11); stats.physMs += (performance.now() - t0 - stats.physMs) * 0.05;
    machine.update(world, did); sound.play(world.events, world);
  }
  world.events.length = 0;
  marbles.sync(world, clock, dt);
  if (follow >= 0) {
    const i = indexOf(follow);
    if (i >= 0) { // translate camera and target together so orbiting still works while riding
      tmp.set(world.px[i], world.py[i], world.pz[i]); const k = 1 - Math.exp(-dt * 7);
      const d = tmp.sub(controls.target).multiplyScalar(k); controls.target.add(d); camera.position.add(d);
      if (followDist > 0) { const o = camera.position.clone().sub(controls.target), l = o.length(); if (l > followDist + 0.05) camera.position.copy(controls.target).add(o.multiplyScalar((l + (followDist - l) * (1 - Math.exp(-dt * 3))) / l)); else followDist = 0; }
    }
  } else if (tween) {
    tween.k = Math.min(1, tween.k + dt / 1.3); const e = 1 - (1 - tween.k) ** 4; camera.position.lerpVectors(tween.p0, tween.pos, e); controls.target.lerpVectors(tween.t0, tween.t1, e); if (tween.k >= 1) tween = null;
  } else controls.target.clamp(tmp.set(-9, -0.5, -5), prev.set(9.5, 11, 5));
  controls.update(dt);
  if (camera.position.y < 0.05) camera.position.y = 0.05;
  composer.render(dt);
}
applyGravity(9.81); applyCount(90); applySpeed(1); setRunning(true); setLook('day');
machine.update(world, 0);
setTimeout(() => hint.classList.add('gone'), 9000);
requestAnimationFrame((t) => { last = t; frame(t); document.body.classList.add('ready'); });
window.__marble = { composer, world, stats, camera, controls, renderer, setLook, applyGravity, applyCount, applySpeed, setFollow, get quality() { return quality; } };
