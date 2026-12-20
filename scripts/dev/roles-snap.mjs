/**
 * ROLES (docs/ROLES.md): photograph the role & duty lever in the BUILT app on
 * a fresh fictional career: the Tactics board with role chips and the line
 * chemistry "why", the token's role menu, the profile's Role & Duty card, and
 * the board after a role change.
 *
 *   npx electron-vite build
 *   node scripts/dev/roles-snap.mjs --out=<dir>
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, never --user-data-dir; off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1); the real saves
 * folder is fingerprinted before launch and checked unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'roles-snap'))
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
const errors = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
const snap = async (win, name) => { const f = join(OUT, `${name}.png`); await win.screenshot({ path: f }); console.log('shot', f) }
const nav = async (win, label) => { await win.click(`.sidebar-item:has-text("${label}")`); await win.waitForTimeout(2500) }
try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("New career")')
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  try {
    await win.click('.setup-seed-toggle', { timeout: 4000 })
    await win.fill('.setup-seed-row input', '424242', { timeout: 4000 })
  } catch { console.log('seed not pinned') }
  await win.click('.nc-cta')
  await win.waitForSelector('.club-card', { timeout: 300000 })
  await win.click('.club-card >> nth=0')
  await win.waitForTimeout(500)
  if (await win.locator('.brief-cta').count() === 0) {
    const take = win.locator('.nc-take, button:has-text("Take the job"), button:has-text("Interview")')
    if (await take.count()) await take.first().click().catch(() => {})
  }
  await win.waitForSelector('.brief-cta', { timeout: 15000 })
  await win.click('.brief-cta')
  await win.waitForSelector('.btn-hero', { timeout: 300000 })
  await win.waitForTimeout(2500)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await nav(win, 'Tactics')
  await snap(win, '01-tactics-board')
  // The first forward token's role chip opens the menu.
  const chip = win.locator('.rink-token button.chip').first()
  await chip.click()
  await win.waitForSelector('text=Set role & duty', { timeout: 10000 })
  await win.waitForTimeout(1200)
  await snap(win, '02-tactics-role-menu')
  // Pick the last role in the list (usually the biggest change) and record what he said.
  const opts = win.locator('.rink-token div[style*="z-index: 70"] .stack button')
  const n = await opts.count()
  if (n > 1) { await opts.nth(n - 1).click(); await win.waitForTimeout(2500) }
  await snap(win, '03-tactics-after-change')
  await win.keyboard.press('Escape')
  await win.mouse.click(5, 5)
  await win.waitForTimeout(500)
  // Right-click opens the same menu (D token: the third pair-row token).
  const tokens = win.locator('.rink-token')
  const tc = await tokens.count()
  if (tc > 13) { await tokens.nth(13).click({ button: 'right' }); await win.waitForTimeout(1500); await snap(win, '04-tactics-rightclick-d'); await win.mouse.click(5, 5) }

  // Profile: open the first forward through his name link.
  await win.locator('.rink-token a, .rink-token .player-link').first().click().catch(() => {})
  await win.waitForTimeout(3000)
  await snap(win, '05-profile')
  const card = win.locator('text=Role & Duty').first()
  if (await card.count()) { await card.scrollIntoViewIfNeeded(); await win.waitForTimeout(600); await snap(win, '06-profile-role-card') }
} catch (e) {
  code = 1
  console.error('FAILED', String(e).slice(0, 500))
  try { const w = await app.firstWindow(); await w.screenshot({ path: join(OUT, 'failed.png') }) } catch { /* */ }
} finally {
  writeFileSync(join(OUT, 'console-errors.txt'), errors.join('\n'))
  console.log('console errors', errors.length)
  await app.close().catch(() => {})
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  process.exit(code)
}
