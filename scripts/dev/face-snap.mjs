/**
 * Photo walk for portraits in the club sweater: the same player's profile and his club's squad before and after a
 * trade, and the farm club's crest. Loads the saves written by src/engine/career/faceSnapSaves.harness.test.ts.
 *
 *   node scripts/dev/face-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile), off-screen, muted.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: face-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const meta = JSON.parse(readFileSync(join(userData, 'face.meta.json'), 'utf8'))
const errors = []

for (const when of ['before', 'after']) {
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
    cwd: userData, // so the repo's own mods/ folder is not picked up
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
  })
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  const bw = await app.browserWindow(win)
  const shot = async (name) => {
    await win.waitForTimeout(1500)
    const f = join(outDir, `${when}-${name}.png`)
    await win.screenshot({ path: f })
    console.log('shot', f)
  }
  const palette = async (text) => {
    await win.keyboard.press('Control+k')
    await win.waitForTimeout(400)
    await win.keyboard.type(text)
    await win.waitForTimeout(900)
    await win.keyboard.press('Enter')
    await win.waitForTimeout(1800)
  }
  try {
    await win.waitForSelector('.title-menu', { timeout: 90000 })
    await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr-row', { timeout: 20000 })
    await win.click(`.savemgr-row:has-text("face-${when}") button:has-text("Load")`)
    await win.waitForSelector('.sidebar-item', { timeout: 300000 })
    await win.waitForTimeout(3000)
    for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }
    await bw.evaluate((b) => { b.setContentSize(1600, 960) })
    await win.waitForTimeout(800)
    await palette(meta.player)
    await shot('profile')
    console.log(when, 'painted portraits on the page:', await win.locator('canvas[role=img]').count())
    if (when === 'before') {
      await palette(meta.other)
      await shot('teammate')
      await win.locator('.sidebar-item:has-text("Squad"), .sidebar-item:has-text("Team"), .sidebar-item:has-text("Roster")').first().click().catch(() => {})
      await shot('squad')
      await win.locator('.sidebar-item:has-text("Farm"), .sidebar-item:has-text("AHL"), .sidebar-item:has-text("Affiliate")').first().click({ timeout: 4000 }).catch(() => {})
      await shot('farm')
      console.log('sidebar:', (await win.locator('.sidebar-item').allInnerTexts()).join(' | '))
    }
  } finally {
    await app.close().catch(() => {})
  }
}
if (errors.length) console.log('errors:', [...new Set(errors)].slice(0, 10).join('\n'))
