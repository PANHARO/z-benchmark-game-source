import { clamp, lerp } from './settings.js'

class SoundEngine {
  ctx = null
  masterGain = null
  windGain = null
  windFilter = null
  rumbleGain = null
  rumbleOsc = null
  noiseBuffer = null
  muted = !1
  initialized = !1
  lastImpactTime = 0
  unlock() {
    if (this.initialized) {
      this.ctx?.state === 'suspended' && this.ctx.resume()
      return
    }
    const t = window.AudioContext || window.webkitAudioContext
    if (t)
      try {
        const e = new t()
        this.ctx = e
        const s = e.createGain()
        ;((s.gain.value = this.muted ? 0 : 0.65), s.connect(e.destination), (this.masterGain = s))
        const o = e.sampleRate * 3,
          a = e.createBuffer(1, o, e.sampleRate),
          h = a.getChannelData(0)
        let n = 0,
          i = 0,
          d = 0
        for (let l = 0; l < o; l++) {
          const r = Math.random() * 2 - 1
          ;((n = 0.997 * n + r * 0.029),
            (i = 0.985 * i + r * 0.032),
            (d = 0.95 * d + r * 0.048),
            (h[l] = clamp((n + i + d + r * 0.04) * 2.2, -1, 1)))
        }
        this.noiseBuffer = a
        const m = e.createBufferSource()
        ;((m.buffer = a), (m.loop = !0))
        const c = e.createBiquadFilter()
        ;((c.type = 'bandpass'), (c.frequency.value = 180), (c.Q.value = 0.85))
        const p = e.createGain()
        ;((p.gain.value = 0),
          m.connect(c),
          c.connect(p),
          p.connect(s),
          m.start(),
          (this.windFilter = c),
          (this.windGain = p))
        const u = e.createOscillator()
        ;((u.type = 'triangle'), (u.frequency.value = 44))
        const w = e.createBiquadFilter()
        ;((w.type = 'lowpass'), (w.frequency.value = 90))
        const f = e.createGain()
        ;((f.gain.value = 0),
          u.connect(w),
          w.connect(f),
          f.connect(s),
          u.start(),
          (this.rumbleOsc = u),
          (this.rumbleGain = f),
          (this.initialized = !0))
      } catch {}
  }
  setMuted(t) {
    ;((this.muted = t),
      this.masterGain &&
        this.ctx &&
        this.masterGain.gain.setTargetAtTime(t ? 0 : 0.65, this.ctx.currentTime, 0.04))
  }
  updateWind(t, e, s, o) {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.windGain ||
      !this.windFilter ||
      !this.rumbleGain ||
      !this.rumbleOsc
    )
      return
    const a = this.ctx.currentTime
    if (!t) {
      ;(this.windGain.gain.setTargetAtTime(0.02, a, 0.25),
        this.rumbleGain.gain.setTargetAtTime(0, a, 0.25))
      return
    }
    const h = e / 5,
      n = lerp(0.14, 0.38, h) + s * 0.08 + o * 0.14,
      i = lerp(240, 125, h) + s * 90 + o * 180,
      d = lerp(0.03, 0.22, h) + o * 0.1
    ;(this.windGain.gain.setTargetAtTime(n, a, 0.08),
      this.windFilter.frequency.setTargetAtTime(i, a, 0.08),
      this.rumbleGain.gain.setTargetAtTime(d, a, 0.1),
      this.rumbleOsc.frequency.setTargetAtTime(lerp(56, 34, h), a, 0.15))
  }
  playBuildingCollapse(t) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return
    const e = this.ctx.currentTime
    if (e - this.lastImpactTime < 0.045) return
    this.lastImpactTime = e
    const s = this.ctx.createOscillator(),
      o = this.ctx.createGain()
    s.type = 'sine'
    const a = lerp(115, 58, (t - 1) / 3)
    ;(s.frequency.setValueAtTime(a, e),
      s.frequency.exponentialRampToValueAtTime(24, e + 0.32 + t * 0.08),
      o.gain.setValueAtTime(0.28 + t * 0.08, e),
      o.gain.exponentialRampToValueAtTime(0.001, e + 0.36 + t * 0.1),
      s.connect(o),
      o.connect(this.masterGain),
      s.start(e),
      s.stop(e + 0.45 + t * 0.1))
    const h = this.ctx.createBufferSource()
    h.buffer = this.noiseBuffer
    const n = this.ctx.createBiquadFilter()
    ;((n.type = 'lowpass'),
      n.frequency.setValueAtTime(900 + t * 240, e),
      n.frequency.exponentialRampToValueAtTime(160, e + 0.42 + t * 0.1))
    const i = this.ctx.createGain()
    if (
      (i.gain.setValueAtTime(0.24 + t * 0.07, e),
      i.gain.exponentialRampToValueAtTime(0.001, e + 0.48 + t * 0.12),
      h.connect(n),
      n.connect(i),
      i.connect(this.masterGain),
      h.start(e, Math.random() * 1.5, 0.6 + t * 0.14),
      t >= 3)
    )
      for (let d = 0; d < 3; d++) {
        const m = this.ctx.createOscillator(),
          c = this.ctx.createGain()
        ;((m.type = 'triangle'),
          m.frequency.setValueAtTime(2200 + Math.random() * 1800, e + d * 0.04),
          c.gain.setValueAtTime(0.045, e + d * 0.04),
          c.gain.exponentialRampToValueAtTime(0.001, e + d * 0.04 + 0.18),
          m.connect(c),
          c.connect(this.masterGain),
          m.start(e + d * 0.04),
          m.stop(e + d * 0.04 + 0.2))
      }
  }
  playPropPop(t = 1) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return
    const e = this.ctx.currentTime
    if (e - this.lastImpactTime < 0.03) return
    this.lastImpactTime = e
    const s = this.ctx.createOscillator(),
      o = this.ctx.createGain()
    ;((s.type = 'triangle'),
      s.frequency.setValueAtTime(220 * t, e),
      s.frequency.exponentialRampToValueAtTime(520 * t, e + 0.09),
      o.gain.setValueAtTime(0.09, e),
      o.gain.exponentialRampToValueAtTime(0.001, e + 0.11),
      s.connect(o),
      o.connect(this.masterGain),
      s.start(e),
      s.stop(e + 0.12))
  }
  playTierUp(t) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return
    const e = this.ctx.currentTime
    ;[196, 246.94, 293.66, 392 + t * 28].forEach((o, a) => {
      if (!this.ctx || !this.masterGain) return
      const h = this.ctx.createOscillator(),
        n = this.ctx.createGain()
      h.type = a === 0 ? 'sawtooth' : 'triangle'
      const i = this.ctx.createBiquadFilter()
      ;((i.type = 'lowpass'),
        (i.frequency.value = 1400),
        h.frequency.setValueAtTime(o, e + a * 0.055),
        n.gain.setValueAtTime(0.001, e + a * 0.055),
        n.gain.linearRampToValueAtTime(0.11, e + a * 0.055 + 0.04),
        n.gain.exponentialRampToValueAtTime(0.001, e + a * 0.055 + 0.72),
        h.connect(i),
        i.connect(n),
        n.connect(this.masterGain),
        h.start(e + a * 0.055),
        h.stop(e + a * 0.055 + 0.76))
    })
  }
  playNova() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return
    const t = this.ctx.currentTime,
      e = this.ctx.createOscillator(),
      s = this.ctx.createGain()
    ;((e.type = 'sawtooth'),
      e.frequency.setValueAtTime(160, t),
      e.frequency.exponentialRampToValueAtTime(28, t + 0.55),
      s.gain.setValueAtTime(0.32, t),
      s.gain.exponentialRampToValueAtTime(0.001, t + 0.58),
      e.connect(s),
      s.connect(this.masterGain),
      e.start(t),
      e.stop(t + 0.6))
    const o = this.ctx.createBufferSource()
    o.buffer = this.noiseBuffer
    const a = this.ctx.createBiquadFilter()
    ;((a.type = 'bandpass'),
      a.frequency.setValueAtTime(1200, t),
      a.frequency.exponentialRampToValueAtTime(220, t + 0.65))
    const h = this.ctx.createGain()
    ;(h.gain.setValueAtTime(0.36, t),
      h.gain.exponentialRampToValueAtTime(0.001, t + 0.68),
      o.connect(a),
      a.connect(h),
      h.connect(this.masterGain),
      o.start(t, 0, 0.72))
  }
  playThunder(t) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return
    const e = this.ctx.currentTime,
      s = this.ctx.createBufferSource()
    s.buffer = this.noiseBuffer
    const o = this.ctx.createBiquadFilter()
    ;((o.type = 'lowpass'),
      o.frequency.setValueAtTime(320, e),
      o.frequency.exponentialRampToValueAtTime(65, e + 1.5))
    const a = this.ctx.createGain()
    ;(a.gain.setValueAtTime(0.28 * t, e),
      a.gain.exponentialRampToValueAtTime(0.001, e + 1.6),
      s.connect(o),
      o.connect(a),
      a.connect(this.masterGain),
      s.start(e, Math.random(), 1.65))
  }
  playTick(t) {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return
    const e = this.ctx.currentTime,
      s = this.ctx.createOscillator(),
      o = this.ctx.createGain()
    ;((s.type = 'sine'),
      (s.frequency.value = t ? 880 : 620),
      o.gain.setValueAtTime(0.08, e),
      o.gain.exponentialRampToValueAtTime(0.001, e + 0.08),
      s.connect(o),
      o.connect(this.masterGain),
      s.start(e),
      s.stop(e + 0.09))
  }
  dispose() {
    ;(this.ctx && (this.ctx.close(), (this.ctx = null)), (this.initialized = !1))
  }
}

export { SoundEngine }
