/**
 * STAFF DEALS (docs/STAFF-CONTRACTS.md): photograph the Staff Deals screen and the places that link to it in the BUILT
 * app, on the fictional league, and drive it: haggle, sign, replace, let go, hand over to the assistant GM.
 *
 *   SD_RUN=1 SD_SEASONS=2 SD_POLICY=nothing SD_SAVES=<dir> npx vitest run src/engine/career/staffDeals.harness.test.ts --maxWorkers=1
 *   npx electron-vite build
 *   node scripts/dev/staff-deals-snap.mjs --saves=<dir>/saves --window=<slot> --july=<slot> --out=<dir>/shots [--size=1366x768]
 *
 * It checks that the page never scrolls and nothing is cut sideways. SAFETY: HOCKEY_USER_DATA=<out>/userdata-*,
 * off-screen, muted; the real saves are fingerprinted.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'staff-deals-snap'))
const DATA = arg('userdata', OUT)
const SAVES = arg('saves', '')
const [W, H] = arg('size', '1920x1080').split('x').map(Number)
if (!SAVES || !existsSync(SAVES)) { console.error('--saves=<dir made by the harness> is required'); process.exit(2) }
const REAL_SAVES = join(process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming'), 'hockey-manager', 'saves')
const fingerprint = () => JSON.stringify((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, createHash('sha1').update(readFileSync(join(REAL_SAVES, f))).digest('hex')]))
mkdirSync(OUT, { recursive: true })
const before = fingerprint()
let code = 0
const errors = []

async function walk(slot, visit) {
  const userData = join(DATA, `userdata-${slot}-${Date.now()}`)
  mkdirSync(join(userData, 'saves'), { recursive: true })
  copyFileSync(join(SAVES, `${slot}.json`), join(userData, 'saves', 'slot-1.json'))
  const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
  const win = await app.firstWindow()
  const snap = async (name) => {
    await win.waitForTimeout(500)
    await win.screenshot({ path: join(OUT, `${name}-${H}.png`) })
    console.log('shot', `${name}-${H}.png`)
    const bad = await win.evaluate(() => {
      const out = []
      const sd = document.querySelector('.sd')
      if (!sd) return out
      for (let e = sd; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2) out.push(`page scrolls: ${e.className} ${e.scrollHeight}/${e.clientHeight}`)
      for (const q of ['.sd-list', '.sd-case', '.sd-market', '.sd-done']) for (const e of document.querySelectorAll(q)) {
        if (e.scrollWidth > e.clientWidth + 1) out.push(`${q} cut sideways`)
        if (e.scrollHeight > e.clientHeight + 2) out.push(`${q} scrolls inside ${e.scrollHeight}/${e.clientHeight}`)
      }
      return out
    })
    if (bad.length) console.log('  ', name, bad)
  }
  try {
    win.on('console', (m) => { if (m.type() === 'error') errors.push(`${slot}: ${m.text()}`) })
    win.on('pageerror', (e) => errors.push(`${slot}: ${e}`))
    await app.evaluate(({ BrowserWindow }, s) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(s.W, s.H) } }, { W, H })
    await win.addLocatorHandler(win.locator('button:has-text("Decline")').first(), async (b) => { await b.click({ force: true, timeout: 5000 }).catch(() => {}) }, { noWaitAfter: true })
    await win.addLocatorHandler(win.locator('button:text-matches("^(Send the PR director|No comment)$")').first(), async (b) => { await b.click({ force: true, timeout: 5000 }).catch(() => {}) }, { noWaitAfter: true })
    await win.waitForSelector('.title-menu', { timeout: 60000 })
    await win.click('.title-item:has-text("Load career")')
    await win.waitForSelector('.savemgr', { timeout: 10000 })
    await win.click('.savemgr-actions button:has-text("Load")')
    await win.waitForSelector('.btn-hero', { timeout: 180000 })
    await win.waitForTimeout(2500)
    for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(150) }
    await visit(win, snap)
  } catch (e) { code = 1; console.error('FAILED', slot, String(e).slice(0, 900)); await win.screenshot({ path: join(OUT, `failed-${slot}-${H}.png`) }).catch(() => {}) }
  await app.close().catch(() => {})
}
const side = (win, text) => win.click(`.sidebar-item:has-text("${text}")`)
const deals = async (win) => { await side(win, 'Staff'); await win.waitForTimeout(800); await win.locator('button:has-text("Staff Deals"), a:has-text("Staff Deals")').first().click(); await win.waitForSelector('.sd-list', { timeout: 15000 }); await win.waitForTimeout(700) }
const said = async (win) => console.log('   he says:', await win.locator('.sd-said').allInnerTexts())

const WINDOW = arg('window', '')
if (WINDOW) await walk(WINDOW, async (win, snap) => {
  await side(win, 'Inbox'); await win.waitForTimeout(1500)
  const mail = win.locator('button:has-text("Open Staff Deals")')
  const row = win.locator('text=/staff deals? ends? June 30|Staff: .* without a deal|Who on the staff|is up on June 30/i').first()
  if (await row.count()) { await row.click(); await win.waitForTimeout(700) }
  await snap('01-mail')
  if (await mail.count()) await mail.last().click({ force: true }); else await deals(win)
  await win.waitForSelector('.sd-list', { timeout: 15000 }); await win.waitForTimeout(700)
  await snap('02-staff-deals')
  const open = win.locator('.sd-row.is-open')
  const n = await open.count()
  console.log('open deals', n)
  for (let i = 0; i < Math.min(n, 7); i++) { await open.nth(i).click(); await win.waitForTimeout(400); await snap(`03-man-${i + 1}`) }
  // Haggle with an assistant coach: well under his ask, three times.
  await win.locator('.sd-row.is-open:has-text("Assistant coach")').first().click(); await win.waitForTimeout(300)
  for (let k = 0; k < 3; k++) await win.click('button[aria-label="Offer less"]')
  for (let k = 0; k < 3; k++) {
    if (!(await win.locator('.sd-offer button:has-text("Make the offer")').count())) await win.click('button[aria-label="Offer less"]')
    await win.locator('.sd-offer .btn-primary:has-text("offer")').first().click(); await win.waitForTimeout(700); await said(win)
    if (k === 0) await snap('04-haggle')
    if (!(await win.locator('.sd-said').count())) break
  }
  await snap('05-last-number')
  const give = win.locator('button:has-text("Give him what he asks")')
  if (await give.count()) { await give.click(); await win.waitForTimeout(900); await snap('06-signed') }
  // Replace one.
  if (await open.count()) {
    await open.first().click(); await win.waitForTimeout(300)
    await win.locator('.sd-market button:has-text("Hire instead")').first().click(); await win.waitForTimeout(500); await snap('07-replace-question')
    await win.locator('button:has-text("Hire him")').last().click(); await win.waitForTimeout(1200); await snap('08-replaced')
  }
  await win.locator('.sd-row.is-set').first().click(); await win.waitForTimeout(300); await snap('09-under-contract')
  await win.click('.sd-switch input'); await win.waitForTimeout(1200); await snap('10-agm-does-them')
  await side(win, 'Staff'); await win.waitForTimeout(1200); await snap('11-staff-page')
  await win.locator('button:has-text("Job Market"), a:has-text("Job Market")').first().click(); await win.waitForTimeout(1200); await snap('12-job-market')
  await side(win, 'Finances'); await win.waitForTimeout(1200); await snap('13-finances')
})
const JULY = arg('july', '')
if (JULY) await walk(JULY, async (win, snap) => {
  await side(win, 'Inbox'); await win.waitForTimeout(1500)
  const row = win.locator('text=/signed elsewhere|we lost|won\'t be back|without a deal|unsigned staff|Where the staff stands/i').first()
  if (await row.count()) { await row.click(); await win.waitForTimeout(700) }
  await snap('20-july-mail')
  await deals(win); await snap('21-july-deals')
  const chair = win.locator('.sd-row.is-empty').first()
  if (await chair.count()) { await chair.click(); await win.waitForTimeout(400); await snap('22-empty-chair') }
})
writeFileSync(join(OUT, `console-errors-${H}.txt`), errors.join('\n'))
console.log('console errors', errors.length, errors.slice(0, 3))
if (fingerprint() !== before) { console.error('REAL SAVES CHANGED'); code = 3 }
process.exit(code)
