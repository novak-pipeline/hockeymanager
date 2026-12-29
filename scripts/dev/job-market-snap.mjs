/**
 * JOB MARKET (queue 11b): photograph and drive the staff Job Market in the BUILT app: filters, an attribute floor, a
 * haggle with a head coach, a hire.
 *
 *   npx electron-vite build
 *   node scripts/dev/job-market-snap.mjs --saves=<dir> --slot=<save name> --out=<dir> [--size=1366x768]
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
const OUT = arg('out', join(root, '.cache', 'job-market-snap'))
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
      for (const q of ['.jm-table', '.jm-man', '.jm-tabs', '.jm-filters']) for (const e of document.querySelectorAll(q)) {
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
const SLOT = arg('slot', '')
await walk(SLOT, async (win, snap) => {
  await side(win, 'Staff'); await win.waitForTimeout(1200)
  await win.locator('button:has-text("Job Market"), a:has-text("Job Market")').first().click()
  await win.waitForSelector('.jm-table tbody tr', { timeout: 15000 }); await win.waitForTimeout(900)
  await snap('01-everybody')
  // Who signed elsewhere, a man with a second offer, and a star (needs a summer save with talks open).
  console.log('   taken:', await win.locator('.jm-taken li').allInnerTexts())
  const talk = win.locator('.jm-table tbody tr:has(.jm-rival)').first()
  if (await talk.count()) {
    await talk.click(); await win.waitForTimeout(300)
    await win.locator('.jm-short').click(); await win.waitForTimeout(700)
    console.log('   he says:', await win.locator('.sd-said').allInnerTexts())
    await snap('01b-second-offer')
  }
  const tab = (name) => win.locator(`.jm-tabs button:has-text("${name}")`).first().click()
  await tab('Scouts'); await win.waitForTimeout(400)
  await win.selectOption('select[aria-label="Add an attribute"]', 'judgingPotential'); await win.waitForTimeout(400)
  await snap('02-scouts-by-attribute')
  console.log('   scouts who judge potential at 12:', await win.locator('.jm-table tbody tr').count())
  await win.locator('button:has-text("Clear")').click(); await tab('Head coaches'); await win.waitForTimeout(500); await snap('03-coaches')
  await win.click('th:has-text("Asks")'); await win.waitForTimeout(300)
  await win.locator('.jm-table tbody tr').nth(1).click(); await win.waitForTimeout(300)
  // Well under what he asks, so he answers instead of signing.
  for (let k = 0; k < 9; k++) await win.click('button[aria-label="Offer less"]')
  await win.locator('.sd-offer button:has-text("Make the offer")').click(); await win.waitForTimeout(500); await snap('04-question')
  await win.locator('button:has-text("Make the offer")').last().click(); await win.waitForTimeout(900); await snap('05-answer')
  console.log('   he says:', await win.locator('.sd-said').allInnerTexts())
  if (await tab('Former players').then(() => true).catch(() => false)) { await win.waitForTimeout(400); await snap('06-former-players') }
  await tab('Assistant coaches'); await win.waitForTimeout(400); await snap('07-assistants')
  await win.locator('.jm-table tbody tr').last().click(); await win.waitForTimeout(300)
  await win.locator('.sd-offer .btn-primary:has-text("Give him")').click(); await win.waitForTimeout(600)
  const ask = win.locator('button:has-text("Make the offer")').last()
  if (await ask.count()) await ask.click()
  await win.waitForTimeout(1200); await snap('08-hired')
})
writeFileSync(join(OUT, `console-errors-${H}.txt`), errors.join('\n'))
console.log('console errors', errors.length, errors.slice(0, 3))
if (fingerprint() !== before) { console.error('REAL SAVES CHANGED'); code = 3 }
process.exit(code)
