/**
 * WHERE THEY PLAY NEXT (work queue 11f): photograph the summer choices in the
 * BUILT app from the mail to the page, and give one kid the GM's view.
 *
 *   PS_OUT=<dir> vitest run src/engine/audit/prospectSummerSave.harness.test.ts
 *   node scripts/dev/prospect-summer-snap.mjs <dir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: prospect-summer-snap.mjs <userDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => { console.error('page error', String(e)); code = 1 })
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('.sidebar-item', { timeout: 180000 })
  await win.waitForTimeout(2500)
  await win.keyboard.press('Escape').catch(() => {})
  await win.locator('.sidebar-item', { hasText: 'Inbox' }).first().click({ timeout: 10000 })
  await win.waitForTimeout(1000)
  await win.locator('text=/deciding where to play/').first().click({ timeout: 10000 })
  await win.waitForTimeout(700)
  await win.screenshot({ path: join(outDir, '1-mail.png') })
  await win.locator('button', { hasText: 'See the offers' }).first().click({ timeout: 10000 })
  await win.waitForSelector('[data-testid="prospect-choices"]', { timeout: 15000 })
  await win.locator('[data-testid="prospect-choices"] button.btn').nth(1).click()
  await win.waitForTimeout(1200)
  await win.screenshot({ path: join(outDir, '2-choices.png') })
} catch (e) {
  console.error('failed', String(e).slice(0, 500))
  code = 1
} finally {
  await app.close().catch(() => {})
}
process.exit(code)
