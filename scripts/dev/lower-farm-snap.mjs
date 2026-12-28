/**
 * The second affiliate on the Farm tab and in the right-click menu, photographed in the built app on a prepared save.
 *
 *   HOCKEY_USER_DATA=<dir with saves/> node scripts/dev/lower-farm-snap.mjs <outDir>
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), out = process.argv[2]
if (!process.env.HOCKEY_USER_DATA || !out) throw new Error('needs HOCKEY_USER_DATA and an out dir')
mkdirSync(out, { recursive: true })
const app = await _electron.launch({ args: [root, '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
const win = await app.firstWindow()
win.on('pageerror', (e) => console.log('page error', String(e)))
win.setDefaultTimeout(20000)
const shot = async (n) => { await win.waitForTimeout(900); await win.screenshot({ path: join(out, `${n}.png`) }) }
try {
  await win.setViewportSize({ width: 1366, height: 768 })
  await win.click('.title-item:has-text("Load career")', { timeout: 60000 })
  await win.locator('.savemgr-row button:has-text("Load")').first().click()
  await win.waitForSelector('.sidebar-item', { timeout: 200000 })
  await win.waitForTimeout(3000)
  for (let k = 0; k < 3; k++) await win.keyboard.press('Escape')
  await shot('0-landing')
  await win.locator('.sidebar-item:has-text("Roster")').first().click()
  await win.locator('.tab', { hasText: 'Farm' }).first().click()
  await win.waitForSelector('[data-testid="lower-farm"]')
  await shot('1-farm')
  const send = win.locator('button:has-text("Send ↓"):not([disabled])')
  console.log('can be sent', await send.count())
  await win.locator('tbody tr').nth(3).click({ button: 'right' })
  await shot('2-menu')
  await win.keyboard.press('Escape')
  if (await send.count()) { await send.last().scrollIntoViewIfNeeded(); await shot('3-row'); await send.last().click(); await shot('4-sent'); await win.locator('[data-testid="lower-farm"]').scrollIntoViewIfNeeded(); await shot('5-there') }
} catch (e) { console.log('stopped', String(e).slice(0, 400)); await win.screenshot({ path: join(out, 'x.png') }).catch(() => {}) }
await app.close()
