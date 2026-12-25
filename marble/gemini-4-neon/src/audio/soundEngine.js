// Lightweight procedural Web Audio synthesizer for realistic glass, brass & chrome clacks.
// Completely procedural (zero external audio files), rate-limited, muted until user enables.

export class SoundEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
    this.lastTriggerMs = 0;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  playImpact(intensity, kind = 'brass') {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    // Rate-limit to keep dense marble streams acoustic and crisp rather than noisy
    if (nowMs - this.lastTriggerMs < 38) return;
    this.lastTriggerMs = nowMs;

    const t = this.ctx.currentTime;
    const gainVal = Math.min(0.14, Math.max(0.012, intensity * 0.11));

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const jitter = 0.94 + Math.random() * 0.12;
    if (kind === 'marble') {
      // Crisp borosilicate glass-on-glass click
      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(2850 * jitter, t);
      overtone.frequency.setValueAtTime(5120 * jitter, t);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);
    } else if (kind === 'glass') {
      // Delicate crystal ring
      osc.type = 'sine';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(1920 * jitter, t);
      overtone.frequency.setValueAtTime(3460 * jitter, t);
      gain.gain.setValueAtTime(gainVal * 0.72, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.065);
    } else if (kind === 'steel') {
      // Bright chrome peg ping
      osc.type = 'triangle';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(1640 * jitter, t);
      overtone.frequency.setValueAtTime(4180 * jitter, t);
      gain.gain.setValueAtTime(gainVal * 0.9, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
    } else {
      // Warm brushed brass tick
      osc.type = 'triangle';
      overtone.type = 'sine';
      osc.frequency.setValueAtTime(980 * jitter, t);
      overtone.frequency.setValueAtTime(2280 * jitter, t);
      gain.gain.setValueAtTime(gainVal * 0.8, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
    }

    const overGain = this.ctx.createGain();
    overGain.gain.setValueAtTime(0.35, t);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(t);
    overtone.start(t);
    osc.stop(t + 0.11);
    overtone.stop(t + 0.11);
  }
}
