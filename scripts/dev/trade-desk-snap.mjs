/**
 * Trade-desk snapshot: loads a COPY of a save in the BUILT app, opens
 * Trades → Build a Trade with a partner, puts a package on the desk and
 * screenshots the asset lists (stars on both sides) and the deal panel.
 *
 *   node scripts/dev/trade-desk-snap.mjs --save=<save copy> --out=<dir> \
 *     --partner=Buffalo --give="Declan Carlile,Connor Clifton" --give-pick="2028 2nd" \
 *     --get="Olen Zellweger"
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata (never --user-data-dir), the window is
 * parked off-screen (HOCKEY_OFFSCREEN=1) and muted, and the real saves folder is
 * SHA1-fingerprinted before launch and verified unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'trade-desk'))
const SAVE = arg('save', '')
const PARTNER = arg('partner', 'Buffalo')
const GIVE = arg('give', '').split(',').filter(Boolean)
const GIVE_PICK = arg('give-pick', '')
const GET = arg('get', '').split(',').filter(Boolean)
/** Salary kept, by row: --keep="30%,None" sets the first man's share, then the second's. */
const KEEP = arg('keep', '').split(',').filter(Boolean)
if (!SAVE || !existsSync(SAVE)) { console.error('✖ --save=<a COPY of a save> is required'); process.exit(2) }
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('✖ no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, 'userdata')
rmSync(userData, { recursive: true, force: true })
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1' },
})
let code = 0
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1600, 1300) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('text=Continue', { timeout: 180000 })
  await win.waitForTimeout(1500)
  // Dismiss anything modal, then go to the trade centre.
  await win.keyboard.press('Escape').catch(() => {})
  await win.locator('nav.sidebar button.sidebar-item', { hasText: 'Transfers' }).first().click({ timeout: 5000 })
  await win.waitForTimeout(1200)
  await win.locator('button.tab', { hasText: 'Build a Trade' }).first().click({ timeout: 5000 })
  await win.waitForTimeout(800)
  // Partner.
  await win.locator('button.select').first().click()
  await win.locator('button', { hasText: PARTNER }).last().click()
  await win.waitForTimeout(1200)
  const search = win.locator('input[placeholder="Find a player…"]')
  const pickRow = async (panelIndex, name) => {
    await search.nth(panelIndex).fill(name)
    await win.waitForTimeout(400)
    await win.evaluate(({ name, panelIndex }) => {
      const panels = [...document.querySelectorAll('input[placeholder="Find a player…"]')].map((i) => i.closest('.stack'))
      const btn = [...(panels[panelIndex]?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.includes(name))
      btn?.click()
    }, { name, panelIndex })
    await win.waitForTimeout(400)
    await search.nth(panelIndex).fill('')
  }
  // Snap the two lists as they are first (stars on both sides).
  await win.screenshot({ path: join(OUT, 'trades-asset-lists.png') })
  for (const n of GIVE) await pickRow(0, n)
  if (GIVE_PICK) {
    await win.evaluate((label) => {
      const panel = document.querySelectorAll('input[placeholder="Find a player…"]')[0]?.closest('.stack')
      const btn = [...(panel?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim().startsWith(label))
      btn?.click()
    }, GIVE_PICK)
  }
  for (const n of GET) await pickRow(1, n)
  await win.waitForTimeout(1500)
  await win.screenshot({ path: join(OUT, 'trades-desk-full.png'), fullPage: true })
  for (const [i, label] of KEEP.entries()) {
    await win.locator('[data-testid="deal-retention"] [role="group"]').nth(i).locator('button', { hasText: label }).click()
    await win.waitForTimeout(900)
  }
  const desk = win.locator('.panel', { hasText: 'Deal balance' }).first()
  if (await desk.count()) {
    await desk.scrollIntoViewIfNeeded()
    await desk.screenshot({ path: join(OUT, 'trades-deal-panel.png') })
    console.log('DESK TEXT:\n' + (await desk.innerText()))
  }
  const mine = win.locator('.panel', { hasText: 'My assets' }).first()
  if (await mine.count()) await mine.screenshot({ path: join(OUT, 'trades-my-assets.png') })
  // The roster screen carries the same ability + potential read.
  await win.locator('nav.sidebar button.sidebar-item', { hasText: 'Roster' }).first().click({ timeout: 5000 })
  await win.waitForTimeout(1500)
  await win.screenshot({ path: join(OUT, 'roster-stars.png') })
} catch (e) {
  console.error('✖', e)
  code = 1
} finally {
  await app.close().catch(() => {})
  const after = fingerprint()
  const moved = Object.keys({ ...before, ...after }).filter((f) => before[f] !== after[f])
  if (moved.length) { console.error(`✖ REAL SAVES CHANGED: ${moved.join(', ')}`); code = 3 } else console.log('▶ real saves unchanged (SHA1)')
}
process.exit(code)
