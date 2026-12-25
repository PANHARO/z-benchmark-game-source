import * as T from 'three'
import { TAU, clamp, seedRandom, batches, flush, paintedTexture } from './graphics.js'

export const BLOCK = 36,
  LIMIT = BLOCK * 5
const WALK = 0.26
const plaster = [
  0xf78162, 0xf6ad40, 0x56cbbd, 0xeb6f57, 0xffcf60, 0x66aade, 0xf49b76, 0xfce2b7, 0xdb7970, 0x9b93df,
]
const trim = 0xfff3db
const asphalt = 0x536077
const foliage = [0x85ce37, 0xa1d83b, 0x42b856, 0x3db665, 0x65c83c, 0x2ca66a, 0xb2d946]
const cars = [
  0xffc51a, 0xff4245, 0x29bfcb, 0xf7f7fd, 0x3a8bff, 0xff752e, 0xf8faf8, 0xfac616, 0xf64467, 0x364675,
]
const shops = [0xfb444d, 0x1ba993, 0xffb513, 0x377fd0, 0xe94e77]
const glass = [0x27517b, 0x37658e, 0x3075a2, 0x5195bc, 0x356089]
const metals = 0x354665
const half = Math.PI / 2
let rand
const range = (a, b) => a + (b - a) * rand()
const pick = (arr) => arr[Math.floor(rand() * arr.length)]

export function makeCity(scene) {
  rand = seedRandom(67113)
  const blocks = [],
    things = [],
    traffic = []
  const lots = new Map()
  const extra = seedRandom(23413)
  const cell = (x, z) => Math.floor(x / (BLOCK / 2)) * 64 + Math.floor(z / (BLOCK / 2))
  const group = batches(scene, ['box', 'detail', 'ball', 'tree', 'pole', 'cone', 'shade', 'lot'])
  const moving = batches(scene, ['box', 'detail', 'shade'])
  const roadTex = paintedTexture(512, (ctx, n) => {
    ctx.fillStyle = '#606a7c'
    ctx.fillRect(0, 0, n, n)
    for (let i = 0; i < 32000; i++) {
      ctx.fillStyle = rand() < 0.5 ? '#ffffff0c' : '#0a14440e'
      ctx.fillRect(rand() * n, rand() * n, range(0.4, 2.2), range(0.4, 2.2))
    }
  })
  roadTex.wrapS = roadTex.wrapT = T.RepeatWrapping
  roadTex.repeat.set(18, 18)
  const island = new T.Mesh(
    new T.BoxGeometry(LIMIT * 2 + 13, 3, LIMIT * 2 + 13),
    new T.MeshLambertMaterial({ map: roadTex }),
  )
  island.position.y = -1.5
  island.receiveShadow = true
  scene.add(island)
  let block, obj
  function start(type, x, z, w = 1, h = 1, d = 1, color = trim, tier = 0, points = 0) {
    obj = {
      type,
      x,
      z,
      w,
      h,
      d,
      color,
      tier,
      points,
      parts: [],
      slots: [],
      alive: true,
      scale: 1,
      damage: 0,
    }
    block.items.push(obj)
    if (type !== 'land') things.push(obj)
    return obj
  }
  // Pieces are in local coordinates so an entire prop can be lifted intact.
  const part = (kind, x, y, z, w, h, d, c, ry = 0, rx = 0, rz = 0, lod = 0) => {
    obj.parts.push({ kind, x, y, z, w, h, d, c, ry, rx, rz, lod })
  }
  const box = (...args) => part('box', ...args)
  const small = (x, y, z, w, h, d, c, ry = 0) => part('detail', x, y, z, w, h, d, c, ry, 0, 0, 1)
  const shade = (x, z, w, d, y = WALK + 0.018) => part('shade', x, y, z, w, 1, d, 0x262046, 0, 0, 0, 1)
  function tree(x, z, size, evergreen = false) {
    const c = pick(foliage)
    start('tree', x, z, size * 0.56, size * 1.42, size * 0.56, c, 0, 15)
    shade(0, 0, size * 1.6, size * 1.6, 0.38)
    part('pole', 0, size * 0.5, 0, size * 0.145, size * 0.85, size * 0.145, 0x824b35)
    if (evergreen) {
      part('cone', 0, size * 0.96, 0, size * 0.96, size * 1.4, size * 0.96, 0x219966)
      part('cone', 0, size * 1.38, 0, size * 0.78, size * 1.2, size * 0.78, 0x44be62)
    } else {
      part('ball', 0, size * 0.99, 0, size, size * 1.08, size, c, range(-1, 1), 0.34)
      part(
        'tree',
        size * 0.25,
        size * 1.28,
        size * 0.04,
        size * 0.72,
        size * 0.71,
        size * 0.76,
        pick([c, c, 0x99db3a]),
        0.3,
      )
      part(
        'tree',
        -size * 0.32,
        size * 0.94,
        size * 0.12,
        size * 0.66,
        size * 0.65,
        size * 0.65,
        pick([c, 0x6cc833, 0x42b448]),
        0.4,
      )
    }
  }
  function lamp(x, z, angle, signal = false) {
    start('lamp', x, z, 0.6, 3.9, 0.6, metals, 0, 10)
    const s = Math.sin(angle),
      c = Math.cos(angle)
    part('pole', 0, 2.12, 0, 0.108, 3.77, 0.108, metals)
    part('pole', 0, 0.55, 0, 0.28, 0.7, 0.28, metals)
    if (signal) {
      box(0, 3.63, 0, 0.45, 1.1, 0.4, 0x263552, angle)
      for (let k = 0; k < 3; k++) {
        const active = c > 0.5 ? 2 : 0
        small(
          0.22 * s,
          3.93 - k * 0.3,
          0.22 * c,
          0.24,
          0.23,
          0.06,
          k === active ? [0xff3631, 0xffac26, 0x28ff97][k] : 0x121b33,
          angle,
        )
      }
      small(-0.22 * s, 3.63, -0.22 * c, 0.45, 1.08, 0.08, 0xffb21e, angle)
    } else {
      box(0.38 * s, 4, 0.38 * c, 0.13, 0.14, 0.87, metals, angle)
      box(0.88 * s, 4, 0.88 * c, 0.4, 0.19, 0.74, 0x456080, angle)
      small(0.9 * s, 3.9, 0.9 * c, 0.32, 0.09, 0.55, 0xfff5b3, angle)
    }
  }
  function building(x, z, w, d, floors, style, color) {
    const modern = style === 2,
      deco = style === 1
    const floorH = modern ? 2.55 : 2.84
    const h = 3.25 + floorH * floors,
      roof = h + 0.38,
      wall = modern ? pick([0x2975ad, 0x338dc1, 0x476aaa, 0x2f9dad]) : color
    const tier =
      floors <= 1 ? 0 : floors <= 3 ? 1 : floors <= 5 ? 2 : floors <= 8 ? 3 : floors <= 11 ? 4 : 5
    // A damaged footprint stays behind when the walls break free.
    start('land', x, z)
    small(0, 0.328, 0, w - 0.14, 0.022, d - 0.14, 0x858292)
    small(0, 0.35, 0, w - 0.88, 0.042, d - 0.88, 0xa9a4a3)
    for (let i = 0; i < 15; i++) {
      const a = extra() * TAU,
        q = extra() * 0.36
      const dx = (extra() - 0.5) * (w - 1.65),
        dz = (extra() - 0.5) * (d - 1.65)
      small(
        dx,
        0.38 + q * 0.36,
        dz,
        0.29 + extra() * 1.23,
        0.1 + q,
        0.22 + extra() * 0.61,
        [0x757889, 0x9c9896, 0xd4caba, color, 0x646a7e][i % 5],
        a,
      )
    }
    start('building', x, z, w, roof, d, wall, tier, 100 + floors * 55)
    lots.set(cell(x, z), obj)
    shade(0, 0, w * 1.95, d * 1.95, 0.337)
    box(0, 1.7, 0, w - 0.17, 2.9, d - 0.17, 0x4c627a)
    box(0, (h + 3) / 2, 0, w, h - 3, d, wall)
    box(0, 3.09, 0, w + 0.29, 0.35, d + 0.29, modern ? 0xbcd3de : trim)
    box(0, h, 0, w + 0.42, 0.39, d + 0.42, trim)
    box(0, h + 0.215, 0, w - 0.47, 0.085, d - 0.47, pick([0x8996ac, 0x8293a6, 0xa9b4b9, 0xbab4b3]))
    const accent = pick(shops)
    const windowClr = pick(glass)
    for (let side = 0; side < 4; side++) {
      const a = side * half,
        c = Math.cos(a),
        s = Math.sin(a)
      const length = side % 2 ? d : w,
        depth = (side % 2 ? w : d) / 2
      function facade(u, y, out, bw, bh, bd, col, detail = false, tilt = 0) {
        part(
          detail ? 'detail' : 'box',
          u * c + (depth + out) * s,
          y,
          (depth + out) * c - u * s,
          bw,
          bh,
          bd,
          col,
          a,
          tilt,
          0,
          detail ? 1 : 0,
        )
      }
      facade(0, h + 0.35, 0, length + 0.2, 0.34, 0.22, trim)
      facade(0, 1.58, 0, length - 0.75, 2.35, 0.085, 0x244765, true)
      for (let j = 0; j <= 4; j++) {
        facade(
          (length - 0.68) * (j / 4 - 0.5),
          1.69,
          0.05,
          j % 4 === 0 ? 0.47 : 0.13,
          2.66,
          0.23,
          deco ? 0xffecce : 0xe1edec,
          true,
        )
      }
      if (!modern && side < 2 && rand() < 0.76) {
        const stripes = 9
        for (let i = 0; i < stripes; i++) {
          const b = (length - 1.15) / stripes
          facade((i - 4) * b, 2.54, 0.48, b + 0.01, 0.16, 1.12, i % 2 ? trim : accent, true, 0.31)
          facade((i - 4) * b, 2.3, 0.987, b + 0.01, 0.24, 0.12, i % 2 ? trim : accent, true)
        }
      } else facade(0, 2.63, 0.14, length - 0.48, 0.38, 0.39, modern ? 0xb2daed : accent, true)
      const cols = Math.max(2, Math.floor(length / (deco ? 2.65 : 2.39)))
      const step = (length - (modern ? 0.4 : 0.8)) / cols
      for (let f = 0; f < floors; f++) {
        const y = 3.17 + floorH * (f + 0.5)
        if (modern) {
          facade(
            0,
            y,
            0,
            length - 0.2,
            floorH - 0.35,
            0.1,
            pick([0x3888b8, 0x4da5d4, 0x57b1d8, 0x498ac0]),
          )
          facade(0, y - floorH * 0.5 + 0.15, 0.056, length + 0.12, 0.24, 0.22, 0xb9e0ee)
        }
        for (let j = 0; j < cols; j++) {
          let u = (j - (cols - 1) * 0.5) * step
          const ww = step * (modern ? 0.94 : deco ? 0.57 : 0.72)
          const wh = modern ? floorH * 0.76 : deco ? 1.75 : 1.51
          const pane = modern
            ? pick([0x469dcc, 0x61b6db, 0x3283b6, 0x3990bf])
            : rand() < 0.75
              ? windowClr
              : pick(glass)
          if (!modern) {
            facade(u, y, 0.016, ww + 0.15, wh + 0.15, 0.069, deco ? 0xf5eedd : 0x426080)
            facade(u, y, 0.072, ww, wh, 0.064, pane, true)
          } else {
            facade(u, y, 0.061, ww, wh, 0.053, pane, true)
          }
          if (!modern && rand() < 0.2) facade(u, y + 0.44, 0.12, ww - 0.02, 0.42, 0.03, 0x99c6d6, true)
          if (modern && j > 0) facade(u - step * 0.5, y, 0.123, 0.086, wh, 0.11, 0x91cfe3, true)
          if (!modern) {
            facade(u, y - wh * 0.5 - 0.05, 0.12, ww + 0.25, 0.13, 0.28, trim, true)
            if (!deco) facade(u - 0.11, y, 0.12, 0.092, wh, 0.035, 0xabcad5, true)
          }
        }
      }
      if (modern || deco) {
        for (const u of [-1, 1])
          facade(
            u * (length / 2 - 0.12),
            h / 2 + 1.53,
            0.075,
            0.32,
            h - 3,
            0.23,
            modern ? 0xd2e8f2 : 0xffe2b6,
          )
      }
    }
    if (extra() > 0.51 && floors < 6) {
      const dz = d * 0.269
      for (let i = -1; i < 2; i++) {
        const dx = -w * 0.205 + i * 1.38
        box(dx, h + 0.42, dz, 1.31, 0.19, 2.27, 0x566581)
        small(dx, h + 0.54, dz, 1.21, 0.07, 2.17, 0x2b5886)
        for (let b = -1; b <= 1; b++) small(dx, h + 0.586, dz + b * 0.53, 1.2, 0.022, 0.036, 0xaccbdf)
        small(dx, h + 0.588, dz, 0.05, 0.023, 2.15, 0xaccbdf)
      }
    }
    const ventCount = rand() < 0.45 ? 2 : 1
    for (let k = 0; k < ventCount; k++) {
      const vx = -w * 0.27 + k * 2.1,
        vz = -d * 0.21
      shade(vx, vz, 3.8, 3.3, h + 0.266)
      box(vx, h + 0.77, vz, 1.7, 1.02, 1.58, 0xc6d0d5)
      small(vx, h + 0.92, vz + 0.79, 1.36, 0.51, 0.06, 0x536079)
      part('pole', vx, h + 1.3, vz, 1.09, 0.074, 1.09, 0x54657d)
      part('pole', vx, h + 1.36, vz, 0.36, 0.07, 0.36, 0x91a4b4)
    }
    if (floors >= 6) {
      box(0.9, h + 1.1, 1, 3.5, 1.68, 3.4, 0xdeebed)
      box(0.9, h + 2, 1, 3.72, 0.22, 3.6, 0x96a9b8)
      part('pole', 1, h + 3.85, 0.8, 0.16, 4, 0.16, metals)
      part('pole', 1, h + 5.91, 0.8, 0.23, 0.41, 0.23, 0xff542d)
    } else if (floors >= 2 && rand() < 0.22) {
      const vx = w * 0.22,
        vz = d * 0.18
      for (const i of [-1, 1])
        for (const j of [-1, 1]) box(vx + i * 0.69, h + 0.99, vz + j * 0.69, 0.16, 1.63, 0.16, 0x54475a)
      part('pole', vx, h + 2.71, vz, 2.42, 2.3, 2.42, 0xb36b45)
      for (const i of [1.91, 3.49]) part('pole', vx, h + i, vz, 2.5, 0.125, 2.5, metals)
      part('cone', vx, h + 4.23, vz, 2.84, 0.92, 2.84, 0x566681)
    } else {
      box(w * 0.25, h + 0.52, d * 0.19, 1.37, 0.6, 2.15, 0xd7deda)
      small(w * 0.25, h + 0.83, d * 0.19, 1.07, 0.07, 1.8, 0x86cce3)
    }
  }

  function park(x, z, kind) {
    start('land', x, z)
    part('lot', 0, 0.304, 0, 23.5, 0.09, 23.5, 0x88cf51)
    const path = 0xffd69b
    small(0, 0.361, 0, 2.3, 0.02, 23.5, path)
    small(0, 0.364, 0, 23.5, 0.023, 2.3, path)
    part('pole', 0, 0.36, 0, 10, 0.035, 10, path)
    for (let i = 0; i < 4; i++) {
      const a = half * i
      const c = Math.cos(a),
        s = Math.sin(a)
      for (let j of [-1, 1]) {
        const xx = c * 6 + j * 2.8 * s,
          zz = s * 6 - j * 2.8 * c
        small(xx, 0.61, zz, 4, 0.56, 1.33, 0x47ab4d, a)
        for (let k = -2; k <= 2; k++)
          part(
            'tree',
            xx + c * k * 0.74,
            0.99,
            zz - s * k * 0.74,
            0.43,
            0.46,
            0.43,
            pick([0xff7279, 0xffcf32, 0xfff2f6]),
            0,
            0,
            0,
            1,
          )
      }
    }
    if (kind === 1) {
      start('statue', x, z, 5, 3.3, 5, 0x9cdbee, 0, 65)
      part('pole', 0, 0.68, 0, 6, 0.65, 6, trim)
      part('pole', 0, 1.02, 0, 5.42, 0.15, 5.42, 0x35cde9)
      part('pole', 0, 1.96, 0, 0.62, 1.87, 0.62, trim)
      part('pole', 0, 2.39, 0, 2.7, 0.37, 2.7, 0xd6eeee)
      part('pole', 0, 2.6, 0, 2.31, 0.12, 2.31, 0x5ae4fd)
      part('ball', 0, 3.07, 0, 0.73, 1.11, 0.73, 0xdcfeff)
    }
    for (let i = 0; i < 4; i++) {
      const a = half * i
      const c = Math.cos(a),
        s = Math.sin(a)
      const xx = x + 5 * c + 1.75 * s,
        zz = z + 1.75 * c - 5 * s
      start('bench', xx, zz, 2.5, 1.2, 0.8, 0xcb7536, 0, 10)
      box(0, 0.86, 0, 2.37, 0.15, 0.7, 0xd8833c, a)
      box(0.33 * s, 1.24, 0.33 * c, 2.37, 0.5, 0.12, 0xe09343, a)
      for (const j of [-1, 1]) small(j * c * 0.88, 0.61, -j * s * 0.88, 0.16, 0.52, 0.52, metals, a)
      tree(x + 8 * c + 7 * s, z + 7 * c - 8 * s, range(3, 5))
      tree(x + 9 * c + 3 * s, z + 3 * c - 9 * s, range(2.4, 3.5), rand() < 0.4)
      tree(x + 4 * c + 8 * s, z + 8 * c - 4 * s, range(2.7, 4), rand() < 0.4)
    }
  }

  // The same lane pattern spans the entire island. Roads meet at multiples of BLOCK.
  function streets(x, z) {
    start('land', x, z)
    part('lot', 0, 0.11, 0, 25.4, 0.245, 25.4, 0xc8c7be)
    part('lot', 0, 0.238, 0, 24.85, 0.044, 24.85, 0xdcd7c9)
    for (let i = 0; i < 4; i++) {
      const a = half * i
      const c = Math.cos(a),
        s = Math.sin(a)
      function mark(u, v, w, d, color, y = 0.016) {
        small(u * c + v * s, y, v * c - u * s, w, 0.015, d, color, a)
      }
      for (let j = -3; j <= 3; j++) mark(j * 3, 12.01, 0.042, 1.34, 0xb7b4ab, 0.266)
      if (i > 1 && !(x === LIMIT - 18 && i === 3) && !(z === LIMIT - 18 && i === 2)) continue
      const stripe = 0xffca4f,
        white = 0xfff5d9
      for (let j = -2; j <= 2; j++) mark(j * 4.22, -18, 2.29, 0.17, stripe)
      for (let sign of [-1, 1]) {
        mark(0, -18 + sign * 4.73, 19.3, 0.109, white)
        mark(9.73 * sign, -18 + sign * 2.44, 0.29, 4.24, white)
        for (let k = -4; k <= 4; k++) mark(11.43 * sign, -18 + k * 1.027, 1.99, 0.54, white)
      }
    }
    lamp(x - 11.59, z - 11.56, -half, true)
    lamp(x + 11.62, z + 11.59, 0, true)
    lamp(x - 4.65, z + 11.82, 0)
    lamp(x + 11.84, z - 4.93, half)
  }

  for (let ix = -5; ix < 5; ix++)
    for (let iz = -5; iz < 5; iz++) {
      const x = (ix + 0.5) * BLOCK,
        z = (iz + 0.5) * BLOCK
      block = { x, z, items: [] }
      blocks.push(block)
      streets(x, z)
      const opening = ix === 0 && iz === 0
      if (
        opening ||
        ((ix * 7 + iz * 3 + 50) % 9 === 1 && Math.abs(x) + Math.abs(z) > 40) ||
        (ix === -2 && iz === 0)
      ) {
        park(x, z, 1)
      } else {
        const residential = Math.hypot(x, z) > 128 && iz >= 0
        const downtown = Math.hypot(x - 42, z + 75) < 53 || Math.hypot(x + 80, z - 33) < 45
        start('land', x, z)
        part('lot', 0, 0.285, 0, 22.64, 0.063, 22.64, residential ? 0x87c857 : 0xbfc4c0)
        for (let i = 0; i < 4; i++) {
          const sx = i % 2 === 0 ? -1 : 1,
            sz = i < 2 ? -1 : 1
          let f = 1 + Math.floor(rand() * (downtown ? 11 : residential ? 2 : 5))
          if (downtown) f += 2
          const key = ix + ',' + iz
          const plan = {
            '-1,-1': [5, 3, 3, 1],
            '0,-1': [6, 4, 1, 3],
            '-1,0': [4, 1, 2, 1],
            '1,0': [4, 2, 3, 3],
            '-1,1': [1, 2, 2, 3],
          }
          if (plan[key]) f = plan[key][i]
          let style = f >= 6 ? 2 : rand() < 0.47 ? 1 : 0
          let wall = pick(plaster)
          if (key === '-1,-1') wall = [0x67b6de, 0xf58355, 0xffc543, 0xe85a56][i]
          if (key === '0,-1') wall = [0x3592bb, 0xf68566, 0x42b7ae, 0xffb533][i]
          if (key === '-1,0') wall = [0xeb7361, 0xf6aa3c, 0x4fb1ba, 0xd17966][i]
          building(x + sx * 5.33, z + sz * 5.33, range(8.65, 10.23), range(8.7, 10.24), f, style, wall)
        }
        for (let i = 0; i < 4; i++) {
          const a = half * i,
            c = Math.cos(a),
            s = Math.sin(a)
          tree(x + 11.32 * s, z + 11.32 * c, range(2.42, 3.89))
          tree(x + 11.3 * s + 8.64 * c, z + 11.3 * c - 8.64 * s, range(2.4, 3.65))
          if (rand() < 0.57) tree(x + 11.3 * s - 8.7 * c, z + 11.3 * c + 8.7 * s, range(2.33, 3.34))
        }
      }
    }

  const seaTexture = paintedTexture(512, (ctx, n) => {
    ctx.fillStyle = '#35b9df'
    ctx.fillRect(0, 0, n, n)
    for (let j = 0; j < 270; j++) {
      ctx.fillStyle = pick(['#d5faff99', '#008dbe59', '#69dcf2aa'])
      ctx.fillRect(rand() * n, rand() * n, range(5, 41), range(1, 4))
    }
  })
  seaTexture.wrapS = seaTexture.wrapT = T.RepeatWrapping
  seaTexture.repeat.set(20, 20)
  const sea = new T.Mesh(new T.PlaneGeometry(1100, 1100), new T.MeshLambertMaterial({ map: seaTexture }))
  sea.rotation.x = -half
  sea.position.y = -2.7
  scene.add(sea)
  for (let j = 0; j < 4; j++) {
    const a = half * j,
      c = Math.cos(a),
      s = Math.sin(a)
    for (let k = -6; k <= 6; k++) {
      block = { x: 30 * k * c + 185 * s, z: 185 * c - 30 * k * s, items: [] }
      blocks.push(block)
      start('land', block.x, block.z)
      box(0, 0.16, 0, 30, 0.54, 0.67, trim, a)
      for (let i = -2; i <= 2; i++) small(i * 6 * c, 0.69, -i * 6 * s, 0.29, 1.34, 0.29, metals, a)
      box(0, 1.28, 0, 30, 0.12, 0.12, metals, a)
      // A second shoreline silhouettes the distant skyline beyond the channel.
      box(71 * s, -2.36, 71 * c, 30.2, 4.6, 67, 0x668ca6, a)
      box(71 * s, 0.15, 71 * c, 30.2, 0.48, 66, 0x67bb82, a)
      box(39 * s, 0.58, 39 * c, 30.2, 0.49, 2.86, 0xc8d2d9, a)
      for (let t = -2; t <= 2; t++) {
        const u = 6 * t
        part('ball', u * c + 42 * s, 1.65, 42 * c - u * s, 4, 4.4, 4, 0x3c9965, a)
      }
      for (let i = 0; i < 4; i++) {
        const dx = range(-15, 15),
          dz = range(50, 76),
          h = range(10, 68)
        const width = range(8, 17)
        box(
          dx * c + dz * s,
          h * 0.5 - 3,
          dz * c - dx * s,
          width,
          h,
          12,
          pick([0x7697bc, 0x6cbed7, 0xaabadd]),
          a,
        )
        box(dx * c + dz * s, h - 2, dz * c - dx * s, width * 0.61, 2.1, 8, 0xa6bed2, a)
        for (let l = 3; l < h - 4; l += 3.6)
          part('detail', dx * c + dz * s, l, dz * c - dx * s, width + 0.17, 0.65, 12.18, 0x598eb2, a)
      }
    }
  }
  // A steady stream of traffic through the starting junction supplies early pickups.
  for (let i = -56; i < 254; i++) {
    const ns = i < 0 ? i % 2 === 0 : rand() < 0.5
    const direction = i < 0 ? (i & 2 ? 1 : -1) : rand() < 0.5 ? -1 : 1
    const street = i < 0 ? 0 : Math.round(range(-5.46, 5.46))
    if (i >= 0 && !street) continue
    const lane = street * BLOCK + direction * (ns ? -2.52 : 2.52)
    const along = i < 0 ? (Math.floor(i / 4) + 7) * 26 + ((i & 3) * 4 + 5) : range(-LIMIT, LIMIT)
    const x = ns ? lane : along,
      z = ns ? along : lane
    if (traffic.some((v) => Math.hypot(x - v.x, z - v.z) < 6)) continue
    const color =
      i < 0
        ? [0xf9463c, 0xffc51a, 0x2587fd, 0xfff8ef, 0xe62a49, 0x29c2ae, 0xffc51a, 0xf37928, 0x7953d6][
            (i + 57) % 9
          ]
        : pick(cars)
    const v = {
      type: 'car',
      x,
      z,
      x0: x,
      z0: z,
      w: ns ? 1.77 : 3.51,
      h: 1.51,
      d: ns ? 3.51 : 1.77,
      color,
      tier: 0,
      points: 35,
      ns,
      speed: (i < 0 ? 4.4 : range(4.1, 7.4)) * direction,
      angle: (ns ? 0 : half) + (direction === 1 ? 0 : Math.PI),
      alive: true,
      truck: rand() < 0.13,
    }
    traffic.push(v)
    things.push(v)
  }

  let lastX = Infinity,
    lastZ = Infinity,
    lastYaw = Infinity,
    visible = []
  function rebuild(x, z, yaw) {
    for (const item of visible) item.slots.length = 0
    visible = []
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    for (const b of blocks) {
      const dx = b.x - x,
        dz = b.z - z,
        dist = Math.hypot(dx, dz)
      const back = dx * s + dz * c
      if (back > 88 || dist > 222 || Math.abs(dx * c - dz * s) > Math.max(85, 91 - back * 1.48)) continue
      for (const item of b.items) {
        if (!item.alive) continue
        visible.push(item)
        for (const p of item.parts) {
          if (p.lod && dist > 108) continue
          if (dist > 137 && Math.max(p.w, p.d, p.h) < 2.4) continue
          const pool = group[p.kind]
          const index = pool.put(item.x + p.x, p.y, item.z + p.z, p.w, p.h, p.d, p.c, p.ry, p.rx, p.rz)
          if (item.type !== 'land') item.slots.push({ pool, index, p })
        }
        if (item.scale !== 1) item.shook = true
      }
    }
    flush(group)
    lastX = x
    lastZ = z
    lastYaw = yaw
  }
  function hide(item) {
    item.alive = false
    if (!item.slots) return
    for (const { pool, index } of item.slots) {
      const attr = pool.mesh.instanceMatrix
      attr.array[index * 16 + 13] = -1100
      attr.needsUpdate = true
    }
    item.slots.length = 0
  }
  function update(x, z, yaw, dt, time) {
    if (Math.hypot(lastX - x, lastZ - z) > 14 || Math.abs(lastYaw - yaw) > 0.39) rebuild(x, z, yaw)
    seaTexture.offset.x = time * 0.008
    // Lower foreground roofs only where they would obscure the funnel.
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    for (const o of visible) {
      if (o.type !== 'building' || !o.alive) continue
      const dx = o.x - x,
        dz = o.z - z,
        back = dx * s + dz * c,
        side = Math.abs(dx * c - dz * s)
      const fade = clamp((13 - side) / 4, 0, 1) * clamp((back + 6.7) / 5, 0, 1)
      const target = 1 - fade * clamp(1 - Math.max(0.75, back * 0.41 - 2) / o.h, 0, 0.96)
      if (target === 1 && o.scale === 1 && !o.damage && !o.shook) continue
      o.scale += (target - o.scale) * (1 - Math.exp(-dt * 12))
      if (Math.abs(o.scale - target) < 0.001) o.scale = target
      const shake = o.damage ? Math.sin(time * 39) * 0.17 * Math.min(1, o.damage * 3) : 0
      o.shook = !!shake
      for (const { pool, index, p } of o.slots) {
        const attr = pool.mesh.instanceMatrix,
          k = index * 16
        attr.array[k + 5] = p.h * o.scale * Math.cos(p.rx)
        attr.array[k + 12] = o.x + p.x + (shake * p.y) / o.h
        attr.array[k + 13] = 0.28 + (p.y - 0.28) * o.scale
        attr.needsUpdate = true
      }
    }
    for (const v of traffic) {
      if (!v.alive) continue
      const axis = v.ns ? 'z' : 'x'
      v[axis] += dt * v.speed
      if (Math.abs(v[axis]) > LIMIT + 3) v[axis] = -Math.sign(v[axis]) * (LIMIT + 2.98)
      if (Math.abs(v.x - x) > 113 || Math.abs(v.z - z) > 113) continue
      drawCar(moving, v.x, 0, v.z, v.angle, v.color, v.truck)
    }
    flush(moving)
  }
  function reset() {
    lastX = Infinity
    for (const o of things) {
      o.alive = true
      o.damage = 0
      o.shook = false
      o.scale = 1
      if (o.type === 'car') {
        o.x = o.x0
        o.z = o.z0
      }
    }
  }
  // One building per half-block. Test the local wall planes for a shard bounce.
  function collide(p) {
    const b = lots.get(cell(p.x, p.z))
    if (!b?.alive || p.y > b.h * b.scale || p.orbit) return
    const dx = p.x - b.x,
      dz = p.z - b.z
    const ax = b.w / 2 - Math.abs(dx),
      az = b.d / 2 - Math.abs(dz)
    if (ax <= 0 || az <= 0) return
    if (ax < az) {
      p.x += Math.sign(dx) * ax
      p.vx = Math.sign(dx) * Math.abs(p.vx) * 0.46
    } else {
      p.z += Math.sign(dz) * az
      p.vz = Math.sign(dz) * Math.abs(p.vz) * 0.46
    }
  }
  return { update, hide, things, reset, collide }
}

export function drawCar(group, x, y, z, angle, color, truck = false) {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const box = (u, h, v, w, b, d, col) =>
    group.box.put(x + c * u + s * v, y + h, z + c * v - s * u, w, b, d, col, angle)
  group.shade.put(x, 0.04, z, 3.18, 1, 5.31, 0x16122c, angle)
  box(0, 0.46, 0, 1.78, 0.35, 3.58, 0x28364b)
  box(0, 0.79, 0, 1.85, 0.57, 3.75, color)
  box(0, 1.26, -0.17, 1.58, 0.59, 2.1, 0x20415e)
  box(0, 1.58, -0.2, 1.61, 0.16, 1.9, color)
  if (truck) box(0, 1.56, -0.86, 1.87, 1.41, 2.4, 0xf9f7ed)
  if (color === 0xffc51a) box(0, 1.77, -0.1, 0.79, 0.23, 0.39, 0xffee87)
  for (let side of [-1, 1]) {
    box(side * 0.58, 0.85, 1.88, 0.46, 0.24, 0.06, 0xfffacd)
    box(side * 0.58, 0.85, -1.88, 0.42, 0.24, 0.06, 0xff373b)
    for (let q of [-1, 1]) box(side * 0.87, 0.39, q * 1.14, 0.23, 0.59, 0.64, 0x24253b)
  }
}
