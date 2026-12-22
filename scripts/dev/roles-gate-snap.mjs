/**
 * ROLES STOP (work queue T): photograph the preseason squad-roles stop in the
 * BUILT app on a fresh fictional career that opens at the preseason: Continue
 * presses until the button reads "Continue to set squad roles", the press that
 * walks onto Roster Planner > Roles, and the question Continue asks in the room.
 *
 *   npx electron-vite build
 *   node scripts/dev/roles-gate-snap.mjs --out=<dir>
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
const OUT = arg('out', join(root, '.cache', 'roles-gate-snap'))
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

  const label = async () => (await win.locator('.btn-hero .btn-hero-label').first().innerText().catch(() => '')).trim()
  // Press on through the boardroom until the roles stop names itself.
  let reached = false
  const SEL = [
    'button:has-text("Let the coach name him")', 'button[aria-label="Play the game"]',
    'button[aria-label="Continue to the next day"]', 'button:has-text("Break camp")',
    'button:has-text("To opening night")', 'button:has-text("opening night")', 'button:has-text("set the roster")',
    'button:has-text("Send the AGM")', 'button:has-text("Advance to Day")', '.btn-hero',
  ]
  for (let i = 0; i < 80 && !reached; i++) {
    if (/set squad roles/i.test(await label())) { reached = true; break }
    for (const sel of SEL) {
      const loc = win.locator(sel)
      if (await loc.count() && await loc.last().isEnabled().catch(() => false)) { await loc.last().click({ timeout: 3000 }).catch(() => {}); break }
    }
    await win.waitForTimeout(1500)
    console.log(i, await label())
  }
  console.log('label', await label())
  await snap(win, '01-continue-label')
  if (!reached) throw new Error('roles stop not reached')
  await win.click('.btn-hero')
  await win.waitForSelector('text=Squad Roles', { timeout: 15000 })
  await win.waitForTimeout(2000)
  await snap(win, '02-roles-tab')
  // Press Continue in the room: with roles still empty, it asks first.
  await win.click('.btn-hero')
  await win.waitForSelector("button:has-text(\"Use the staff's suggestions\")", { timeout: 15000 })
  await win.waitForTimeout(600)
  await snap(win, '03-continue-asks')
  await win.click("button:has-text(\"Use the staff's suggestions\")")
  await win.waitForTimeout(6000)
  console.log('after', await label())
  await snap(win, '04-after')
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
