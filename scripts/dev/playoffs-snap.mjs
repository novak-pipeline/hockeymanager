/**
 * Load a spring save into the REAL app (isolated user data, off-screen, muted)
 * and photograph the playoff screens (docs/PLAYOFFS.md): the Playoffs screen
 * (your series, the bracket, a series opened), the dashboard's next-game card,
 * the inbox (the series preview and a result), and the pre-game staff meeting
 * when one is waiting.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/playoffs-snap.mjs <outDir> <saveNameFragment> [prefix]
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = process.argv[2]
const saveName = process.argv[3] ?? 'playoffs'
const prefix = process.argv[4] ?? 'po'
mkdirSync(outDir, { recursive: true })
const errors = []
const facts = {}

const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
try {
  const bw = await app.browserWindow(win)
  await bw.evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

async function snap(name) {
  // The worker answers slowly on a loaded machine: wait out every "Loading…".
  for (let i = 0; i < 120; i++) {
    const busy = await win.evaluate(() => /Loading…|Loading\.\.\./.test(document.body.innerText))
    if (!busy) break
    await win.waitForTimeout(500)
  }
  await win.waitForTimeout(900)
  await win.screenshot({ path: join(outDir, `${prefix}-${name}.png`) })
  console.log('snap', name)
}
async function palette(text) {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(300)
  await win.keyboard.type(text)
  await win.waitForTimeout(700)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1500)
}

try {
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 15000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 240000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
  await snap('dashboard')
  facts.dashSeries = await win.evaluate(() => document.querySelector('[data-testid="dash-series"]')?.textContent ?? null)

  await palette('Playoffs')
  await win.waitForSelector('[data-testid="playoff-bracket"]', { timeout: 90000 })
  await snap('playoffs')
  facts.spotlight = await win.evaluate(() => document.querySelector('[data-testid="series-spotlight"]')?.innerText ?? null)
  const cards = win.locator('[data-testid="series-card"]')
  const n = await cards.count()
  facts.seriesCards = n
  if (n > 0) {
    await cards.nth(Math.min(1, n - 1)).click()
    await win.waitForSelector('[data-testid="series-story"]', { timeout: 5000 }).catch(() => {})
    await win.evaluate(() => document.querySelector('[data-testid="series-story"]')?.scrollIntoView({ block: 'center' }))
    await snap('series-opened')
    facts.opened = await win.evaluate(() => document.querySelector('[data-testid="series-story"]')?.innerText ?? null)
  }
  const meeting = win.locator('[data-testid="playoff-meeting"]')
  if (await meeting.count()) {
    await meeting.click()
    await win.waitForTimeout(1500)
    await snap('staff-meeting')
    facts.meeting = await win.evaluate(() => document.querySelector('main, section')?.innerText.slice(0, 1500) ?? null)
  }

  await palette('Inbox')
  await win.waitForTimeout(800)
  await snap('inbox')
  const preview = win.locator('text=/Series preview:/').first()
  if (await preview.count()) {
    await preview.click()
    await win.waitForTimeout(800)
    await snap('inbox-preview')
  }
  const game = win.locator('text=/^Game \\d: /').first()
  if (await game.count()) {
    await game.click()
    await win.waitForTimeout(800)
    await snap('inbox-result')
  }
} catch (e) {
  errors.push(String(e))
  await win.screenshot({ path: join(outDir, `${prefix}-error.png`) }).catch(() => {})
} finally {
  writeFileSync(join(outDir, `${prefix}-facts.json`), JSON.stringify({ facts, errors }, null, 2))
  await app.close()
}
