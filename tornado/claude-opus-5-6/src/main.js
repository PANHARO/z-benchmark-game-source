import * as THREE from 'three';
import { U, initTextures, buildingMaterial, propMaterial, shardMaterial, groundMaterial, waterMaterial, skyMaterial, applyStorm } from './materials.js';
import { puffTexture } from './textures.js';
import { City } from './city.js';
import { Physics } from './physics.js';
import { Vortex, TornadoVisual, LEVELS } from './tornado.js';
import { Effects } from './effects.js';
import { Post } from './post.js';
import { Sound } from './audio.js';
import { UI, EF_COL, EF_WORD, LANDMARK, fmt, $ } from './ui.js';
import { WORLD, WATER_Y, HALF, PITCH, N, TAU, clamp, lerp, damp, smooth, sat, rnd, groundY, islandSdf } from './util.js';

const ROUND = 150, SCAR = 512, COMBO = [0, 25, 80, 200, 450, 900, 1600, 2600];
const KEY = 'touchdown.records.v1';
const loadRecords = () => { try { const r = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(r) ? r : []; } catch { return []; } };

class Game {
  constructor() {
    this.state = 'menu'; this.keys = new Set(); this.level = 0; this.progress = 0; this.score = 0; this.combo = 0; this.comboT = 0; this.comboMax = 3; this.time = ROUND; this.fireT = this.elecT = this.megaT = 0; this.cd = { surge: 0, shock: 0, bolt: 0, mega: 0 };
    const canvas = $('gl'), R = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping; this.maxPR = Math.min(window.devicePixelRatio || 1, 1.6); R.setPixelRatio(this.maxPR); R.setSize(innerWidth, innerHeight, false);
    initTextures(R); U.uSunDir.value.set(-.74, .47, .30).normalize();
    const S = (this.scene = new THREE.Scene()); S.fog = new THREE.FogExp2(0xffffff, .0012); this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 1, 2600);
    this.sun = new THREE.DirectionalLight(0xffffff, 4); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .35; S.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1); S.add(this.hemi);
    // sky, sea, land
    const skyG = new THREE.SphereGeometry(1000, 32, 20), sky = new THREE.Mesh(skyG, skyMaterial()); sky.renderOrder = -100; sky.frustumCulled = false; S.add(sky);
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(skyG, sky.material)); this.pmrem = new THREE.PMREMGenerator(R);
    const wg = new THREE.PlaneGeometry(5200, 5200); wg.rotateX(-Math.PI / 2); const water = new THREE.Mesh(wg, waterMaterial()); water.position.y = WATER_Y; S.add(water);
    const gg = new THREE.PlaneGeometry(WORLD, WORLD, 132, 132); gg.rotateX(-Math.PI / 2); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, groundY(p.getX(i), p.getZ(i))); gg.computeVertexNormals();
    this.scar = new Uint8Array(SCAR * SCAR); this.scarTex = new THREE.DataTexture(this.scar, SCAR, SCAR, THREE.RedFormat); this.scarTex.minFilter = this.scarTex.magFilter = THREE.LinearFilter; this.scarTex.needsUpdate = true; U.uScar.value = this.scarTex;
    const ground = new THREE.Mesh(gg, groundMaterial()); ground.receiveShadow = true; S.add(ground); this.hills();
    this.city = new City(S, buildingMaterial(false), propMaterial());
    const puff = puffTexture(U.uNoise.value); this.fx = new Effects(S, puff); this.snd = new Sound();
    this.tor = new Vortex(); this.tv = new TornadoVisual(S, this.tor, puff, {}); this.tv.u.uDust.value = this.dustC = new THREE.Color(.3, .22, .15);
    this.sats = [0, 1].map((i) => { const v = new Vortex(true), t = new TornadoVisual(S, v, puff, { puffs: 260, skirt: 120, specks: 160, cap: false, seed: 7 + i }); t.u.uDust.value = this.dustC; return { v, t, a: i * Math.PI }; });
    this.phys = new Physics(S, this.city, buildingMaterial(true), shardMaterial(), this.fx, this.hooks());
    this.post = new Post(R, S, this.camera); this.ui = new UI(this);
    this.cam = { yaw: .5, pitch: .56, zoom: 1, x: 0, z: 0, dist: 90, trauma: 0, fov: 50, y: 0 }; this.storm = .3; this.slow = 1; this.slowT = 0; this.q = { t: 0, n: 0, i: 0 }; this.clock = 0; this.scarT = 0;
    this.input(); this.menu(); this.resize(); addEventListener('resize', () => this.resize()); this.last = performance.now(); R.setAnimationLoop(() => this.loop());
  }
  hills() { // hazy silhouettes across the bay
    const g = new THREE.BufferGeometry(), v = [], n = 160; for (let l = 0; l < 2; l++) for (let i = 0; i < n; i++) { const h = (k) => { const a = k / n * TAU; return Math.max(0, (Math.sin(a * 3 + l * 2) + Math.sin(a * 7 + 1 + l) * .6 + Math.sin(a * 17 + l * 5) * .28 + Math.sin(a * 41) * .12 + .25)) * (l ? 74 : 46) - 4; }, P = (k, y) => { const a = k / n * TAU, r = l ? 1500 : 1120; return [Math.cos(a) * r, y, Math.sin(a) * r]; }; v.push(...P(i, -6), ...P(i, h(i)), ...P(i + 1, h(i + 1)), ...P(i, -6), ...P(i + 1, h(i + 1)), ...P(i + 1, -6)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uHor: U.uHor, uZen: U.uZen, uFogCol: U.uFogCol }, vertexShader: 'varying vec3 w; void main(){ w = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 w; uniform vec3 uFogCol, uZen; void main(){ float f = smoothstep(1000.,1700.,length(w.xz)); vec3 c = mix(mix(uZen*.55, uFogCol, .45), uFogCol, f*.6 + .3*(1.-smoothstep(0.,40.,w.y))); gl_FragColor = vec4(c,1.);\n#include <colorspace_fragment>\n}' });
    this.scene.add(new THREE.Mesh(g, m));
  }
  bakeEnv() { const rt = this.pmrem.fromScene(this.envScene, 0, .1, 3000); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture; }

  /* ------------------------------------------------ what destruction means to the game */
  hooks() {
    return {
      cell: (c, how) => { if (this.state !== 'play') return; this.st.cells++; this.addScore(c.M.pts, c.x, c.y, c.z); this.grow(c.M.grow * (how === 'fall' ? .4 : .75)); this.hitCombo(1); },
      crash: (k, x, y, z, v) => this.snd.crash(k, x, z, v),
      boom: (x, y, z, k) => { this.snd.boom(x, z, k); this.shake(.55 * k, x, z); this.paint(x, z, 12, 200); },
      slam: (x, z, k, n) => { this.snd.slam(k); this.shake(k * .75, x, z); this.paint(x, z, 9, 110); if (n > 90 && k > .7) this.slowmo(.55, .25); },
      fuel: (c) => { if (this.state !== 'play') return; if (this.fireT <= 0) { this.ui.banner('Fire tornado', 'Burning fuel feeds the funnel: 60% stronger wind', '#ff8a2b'); } this.fireT = 11; this.elecT = 0; },
      topple: (b, n) => { if (this.state === 'play' && n > 60) { this.ui.pop(b.x, Math.min(b.h, 60) + 6, b.z, 'Timber!', b.name, 'g', 34, 1.6); } this.shake(.25, b.x, b.z); },
      leveled: (b) => this.leveled(b),
      prop: (p) => this.gotProp(p),
      absorb: (b) => { if (this.state !== 'play') return; this.grow(b.grow * .35); this.addScore(b.kind === 'prop' ? 20 : 8); this.st.mass += b.m * (b.kind === 'prop' ? 1.2 : 9); },
      tooStrong: (b) => { if (this.state !== 'play') return; const now = this.clock; if ((b.hintT ?? 0) > now || (this.hintT ?? 0) > now) return; b.hintT = now + 5; this.hintT = now + 1.6; const need = b.prop ? 1 : { brick: 1, metal: 1, fuel: 1, concrete: 2, glass: 3, wood: 0 }[b.mat]; if (need > this.level) this.ui.pop(b.x, Math.min(b.h, 24) + 4, b.z, 'Too strong', `${b.name}: come back at EF${need}`, 'w', 22, 1.5); },
    };
  }
  addScore(p, x, y, z) { const v = p * this.mult; this.score += v; if (x !== undefined) { this.acc = (this.acc ?? 0) + v; } }
  grow(g) { this.mass += g; }
  hitCombo(n) { this.combo += n; this.comboT = this.comboMax = 2.2; let m = 1; while (m < COMBO.length && this.combo >= COMBO[m]) m++; if (m !== this.mult) { this.mult = m; this.ui.bump(m); if (m > 1) this.snd.coin(); } this.st.combo = Math.max(this.st.combo, this.combo); }
  gotProp(p) {
    if (this.state !== 'play') return; const d = p.def, t = p.type; this.addScore(d.pts, p.x, p.y, p.z); this.grow(d.grow); this.hitCombo(1);
    if (p.ai || ['car', 'suv', 'taxi', 'truck', 'bus'].includes(t)) this.st.cars++; if (['tree', 'pine', 'palm'].includes(t)) this.st.trees++;
    if (t === 'hydrant') this.fx.fountain(p.x, p.z);
    if (t === 'cow') { this.st.cows++; this.snd.moo(); this.ui.pop(p.x, 7, p.z, `+${fmt(d.pts * this.mult)}`, 'Flying cow', 'g', 32, 1.6); this.ui.news('cow'); }
    else if (t === 'heli') { this.ui.pop(p.x, p.y, p.z, `+${fmt(d.pts * this.mult)}`, 'News chopper', 'g', 38, 1.8); this.ui.news('heli', true); this.fx.explosion(p.x, p.y, p.z, .7); this.snd.boom(p.x, p.z, .8); }
    else if (t === 'boat' || t === 'bus') { this.ui.pop(p.x, 7, p.z, `+${fmt(d.pts * this.mult)}`, d.name, '', 26); this.ui.news(t); }
    else if (t === 'transformer') { if (this.elecT <= 0) this.ui.banner('Electric storm', 'Lightning strikes everything around you', '#8fe2ff'); this.elecT = 9; this.fireT = 0; this.fx.sparks(p.x, 2, p.z, 30, 26, [2, 3.5, 7]); this.snd.thunder(1); }
    else if (t === 'lamp' || t === 'signal') this.fx.sparks(p.x, p.def.h * p.s - .3, p.z, 5, 9);
  }
  leveled(b) {
    if (this.state !== 'play') return; this.st.buildings++; const v = b.pts * this.mult; this.score += v; this.grow(b.total * .12); this.paint(b.x, b.z, b.reach * .8, 120);
    if (b.landmark) {
      this.time += 8; this.st.marks++; this.ui.plus(8); this.ui.mark(b.landmark); this.ui.banner(`${LANDMARK[b.landmark]} destroyed`, `Landmark bonus +${fmt(v)}`, '#ffb81f'); this.ui.news(b.landmark, true); this.snd.level(); this.slowmo(.9, .3);
      if (b.landmark === 'power') { this.elecT = 9; this.fireT = 0; }
    } else if (b.total > 7) { if (b.total > 24 || this.clock > (this.popT ?? 0)) this.popT = this.clock + .45, this.ui.pop(b.x, Math.min(b.h, 26) + 5, b.z, `+${fmt(v)}`, `${b.name} leveled`, b.total > 60 ? 'g' : '', b.total > 200 ? 40 : b.total > 60 ? 32 : 23, 1.5); this.ui.news(b.name); }
  }
  shake(k, x, z) { const d = x === undefined ? 0 : Math.hypot(x - this.tor.x, z - this.tor.z); this.cam.trauma = Math.min(1, this.cam.trauma + k * clamp(1.2 - d / 170, 0, 1)); }
  slowmo(t, s) { if (this.slowT < t) { this.slowT = t; this.slow = s; } }

  /* ------------------------------------------------ abilities */
  cdMax(k) { return ({ surge: 4, shock: 8, bolt: 7, mega: 20 })[k] * (this.level >= 5 ? .6 : 1); }
  use(k) {
    if (this.state !== 'play' || this.cd[k] > 0 || this.level < ({ surge: 0, shock: 1, bolt: 2, mega: 3 })[k]) return; const t = this.tor; this.cd[k] = this.cdMax(k); this.ui.hit(k);
    if (k === 'surge') { this.surgeT = 1.25; this.snd.surge(); this.shake(.2); }
    if (k === 'shock') { const r = 17 + t.R * 2.2; this.fx.ring(t.x, t.z, r * 1.15, .85, [1.5, 1.4, 1.2]); this.phys.blast(t.x, t.z, r, 4 + t.power * .5, -1, t); this.phys.push(t.x, 0, t.z, r, 46, .8); this.snd.shock(); this.shake(.8); this.shockT = 0; for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; this.fx.dust(t.x + Math.cos(a) * t.R * 1.5, 1.5, t.z + Math.sin(a) * t.R * 1.5, Math.cos(a) * r * 1.5, 3, Math.sin(a) * r * 1.5, 4 + t.R * .5, 1.3, .62, .56, .47, .5); } }
    if (k === 'bolt') { const n = 3 + this.level; for (let i = 0; i < n; i++) this.later(i * .13, () => this.strike(26 + this.level * 9, 75 + t.R * 2)); }
    if (k === 'mega') { this.megaT = 5.5; this.snd.shock(); this.snd.siren(); this.fx.ring(t.x, t.z, t.R * 7, 1.1, [1.1, 1.2, 1.4]); this.shake(.7); }
  }
  later(t, f) { this.timers.push([t, f]); }
  strike(dmg, range) {
    const t = this.tor, list = []; this.phys.eachBuilding(t.x, t.z, range, (b) => { if (!b.leveled && Math.hypot(b.x - t.x, b.z - t.z) < range) list.push(b); }); let x, y, z;
    if (list.length) { const b = list[(Math.random() * list.length) | 0], al = b.cells.filter((c) => c.alive); let c = al[0]; for (let i = 0; i < 6; i++) { const q = al[(Math.random() * al.length) | 0]; if (q.y > c.y) c = q; } if (!c) return; ({ x, z } = c); y = c.y; } else { const a = Math.random() * TAU, r = rnd(10, range * .6); x = t.x + Math.cos(a) * r; z = t.z + Math.sin(a) * r; y = 0; }
    this.fx.bolt(t.ax(t.H) + rnd(-20, 20), t.H + 14, t.az(t.H) + rnd(-20, 20), x, y, z, .5); this.phys.blast(x, z, 7 + this.level * .6, dmg, y); this.phys.push(x, y, z, 14, 24); this.snd.thunder(1); this.shake(.35, x, z);
    for (let i = 0; i < 5; i++) this.fx.dust(x + rnd(-2, 2), y + 1, z + rnd(-2, 2), rnd(-8, 8), rnd(2, 9), rnd(-8, 8), 5, 1.6, .35, .33, .32, .6);
  }

  /* ------------------------------------------------ states */
  clearWorld() { this.phys.reset(); this.city.reset(); this.fx.reset(); this.scar.fill(0); this.scarTex.needsUpdate = true; this.timers = []; this.st = { cells: 0, buildings: 0, cars: 0, cows: 0, trees: 0, combo: 0, marks: 0, mass: 0 }; for (const s of this.sats) s.v.presence = 0; this.fireT = this.elecT = this.megaT = this.surgeT = 0; this.shockT = 9; this.slowT = 0; }
  menu() {
    this.clearWorld(); this.state = 'menu'; document.body.classList.remove('cine'); $('hud').hidden = true; $('over').hidden = true; $('pause').hidden = true; $('menu').hidden = false; this.ui.rid = null;
    const best = loadRecords()[0]; $('mbest').textContent = best ? `Record: ${fmt(best.score)} at EF${best.level}` : ''; Object.assign(this.tor, { ...LEVELS[3], x: -56, z: 84, tx: -56, tz: 84, vx: 0, vz: 0, presence: 1, level: 3, pull: 0, boost: 1, fire: 0, elec: 0 }); this.storm = this.stormT = .34; applyStorm(this.storm, this.scene, this.sun, this.hemi); this.bakeEnv(); this.shadowFor(150);
    this.cam.x = this.tor.x; this.cam.z = this.tor.z; $('play').focus({ preventScroll: true });
  }
  begin() {
    this.snd.init(); $('fade').style.opacity = 1; const go = () => {
      this.clearWorld(); this.tor.reset(-HALF + PITCH * 2, HALF - PITCH); Object.assign(this, { state: 'play', level: 0, progress: 0, mass: 0, score: 0, combo: 0, comboT: 0, mult: 1, time: ROUND, acc: 0, accT: 0, lastTick: 99 }); this.cd = { surge: 0, shock: 0, bolt: 0, mega: 0 };
      Object.assign(this.cam, { yaw: -.35, pitch: .56, zoom: 1, x: this.tor.x, z: this.tor.z, dist: 95, trauma: 0 }); this.storm = this.stormT = .04; applyStorm(this.storm, this.scene, this.sun, this.hemi); this.bakeEnv(); this.shadowFor(100);
      document.body.classList.remove('cine'); for (const s of ['menu', 'over', 'pause']) $(s).hidden = true; $('hud').hidden = false; this.ui.start(loadRecords()[0]?.score); this.ui.bump(1); $('fade').style.opacity = 0; this.snd.siren(); this.ui.banner('Touchdown', 'Start small: trees, cars and houses make you grow', '#fff'); this.later(2.6, () => this.ui.news('start', true)); document.activeElement?.blur();
    }; clearTimeout(this.bt); this.bt = setTimeout(go, 380); this.state = 'load';
  }
  levelUp() {
    this.level++; const l = this.level; this.time += 6; this.ui.plus(6); const un = ['', 'Shockwave unlocked: press Space', 'Lightning unlocked: press E', 'Mega vortex unlocked: press Q', 'Twin funnels now fight beside you', 'Maximum strength. Abilities recharge faster'][l]; this.ui.banner(`EF${l}`, `${EF_WORD[l]}. ${un}`, EF_COL[l]); if (l < 4) this.ui.unlock(['', 'shock', 'bolt', 'mega'][l]);
    this.snd.level(); this.slowmo(.7, .28); this.fx.ring(this.tor.x, this.tor.z, 30 + this.tor.R * 5, 1.2, new THREE.Color(EF_COL[l]).multiplyScalar(1.6).toArray()); this.fx.flash = .45; this.shake(.6); this.phys.push(this.tor.x, 0, this.tor.z, 20 + this.tor.R * 2, 18); this.envDirty = .8;
    this.shadowFor(88 + l * 17);
  }
  end() {
    this.state = 'ending'; this.endT = 0; this.slowmo(2.6, .3); document.body.classList.add('cine'); this.snd.finale(); this.ui.newsT = .01; const t = this.tor; this.endR = t.R; this.megaT = 0; for (const s of this.sats) s.v.presence = Math.min(s.v.presence, .99); this.mult = 1;
    // frame the shot on the heart of the damage
    let x = 0, z = 0, n = 0; for (const b of this.city.buildings) { const w = b.total - b.alive; x += b.x * w; z += b.z * w; n += w; } this.endC = n ? [x / n, z / n] : [t.x, t.z]; this.endYaw = this.cam.yaw;
  }
  report() {
    this.state = 'over'; const pct = Math.round(100 * (1 - this.city.buildings.reduce((s, b) => s + b.alive, 0) / this.city.totalCells)), s = this.st, rec = { score: Math.round(this.score), level: this.level, pct, at: Date.now() }, all = [...loadRecords(), rec].sort((a, b) => b.score - a.score).slice(0, 5); try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
    const title = ['The city barely noticed', 'A rough afternoon', 'State of emergency', 'Half the map is missing', 'Downtown is a parking lot', 'They will name you after this'][this.level]; this.bakeEnv();
    this.ui.results({ score: rec.score, level: this.level, title: s.wipe || pct > 85 ? 'There is no city' : title, place: all.indexOf(rec), table: all, stats: [['City destroyed', pct + '%'], ['Buildings leveled', fmt(s.buildings)], ['Vehicles thrown', fmt(s.cars)], ['Trees uprooted', fmt(s.trees)], ['Cows airborne', fmt(s.cows)], ['Longest combo', fmt(s.combo)], ['Landmarks', `${s.marks} of 5`], ['Debris swallowed', `${fmt(s.mass)} t`]] });
  }
  pause(on) { if (on && this.state === 'play') { this.state = 'pause'; $('pause').hidden = false; $('resume').focus(); this.snd.ctx?.suspend(); } else if (!on && this.state === 'pause') { this.state = 'play'; $('pause').hidden = true; this.snd.ctx?.resume(); document.activeElement?.blur(); } }

  /* ------------------------------------------------ input */
  input() {
    const c = $('gl'), C = this.cam, map = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
    addEventListener('keydown', (e) => {
      const k = map[e.code] ?? e.code; if (e.repeat && k !== 'KeyW') { if (this.state === 'play' && k === 'Space') e.preventDefault(); return; }
      if (k === 'KeyM') { this.snd.setMuted(!this.snd.muted); return; } if (k === 'KeyP' || k === 'Escape') { this.pause(this.state === 'play'); return; }
      if (this.state !== 'play') { if (k === 'KeyR' && this.state === 'over') this.begin(); return; }
      if (e.ctrlKey || e.metaKey) return; this.keys.add(k); if (['Space', 'Tab'].includes(k) || k.startsWith('Arrow') || map[e.code]) e.preventDefault();
      if (k === 'ShiftLeft' || k === 'ShiftRight') this.use('surge'); if (k === 'Space') this.use('shock'); if (k === 'KeyE') this.use('bolt'); if (k === 'KeyQ') this.use('mega');
    });
    addEventListener('keyup', (e) => this.keys.delete(map[e.code] ?? e.code)); addEventListener('blur', () => { this.keys.clear(); this.pause(true); }); document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(true); });
    let drag = null, pinch = 0; const pts = new Map();
    c.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); drag = e.pointerId; c.setPointerCapture(e.pointerId); if (e.pointerType === 'touch') document.body.classList.add('touch'); });
    c.addEventListener('pointermove', (e) => { const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) C.zoom = clamp(C.zoom * pinch / d, .55, 1.7); pinch = d; } else if (e.pointerId === drag) { C.yaw -= dx * .0052; C.pitch = clamp(C.pitch + dy * .0036, .2, 1.25); } });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.state === 'play') C.zoom = clamp(C.zoom * Math.exp(e.deltaY * .0009), .55, 1.7); }, { passive: true });
    const st = $('stick'), kn = st.firstElementChild; this.stick = [0, 0]; const mv = (e) => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = [x, y]; kn.style.transform = `translate(${x * 40}px,${y * 40}px)`; }, rel = () => { this.stick = [0, 0]; kn.style.transform = ''; };
    st.addEventListener('pointerdown', (e) => { st.setPointerCapture(e.pointerId); mv(e); }); st.addEventListener('pointermove', (e) => { if (st.hasPointerCapture(e.pointerId)) mv(e); }); st.addEventListener('pointerup', rel); st.addEventListener('pointercancel', rel); if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
    $('play').onclick = $('again').onclick = $('restart2').onclick = () => { if (this.state === 'load') return; this.snd.ctx?.resume(); this.begin(); }; $('resume').onclick = () => this.pause(false); $('tomenu').onclick = () => this.menu();
  }

  /* ------------------------------------------------ simulation */
  steer(dt) {
    const t = this.tor, K = this.keys; let mx = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0) + this.stick[0], mz = (K.has('KeyS') ? 1 : 0) - (K.has('KeyW') ? 1 : 0) + this.stick[1]; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const c = Math.cos(this.cam.yaw), s = Math.sin(this.cam.yaw), L = LEVELS[this.level], sp = L.speed * (this.surgeT > 0 ? 2.05 : 1) * (this.megaT > 0 ? .85 : 1); let wx = (mx * c + mz * s) * sp, wz = (-mx * s + mz * c) * sp;
    if (this.surgeT > 0) { this.surgeT -= dt; if (l < .1) { const v = Math.hypot(t.vx, t.vz) || 1; wx = t.vx / v * sp; wz = t.vz / v * sp; } }
    t.vx = damp(t.vx, wx, 5.5, dt); t.vz = damp(t.vz, wz, 5.5, dt); const d = islandSdf(t.x, t.z); if (d > 22) { const l2 = Math.hypot(t.x, t.z), k = (d - 22) * 3; t.vx -= t.x / l2 * k; t.vz -= t.z / l2 * k; }
  }
  scale(dt) {
    const i = this.level, A = LEVELS[i], B = LEVELS[Math.min(5, i + 1)], p = this.progress * .75, t = this.tor, mega = this.megaT > 0 ? 1.42 : 1;
    t.R = damp(t.R, lerp(A.R, B.R, p) * mega, 2.6, dt); t.H = damp(t.H, lerp(A.H, B.H, p) * (mega > 1 ? 1.1 : 1), 2.2, dt); t.vt = lerp(A.vt, B.vt, p); t.power = lerp(A.power, B.power, p * .6); t.level = i;
    t.boost = (this.fireT > 0 ? 1.6 : 1) * (this.megaT > 0 ? 1.5 : 1) * (this.surgeT > 0 ? 1.15 : 1); t.pull = this.megaT > 0 ? 42 : 0; t.fire = damp(t.fire, this.fireT > 0 ? 1 : 0, 3, dt); t.elec = damp(t.elec, this.elecT > 0 ? 1 : 0, 3, dt);
  }
  satellites(dt) { const on = this.state === 'play' && this.level >= 4, m = this.tor; for (const s of this.sats) { const v = s.v; s.a += dt * .85; const r = m.R * 2.2 + 13, x = m.x + Math.cos(s.a) * r, z = m.z + Math.sin(s.a) * r; if (on && v.presence < .02) { v.x = v.tx = x; v.z = v.tz = z; } v.vx = (x - v.x) * 4 + m.vx; v.vz = (z - v.z) * 4 + m.vz; v.vx = clamp(v.vx, -80, 80); v.vz = clamp(v.vz, -80, 80); v.R = m.R * .3; v.H = m.H * .8; v.vt = m.vt * .75; v.power = m.power * .62; v.level = m.level; v.boost = m.boost; v.fire = m.fire; v.elec = m.elec; v.presence = damp(v.presence, on ? .95 : 0, 2, dt); if (v.presence < .004) v.presence = 0; v.update(dt); if (v.presence > .02) { v.tx = lerp(v.tx, m.tx, .5); v.tz = lerp(v.tz, m.tz, .5); } } }
  paint(x, z, r, a) { const s = SCAR / WORLD, cx = (x + WORLD / 2) * s, cz = (z + WORLD / 2) * s, R = r * s, x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(SCAR - 1, Math.ceil(cx + R)), z0 = Math.max(0, Math.floor(cz - R)), z1 = Math.min(SCAR - 1, Math.ceil(cz + R)); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const d = Math.hypot(i - cx, j - cz) / R; if (d < 1) { const k = j * SCAR + i; this.scar[k] = Math.min(255, this.scar[k] + a * (1 - d * d)); } } this.scarDirty = true; }

  sim(dt) {
    const t = this.tor, play = this.state === 'play'; this.clock += dt; U.uTime.value += dt;
    if (play) {
      this.time -= dt; const sec = Math.ceil(this.time); if (sec <= 10 && sec !== this.lastTick && sec > 0) { this.lastTick = sec; this.snd.tick(sec <= 3); }
      for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt); this.fireT = Math.max(0, this.fireT - dt); this.megaT = Math.max(0, this.megaT - dt);
      if (this.elecT > 0) { this.elecT -= dt; if ((this.elT = (this.elT ?? 0) - dt) <= 0) { this.elT = rnd(.35, .6); this.strike(16 + this.level * 9, 55 + t.R * 2); } }
      if (this.comboT > 0 && (this.comboT -= dt) <= 0) { this.combo = 0; if (this.mult !== 1) { this.mult = 1; this.ui.bump(1); } }
      const L = LEVELS[this.level], nx = LEVELS[this.level + 1]; this.progress = nx ? sat((this.mass - L.need) / (nx.need - L.need)) : 1; if (nx && this.mass >= nx.need) this.levelUp();
      this.steer(dt); this.scale(dt); t.presence = Math.min(1, t.presence + dt * .8);
      this.accT -= dt; if (this.acc > 0 && this.accT <= 0) { this.accT = .5; this.ui.pop(t.x + rnd(-1, 1) * t.R * 1.6, t.R * 2 + 7 + rnd(0, 4), t.z + rnd(-1, 1) * t.R, `+${fmt(this.acc)}`, '', this.mult > 3 ? 'g' : '', clamp(18 + Math.log10(this.acc) * 4.2, 20, 40), .95); this.acc = 0; }
      if ((this.wipeT = (this.wipeT ?? 0) - dt) <= 0) { this.wipeT = .5; let a = 0; for (const b of this.city.buildings) a += b.alive; if (a < this.city.totalCells * .02) { const s = Math.ceil(this.time), v = s * 5000; this.score += v; this.st.wipe = s; this.ui.shown = this.score; this.ui.banner('Total wipeout', `${s} seconds to spare: +${fmt(v)}`, '#ffb81f'); this.later(.1, () => this.state === 'play' && this.end()); } }
      if (this.time <= 0) this.end();
    } else if (this.state === 'ending' || this.state === 'over') { // the funnel ropes out
      this.endT += dt; const k = smooth(.2, 3.4, this.endT); t.R = lerp(this.endR, .6, k); t.presence = 1 - smooth(1.6, 4, this.endT); t.vx *= .97; t.vz *= .97; t.fire = damp(t.fire, 0, 2, dt); t.elec = damp(t.elec, 0, 2, dt); t.pull = 0; t.tx += Math.sin(this.clock * 1.7) * dt * 9; if (this.state === 'ending' && this.endT > 4.4) this.report();
    } else if (this.state === 'menu') { t.vx = Math.cos(this.clock * .23) * 3; t.vz = Math.sin(this.clock * .19) * 3; }
    for (let i = this.timers.length - 1; i >= 0; i--) { const q = this.timers[i]; if ((q[0] -= dt) <= 0) { this.timers.splice(i, 1); q[1](); } }
    t.update(dt); this.satellites(dt); const sats = this.sats.filter((s) => s.v.presence > .3).map((s) => s.v), tors = [t, ...sats];
    if (play && t.presence > .35) { this.phys.windDamage(t, dt); this.phys.props(t); for (const s of sats) { this.phys.windDamage(s, dt); this.phys.props(s); } if ((this.scarT -= dt) <= 0) { this.scarT = .06; this.paint(t.x, t.z, t.R * 1.35 + .8, 26); for (const s of sats) this.paint(s.x, s.z, s.R * 1.3 + .8, 18); } }
    if (this.scarDirty && (this.scarU = (this.scarU ?? 0) - dt) <= 0) { this.scarU = .1; this.scarDirty = false; this.scarTex.needsUpdate = true; }
    this.phys.structure(dt, t); this.phys.step(dt, tors); this.city.updateTraffic(dt, t, this.phys.rubbleAt, this.clock); this.city.flush(); this.fx.update(dt, t, this.city);
    // ambient lightning gets busier as the storm grows
    if (this.storm > .3 && this.state !== 'over' && Math.random() < dt * (this.storm - .2) * .42) { const a = Math.random() * TAU, r = rnd(180, 420), x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r; this.fx.bolt(x + rnd(-30, 30), t.H + 70, z + rnd(-30, 30), x, 0, z, 1, false); this.snd.thunder(.3); }
  }
  weather(dt) {
    const t = this.tor; this.stormT = this.state === 'play' ? clamp(.04 + (this.level + this.progress) / 5 * .82 + smooth(35, 0, this.time) * .1, 0, .95) : this.state === 'ending' || this.state === 'over' ? .12 : this.stormT; this.storm = damp(this.storm, this.stormT, this.state === 'over' ? .5 : .7, dt); applyStorm(this.storm, this.scene, this.sun, this.hemi);
    if (this.envDirty > 0 && (this.envDirty -= dt) <= 0) this.bakeEnv();
    const sd = islandSdf(t.x, t.z), g = sd > -2 ? [.62, .74, .78] : sd > -16 ? [.52, .42, .27] : [.33, .25, .17]; for (const [i, k] of ['r', 'g', 'b'].entries()) this.dustC[k] = damp(this.dustC[k], g[i], 3, dt);
    U.uTor.value.set(t.x, t.z, t.R, t.presence * (this.state === 'play' ? 1 : .55)); U.uTop.value.set(t.tx, t.tz, t.H, t.presence); this.tv.sync(); for (const s of this.sats) s.t.sync(); this.fx.flush();
    this.snd.lx = t.x; this.snd.lz = t.z; this.snd.range = 110 + t.R * 6; this.snd.weather(t.presence * (this.state === 'menu' ? .35 : 1), t.R, Math.hypot(t.vx, t.vz), this.storm, U.uWet.value, this.clock);
  }
  shadowFor(e) { this.shE = e; const c = this.sun.shadow.camera; c.left = c.bottom = -e; c.right = c.top = e; c.near = 20; c.far = 760; c.updateProjectionMatrix(); }
  follow(dt) {
    const C = this.cam, t = this.tor, cam = this.camera; let fx, fy, fz, d, yaw = C.yaw, pit = C.pitch, fov = 50;
    if (this.state === 'menu' || this.state === 'load') { C.my = (C.my ?? .9) + dt * .045; yaw = C.my; pit = .235; d = 205; fx = t.x; fz = t.z; fy = 40; const r = innerWidth > 900 ? 44 : 0; fx -= Math.cos(yaw) * r; fz += Math.sin(yaw) * r; C.x = fx; C.z = fz; C.y = fy; C.dist = d; fov = 46; }
    else if (this.state === 'ending' || this.state === 'over') { const k = smooth(.6, 6.5, this.endT ?? 0); this.endYaw += dt * .07; yaw = C.yaw = this.endYaw; pit = lerp(C.pitch, .42, k); d = lerp(C.dist, 215, k); C.x = damp(C.x, lerp(t.x, this.endC[0], k), 1.6, dt); C.z = damp(C.z, lerp(t.z, this.endC[1], k), 1.6, dt); fx = C.x; fz = C.z; fy = C.y = damp(C.y, 12, 1, dt); fov = 46; }
    else {
      C.x = damp(C.x, t.x + t.vx * .38, 4.2, dt); C.z = damp(C.z, t.z + t.vz * .38, 4.2, dt); C.dist = damp(C.dist, (41 + t.R * 6.1) * C.zoom, 2.4, dt); C.y = damp(C.y, 5 + t.R * 1.5, 2.4, dt); fx = C.x; fy = C.y; fz = C.z; d = C.dist; fov = 50 + (this.surgeT > 0 ? 9 : 0) + (this.megaT > 0 ? 5 : 0);
    }
    C.fov = damp(C.fov, fov, 5, dt); if (Math.abs(cam.fov - C.fov) > .01) { cam.fov = C.fov; cam.updateProjectionMatrix(); }
    const cp = Math.cos(pit), sp = Math.sin(pit); cam.position.set(fx + Math.sin(yaw) * cp * d, fy + sp * d, fz + Math.cos(yaw) * cp * d); C.trauma = Math.max(0, C.trauma - dt * 1.5); const q = C.trauma * C.trauma, T = performance.now() * .001, amp = q * (1 + d * .018);
    cam.position.x += Math.sin(T * 47) * amp; cam.position.y += Math.sin(T * 59 + 1) * amp; cam.position.z += Math.sin(T * 53 + 2) * amp; cam.lookAt(fx, fy, fz); cam.rotateZ(Math.sin(T * 41) * q * .03);
    const play = this.state === 'play' || this.state === 'pause'; U.uFocus.value.set(t.x, 5 + t.R, t.z); U.uFocusR.value = play ? 8 + t.R * 1.9 : 0;
    // stable shadow frustum: snap to whole texels
    const s = U.uSunDir.value, tx = (this.shE * 2) / this.sun.shadow.mapSize.x * 8, off = play ? this.shE * .22 : 0, sx = Math.round((fx - Math.sin(yaw) * off) / tx) * tx, sz = Math.round((fz - Math.cos(yaw) * off) / tx) * tx; this.sun.target.position.set(sx, 0, sz); this.sun.position.set(sx + s.x * 380, s.y * 380, sz + s.z * 380);
  }
  grade(dt) {
    const u = this.post.u, t = this.tor; u.uT.value = this.clock; const v = Math.hypot(t.vx, t.vz); u.uAb.value = damp(u.uAb.value, (this.surgeT > 0 ? .9 : 0) + this.cam.trauma * .28 + (this.megaT > 0 ? .35 : 0), 7, dt); u.uSat.value = lerp(1.16, 1.02, this.storm); u.uExp.value = lerp(.80, 1.02, this.storm); u.uTint.value.setRGB(lerp(1.03, .97, this.storm), 1, lerp(.97, 1.0, this.storm)); u.uHurt.value = this.state === 'play' && this.time < 10 ? .14 + .1 * Math.sin(this.time * TAU) : damp(u.uHurt.value, 0, 3, dt);
    this.shockT += dt; if (this.shockT < 1) { const p = this._v ??= new THREE.Vector3(); p.set(t.x, 2, t.z).project(this.camera); u.uShock.value.set(p.x * .5 + .5, p.y * .5 + .5, this.shockT * 1.1, (1 - this.shockT) * 1.1); } else u.uShock.value.w = 0; this.post.bloom.strength = lerp(.30, .55, this.storm);
  }
  /** drop resolution and particle counts when the GPU cannot hold the frame rate */
  adapt(raw) {
    const q = this.q; if (raw > .25 || document.hidden) return; q.t += raw; q.n++; if (q.t < 1.6) return; const fps = q.n / q.t; this.fps = fps; q.t = q.n = 0; if (this.lockQ) return; const L = Game.Q; if (fps < 46 && q.i < L.length - 1) { q.i++; this.quality(q.i); }
  }
  static Q = [[1, 1, 2048], [.85, .8, 2048], [.7, .65, 1536], [.58, .5, 1024], [.45, .4, 1024]];
  quality(i) { const [p, k, s] = Game.Q[i]; this.pr = this.maxPR * p; this.tv.setQuality(k); for (const a of this.sats) a.t.setQuality(k); const sh = this.sun.shadow; if (sh.mapSize.x !== s) { sh.mapSize.set(s, s); sh.map?.dispose(); sh.map = null; } this.resize(); }
  resize() { const w = innerWidth, h = innerHeight, pr = this.pr ?? this.maxPR; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.post.resize(w, h, pr); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  loop() { const n = performance.now(), raw = (n - this.last) / 1000; this.last = n; this.adapt(raw); this.frame(Math.min(raw, 1 / 20)); }
  frame(dt, draw = true) {
    if (this.state !== 'pause') {
      let sd = dt; if (this.slowT > 0) { this.slowT -= dt; sd *= lerp(this.slow, 1, smooth(.25, 0, this.slowT)); }
      const n = sd > 1 / 45 ? 2 : 1; for (let i = 0; i < n; i++) this.sim(sd / n); this.weather(dt);
    }
    this.follow(this.state === 'pause' ? 0 : dt); this.grade(dt); this.ui.frame(this.state === 'pause' ? 0 : dt, this.camera); if (draw) this.post.render(dt);
  }
}
const g = new Game(); if (location.hash === '#debug') window.GAME = g;
