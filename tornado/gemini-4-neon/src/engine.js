import {
  Vector2,
  Vector3,
  WebGLRenderer,
  PCFSoftShadowMap,
  ACESFilmicToneMapping,
  SRGBColorSpace,
  Scene,
  PerspectiveCamera,
} from 'three'
import { BLITZ_DURATION, EF_TIERS, clamp, lerp, WORLD_HALF_SIZE } from './settings.js'
import { SoundEngine } from './audio.js'
import { CityWorld } from './city.js'
import { DebrisSystem } from './debris.js'
import { EnvironmentSystem } from './environment.js'
import { createProceduralAssets } from './textures.js'
import { TornadoEntity } from './tornado.js'
import { GameUI } from './ui.js'

const STORAGE_KEY = 'cyclone_fury_records_v1',
  center = new Vector2(),
  position = new Vector3(),
  cameraTarget = new Vector3(),
  cameraLook = new Vector3()
class CycloneGameEngine {
  renderer
  scene
  camera
  assets
  env
  tornado
  debris
  sound
  ui
  city
  citySeed = 202607
  phase = 'title'
  mode = 'blitz'
  record
  stats
  keys = new Set()
  isDraggingCamera = !1
  lastPointerX = 0
  cameraYaw = 0
  cameraTargetYaw = 0
  cameraShake = 0
  reducedMotion = !1
  rafId = 0
  lastFrameMs = 0
  elapsed = 0
  simTime = 0
  gameOverTimer = 0
  gameOverModalShown = !1
  lastCountdownBeep = 11
  lastWarnTime = 0
  radarAccum = 0
  hudAccum = 0
  surgeVisual = 0
  constructor(t) {
    ;((this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches),
      window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
        this.reducedMotion = e.matches
      }),
      (this.record = this.loadRecord()),
      (this.renderer = new WebGLRenderer({ antialias: !0, powerPreference: 'high-performance' })),
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)),
      this.renderer.setSize(window.innerWidth, window.innerHeight),
      (this.renderer.shadowMap.enabled = !0),
      (this.renderer.shadowMap.type = PCFSoftShadowMap),
      (this.renderer.toneMapping = ACESFilmicToneMapping),
      (this.renderer.toneMappingExposure = 1.08),
      (this.renderer.outputColorSpace = SRGBColorSpace),
      t.appendChild(this.renderer.domElement),
      (this.scene = new Scene()),
      (this.camera = new PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.8, 900)),
      (this.assets = createProceduralAssets(this.renderer)),
      (this.scene.environment = this.assets.envMap),
      (this.env = new EnvironmentSystem(this.scene)),
      (this.sound = new SoundEngine()),
      (this.env.onLightningStrike = (e) => {
        ;(this.sound.playThunder(e), this.phase === 'playing' && this.addCameraShake(0.35 * e))
      }),
      (this.city = new CityWorld(this.scene, this.assets, this.citySeed)),
      (this.tornado = new TornadoEntity(this.scene, this.assets)),
      (this.debris = new DebrisSystem(this.scene)),
      this.tornado.reset(-21, 64),
      (this.stats = this.createInitialStats()),
      (this.ui = new GameUI({
        onStart: (e) => this.startGame(e),
        onResume: () => this.resumeGame(),
        onRestart: (e) => this.restartGame(e),
        onTogglePause: () => this.togglePause(),
        onToggleMute: () => (
          this.sound.unlock(),
          this.sound.setMuted(!this.sound.muted),
          this.sound.muted
        ),
        onResetCamera: () => {
          this.cameraTargetYaw = 0
        },
        onFinishSandbox: () => {
          this.phase === 'playing' && this.mode === 'sandbox' && this.enterGameOver()
        },
      })),
      this.bindEvents(),
      this.positionCameraImmediate(),
      this.ui.showTitle(this.record),
      (this.lastFrameMs = performance.now()),
      (this.rafId = requestAnimationFrame(this.loop)))
  }
  loadRecord() {
    try {
      const t = localStorage.getItem(STORAGE_KEY)
      if (t) {
        const e = JSON.parse(t)
        return {
          highScore: Number(e.highScore) || 0,
          bestEfLevel: Number(e.bestEfLevel) || 0,
          bestDestructionPercent: Number(e.bestDestructionPercent) || 0,
          bestBuildingsDestroyed: Number(e.bestBuildingsDestroyed) || 0,
        }
      }
    } catch {}
    return { highScore: 0, bestEfLevel: 0, bestDestructionPercent: 0, bestBuildingsDestroyed: 0 }
  }
  saveRecord() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.record))
    } catch {}
  }
  createInitialStats() {
    return {
      score: 0,
      highScore: this.record.highScore,
      isNewHighScore: !1,
      mass: 0,
      efLevel: 0,
      peakEfLevel: 0,
      combo: 0,
      peakCombo: 1,
      comboTimer: 0,
      timeRemaining: BLITZ_DURATION,
      elapsedTime: 0,
      buildingsDestroyed: 0,
      totalBuildings: this.city.buildings.length,
      vehiclesTossed: 0,
      treesUprooted: 0,
      propsAbsorbed: 0,
      debrisCount: 0,
      destructionPercent: 0,
      surgeEnergy: 100,
      novaCharge: 35,
      isSurging: !1,
    }
  }
  bindEvents() {
    ;(window.addEventListener('resize', this.onResize),
      window.addEventListener('keydown', this.onKeyDown),
      window.addEventListener('keyup', this.onKeyUp),
      window.addEventListener('blur', this.onWindowBlur))
    const t = this.renderer.domElement
    ;(t.addEventListener('pointerdown', (e) => {
      this.phase === 'playing' &&
        (this.sound.unlock(),
        (e.button === 0 || e.button === 2) &&
          ((this.isDraggingCamera = !0), (this.lastPointerX = e.clientX)))
    }),
      window.addEventListener('pointermove', (e) => {
        if (!this.isDraggingCamera || this.phase !== 'playing') return
        const s = e.clientX - this.lastPointerX
        ;((this.lastPointerX = e.clientX), (this.cameraTargetYaw -= s * 0.006))
      }),
      window.addEventListener('pointerup', () => {
        this.isDraggingCamera = !1
      }),
      t.addEventListener('contextmenu', (e) => e.preventDefault()))
  }
  onResize = () => {
    ;((this.camera.aspect = window.innerWidth / window.innerHeight),
      this.camera.updateProjectionMatrix(),
      this.renderer.setSize(window.innerWidth, window.innerHeight))
  }
  onWindowBlur = () => {
    ;(this.keys.clear(), (this.isDraggingCamera = !1))
  }
  onKeyDown = (t) => {
    const e = t.code
    if (
      ((e === 'Space' ||
        e === 'ArrowUp' ||
        e === 'ArrowDown' ||
        e === 'ArrowLeft' ||
        e === 'ArrowRight') &&
        this.phase === 'playing' &&
        t.preventDefault(),
      this.phase === 'playing')
    ) {
      if ((this.sound.unlock(), e === 'Escape' || e === 'KeyP')) {
        this.togglePause()
        return
      }
      if (e === 'KeyR') {
        this.cameraTargetYaw = 0
        return
      }
      ;(e === 'ShiftLeft' || e === 'ShiftRight' || e === 'KeyF') && this.tryTriggerDebrisNova()
    } else if (this.phase === 'paused' && e === 'KeyP') {
      this.resumeGame()
      return
    }
    this.keys.add(e)
  }
  onKeyUp = (t) => {
    this.keys.delete(t.code)
  }
  startGame(t) {
    ;(this.sound.unlock(),
      (this.mode = t),
      (this.phase = 'playing'),
      (this.stats = this.createInitialStats()),
      this.tornado.reset(-21, 64),
      this.debris.clear(),
      (this.cameraYaw = 0),
      (this.cameraTargetYaw = 0),
      (this.lastCountdownBeep = 11),
      (this.gameOverTimer = 0),
      (this.gameOverModalShown = !1),
      this.ui.setPlayingMode(t),
      this.ui.updateHUD(this.stats, this.mode, this.phase),
      this.ui.showBanner(
        'EF0 — GALE FUNNEL',
        'Sweep parks, cars & cottages to grow into a skyscraper-crushing EF5!',
        EF_TIERS[0].color,
      ),
      this.tornado.triggerShockwave(EF_TIERS[0].color, 18))
  }
  restartGame(t) {
    ;(this.city.dispose(this.scene),
      (this.citySeed = (this.citySeed * 1664525 + 1013904223) >>> 0),
      (this.city = new CityWorld(this.scene, this.assets, this.citySeed)),
      this.startGame(t))
  }
  togglePause() {
    this.phase === 'playing'
      ? ((this.phase = 'paused'),
        this.keys.clear(),
        this.sound.updateWind(!1, this.stats.efLevel, 0, 0),
        this.ui.showPause())
      : this.phase === 'paused' && this.resumeGame()
  }
  resumeGame() {
    this.phase === 'paused' && ((this.phase = 'playing'), this.ui.hidePause())
  }
  enterGameOver() {
    ;((this.phase = 'gameover'),
      this.keys.clear(),
      (this.gameOverTimer = 0),
      (this.gameOverModalShown = !1),
      this.sound.updateWind(!1, this.stats.efLevel, 0, 0))
    let t = !1
    ;(this.stats.score > this.record.highScore &&
      ((this.record.highScore = this.stats.score),
      (this.stats.highScore = this.stats.score),
      (this.stats.isNewHighScore = !0),
      (t = !0)),
      this.stats.peakEfLevel > this.record.bestEfLevel &&
        ((this.record.bestEfLevel = this.stats.peakEfLevel), (t = !0)),
      this.stats.destructionPercent > this.record.bestDestructionPercent &&
        ((this.record.bestDestructionPercent = this.stats.destructionPercent), (t = !0)),
      this.stats.buildingsDestroyed > this.record.bestBuildingsDestroyed &&
        ((this.record.bestBuildingsDestroyed = this.stats.buildingsDestroyed), (t = !0)),
      t && this.saveRecord(),
      this.ui.showBanner('STORM DISSIPATING', 'Surveying the aftermath...', '#f8fafc'))
  }
  addCameraShake(t) {
    this.reducedMotion || (this.cameraShake = Math.min(2.6, this.cameraShake + t))
  }
  addScoreAndMass(t, e, s, o, a = !1) {
    ;((this.stats.combo = Math.min(10, this.stats.combo + 1)),
      (this.stats.peakCombo = Math.max(this.stats.peakCombo, this.stats.combo)),
      (this.stats.comboTimer = 3.8))
    const h = Math.max(1, this.stats.combo),
      n = Math.round(t * (1 + (h - 1) * 0.25))
    if (
      ((this.stats.score += n),
      (this.stats.mass += e),
      (this.stats.surgeEnergy = Math.min(100, this.stats.surgeEnergy + e * 0.16)),
      (this.stats.novaCharge = Math.min(100, this.stats.novaCharge + e * 0.28)),
      this.stats.score > this.stats.highScore && this.record.highScore > 0
        ? (this.stats.isNewHighScore ||
            ((this.stats.isNewHighScore = !0),
            this.ui.showBanner('NEW HIGH SCORE!', 'You shattered the previous city record!', '#facc15')),
          (this.stats.highScore = this.stats.score))
        : this.stats.score > this.stats.highScore && (this.stats.highScore = this.stats.score),
      s)
    ) {
      const i = o ? `${o} +${n.toLocaleString()}` : `+${n.toLocaleString()}`
      this.ui.spawnCallout(i, s, a ? 'big' : 'score')
    }
    this.checkEfProgression()
  }
  checkEfProgression() {
    for (; this.stats.efLevel < EF_TIERS.length - 1;) {
      const t = EF_TIERS[this.stats.efLevel + 1]
      if (this.stats.mass >= t.massThreshold)
        (this.stats.efLevel++,
          (this.stats.peakEfLevel = Math.max(this.stats.peakEfLevel, this.stats.efLevel)),
          (this.stats.surgeEnergy = 100),
          (this.stats.novaCharge = Math.min(100, this.stats.novaCharge + 40)),
          this.mode === 'blitz' &&
            t.timeBonus > 0 &&
            ((this.stats.timeRemaining += t.timeBonus),
            this.ui.spawnCallout(
              `+${t.timeBonus}s STORM TIME!`,
              position.set(this.tornado.position.x, 14, this.tornado.position.z),
              'bonus',
            )),
          this.tornado.triggerShockwave(t.color, t.suctionRadius * 2.1),
          this.env.triggerFlash(0.85, this.tornado.position),
          this.sound.playTierUp(this.stats.efLevel),
          this.addCameraShake(1.35),
          this.ui.showBanner(`${t.code} — ${t.title.toUpperCase()}!`, t.unlockHint, t.color))
      else break
    }
  }
  tryTriggerDebrisNova() {
    if (this.stats.novaCharge < 100) return
    this.stats.novaCharge = 0
    const t = EF_TIERS[this.stats.efLevel],
      e = this.debris.triggerDebrisNova(this.tornado.position, t.suctionRadius)
    for (const o of this.city.vehicles)
      if (o.state === 'airborne') {
        const a = o.x - this.tornado.position.x,
          h = o.z - this.tornado.position.z,
          n = Math.hypot(a, h) || 1
        ;((o.vx = (a / n) * 58), (o.vy = 18), (o.vz = (h / n) * 58), (o.swirlTimer = 99))
      }
    const s = t.suctionRadius * 1.9
    for (const o of this.city.buildings) {
      if (o.destroyed) continue
      Math.hypot(o.x - this.tornado.position.x, o.z - this.tornado.position.z) < s + o.radius &&
        o.tier <= t.maxBuildingTier + 1 &&
        this.damageBuilding(o, 85 + this.stats.efLevel * 45, !0)
    }
    ;(this.tornado.triggerShockwave('#38bdf8', s * 1.35),
      this.env.triggerFlash(0.75, this.tornado.position),
      this.sound.playNova(),
      this.addCameraShake(1.6),
      this.ui.spawnCallout(
        `DEBRIS NOVA! (${e} LAUNCHED)`,
        position.set(this.tornado.position.x, 12, this.tornado.position.z),
        'big',
      ))
  }
  damageBuilding(t, e, s = !1) {
    if (t.destroyed) return
    const o = EF_TIERS[this.stats.efLevel]
    if (t.tier > o.maxBuildingTier && !s) {
      if (((t.shakeAmp = Math.max(t.shakeAmp, 0.22)), this.elapsed - this.lastWarnTime > 2.2)) {
        this.lastWarnTime = this.elapsed
        const a = t.tier === 2 ? 'EF1' : t.tier === 3 ? 'EF3' : 'EF4'
        ;(this.ui.spawnCallout(
          `GROW TO ${a} TO DEMOLISH!`,
          position.set(t.x, Math.min(t.height + 2, 22), t.z),
          'warn',
        ),
          this.debris.spawnBuildingPeel(t, this.tornado.position, 2))
      }
      return
    }
    if (
      ((t.hp -= e),
      (t.shakeAmp = Math.min(1, t.shakeAmp + 0.35)),
      t.lastChunkHp - t.hp >= t.maxHp * 0.22 && t.hp > 0)
    ) {
      ;((t.lastChunkHp = t.hp),
        this.debris.spawnBuildingPeel(t, this.tornado.position, 4 + t.tier),
        this.sound.playPropPop(0.75))
      const a = clamp(t.hp / t.maxHp, 0.28, 1)
      t.group.scale.y = lerp(0.72, 1, a)
    }
    t.hp <= 0 && this.destroyBuilding(t)
  }
  destroyBuilding(t) {
    if (t.destroyed) return
    ;((t.destroyed = !0),
      (t.group.visible = !1),
      (t.rubbleMesh.visible = !0),
      this.stats.buildingsDestroyed++,
      (this.stats.destructionPercent =
        (this.stats.buildingsDestroyed / Math.max(1, this.stats.totalBuildings)) * 100),
      this.debris.spawnBuildingCollapse(t, this.tornado.position),
      this.sound.playBuildingCollapse(t.tier),
      this.addCameraShake(0.28 + t.tier * 0.32))
    const e = ['', 'HOUSE SHREDDED!', 'BUILDING CRUSHED!', 'TOWER COLLAPSED!', 'SKYSCRAPER TOPPLED!']
    this.addScoreAndMass(
      t.scoreValue,
      t.massValue,
      position.set(t.x, Math.min(t.height * 0.6 + 4, 24), t.z),
      t.tier >= 3 ? e[t.tier] : void 0,
      t.tier >= 3,
    )
    const s = this.stats.destructionPercent
    this.stats.buildingsDestroyed === Math.ceil(this.stats.totalBuildings * 0.25)
      ? this.ui.showBanner('25% CITY DEVASTATED', 'The suburbs lie in ruins!', '#34d399')
      : this.stats.buildingsDestroyed === Math.ceil(this.stats.totalBuildings * 0.5)
        ? this.ui.showBanner('50% METROPOLIS LEVELED!', 'Unstoppable supercell rampage!', '#fbbf24')
        : this.stats.buildingsDestroyed === Math.ceil(this.stats.totalBuildings * 0.8)
          ? this.ui.showBanner('80% TOTAL OBLITERATION!', 'Nothing left standing!', '#c084fc')
          : s >= 99.9 &&
            this.mode === 'blitz' &&
            this.ui.showBanner('100% CITY ANNIHILATED!', 'LEGENDARY EF5 PERFECTION!', '#f43f5e')
  }
  updatePlayerMovement(t) {
    const e = EF_TIERS[this.stats.efLevel]
    ;(this.keys.has('KeyQ') && (this.cameraTargetYaw += t * 1.9),
      this.keys.has('KeyE') && (this.cameraTargetYaw -= t * 1.9))
    let s = 0,
      o = 0
    ;((this.keys.has('KeyW') || this.keys.has('ArrowUp')) && (o += 1),
      (this.keys.has('KeyS') || this.keys.has('ArrowDown')) && (o -= 1),
      (this.keys.has('KeyD') || this.keys.has('ArrowRight')) && (s += 1),
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) && (s -= 1))
    const a = s !== 0 || o !== 0,
      h = this.keys.has('Space') && this.stats.surgeEnergy > 4
    ;((this.stats.isSurging = h),
      h
        ? ((this.stats.surgeEnergy = Math.max(0, this.stats.surgeEnergy - t * 36)),
          (this.surgeVisual = lerp(this.surgeVisual, 1, 1 - Math.exp(-t * 12))))
        : ((this.stats.surgeEnergy = Math.min(100, this.stats.surgeEnergy + t * 14)),
          (this.surgeVisual = lerp(this.surgeVisual, 0, 1 - Math.exp(-t * 8)))))
    const n = e.moveSpeed * (h ? 1.52 : 1)
    let i = 0,
      d = 0
    if (a) {
      const u = Math.hypot(s, o),
        w = s / u,
        f = o / u,
        l = Math.sin(this.cameraYaw),
        r = Math.cos(this.cameraYaw)
      ;((i = (-l * f + r * w) * n), (d = (-r * f - l * w) * n))
    }
    const m = a ? 8.5 : 5.5,
      c = 1 - Math.exp(-t * m)
    ;((this.tornado.velocity.x = lerp(this.tornado.velocity.x, i, c)),
      (this.tornado.velocity.z = lerp(this.tornado.velocity.z, d, c)),
      (this.tornado.position.x = clamp(
        this.tornado.position.x + this.tornado.velocity.x * t,
        -WORLD_HALF_SIZE + 4,
        WORLD_HALF_SIZE - 4,
      )),
      (this.tornado.position.z = clamp(
        this.tornado.position.z + this.tornado.velocity.z * t,
        -WORLD_HALF_SIZE + 4,
        WORLD_HALF_SIZE - 4,
      )))
    const p = clamp(
      Math.hypot(this.tornado.velocity.x, this.tornado.velocity.z) / Math.max(1, e.moveSpeed),
      0,
      1.5,
    )
    this.sound.updateWind(!0, this.stats.efLevel, p, this.surgeVisual)
  }
  updateDestructionInteractions(t) {
    const e = this.tornado.position.x,
      s = this.tornado.position.z,
      o = this.tornado.suctionRadius * (1 + this.surgeVisual * 0.32),
      a = o * o
    for (let n = 0; n < this.city.trees.length; n++) {
      const i = this.city.trees[n]
      if (!i.alive) continue
      const d = i.x - e,
        m = i.z - s
      d * d + m * m < a * 0.92 &&
        (this.city.removeTree(i),
        this.stats.treesUprooted++,
        this.debris.spawnPiece({
          archetype: 'tree',
          x: i.x,
          y: 2.2,
          z: i.z,
          vx: (e - i.x) * 1.4,
          vy: 10 + Math.random() * 6,
          vz: (s - i.z) * 1.4,
          sx: i.scale,
          sy: i.scale,
          sz: i.scale,
          color: i.canopyColor,
          mass: 0.72,
        }),
        this.debris.spawnDustPuff(i.x, 0.8, i.z, 0.8, 2.5, 0.8),
        this.sound.playPropPop(1.15),
        this.addScoreAndMass(45, 7, position.set(i.x, 4, i.z)))
    }
    for (let n = 0; n < this.city.streetProps.length; n++) {
      const i = this.city.streetProps[n]
      if (!i.alive) continue
      const d = i.x - e,
        m = i.z - s
      d * d + m * m < a * 0.95 &&
        (this.city.removeStreetProp(i),
        this.stats.propsAbsorbed++,
        this.debris.spawnPiece({
          archetype: i.kind === 'lamp' ? 'beam' : 'slab',
          x: i.x,
          y: i.kind === 'lamp' ? 2.5 : 0.8,
          z: i.z,
          vx: (e - i.x) * 1.5,
          vy: 9 + Math.random() * 6,
          vz: (s - i.z) * 1.5,
          sx: i.kind === 'hydrant' ? 0.45 : 0.9,
          sy: i.kind === 'lamp' ? 1.5 : 0.65,
          sz: i.kind === 'hydrant' ? 0.45 : 0.75,
          color: i.color,
          mass: 0.55,
        }),
        this.sound.playPropPop(1.3),
        this.addScoreAndMass(35, 5))
    }
    for (let n = 0; n < this.city.vehicles.length; n++) {
      const i = this.city.vehicles[n],
        d = i.x - e,
        m = i.z - s,
        c = d * d + m * m
      if (i.state === 'driving') {
        if (
          (i.mass <= 1.5 || this.stats.efLevel >= 1 || this.surgeVisual > 0.5) &&
          c < a * 1.05 &&
          ((i.state = 'airborne'),
          (i.vy = 10 + Math.random() * 7),
          (i.angVx = (Math.random() - 0.5) * 7),
          (i.angVy = (Math.random() - 0.5) * 8),
          (i.angVz = (Math.random() - 0.5) * 7),
          !i.countedTossed)
        ) {
          ;((i.countedTossed = !0), this.stats.vehiclesTossed++, this.sound.playPropPop(0.88))
          const u = i.kind === 'bus' ? 'BUS LIFTED!' : i.kind === 'truck' ? 'TRUCK LIFTED!' : void 0
          this.addScoreAndMass(
            i.kind === 'bus' ? 240 : 120,
            i.kind === 'bus' ? 24 : 15,
            position.set(i.x, 4.5, i.z),
            u,
          )
        }
      } else if (i.state === 'airborne') {
        const p = this.tornado.getWorldCenterAtY(i.y, center),
          u = i.x - p.x,
          w = i.z - p.y,
          f = Math.hypot(u, w) || 0.01
        if (this.tornado.dissipation < 0.7 && i.swirlTimer < 6.5 && f < o * 1.45) {
          const r = u / f,
            M = w / f,
            S = -M,
            y = r,
            x = this.tornado.getRadiusAtY(i.y) * 1.15 - f,
            k = (18 + this.tornado.baseRadius * 1.8) * (1 + this.surgeVisual * 0.45)
          ;((i.vx += (r * x * 7 + S * k * 1.4 - i.vx * 1.5) * t * 1.8),
            (i.vz += (M * x * 7 + y * k * 1.4 - i.vz * 1.5) * t * 1.8),
            (i.vy += ((15 + this.tornado.baseRadius * 1.2) / i.mass - 8.5 - i.vy * 1.1) * t * 2.1),
            (i.swirlTimer += t),
            (i.y > this.tornado.height * 0.62 || i.swirlTimer >= 6.5) &&
              ((i.swirlTimer = 99), (i.vx = S * 36 + r * 18), (i.vz = y * 36 + M * 18), (i.vy = 9)))
        } else ((i.vy -= 28 * t), (i.vx *= Math.max(0, 1 - 0.3 * t)), (i.vz *= Math.max(0, 1 - 0.3 * t)))
        if (
          ((i.x += i.vx * t),
          (i.y += i.vy * t),
          (i.z += i.vz * t),
          (i.rotX += i.angVx * t),
          (i.rotY += i.angVy * t),
          (i.rotZ += i.angVz * t),
          i.y < 0.65 &&
            ((i.y = 0.65),
            i.vy < -8
              ? ((i.vy = -i.vy * 0.35),
                (i.vx *= 0.62),
                (i.vz *= 0.62),
                (i.angVx *= 0.55),
                (i.angVz *= 0.55),
                this.debris.spawnDustPuff(i.x, 0.8, i.z, 1, 3.2, 0.9))
              : ((i.vy = 0),
                (i.vx *= Math.max(0, 1 - 7 * t)),
                (i.vz *= Math.max(0, 1 - 7 * t)),
                (i.angVx *= Math.max(0, 1 - 8 * t)),
                (i.angVy *= Math.max(0, 1 - 8 * t)),
                (i.angVz *= Math.max(0, 1 - 8 * t)),
                i.swirlTimer > 50 && c < a * 0.85 && Math.hypot(i.vx, i.vz) < 2 && (i.swirlTimer = 0))),
          i.vx * i.vx + i.vz * i.vz > 260)
        )
          for (let r = 0; r < this.city.buildings.length; r++) {
            const M = this.city.buildings[r]
            if (
              !M.destroyed &&
              i.y < M.height + 1 &&
              Math.abs(i.x - M.x) < M.width * 0.55 &&
              Math.abs(i.z - M.z) < M.depth * 0.55
            ) {
              ;(this.damageBuilding(M, 26 * i.mass, !1),
                (i.vx *= -0.4),
                (i.vz *= -0.4),
                this.debris.spawnDustPuff(i.x, i.y, i.z, 1.1, 3.6, 0.9))
              break
            }
          }
        ;(i.mesh.position.set(i.x, i.y, i.z), i.mesh.rotation.set(i.rotX, i.rotY, i.rotZ))
      }
    }
    const h = (62 + this.stats.efLevel * 58) * (1 + this.surgeVisual * 0.75)
    for (let n = 0; n < this.city.buildings.length; n++) {
      const i = this.city.buildings[n]
      if (i.destroyed) continue
      const d = i.x - e,
        m = i.z - s,
        c = Math.hypot(d, m),
        p = o + i.radius * 0.72
      if (c < p) {
        const u = clamp(1 - c / p, 0.18, 1)
        this.damageBuilding(i, h * u * t, !1)
        const w = c > 0.01 ? 1 / c : 1
        ;((i.tiltZ = lerp(i.tiltZ, d * w * 0.09 * u, t * 8)),
          (i.tiltX = lerp(i.tiltX, -m * w * 0.09 * u, t * 8)))
      } else ((i.tiltX = lerp(i.tiltX, 0, t * 5)), (i.tiltZ = lerp(i.tiltZ, 0, t * 5)))
      if (i.shakeAmp > 0.005 || Math.abs(i.tiltX) > 0.002 || Math.abs(i.tiltZ) > 0.002) {
        i.shakeAmp = Math.max(0, i.shakeAmp - t * 2.2)
        const u = i.shakeAmp * (this.reducedMotion ? 0.12 : 0.45),
          w = Math.sin(this.elapsed * 38 + i.shakePhase) * u,
          f = Math.cos(this.elapsed * 43 + i.shakePhase) * u
        ;(i.group.position.set(i.x + w, 0.2, i.z + f), i.group.rotation.set(i.tiltX, 0, i.tiltZ))
      }
    }
  }
  positionCameraImmediate() {
    const t = EF_TIERS[this.stats.efLevel]
    ;(this.camera.position.set(
      this.tornado.position.x + Math.sin(this.cameraYaw) * t.cameraDist,
      t.cameraHeight,
      this.tornado.position.z + Math.cos(this.cameraYaw) * t.cameraDist,
    ),
      this.camera.lookAt(this.tornado.position.x, t.height * 0.34, this.tornado.position.z))
  }
  updateCamera(t) {
    if (this.phase === 'title') {
      const c = this.elapsed * 0.13
      ;(this.camera.position.set(
        -12 + Math.sin(c) * 92,
        52 + Math.sin(c * 0.7) * 8,
        18 + Math.cos(c) * 92,
      ),
        this.camera.lookAt(0, 12, -10))
      return
    }
    if (this.phase === 'gameover') {
      const c = this.cameraYaw + this.gameOverTimer * 0.22,
        p = 84 + this.stats.efLevel * 8,
        u = 56 + this.stats.efLevel * 5
      ;(cameraTarget.set(
        this.tornado.position.x + Math.sin(c) * p,
        u,
        this.tornado.position.z + Math.cos(c) * p,
      ),
        this.camera.position.lerp(cameraTarget, 1 - Math.exp(-t * 2.2)),
        cameraLook.set(this.tornado.position.x, 12, this.tornado.position.z),
        this.camera.lookAt(cameraLook))
      return
    }
    const e = EF_TIERS[this.stats.efLevel]
    this.cameraYaw = lerp(this.cameraYaw, this.cameraTargetYaw, 1 - Math.exp(-t * 9))
    const s = this.surgeVisual * 6.5,
      o = e.cameraDist + s,
      a = e.cameraHeight + this.surgeVisual * 3,
      h = this.tornado.velocity.x * 0.28,
      n = this.tornado.velocity.z * 0.28
    cameraTarget.set(
      this.tornado.position.x + h + Math.sin(this.cameraYaw) * o,
      a,
      this.tornado.position.z + n + Math.cos(this.cameraYaw) * o,
    )
    const i = 1 - Math.exp(-t * 6.2)
    this.camera.position.lerp(cameraTarget, i)
    let d = 0,
      m = 0
    ;(this.cameraShake > 0.01 &&
      ((this.cameraShake = Math.max(0, this.cameraShake - t * 3.8)),
      (d = (Math.random() - 0.5) * this.cameraShake * 1.45),
      (m = (Math.random() - 0.5) * this.cameraShake * 1.15)),
      cameraLook.set(
        this.tornado.position.x + h * 0.6 + d,
        e.height * 0.34 + m,
        this.tornado.position.z + n * 0.6,
      ),
      this.camera.lookAt(cameraLook))
  }
  loop = (t) => {
    this.rafId = requestAnimationFrame(this.loop)
    const e = clamp((t - this.lastFrameMs) / 1e3, 0.001, 0.05)
    if (((this.lastFrameMs = t), (this.elapsed += e), this.phase === 'paused')) {
      this.renderer.render(this.scene, this.camera)
      return
    }
    let s = e
    if (this.phase === 'gameover') {
      this.gameOverTimer += e
      const n = lerp(0.32, 0.72, clamp(this.gameOverTimer / 3, 0, 1))
      ;((s = e * n),
        (this.tornado.dissipation = clamp(this.gameOverTimer / 3.2, 0, 1)),
        !this.gameOverModalShown &&
          this.gameOverTimer >= 1.2 &&
          ((this.gameOverModalShown = !0), this.ui.showGameOver(this.stats, this.mode)))
    }
    if (((this.simTime += s), this.phase === 'title')) {
      const n = -21 + Math.sin(this.elapsed * 0.35) * 14,
        i = 60 + Math.cos(this.elapsed * 0.28) * 10
      this.tornado.position.set(n, 0, i)
      const d = EF_TIERS[1],
        m = this.env.update(s, this.simTime, 0.12, this.tornado.position, this.reducedMotion)
      ;(this.tornado.update(
        s,
        this.simTime,
        d.baseRadius,
        d.topRadius,
        d.height,
        d.suctionRadius,
        0.12,
        m,
        0,
        d.color,
      ),
        this.city.updateAmbient(s, this.simTime, this.tornado.position, d.suctionRadius),
        this.updateCamera(e),
        this.renderer.render(this.scene, this.camera))
      return
    }
    if (this.phase === 'playing') {
      if (((this.stats.elapsedTime += s), this.mode === 'blitz')) {
        this.stats.timeRemaining = Math.max(0, this.stats.timeRemaining - s)
        const n = Math.ceil(this.stats.timeRemaining)
        ;(n <= 10 &&
          n > 0 &&
          n < this.lastCountdownBeep &&
          ((this.lastCountdownBeep = n), this.sound.playTick(n <= 5)),
          this.stats.timeRemaining <= 0 && this.enterGameOver())
      }
      ;(this.stats.comboTimer > 0 &&
        ((this.stats.comboTimer = Math.max(0, this.stats.comboTimer - s)),
        this.stats.comboTimer <= 0 && (this.stats.combo = 0)),
        this.updatePlayerMovement(s),
        this.updateDestructionInteractions(s))
    }
    const o = EF_TIERS[this.stats.efLevel],
      a =
        this.phase === 'gameover'
          ? lerp(o.stormIntensity, 0.2, this.tornado.dissipation)
          : o.stormIntensity,
      h = this.env.update(s, this.simTime, a, this.tornado.position, this.reducedMotion)
    ;(this.tornado.update(
      s,
      this.simTime,
      o.baseRadius,
      o.topRadius,
      o.height,
      o.suctionRadius,
      a,
      h,
      this.phase === 'playing' ? this.surgeVisual : 0,
      o.color,
    ),
      this.city.updateAmbient(s, this.simTime, this.tornado.position, this.tornado.suctionRadius),
      this.debris.update(s, this.tornado, this.surgeVisual, this.city.buildings, (n, i) => {
        this.phase === 'playing' && this.damageBuilding(n, i, !1)
      }),
      (this.stats.debrisCount = this.debris.activeDebrisCount),
      this.updateCamera(e),
      this.ui.updateCallouts(e, this.camera),
      (this.hudAccum += e),
      this.hudAccum >= 0.033 &&
        ((this.hudAccum = 0), this.ui.updateHUD(this.stats, this.mode, this.phase)),
      (this.radarAccum += e),
      this.phase === 'playing' &&
        this.radarAccum >= 0.065 &&
        ((this.radarAccum = 0),
        this.ui.updateRadar(
          this.city.buildings,
          this.tornado.position.x,
          this.tornado.position.z,
          this.tornado.suctionRadius,
          o.maxBuildingTier,
          this.cameraYaw,
        )),
      this.renderer.render(this.scene, this.camera))
  }
  dispose() {
    ;(cancelAnimationFrame(this.rafId),
      window.removeEventListener('resize', this.onResize),
      window.removeEventListener('keydown', this.onKeyDown),
      window.removeEventListener('keyup', this.onKeyUp),
      window.removeEventListener('blur', this.onWindowBlur),
      this.city.dispose(this.scene),
      this.tornado.dispose(this.scene),
      this.debris.dispose(this.scene),
      this.env.dispose(this.scene),
      this.assets.dispose(),
      this.sound.dispose(),
      this.renderer.dispose())
  }
}

export { CycloneGameEngine }
