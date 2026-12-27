#!/usr/bin/env node
/**
 * hitch-trace.mjs - what the card's own process does in a picture that comes late although the page's thread was idle. The built match
 * screen as late-pictures.mjs opens it, with Chrome's trace on for a few seconds of the match. Silent.
 *   node scripts/dev/hitch-trace.mjs <build dir> --at=138 --from=145.5 --to=147.5 [--out=<trace json>] [--q=<more address>]
 */
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' }
const server = createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/', file = p.startsWith(lab) ? 'K:/arena-lab/export/' + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, p)
  if (p.includes('..') || !existsSync(file)) return r.writeHead(404).end(); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file)) }).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180'] })
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  await page.addInitScript(() => { localStorage.setItem('hockeyMatchRenderer', '3d'); localStorage.setItem('hockeyMatchQuality', 'high'); localStorage.setItem('hockeyMatchCamera', 'broadcast'); localStorage.setItem('hockeyMatchPanel', 'stats'); localStorage.setItem('hockeyMatchArtStyle', 'tvBroadcast') })
  await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${f('at', 138)}${f('q', '&pace=0')}`, { timeout: 180000 })
  await page.waitForFunction(() => !!window.__r3dViewer?.playing, null, { timeout: 180000 })
  await page.evaluate(() => {
    const R = window.__r3dViewer, loop = R.animLoop, gl = R.renderer.getContext(), rows = (window.__rows = []); let calls = {}
    for (const k of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap', 'linkProgram', 'readPixels', 'getError', 'renderbufferStorage', 'renderbufferStorageMultisample', 'fenceSync', 'createVertexArray', 'createTexture', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'getProgramParameter', 'getParameter', 'clientWaitSync']) { const was = gl[k]; gl[k] = function (...a) { calls[k] = (calls[k] ?? 0) + 1; return was.apply(this, a) } }
    const pair = new Set(); window.__pairs = pair // (a program first used with a new set of states is built by the card's driver at that draw)
    R.animLoop = function (t) { calls = {}; performance.mark(`pic ${R.clockPos.toFixed(3)}`); loop.call(this, t); const m = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible).length; rows.push({ t, clock: R.clockPos, calls, men: m, info: { geo: R.renderer.info.memory.geometries, tex: R.renderer.info.memory.textures, tri: R.renderer.info.render.triangles, draws: R.renderer.info.render.calls } }) }
  })
  await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, +f('from', 145.5), { timeout: 120000, polling: 50 })
  await b.startTracing(page, { categories: ['gpu', 'viz', 'cc', 'blink.user_timing', 'toplevel', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.dawn', 'gpu.angle', 'disabled-by-default-gpu.angle', '__metadata', 'skia', 'disabled-by-default-skia', 'disabled-by-default-skia.gpu', 'disabled-by-default-skia.shaders', 'disabled-by-default-skia.gpu.cache', 'blink', 'devtools.timeline', 'loading', 'fonts'] })
  await page.waitForFunction((t) => window.__r3dViewer.clockPos > t, +f('to', 147.5), { timeout: 120000, polling: 50 })
  const buf = await b.stopTracing(), rows = await page.evaluate(() => window.__rows)
  if (f('out', '')) writeFileSync(f('out'), buf)
  const ev = JSON.parse(buf.toString()).traceEvents, name = {}, thr = {}
  for (const e of ev) if (e.ph === 'M') { if (e.name === 'process_name') name[e.pid] = e.args.name; if (e.name === 'thread_name') thr[`${e.pid}:${e.tid}`] = e.args.name }
  const marks = ev.filter((e) => /^pic /.test(e.name)).sort((x, y) => x.ts - y.ts)
  let worst = []; for (let i = 1; i < marks.length; i++) worst.push([(marks[i].ts - marks[i - 1].ts) / 1000, i])
  worst = worst.sort((x, y) => y[0] - x[0]).slice(0, 4)
  for (const [gap, i] of worst) {
    const a = marks[i - 1].ts - 5000, z = marks[i].ts
    console.log(`\n${gap.toFixed(1)} ms after ${marks[i - 1].name}`)
    const row = rows.findIndex((r) => r.clock.toFixed(3) >= marks[i - 1].name.slice(4))
    for (const r of rows.slice(Math.max(0, row - 3), row + 3)) console.log('  ', r.clock.toFixed(3), JSON.stringify(r.calls), JSON.stringify(r.info), 'men', r.men)
    for (const e of ev.filter((e) => e.dur > 3000 && e.ts < z && e.ts + e.dur > a).sort((x, y) => y.dur - x.dur).slice(0, 24)) console.log(`  ${(e.dur / 1000).toFixed(1).padStart(7)} ms from ${((e.ts - marks[i - 1].ts) / 1000).toFixed(1).padStart(6)}  ${name[e.pid]}/${thr[`${e.pid}:${e.tid}`]}  ${e.cat} ${e.name} ${JSON.stringify(e.args ?? {}).slice(0, 160)}`)
  }
} finally { await b.close(); server.close() }
