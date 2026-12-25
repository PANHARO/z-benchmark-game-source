import * as T from 'three'
import { createStage, clamp } from './graphics.js'
import { makeCity, LIMIT } from './city.js'
import { makeFunnel } from './funnel.js'
import { makePhysics } from './physics.js'
import { Soundtrack } from './sound.js'

const $ = (id) => document.getElementById(id)
const { scene, camera, draw, lowerResolution } = createStage()
const city = makeCity(scene),
  tornado = makeFunnel(scene),
  physics = makePhysics(scene, city.collide),
  audio = new Soundtrack()
const DURATION = 120,
  RECHARGE = 7,
  YAW = 0.57
const steps = [0, 300, 1600, 5400, 15500, 36500]
const sizes = [1, 1.13, 1.32, 1.53, 1.78, 2.1]
const keys = new Set()
const player = { x: 0, z: 0, vx: 0, vz: 0, size: 1, tier: 0 }
const tracking = new T.Vector3()
const formatted = (n) => n.toLocaleString('en-US')
let sandbox = false
let state = 'ready',
  remaining = DURATION,
  score = 0,
  experience = 0,
  count = 0,
  best = 0,
  previousBest = 0
let cooldown = 0,
  pulse = 0,
  shake = 0,
  flash = 0,
  time = 0,
  spinTime = 0,
  yaw = YAW,
  outro = 0
let combo = 0,
  chainTimer = 0,
  messageTime = 0,
  lastHint = -5,
  sample = 0,
  frameCount = 0
let pointer = null,
  stickX = 0,
  stickY = 0
try {
  best = Math.max(0, Number(localStorage.getItem('twister.best')) || 0)
  audio.enabled = localStorage.getItem('twister.sound') !== 'off'
} catch {}
previousBest = best
if (matchMedia('(pointer:coarse)').matches)
  $('guide').innerHTML =
    '<p>Drag across the city to move. Sweep up cars, trees and small buildings to grow.</p><p>Tap <b>Burst</b> to smash buildings one level above your rank.</p>'

const numberNode = $('score')
function bump(el, k = 1.24) {
  el.animate([{ scale: k }, { scale: 1 }], { duration: 195, easing: 'ease-out' })
}
function updateStats() {
  numberNode.textContent = formatted(score)
  $('best').textContent = formatted(best)
  const i = player.tier,
    earned = experience - steps[i],
    next = steps[i + 1] - steps[i]
  $('tier').textContent = 'EF' + i
  $('progress').textContent = i === 5 ? 'MAX POWER' : formatted(earned) + ' / ' + formatted(next)
  $('fill').style.width = (i === 5 ? 100 : (100 * earned) / next) + '%'
}
function showTimer() {
  if (sandbox) {
    $('time').textContent = 'FREE PLAY'
    $('timer').classList.remove('low')
    return
  }
  const t = Math.ceil(remaining)
  const stamp = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
  if ($('time').textContent !== stamp) {
    $('time').textContent = stamp
    $('timer').classList.toggle('low', t <= 10)
    if (t <= 10 && t > 0) audio.note(t < 4 ? 850 : 650, 520, 0.13, 0.18)
  }
}
function showSound() {
  const label = audio.enabled ? 'Mute sound' : 'Enable sound'
  $('audio').setAttribute('aria-label', label)
  $('audio').title = label + ' (M)'
  $('audio').classList.toggle('muted', !audio.enabled)
}
function updateAbility() {
  const button = $('burst')
  const active = cooldown > 0
  button.classList.toggle('waiting', active)
  button.setAttribute('aria-disabled', String(active))
  $('cooldown').style.background = active
    ? 'conic-gradient(#ffb928 ' + 360 * (1 - cooldown / RECHARGE) + 'deg, transparent 0deg)'
    : ''
  $('seconds').textContent = active ? Math.ceil(cooldown) : ''
}
function notify(msg, seconds) {
  $('notice').textContent = msg
  messageTime = seconds
  bump($('notice'), 1.38)
}
function points(x, y, z, value, big) {
  const pos = new T.Vector3(x, y, z).project(camera)
  if (Math.abs(pos.x) > 0.91 || Math.abs(pos.y) > 0.89) return
  const el = document.createElement('span')
  el.textContent = '+' + formatted(value)
  if (big) el.className = 'big'
  el.style.left = (pos.x + 1) * 50 + '%'
  el.style.top = (1 - pos.y) * 50 + '%'
  $('popups').append(el)
  el.addEventListener('animationend', () => el.remove(), { once: true })
  if ($('popups').childElementCount > 12) $('popups').firstChild.remove()
}

function collect(item) {
  city.hide(item)
  physics.destroy(item, player)
  const big = item.type === 'building'
  shake = Math.max(shake, big ? 0.26 : 0.038)
  flash = Math.max(flash, big ? 0.66 : 0.21)
  audio.crunch(big)
  combo++
  chainTimer = 2.45
  const multiple = Math.min(5, 1 + Math.floor(combo / 8))
  const reward = item.points * multiple
  experience += item.points
  count++
  score += reward
  if (!sandbox && score > best) {
    best = score
    try {
      localStorage.setItem('twister.best', String(best))
    } catch {}
  }
  if (big || multiple <= 2 || count % 3 === 0)
    points(item.x, Math.min(item.h * 1.05, 8), item.z, reward, big)
  if (player.tier < 5 && experience >= steps[player.tier + 1]) {
    player.tier++
    notify('POWER UP!   EF' + player.tier, 1.64)
    audio.chord()
    bump($('twister'), 1.36)
    flash = 1
  }
  $('combo').textContent = multiple > 1 ? '×' + multiple + ' COMBO' : ''
  if (combo % 8 === 0) bump($('combo'))
  bump(numberNode, 1.15)
  updateStats()
}

function interact(dt) {
  const { x, z, tier, size } = player
  const radius = (5.9 + tier * 0.49) * size
  const reach = pulse > 0 ? Math.max(radius, 13.7 * size * (1 - pulse)) : radius
  let blocked = 10
  for (const o of city.things) {
    if (!o.alive) continue
    const dx = Math.abs(o.x - x),
      dz = Math.abs(o.z - z)
    if (dx > reach + 6 || dz > reach + 6) {
      if (o.damage) o.damage = Math.max(0, o.damage - dt * 2)
      continue
    }
    const big = o.type === 'building'
    const nearX = Math.max(0, dx - o.w * 0.5),
      nearZ = Math.max(0, dz - o.d * 0.5)
    const edge = Math.hypot(nearX, nearZ)
    const wind = big ? radius * 0.71 : radius
    const shock = pulse > 0 && edge < reach
    if (edge > wind && !shock) {
      if (o.damage) o.damage = Math.max(0, o.damage - dt * 2)
      continue
    }
    if (big && o.tier > tier + (shock ? 1 : 0)) {
      if (edge < 2.4) blocked = Math.min(blocked, o.tier)
      continue
    }
    if (big && !shock) {
      const relative = tier - o.tier
      o.damage += dt * (2.38 + relative * 1.52) * (1.08 - (edge / wind) * 0.5)
      if (o.damage < 1) continue
    }
    collect(o)
  }
  if (blocked <= 5 && time - lastHint > 4.6 && messageTime <= 0) {
    notify(blocked === tier + 1 && cooldown === 0 ? 'USE BURST!' : 'EF' + blocked + ' NEEDED', 1.08)
    lastHint = time
  }
}
function begin() {
  if (state !== 'ready') return
  state = 'running'
  $('controls').classList.add('hidden')
  audio.start()
  audio.setActive(true)
}
function burst() {
  if (state === 'ready') begin()
  if (state !== 'running' || cooldown > 0) return
  pulse = 1
  flash = 1
  shake = 0.42
  cooldown = RECHARGE
  audio.note(318, 42, 0.76, 0.42)
  audio.crunch(true, 0.085)
  updateAbility()
}
function release() {
  keys.clear()
  stickX = stickY = 0
  pointer = null
  $('stick').style.display = 'none'
}
function showMenu(over) {
  release()
  $('hud').style.opacity = '0'
  $('hud').inert = true
  $('overlay').classList.toggle('over', over)
  $('overlay').hidden = false
  $('heading').textContent = over ? 'TIME’S UP!' : 'PAUSED'
  $('play').textContent = over ? 'PLAY AGAIN' : 'RESUME'
  $('reset').textContent = sandbox ? 'Reset city' : 'Restart run'
  $('mode').textContent = sandbox ? 'Timed run' : over ? 'Continue in free play' : 'Free play'
  $('play').focus({ preventScroll: true })
}
function closeMenu() {
  $('hud').style.opacity = '1'
  $('hud').inert = false
  $('overlay').hidden = true
}
let beforePause
function pause() {
  if (state === 'over' || state === 'ending') return
  if (state === 'paused') {
    closeMenu()
    state = beforePause
    audio.setActive(true)
  } else {
    beforePause = state
    state = 'paused'
    audio.setActive(false)
    showMenu(false)
  }
}
function end() {
  state = 'ending'
  release()
  $('hud').style.opacity = '0'
  $('hud').inert = true
  audio.wind?.gain.setTargetAtTime(0.015, audio.ctx.currentTime, 0.2)
  audio.chord(true)
  $('record').hidden = score <= previousBest
  $('finalScore').textContent = formatted(score)
  $('finalTier').textContent = 'EF' + player.tier
  $('count').textContent = formatted(count)
  $('finalBest').textContent = formatted(best)
}
function switchMode() {
  const wasReady = state === 'paused' && beforePause === 'ready'
  sandbox = !sandbox
  $('timer').classList.toggle('free', sandbox)
  $('timer').setAttribute('aria-label', sandbox ? 'Untimed sandbox' : 'Time remaining')
  if (!sandbox) {
    restart()
    return
  }
  // Continue with the same city and progression. Free play never overwrites timed records.
  closeMenu()
  showTimer()
  outro = 0
  yaw = YAW
  camera.clearViewOffset()
  audio.setActive(true)
  state = wasReady ? 'ready' : 'running'
  notify('FREE PLAY', 1.3)
}
function restart() {
  camera.clearViewOffset()
  Object.assign(player, { x: 0, z: 0, vx: 0, vz: 0, size: 1, tier: 0 })
  previousBest = best
  score =
    experience =
    count =
    cooldown =
    pulse =
    shake =
    flash =
    combo =
    chainTimer =
    messageTime =
    outro =
      0
  lastHint = time - 5
  state = 'ready'
  remaining = DURATION
  yaw = YAW
  tracking.set(0, 0, 0)
  city.reset()
  physics.reset()
  release()
  closeMenu()
  $('controls').classList.remove('hidden')
  $('popups').replaceChildren()
  $('combo').textContent = $('notice').textContent = ''
  updateStats()
  showTimer()
  updateAbility()
  audio.setActive(false)
}
function toggleSound() {
  audio.enabled = !audio.enabled
  if (audio.enabled) audio.start()
  audio.setActive(state !== 'paused')
  if (audio.enabled) audio.note(570, 760, 0.13, 0.14)
  try {
    localStorage.setItem('twister.sound', audio.enabled ? 'on' : 'off')
  } catch {}
  showSound()
}
$('audio').onclick = toggleSound
$('pause').onclick = pause
$('play').onclick = () => (state === 'paused' ? pause() : restart())
$('reset').onclick = restart
$('mode').onclick = switchMode
$('burst').onclick = burst
const moveCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if ([...moveCodes, 'Space'].includes(e.code)) e.preventDefault()
  if (e.repeat) return
  if (e.code === 'Escape' || e.code === 'KeyP') pause()
  if (e.code === 'KeyM') toggleSound()
  if (e.code === 'KeyR' && (state === 'over' || state === 'paused')) restart()
  if (state === 'paused' || state === 'over') {
    if (e.code === 'Space') {
      const focused = document.activeElement
      if (focused instanceof HTMLButtonElement) focused.click()
      else $('play').click()
    }
    return
  }
  if (moveCodes.includes(e.code)) {
    begin()
    keys.add(e.code)
  }
  if (e.code === 'Space') burst()
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => {
  release()
  if (state === 'running') pause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'running') pause()
})
$('scene').addEventListener('pointerdown', (e) => {
  if (pointer || !['running', 'ready'].includes(state)) return
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
  $('scene').setPointerCapture(e.pointerId)
  const stick = $('stick')
  stick.style.display = 'block'
  stick.style.left = e.clientX + 'px'
  stick.style.top = e.clientY + 'px'
  stick.firstChild.style.transform = ''
})
addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer?.id) return
  const dx = e.clientX - pointer.x,
    dy = e.clientY - pointer.y
  const dist = Math.hypot(dx, dy)
  const f = dist > 5 ? 1 / Math.max(42, dist) : 0
  stickX = dx * f
  stickY = dy * f
  if (f) begin()
  $('stick').firstChild.style.transform = 'translate(' + stickX * 33 + 'px,' + stickY * 33 + 'px)'
})
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  addEventListener(type, (e) => {
    if (e.pointerId === pointer?.id) release()
  })

function control(dt) {
  const held = (a, b) => +(keys.has(a) || keys.has(b))
  const horizontal = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft') + stickX
  const vertical = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp') + stickY
  const rate = (13.1 + player.tier * 1.83) / Math.max(1, Math.hypot(horizontal, vertical))
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const k = 1 - Math.exp(-dt * 11.4)
  player.vx += ((horizontal * c + vertical * s) * rate - player.vx) * k
  player.vz += ((vertical * c - horizontal * s) * rate - player.vz) * k
  player.x = clamp(player.x + player.vx * dt, -LIMIT, LIMIT)
  player.z = clamp(player.z + player.vz * dt, -LIMIT, LIMIT)
  player.size += (sizes[player.tier] - player.size) * (1 - Math.exp(-dt * 1.73))
  if (cooldown > 0) {
    cooldown = Math.max(0, cooldown - dt)
    if (cooldown === 0) bump($('burst'))
    updateAbility()
  }
  if (chainTimer > 0) {
    chainTimer -= dt
    if (chainTimer <= 0) {
      combo = 0
      $('combo').textContent = ''
    }
  }
  if (messageTime > 0) {
    messageTime -= dt
    if (messageTime <= 0) $('notice').textContent = ''
  }
  interact(dt)
  audio.update((player.size - 1) * 0.58 + Math.hypot(player.vx, player.vz) * 0.019 + pulse, time)
}
function follow(dt) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const look = 1 - Math.exp(-dt * 6.9)
  tracking.x += (player.x + player.vx * 0.26 - tracking.x) * look
  tracking.z += (player.z + player.vz * 0.26 - tracking.z) * look
  const size = player.size
  scene.fog.density = 0.0066 / (1 + (size - 1) * 0.61)
  const reveal = 1 - Math.exp(-outro * 2.65)
  const wide = camera.aspect > 1.15
  if (outro > 0) {
    if (wide)
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        -innerWidth * 0.202 * reveal,
        0,
        innerWidth,
        innerHeight,
      )
    else if (camera.view?.enabled) camera.clearViewOffset()
  }
  const zoom = (1 + (size - 1) * 0.82) * (1 - reveal * 0.12)
  const x = tracking.x,
    z = tracking.z
  const distance = 47.4 * zoom
  const jitter = () => (Math.random() - 0.5) * shake * size
  camera.position.set(x + distance * s + jitter(), 36.6 * zoom + jitter(), z + distance * c + jitter())
  camera.lookAt(x + jitter(), (6.64 + reveal * 4.2) * zoom + 0.86 * (size - 1) + jitter(), z + jitter())
}
let last = performance.now()
function loop(now) {
  requestAnimationFrame(loop)
  const elapsed = (now - last) * 0.001
  last = now
  if (document.hidden || state === 'paused') return
  if (elapsed < 0.16 && time < 18) {
    sample += elapsed
    frameCount++
    if (sample > 2.4) {
      if (frameCount / sample < 39) lowerResolution()
      sample = frameCount = 0
    }
  }
  const dt = Math.min(0.056, elapsed)
  let sim = dt
  if (state === 'running') {
    if (!sandbox) remaining = Math.max(0, remaining - elapsed)
    showTimer()
    if (!sandbox && remaining <= 0) end()
    else control(dt)
  } else if (state === 'over' || state === 'ending') {
    outro += dt
    yaw = YAW + outro * 0.255
    sim *= 0.29
    player.vx *= 0.92
    player.vz *= 0.92
    if (state === 'ending' && outro > 0.88) {
      state = 'over'
      showMenu(true)
    }
  }
  time += sim
  spinTime += sim * (1 + pulse * 1.65)
  shake *= Math.exp(-sim * 8)
  flash = Math.max(0, flash - sim * 3.4)
  pulse = Math.max(0, pulse - sim * 1.56)
  $('flashes').style.opacity = flash * 0.33
  follow(dt)
  city.update(player.x, player.z, yaw, sim, time)
  physics.update(player, sim)
  tornado.update(player.x, player.z, player.vx, player.vz, player.size, spinTime, pulse, flash, sim)
  draw(player.x, player.z)
}
updateStats()
showSound()
requestAnimationFrame(loop)
