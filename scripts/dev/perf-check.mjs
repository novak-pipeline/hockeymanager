/**
 * Performance on an average PC (docs/PERF.md): the BUILT app, a mid-season save, and three numbers — how long a
 * simulated day takes from the click until the buttons come back, how long a screen switch takes (to first paint and
 * until the screen stops changing), and how much memory the game holds. `--avg` runs it as an average PC would:
 * every game process pinned to 4 logical CPUs at below-normal priority, and the page's CPU slowed 2x through the
 * DevTools protocol.
 *
 *   npx electron-vite build
 *   node scripts/dev/perf-check.mjs --save=<mid-season autosave.json> --out=<dir> [--avg] [--days=12] [--rounds=2]
 *
 * SAFETY: HOCKEY_USER_DATA=<out>/userdata-*, off-screen (HOCKEY_OFFSCREEN=1), muted (--mute-audio, HOCKEY_MUTE=1);
 * the real saves folder is fingerprinted before and checked after. One app at a time.
 */
import { _electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const arg = (k, d) => {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : d
}
const OUT = arg('out', join(root, '.cache', 'perf-check'))
const SAVE = arg('save', '')
const AVG = process.argv.includes('--avg')
const DAYS = Number(arg('days', '12'))
const ROUNDS = Number(arg('rounds', '2'))
if (!existsSync(join(root, 'out', 'main', 'index.js'))) { console.error('no build (npx electron-vite build)'); process.exit(2) }
if (!SAVE || !existsSync(SAVE)) { console.error('--save=<autosave.json> (a gzipped mid-season save) is required'); process.exit(2) }

const APPDATA = process.env.APPDATA ?? join(process.env.USERPROFILE ?? '', 'AppData', 'Roaming')
const REAL_SAVES = join(APPDATA, 'hockey-manager', 'saves')
const sha1 = (f) => createHash('sha1').update(readFileSync(f)).digest('hex')
const fingerprint = () => Object.fromEntries((existsSync(REAL_SAVES) ? readdirSync(REAL_SAVES) : []).map((f) => [f, sha1(join(REAL_SAVES, f))]))

mkdirSync(OUT, { recursive: true })
const before = fingerprint()
const userData = join(OUT, `userdata-${Date.now()}`)
mkdirSync(join(userData, 'saves'), { recursive: true })
copyFileSync(SAVE, join(userData, 'saves', 'autosave.json'))
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }
const p90 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : null }
const r0 = (x) => (x == null ? null : Math.round(x))

const app = await _electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--mute-audio'],
  cwd: root,
  env: { ...process.env, HOCKEY_USER_DATA: userData, HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' },
})
const result = { mode: AVG ? 'average PC (4 logical CPUs, below-normal priority, page CPU 2x slower)' : 'this PC, no limits', machine: null, load: {}, simDay: {}, sim7: {}, screens: [], memory: {} }
let code = 0

async function metrics() {
  const m = await app.evaluate(({ app }) => app.getAppMetrics().map((p) => ({ pid: p.pid, type: p.type, ws: p.memory.workingSetSize, priv: p.memory.privateBytes ?? null })))
  return m
}
async function memory(label) {
  const m = await metrics()
  const byType = {}
  for (const p of m) byType[p.type] = (byType[p.type] ?? 0) + Math.round(p.ws / 1024)
  // The page's JS heap after a full garbage collection (what it really holds), through the DevTools protocol.
  await cdp.send('HeapProfiler.collectGarbage').catch(() => undefined)
  const hu = await cdp.send('Runtime.getHeapUsage').catch(() => null)
  const heap = hu ? Math.round(hu.usedSize / 1048576) : null
  const m2 = await metrics()
  const byType2 = {}
  for (const p of m2) byType2[p.type] = (byType2[p.type] ?? 0) + Math.round(p.ws / 1024)
  result.memory[label] = { totalMB: Object.values(byType).reduce((a, b) => a + b, 0), byTypeMB: byType, afterGcTotalMB: Object.values(byType2).reduce((a, b) => a + b, 0), pageHeapAfterGcMB: heap }
  console.log(`  memory ${label}: ${result.memory[label].totalMB} MB (${JSON.stringify(byType)}); after GC ${result.memory[label].afterGcTotalMB} MB, page JS heap ${heap} MB`)
}
function limit(pids) {
  // Windows: 4 logical CPUs (mask 0xF) and below-normal priority for every game process.
  const ps = `foreach($id in @(${pids.join(',')})){ try { $p = Get-Process -Id $id -ErrorAction Stop; $p.ProcessorAffinity = 15; $p.PriorityClass = 'BelowNormal' } catch {} }`
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore' })
}
async function closeModals() {
  for (let i = 0; i < 4; i++) {
    const open = await win.evaluate(() => !!document.querySelector('[aria-modal="true"], .modal-backdrop'))
    if (!open) return
    await win.keyboard.press('Escape')
    await pause(250)
    const ghost = win.locator('.modal-backdrop button.btn-ghost').first()
    if (await ghost.count()) await ghost.click({ timeout: 1000 }).catch(() => undefined)
  }
}

/** Click a sim button; ms until it is enabled again (the day is simulated and the screen has the new data). */
async function simOnce(label) {
  return win.evaluate(async (lab) => {
    const btn = [...document.querySelectorAll('.sim-secondary button')].find((b) => b.textContent.trim() === lab)
    if (!btn || btn.disabled) return { ms: null, why: 'button missing or disabled' }
    const date0 = document.querySelector('.topnav-date-main')?.textContent
    const t0 = performance.now()
    btn.click()
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    let sawBusy = false
    while (performance.now() - t0 < 120000) {
      await frame()
      const b = [...document.querySelectorAll('.sim-secondary button')].find((x) => x.textContent.trim() === lab)
      if (b?.disabled) sawBusy = true
      if (sawBusy && b && !b.disabled) break
      if (document.querySelector('[aria-modal="true"]') && performance.now() - t0 > 400) break
    }
    await frame(); await frame()
    return { ms: performance.now() - t0, date0, date1: document.querySelector('.topnav-date-main')?.textContent, modal: !!document.querySelector('[aria-modal="true"]') }
  }, label)
}

/** Click a sidebar item; ms to the first painted frame, and until the main pane stops changing for 300 ms. */
async function switchTo(i) {
  return win.evaluate(async (idx) => {
    const items = [...document.querySelectorAll('.sidebar-item')]
    const it = items[idx]
    if (!it) return null
    const label = it.getAttribute('title') || it.textContent.trim()
    const main = document.querySelector('.app-right') ?? document.body
    let last = performance.now()
    const mo = new MutationObserver(() => { last = performance.now() })
    mo.observe(main, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] })
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const t0 = performance.now()
    last = t0
    it.click()
    await frame(); await frame()
    const paint = performance.now() - t0
    while (performance.now() - last < 300 && performance.now() - t0 < 15000) await frame()
    mo.disconnect()
    return { label, paintMs: paint, settledMs: last - t0 }
  }, i)
}

let win
let cdp
try {
  win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => { for (const bw of BrowserWindow.getAllWindows()) { bw.webContents.setAudioMuted(true); bw.setContentSize(1600, 900) } })
  await win.waitForSelector('.title-menu', { timeout: 90000 })
  result.machine = await app.evaluate(() => { const os = process.getSystemVersion?.(); return { os, electron: process.versions.electron } })
  cdp = await app.context().newCDPSession(win)
  if (AVG) {
    limit((await metrics()).map((p) => p.pid))
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 2 })
    console.log('  limits on: 4 logical CPUs, below-normal priority, page CPU 2x')
  }
  await pause(1000)
  await memory('title')

  // Load: Continue on the title → the career's shell is up and the dashboard has its data.
  const t0 = Date.now()
  await win.locator('.mt-hero-continue, button:has-text("Continue")').first().click()
  await win.waitForSelector('.topnav .topnav-date-main', { timeout: 180000 })
  await win.waitForFunction(() => !/—/.test(document.querySelector('.topnav-date-main')?.textContent ?? '—'), null, { timeout: 180000 })
  result.load.continueToShellMs = Date.now() - t0
  console.log(`  load: ${result.load.continueToShellMs} ms`)
  if (AVG) limit((await metrics()).map((p) => p.pid)) // processes started since (the worker's utility, GPU)
  await pause(1500)
  await closeModals()
  await memory('career open')

  // Screens: every sidebar destination, ROUNDS times (the first visit builds the screen; later ones are what you feel).
  const n = await win.locator('.sidebar-item').count()
  const visits = {}
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 0; i < n; i++) {
      await closeModals()
      const r = await switchTo(i)
      if (!r) continue
      ;(visits[r.label] ??= []).push(r)
    }
  }
  for (const [label, rs] of Object.entries(visits)) {
    result.screens.push({ screen: label, firstPaintMs: r0(rs[0].paintMs), firstSettledMs: r0(rs[0].settledMs), againPaintMs: r0(median(rs.slice(1).map((x) => x.paintMs))), againSettledMs: r0(median(rs.slice(1).map((x) => x.settledMs))) })
  }
  result.screens.sort((a, b) => b.firstSettledMs - a.firstSettledMs)
  console.log('  slowest screens:', result.screens.slice(0, 6).map((s) => `${s.screen} ${s.firstSettledMs}/${s.againSettledMs} ms`).join(', '))
  await memory('after visiting every screen')

  // Sim day, from Home (the screen most players sim from).
  await win.evaluate(() => document.querySelector('.sidebar-item')?.click())
  await pause(800)
  console.log('  overlay on Home:', await win.evaluate(() => [...document.querySelectorAll('.app-right > div')].filter((d) => getComputedStyle(d).position === 'fixed' || getComputedStyle(d).position === 'absolute').map((d) => d.className).join(' | ')))
  const days = []
  for (let d = 0; d < DAYS; d++) {
    await closeModals()
    const r = await simOnce('Sim day')
    if (r.ms == null) { console.log('  sim day skipped:', r.why); break }
    days.push(r)
    console.log(`  sim day ${r.date0} → ${r.date1}: ${r0(r.ms)} ms${r.modal ? ' (a window opened)' : ''}`)
  }
  const dms = days.filter((x) => !x.modal).map((x) => x.ms)
  result.simDay = { n: dms.length, medianMs: r0(median(dms)), p90Ms: r0(p90(dms)), maxMs: r0(Math.max(...dms)), from: days[0]?.date0, to: days.at(-1)?.date1 }
  const weeks = []
  for (let w = 0; w < 2; w++) {
    await closeModals()
    const r = await simOnce('+7d')
    if (r.ms == null) break
    weeks.push(r)
    console.log(`  +7d ${r.date0} → ${r.date1}: ${r0(r.ms)} ms${r.modal ? ' (a window opened)' : ''}`)
  }
  result.sim7 = { runs: weeks.map((w) => ({ from: w.date0, to: w.date1, ms: r0(w.ms), stoppedByWindow: w.modal })) }
  await memory(`after ${DAYS} days and 2 weeks`)
} catch (err) {
  console.error(err)
  code = 1
} finally {
  writeFileSync(join(OUT, `perf-${AVG ? 'avg' : 'full'}.json`), `${JSON.stringify(result, null, 2)}\n`)
  console.log(`  wrote ${join(OUT, `perf-${AVG ? 'avg' : 'full'}.json`)}`)
  await app.close().catch(() => undefined)
  const after = fingerprint()
  if (JSON.stringify(before) !== JSON.stringify(after)) { console.error('REAL SAVES CHANGED'); code = 3 }
  else console.log('real saves untouched')
}
process.exit(code)
