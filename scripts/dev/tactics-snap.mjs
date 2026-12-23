/**
 * TACTICS: photograph the Tactics screen in the BUILT app, once per system, to read the "built for it" bar.
 *
 *   node scripts/dev/tactics-snap.mjs --save=<save copy> --out=<dir> [--size=1366x768]
 *
 * SAFETY: a fresh HOCKEY_USER_DATA under <out>, off-screen, muted; the real saves are never opened.
 */
import { _electron } from 'playwright-core'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'tactics-snap'))
const SAVE = arg('save', '')
const [W, H] = arg('size', '1366x768').split('x').map(Number)
if (!existsSync(SAVE)) { console.error('--save=<a COPY of a save> is required'); process.exit(2) }
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
try {
  const win = await app.firstWindow()
  win.on('pageerror', (e) => { console.error('page error', String(e)); code = 1 })
  await app.evaluate(({ BrowserWindow }, s) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(s.W, s.H) } }, { W, H })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('text=Continue', { timeout: 180000 })
  await win.waitForTimeout(1500)
  await win.keyboard.press('Escape').catch(() => {})
  await win.locator('nav.sidebar button.sidebar-item', { hasText: 'Tactics' }).first().click({ timeout: 8000 })
  await win.waitForTimeout(1500)
  await win.screenshot({ path: join(OUT, `tactics-${H}.png`) })
  const text = await win.locator('main, .content, #root').first().innerText()
  console.log(text.split('\n').filter((l) => /built|suits|fits|lineup/i.test(l)).slice(0, 12).join('\n'))
} catch (e) {
  console.error('failed', e)
  code = 1
} finally {
  await app.close().catch(() => {})
}
process.exit(code)
