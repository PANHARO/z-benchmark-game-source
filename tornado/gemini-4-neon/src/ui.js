import { Vector3 } from 'three'
import { EF_TIERS, clamp, WORLD_HALF_SIZE } from './settings.js'

const projectedPoint = new Vector3()
let displayTransitionSupported
function canTransitionDisplay() {
  if (displayTransitionSupported !== void 0) return displayTransitionSupported
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return !1
  const g = document.createElement('div')
  return (
    (g.style.cssText = 'transition: display 1s allow-discrete !important; display: block;'),
    document.body.appendChild(g),
    getComputedStyle(g).display,
    (g.style.display = 'none'),
    (displayTransitionSupported = getComputedStyle(g).display === 'block'),
    g.remove(),
    displayTransitionSupported
  )
}
function supportsTopLayerExit() {
  return !!(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay())
}
async function closeDialog(g) {
  if (g.open) {
    if (!supportsTopLayerExit()) {
      g.setAttribute('data-closing', '')
      const t = g.getAnimations({ subtree: !0 })
      if (
        (t.length > 0 &&
          (await Promise.race([
            Promise.allSettled(t.map((e) => e.finished)),
            new Promise((e) => setTimeout(e, 450)),
          ])),
        !g.hasAttribute('data-closing'))
      )
        return
      g.removeAttribute('data-closing')
    }
    g.open && g.close()
  }
}
class GameUI {
  hudEl
  efCodeEl
  efTitleEl
  efBadgeEl
  efProgressFill
  efNextLabel
  destructionPctEl
  timerEl
  scoreEl
  highScoreEl
  newRecordPill
  comboPill
  comboValEl
  comboBarFill
  surgeFill
  novaFill
  novaPrompt
  debrisCountEl
  bannerEl
  bannerTitleEl
  bannerSubEl
  muteBtn
  finishSandboxBtn
  radarCanvas
  radarCtx
  titleDialog
  pauseDialog
  gameOverDialog
  titleHighScoreEl
  goRankEl
  goEfBadgeEl
  goScoreEl
  goBestEl
  goNewBestTag
  goBuildingsEl
  goVehiclesEl
  goTreesEl
  goDestructionEl
  goComboEl
  goModeSwitchBtn
  callouts = []
  calloutCursor = 0
  bannerTimeout = 0
  scoreCountAnimId = 0
  lastMode = 'blitz'
  constructor(t) {
    const e = (o) => {
      const a = document.getElementById(o)
      if (!a) throw new Error(`Missing UI element #${o}`)
      return a
    }
    ;((this.hudEl = e('hud')),
      (this.efCodeEl = e('ef-code')),
      (this.efTitleEl = e('ef-title')),
      (this.efBadgeEl = e('ef-badge')),
      (this.efProgressFill = e('ef-progress-fill')),
      (this.efNextLabel = e('ef-next-label')),
      (this.destructionPctEl = e('destruction-pct')),
      (this.timerEl = e('timer-value')),
      (this.scoreEl = e('score-value')),
      (this.highScoreEl = e('highscore-value')),
      (this.newRecordPill = e('new-record-pill')),
      (this.comboPill = e('combo-pill')),
      (this.comboValEl = e('combo-value')),
      (this.comboBarFill = e('combo-bar-fill')),
      (this.surgeFill = e('surge-fill')),
      (this.novaFill = e('nova-fill')),
      (this.novaPrompt = e('nova-prompt')),
      (this.debrisCountEl = e('debris-count')),
      (this.bannerEl = e('tier-banner')),
      (this.bannerTitleEl = e('tier-banner-title')),
      (this.bannerSubEl = e('tier-banner-sub')),
      (this.muteBtn = e('btn-mute')),
      (this.finishSandboxBtn = e('btn-finish-sandbox')),
      (this.radarCanvas = e('mini-radar')),
      (this.radarCtx = this.radarCanvas.getContext('2d')),
      (this.titleDialog = e('dialog-title')),
      (this.pauseDialog = e('dialog-pause')),
      (this.gameOverDialog = e('dialog-gameover')),
      (this.titleHighScoreEl = e('title-highscore')),
      (this.goRankEl = e('go-rank')),
      (this.goEfBadgeEl = e('go-ef-badge')),
      (this.goScoreEl = e('go-score')),
      (this.goBestEl = e('go-best')),
      (this.goNewBestTag = e('go-new-best')),
      (this.goBuildingsEl = e('go-buildings')),
      (this.goVehiclesEl = e('go-vehicles')),
      (this.goTreesEl = e('go-trees')),
      (this.goDestructionEl = e('go-destruction')),
      (this.goComboEl = e('go-combo')),
      (this.goModeSwitchBtn = e('btn-go-alt-mode')))
    const s = e('callout-layer')
    for (let o = 0; o < 18; o++) {
      const a = document.createElement('div')
      ;((a.className = 'floating-callout'),
        s.appendChild(a),
        this.callouts.push({ el: a, worldPos: new Vector3(), age: 0, maxAge: 1, active: !1 }))
    }
    ;(e('btn-play-blitz').addEventListener('click', () => {
      ;((this.lastMode = 'blitz'), closeDialog(this.titleDialog).then(() => t.onStart('blitz')))
    }),
      e('btn-play-sandbox').addEventListener('click', () => {
        ;((this.lastMode = 'sandbox'), closeDialog(this.titleDialog).then(() => t.onStart('sandbox')))
      }),
      this.titleDialog.addEventListener('cancel', (o) => o.preventDefault()),
      this.gameOverDialog.addEventListener('cancel', (o) => o.preventDefault()),
      this.pauseDialog.addEventListener('cancel', (o) => {
        ;(o.preventDefault(), closeDialog(this.pauseDialog).then(() => t.onResume()))
      }),
      e('btn-pause').addEventListener('click', () => t.onTogglePause()),
      e('btn-cam-reset').addEventListener('click', () => t.onResetCamera()),
      this.finishSandboxBtn.addEventListener('click', () => t.onFinishSandbox()),
      this.muteBtn.addEventListener('click', () => {
        const o = t.onToggleMute()
        ;((this.muteBtn.textContent = o ? '🔇' : '🔊'),
          this.muteBtn.setAttribute('aria-label', o ? 'Unmute audio' : 'Mute audio'))
      }),
      e('btn-resume').addEventListener('click', () => {
        closeDialog(this.pauseDialog).then(() => t.onResume())
      }),
      e('btn-pause-restart').addEventListener('click', () => {
        closeDialog(this.pauseDialog).then(() => t.onRestart(this.lastMode))
      }),
      e('btn-restart').addEventListener('click', () => {
        closeDialog(this.gameOverDialog).then(() => t.onRestart(this.lastMode))
      }),
      this.goModeSwitchBtn.addEventListener('click', () => {
        const o = this.lastMode === 'blitz' ? 'sandbox' : 'blitz'
        ;((this.lastMode = o), closeDialog(this.gameOverDialog).then(() => t.onRestart(o)))
      }))
  }
  showTitle(t) {
    ;(this.hudEl.classList.add('hud-hidden'),
      (this.titleHighScoreEl.textContent = t.highScore.toLocaleString()),
      this.titleDialog.open || this.titleDialog.showModal())
  }
  setPlayingMode(t) {
    ;((this.lastMode = t),
      this.hudEl.classList.remove('hud-hidden'),
      (this.finishSandboxBtn.hidden = t !== 'sandbox'),
      this.clearCallouts())
  }
  showPause() {
    this.pauseDialog.open || this.pauseDialog.showModal()
  }
  hidePause() {
    closeDialog(this.pauseDialog)
  }
  showGameOver(t, e) {
    ;(this.hudEl.classList.add('hud-hidden'), this.clearCallouts())
    const s = EF_TIERS[t.peakEfLevel] ?? EF_TIERS[0]
    let o = 'C',
      a = 'rank-c'
    ;(t.destructionPercent >= 62 || t.score >= 16e4
      ? ((o = 'S+'), (a = 'rank-s'))
      : t.destructionPercent >= 42 || t.score >= 95e3
        ? ((o = 'S'), (a = 'rank-s'))
        : t.destructionPercent >= 25 || t.score >= 5e4
          ? ((o = 'A'), (a = 'rank-a'))
          : (t.destructionPercent >= 12 || t.score >= 2e4) && ((o = 'B'), (a = 'rank-b')),
      (this.goRankEl.textContent = o),
      (this.goRankEl.className = `go-rank-stamp ${a}`),
      (this.goEfBadgeEl.textContent = `${s.code} · ${s.title.toUpperCase()}`),
      this.goEfBadgeEl.style.setProperty('--tier-color', s.color),
      (this.goBestEl.textContent = t.highScore.toLocaleString()),
      (this.goNewBestTag.hidden = !t.isNewHighScore),
      (this.goBuildingsEl.textContent = `${t.buildingsDestroyed} / ${t.totalBuildings}`),
      (this.goVehiclesEl.textContent = t.vehiclesTossed.toLocaleString()),
      (this.goTreesEl.textContent = t.treesUprooted.toLocaleString()),
      (this.goDestructionEl.textContent = `${t.destructionPercent.toFixed(1)}%`),
      (this.goComboEl.textContent = `x${t.peakCombo}`),
      (this.goModeSwitchBtn.textContent = e === 'blitz' ? 'Play Endless Sandbox' : 'Play 2:00 Blitz'),
      this.gameOverDialog.open || this.gameOverDialog.showModal(),
      cancelAnimationFrame(this.scoreCountAnimId))
    const h = t.score
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || h === 0) {
      this.goScoreEl.textContent = h.toLocaleString()
      return
    }
    const i = performance.now(),
      d = 1100,
      m = (c) => {
        const p = clamp((c - i) / d, 0, 1),
          u = 1 - Math.pow(1 - p, 3)
        ;((this.goScoreEl.textContent = Math.round(h * u).toLocaleString()),
          p < 1 && (this.scoreCountAnimId = requestAnimationFrame(m)))
      }
    this.scoreCountAnimId = requestAnimationFrame(m)
  }
  showBanner(t, e, s) {
    ;((this.bannerTitleEl.textContent = t),
      (this.bannerSubEl.textContent = e),
      this.bannerEl.style.setProperty('--banner-color', s),
      this.bannerEl.classList.add('visible'),
      window.clearTimeout(this.bannerTimeout),
      (this.bannerTimeout = window.setTimeout(() => {
        this.bannerEl.classList.remove('visible')
      }, 3100)))
  }
  spawnCallout(t, e, s = 'score') {
    const o = this.callouts[this.calloutCursor]
    ;((this.calloutCursor = (this.calloutCursor + 1) % this.callouts.length),
      (o.active = !0),
      (o.age = 0),
      (o.maxAge = s === 'big' ? 1.35 : 0.95),
      o.worldPos.copy(e),
      (o.el.textContent = t),
      (o.el.className = `floating-callout visible variant-${s}`))
  }
  clearCallouts() {
    for (const t of this.callouts) ((t.active = !1), (t.el.className = 'floating-callout'))
  }
  updateCallouts(t, e) {
    const s = window.innerWidth,
      o = window.innerHeight
    for (const a of this.callouts) {
      if (!a.active) continue
      if (((a.age += t), a.age >= a.maxAge)) {
        ;((a.active = !1), (a.el.className = 'floating-callout'))
        continue
      }
      if (((a.worldPos.y += t * 7.5), projectedPoint.copy(a.worldPos).project(e), projectedPoint.z > 1)) {
        a.el.style.opacity = '0'
        continue
      }
      const h = (projectedPoint.x * 0.5 + 0.5) * s,
        n = (-projectedPoint.y * 0.5 + 0.5) * o,
        i = a.age / a.maxAge,
        d = i < 0.15 ? i / 0.15 : Math.max(0, 1 - (i - 0.55) / 0.45),
        m = i < 0.16 ? 0.72 + (i / 0.16) * 0.38 : 1
      ;((a.el.style.transform = `translate3d(${h.toFixed(1)}px, ${n.toFixed(1)}px, 0) translate(-50%, -50%) scale(${m.toFixed(2)})`),
        (a.el.style.opacity = d.toFixed(2)))
    }
  }
  updateHUD(t, e, s) {
    if (s !== 'playing' && s !== 'paused') return
    const o = EF_TIERS[t.efLevel],
      a = EF_TIERS[t.efLevel + 1]
    if (
      ((this.efCodeEl.textContent = o.code),
      (this.efTitleEl.textContent = o.title),
      this.efBadgeEl.style.setProperty('--tier-color', o.color),
      a)
    ) {
      const h = a.massThreshold - o.massThreshold,
        n = clamp((t.mass - o.massThreshold) / Math.max(1, h), 0, 1)
      ;((this.efProgressFill.style.transform = `scaleX(${n.toFixed(3)})`),
        (this.efProgressFill.style.backgroundColor = o.color),
        (this.efNextLabel.textContent = `NEXT: ${a.code} (${Math.round(n * 100)}%)`))
    } else
      ((this.efProgressFill.style.transform = 'scaleX(1)'),
        (this.efProgressFill.style.backgroundColor = o.color),
        (this.efNextLabel.textContent = 'MAX FURY REACHED'))
    if (
      ((this.destructionPctEl.textContent = `${t.destructionPercent.toFixed(1)}%`),
      (this.scoreEl.textContent = t.score.toLocaleString()),
      (this.highScoreEl.textContent = t.highScore.toLocaleString()),
      (this.newRecordPill.hidden = !t.isNewHighScore),
      e === 'blitz')
    ) {
      const h = Math.max(0, Math.ceil(t.timeRemaining)),
        n = Math.floor(h / 60),
        i = h % 60
      ;((this.timerEl.textContent = `${String(n).padStart(2, '0')}:${String(i).padStart(2, '0')}`),
        this.timerEl.classList.toggle('urgent', h <= 15 && h > 0))
    } else {
      const h = Math.floor(t.elapsedTime),
        n = Math.floor(h / 60),
        i = h % 60
      ;((this.timerEl.textContent = `∞ ${String(n).padStart(2, '0')}:${String(i).padStart(2, '0')}`),
        this.timerEl.classList.remove('urgent'))
    }
    ;(t.combo > 1 && t.comboTimer > 0
      ? (this.comboPill.classList.add('active'),
        (this.comboValEl.textContent = `x${t.combo}`),
        (this.comboBarFill.style.transform = `scaleX(${clamp(t.comboTimer / 3.8, 0, 1).toFixed(3)})`))
      : this.comboPill.classList.remove('active'),
      (this.surgeFill.style.transform = `scaleX(${clamp(t.surgeEnergy / 100, 0, 1).toFixed(3)})`),
      (this.novaFill.style.transform = `scaleX(${clamp(t.novaCharge / 100, 0, 1).toFixed(3)})`),
      this.novaPrompt.classList.toggle('ready', t.novaCharge >= 100),
      (this.debrisCountEl.textContent = `${t.debrisCount} SWIRLING`))
  }
  updateRadar(t, e, s, o, a, h) {
    const n = this.radarCtx,
      i = this.radarCanvas.width,
      d = i * 0.5,
      m = (d - 8) / WORLD_HALF_SIZE
    ;(n.clearRect(0, 0, i, i),
      n.save(),
      n.beginPath(),
      n.arc(d, d, d - 2, 0, Math.PI * 2),
      n.clip(),
      (n.fillStyle = 'rgba(10, 18, 28, 0.78)'),
      n.fillRect(0, 0, i, i),
      (n.strokeStyle = 'rgba(56, 189, 248, 0.16)'),
      (n.lineWidth = 1),
      n.beginPath(),
      n.arc(d, d, d * 0.48, 0, Math.PI * 2),
      n.arc(d, d, d * 0.85, 0, Math.PI * 2),
      n.moveTo(d, 0),
      n.lineTo(d, i),
      n.moveTo(0, d),
      n.lineTo(i, d),
      n.stroke())
    for (let f = 0; f < t.length; f++) {
      const l = t[f],
        r = d + l.x * m,
        M = d + l.z * m,
        S = Math.max(2.2, l.width * m),
        y = Math.max(2.2, l.depth * m)
      ;(l.destroyed
        ? (n.fillStyle = 'rgba(100, 116, 139, 0.28)')
        : l.tier <= a
          ? (n.fillStyle = l.tier >= 4 ? '#f472b6' : l.tier === 3 ? '#fbbf24' : '#34d399')
          : (n.fillStyle = 'rgba(248, 113, 113, 0.42)'),
        n.fillRect(r - S * 0.5, M - y * 0.5, S, y))
    }
    const c = d + e * m,
      p = d + s * m
    ;((n.fillStyle = 'rgba(56, 189, 248, 0.24)'),
      n.beginPath(),
      n.arc(c, p, Math.max(4, o * m), 0, Math.PI * 2),
      n.fill(),
      (n.strokeStyle = '#38bdf8'),
      (n.lineWidth = 1.6),
      n.stroke())
    const u = -Math.sin(h),
      w = -Math.cos(h)
    ;((n.strokeStyle = 'rgba(224, 242, 254, 0.72)'),
      (n.lineWidth = 1.5),
      n.beginPath(),
      n.moveTo(c, p),
      n.lineTo(c + u * 14, p + w * 14),
      n.stroke(),
      (n.fillStyle = '#ffffff'),
      n.beginPath(),
      n.arc(c, p, 3, 0, Math.PI * 2),
      n.fill(),
      n.restore())
  }
}

export { GameUI }
