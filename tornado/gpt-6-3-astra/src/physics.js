import * as T from 'three'
import { Batch, TAU, clamp, mix, glowMap } from './graphics.js'

const random = (a, b) => mix(a, b, Math.random())
const CHUNKS = 1350,
  PICKUPS = 80,
  PUFFS = 170

const temp = new T.Matrix4(),
  model = new T.Matrix4(),
  local = new T.Matrix4()
const pos = new T.Vector3(),
  scale = new T.Vector3(),
  rotation = new T.Quaternion(),
  angles = new T.Euler()
const color = new T.Color()

export function makePhysics(scene, collide) {
  const rubble = new Batch(scene, 'box', CHUNKS)
  const air = new Batch(scene, 'box', 1000)
  const leaves = new Batch(scene, 'ball', 260)
  const debris = Array.from({ length: CHUNKS }, () => ({ life: 0 }))
  const pickups = Array.from({ length: PICKUPS }, () => ({ life: 0 }))
  const smokeMats = [0xffe3bc, 0xe3d5cb, 0xa6a0b6, 0xc3b5a8].map(
    (color) => new T.SpriteMaterial({ color, map: glowMap, opacity: 0.61, depthWrite: false }),
  )
  const smoke = Array.from({ length: PUFFS }, (_, i) => {
    const sprite = new T.Sprite(smokeMats[i % 4])
    sprite.visible = false
    scene.add(sprite)
    return { sprite, life: 0 }
  })
  let next = 0,
    airNext = 0,
    puffNext = 0
  function puff(x, y, z, w) {
    const p = smoke[puffNext++ % smoke.length]
    p.life = p.ttl = random(0.55, 1.28)
    p.x = x
    p.y = y
    p.z = z
    p.w = w
    p.vx = random(-2, 2)
    p.vz = random(-2, 2)
    p.sprite.visible = true
  }
  function shard(x, y, z, w, h, d, c, vx, vy, vz, ttl, loose) {
    const p = debris[next++ % CHUNKS]
    p.x = x
    p.y = y
    p.z = z
    p.w = w
    p.h = h
    p.d = d
    p.color = c
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.spin = random(-4, 4)
    p.rx = random(-0.22, 0.22)
    p.ry = random(-0.25, 0.25)
    p.rz = random(-0.27, 0.27)
    p.life = ttl
    p.loose = loose
    p.orbit = 0
    p.rest = false
    p.age = 0
    p.bounces = 0
  }
  function breakApart(item, player) {
    const { x, z, w, d, color: c } = item
    const h = Math.max(2, item.h * item.scale)
    const layers = clamp(Math.ceil(h / 2.75), 2, 10)
    // Large slabs have enough inertia to scatter. Lightweight pieces join the vortex.
    for (let j = 0; j < layers; j++) {
      const y = ((j + 0.5) * h) / layers
      for (let i = 0; i < 9; i++) {
        const dx = (((i % 3) - 1) * w) / 3,
          dz = ((Math.floor(i / 3) - 1) * d) / 3
        const px = x + dx,
          pz = z + dz
        const rw = (w / 3) * random(0.62, 0.99),
          rd = (d / 3) * random(0.7, 1),
          rh = (h / layers) * random(0.48, 0.96)
        const col = Math.random() < 0.7 ? c : Math.random() < 0.55 ? 0xffedd1 : 0x8093a1
        const vx = dx * 1.35 + random(-3, 3) + (player.x - x) * 0.81
        const vz = dz * 1.35 + random(-3, 3) + (player.z - z) * 0.81
        shard(px, y, pz, rw, rh, rd, col, vx, random(2, 9), vz, random(3.6, 8), Math.random() < 0.56)
        if (i % 2 === 1) {
          const panel = i % 3 === 1
          shard(
            px + dx * 0.43,
            y,
            pz + dz * 0.43,
            panel ? rw : 0.26,
            rh * 0.83,
            panel ? 0.21 : rd,
            0x367ead,
            vx * 1.7,
            random(4, 16),
            vz * 1.7,
            random(2.7, 5.3),
            true,
          )
        }
      }
      for (let i = 0; i < 3; i++) puff(x + random(-4, 4), y, z + random(-4, 4), random(4.1, 8))
    }
    for (let j = 0; j < 12; j++) puff(x + random(-5, 5), 0.8, z + random(-5, 5), random(4, 8))
  }
  function lift(item, player) {
    const p = pickups[airNext++ % PICKUPS]
    p.life = p.ttl = random(1.18, 2.08)
    const dx = item.x - player.x,
      dz = item.z - player.z
    p.theta = Math.atan2(dz, dx)
    p.radius = Math.max(2, Math.hypot(dx, dz))
    p.x = item.x
    p.y = 0.6
    p.z = item.z
    p.speed = random(3.2, 5.1)
    p.obj = item
  }
  function destroy(o, player) {
    if (o.type === 'building') breakApart(o, player)
    else lift(o, player)
    const big = o.type === 'building'
    const amt = big ? 36 : 5
    for (let i = 0; i < amt; i++) {
      const b = random(0.18, 0.78)
      shard(
        o.x + random(-1, 1) * o.w * 0.5,
        random(0.41, Math.max(1, o.h * (o.scale || 1))),
        o.z + random(-1, 1) * o.d * 0.5,
        b,
        b * 0.56,
        b * 0.91,
        i % 4 === 0 ? 0x414461 : o.color,
        random(-12, 12),
        random(5, 15),
        random(-12, 12),
        random(2, 4),
        true,
      )
    }
    if (!big) puff(o.x, 0.86, o.z, 3)
  }

  function drawPickup(p, player, dt) {
    const t = 1 - p.life / p.ttl,
      weight = player.size
    p.theta -= dt * p.speed * (0.7 + t * 0.98)
    const r = p.radius * (1 - t) ** 3 + (1.4 + Math.sin(t * Math.PI) * 5.4) * weight
    const follow = 1 - Math.exp(-dt * 17)
    p.x += follow * (player.x + Math.cos(p.theta) * r - p.x)
    p.z += follow * (player.z + Math.sin(p.theta) * r - p.z)
    p.y = 0.82 + t * weight * 14
    const item = p.obj
    pos.set(p.x, p.y, p.z)
    rotation.setFromEuler(angles.set(t * 4.7, (item.angle || 0) + t * 6.7, t * 5.3))
    scale.setScalar(Math.min(1, p.life * 2.35))
    model.compose(pos, rotation, scale)
    function piece(pool, x, y, z, w, h, d, c, a = 0) {
      if (pool.count === pool.capacity) pool.allocate(pool.capacity * 2)
      local.makeRotationY(a)
      local.scale(scale.set(w, h, d))
      local.setPosition(x, y, z)
      temp.multiplyMatrices(model, local)
      pool.mesh.setMatrixAt(pool.count, temp)
      pool.mesh.setColorAt(pool.count++, color.set(c))
    }
    if (item.type === 'car') {
      piece(air, 0, 0, 0, 1.85, 0.78, 3.77, item.color)
      piece(air, 0, 0.6, -0.12, 1.61, 0.58, 2.19, 0x264269)
      piece(air, 0, 0.94, -0.12, 1.61, 0.18, 2, item.color)
      for (const s of [-1, 1])
        for (const k of [-1, 1]) piece(air, s * 0.85, -0.29, k * 1.13, 0.36, 0.65, 0.69, 0x1b2231)
    } else
      for (const b of item.parts) {
        if (b.kind === 'shade') continue
        piece(
          ['tree', 'ball', 'cone'].includes(b.kind) ? leaves : air,
          b.x,
          b.y - item.h * 0.35,
          b.z,
          b.w,
          b.h,
          b.d,
          b.c,
          b.ry,
        )
      }
  }

  function update(player, dt) {
    const s = player.size
    for (const p of debris) {
      if (p.life <= 0) continue
      p.life -= dt
      p.age += dt
      const dx = p.x - player.x,
        dz = p.z - player.z
      const r = Math.sqrt(dx * dx + dz * dz + 0.01)
      if (r < 8 * s && p.loose && !p.orbit && p.age > 0.22) {
        p.orbit = random(1.39, 2.36)
        p.rest = false
      }
      if (p.orbit) {
        // Steer toward a helical path, pulling inwards faster as the piece rises.
        const nx = dx / r,
          nz = dz / r
        const speed = 16 * s
        const radial = (r - (2.1 * s + p.y * 0.31)) * 3.6
        const k = 1 - Math.exp(-9 * dt)
        p.vx += k * ((dz / r) * speed - nx * radial + player.vx * 0.77 - p.vx)
        p.vz += k * (-nx * speed - nz * radial + player.vz * 0.77 - p.vz)
        p.vy += k * (9 * s - p.vy)
        p.life = Math.min(p.life, p.orbit)
        p.orbit -= dt
      }
      if (!p.rest) {
        if (!p.orbit) p.vy -= 23 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        collide(p)
        p.rx += dt * p.spin
        p.ry += dt * (p.spin * 0.8)
        p.rz += dt * (p.spin * 0.49)
        const floor = 0.23 + p.h * 0.46
        if (p.y < floor && p.vy < 0) {
          p.y = floor
          if (p.vy < -6 && p.bounces === 0 && p.w > 1.6) puff(p.x, floor, p.z, 3.3)
          p.bounces++
          p.vy *= -0.33
          p.vx *= 0.59
          p.vz *= 0.59
          p.spin *= 0.5
          if (p.bounces >= 4 || p.vy < 1.6) p.rest = true
        }
      }
      const shrink = Math.min(1, p.life * (p.orbit ? 1.55 : 2.2))
      if (shrink > 0)
        rubble.put(p.x, p.y, p.z, p.w * shrink, p.h * shrink, p.d * shrink, p.color, p.ry, p.rx, p.rz)
    }
    for (const p of pickups) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life > 0) drawPickup(p, player, dt)
    }
    for (const p of smoke) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.sprite.visible = false
        continue
      }
      const t = 1 - p.life / p.ttl
      p.sprite.position.set(p.x + t * p.vx, p.y + t * 3, p.z + t * p.vz)
      p.sprite.scale.setScalar(p.w * (0.5 + t) * Math.sin((0.16 + 0.84 * t) * Math.PI))
    }
    rubble.flush()
    air.flush()
    leaves.flush()
  }
  function reset() {
    for (const pool of [debris, pickups, smoke]) for (const p of pool) p.life = 0
    for (const p of smoke) p.sprite.visible = false
  }
  return { update, destroy, reset }
}
