import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  NoColorSpace,
  EquirectangularReflectionMapping,
  PMREMGenerator,
} from 'three'

function makeCanvas(g, t) {
  const e = document.createElement('canvas')
  ;((e.width = g), (e.height = t))
  const s = e.getContext('2d')
  return [e, s]
}
function finalizeTexture(g, t = 1, e = 1, s = !0) {
  const o = new CanvasTexture(g)
  return (
    (o.wrapS = RepeatWrapping),
    (o.wrapT = RepeatWrapping),
    o.repeat.set(t, e),
    (o.anisotropy = 8),
    (o.colorSpace = s ? SRGBColorSpace : NoColorSpace),
    (o.needsUpdate = !0),
    o
  )
}
function createRoadTexture(g) {
  const [t, e] = makeCanvas(256, 256)
  ;((e.fillStyle = '#2d333d'), e.fillRect(0, 0, 256, 256))
  for (let s = 0; s < 1800; s++) {
    const o = (s * 73) % 256,
      a = (s * 139 + Math.floor(s / 4)) % 256,
      h = 38 + ((s * 29) % 24)
    ;((e.fillStyle = `rgb(${h}, ${h + 4}, ${h + 10})`), e.fillRect(o, a, 2, 2))
  }
  ;(e.save(),
    g || (e.translate(128, 128), e.rotate(Math.PI / 2), e.translate(-128, -128)),
    (e.fillStyle = 'rgba(15, 20, 28, 0.35)'),
    e.fillRect(0, 0, 12, 256),
    e.fillRect(244, 0, 12, 256),
    (e.fillStyle = 'rgba(241, 245, 249, 0.72)'),
    e.fillRect(14, 0, 5, 256),
    e.fillRect(237, 0, 5, 256),
    (e.fillStyle = '#facc15'))
  for (let s = 10; s < 256; s += 44) (e.fillRect(121, s, 5, 24), e.fillRect(130, s, 5, 24))
  return (e.restore(), finalizeTexture(t, 1, 1))
}
function createIntersectionTexture() {
  const [g, t] = makeCanvas(256, 256)
  ;((t.fillStyle = '#2c323c'), t.fillRect(0, 0, 256, 256))
  for (let s = 0; s < 1400; s++) {
    const o = (s * 97) % 256,
      a = (s * 151) % 256,
      h = 36 + ((s * 19) % 22)
    ;((t.fillStyle = `rgb(${h}, ${h + 4}, ${h + 10})`), t.fillRect(o, a, 2, 2))
  }
  t.fillStyle = 'rgba(241, 245, 249, 0.85)'
  const e = 7
  for (let s = 0; s < e; s++) {
    const o = 30 + s * 29
    ;(t.fillRect(o, 8, 16, 28),
      t.fillRect(o, 220, 16, 28),
      t.fillRect(8, o, 28, 16),
      t.fillRect(220, o, 28, 16))
  }
  return (
    (t.fillStyle = '#475569'),
    t.beginPath(),
    t.arc(128, 128, 11, 0, Math.PI * 2),
    t.fill(),
    (t.strokeStyle = '#1e293b'),
    (t.lineWidth = 2),
    t.stroke(),
    finalizeTexture(g, 1, 1)
  )
}
function createSidewalkTexture() {
  const [g, t] = makeCanvas(256, 256)
  ;((t.fillStyle = '#cbd5e1'), t.fillRect(0, 0, 256, 256))
  const e = 32
  for (let s = 0; s < 256; s += e)
    for (let o = 0; o < 256; o += e) {
      const a = 198 + (((o * 7 + s * 13) % 15) - 7)
      ;((t.fillStyle = `rgb(${a}, ${a + 4}, ${a + 10})`), t.fillRect(o + 1, s + 1, e - 2, e - 2))
    }
  ;((t.strokeStyle = 'rgba(100, 116, 139, 0.35)'), (t.lineWidth = 1.5))
  for (let s = 0; s <= 256; s += e)
    (t.beginPath(),
      t.moveTo(s, 0),
      t.lineTo(s, 256),
      t.stroke(),
      t.beginPath(),
      t.moveTo(0, s),
      t.lineTo(256, s),
      t.stroke())
  return finalizeTexture(g, 3, 3)
}
function createGrassTexture() {
  const [g, t] = makeCanvas(256, 256)
  ;((t.fillStyle = '#4ea854'), t.fillRect(0, 0, 256, 256))
  for (let e = 0; e < 256; e += 32)
    ((t.fillStyle = e % 64 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(16,65,24,0.055)'),
      t.fillRect(e, 0, 32, 256))
  for (let e = 0; e < 2400; e++) {
    const s = (e * 83) % 256,
      o = (e * 197 + Math.floor(e / 3)) % 256,
      a = e % 3 === 0
    ;((t.fillStyle = a ? 'rgba(134, 239, 172, 0.22)' : 'rgba(22, 101, 52, 0.2)'), t.fillRect(s, o, 2, 3))
  }
  return finalizeTexture(g, 2, 2)
}
function createRooftopTexture() {
  const [g, t] = makeCanvas(256, 256)
  ;((t.fillStyle = '#52525b'), t.fillRect(0, 0, 256, 256))
  const e = t.createRadialGradient(128, 128, 12, 128, 128, 126)
  ;(e.addColorStop(0, '#3f3f46'),
    e.addColorStop(0.6, '#57534e'),
    e.addColorStop(1, '#78716c'),
    (t.fillStyle = e),
    t.fillRect(0, 0, 256, 256),
    (t.strokeStyle = 'rgba(24, 24, 27, 0.72)'),
    (t.lineWidth = 2.5))
  for (let s = 0; s < 9; s++) {
    const o = (s / 9) * Math.PI * 2 + 0.2
    ;(t.beginPath(), t.moveTo(128, 128))
    let a = 128,
      h = 128
    for (let n = 1; n <= 5; n++) {
      const i = Math.sin(s * 11 + n * 4.7) * 14
      ;((a = 128 + Math.cos(o) * n * 22 + i), (h = 128 + Math.sin(o) * n * 22 - i * 0.6), t.lineTo(a, h))
    }
    t.stroke()
  }
  for (let s = 0; s < 240; s++) {
    const o = ((s * 67 + 13) % 240) + 8,
      a = ((s * 113 + 29) % 240) + 8,
      h = 2 + (s % 6),
      n = 70 + ((s * 23) % 80)
    ;((t.fillStyle = `rgb(${n}, ${n - 2}, ${n - 5})`), t.fillRect(o, a, h, h * 0.8))
  }
  return finalizeTexture(g, 1, 1)
}
function createCloudPuffTexture() {
  const [g, t] = makeCanvas(128, 128)
  t.clearRect(0, 0, 128, 128)
  const e = t.createRadialGradient(64, 64, 6, 64, 64, 62)
  ;(e.addColorStop(0, 'rgba(255, 255, 255, 1)'),
    e.addColorStop(0.35, 'rgba(245, 248, 255, 0.72)'),
    e.addColorStop(0.7, 'rgba(210, 220, 235, 0.24)'),
    e.addColorStop(1, 'rgba(200, 210, 225, 0)'),
    (t.fillStyle = e),
    t.fillRect(0, 0, 128, 128))
  const s = new CanvasTexture(g)
  return ((s.colorSpace = SRGBColorSpace), (s.needsUpdate = !0), s)
}
function createFacadeTexture(g) {
  const [t, e] = makeCanvas(256, 256)
  if (((e.fillStyle = g.wallColor), e.fillRect(0, 0, 256, 256), g.style === 'cottage')) {
    ;((e.strokeStyle = 'rgba(0, 0, 0, 0.08)'), (e.lineWidth = 2))
    for (let a = 0; a < 256; a += 14) (e.beginPath(), e.moveTo(0, a), e.lineTo(256, a), e.stroke())
  } else if (g.style === 'retail') {
    e.fillStyle = 'rgba(0,0,0,0.06)'
    for (let a = 0; a < 256; a += 12) {
      const h = (a / 12) % 2 === 0 ? 0 : 12
      for (let n = h; n < 256; n += 24) e.fillRect(n, a, 22, 10)
    }
  } else if (g.style === 'skyscraper') {
    const a = e.createLinearGradient(0, 0, 256, 256)
    ;(a.addColorStop(0, g.wallColor),
      a.addColorStop(0.5, g.windowColor),
      a.addColorStop(1, g.wallColor),
      (e.fillStyle = a),
      e.fillRect(0, 0, 256, 256))
  }
  const s = 256 / g.cols,
    o = 256 / g.rows
  if (g.style === 'apartment' || g.style === 'office' || g.style === 'skyscraper') {
    e.fillStyle = g.trimColor
    for (let a = 0; a < g.rows; a++) {
      const h = g.style === 'skyscraper' ? o * 0.22 : o * 0.2
      e.fillRect(0, a * o, 256, h)
    }
  }
  for (let a = 0; a < g.rows; a++)
    for (let h = 0; h < g.cols; h++) {
      const n = (a * 31 + h * 17 + g.cols * 7) % 11,
        i = g.style === 'skyscraper' ? 3 : g.style === 'office' ? 5 : 8,
        d = (g.style === 'skyscraper', o * 0.26),
        m = h * s + i,
        c = a * o + d,
        p = s - i * 2,
        u = o - d - (g.style === 'skyscraper' ? 4 : 8)
      if (
        ((g.style === 'cottage' || g.style === 'retail') &&
          ((e.fillStyle = g.trimColor),
          e.fillRect(m - 3, c - 3, p + 6, u + 6),
          g.style === 'cottage' &&
            g.accentColor &&
            ((e.fillStyle = g.accentColor),
            e.fillRect(m - 9, c - 2, 6, u + 4),
            e.fillRect(m + p + 3, c - 2, 6, u + 4))),
        n === 0 || n === 4 || n === 8)
      )
        e.fillStyle = g.windowGlow
      else {
        const f = e.createLinearGradient(m, c, m, c + u)
        ;(f.addColorStop(0, g.windowColor), f.addColorStop(1, '#1e293b'), (e.fillStyle = f))
      }
      ;(e.fillRect(m, c, p, u),
        (e.fillStyle = 'rgba(255, 255, 255, 0.22)'),
        e.beginPath(),
        e.moveTo(m + 2, c + 2),
        e.lineTo(m + p * 0.55, c + 2),
        e.lineTo(m + 2, c + u * 0.55),
        e.closePath(),
        e.fill(),
        g.style === 'cottage' &&
          ((e.fillStyle = g.trimColor),
          e.fillRect(m + p * 0.5 - 1, c, 2, u),
          e.fillRect(m, c + u * 0.5 - 1, p, 2)),
        g.style === 'apartment' &&
          (h + a) % 2 === 0 &&
          ((e.fillStyle = 'rgba(248, 250, 252, 0.82)'), e.fillRect(m - 2, c + u - 6, p + 4, 6)))
    }
  if (g.style === 'skyscraper') {
    e.fillStyle = g.trimColor
    for (let a = 0; a <= g.cols; a++) e.fillRect(a * s - 1.5, 0, 3, 256)
  }
  return finalizeTexture(t, 1, 1)
}
function createFacadeRoughnessTexture(g) {
  const [t, e] = makeCanvas(128, 128)
  ;((e.fillStyle = g ? '#383838' : '#b8b8b8'), e.fillRect(0, 0, 128, 128))
  const s = g ? 6 : 4,
    o = g ? 8 : 4,
    a = 128 / s,
    h = 128 / o
  e.fillStyle = g ? '#161616' : '#2a2a2a'
  for (let n = 0; n < o; n++) for (let i = 0; i < s; i++) e.fillRect(i * a + 3, n * h + 4, a - 6, h - 7)
  return finalizeTexture(t, 1, 1, !1)
}
function createProceduralEnvMap(g) {
  const [t, e] = makeCanvas(512, 256),
    s = e.createLinearGradient(0, 0, 0, 256)
  ;(s.addColorStop(0, '#1d4ed8'),
    s.addColorStop(0.32, '#60a5fa'),
    s.addColorStop(0.49, '#fef3c7'),
    s.addColorStop(0.51, '#64748b'),
    s.addColorStop(0.7, '#334155'),
    s.addColorStop(1, '#1e293b'),
    (e.fillStyle = s),
    e.fillRect(0, 0, 512, 256))
  const o = e.createRadialGradient(140, 72, 4, 140, 72, 56)
  ;(o.addColorStop(0, 'rgba(255, 253, 240, 1)'),
    o.addColorStop(0.3, 'rgba(254, 240, 138, 0.7)'),
    o.addColorStop(1, 'rgba(254, 240, 138, 0)'),
    (e.fillStyle = o),
    e.fillRect(60, 0, 160, 140),
    (e.fillStyle = 'rgba(255,255,255,0.35)'))
  for (let i = 0; i < 16; i++) {
    const d = (i * 47) % 512,
      m = 38 + (i % 4) * 18
    ;(e.beginPath(), e.ellipse(d, m, 42, 10, 0, 0, Math.PI * 2), e.fill())
  }
  const a = new CanvasTexture(t)
  ;((a.mapping = EquirectangularReflectionMapping), (a.colorSpace = SRGBColorSpace))
  const h = new PMREMGenerator(g)
  h.compileEquirectangularShader()
  const n = h.fromEquirectangular(a)
  return (a.dispose(), h.dispose(), n.texture)
}
function createProceduralAssets(g) {
  const t = [],
    e = (r) => (t.push(r), r),
    s = e(createRoadTexture(!1)),
    o = e(createRoadTexture(!0)),
    a = e(createIntersectionTexture()),
    h = e(createSidewalkTexture()),
    n = e(createGrassTexture()),
    i = e(createRooftopTexture()),
    d = e(createCloudPuffTexture()),
    m = [
      {
        wallColor: '#fef3c7',
        trimColor: '#ffffff',
        windowColor: '#38bdf8',
        windowGlow: '#fde68a',
        accentColor: '#ef4444',
        cols: 2,
        rows: 2,
        style: 'cottage',
      },
      {
        wallColor: '#fed7aa',
        trimColor: '#fffbeb',
        windowColor: '#0ea5e9',
        windowGlow: '#fef08a',
        accentColor: '#2563eb',
        cols: 2,
        rows: 2,
        style: 'cottage',
      },
      {
        wallColor: '#d1fae5',
        trimColor: '#ffffff',
        windowColor: '#38bdf8',
        windowGlow: '#fde047',
        accentColor: '#059669',
        cols: 2,
        rows: 2,
        style: 'cottage',
      },
      {
        wallColor: '#e0f2fe',
        trimColor: '#ffffff',
        windowColor: '#0284c7',
        windowGlow: '#fef08a',
        accentColor: '#f97316',
        cols: 2,
        rows: 2,
        style: 'cottage',
      },
      {
        wallColor: '#fce7f3',
        trimColor: '#ffffff',
        windowColor: '#38bdf8',
        windowGlow: '#fde68a',
        accentColor: '#7c3aed',
        cols: 2,
        rows: 2,
        style: 'cottage',
      },
    ].map((r) => e(createFacadeTexture(r))),
    c = [
      {
        wallColor: '#dc6b4a',
        trimColor: '#f8fafc',
        windowColor: '#38bdf8',
        windowGlow: '#fef08a',
        cols: 3,
        rows: 3,
        style: 'retail',
      },
      {
        wallColor: '#eab308',
        trimColor: '#fefce8',
        windowColor: '#0ea5e9',
        windowGlow: '#fde047',
        cols: 3,
        rows: 3,
        style: 'retail',
      },
      {
        wallColor: '#14b8a6',
        trimColor: '#f0fdfa',
        windowColor: '#0369a1',
        windowGlow: '#fef9c3',
        cols: 3,
        rows: 3,
        style: 'retail',
      },
      {
        wallColor: '#e15b64',
        trimColor: '#fff1f2',
        windowColor: '#38bdf8',
        windowGlow: '#fde68a',
        cols: 3,
        rows: 3,
        style: 'retail',
      },
    ].map((r) => e(createFacadeTexture(r))),
    p = [
      {
        wallColor: '#f1f5f9',
        trimColor: '#fb923c',
        windowColor: '#0284c7',
        windowGlow: '#fef08a',
        cols: 4,
        rows: 4,
        style: 'apartment',
      },
      {
        wallColor: '#fef9c3',
        trimColor: '#0d9488',
        windowColor: '#0369a1',
        windowGlow: '#fde68a',
        cols: 4,
        rows: 4,
        style: 'apartment',
      },
      {
        wallColor: '#ffedd5',
        trimColor: '#e11d48',
        windowColor: '#0ea5e9',
        windowGlow: '#fef08a',
        cols: 4,
        rows: 4,
        style: 'apartment',
      },
      {
        wallColor: '#e0e7ff',
        trimColor: '#4f46e5',
        windowColor: '#0284c7',
        windowGlow: '#fef08a',
        cols: 4,
        rows: 4,
        style: 'apartment',
      },
    ].map((r) => e(createFacadeTexture(r))),
    u = [
      {
        wallColor: '#cbd5e1',
        trimColor: '#475569',
        windowColor: '#0ea5e9',
        windowGlow: '#bae6fd',
        cols: 5,
        rows: 6,
        style: 'office',
      },
      {
        wallColor: '#f5d0a9',
        trimColor: '#9a3412',
        windowColor: '#0369a1',
        windowGlow: '#fef08a',
        cols: 5,
        rows: 6,
        style: 'office',
      },
      {
        wallColor: '#d6d3d1',
        trimColor: '#0f766e',
        windowColor: '#06b6d4',
        windowGlow: '#cffafe',
        cols: 5,
        rows: 6,
        style: 'office',
      },
    ].map((r) => e(createFacadeTexture(r))),
    w = [
      {
        wallColor: '#0369a1',
        trimColor: '#e0f2fe',
        windowColor: '#38bdf8',
        windowGlow: '#fef9c3',
        cols: 6,
        rows: 8,
        style: 'skyscraper',
      },
      {
        wallColor: '#0f766e',
        trimColor: '#ccfbf1',
        windowColor: '#2dd4bf',
        windowGlow: '#fef08a',
        cols: 6,
        rows: 8,
        style: 'skyscraper',
      },
      {
        wallColor: '#3730a3',
        trimColor: '#c7d2fe',
        windowColor: '#60a5fa',
        windowGlow: '#fde68a',
        cols: 6,
        rows: 8,
        style: 'skyscraper',
      },
      {
        wallColor: '#1e3a5f',
        trimColor: '#fbbf24',
        windowColor: '#38bdf8',
        windowGlow: '#fef08a',
        cols: 6,
        rows: 8,
        style: 'skyscraper',
      },
    ].map((r) => e(createFacadeTexture(r))),
    f = { standard: e(createFacadeRoughnessTexture(!1)), glass: e(createFacadeRoughnessTexture(!0)) },
    l = e(createProceduralEnvMap(g))
  return {
    roadH: s,
    roadV: o,
    intersection: a,
    sidewalk: h,
    grass: n,
    rubble: i,
    cloudPuff: d,
    facades: { cottage: m, retail: c, apartment: p, office: u, skyscraper: w },
    facadeRoughness: f,
    envMap: l,
    dispose: () => {
      for (const r of t) r.dispose()
    },
  }
}

export { createProceduralAssets }
