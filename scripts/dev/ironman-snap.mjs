/**
 * IRONMAN (work queue 14), driven in the BUILT app: sign with the box ticked, check the one save file, play a day,
 * close the window at once and check the last change was written, open it again, then leave Ironman.
 *
 *   node scripts/dev/ironman-snap.mjs <emptyUserDataDir> <outDir>     (about a minute; rerun = second half only)
 *
 * SAFETY: HOCKEY_USER_DATA=<dir>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: ironman-snap.mjs <emptyUserDataDir> <outDir>')
mkdirSync(outDir, { recursive: true })
const saves = join(userData, 'saves')
const files = () => (existsSync(saves) ? readdirSync(saves).filter((f) => !f.endsWith('.tmp')).sort() : [])
const read = (f) => JSON.parse(gunzipSync(readFileSync(join(saves, f))).toString('utf8'))
const say = (...a) => console.log('IM', ...a)
const open = async () => {
  const app = await _electron.launch({
    args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
    env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
  })
  const win = await app.firstWindow()
  win.on('pageerror', (e) => say('page error', String(e)))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(1366, 768) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  return { app, win }
}
let code = 0
let live = null
try {
  let app, win
  if (!files().some((f) => f.startsWith('ironman'))) {
  live = await open(); ({ app, win } = live)
  await win.click('.title-item:has-text("New career")')
  await win.click('.nc-cta')
  await win.waitForSelector('.brief-cta, .nc-cta', { timeout: 180000 })
  if (!(await win.locator('[data-testid="ironman"]').count())) await win.locator('.nc-cta').last().click({ timeout: 120000 })
  await win.waitForSelector('[data-testid="ironman"]', { timeout: 60000 })
  await win.click('[data-testid="ironman"]')
  await win.waitForTimeout(400)
  await win.screenshot({ path: join(outDir, '1-sign.png') })
  await win.click('.nc-sign')
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  for (let i = 0; i < 60 && !files().some((f) => /^ironman-.*\.json$/.test(f)); i++) await win.waitForTimeout(500)
  await win.waitForTimeout(3000)
  say('after signing', files())
  await win.keyboard.press('Escape')
  await win.locator('.topnav-saves').click({ timeout: 10000 })
  await win.waitForSelector('[data-testid="ironman-note"]')
  await win.waitForTimeout(800)
  await win.screenshot({ path: join(outDir, '2-saves.png') })
  await win.keyboard.press('Escape')
  const one = files().find((f) => /^ironman-.*\.json$/.test(f))
  const before = read(one)
  // a change, then the window is closed straight away
  await win.locator('.sidebar-item', { hasText: 'Inbox' }).first().click()
  await win.waitForTimeout(600)
  await win.locator('button', { hasText: 'Sim day' }).first().click({ timeout: 10000 })
  await win.waitForTimeout(1500)
  const gone = app.waitForEvent('close', { timeout: 40000 })
  await win.evaluate(() => { window.close() }).catch(() => {})
  await gone
  live = null
  const after = read(one)
  say('saved', before.savedAt, before.gameDateISO, before.phase, '->', after.savedAt, after.gameDateISO, after.phase, files())
  if (before.savedAt === after.savedAt) { say('FAILED: closing did not save'); code = 1 }

  } // a second run on the same folder starts here
  live = await open(); ({ app, win } = live)
  await win.waitForTimeout(1500)
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row')
  await win.screenshot({ path: join(outDir, '3-load.png') })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('.sidebar-item', { timeout: 180000 })
  await win.waitForTimeout(4000)
  await win.keyboard.press('Escape')
  await win.locator('.topnav-saves').click({ timeout: 10000 })
  await win.click('[data-testid="ironman-note"] button')
  await win.waitForTimeout(600)
  await win.screenshot({ path: join(outDir, '4-leave.png') })
  await win.locator('.choice-backdrop button', { hasText: 'Leave Ironman' }).click({ timeout: 10000 })
  for (let i = 0; i < 40 && files().some((f) => f.startsWith('ironman')); i++) await win.waitForTimeout(500)
  await win.waitForTimeout(1500)
  say('after leaving', files())
  if (files().some((f) => f.startsWith('ironman')) || files().length < 1) { say('FAILED: leaving'); code = 1 }
} catch (e) {
  console.error('failed', String(e).slice(0, 600)); code = 1
  try { await live?.win.screenshot({ path: join(outDir, 'failed.png') }) } catch { /* */ }
} finally {
  // exit, not close: the driver trips over the window's own "save first" step
  await live?.app.evaluate(({ app: a }) => a.exit(0)).catch(() => {})
}
process.exit(code)
