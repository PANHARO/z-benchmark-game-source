import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
let errors = []
page.on('pageerror', (e) => {
  console.log('ERROR', e)
  errors.push(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.log(m.text())
    errors.push(m.text())
  }
})
const name = process.argv[2] || 'play'
const snapshot = async (label) => page.screenshot({ path: 'qa/' + name + label + '.png' })
const read = () =>
  page.evaluate(() =>
    ['score', 'time', 'tier', 'progress', 'best'].map((i) => document.getElementById(i).innerText),
  )
try {
  await page.goto(process.env.BASE_URL || pathToFileURL('Twister Rush.html').href)
  await page.waitForTimeout(1200)
  assert.equal((await read())[1], '2:00')
  await page.locator('#audio').click()
  await page.locator('#audio').click()
  await page.keyboard.down('w')
  await page.waitForTimeout(670)
  await page.keyboard.press('Space')
  await page.waitForTimeout(445)
  await snapshot('hit')
  await page.waitForTimeout(1400)
  await page.keyboard.up('w')
  await page.locator('#pause').click()
  await snapshot('paused')
  const a = await read()
  console.log(a)
  await page.waitForTimeout(1200)
  assert.equal((await read())[1], a[1])
  await page.locator('#play').click()
  await page.evaluate(() => {
    window.framesSeen = 0
    window.t = performance.now()
    function sample() {
      window.framesSeen++
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  for (let i = 0; i < 32; i++) {
    const key = [
      'd',
      's',
      'a',
      'a',
      'w',
      'w',
      'd',
      'd',
      'd',
      's',
      's',
      's',
      'a',
      'a',
      'a',
      'w',
      'w',
      'd',
      'w',
      'a',
      's',
      's',
      'd',
      'd',
      'd',
      'w',
      'a',
      'w',
      'a',
      'a',
      's',
      'd',
    ][i]
    await page.keyboard.down(key)
    if (i % 2 === 1) await page.keyboard.press('Space')
    await page.waitForTimeout(3900)
    await page.keyboard.up(key)
    const status = await read()
    console.log(
      i,
      status,
      'fps',
      await page.evaluate(() => Math.round((1000 * window.framesSeen) / (performance.now() - window.t))),
    )
    if ([0, 2, 5, 9, 15, 25].includes(i)) await snapshot(i)
    if (status[1] === '0:00') break
  }
  await page.waitForSelector('#overlay.over', { timeout: 6000 })
  await page.waitForTimeout(660)
  await snapshot('end')
  const best = (await read())[4]
  assert.notEqual(best, '0')
  await page.getByText('PLAY AGAIN').click()
  const reset = await read()
  console.log('Restart', reset)
  assert.equal(reset[0], '0')
  assert.equal(reset[1], '2:00')
  assert.equal(reset[4], best)
  await page.reload()
  await page.waitForTimeout(850)
  assert.equal((await read())[4], best)
  assert.equal(errors.length, 0)
  console.log('High score persisted after reload. Passed.')
} finally {
  await browser.close()
}
