#!/usr/bin/env node
/**
 * open-freeze.mjs - what blocks the page while a match opens, in the game's own Electron (a bare window off screen, muted, a folder of its own;
 * not the game, no saves). From the match screen's first moment to a picture that plays: every task over 50 ms, how long a hover would have
 * waited (a timer every 25 ms), and V8's profile of it. The harness plays the game in the page first, as the worker does in the game: not counted.
 *   node scripts/dev/open-freeze.mjs <build dir> [--out=<folder>] [--profile=0] [--shot=<seconds,...>: pictures of the opening]
 */
import { _electron } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], out = f('out', join(tmpdir(), 'open-freeze')); mkdirSync(out, { recursive: true })
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/', file = p.startsWith(lab) ? 'K:/arena-lab/export/' + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, p)
  if (p.includes('..') || !existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const prof = mkdtempSync(join(tmpdir(), 'electron-quiet-')), main = join(prof, 'main.cjs')
writeFileSync(main, `const { app, BrowserWindow, screen } = require('electron'); app.setPath('userData', ${JSON.stringify(join(prof, 'data'))})
app.whenReady().then(() => { const right = Math.max(...screen.getAllDisplays().map((d) => d.bounds.x + d.bounds.width)), k = screen.getPrimaryDisplay().scaleFactor
const w = new BrowserWindow({ x: right + 80, y: 40, width: Math.round(1920 / k), height: Math.round(1080 / k), frame: false, show: false, enableLargerThanScreen: true, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } })
w.webContents.setAudioMuted(true); w.setOpacity(0); w.setIgnoreMouseEvents(true); w.showInactive(); w.loadURL('about:blank') }); app.on('window-all-closed', () => app.quit())
setInterval(() => { try { process.kill(${process.pid}, 0) } catch { app.exit() } }, 2000)`)
const app = await _electron.launch({ executablePath: 'K:/Hockey Game/node_modules/electron/dist/electron.exe', args: [main, '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] })
try {
  const page = await app.firstWindow(), W = { timeout: 400000 }
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  await page.addInitScript(() => {
    for (const [k, v] of [['hockeyMatchRenderer', '3d'], ['hockeyMatchQuality', 'high'], ['hockeyMatchCamera', 'broadcast'], ['hockeyMatchPanel', 'stats'], ['hockeyMatchArtStyle', 'tvBroadcast']]) localStorage.setItem(k, v)
    window.__tasks = []; window.__waits = []; window.__t0 = 0; window.__ready = 0
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__tasks.push([e.startTime, e.duration]) }).observe({ entryTypes: ['longtask'] })
    let last = performance.now(); setInterval(() => { const n = performance.now(); if (n - last > 60) window.__waits.push([last, n - last - 25]); last = n }, 25)
    new MutationObserver(() => { if (!window.__t0 && document.querySelector('.match-canvas')) window.__t0 = performance.now(); if (!window.__ready && document.querySelector('.match-canvas canvas') && window.__r3dViewer && !document.querySelector('.match-loading')) window.__ready = performance.now() }).observe(document, { childList: true, subtree: true })
  })
  const cdp = await page.context().newCDPSession(page)
  if (f('profile', '1') === '1') { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start') }
  await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=0`, W)
  await page.waitForFunction(() => window.__t0 > 0, null, { ...W, polling: 20 })
  for (const s of f('shot', '').split(',').filter(Boolean)) { await page.waitForFunction((s) => performance.now() > window.__t0 + s * 1000, +s, { ...W, polling: 20 }); await page.screenshot({ path: join(out, `open-${s}.png`), timeout: 120000 }) }
  await page.waitForFunction(() => window.__ready > 0 && window.__r3dViewer, null, W); await page.waitForTimeout(6000)
  if (f('profile', '1') === '1') { const { profile } = await cdp.send('Profiler.stop'); writeFileSync(join(out, 'open.cpuprofile'), JSON.stringify(profile)) }
  const r = await page.evaluate(() => ({ t0: window.__t0, ready: window.__ready, tasks: window.__tasks, waits: window.__waits, now: performance.now(), marks: performance.getEntriesByType('mark').map((m) => [m.name, m.startTime]) }))
  const s = (t) => ((t - r.t0) / 1000).toFixed(2), after = r.tasks.filter(([t, d]) => t + d > r.t0)
  console.log(`match screen up at 0, the 3D in it at ${s(r.ready)} s; blocked ${(after.reduce((a, [, d]) => a + d, 0) / 1000).toFixed(1)} s in ${after.length} tasks over 50 ms, longest ${Math.max(0, ...after.map((x) => x[1])).toFixed(0)} ms; a hover waits at most ${Math.max(0, ...r.waits.filter(([t]) => t > r.t0).map((x) => x[1])).toFixed(0)} ms`)
  for (const [t, d] of after.filter((x) => x[1] > 150)) console.log(`   ${s(t).padStart(6)} s  ${d.toFixed(0)} ms`)
  for (const [n, t] of r.marks) if (t >= r.t0 - 1) console.log(`   mark ${s(t).padStart(6)} s  ${n}`)
} finally { await app.close(); server.close(); await new Promise((r) => setTimeout(r, 1500)); try { rmSync(prof, { recursive: true, force: true }) } catch { console.log('could not remove', prof) } }
