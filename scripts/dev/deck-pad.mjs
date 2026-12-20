/**
 * Steam Deck controls check (docs/STEAM-DECK.md §Controls): launch the REAL built app in Deck mode at 1280x800, plug a
 * scripted gamepad into the page (navigator.getGamepads, standard mapping) and drive the game with it — the title
 * menu, a new career, the shell (D-pad focus moves, A presses, LB/RB page tabs, LT/RT sidebar, Start = Continue,
 * Select = command palette, B closes it) — then walk the keyboard: Tab reaches the sidebar, the topbar and the page,
 * Escape closes the save manager. Prints PASS/FAIL per step and writes screenshots.
 *
 * Usage: npm run build && node scripts/dev/deck-pad.mjs [--out=<dir>]
 * Safe on the owner's PC: scratch HOCKEY_USER_DATA, HOCKEY_OFFSCREEN=1, HOCKEY_MUTE=1, --mute-audio, one app.
 */
import { _electron } from 'playwright-core'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir, setPriority, constants as osConst } from 'node:os'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outArg = process.argv.find((a) => a.startsWith('--out='))
const outDir = outArg ? outArg.slice(6) : join(tmpdir(), `hockey-deck-pad-${Date.now()}`)
mkdirSync(outDir, { recursive: true })
const userData = mkdtempSync(join(tmpdir(), 'hockey-deck-pad-userdata-'))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1', HOCKEY_DECK: '1' },
})
try { setPriority(app.process().pid, osConst.priority.PRIORITY_BELOW_NORMAL) } catch { /* best effort */ }
const win = await app.firstWindow()
const bw = await app.browserWindow(win)
await bw.evaluate((w) => { w.setMinimumSize(640, 400); w.webContents.setBackgroundThrottling(false) })
await win.waitForLoadState('domcontentloaded')
for (let i = 0; i < 5; i++) {
  const [iw, ih] = await win.evaluate(() => [innerWidth, innerHeight])
  if (iw === 1280 && ih === 800) break
  await bw.evaluate((w, [dw, dh]) => { const [ww, wh] = w.getSize(); w.setSize(ww + dw, wh + dh) }, [1280 - iw, 800 - ih])
  await win.waitForTimeout(300)
}

const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`) }
let shot = 0
const snap = async (slug) => { shot++; await win.screenshot({ path: join(outDir, `${String(shot).padStart(2, '0')}-${slug}.png`) }) }

/** A fake standard-mapping pad the page polls through navigator.getGamepads. */
const installPad = () => win.evaluate(() => {
  const w = window
  w.__pad = { buttons: Array(17).fill(false), axes: [0, 0, 0, 0] }
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => [{ id: 'scripted pad', index: 0, connected: true, mapping: 'standard', timestamp: performance.now(),
      buttons: w.__pad.buttons.map((p) => ({ pressed: p, touched: p, value: p ? 1 : 0 })), axes: [...w.__pad.axes] }],
  })
})
const B = { a: 0, b: 1, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, up: 12, down: 13, left: 14, right: 15 }
async function tap(name) {
  await win.evaluate((i) => { window.__pad.buttons[i] = true }, B[name])
  await win.waitForTimeout(90)
  await win.evaluate((i) => { window.__pad.buttons[i] = false }, B[name])
  await win.waitForTimeout(160)
}
const focused = () => win.evaluate(() => {
  const el = document.activeElement
  if (!el || el === document.body) return null
  return { tag: el.tagName, cls: String(el.className).slice(0, 60), text: (el.textContent ?? '').trim().slice(0, 40), ring: document.documentElement.classList.contains('pad-nav') }
})
const activeTab = () => win.evaluate(() => document.querySelector('.subtabbar .subtab.active')?.textContent?.trim() ?? null)
const activeSide = () => win.evaluate(() => document.querySelector('.sidebar-item.active')?.textContent?.trim() ?? null)

try {
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await win.evaluate(() => localStorage.setItem('hm.language', 'en'))
  await win.reload()
  await win.waitForSelector('.title-menu', { timeout: 30000 })
  await installPad()

  /* ── title screen: the menu walks on the D-pad (its own arrow handling takes the key) ── */
  await tap('down')
  const t1 = await focused()
  await tap('down')
  const t2 = await focused()
  check('title: D-pad moves through the menu', !!t1 && !!t2 && t1.text !== t2.text, `${t1?.text} → ${t2?.text}`)
  check('title: the focus ring is on while the pad is in use', !!t2?.ring)
  await snap('title-pad-focus')

  /* ── a new career (set up by clicks: this script tests the shell, not the setup flow) ── */
  await win.locator('button.mt-hero-new, .menu-item.title-item:not([disabled])').first().click()
  await win.waitForSelector('.setup-inner', { timeout: 15000 })
  await win.click('.setup-seed-toggle')
  await win.fill('.setup-seed-row input', '424242')
  await win.click('.nc-world .nc-cta')
  await win.waitForSelector('.club-card', { timeout: 180000 })
  await win.click('.club-card >> nth=0')
  await win.waitForSelector('.nc-contract', { timeout: 10000 })
  await win.click('.nc-sign')
  await win.waitForSelector('.topnav', { timeout: 300000 })
  await win.waitForTimeout(1500)
  for (let i = 0; i < 3; i++) {
    const close = win.locator('.modal-backdrop button.btn-ghost').first()
    if (await close.count()) await close.click({ timeout: 1500 }).catch(() => {})
  }
  // the first-morning note is a card beside the game: dismiss it so it does not hold focus moves
  const gotIt = win.locator('button:has-text("Got it")')
  if (await gotIt.count()) await gotIt.first().click().catch(() => {})
  await installPad()
  await win.evaluate(() => (document.activeElement)?.blur?.())

  /* ── shell: first press lands on Continue, directions move from there ── */
  await tap('down')
  const s0 = await focused()
  check('shell: first D-pad press focuses Continue', !!s0 && /btn-hero/.test(s0.cls), s0?.text)
  await tap('left')
  const s1 = await focused()
  check('shell: D-pad left moves along the topbar', !!s1 && s1.text !== s0?.text, s1?.text)
  for (let i = 0; i < 6; i++) await tap('down')
  const s2 = await focused()
  check('shell: D-pad down reaches the page below the topbar', !!s2 && !/topnav/.test(s2.cls), `${s2?.tag}.${s2?.cls} "${s2?.text}"`)
  await snap('shell-pad-focus')

  /* ── triggers walk the sidebar; A on a focused sidebar item opens it ── */
  const side0 = await activeSide()
  await tap('rt')
  await win.waitForTimeout(500)
  const side1 = await activeSide()
  check('RT opens the next sidebar destination', side1 !== null && side1 !== side0, `${side0} → ${side1}`)
  await tap('lt')
  await win.waitForTimeout(500)
  check('LT goes back to the previous one', (await activeSide()) === side0, String(await activeSide()))

  /* ── bumpers walk page tabs (Competitions has many) ── */
  await win.locator('.sidebar-item', { hasText: 'Competitions' }).click()
  await win.waitForTimeout(600)
  const tab0 = await activeTab()
  await tap('rb')
  await win.waitForTimeout(600)
  const tab1 = await activeTab()
  check('RB opens the next page tab', !!tab1 && tab1 !== tab0, `${tab0} → ${tab1}`)
  await tap('lb')
  await win.waitForTimeout(600)
  check('LB opens the previous page tab', (await activeTab()) === tab0, String(await activeTab()))

  /* ── A presses the focused control ── */
  const standings = win.locator('.subtabbar .subtab', { hasText: 'Standings' })
  await standings.focus()
  await tap('a')
  await win.waitForTimeout(600)
  check('A presses the focused control', (await activeTab()) === 'Standings', String(await activeTab()))

  /* ── Select opens the command palette, B closes it ── */
  await tap('select')
  await win.waitForTimeout(300)
  const palOpen = await win.locator('.cmd-palette').count()
  check('Select opens the command palette', palOpen > 0)
  await snap('palette')
  await tap('b')
  await win.waitForTimeout(300)
  check('B closes the command palette', (await win.locator('.cmd-palette').count()) === 0)

  /* ── B in a dialog closes it; focus stays inside the dialog while open ── */
  await win.locator('.topnav-actions .topnav-saves').click()
  await win.waitForSelector('.savemgr', { timeout: 5000 })
  await tap('down'); await tap('down')
  const inDialog = await win.evaluate(() => !!document.activeElement?.closest('.savemgr, .modal-backdrop'))
  check('dialog: the D-pad keeps focus inside the open dialog', inDialog)
  await tap('b')
  await win.waitForTimeout(300)
  check('B closes the save manager', (await win.locator('.savemgr').count()) === 0)

  /* ── Start = Continue ── */
  const where = () => win.evaluate(() => `${document.querySelector('.topnav-date-main')?.textContent ?? ''} | ${(document.querySelector('.shell-main')?.textContent ?? '').slice(0, 60)}`)
  await win.locator('.sidebar-item', { hasText: 'Home' }).click()
  await win.waitForTimeout(400)
  await win.evaluate(() => (document.activeElement)?.blur?.())
  const before = await where()
  await tap('start')
  await win.waitForTimeout(4000)
  for (let i = 0; i < 3; i++) {
    const close = win.locator('.modal-backdrop button.btn-ghost').first()
    if (await close.count()) await close.click({ timeout: 1500 }).catch(() => {})
  }
  const after = await where()
  check('Start presses Continue (the day moves or Continue opens the gate it names)', before !== after, `${before.slice(0, 50)} → ${after.slice(0, 50)}`)
  await snap('after-start')

  /* ── keyboard: Tab order reaches the sidebar, the topbar and the page; Escape closes dialogs ── */
  await win.evaluate(() => (document.activeElement)?.blur?.())
  const zones = new Set()
  for (let i = 0; i < 60; i++) {
    await win.keyboard.press('Tab')
    const z = await win.evaluate(() => {
      const el = document.activeElement
      if (!el) return 'none'
      return el.closest('.sidebar, .sidenav, nav.app-sidebar, [class*="sidebar"]') ? 'sidebar' : el.closest('.topnav') ? 'topbar' : el.closest('.shell-main') ? 'page' : 'other'
    })
    zones.add(z)
  }
  check('keyboard: Tab reaches the sidebar, the topbar and the page', zones.has('sidebar') && zones.has('topbar') && zones.has('page'), [...zones].join(', '))
  await win.locator('.topnav-actions .topnav-saves').click()
  await win.waitForSelector('.savemgr', { timeout: 5000 })
  await win.keyboard.press('Escape')
  await win.waitForTimeout(300)
  check('keyboard: Escape closes the save manager', (await win.locator('.savemgr').count()) === 0)
  await win.keyboard.press('Control+k')
  await win.waitForTimeout(300)
  const pal = await win.locator('.cmd-palette').count()
  await win.keyboard.press('Escape')
  await win.waitForTimeout(300)
  check('keyboard: Ctrl+K opens the palette and Escape closes it', pal > 0 && (await win.locator('.cmd-palette').count()) === 0)
} catch (err) {
  console.error('walk failed:', err?.message ?? err)
  results.push({ name: 'walk', ok: false })
} finally {
  await app.close().catch(() => {})
}
const failed = results.filter((r) => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} passed · screenshots in ${outDir}`)
process.exitCode = failed ? 1 : 0
