#!/usr/bin/env node
/**
 * electron-quiet.mjs - ten quiet minutes in the game's own Electron, one start: what the goal card costs the picture (the same goal with the
 * cards and with them hidden, twice in one session, the camera's cuts marked), then Steady against Fastest in turns: late pictures, how often
 * the picture length changes, a real key to the first picture that has it. A bare window on the match screen's page (built with
 * vite.renderer-dev.config.mjs), a folder of its own that is removed after; not the game, no saves. Off every screen, unfocused, muted.
 *   node scripts/dev/electron-quiet.mjs <build dir> [--secs=55] [--rounds=2] [--parts=goal,pace] [--quick=1: a short dry run]
 */
import { _electron } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], quick = f('quick', '') === '1', secs = +f('secs', quick ? 10 : 55), rounds = +f('rounds', quick ? 1 : 2), parts = f('parts', 'goal,pace').split(',')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/', file = p.startsWith(lab) ? 'K:/arena-lab/export/' + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, p)
  if (p.includes('..') || !existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const q = (xs, k) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * k))] : NaN }, n1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-'), T0 = Date.now(), say = (s) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)} s  ${s}`)
const made = [], folder = () => { const d = mkdtempSync(join(tmpdir(), 'electron-quiet-')); made.push(d); return d }
let hz = 0

/** The match screen open at `at`, playing, every picture written down. */
async function open(prof, at, pacing, body) {
  const main = join(prof, 'main.cjs')
  writeFileSync(main, `const { app, BrowserWindow, screen } = require('electron'); app.setPath('userData', ${JSON.stringify(join(prof, 'data'))})
app.whenReady().then(() => { const right = Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width)), k = screen.getPrimaryDisplay().scaleFactor
const w = new BrowserWindow({ x: right + 80, y: 40, width: Math.round(1920 / k), height: Math.round(1080 / k), frame: false, show: false, enableLargerThanScreen: true, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
w.webContents.setAudioMuted(true); w.setOpacity(0); w.setIgnoreMouseEvents(true); w.showInactive(); w.loadURL('about:blank') }); app.on('window-all-closed', () => app.quit())`)
  const app = await _electron.launch({ executablePath: 'K:/Hockey Game/node_modules/electron/dist/electron.exe', args: [main, '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'], env: { ...process.env, HOCKEY_USER_DATA: join(prof, 'data'), HOCKEY_OFFSCREEN: '1', HOCKEY_MUTE: '1' } })
  try {
    const page = await app.firstWindow()
    page.on('pageerror', (e) => say('page error ' + e.message.slice(0, 160)))
    if (!hz) {
      const [v, disp] = await app.evaluate(({ app, screen }) => [`chromium ${process.versions.chrome}, graphite ${app.getGPUFeatureStatus().skia_graphite}`, screen.getAllDisplays().map((d) => `${d.size.width}x${d.size.height} at ${d.displayFrequency} Hz, scale ${d.scaleFactor}`).join('; ')])
      const gaps = await page.evaluate(async () => { const at = []; for (let i = 0; i < 200; i++) at.push(await new Promise((r) => requestAnimationFrame(r))); return at.slice(1).map((t, i) => t - at[i]) })
      hz = 1000 / q(gaps, 0.5); say(`${v}; ${disp}; an empty page here runs at ${hz.toFixed(0)} Hz`)
    }
    await page.addInitScript((pacing) => { for (const [k, v] of [['hockeyMatchRenderer', '3d'], ['hockeyMatchQuality', 'high'], ['hockeyMatchCamera', 'broadcast'], ['hockeyMatchPanel', 'stats'], ['hockeyMatchArtStyle', 'tvBroadcast'], ['hockeyMatchFramePacing', pacing]]) localStorage.setItem(k, v) }, pacing)
    await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${at}`, { timeout: 150000 })
    await page.waitForFunction(() => !!window.__r3dViewer?.playing, null, { timeout: 150000 })
    await page.evaluate(() => {
      const R = window.__r3dViewer, loop = R.animLoop, rows = (window.__rows = []), cards = (window.__cards = []), keys = (window.__keys = []); let last = 0, key = null
      R.animLoop = function (t) { const a = performance.now(), was = R.quality; loop.call(this, t); const e = performance.now(); rows.push({ at: R.clockPos, t, gap: last ? t - last : 0, loop: e - a, cut: !!R.camCutFrame, step: was }); last = t; if (key !== null && R.playing !== key.was) { keys.push(e - key.t); key = null } }
      addEventListener('keydown', (e) => { if (e.code === 'Space') key = { t: e.timeStamp, was: R.playing } }, true)
      new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.closest('.bc-layer')) cards.push({ t: performance.now(), at: R.clockPos, what: `${n.className?.baseVal ?? n.className} ${(n.textContent ?? '').slice(0, 34)}` }) }).observe(document.body, { childList: true, subtree: true })
    })
    return await body(page)
  } finally { await app.close() }
}
const lateOf = (rows) => rows.filter((r, i) => i > 20 && r.gap < 1500 && r.gap > q(rows.slice(Math.max(1, i - 60), i + 60).map((x) => x.gap), 0.5) + Math.max(4, 2000 / hz))
const change = (rows) => { const n = rows.slice(20).map((r) => Math.round((r.gap * hz) / 1000)); return (100 * n.filter((x, i) => i && x !== n[i - 1]).length) / n.length }
try {
  if (parts.includes('goal')) {
    const A = folder(), sum = []
    for (const [run, prof] of [['cards', A], ['hidden', folder()], ['cards, second start', A], ['hidden', folder()]].slice(0, quick ? 2 : 4)) {
      await open(prof, 470, 'fastest', async (page) => {
        if (run === 'hidden') await page.addStyleTag({ content: '.bc-layer{display:none!important}' })
        const goal = await page.evaluate(() => window.__r3dViewer.timeline.goals[0].absT)
        for (const pass of quick ? [1] : [1, 2]) {
          await page.evaluate((s) => { const R = window.__r3dViewer; R.seekFraction(s / R.timeline.duration); R.play() }, goal - 4)
          await page.waitForTimeout(400)
          await page.evaluate(() => { window.__rows.length = window.__cards.length = 0 })
          await page.waitForFunction((t) => window.__r3dViewer.clockPos > t || window.__r3dViewer.clockPos < t - 14, goal + 7, { timeout: 45000, polling: 100 })
          const { rows, cards } = await page.evaluate(() => ({ rows: window.__rows, cards: window.__cards }))
          say(`goal ${goal.toFixed(1)}, ${run}, pass ${pass}: ${rows.length} pictures, middle ${n1(q(rows.map((r) => r.gap), 0.5))} ms, 99% ${n1(q(rows.map((r) => r.gap), 0.99))}`)
          const marks = [...cards.map((c) => ({ t: c.t, what: `card ${c.what}`, at: c.at })), ...rows.filter((r) => r.cut).map((r) => ({ t: r.t, what: 'CAMERA CUT', at: r.at }))].sort((x, y) => x.t - y.t)
          let before = -1e9
          for (const m of marks) { if (m.t - before < 60 && m.what !== 'CAMERA CUT') continue; before = m.t
            const near = rows.filter((r) => r.t > m.t - 5 && r.t < m.t + 400), worst = near.sort((x, y) => y.gap - x.gap)[0]
            console.log(`          ${m.at.toFixed(2)} ${m.what.padEnd(52)} longest in the 0.4 s after: ${n1(worst?.gap)} ms (${n1((worst?.t ?? 0) - m.t)} ms after it, loop of that picture ${n1(worst?.loop)})`)
            if (/lt|lower|GOAL/i.test(m.what)) sum.push(`${run} pass ${pass} ${m.at.toFixed(1)}: ${n1(worst?.gap)}`) }
          for (const r of lateOf(rows)) console.log(`          LATE ${r.at.toFixed(2)} ${n1(r.gap)} ms`)
        }
      }).catch((e) => say(`${run} failed: ${e.message.slice(0, 160)}`))
    }
    say('goal cards, longest picture after: ' + sum.join(' | '))
  }
  if (parts.includes('pace')) {
    const all = { steady: [], fastest: [] }, P = folder()
    for (let i = 0; i < rounds; i++) for (const pacing of i % 2 ? ['fastest', 'steady'] : ['steady', 'fastest']) await open(P, 80, pacing, async (page) => {
      await page.waitForTimeout(quick ? 2000 : 5000)
      await page.evaluate(() => { window.__rows.length = 0 }); await page.waitForTimeout(secs * 1000)
      const { rows, share, on } = await page.evaluate(() => ({ rows: window.__rows.slice(), share: window.__r3dViewer.steady.share, on: window.__r3dViewer.steadyPace }))
      // (a real key: Space, pause and play in turns, at uneven moments)
      for (let k = 0; k < (quick ? 8 : 30); k++) { await page.keyboard.press('Space'); await page.waitForTimeout(90 + ((k * 37) % 61)) }
      const keys = await page.evaluate(() => window.__keys), late = lateOf(rows), g = rows.map((r) => r.gap), min = g.reduce((a, x) => a + x, 0) / 60000
      const r = { fps: rows.length / min / 60, late: late.length / min, change: change(rows), p99: q(g, 0.99), most: q(g, 1), key: q(keys, 0.5), key95: q(keys, 0.95) }
      all[pacing].push(r)
      say(`${pacing.padEnd(7)} (on ${on}, share ${share}): ${n1(r.fps)} pictures/s, late ${n1(r.late)} a minute, length changes ${n1(r.change)}%, 99% ${n1(r.p99)} ms, most ${n1(r.most)}; key to picture middle ${n1(r.key)}, 95% ${n1(r.key95)} ms (${keys.length} keys)`)
    }).catch((e) => say(`${pacing} failed: ${e.message.slice(0, 160)}`))
  }
} finally { server.close(); await new Promise((r) => setTimeout(r, 1500)); for (const d of made) try { rmSync(d, { recursive: true, force: true }) } catch { console.log('could not remove', d) } }
