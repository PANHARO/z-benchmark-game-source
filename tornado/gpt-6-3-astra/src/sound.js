export class Soundtrack {
  constructor() {
    this.enabled = true
    this.paused = false
    this.lastImpact = -1
  }
  start() {
    if (!this.enabled || !window.AudioContext) return
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      return
    }
    const c = (this.ctx = new AudioContext())
    this.master = c.createGain()
    this.master.gain.value = 0.52
    const limit = c.createDynamicsCompressor()
    this.master.connect(limit).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const a = this.noise.getChannelData(0)
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1
    const wind = c.createBufferSource()
    wind.buffer = this.noise
    wind.loop = true
    this.filter = c.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 310
    this.filter.Q.value = 2
    this.wind = c.createGain()
    this.wind.gain.value = 0.001
    wind.connect(this.filter).connect(this.wind).connect(this.master)
    wind.start()
  }
  setActive(active) {
    this.paused = !active
    if (!this.ctx) return
    this.master.gain.setTargetAtTime(this.enabled && active ? 0.52 : 0, this.ctx.currentTime, 0.055)
  }
  update(power, time) {
    if (!this.ctx || !this.enabled) return
    this.wind.gain.setTargetAtTime(0.18 + power * 0.15, this.ctx.currentTime, 0.12)
    this.filter.frequency.setTargetAtTime(
      225 + Math.sin(time * 3) * 64 + power * 350,
      this.ctx.currentTime,
      0.18,
    )
  }
  note(freq, end, duration, amp, delay = 0, wave = 'sine') {
    if (!this.ctx || !this.enabled) return
    const c = this.ctx,
      t = c.currentTime + delay
    const o = c.createOscillator(),
      g = c.createGain()
    o.type = wave
    o.frequency.setValueAtTime(freq, t)
    o.frequency.exponentialRampToValueAtTime(end, t + duration)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(amp, t + 0.009)
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t + duration + 0.01)
  }
  crunch(big, delay = 0) {
    if (!this.ctx || !this.enabled) return
    const c = this.ctx,
      t = c.currentTime + delay
    if (t - this.lastImpact < 0.071 && !big) return
    this.lastImpact = t
    const o = c.createBufferSource(),
      filter = c.createBiquadFilter(),
      g = c.createGain()
    o.buffer = this.noise
    const len = big ? 0.82 : 0.23
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(big ? 3100 : 1500, t)
    filter.frequency.exponentialRampToValueAtTime(95, t + len)
    g.gain.setValueAtTime(big ? 0.67 : 0.27, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(filter).connect(g).connect(this.master)
    o.start(t, Math.random(), len)
    this.note(big ? 118 : 212, 34, len, big ? 0.45 : 0.19, delay)
    if (!big) this.note(520 + Math.random() * 165, 980, 0.12, 0.066, 0.025, 'triangle')
  }
  chord(end = false) {
    const seq = end ? [523, 440, 392, 262] : [392, 523, 659, 784, 1047]
    seq.forEach((f, i) => this.note(f, f, end ? 0.82 : 0.43, 0.19, i * (end ? 0.17 : 0.075), 'triangle'))
  }
}
