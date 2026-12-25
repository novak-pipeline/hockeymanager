#!/usr/bin/env node
/**
 * card-hitch.mjs - what the first TV card of a match (the bench cam at second 146.3 of the harness game) costs the picture, and which part of
 * it: a new browser profile each time, the same profile again, without its shadow, without its fade, painted once beforehand. Silent.
 *   node scripts/dev/card-hitch.mjs <build dir> [--runs=fresh,again,noshadow,nofade,painted] [--at=142] [--shell=electron: the game's own Chromium instead of the installed Chrome;
 *     a bare window on this page with a folder of its own, not the game and none of its saves]
 */
import { _electron, chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/', file = p.startsWith(lab) ? 'K:/arena-lab/export/' + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, p)
  if (p.includes('..') || !existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const CSS = { noshadow: '.st-bench,.st-bench .rec{box-shadow:none!important}', nocards: '.bc-layer{display:none!important}', nofade: '.st-in,.st-bench .rec{animation:none!important}' }
const made = []; let prof = null
try {
  for (const run of f('runs', 'fresh,again,noshadow,nofade,painted').split(',')) {
    if (run !== 'again') { prof = mkdtempSync(join(tmpdir(), 'card-hitch-')); made.push(prof) }
    let b, page
    if (f('shell', '') === 'electron') {
      const main = join(prof, 'main.cjs')
      writeFileSync(main, `const { app, BrowserWindow } = require('electron'); app.setPath('userData', ${JSON.stringify(join(prof, 'data'))}); app.commandLine.appendSwitch('mute-audio'); app.whenReady().then(() => { new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true } }).loadURL('about:blank') }); app.on('window-all-closed', () => app.quit())`)
      b = await _electron.launch({ executablePath: 'K:/Hockey Game/node_modules/electron/dist/electron.exe', args: [main] })
      page = await b.firstWindow()
      console.log(await b.evaluate(async ({ app }) => { await app.getGPUInfo('complete'); return `electron, chromium ${process.versions.chrome}, folder ${app.getPath('userData')}, graphite ${app.getGPUFeatureStatus().skia_graphite}, all ${JSON.stringify(app.getGPUFeatureStatus())}` }))
    } else {
      b = await chromium.launchPersistentContext(prof, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, viewport: { width: 1920, height: 1080 }, args: ['--mute-audio', '--window-size=1940,1180'] })
      page = b.pages()[0] ?? await b.newPage()
    }
    try {
      await page.addInitScript(() => { for (const [k, v] of [['hockeyMatchRenderer', '3d'], ['hockeyMatchQuality', 'high'], ['hockeyMatchCamera', 'broadcast'], ['hockeyMatchPanel', 'stats'], ['hockeyMatchArtStyle', 'tvBroadcast']]) localStorage.setItem(k, v) })
      await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${f('at', 142)}&pace=0`, { timeout: 120000 })
      await page.waitForFunction(() => !!window.__r3dViewer?.playing, null, { timeout: 120000 })
      if (CSS[run]) await page.addStyleTag({ content: CSS[run] })
      await page.evaluate((paint) => {
        const R = window.__r3dViewer, gl = R.renderer.getContext(), X = gl.getExtension('EXT_disjoint_timer_query_webgl2'), wait = [], loop = R.animLoop, rows = (window.__rows = []); let last = 0
        R.animLoop = function (t) { const t0 = performance.now(), q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, q); loop.call(this, t); gl.endQuery(X.TIME_ELAPSED_EXT)
          const r = { at: R.clockPos, gap: t - last, card: -1, up: !!document.querySelector('.bc-layer .st-bench:not(.try)') }; last = t; r.cut = !!R.camCutFrame; r.loop = performance.now() - t0; performance.mark(`pic ${R.clockPos.toFixed(3)}`); rows.push(r); wait.push([q, r])
          while (wait.length && gl.getQueryParameter(wait[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [w, x] = wait.shift(); x.card = gl.getQueryParameter(w, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(w) } }
        if (paint) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;inset:0;opacity:0.01;pointer-events:none'
          d.innerHTML = '<div class="st-in"><div class="st-bench try" style="--st-team:#ffb81c"><div class="tag"><i class="rec"></i> BENCH CAM</div><div class="body"><div class="bc-face face"><svg viewBox="0 0 100 106"><circle cx="50" cy="38" r="22" fill="#5b6680"/></svg></div><div class="txt">First shift</div></div></div></div>'
          document.querySelector('.bc-layer').appendChild(d); setTimeout(() => d.remove(), 900) }
      }, run === 'painted')
      await page.evaluate(() => {
        const R = window.__r3dViewer, cards = (window.__cards = [])
        new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.closest('.match-stage') && !n.closest('.pb, [class^=pb-]')) cards.push({ i: window.__rows.length, at: R.clockPos, what: `${n.className?.baseVal ?? n.className} ${(n.textContent ?? '').slice(0, 46)}` }) }).observe(document.body, { childList: true, subtree: true })
      })
      const goal = f('goal', '') ? await page.evaluate(() => { const R = window.__r3dViewer, g = R.timeline.goals[0].absT; R.seekFraction((g - 8) / R.timeline.duration); R.play(); return g }) : 0
      if (goal && f('trace', '')) { // (the game's own Chromium: its trace, from 2.2 to 4.2 s after the goal)
        await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, goal + 2.2, { timeout: 60000, polling: 30 })
        await b.evaluate(async ({ contentTracing }) => contentTracing.startRecording({ included_categories: ['toplevel', 'gpu', 'viz', 'cc', 'skia', 'blink', 'blink.user_timing', 'disabled-by-default-skia.gpu', 'disabled-by-default-skia.shaders', 'disabled-by-default-gpu.service', 'gpu.angle'] }))
        await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, goal + 4.2, { timeout: 60000, polling: 30 })
        await b.evaluate(async ({ contentTracing }, to) => contentTracing.stopRecording(to), f('trace'))
      }
      if (goal) await page.waitForTimeout(+f('secs', 40) * 1000); else await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, +f('to', 148), { timeout: 90000, polling: 50 })
      if (f('shot', '')) await page.screenshot({ path: f('shot') })
      const { rows, cards, cam } = await page.evaluate(() => ({ rows: window.__rows, cards: window.__cards, cam: localStorage.getItem('hockeyMatchCamera') + ' ' + innerWidth + 'x' + innerHeight }))
      for (const r of rows.filter((r, i) => i > 3 && r.gap > 110)) console.log(`   LATE ${r.at.toFixed(2)} gap ${r.gap.toFixed(0)} loop ${r.loop.toFixed(0)} card ${r.card.toFixed(0)}${r.cut ? ' camera cut' : ''}`)
      const g = rows.slice(2).map((r) => r.gap).sort((a, b) => a - b), q = (k) => g[Math.floor(g.length * k)]?.toFixed(0), done = new Set()
      console.log(`${run}: ${cam}; ${rows.length} pictures, gap middle ${q(0.5)}, 95% ${q(0.95)}, 99% ${q(0.99)}, most ${g.at(-1)?.toFixed(0)}${goal ? `; goal at ${goal.toFixed(1)}` : ''}`)
      for (const c of cards) { if (done.has(c.i)) continue; done.add(c.i); const near = rows.slice(c.i, c.i + 9).map((r) => r.gap); console.log(`   ${c.at.toFixed(2)} longest after it ${Math.max(...near).toFixed(0).padStart(4)}  ${c.what}`) }
    } catch (e) { console.log(run, 'failed', e.message.slice(0, 200)) } finally { await b.close() }
  }
} finally { server.close(); for (const d of made) try { rmSync(d, { recursive: true, force: true }) } catch { /* the browser may still hold it: a temporary folder */ } }
