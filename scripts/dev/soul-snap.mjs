/**
 * Photo walk for the hockey soul leftovers (docs/HOCKEY-SOUL.md), in the built app at 1366x768: the outdoor chip on
 * Home, Schedule and Calendar, the match-day card, the goalie's word on Tactics and his profile, the marks on a
 * profile, and the outdoor game itself in 3D.
 *
 *   node scripts/dev/soul-snap.mjs <userDataDir> <outDir> [lang]
 *
 * <userDataDir> comes from src/engine/career/soulSnapSave.harness.test.ts. SAFETY: HOCKEY_USER_DATA is that folder
 * (never the real profile), off-screen, muted.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir, lang = 'en'] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: soul-snap.mjs <userDataDir> <outDir> [lang]')
mkdirSync(outDir, { recursive: true })
const meta = JSON.parse(readFileSync(join(userData, 'soul-snap.meta.json'), 'utf8'))
const errors = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)
const snap = async (name, wait = 900) => {
  await win.waitForTimeout(wait)
  // a ringing phone sits over the corner of every shot
  const no = win.locator('button:has-text("Decline"), button:has-text("Ablehnen")')
  if (await no.count()) { await no.first().evaluate((b) => b.click()).catch(() => {}); await win.waitForTimeout(700) }
  await win.screenshot({ path: join(outDir, `${lang}-${name}.png`) })
  console.log('shot', join(outDir, `${lang}-${name}.png`))
}
const palette = async (text) => {
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(400)
  await win.keyboard.type(text)
  await win.waitForTimeout(900)
  await win.keyboard.press('Enter')
  await win.waitForTimeout(1500)
}
const step = async (name, f) => {
  try { await f() } catch (e) {
    console.log(`  ${name} failed: ${String(e.message ?? e).split('\n')[0]}`)
    await snap(`failed-${name}`).catch(() => {})
  }
}
const read = (id) => win.locator(`[data-testid="${id}"]`).allInnerTexts()

try {
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate((l) => { localStorage.setItem('hockeyMatchRenderer', '3d'); localStorage.setItem('hm.language', l) }, lang)
  await win.reload() // the language is read once, at start
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await bw.evaluate((b) => { b.setContentSize(1366, 768) })
  await win.locator('.title-item').filter({ hasText: /Load career|laden/i }).first().click()
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.locator('.savemgr-row:has-text("soul-snap") button').first().click()
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(4000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await step('home', async () => { await snap('01-home'); console.log('  chips', await read('outdoor-chip')) })
  await step('schedule', async () => {
    await palette('Schedule')
    const chip = win.locator('[data-testid="outdoor-chip"]').first()
    if (await chip.count()) await chip.scrollIntoViewIfNeeded()
    await snap('02-schedule')
  })
  await step('calendar', async () => { await win.locator('.sidebar-item').first().click(); await win.waitForTimeout(1200); await win.locator('button:has-text("Full calendar"), button:has-text("Kalender")').first().click({ timeout: 8000 }); await win.waitForTimeout(1200); await win.locator('.cal-month + button').click({ timeout: 8000 }); await snap('03-calendar', 1500) })
  await step('tactics', async () => {
    await palette('Tactics')
    await win.locator('[data-testid="goalie-minds"]').scrollIntoViewIfNeeded()
    await snap('04-tactics')
    console.log('  goalies', await read('goalie-minds'))
  })
  await step('goalie', async () => { await palette(meta.goalies[0]); await win.waitForSelector('[data-testid="goalie-mind"]', { timeout: 15000 }); await snap('05-goalie') })
  for (const [i, who] of (meta.felt ?? []).entries()) {
    await step(`felt-${i}`, async () => { await palette(who); await win.waitForSelector('[data-testid="goalie-mind"]', { timeout: 15000 }); await snap(`05-goalie-felt-${i}`); console.log('  mind', await read('goalie-mind')) })
  }
  await step('marked', async () => {
    await palette(meta.marked[0])
    await win.locator('[data-testid="player-marks"]').scrollIntoViewIfNeeded()
    await snap('06-marks')
    console.log('  marks', await read('player-marks'))
  })
  await step('match', async () => {
    await win.locator('.sidebar-item').first().click()
    await win.waitForTimeout(1500)
    await win.locator('button:has-text("Watch")').first().click({ timeout: 15000 })
    await win.waitForSelector('.match-canvas canvas', { timeout: 240000 })
    await snap('07-match-open', 4000)
    for (let i = 0; i < 8; i++) {
      if (await win.locator('text=DROP THE PUCK').count()) break
      const skip = win.locator('button.bc-skip').first()
      if (await skip.count()) await skip.click({ timeout: 2000 }).catch(() => {})
      else await win.keyboard.press('Space').catch(() => {})
      await win.waitForTimeout(1500)
    }
    const full = win.locator('text=Full Game').first()
    if (await full.count()) await full.click({ timeout: 5000 }).catch(() => {})
    await snap('08-match-live', 25000)
    await snap('09-match-later', 12000)
    await snap('10-match-later', 15000)
  })
} finally {
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 8)) console.log(`  ! ${e.slice(0, 300)}`)
  await app.close()
}
