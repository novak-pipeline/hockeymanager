/**
 * A former player on the GM's staff: the Staff page, his own page (scout and coach) and his player page, photographed in
 * the built app on a prepared save.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> node scripts/dev/retiree-staff-snap.mjs <outDir> "<name>" ["<name>" ...]
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [out, ...names] = process.argv.slice(2)
if (!process.env.HOCKEY_USER_DATA || !out || names.length === 0) throw new Error('needs HOCKEY_USER_DATA, an out dir and a name')
mkdirSync(out, { recursive: true })
const app = await _electron.launch({ args: [root, '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
win.on('pageerror', (e) => console.log('page error', String(e)))
win.setDefaultTimeout(30000)
const shot = async (n) => { await win.waitForTimeout(900); await win.screenshot({ path: join(out, `${n}.png`) }) }
try {
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.click('.title-item:has-text("Load career")', { timeout: 90000 })
  await win.locator('.savemgr-row button:has-text("Load")').first().click()
  await win.waitForSelector('.sidebar-item', { timeout: 240000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) await win.keyboard.press('Escape')
  for (const [i, name] of names.entries()) {
    await win.locator('.sidebar-item:has-text("Staff")').first().click()
    await win.waitForTimeout(1500)
    if (i === 0) await shot('0-staff')
    await win.locator('.player-link', { hasText: name }).first().click()
    await win.waitForTimeout(1500)
    await shot(`${i + 1}-page`)
    const notes = win.locator('.tab', { hasText: 'Notes' }).first()
    if (await notes.count()) { await notes.click(); await shot(`${i + 1}-notes`) }
    const days = win.locator('[data-testid="staff-playing-days"]')
    console.log(name, 'playing days shown', await days.count())
    await days.first().scrollIntoViewIfNeeded()
    await shot(`${i + 1}-days`)
    await days.locator('.player-link').first().click()
    await shot(`${i + 1}-player`)
  }
} catch (e) { console.log('stopped', String(e).slice(0, 400)); await win.screenshot({ path: join(out, 'x.png') }).catch(() => {}) }
await app.close()
