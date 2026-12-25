import * as T from 'three'
import { TAU, paintedTexture } from './graphics.js'

// Radial falloff, irregular edges, and a light upper rim for smoky filaments.
function mistMap(rng) {
  return paintedTexture(192, (ctx, S) => {
    function puff(x, y, r, alpha) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, 'rgba(222,222,255,' + alpha + ')')
      g.addColorStop(0.69, 'rgba(248,247,255,' + alpha * 0.71 + ')')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    puff(96, 96, 83, 0.66)
    for (let j = 0; j < 95; j++) {
      const a = rng() * TAU,
        d = rng() ** 0.55 * 67
      puff(96 + Math.cos(a) * d, 96 + Math.sin(a) * d, 9 + rng() * 22, 0.23)
    }
    for (let j = 0; j < 250; j++) puff(34 + rng() * 124, 35 + rng() * 122, 3 + rng() * 11, 0.09)
  })
}

export function atmosphere(root, rng) {
  const mist = mistMap(rng)
  const clouds = []
  const colors = [0x6750ca, 0x483487, 0x392c79, 0x9581ce, 0x6b54b3, 0x8d79dd, 0x463081]
  for (let j = 0; j < 84; j++) {
    const crown = j < 32
    const p = new T.Sprite(new T.SpriteMaterial({ map: mist, depthWrite: false, fog: false }))
    p.renderOrder = 1
    root.add(p)
    clouds.push({
      p,
      crown,
      phase: rng() * TAU,
      t: rng(),
      color: colors[j % colors.length],
      rate: 0.8 + rng() * 0.74,
      r: rng(),
      w: 2.35 + rng() * 2.85,
    })
  }
  const arcs = []
  const glowMat = new T.MeshBasicMaterial({
    color: 0x9154ff,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0.72,
    side: T.DoubleSide,
  })
  const coreMat = new T.MeshBasicMaterial({
    color: 0xe7edff,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    fog: false,
  })
  // Jagged paths run along the wind shear. A wide additive strip surrounds the core.
  for (let j = 0; j < 6; j++) {
    const n = 23
    const strip = new T.BufferGeometry()
    const pos = new Float32Array((n + 1) * 6)
    const idx = []
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
    strip.setIndex(idx)
    strip.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage))
    const obj = new T.Mesh(strip, j % 2 ? coreMat : glowMat)
    obj.frustumCulled = false
    obj.renderOrder = j % 2 ? 6 : 5
    root.add(obj)
    arcs.push({ obj, pos, n })
  }
  const jitter = new Float32Array(100)
  let last = -1
  function update(time, lean, power) {
    for (const b of clouds) {
      const a = b.phase - time * b.rate
      const cycle = (b.t + time * 0.24) % 1
      const t = b.crown ? 0.95 + 0.062 * Math.sin(b.phase + time * 1.5) : cycle
      const r =
        0.7 +
        2.75 * Math.sqrt(t + 0.004) +
        1.1 * t +
        3.52 * t * t * t +
        (b.r - 0.21) * (b.crown ? 1.53 : 1.1)
      const x =
        Math.cos(a) * r + lean.x * t * t + Math.sin(t * 6.4 + time * 0.94) * 1.05 * Math.sin(t * 2.8)
      const z =
        Math.sin(a) * r + lean.y * t * t + Math.cos(t * 6 - time * 0.71) * 0.67 * Math.sin(t * 2.8)
      const w = b.w * (b.crown ? 1.42 : 1 + t * 0.31)
      b.p.position.set(x, t * 17.5, z)
      b.p.scale.set(w, w * (b.crown ? 0.57 : 0.37), 1)
      b.p.material.rotation = -0.2 * Math.cos(a - 1.05)
      b.p.material.opacity = b.crown ? 0.61 : 0.48 * Math.sin(t * Math.PI)
      b.p.material.color.set(b.color).multiplyScalar(1 + power * 0.6 + Math.sin(a - 1) * 0.39)
    }
    const frame = Math.floor(time * 11)
    if (frame !== last) {
      last = frame
      for (let i = 0; i < jitter.length; i++) jitter[i] = rng() - 0.5
    }
    for (let i = 0; i < arcs.length; i++) {
      const { obj, pos, n } = arcs[i]
      const j = i >> 1
      const cycle = (time * 0.65 + j * 0.36) % 1
      obj.visible = cycle < 0.125 || power > 0.48
      if (!obj.visible) continue
      const start = 1.5 + j * 2.1 - time * 1.27
      const h = 0.13 + j * 0.15
      for (let k = 0; k <= n; k++) {
        const f = k / n,
          t = h + f * 0.45
        const a = start + f * 1.44 + jitter[k + j * 26] * 0.42
        const r =
          1.43 + 2.75 * Math.sqrt(t + 0.004) + 1.1 * t + 3.52 * t * t * t + 0.41 * jitter[k + j * 24 + 1]
        const x =
          Math.cos(a) * r + lean.x * t * t + Math.sin(t * 6.4 + time * 0.94) * 1.05 * Math.sin(t * 2.8)
        const z =
          Math.sin(a) * r + lean.y * t * t + Math.cos(t * 6 - time * 0.71) * 0.67 * Math.sin(t * 2.8)
        const y = t * 17.5 + jitter[k + j * 24 + 4] * 0.54
        const w = (i % 2 ? 0.047 : 0.163) * Math.sin(f * Math.PI) ** 0.46
        pos.set([x - w, y - w, z + w, x + w, y + w, z - w], k * 6)
      }
      obj.geometry.attributes.position.needsUpdate = true
    }
  }
  return { update }
}
