import * as T from 'three'

export const TAU = Math.PI * 2
export const clamp = (x, low, high) => Math.min(high, Math.max(low, x))
export const mix = (x, y, t) => x + (y - x) * t
export function seedRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function createStage() {
  const canvas = document.querySelector('#scene')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.PerspectiveCamera(43, 1, 0.5, 335)
  const scene = new T.Scene()
  scene.background = new T.Color(0x9cdefc)
  scene.fog = new T.FogExp2(0xadddff, 0.0066)
  const hemi = new T.HemisphereLight(0xfffaff, 0xbbb0eb, 1.61)
  const key = new T.DirectionalLight(0xffedd4, 2.7)
  key.castShadow = true
  const shadow = key.shadow
  shadow.mapSize.set(2048, 2048)
  Object.assign(shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 4, far: 220 })
  shadow.normalBias = 0.027
  shadow.bias = -0.00018
  shadow.radius = 2
  shadow.intensity = 0.94
  scene.add(key, key.target, hemi)
  const rim = new T.DirectionalLight(0xb5dcff, 0.66)
  rim.position.set(2, 3, -6)
  scene.add(rim)
  let scale = 1
  function resize() {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    camera.fov = 43 + clamp(1.21 - w / h, 0, 0.8) * 18
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8, Math.sqrt(3100000 / (w * h))) * scale)
    renderer.setSize(w, h, false)
  }
  resize()
  addEventListener('resize', resize)
  let lastX = 0,
    lastZ = 0
  function draw(x, z) {
    if (Math.abs(lastX - x) > 1 || Math.abs(lastZ - z) > 1) {
      lastX = Math.round(x)
      lastZ = Math.round(z)
    }
    key.target.position.set(lastX, 0, lastZ)
    key.position.set(lastX - 48, 87, lastZ + 44)
    renderer.render(scene, camera)
  }
  function lowerResolution() {
    if (scale <= 0.67) return
    scale *= 0.81
    resize()
  }
  return { scene, camera, renderer, draw, lowerResolution }
}

// Rounded corners keep sidewalks and grass inside the curbs at intersections.
function sidewalk() {
  const p = new T.Shape()
  const r = 0.073,
    b = 0.5 - r
  p.moveTo(-b, -0.5)
  p.lineTo(b, -0.5)
  p.quadraticCurveTo(0.5, -0.5, 0.5, -b)
  p.lineTo(0.5, b)
  p.quadraticCurveTo(0.5, 0.5, b, 0.5)
  p.lineTo(-b, 0.5)
  p.quadraticCurveTo(-0.5, 0.5, -0.5, b)
  p.lineTo(-0.5, -b)
  p.quadraticCurveTo(-0.5, -0.5, -b, -0.5)
  const g = new T.ExtrudeGeometry(p, { curveSegments: 3, depth: 1, bevelEnabled: false })
  return g.rotateX(-Math.PI / 2).translate(0, -0.5, 0)
}

export function paintedTexture(size, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d'), size)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}
export const glowMap = paintedTexture(128, (ctx) => {
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#fff')
  g.addColorStop(0.45, '#ffffff8a')
  g.addColorStop(0.77, '#ffffff26')
  g.addColorStop(1, '#ffffff00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
})
const fadeMat = new T.MeshBasicMaterial({
  transparent: true,
  map: glowMap,
  opacity: 0.43,
  depthWrite: false,
})
const paint = new T.MeshLambertMaterial({ flatShading: true })
const geometries = {
  box: new T.BoxGeometry(),
  detail: new T.BoxGeometry(),
  tree: new T.IcosahedronGeometry(0.56, 0),
  ball: new T.DodecahedronGeometry(0.54, 0),
  pole: new T.CylinderGeometry(0.5, 0.5, 1, 8),
  cone: new T.CylinderGeometry(0.04, 0.5, 1, 7),
  lot: sidewalk(),
  shade: new T.PlaneGeometry().rotateX(-Math.PI / 2),
}
const dummy = new T.Object3D()
const tint = new T.Color()
export class Batch {
  constructor(scene, kind, capacity, material) {
    this.scene = scene
    this.kind = kind
    this.material = material || (kind === 'shade' ? fadeMat : paint)
    this.allocate(capacity)
    this.count = 0
  }
  allocate(capacity) {
    const prev = this.mesh
    const m = new T.InstancedMesh(geometries[this.kind], this.material, capacity)
    if (prev) {
      m.instanceMatrix.array.set(prev.instanceMatrix.array)
      if (prev.instanceColor) {
        m.setColorAt(0, tint)
        m.instanceColor.array.set(prev.instanceColor.array)
      }
      this.scene.remove(prev)
      prev.dispose()
    }
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    m.frustumCulled = false
    m.castShadow = !['shade', 'lot', 'detail'].includes(this.kind)
    m.receiveShadow = this.kind !== 'shade'
    this.scene.add(m)
    this.mesh = m
    this.capacity = capacity
  }
  put(x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) {
    if (this.count === this.capacity) this.allocate(this.capacity * 2)
    dummy.position.set(x, y, z)
    dummy.rotation.set(rx, ry, rz, 'YXZ')
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    this.mesh.setMatrixAt(this.count, dummy.matrix)
    this.mesh.setColorAt(this.count, tint.set(color))
    return this.count++
  }
  flush() {
    this.mesh.count = this.count
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    this.count = 0
  }
}
export const batches = (scene, kinds) =>
  Object.fromEntries(
    kinds.map((k) => [k, new Batch(scene, k, k === 'detail' ? 12000 : k === 'box' ? 5000 : 900)]),
  )
export const flush = (group) => {
  for (const k in group) group[k].flush()
}
