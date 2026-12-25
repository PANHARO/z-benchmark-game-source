import { clamp, rnd } from './util.js';

/** every sound is synthesised at runtime: filtered noise, oscillators and envelopes */
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.last = {}; this.lx = 0; this.lz = 0; this.range = 120; }
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC()), n = c.sampleRate * 3, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = (b + .035 * w) / 1.035; d[i] = w; } this.white = buf;
    const br = c.createBuffer(1, n, c.sampleRate), e = br.getChannelData(0); b = 0; for (let i = 0; i < n; i++) { b = (b + .02 * (Math.random() * 2 - 1)) / 1.02; e[i] = b * 3.5; } for (let i = 0; i < 4000; i++) { const k = i / 4000; e[i] = e[i] * k + e[n - 4000 + i] * (1 - k); } this.brown = br;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(c.destination); this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .8; this.master.connect(comp);
    const loop = (bf, rate, type, f, q, g) => { const s = c.createBufferSource(); s.buffer = bf; s.loop = true; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = c.createGain(); gn.gain.value = g; s.connect(fl).connect(gn).connect(this.master); s.start(); return { fl, gn }; };
    this.rumble = loop(this.brown, .7, 'lowpass', 160, .6, 0); this.wind = loop(this.white, .9, 'bandpass', 480, 1.6, 0); this.howl = loop(this.white, 1, 'bandpass', 820, 14, 0); this.rainS = loop(this.white, 1.3, 'highpass', 3200, .4, 0);
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : .8, this.ctx.currentTime, .05); }
  weather(p, R, speed, storm, wet, t) {
    if (!this.ctx) return; const n = this.ctx.currentTime, s = clamp(R / 16, .12, 1), w = Math.sin(t * .9) * .5 + Math.sin(t * 2.3) * .3;
    this.rumble.gn.gain.setTargetAtTime(p * (.35 + s * .75), n, .15); this.rumble.fl.frequency.setTargetAtTime(110 + s * 170 + speed * 2, n, .2);
    this.wind.gn.gain.setTargetAtTime(p * (.05 + s * .06 + speed * .0012), n, .15); this.wind.fl.frequency.setTargetAtTime(520 - s * 170 + speed * 8 + w * 90, n, .15);
    this.howl.gn.gain.setTargetAtTime(p * (.05 + .05 * w), n, .2); this.howl.fl.frequency.setTargetAtTime(760 - s * 260 + w * 190 + speed * 5, n, .2); this.rainS.gn.gain.setTargetAtTime(wet * .035, n, .4);
  }
  _ok(k, gap) { if (!this.ctx || this.muted) return false; const n = this.ctx.currentTime; if (n - (this.last[k] ?? -9) < gap) return false; this.last[k] = n; return true; }
  noise(buf, type, f0, f1, q, g, dur, rate = 1, delay = 0, pan = 0) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const gn = c.createGain(); gn.gain.setValueAtTime(.0001, t); gn.gain.linearRampToValueAtTime(g, t + .006); gn.gain.exponentialRampToValueAtTime(.0001, t + dur); let o = s.connect(fl).connect(gn); if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; o = o.connect(p); } o.connect(this.master); s.start(t, Math.random() * 2); s.stop(t + dur + .05);
  }
  tone(type, f0, f1, g, dur, delay = 0) { const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), gn = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur); gn.gain.setValueAtTime(.0001, t); gn.gain.linearRampToValueAtTime(g, t + .008); gn.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(gn).connect(this.master); o.start(t); o.stop(t + dur + .05); }
  _pos(x, z) { const d = Math.hypot(x - this.lx, z - this.lz); return { v: clamp(1.25 - d / this.range, .06, 1), p: clamp((x - this.lx) / this.range, -.8, .8) }; }
  crash(kind, x, z, k) {
    if (!this._ok('c' + kind, .055)) return; const { v, p } = this._pos(x, z), g = v * k * rnd(.6, 1);
    if (kind === 'glass') { this.noise(this.white, 'bandpass', 5200, 2600, 2.5, .2 * g, .34, rnd(.9, 1.3), 0, p); for (let i = 0; i < 3; i++) this.tone('sine', rnd(2300, 5200), rnd(1800, 2600), .022 * g, .18, rnd(0, .12)); this.noise(this.brown, 'lowpass', 420, 90, .7, .5 * g, .4, 1, 0, p); }
    else if (kind === 'wood') { this.noise(this.white, 'bandpass', rnd(900, 1500), 300, 1.8, .34 * g, .16, 1, 0, p); this.noise(this.brown, 'lowpass', 600, 120, .7, .4 * g, .22, 1.3, .02, p); }
    else if (kind === 'metal') { this.noise(this.white, 'bandpass', rnd(1500, 2600), 700, 9, .3 * g, .3, 1, 0, p); this.tone('triangle', rnd(180, 320), 90, .07 * g, .3); }
    else { this.noise(this.brown, 'lowpass', 760, 70, .8, .85 * g, .5, rnd(.8, 1.2), 0, p); this.noise(this.white, 'bandpass', 700, 220, .9, .15 * g, .24, 1, 0, p); }
  }
  boom(x, z, k) { if (!this._ok('boom', .09)) return; const { v } = this._pos(x, z), g = v * k; this.noise(this.brown, 'lowpass', 900, 40, .6, 1.5 * g, 1.8, .7); this.tone('sine', 95, 26, .6 * g, 1.1); this.noise(this.white, 'lowpass', 2600, 200, .5, .32 * g, .5); }
  slam(k) { if (!this._ok('slam', .28)) return; this.noise(this.brown, 'lowpass', 420, 34, .7, 1.4 * k, 2.2, .55); this.tone('sine', 62, 22, .5 * k, 1.4); }
  thunder(near = 1) { if (!this._ok('th', .12)) return; const d = near < .5 ? .5 : 0; this.noise(this.white, 'highpass', 1800, 700, .6, .28 * near, .16, 1, d); this.noise(this.brown, 'lowpass', 800, 45, .6, 1.25 * near + .15, 2.8, .6, d + .03); }
  shock() { if (!this._ok('sh', .2)) return; this.tone('sine', 150, 24, .75, 1); this.noise(this.white, 'bandpass', 260, 2600, .8, .35, .55); this.noise(this.brown, 'lowpass', 900, 60, .6, 1.2, 1.4, .8); }
  surge() { if (this._ok('su', .3)) this.noise(this.white, 'bandpass', 320, 1700, 1.3, .3, .8); }
  level() { if (!this._ok('lv', .3)) return;[196, 246.9, 293.7, 392, 587.3].forEach((f, i) => { this.tone('sawtooth', f, f * 1.003, .06, .9, i * .07); this.tone('triangle', f * 2, f * 2, .05, .8, i * .07); }); this.tone('sine', 72, 30, .6, 1.4); }
  coin() { if (this._ok('co', .08)) { this.tone('triangle', 740, 745, .07, .12); this.tone('triangle', 1110, 1115, .07, .26, .07); } }
  moo() { if (!this._ok('moo', .5)) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.linearRampToValueAtTime(178, t + .25); o.frequency.linearRampToValueAtTime(105, t + 1); f.type = 'bandpass'; f.Q.value = 2.4; f.frequency.setValueAtTime(320, t); f.frequency.linearRampToValueAtTime(720, t + .3); f.frequency.linearRampToValueAtTime(340, t + 1); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.34, t + .1); g.gain.exponentialRampToValueAtTime(.0001, t + 1.05); o.connect(f).connect(g).connect(this.master); o.start(t); o.stop(t + 1.1); }
  tick(hi) { if (this._ok('ti', .3)) this.tone('square', hi ? 1320 : 880, hi ? 1320 : 880, .06, .09); }
  siren() { if (!this._ok('si', 4)) return; const c = this.ctx, t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1300; for (const m of [1, 1.2]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(190 * m, t); o.frequency.linearRampToValueAtTime(415 * m, t + 2.2); o.frequency.setValueAtTime(415 * m, t + 4); o.frequency.linearRampToValueAtTime(170 * m, t + 7.2); o.connect(f); o.start(t); o.stop(t + 7.3); } g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.075, t + 1.4); g.gain.setValueAtTime(.075, t + 4); g.gain.linearRampToValueAtTime(.0001, t + 7.2); f.connect(g).connect(this.master); }
  finale() { if (!this._ok('fi', 1)) return;[98, 146.8, 196, 293.7].forEach((f, i) => this.tone('triangle', f, f * .998, .13, 4.5, i * .22)); this.tone('sine', 49, 40, .4, 4); }
}
