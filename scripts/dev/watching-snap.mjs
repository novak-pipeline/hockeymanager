/**
 * WATCHING (work queue D, stash-and-check): photograph the Watching list in the
 * BUILT app from a save made by src/engine/career/watchingSnapSave.harness.test.ts
 * (~270 names stashed, looked at, three weeks of news since).
 *
 *   WATCH_SNAP_SAVES=<dir> npx vitest run src/engine/career/watchingSnapSave.harness.test.ts --no-file-parallelism
 *   npx electron-vite build
 *   node scripts/dev/watching-snap.mjs --save=<dir>/saves/watching.json --out=<dir>/shots
 *   node scripts/dev/watching-snap.mjs --save=<dir>/old/saves/old-save.json --out=<dir>/shots-old --old
 *
 * Shots: the list as it opens (summary + changed rows first), a column sort, the
 * Gone strip, after "Mark all seen", the profile's Watch/Pin buttons, and the
 * right-click menu. --old only checks an old save loads and its pins fold in.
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
const OUT = arg('out', join(root, '.cache', 'watching-snap'))
const SAVE = arg('save', '')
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
const snap = async (win, name) => { const f = join(OUT, `${name}.png`); await win.screenshot({ path: f }); console.log('shot', f) }
try {
  const win = await app.firstWindow()
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  win.on('pageerror', (e) => errors.push(String(e)))
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { w.webContents.setAudioMuted(true); w.setSize(1760, 1100) } })
  await win.waitForSelector('.title-menu', { timeout: 60000 })
  await win.click('.title-item:has-text("Load career")')
  await win.waitForSelector('.savemgr', { timeout: 10000 })
  await win.click('.savemgr-actions button:has-text("Load")')
  await win.waitForSelector('.btn-hero', { timeout: 180000 })
  await win.waitForTimeout(2000)
  for (let k = 0; k < 3; k++) { await win.keyboard.press('Escape'); await win.waitForTimeout(200) }

  await win.click('.sidebar-item:has-text("Recruitment")')
  await win.waitForSelector('.subtab:has-text("Shortlist")', { timeout: 15000 })
  const t0 = Date.now()
  await win.click('.subtab:has-text("Shortlist")')
  await win.waitForSelector('.panel-title:has-text("Watching")', { timeout: 30000 })
  await win.waitForSelector('.watching-table, [data-testid="watching-since"]', { timeout: 30000 })
  timings.openList = Date.now() - t0
  await win.waitForTimeout(800)
  const rows = await win.locator('.watching-table tbody tr').count()
  const changed = await win.locator('.watching-table tbody tr[data-changed="1"]').count()
  const since = await win.locator('[data-testid="watching-since"]').innerText().catch(() => '')
  console.log('rows', rows, 'changed', changed, '|', since)
  await snap(win, OLD ? 'old-01-list' : '01-list-opens')
  if (OLD) {
    if (rows === 0) throw new Error('old save: pins did not fold into Watching')
  } else {
    // Column sort: season scoring.
    const t1 = Date.now()
    await win.click('.watching-table th:has-text("Season")')
    await win.waitForTimeout(300)
    timings.sort = Date.now() - t1
    await snap(win, '02-sort-season')
    await win.click('a:has-text("Back to the triage order")')
    await win.waitForTimeout(300)
    // The Gone strip.
    const gone = win.locator('[data-testid="watching-gone"]')
    if (await gone.count()) {
      await gone.locator('summary').click()
      await gone.scrollIntoViewIfNeeded()
      await win.waitForTimeout(400)
      await snap(win, '03-gone-open')
    } else console.log('no gone strip')
    await win.evaluate(() => window.scrollTo(0, 0))
    await win.locator('.watching-table').evaluate((el) => { el.parentElement?.scrollTo?.(0, 0); el.scrollIntoView() })
    // Mark all seen.
    const t2 = Date.now()
    await win.click('button:has-text("Mark all seen")')
    await win.waitForSelector('text=Nothing new since', { timeout: 15000 })
    timings.markSeen = Date.now() - t2
    await win.evaluate(() => window.scrollTo(0, 0))
    await win.waitForTimeout(500)
    await snap(win, '04-after-mark-seen')
    // Profile of the first listed name: Watch + Pin.
    const first = win.locator('.watching-table tbody tr').first().locator('.player-link').first()
    const name = (await first.innerText()).trim()
    await first.click()
    await win.waitForSelector('.pp-watch', { timeout: 15000 })
    await win.waitForTimeout(1200)
    await snap(win, '05-profile-watch-pin')
    console.log('profile', name, await win.locator('.pp-watch').innerText(), '/', await win.locator('.pp-pin').innerText().catch(() => '(no pin)'))
    // Right-click menu on a player link in the list.
    await win.goBack?.().catch(() => {})
    await win.click('.sidebar-item:has-text("Recruitment")')
    await win.click('.subtab:has-text("Search")')
    await win.waitForTimeout(2500)
    const link = win.locator('table tbody tr .player-link').first()
    await link.click({ button: 'right' })
    await win.waitForTimeout(600)
    await snap(win, '06-right-click')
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
