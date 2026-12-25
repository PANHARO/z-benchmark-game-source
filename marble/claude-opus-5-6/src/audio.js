// Tiny synthesiser: glassy marble clicks and pins tuned to a pentatonic scale.
const SCALE = [0, 2, 4, 7, 9];
export class Sound {
  constructor() { this.on = false; this.last = 0; this.perId = new Map(); }
  toggle() {
    this.on = !this.on;
    if (this.on && !this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) { this.on = false; return false; }
      this.ctx = new C(); this.out = this.ctx.createGain(); this.out.gain.value = 0.5;
      const comp = this.ctx.createDynamicsCompressor(); this.out.connect(comp).connect(this.ctx.destination);
    }
    this.ctx?.[this.on ? 'resume' : 'suspend'](); return this.on;
  }
  ping(freq, gain, decay, pan, partial) {
    const c = this.ctx, t = c.currentTime + Math.random() * 0.012, p = c.createStereoPanner(); p.pan.value = pan; p.connect(this.out);
    for (const [m, g, d] of [[1, 1, 1], [partial, 0.35, 0.45]]) {
      const o = c.createOscillator(), v = c.createGain(); o.frequency.value = freq * m;
      v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain * g, t + 0.002); v.gain.exponentialRampToValueAtTime(0.0001, t + decay * d);
      o.connect(v).connect(p); o.start(t); o.stop(t + decay * d + 0.02);
    }
  }
  play(events, w) {
    if (!this.on) return; const now = this.ctx.currentTime; let n = 0;
    for (const e of events) {
      if (n > 3 || now - this.last < 0.02) break;
      const id = w.id[e.i]; if (now - (this.perId.get(id) || 0) < 0.07) continue;
      const lv = Math.min(1, (e.v / 4) ** 1.5), pan = Math.max(-0.8, Math.min(0.8, e.x / 9));
      if (lv < 0.03) continue;
      if (e.mat === 'pin' || e.mat === 'rotor') { const s = Math.round((e.x + 6.1) * 3.4 + e.y); this.ping(392 * 2 ** ((SCALE[((s % 5) + 5) % 5] + 12 * (Math.floor(s / 5) % 3)) / 12), 0.16 * lv + 0.03, 0.9, pan, 2.76); }
      else if (e.mat === 'marble') this.ping(2100 + (id % 7) * 130, 0.1 * lv, 0.07, pan, 1.83);
      else if (e.mat === 'stop') this.ping(523 * (e.y > 2.6 ? 1.5 : e.y > 1.7 ? 1.25 : 1), 0.22 * lv + 0.02, 1.1, pan, 2.4);
      else this.ping(900 + (id % 5) * 90, 0.05 * lv, 0.06, pan, 2.2);
      this.perId.set(id, now); this.last = now; n++;
    }
    if (this.perId.size > 500) this.perId.clear();
  }
}
