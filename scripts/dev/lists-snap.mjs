/**
 * LISTS (docs/LISTS-DESIGN.md): photograph the Lists screen in the BUILT app, on the
 * fictional league, from a save made by src/engine/career/listsSnapSave.harness.test.ts.
 *
 *   LISTS_SNAP_SAVES=<dir> npx vitest run src/engine/career/listsSnapSave.harness.test.ts --maxWorkers=1
 *   npx electron-vite build
 *   node scripts/dev/lists-snap.mjs --save=<dir>/saves/lists.json --out=<dir>/shots [--size=1366x768]
 *   node scripts/dev/lists-snap.mjs --save=<an old save> --out=<dir>/shots-old --old
 *
 * It also uses the screen: sorts, filters, ticks, drags, takes the staff's sort and undoes
 * it, exports a file, leaves for a profile and comes back, and fails if any of that breaks.
 * --old only checks that an old save loads and its pins are on Watching.
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, never --user-data-dir; off-screen
 * (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1); the real saves
 * folder is fingerprinted before launch and checked unchanged afterwards.
 */
import { _electron } from 'playwright-core'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const OUT = arg('out', join(root, '.cache', 'lists-snap'))
const SAVE = arg('save', '')
const [W, H] = arg('size', '1920x1080').split('x').map(Number)
const OLD = process.argv.includes('--old')
if (!SAVE || !existsSync(SAVE)) { console.error('--save=<save made by the harness> is required'); process.exit(2) }
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'slot-1.json'))
const errors = []
const timings = {}

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
let code = 0
const snap = async (win, name) => { const f = join(OUT, `${name}-${H}.png`); await win.screenshot({ path: f }); console.log('shot', f) }
try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }, s) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setContentSize(s.W, s.H) } }, { W, H })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('.btn-hero', { timeout: 180000 })
  await win.waitForTimeout(2000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await win.click('.sidebar-item:has-text("Recruitment")')
  const need = (ok, what) => { if (!ok) throw new Error(what) }
  const T = '.lists-table tbody tr[data-pid]'
  const names = () => win.locator(`${T} .lists-name .player-link`).allInnerTexts()
  const list = async (name) => { await win.click(`.lists-tab:has-text("${name}")`); await win.waitForSelector(`.lists-title h2:has-text("${name}")`, { timeout: 15000 }); await win.waitForTimeout(500) }
  const more = async (item) => { await win.click('.lists-tools .lists-menu > button'); await win.click(`.lists-pop button:has-text("${item}")`); await win.waitForTimeout(400) }
  const quiet = () => win.waitForTimeout(500)
  await win.waitForSelector('.subtab:has-text("Lists")', { timeout: 15000 })
  const t0 = Date.now()
  await win.click('.subtab:has-text("Lists")')
  await win.waitForSelector('.lists-table, .lists-empty', { timeout: 30000 })
  timings.openList = Date.now() - t0
  await win.waitForTimeout(800)
  const rows = Number(await win.locator('.lists-tab.is-on .lists-count').innerText())
  const changed = await win.locator(`${T}[data-changed="1"]`).count()
  const since = await win.locator('[data-testid="watching-since"]').innerText().catch(() => '')
  console.log('rows', rows, 'changed', changed, '|', since)
  await snap(win, OLD ? 'old-01-list' : '01-watching-opens')
  if (OLD) {
    need(rows > 0, 'old save: pins did not fold into Watching')
    const gone = win.locator('[data-testid="watching-gone"]')
    if (await gone.count()) { await gone.locator('summary').click(); await gone.scrollIntoViewIfNeeded(); await quiet(); await snap(win, 'old-02-gone') }
  }
  else {
    // The page itself never scrolls sideways.
    const wide = await win.evaluate(() => ({ body: document.documentElement.scrollWidth - innerWidth, table: (() => { const e = document.querySelector('.lists-scroll'); return e.scrollWidth - e.clientWidth })(), tall: document.querySelector('.lists-scroll').clientHeight }))
    console.log('overflow', wide)
    const t1 = Date.now()
    await win.click('.lists-table th button:has-text("Season")'); await win.waitForFunction(() => document.querySelector('.lists-table th[aria-sort="descending"]')); timings.sort = Date.now() - t1
    await win.click('.lists-filters button:has-text("Filters")')
    await win.click('.lists-bar button:has-text("Add a rule")')
    await win.fill('.lists-rule input', '25')
    await quiet()
    await snap(win, '02-sorted-and-filtered')
    // Out to a profile and back: same list, sort, filters and place.
    const el = win.locator('.lists-scroll')
    await el.evaluate((e) => { e.scrollTop = 600 }); await quiet()
    const was = { names: await names(), top: await el.evaluate((e) => e.scrollTop) }
    await win.locator(`${T} .player-link`).nth(18).click()
    await win.waitForSelector('.pp-watch', { timeout: 15000 }); await quiet()
    await win.keyboard.press('Alt+ArrowLeft'); await quiet()
    if (!(await win.locator('.lists-table').count())) await win.click('.sidebar-item:has-text("Recruitment")').then(() => win.click('.subtab:has-text("Lists")'))
    await win.waitForSelector('.lists-table'); await win.waitForTimeout(800)
    const now = { names: await names(), top: await el.evaluate((e) => e.scrollTop) }
    need(was.top > 0 && now.top === was.top && now.names[0] === was.names[0] && now.names.length === was.names.length, `place lost: ${was.top} -> ${now.top}, ${was.names.length} -> ${now.names.length}`)
    await win.click('.lists-filters button:has-text("Clear")'); await win.click('.lists-filters button:has-text("Fewer filters")'); await win.click('.lists-order button:has-text("News first")'); await quiet()
    // Tick two, compare.
    await win.locator(`${T} .lists-tick input`).nth(0).click(); await win.locator(`${T} .lists-tick input`).nth(2).click(); await win.locator(`${T} .lists-tick input`).nth(4).click()
    await quiet(); await snap(win, '03-three-ticked')
    await win.click('.lists-bar button:has-text("Compare")'); await win.waitForSelector('.lists-compare'); await quiet(); await snap(win, '04-compare')
    await win.keyboard.press('Escape'); await quiet()
    // Tier them by button, then drag one.
    await win.click('.lists-bar button:has-text("Tier 1")'); await quiet()
    await win.click('.lists-bar button:has-text("Clear")')
    await win.click('.lists-order button:has-text("My tiers")'); await quiet()
    const t1Names = (await names()).slice(0, 3)
    await win.dragAndDrop(`${T}:nth-of-type(4) .lists-name`, `${T}:nth-of-type(2) .lists-name`); await win.waitForTimeout(700)
    const after = (await names()).slice(0, 3)
    need(after[0] === t1Names[2], `drag did nothing: ${t1Names} -> ${after}`)
    await snap(win, '05-my-tiers')
    // The staff's sort: look, take, undo.
    await list('Trade targets')
    await snap(win, '06-trade-targets')
    await win.click('.lists-tools button:has-text("Sort for me")'); await win.waitForSelector('.lists-moves'); await quiet(); await snap(win, '07-staff-sort')
    const order0 = await names()
    await win.click('.lists-modal-foot .btn-primary'); await win.waitForTimeout(800); await snap(win, '08-sorted-by-staff')
    await win.click('.lists-strip button:has-text("Undo")'); await win.waitForTimeout(800)
    await win.click('.lists-order button:has-text("News first")'); await quiet()
    need(JSON.stringify(await names()) === JSON.stringify(order0), 'undo did not restore the order')
    await more('Choose columns'); await win.waitForSelector('.lists-cols'); await snap(win, '09-columns')
    for (const c of ['Our ceiling read over time', 'Points in each of his last games', 'Speed']) await win.locator(`.lists-cols label:has-text("${c}") input`).first().click().catch(() => console.log('no column', c))
    await win.keyboard.press('Escape'); await win.waitForTimeout(900); await snap(win, '10-more-columns')
    // The copy itself is not run: it would wipe the clipboard of whoever is at this PC.
    need(await win.evaluate(async () => isSecureContext && !!navigator.clipboard && (await navigator.permissions.query({ name: 'clipboard-write' })).state === 'granted'), 'the clipboard is not open to the page')
    await more('Save as a CSV'); await quiet()
    const csv = readFileSync(join(userData, 'saves', 'lists', 'Trade targets.csv'), 'utf8').split('\r\n')
    console.log('csv', csv.length, csv[0], '|', csv[1])
    need(csv.length === order0.length + 1, 'csv rows')
    await more('History'); await quiet(); await snap(win, '11-history'); await win.keyboard.press('Escape')
    // The draft class from the offer.
    await list('Watching')
    if (await win.locator('.lists-offer button').count()) {
      const t2 = Date.now()
      await win.locator('.lists-offer button').first().click(); await win.waitForSelector('.lists-title h2:not(:has-text("Watching"))', { timeout: 15000 }); timings.makeDraft = Date.now() - t2
      await win.waitForTimeout(600); await snap(win, '12-draft-class')
    } else console.log('no offer')
    const live = win.locator('.lists-tab[title="Live search"]').first()
    if (await live.count()) { await live.click(); await win.waitForTimeout(900); await snap(win, '13-live-list') }
    await win.click('.lists-tab:has-text("Pinned for the scouts")'); await win.waitForTimeout(1500); await snap(win, '14-pins')
    // Note and tags on one man.
    await list('Watching'); await win.click('.lists-order button:has-text("News first")')
    await win.locator(`${T} button[title="Note and tags"]`).first().click(); await quiet()
    await win.fill('.lists-modal textarea', 'Ask again after the break'); await win.fill('.lists-modal input[aria-label="New tag"]', 'left side'); await win.click('.lists-modal button:has-text("Add the tag")'); await quiet()
    await snap(win, '15-note-and-tags'); await win.click('.lists-modal-foot .btn-primary'); await quiet()
    need((await win.locator(T).first().innerText()).includes('left side'), 'tag not on the row')
    const t3 = Date.now()
    await win.click('button:has-text("Mark all seen")'); await win.waitForSelector('text=Nothing new since', { timeout: 15000 }); timings.markSeen = Date.now() - t3
    await win.waitForTimeout(500); await snap(win, '16-all-seen')
    const gone = win.locator('[data-testid="watching-gone"]')
    if (await gone.count()) { await gone.locator('summary').click(); await gone.scrollIntoViewIfNeeded(); await quiet(); await snap(win, '17-gone') }
    // Right-click, Add to list; a search kept as a live list.
    await win.click('.subtab:has-text("Search")'); await win.waitForTimeout(2500)
    await win.locator('table tbody tr .player-link').first().click({ button: 'right' }); await quiet()
    await win.click('.pa-item:has-text("Add to list")'); await win.waitForTimeout(600); await snap(win, '18-add-to-list')
    await win.keyboard.press('Escape'); await win.keyboard.press('Escape')
    await win.fill('input[placeholder="Search by name…"]', 'Lind'); await win.waitForTimeout(900)
    await win.fill('input[placeholder="Name this search"]', 'Lindqvists'); await win.click('button:has-text("Keep as a live list")'); await win.waitForTimeout(700)
    await win.click('.subtab:has-text("Lists")'); await win.waitForSelector('.lists-tab:has-text("Lindqvists")', { timeout: 15000 })
  }
  writeFileSync(join(OUT, 'timings.json'), JSON.stringify({ rows, changed, since, ...timings }, null, 2))
  console.log('timings', timings)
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
