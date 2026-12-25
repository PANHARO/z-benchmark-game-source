import * as THREE from 'three';
import { N, PITCH, WORLD, clamp } from './util.js';

const $ = (id) => document.getElementById(id);
export const EF_COL = ['#7fd3e0', '#8fd67a', '#ffd23f', '#ff9a2e', '#f2503a', '#d64bd0'];
export const EF_WORD = ['Light damage', 'Moderate damage', 'Considerable damage', 'Severe damage', 'Devastating damage', 'Incredible damage'];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const ICON = {
  surge: '<path d="M4 7h11a3 3 0 1 0-3-3M4 12h15a3 3 0 1 1-3 3M4 17h7a2.5 2.5 0 1 1-2.5 2.5"/>',
  shock: '<circle cx="12" cy="12" r="3"/><path d="M5.5 5.5a9.2 9.2 0 0 0 0 13M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
  bolt: '<path d="M13 2 5 14h6l-1 8 9-13h-6z"/>',
  mega: '<path d="M3 4h18M5.5 8.5h13M8 13h9M10.5 17h5M12 21h2"/>',
};
const LINES = {
  cow: ['Local cow achieves flight', 'Second cow confirms: "It was the wind"', 'Dairy prices are up. Very up.', 'Witnesses report beef at 3,000 feet'],
  heli: ['We have lost contact with our own helicopter', 'Traffic report: it is raining traffic reporters'],
  House: ['Homeowner regrets paying off mortgage yesterday', 'Open house now extremely open', 'Realtors now listing "sky views"'],
  Apartments: ['Tenants told rent is still due Friday', 'Apartment block moves to a better neighbourhood'],
  Hotel: ['Hotel guests offered late checkout', 'Hotel loses four of its four stars'],
  'Office block': ['Office closed. Staff asked to join the 3 pm call anyway', 'Quarterly targets literally out the window'],
  Skyscraper: ['Skyscraper downgraded to scraper', 'City skyline "under review"'], Tower: ['Tower comes down for the weekend', 'Downtown parking now plentiful'],
  Warehouse: ['Your parcel has left the facility', 'Warehouse clears its entire stock in seconds'], 'Fuel depot': ['Fuel depot opens a new exit', 'Fuel prices soar, along with the fuel'], Smokestack: ['City meets its emissions target overnight'],
  Kiosk: ['Shake stand well and truly shaken'], Bandstand: ['Tonight\'s wind ensemble goes on as planned'],
  tower: ['Meridian Tower has fallen. Repeat, it has fallen'], hall: ['Mayor: "City Hall is open." To the elements'], stadium: ['Stadium goes roofless, wall-less, seatless'], wheel: ['Ferris wheel now offering one-way trips'], power: ['Power plant down. Everything is very dark'],
  boat: ['Sailor finally gets the wind they asked for'], bus: ['The number 9 bus is running early, and high'],
  start: ['Forecasters: "Bring a light jacket"', 'Slight breeze expected this afternoon'],
};
export const LANDMARK = { tower: 'Meridian Tower', hall: 'City Hall', stadium: 'Stadium', wheel: 'Ferris Wheel', power: 'Power Plant' };

export class UI {
  constructor(game) {
    this.g = game; this.pops = []; this.shown = 0; this.newsT = 0; this.newsLock = 0; this.v = new THREE.Vector3(); this.used = {};
    for (let i = 0; i < 26; i++) { const e = document.createElement('div'); e.className = 'pop'; e.style.opacity = 0; $('popups').append(e); this.pops.push({ e, t: 9, d: 1, x: 0, y: 0, z: 0 }); }
    $('ef').innerHTML = EF_COL.map((c, i) => `<div style="--c:${c}"><i></i><b>EF${i}</b></div>`).join(''); this.efs = [...$('ef').children];
    this.sk = {}; for (const [k, key, name, lv] of [['surge', 'Shift', 'Surge', 0], ['shock', 'Space', 'Shockwave', 1], ['bolt', 'E', 'Lightning', 2], ['mega', 'Q', 'Mega vortex', 3]]) {
      const b = document.createElement('button'); b.className = 'sk'; b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', name); b.innerHTML = `<svg viewBox="0 0 24 24">${ICON[k]}</svg><span></span><kbd>${key}</kbd><i></i>`;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); game.use(k); }); $('skills').append(b); this.sk[k] = { b, s: b.querySelector('span'), i: b.querySelector('i'), name, lv, st: '' };
    }
    this.map = $('map').getContext('2d'); this.mapT = 0;
  }
  text(id, s) { const e = $(id); if (e._t !== s) { e._t = s; e.textContent = s; } }
  start(best) {
    this.shown = 0; this.used = {}; $('best')._t = null; this.text('best', best ? `Record ${fmt(best)}` : 'No record yet'); for (const p of this.pops) { p.t = 9; p.e.style.opacity = 0; }
    $('marks').innerHTML = this.g.city.landmarks.map((b) => `<li data-k="${b.landmark}">${LANDMARK[b.landmark]}</li>`).join(''); $('news').classList.remove('on'); $('timer').classList.remove('low'); this.newsLock = 0;
    for (const k in this.sk) { this.sk[k].st = ''; this.sk[k].b.classList.remove('fresh'); }
  }
  pop(x, y, z, big, small = '', cls = '', size = 26, d = 1.3) { const p = this.pops.reduce((a, b) => (a.t / a.d > b.t / b.d ? a : b)); p.e.className = 'pop ' + cls; p.e.innerHTML = ''; p.e.append(big); if (small) { const s = document.createElement('small'); s.textContent = small; p.e.append(s); } p.e.style.fontSize = size + 'px'; Object.assign(p, { t: 0, d, x, y, z }); }
  news(k, force = false) { const l = LINES[k]; if (!l || (!force && this.newsLock > 0)) return; const i = this.used[k] ?? 0; if (i >= l.length && !force) return; this.used[k] = i + 1; $('headline').textContent = l[i % l.length]; $('news').classList.add('on'); this.newsT = 4.6; this.newsLock = force ? 4.2 : 3; }
  banner(big, small, col) { const b = $('banner'); b.classList.remove('on'); void b.offsetWidth; b.style.setProperty('--c', col); b.children[0].textContent = big; b.children[1].textContent = small; b.classList.add('on'); }
  plus(s) { const e = $('tplus'); e.classList.remove('on'); void e.offsetWidth; e.textContent = `+${s} s`; e.classList.add('on'); }
  bump(m) { const e = $('mult'); e.textContent = 'x' + m; e.classList.toggle('hot', m >= 5); e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); }
  mark(k) { $('marks').querySelector(`[data-k=${k}]`)?.classList.add('done'); }
  unlock(k) { const s = this.sk[k]; s.b.classList.remove('fresh'); void s.b.offsetWidth; s.b.classList.add('fresh'); }
  hit(k) { const b = this.sk[k].b; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 130); }
  frame(dt, cam) {
    const g = this.g, w = innerWidth, h = innerHeight; this.newsLock -= dt; if (this.newsT > 0 && (this.newsT -= dt) <= 0) $('news').classList.remove('on');
    for (const p of this.pops) {
      if (p.t >= p.d) continue; p.t += dt; const k = p.t / p.d; if (k >= 1) { p.e.style.opacity = 0; continue; }
      const v = this.v.set(p.x, p.y + k * 7, p.z).project(cam); if (v.z > 1) { p.e.style.opacity = 0; continue; }
      const s = k < .12 ? .5 + k / .12 * .65 : k < .22 ? 1.15 - (k - .12) * 1.5 : 1; p.e.style.opacity = k > .7 ? (1 - k) / .3 : 1; p.e.style.transform = `translate(${(v.x * .5 + .5) * w}px,${clamp((-v.y * .5 + .5) * h, 150, h - 130)}px) translate(-50%,-50%) scale(${s})`;
    }
    if (g.state !== 'play') return;
    this.shown += (g.score - this.shown) * Math.min(1, dt * 9); if (g.score - this.shown < 1) this.shown = g.score; this.text('sc', fmt(this.shown));
    const t = Math.max(0, g.time), s = Math.ceil(t); this.text('tm', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); $('timer').classList.toggle('low', t < 15);
    this.efs.forEach((e, i) => { const f = i < g.level ? 1 : i === g.level ? g.progress : 0; if (e._f !== f) { e._f = f; e.firstChild.style.transform = `scaleX(${f})`; e.className = f >= 1 && i !== g.level ? 'full' : i === g.level ? 'now' : ''; } });
    $('combo').classList.toggle('on', g.comboT > 0 && g.combo > 3); $('cbar').style.transform = `scaleX(${clamp(g.comboT / g.comboMax, 0, 1)})`; this.text('chits', `${g.combo} hits`);
    this.text('buff', g.tor.fire > .05 ? `Fire tornado ${Math.ceil(g.fireT)}` : g.tor.elec > .05 ? `Electric storm ${Math.ceil(g.elecT)}` : g.megaT > 0 ? `Mega vortex ${Math.ceil(g.megaT)}` : '');
    for (const k in this.sk) { const s = this.sk[k], lock = g.level < s.lv, cd = g.cd[k], mx = g.cdMax(k), st = lock ? 'l' : cd > 0 ? 'c' : 'r'; if (st !== s.st) { s.st = st; s.b.classList.toggle('lock', lock); s.b.classList.toggle('rdy', st === 'r'); s.s.textContent = lock ? `at EF${s.lv}` : s.name; } s.i.style.transform = `scaleY(${lock ? 0 : clamp(cd / mx, 0, 1)})`; }
    if ((this.mapT -= dt) <= 0) { this.mapT = .12; this.drawMap(); }
  }
  drawMap() {
    const c = this.map, g = this.g, S = 320, k = S / (WORLD * .93), o = S / 2, X = (v) => o + v * k; c.clearRect(0, 0, S, S); c.save(); c.beginPath(); c.arc(o, o, o - 2, 0, 7); c.clip(); c.fillStyle = '#17454f'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#6d7a4b'; c.beginPath(); c.roundRect(X(-282), X(-282), 564 * k, 564 * k, 66 * k); c.fill(); c.fillStyle = '#23282b'; c.fillRect(X(-259), X(-259), 518 * k, 518 * k);
    c.fillStyle = '#4c5a45'; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) c.fillRect(X((i - (N - 1) / 2) * PITCH - 21), X((j - (N - 1) / 2) * PITCH - 21), 42 * k, 42 * k);
    for (const b of g.city.buildings) { const f = b.alive / b.total; c.fillStyle = b.leveled || !b.alive ? '#1b1412' : f < .9 ? '#e8402a' : b.h > 32 ? '#fff6df' : b.h > 14 ? '#c9c4b4' : '#a5a898'; c.fillRect(X(b.x - b.hw), X(b.z - b.hd), b.hw * 2 * k, b.hd * 2 * k); }
    c.fillStyle = '#ffb81f'; for (const b of g.city.landmarks) if (!b.leveled) { c.save(); c.translate(X(b.x), X(b.z)); c.rotate(.785); c.fillRect(-6, -6, 12, 12); c.strokeStyle = '#0d1316'; c.lineWidth = 2; c.strokeRect(-6, -6, 12, 12); c.restore(); }
    const t = g.tor, y = g.cam.yaw; c.translate(X(t.x), X(t.z)); c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 70, -y - Math.PI / 2 - .5, -y - Math.PI / 2 + .5); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.fillStyle = '#e8402a'; c.beginPath(); c.arc(0, 0, Math.max(6, t.R * 1.5 * k + 4), 0, 7); c.fill(); c.stroke(); c.restore();
  }
  results(r) {
    $('orank').textContent = `Peak strength EF${r.level}`; $('otitle').textContent = r.title; $('onew').classList.toggle('on', false);
    $('ostats').innerHTML = ''; r.stats.forEach(([k, v], i) => { const d = document.createElement('div'); d.style.animationDelay = `${1 + i * .16}s`; const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; d.append(a, b); $('ostats').append(d); });
    $('otable').innerHTML = ''; r.table.forEach((s, i) => { const l = document.createElement('li'); if (i === r.place) l.className = 'me'; const a = document.createElement('span'), b = document.createElement('span'); a.textContent = `${i + 1}. ${fmt(s.score)}`; b.textContent = `EF${s.level} · ${s.pct}% of city`; l.append(a, b); $('otable').append(l); });
    $('over').hidden = false; const t0 = performance.now(), id = (this.rid = {}); const run = () => { if (this.rid !== id) return; const k = clamp((performance.now() - t0) / 1900, 0, 1), e = 1 - Math.pow(1 - k, 3); $('oscore').textContent = fmt(r.score * e); if (k < 1) setTimeout(run, 16); else if (r.place === 0) { $('onew').classList.add('on'); this.g.snd.coin(); } }; run(); $('again').focus({ preventScroll: true });
  }
}
export { fmt, $ };
