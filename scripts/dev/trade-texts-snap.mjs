/**
 * Trade-texts snapshot: starts a fresh career in the BUILT app and photographs
 * the 2026-12 trade surfaces: "Ask about him" (a rival GM's text thread),
 * "Shop him around" (the assistant GM's report), and the builder's pick chips.
 *
 *   npx electron-vite build
 *   node scripts/dev/trade-texts-snap.mjs --out=<dir>
 *
 * SAFETY (same as trade-desk-snap.mjs): HOCKEY_USER_DATA=<out>/userdata, never
 * --user-data-dir; the window is parked off-screen (HOCKEY_OFFSCREEN=1) and
 * muted; the real saves folder is SHA1-fingerprinted before launch and
 * verified unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'trade-texts'))
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1' },
})
let code = 0
let n = 0
const snap = async (win, slug) => {
  const file = join(OUT, `${String(++n).padStart(2, '0')}-${slug}.png`)
  await win.screenshot({ path: file })
  console.log(`  shot ${file}`)
}
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("New career")')
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  try {
    await win.click('.setup-seed-toggle', { timeout: 4000 })
    await win.fill('.setup-seed-row input', process.env.UI_SNAP_SEED ?? '424242', { timeout: 4000 })
  } catch { console.log('  seed not pinned') }
  await win.click('text=Build the world')
  await win.waitForSelector('.club-card', { timeout: 60000 })
  await win.click('.club-card >> nth=0')
  await win.click('.brief-cta')
  await win.waitForSelector('text=Continue', { timeout: 300000 })
  await win.waitForTimeout(1500)

  // The trade office, on the builder.
  await win.click('text="Transfers"', { timeout: 8000 })
  await win.waitForTimeout(600)
  await win.click('button:has-text("Build a Trade")', { timeout: 6000 })
  await win.waitForTimeout(800)
  await snap(win, 'builder')

  // A rival's player: right-click, "Ask about him".
  const links = win.locator('.player-link')
  const count = await links.count()
  console.log(`  ${count} player links on the builder`)
  let asked = false
  for (let i = count - 1; i >= 0 && !asked; i -= 3) {
    await links.nth(i).click({ button: 'right', timeout: 3000 }).catch(() => {})
    await win.waitForTimeout(250)
    const item = win.locator('.pa-floating [role="menuitem"]:has-text("Ask about him")')
    if (await item.count()) {
      await snap(win, 'menu-ask')
      await item.first().click({ timeout: 3000 })
      await win.waitForSelector('[data-testid="phone-texts"]', { timeout: 8000 })
      await win.waitForTimeout(1600)
      await snap(win, 'texts-ask')
      asked = true
    } else {
      await win.keyboard.press('Escape')
    }
  }
  if (!asked) console.log('  could not reach "Ask about him"')

  // One of ours: right-click, "Shop him around".
  let shopped = false
  for (let i = 0; i < count && !shopped; i += 2) {
    await links.nth(i).click({ button: 'right', timeout: 3000 }).catch(() => {})
    await win.waitForTimeout(250)
    const item = win.locator('.pa-floating [role="menuitem"]:has-text("Shop him around")')
    if (await item.count()) {
      await snap(win, 'menu-shop')
      await item.first().click({ timeout: 3000 })
      await win.waitForSelector('[data-testid="phone-texts"]', { timeout: 8000 })
      await win.waitForTimeout(1600)
      await snap(win, 'texts-shop')
      shopped = true
    } else {
      await win.keyboard.press('Escape')
    }
  }
  if (!shopped) console.log('  could not reach "Shop him around"')
} catch (e) {
  console.error('FAILED', e?.message?.split('\n')[0])
  code = 1
} finally {
  await app.close().catch(() => {})
  const after = fingerprint()
  const same = JSON.stringify(before) === JSON.stringify(after)
  console.log(same ? '  real saves untouched' : '  REAL SAVES CHANGED')
  if (!same) code = 3
}
process.exit(code)
