/**
 * STORIES IN THE NUMBERS (docs/STORIES-IN-NUMBERS-DESIGN.md): photograph the Data Hub front page, a report, the Feed
 * column, the inbox mail and the Season Wrapped card in the BUILT app, on the fictional league.
 *
 *   NUMBERS_FROM=<mid save> NUMBERS_SNAP_SAVES=<dir> npx vitest run src/engine/career/numbersSnapSave.harness.test.ts --maxWorkers=1
 *   npx electron-vite build
 *   node scripts/dev/numbers-snap.mjs --saves=<dir>/saves --out=<dir>/shots [--size=1366x768] [--only=mid|none|wrap]
 *
 * It also checks that no page scrolls sideways, that no chart label is cut or sits on another, and that a chart's man
 * opens his profile. SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, off-screen, muted; the real saves are fingerprinted.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'numbers-snap'))
const SAVES = arg('saves', '')
const ONLY = arg('only', '')
const [W, H] = arg('size', '1920x1080').split('x').map(Number)
if (!SAVES || !existsSync(SAVES)) { console.error('--saves=<dir made by the harness> is required'); process.exit(2) }
const REAL_SAVES = join(process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming'), 'hockey-manager', 'saves')
const fingerprint = () => JSON.stringify((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, createHash('sha1').update(readFileSync(join(REAL_SAVES, f))).digest('hex')]))
mkdirSync(OUT, { recursive: true })
const before = fingerprint()
let code = 0
const errors = []

async function walk(slot, visit) {
  const userData = join(OUT, `userdata-${slot}-${Date.now()}`)
  mkdirSync(join(userData, 'saves'), { recursive: true })
  copyFileSync(join(SAVES, `${slot}.json`), join(userData, 'saves', 'slot-1.json'))
  const app = await _electron.launch({ args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'], cwd: root, env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
  const win = await app.firstWindow()
  const snap = async (name) => { await win.screenshot({ path: join(OUT, `${name}-${H}.png`) }); console.log('shot', `${name}-${H}.png`); await check(win, name) }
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
    await win.waitForSelector(slot === 'wrap' ? '.wr-overlay, .btn-hero' : '.btn-hero', { timeout: 180000 })
    await win.waitForTimeout(2500)
    await visit(win, snap)
  } catch (e) { code = 1; console.error('FAILED', slot, String(e).slice(0, 600)); await win.screenshot({ path: join(OUT, `failed-${slot}.png`) }).catch(() => {}) }
  await app.close().catch(() => {})
}

/** Nothing cut, nothing on top of anything. */
async function check(win, name) {
  const bad = await win.evaluate(() => {
    const out = []
    if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
    for (let e = document.querySelector('.nmh'); e; e = e.parentElement) if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) out.push(`sideways: ${e.className} ${e.scrollWidth}/${e.clientWidth}`)
    for (const svg of document.querySelectorAll('.nm svg')) {
      const box = svg.getBoundingClientRect()
      const t = [...svg.querySelectorAll('text')].filter((x) => x.textContent).map((x) => ({ s: x.textContent, r: x.getBoundingClientRect() }))
      for (const a of t) if (a.r.left < box.left - 1 || a.r.right > box.right + 1 || a.r.top < box.top - 2 || a.r.bottom > box.bottom + 2) out.push(`cut: ${a.s}`)
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const [p, q] = [t[i].r, t[j].r]; if (p.left < q.right - 2 && q.left < p.right - 2 && p.top < q.bottom - 4 && q.top < p.bottom - 4) out.push(`on top of each other: ${t[i].s} / ${t[j].s}`) }
    }
    return out
  })
  if (bad.length) { console.error(`  ${name}:`, bad.slice(0, 8)) }
}

const hub = async (win) => {
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(150) }
  const call = win.locator('button:has-text("Decline")'); if (await call.count()) await call.first().click({ force: true, timeout: 5000 }).catch(() => {})
  await win.click('.sidebar-item:has-text("Data Hub")'); await win.waitForTimeout(1500)
}

if (!ONLY || ONLY === 'mid') await walk('mid', async (win, snap) => {
  await hub(win)
  await win.waitForSelector('.nmh', { timeout: 15000 }); await win.waitForTimeout(900)
  const tabs = await win.locator('.nmh-tab').count()
  console.log('findings', tabs, await win.locator('.nmh-tab').allInnerTexts())
  for (let i = 0; i < tabs; i++) { await win.locator('.nmh-tab').nth(i).click(); await win.waitForTimeout(900); await snap(`0${i + 1}-hub-finding`) }
  const reports = win.locator('ul[aria-label="Reports he has filed"] button')
  const n = Math.min(6, await reports.count())
  for (let i = 0; i < n; i++) { await reports.nth(i).click(); await win.waitForTimeout(900); await snap(`1${i}-report`) }
  const pub = win.locator('.nmh-side .panel').last().locator('.nmh-list button')
  for (let i = 0; i < Math.min(6, await pub.count()); i++) { await pub.nth(i).click(); await win.waitForTimeout(i === 0 ? 500 : 3500); await snap(`2${i}-column`) }
  // The chart's man opens his page.
  const link = win.locator('.nm .player-link').first()
  if (await link.count()) { await link.click(); await win.waitForTimeout(1200); if (await win.locator('.nmh').count()) throw new Error('a name on the chart did not open anything') }
  await win.click('.sidebar-item:has-text("Inbox")').catch(() => win.click('text=Inbox')); await win.waitForTimeout(1500)
  await win.locator('text=/Your report on/').first().click(); await win.waitForTimeout(700); await snap('30-inbox')
  await win.locator('button:has-text("Open the report")').last().click({ force: true }); await win.waitForSelector('.nmr-secs', { timeout: 10000 }); await win.waitForTimeout(500)
  await win.click('.sidebar-item:has-text("The Feed")'); await win.waitForTimeout(2000)
  const acct = win.locator('text=@puckmodel').first()
  if (await acct.count()) { await acct.click(); await win.waitForTimeout(1200) }
  const story = win.locator('.nm-story.is-post')
  console.log('charts in the feed', await story.count())
  for (let i = 0; i < Math.min(3, await story.count()); i++) { await story.nth(i).scrollIntoViewIfNeeded(); await win.waitForTimeout(600); await snap(`4${i}-feed`) }
})
if (!ONLY || ONLY === 'none') await walk('none', async (win, snap) => { await hub(win); await win.waitForSelector('.nmh', { timeout: 15000 }); await win.waitForTimeout(1200); await snap('50-no-analyst') })
if (!ONLY || ONLY === 'wrap') await walk('wrap', async (win, snap) => {
  await win.waitForSelector('.wr-overlay', { timeout: 30000 })
  for (let k = 0; k < 18; k++) {
    if (await win.locator('.wr-numbers').count()) { await win.waitForTimeout(5200); await snap(`6${k % 10}-wrapped`) }
    await win.keyboard.press('ArrowRight'); await win.waitForTimeout(600)
    if (!(await win.locator('.wr-overlay').count())) break
  }
})
writeFileSync(join(OUT, 'console-errors.txt'), errors.join('\n'))
console.log('console errors', errors.length)
if (fingerprint() !== before) { console.error('REAL SAVES CHANGED'); code = 3 }
process.exit(code)
