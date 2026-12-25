import { chromium } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const errors = []
async function pageFor(w, h, mobile) {
  const page = await browser.newPage({
    viewport: { width: w, height: h },
    hasTouch: mobile,
    isMobile: mobile,
    offline: true,
  })
  page.on('pageerror', (e) => {
    errors.push(e)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  await page.goto(pathToFileURL('Twister Rush.html').href)
  await page.waitForTimeout(950)
  return page
}
try {
  const page = await pageFor(390, 844, true)
  await page.screenshot({ path: 'qa/touch.png' })
  const text = (id) => page.locator('#' + id).textContent()
  await page.locator('#pause').tap()
  await page.locator('#mode').tap()
  assert.equal(await text('time'), 'FREE PLAY')
  const cdp = await page.context().newCDPSession(page)
  const fire = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await fire('touchStart', 163, 488)
  await fire('touchMove', 111, 410)
  await page.waitForTimeout(1600)
  await fire('touchEnd')
  await page.locator('#burst').tap()
  await page.waitForTimeout(355)
  assert.notEqual(await text('score'), '0')
  assert.equal(await text('best'), '0')
  assert.notEqual(await text('seconds'), '')
  await page.screenshot({ path: 'qa/touchActive.png' })
  await page.locator('#pause').tap()
  await page.locator('#reset').tap()
  assert.equal(await text('score'), '0')
  assert.equal(await text('time'), 'FREE PLAY')
  await page.locator('#pause').tap()
  await page.locator('#mode').tap()
  assert.equal(await text('time'), '2:00')
  await page.locator('#audio').tap()
  await page.reload()
  await page.waitForTimeout(550)
  assert.equal(await page.locator('#audio').getAttribute('aria-label'), 'Enable sound')
  await page.close()
  console.log('Touch controls, free play, score isolation, reset, sound preference passed')
  const wide = await pageFor(1440, 900, false)
  await wide.keyboard.press('Space')
  await wide.waitForTimeout(1500)
  // Advance the countdown once to inspect the cinematic layout at multiple sizes.
  await wide.evaluate(() => {
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => raf((t) => cb(t + 121000))
  })
  await wide.waitForSelector('#overlay.over', { timeout: 6000 })
  await wide.waitForTimeout(710)
  await wide.screenshot({ path: 'qa/overwide.png' })
  await wide.setViewportSize({ width: 375, height: 740 })
  await wide.waitForTimeout(515)
  await wide.screenshot({ path: 'qa/overmobile.png' })
  await wide.locator('#mode').click()
  assert.equal(await wide.locator('#time').textContent(), 'FREE PLAY')
  await wide.keyboard.press('Escape')
  await wide.locator('#mode').click()
  assert.equal(await wide.locator('#time').textContent(), '2:00')
  assert.equal(errors.length, 0)
  console.log('Game over, size change, and continuing in free play passed')
} finally {
  await browser.close()
}
