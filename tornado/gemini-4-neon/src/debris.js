import {
  Object3D,
  Matrix4,
  Vector2,
  Color,
  Group,
  BoxGeometry,
  ConeGeometry,
  IcosahedronGeometry,
  MeshStandardMaterial,
  InstancedMesh,
} from 'three'
import { clamp } from './settings.js'

const debrisDummy = new Object3D(),
  debrisHiddenMatrix = new Matrix4().makeScale(0, 0, 0),
  screenPoint = new Vector2(),
  debrisColor = new Color()
class DebrisSystem {
  root = new Group()
  activeDebrisCount = 0
  pools
  dustMesh
  puffs = []
  dustCursor = 0
  disposables = []
  constructor(t) {
    t.add(this.root)
    const e = new BoxGeometry(1.45, 0.95, 0.72),
      s = new BoxGeometry(0.34, 2.5, 0.34),
      o = new ConeGeometry(1.15, 0.95, 4),
      a = new BoxGeometry(1.15, 1.15, 0.14),
      h = new ConeGeometry(1.3, 3.6, 6),
      n = new IcosahedronGeometry(1, 1),
      i = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.78, metalness: 0.08 }),
      d = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.55 }),
      m = new MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.15,
        metalness: 0.72,
        envMapIntensity: 1.4,
      }),
      c = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: !0 }),
      p = new MeshStandardMaterial({
        color: '#d6d3d1',
        roughness: 1,
        metalness: 0,
        transparent: !0,
        opacity: 0.62,
        flatShading: !0,
        depthWrite: !1,
      })
    this.disposables.push(e, s, o, a, h, n, i, d, m, c, p)
    const u = (f, l, r, M, S) => {
      const y = new InstancedMesh(l, r, M)
      ;((y.castShadow = S), (y.receiveShadow = !0), (y.frustumCulled = !1))
      const v = []
      for (let x = 0; x < M; x++)
        (y.setMatrixAt(x, debrisHiddenMatrix),
          y.setColorAt(x, debrisColor.setHex(16777215)),
          v.push({
            active: !1,
            archetype: f,
            poolIndex: x,
            x: 0,
            y: -99,
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            rx: 0,
            ry: 0,
            rz: 0,
            avx: 0,
            avy: 0,
            avz: 0,
            sx: 1,
            sy: 1,
            sz: 1,
            mass: 1,
            age: 0,
            maxAge: 14,
            swirlTime: 0,
            maxSwirlTime: 7,
            flung: !1,
            novaProjectile: !1,
          }))
      return (
        (y.instanceMatrix.needsUpdate = !0),
        y.instanceColor && (y.instanceColor.needsUpdate = !0),
        this.root.add(y),
        { mesh: y, bodies: v, cursor: 0, capacity: M }
      )
    }
    this.pools = {
      slab: u('slab', e, i, 360, !0),
      beam: u('beam', s, d, 160, !0),
      roof: u('roof', o, i, 130, !0),
      shard: u('shard', a, m, 220, !1),
      tree: u('tree', h, c, 110, !0),
    }
    const w = 220
    ;((this.dustMesh = new InstancedMesh(n, p, w)),
      (this.dustMesh.frustumCulled = !1),
      (this.dustMesh.renderOrder = 2))
    for (let f = 0; f < w; f++)
      (this.dustMesh.setMatrixAt(f, debrisHiddenMatrix),
        this.puffs.push({
          active: !1,
          x: 0,
          y: -99,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          age: 0,
          maxAge: 1.5,
          startScale: 1,
          endScale: 3,
        }))
    ;((this.dustMesh.instanceMatrix.needsUpdate = !0), this.root.add(this.dustMesh))
  }
  clear() {
    const t = Object.keys(this.pools)
    for (const e of t) {
      const s = this.pools[e]
      for (let o = 0; o < s.capacity; o++)
        ((s.bodies[o].active = !1), s.mesh.setMatrixAt(o, debrisHiddenMatrix))
      ;((s.mesh.instanceMatrix.needsUpdate = !0), (s.cursor = 0))
    }
    for (let e = 0; e < this.puffs.length; e++)
      ((this.puffs[e].active = !1), this.dustMesh.setMatrixAt(e, debrisHiddenMatrix))
    ;((this.dustMesh.instanceMatrix.needsUpdate = !0), (this.activeDebrisCount = 0))
  }
  spawnDustPuff(t, e, s, o = 1.2, a = 4.5, h = 1.3) {
    const n = this.puffs[this.dustCursor]
    ;((this.dustCursor = (this.dustCursor + 1) % this.puffs.length),
      (n.active = !0),
      (n.x = t),
      (n.y = e),
      (n.z = s),
      (n.vx = (Math.random() - 0.5) * 7),
      (n.vy = 2.5 + Math.random() * 5.5),
      (n.vz = (Math.random() - 0.5) * 7),
      (n.age = 0),
      (n.maxAge = h * (0.75 + Math.random() * 0.5)),
      (n.startScale = o),
      (n.endScale = a))
  }
  spawnPiece(t) {
    const e = this.pools[t.archetype],
      s = e.bodies[e.cursor]
    ;((e.cursor = (e.cursor + 1) % e.capacity),
      (s.active = !0),
      (s.x = t.x),
      (s.y = t.y),
      (s.z = t.z),
      (s.vx = t.vx ?? (Math.random() - 0.5) * 10),
      (s.vy = t.vy ?? 5 + Math.random() * 9),
      (s.vz = t.vz ?? (Math.random() - 0.5) * 10),
      (s.rx = Math.random() * Math.PI * 2),
      (s.ry = Math.random() * Math.PI * 2),
      (s.rz = Math.random() * Math.PI * 2),
      (s.avx = (Math.random() - 0.5) * 9),
      (s.avy = (Math.random() - 0.5) * 9),
      (s.avz = (Math.random() - 0.5) * 9),
      (s.sx = t.sx ?? 1),
      (s.sy = t.sy ?? 1),
      (s.sz = t.sz ?? 1),
      (s.mass = t.mass ?? 1),
      (s.age = 0),
      (s.maxAge = t.maxAge ?? 11 + Math.random() * 6),
      (s.swirlTime = 0),
      (s.maxSwirlTime = 4.5 + Math.random() * 5.5),
      (s.flung = !1),
      (s.novaProjectile = !1),
      e.mesh.setColorAt(s.poolIndex, t.color),
      e.mesh.instanceColor && (e.mesh.instanceColor.needsUpdate = !0))
  }
  spawnBuildingPeel(t, e, s = 4) {
    const o = e.x - t.x,
      a = e.z - t.z,
      h = Math.hypot(o, a) || 1,
      n = o / h,
      i = a / h
    for (let d = 0; d < s; d++) {
      const m = (t.style === 'skyscraper' || t.style === 'office') && Math.random() < 0.58,
        c = m ? 'shard' : Math.random() < 0.25 ? 'beam' : 'slab',
        p = t.x + n * t.width * 0.45 + (Math.random() - 0.5) * t.width * 0.5,
        u = 1.5 + Math.random() * Math.max(2, t.height * 0.85),
        w = t.z + i * t.depth * 0.45 + (Math.random() - 0.5) * t.depth * 0.5,
        f = m
          ? debrisColor.copy(t.accentColor).lerp(new Color('#bae6fd'), 0.45)
          : Math.random() < 0.3
            ? t.accentColor
            : t.primaryColor,
        l = 0.75 + Math.random() * 0.65
      this.spawnPiece({
        archetype: c,
        x: p,
        y: u,
        z: w,
        vx: n * 12 + (Math.random() - 0.5) * 8,
        vy: 6 + Math.random() * 8,
        vz: i * 12 + (Math.random() - 0.5) * 8,
        sx: l,
        sy: l,
        sz: l,
        color: f,
        mass: m ? 0.55 : 1,
      })
    }
    this.spawnDustPuff(
      t.x + n * t.width * 0.35,
      1.5 + Math.random() * t.height * 0.4,
      t.z + i * t.depth * 0.35,
      1.2,
      4,
      1.1,
    )
  }
  spawnBuildingCollapse(t, e) {
    const s = t.tier === 1 ? 16 : t.tier === 2 ? 22 : t.tier === 3 ? 28 : 36,
      o = e.x - t.x,
      a = e.z - t.z,
      h = Math.hypot(o, a) || 1,
      n = o / h,
      i = a / h
    for (let m = 0; m < s; m++) {
      const c = (m + 0.5) / s
      let p = 'slab',
        u = t.primaryColor,
        w = 1 + t.tier * 0.15,
        f = 0.85 + Math.random() * (0.45 + t.tier * 0.22)
      c > 0.84
        ? ((p = t.style === 'cottage' || Math.random() < 0.5 ? 'roof' : 'beam'),
          (u = t.roofColor),
          (w = 0.9))
        : (t.style === 'skyscraper' || t.style === 'office') && Math.random() < 0.46
          ? ((p = 'shard'),
            (u = debrisColor.copy(t.primaryColor).lerp(new Color('#e0f2fe'), 0.42)),
            (w = 0.55))
          : Math.random() < 0.22
            ? ((p = 'beam'), (u = Math.random() < 0.5 ? new Color('#475569') : t.accentColor), (w = 0.85))
            : ((p = 'slab'), (u = Math.random() < 0.22 ? t.accentColor : t.primaryColor))
      const l = (Math.random() - 0.5) * t.width * 0.92,
        r = (Math.random() - 0.5) * t.depth * 0.92,
        M = 0.8 + c * t.height * 0.95,
        S = Math.atan2(r, l),
        y = 6 + Math.random() * (8 + t.tier * 3)
      this.spawnPiece({
        archetype: p,
        x: t.x + l,
        y: M,
        z: t.z + r,
        vx: Math.cos(S) * y + n * 10,
        vy: 8 + Math.random() * (11 + t.tier * 3.5),
        vz: Math.sin(S) * y + i * 10,
        sx: f,
        sy: f * (p === 'slab' ? 0.85 + Math.random() * 0.4 : 1),
        sz: f,
        color: u,
        mass: w,
        maxAge: 12 + Math.random() * 6,
      })
    }
    const d = 5 + t.tier * 3
    for (let m = 0; m < d; m++)
      this.spawnDustPuff(
        t.x + (Math.random() - 0.5) * t.width * 0.9,
        1.2 + Math.random() * Math.min(t.height * 0.45, 12),
        t.z + (Math.random() - 0.5) * t.depth * 0.9,
        1.6 + t.tier * 0.55,
        5.5 + t.tier * 1.9,
        1.4 + Math.random() * 0.9,
      )
  }
  triggerDebrisNova(t, e) {
    let s = 0
    const o = Object.keys(this.pools)
    for (const a of o) {
      const h = this.pools[a].bodies
      for (let n = 0; n < h.length; n++) {
        const i = h[n]
        if (!i.active) continue
        const d = i.x - t.x,
          m = i.z - t.z,
          c = Math.hypot(d, m)
        if (c < e * 1.8) {
          const p = c > 0.01 ? 1 / c : 1,
            u = 46 + Math.random() * 28
          ;((i.vx = d * p * u + (Math.random() - 0.5) * 10),
            (i.vy = 10 + Math.random() * 14),
            (i.vz = m * p * u + (Math.random() - 0.5) * 10),
            (i.flung = !0),
            (i.novaProjectile = !0),
            (i.swirlTime = i.maxSwirlTime),
            s++)
        }
      }
    }
    for (let a = 0; a < 16; a++) {
      const h = (a / 16) * Math.PI * 2
      this.spawnDustPuff(t.x + Math.cos(h) * 5, 2.5, t.z + Math.sin(h) * 5, 2, 7.5, 1.2)
    }
    return s
  }
  update(t, e, s, o, a) {
    const h = Object.keys(this.pools),
      n = e.suctionRadius * (1.42 + s * 0.35),
      i = n * n,
      d = e.dissipation < 0.72
    let m = 0
    for (const p of h) {
      const u = this.pools[p],
        w = u.bodies
      let f = !1
      for (let l = 0; l < u.capacity; l++) {
        const r = w[l]
        if (!r.active) continue
        if (((r.age += t), r.age >= r.maxAge)) {
          ;((r.active = !1), u.mesh.setMatrixAt(l, debrisHiddenMatrix), (f = !0))
          continue
        }
        ;(m++, (f = !0))
        const M = e.getWorldCenterAtY(r.y, screenPoint),
          S = r.x - M.x,
          y = r.z - M.y,
          v = S * S + y * y
        if (d && !r.flung && v < i) {
          const T = Math.sqrt(v) || 0.01,
            C = S / T,
            I = y / T,
            B = -I,
            P = C,
            L = e.getRadiusAtY(r.y) * (0.95 + (l % 7) * 0.08),
            G = L - T,
            F = clamp(1 - T / n, 0.15, 1),
            N = 1 / Math.max(0.4, r.mass),
            W = 1 + s * 0.55,
            U = (18 + e.baseRadius * 2.2) * W,
            X = (44 + e.baseRadius * 3.8) * F * N
          ;((r.vx += (C * G * 8.5 + B * U * 1.4 - r.vx * 1.6) * t * (1.5 + F)),
            (r.vz += (I * G * 8.5 + P * U * 1.4 - r.vz * 1.6) * t * (1.5 + F)))
          const H = (19 + e.baseRadius * 1.6) * F * N * W
          if (
            ((r.vy += (H - 10.5 - r.vy * 1.2) * t * 2),
            T > L * 1.2 && ((r.vx -= C * X * t), (r.vz -= I * X * t)),
            (r.avx += Math.sin(r.age * 4 + l) * 6 * t),
            (r.avy += Math.cos(r.age * 5 + l) * 7 * t),
            (r.swirlTime += t),
            r.y > e.height * 0.84 || r.swirlTime > r.maxSwirlTime)
          ) {
            r.flung = !0
            const E = 24 + e.baseRadius * 2.1 + Math.random() * 14
            ;((r.vx = B * E + C * (E * 0.55)),
              (r.vz = P * E + I * (E * 0.55)),
              (r.vy = 6 + Math.random() * 8))
          }
        } else
          ((r.vy -= 30 * t),
            (r.vx *= Math.max(0, 1 - 0.35 * t)),
            (r.vz *= Math.max(0, 1 - 0.35 * t)),
            r.flung &&
              r.y < 1.5 &&
              v < (e.suctionRadius * 0.9) ** 2 &&
              r.age < r.maxAge - 3 &&
              ((r.flung = !1), (r.swirlTime = 0), (r.novaProjectile = !1)))
        ;((r.x += r.vx * t),
          (r.y += r.vy * t),
          (r.z += r.vz * t),
          (r.rx += r.avx * t),
          (r.ry += r.avy * t),
          (r.rz += r.avz * t))
        const x = 0.42 * r.sy
        if (
          (r.y < x &&
            ((r.y = x),
            r.vy < -7.5
              ? ((r.vy = -r.vy * 0.32),
                (r.vx *= 0.68),
                (r.vz *= 0.68),
                (r.avx *= 0.6),
                (r.avy *= 0.6),
                (r.avz *= 0.6),
                Math.random() < 0.3 && this.spawnDustPuff(r.x, 0.5, r.z, 0.6, 2.2, 0.7))
              : ((r.vy = 0),
                (r.vx *= Math.max(0, 1 - 8 * t)),
                (r.vz *= Math.max(0, 1 - 8 * t)),
                (r.avx *= Math.max(0, 1 - 9 * t)),
                (r.avy *= Math.max(0, 1 - 9 * t)),
                (r.avz *= Math.max(0, 1 - 9 * t)),
                (r.novaProjectile = !1))),
          r.novaProjectile && a)
        )
          for (let T = 0; T < o.length; T++) {
            const C = o[T]
            if (
              !C.destroyed &&
              r.y < C.height + 2 &&
              Math.abs(r.x - C.x) < C.width * 0.55 &&
              Math.abs(r.z - C.z) < C.depth * 0.55
            ) {
              ;(a(C, 18),
                (r.novaProjectile = !1),
                (r.vx *= -0.35),
                (r.vz *= -0.35),
                this.spawnDustPuff(r.x, r.y, r.z, 1, 3.2, 0.8))
              break
            }
          }
        const k = r.age > r.maxAge - 1.2 ? clamp((r.maxAge - r.age) / 1.2, 0, 1) : 1
        ;(debrisDummy.position.set(r.x, r.y, r.z),
          debrisDummy.rotation.set(r.rx, r.ry, r.rz),
          debrisDummy.scale.set(r.sx * k, r.sy * k, r.sz * k),
          debrisDummy.updateMatrix(),
          u.mesh.setMatrixAt(l, debrisDummy.matrix))
      }
      f && (u.mesh.instanceMatrix.needsUpdate = !0)
    }
    this.activeDebrisCount = m
    let c = !1
    for (let p = 0; p < this.puffs.length; p++) {
      const u = this.puffs[p]
      if (!u.active) continue
      if (((u.age += t), (c = !0), u.age >= u.maxAge)) {
        ;((u.active = !1), this.dustMesh.setMatrixAt(p, debrisHiddenMatrix))
        continue
      }
      const w = u.age / u.maxAge
      ;((u.x += u.vx * t),
        (u.y += u.vy * t),
        (u.z += u.vz * t),
        (u.vx *= Math.max(0, 1 - 1.8 * t)),
        (u.vz *= Math.max(0, 1 - 1.8 * t)))
      const f =
        w < 0.35
          ? u.startScale + (u.endScale - u.startScale) * (w / 0.35)
          : u.endScale * Math.max(0, 1 - (w - 0.35) / 0.65)
      ;(debrisDummy.position.set(u.x, u.y, u.z),
        debrisDummy.rotation.set(w * 2, w * 3 + p, 0),
        debrisDummy.scale.setScalar(f),
        debrisDummy.updateMatrix(),
        this.dustMesh.setMatrixAt(p, debrisDummy.matrix))
    }
    c && (this.dustMesh.instanceMatrix.needsUpdate = !0)
  }
  dispose(t) {
    t.remove(this.root)
    for (const e of this.disposables) e.dispose()
    this.disposables.length = 0
  }
}

export { DebrisSystem }
