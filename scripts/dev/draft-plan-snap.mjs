/**
 * Photo walk for the draft plan (docs/DRAFT-PLAN-DESIGN.md) and the re-signing window's day count (work
 * queue J), in the BUILT app. Loads the save written by src/engine/career/draftPlanSnapSave.harness.test.ts:
 * the war room's card, Adjust, the full board and the class list, draft day's plan line and Our board tab,
 * then on through dev camp into the re-signing window.
 *
 *   npx electron-vite build
 *   DRAFTPLAN_SNAP_SAVES=<userDataDir> npx vitest run src/engine/career/draftPlanSnapSave.harness.test.ts --no-file-parallelism
 *   node scripts/dev/draft-plan-snap.mjs <userDataDir> <outDir>
 *
 * SAFETY: HOCKEY_USER_DATA=<userDataDir> (never the real profile, never --user-data-dir), off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1); the real saves folder is fingerprinted before
 * launch and checked unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [userData, outDir] = process.argv.slice(2)
if (!userData || !outDir) throw new Error('usage: draft-plan-snap.mjs <userDataDir> <outDir>')
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
mkdirSync(outDir, { recursive: true })

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))
const before = fingerprint()
const errors = []
const notes = []

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
const win = await app.firstWindow()
win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
win.on('pageerror', (e) => errors.push(String(e)))
const bw = await app.browserWindow(win)
const shot = async (name, wait = 900) => {
  await win.waitForTimeout(wait)
  const f = join(outDir, `${name}.png`)
  await win.screenshot({ path: f })
  console.log('shot', f)
}
const escape = async () => { for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape').catch(() => {}); await win.waitForTimeout(200) } }
const label = async () => (await win.locator('.btn-hero .btn-hero-label').first().innerText().catch(() => '')).trim()
// The day's processing overlay (mail + calendar) sits over the screen after a press: close it.
const closeOverlay = async () => {
  // A presser waiting on a tone: no comment.
  const nc = win.locator('button:text-is("No comment")')
  if (await nc.count() && await nc.first().isVisible().catch(() => false)) { await nc.first().click().catch(() => {}); await win.waitForTimeout(800) }
  for (let k = 0; k < 3; k++) {
    const c = win.locator('button:text-is("Close")')
    if (await c.count() && await c.last().isVisible().catch(() => false)) { await c.last().click().catch(() => {}); await win.waitForTimeout(500) } else break
  }
  await escape()
}
const press = async (wait = 3000) => { await win.click('.btn-hero'); await win.waitForTimeout(wait); await closeOverlay() }
const text = async (sel) => (await win.locator(sel).first().innerText().catch(() => '')).trim()

try {
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(true) })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  await win.evaluate(() => { localStorage.setItem('hockeyMatchRenderer', '2d') })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr-row', { timeout: 20000 })
  await win.click('.savemgr-row:has-text("draft-plan") button:has-text("Load")')
  await win.waitForSelector('.sidebar-item', { timeout: 300000 })
  await win.waitForTimeout(3000)
  await escape()
  await bw.evaluate((b) => { b.setContentSize(1600, 1000) })
  await win.waitForTimeout(800)

  // ── the war room ──
  await closeOverlay()
  console.log('continue:', await label())
  await win.click('.btn-hero')
  await win.waitForSelector('[data-testid="dp-card"]', { timeout: 30000 })
  await shot('01-war-room-card', 1200)
  notes.push(`card: ${await text('[data-testid="dp-card"]')}`)

  await win.click('[data-testid="dp-adjust"]')
  await win.waitForSelector('[data-testid="dp-adjust-line"]', { timeout: 10000 })
  // Put the first line's third name first, and strike the second name off our list.
  const first = win.locator('[data-testid="dp-adjust-line"]').first()
  const chips = first.locator('.dp-name-chip[role="button"]')
  if (await chips.count() >= 3) await chips.nth(2).click()
  await win.waitForTimeout(300)
  if (await chips.count() >= 2) await chips.nth(1).locator('.dp-strike').click()
  await shot('02-adjust', 700)
  notes.push(`adjusted first line: ${(await first.innerText()).split('\n').slice(0, 2).join(' | ')}`)

  await win.click('[data-testid="dp-board-toggle"]')
  await win.waitForTimeout(600)
  await win.locator('.tabs').last().scrollIntoViewIfNeeded()
  await shot('03-full-board', 700)
  if (await win.locator('[data-testid="dp-class-tab"]').count()) {
    await win.click('[data-testid="dp-class-tab"]')
    await win.waitForSelector('[data-testid="dp-class-list"]', { timeout: 10000 })
    await win.locator('[data-testid="dp-class-list"]').scrollIntoViewIfNeeded()
    await shot('04-class-list', 700)
  }
  await win.locator('[data-testid="dp-set"]').scrollIntoViewIfNeeded()
  await win.click('[data-testid="dp-set"]')
  await win.waitForTimeout(2500)

  // ── draft day ──
  await closeOverlay()
  for (let i = 0; i < 4 && !/go to the entry draft/i.test(await label()); i++) await press(2500)
  console.log('continue:', await label())
  await press(2500)
  if (!(await win.locator('[data-testid="draft-tab-ours"]').count())) await press(2500)
  await win.waitForSelector('[data-testid="draft-tab-ours"]', { timeout: 30000 })
  await shot('05-draft-our-board', 1500)
  notes.push(`plan line before the draft: ${await text('[data-testid="draft-planline"]')}`)
  const simTo = win.locator('button:has-text("Sim to my pick")')
  if (await simTo.count()) { await simTo.first().click(); await win.waitForTimeout(6000) }
  await shot('06-on-the-clock', 800)
  notes.push(`plan line on the clock: ${await text('[data-testid="draft-planline"]')}`)
  await win.click('.tab:has-text("Best available")')
  await shot('07-best-available', 800)
  await win.click('[data-testid="draft-order-toggle"]')
  await win.click('[data-testid="draft-tab-ours"]')
  const take = win.locator('[data-testid="draft-planline"] button')
  if (await take.count()) { await take.first().click(); await win.waitForTimeout(3000) }
  await win.locator('.dp-reveal').first().scrollIntoViewIfNeeded().catch(() => {})
  await shot('08-pick-in', 300)
  const simAll = win.locator('button:has-text("Sim entire draft")')
  if (await simAll.count()) { await simAll.first().click(); await win.waitForTimeout(12000) }
  await closeOverlay()

  // ── on to the re-signing window (work queue J) ──
  for (let i = 0; i < 14; i++) {
    const l = await label()
    console.log(i, 'continue:', l)
    if (/re-signing window, day 3|last day|open free agency|July 1/i.test(l)) break
    await press(3500)
    const off = win.locator('.sidebar-item:has-text("Offseason")')
    if (await off.count()) { await off.first().click().catch(() => {}); await win.waitForTimeout(2000) }
    const chip = await text('.chip.chip-accent')
    const title = await text('[data-hint="resign"]').then(() => text('.panel-title:has-text("Re-sign")')).catch(() => '')
    const presses = (await win.locator('text=/July 1 (arrives after|is here)/').first().innerText().catch(() => '')).replace(/\s+/g, ' ')
    notes.push(`after press ${i + 1}: continue="${await label()}" chip="${chip}" panel="${title}" line="${presses.slice(0, 160)}"`)
    if (/camp|window/i.test(chip)) await shot(`09-summer-${String(i + 1).padStart(2, '0')}`, 300)
  }
} catch (e) {
  code = 1
  console.error('FAILED', String(e.message ?? e).split('\n')[0])
  await win.screenshot({ path: join(outDir, 'failure.png') }).catch(() => {})
} finally {
  writeFileSync(join(outDir, 'notes.txt'), notes.join('\n'))
  console.log(notes.join('\n'))
  console.log(`console errors: ${errors.length}`)
  for (const e of errors.slice(0, 6)) console.log('  !', e.slice(0, 300))
  await app.close().catch(() => {})
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  process.exit(code)
}
