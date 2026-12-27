/**
 * Load a save into the REAL app (isolated user data, off-screen, muted) and photograph the history screens:
 * seasons, the three record books, awards, a Hall plaque, club history, and the career page of named players.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> HOCKEY_OFFSCREEN=1 HOCKEY_MUTE=1 node scripts/dev/history-snap.mjs <outDir> <saveNameFragment> [player ids, comma separated]
 */
import { _electron } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [outDir, saveName = 'night', names = ''] = process.argv.slice(2)
if (!process.env.HOCKEY_USER_DATA) throw new Error('set HOCKEY_USER_DATA to a scratch folder')
mkdirSync(outDir, { recursive: true })
const errors = []
const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env } })
const win = await app.firstWindow()
try {
  await (await app.browserWindow(win)).evaluate((w) => { w.setSize(1760, 990) })
} catch { /* best effort */ }
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(`pageerror ${e.message}`))

async function snap(name) {
  await win.waitForTimeout(900)
  await win.screenshot({ path: join(outDir, `${name}.png`) })
  console.log('snap', name)
}
async function palette(text) {
  // The first press can land while the app is still settling: ask until the box is there.
  const box = win.locator('input[placeholder*="earch"]').last()
  for (let k = 0; k < 6; k++) {
    await win.keyboard.press('Control+k')
    await win.waitForTimeout(1500)
    if (await win.evaluate(() => document.activeElement?.tagName === 'INPUT')) break
  }
  await box.page().keyboard.type(text, { delay: 40 })
  await win.waitForTimeout(2500)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1500)
}
const tab = (label) => win.click(`button.tab:has-text("${label}")`, { timeout: 15000 })

try {
  await win.waitForSelector('.title-menu', { timeout: 120000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 30000 })
  await win.click(`.savemgr-row:has-text("${saveName}") button:has-text("Load")`)
  await win.waitForSelector('text=Continue', { timeout: 300000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await palette('History')
  await win.waitForSelector('[data-testid=season-detail]', { timeout: 60000 })
  await snap('seasons')
  await win.locator('tr:has-text("2028-29")').first().click()
  await snap('season-earlier')
  await tab('Records'); await snap('records-season')
  await win.click('[data-testid=records-career]'); await snap('records-career')
  await win.click('[data-testid=records-club]'); await snap('records-club')
  await tab('Awards'); await snap('awards')
  await tab('The Hall'); await snap('hall-top')
  const member = win.locator('[data-testid=hall-has-plaque]').first()
  if (await member.count()) { await member.click(); await win.locator('[data-testid=hall-plaque]').scrollIntoViewIfNeeded(); await snap('hall-plaque') }
  for (const name of names.split(',').filter(Boolean)) {
    await palette(name)
    await tab('History')
    await win.waitForSelector('[data-testid=career-record]', { timeout: 30000 })
    await snap(`player-${name.replace(/\W+/g, '-')}`)
    await win.locator('[data-testid=career-totals]').scrollIntoViewIfNeeded().catch(() => {})
    await snap(`player-${name.replace(/\W+/g, '-')}-totals`)
  }
} catch (e) {
  console.error('FAILED', e)
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'console-errors.txt'), errors.join('\n'))
  await app.close()
}
