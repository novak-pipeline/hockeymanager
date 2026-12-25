#!/usr/bin/env node
/**
 * late-pictures.mjs - which single pictures of a long stretch of a match come late or uneven, and what was going on in each. The built
 * match screen, as app-frames.mjs opens it (same build, fictional league, no save touched), left to play by the screen's own clock. Silent.
 *   node scripts/dev/late-pictures.mjs <build dir> [--at=80, or goal: 25 s before the first one] [--mins=5] [--hz=240] [--panel=stats|feed|closed] [--quality=high] [--cam=broadcast|director]
 *     [--told=0: the picture tells React nothing] [--out=<json>] [--pace=<json>: the picture lengths, ms, of the choppiest 30 s, for the
 *     meters' own --pace=] and, to try one thing at a time: [--steady=0: without the even pace, steadyPace.ts]
 *     (climbs and curve: branch job4-quiet only) [--climbs=1: the automatic quality may go up again, with --quality=auto] [--curve=1: the free puck, puckCurve.ts] [--clock=0: the scoreboard sent whole]
 * gap = from this picture to the one before; steps = that in refreshes of the screen; a picture is late when it took two refreshes and
 * 4 ms more than the middle one of the second round it. Beside each: the loop's own ms, told (the listener React hangs on), after
 * (everything else on the page's thread before the next picture: React's commit, timers, messages), KB sent to textures, programs
 * linked, MB of memory given back (garbage collection), the clock and the camera's cut.
 */
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dir = process.argv[2], hz = +f('hz', 240), LAB = `${(process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/')}/export/`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/'
  const file = p.startsWith(lab) ? LAB + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, normalize(p))
  if (p.includes('..') || !existsSync(file)) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1940,1180', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
try {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  await page.addInitScript(([quality, panel, cam]) => {
    for (const [k, v] of [['hockeyMatchArtStyle', 'tvBroadcast'], ['hockeyMatchQuality', quality], ['hockeyMatchRenderer', '3d'], ['hockeyMatchPanel', panel], ['hockeyMatchCamera', cam]]) localStorage.setItem(k, v)
  }, [f('quality', 'high'), f('panel', 'stats'), f('cam', 'broadcast')])
  await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${f('at', '80') === 'goal' ? 80 : f('at', 80)}${f('steady', '1') === '0' ? '&pace=0' : ''}${f('q', '')}`, { timeout: 180000 })
  if (f('at', '') === '0') await page.getByText('Full Game', { exact: false }).first().click({ timeout: 120000 })
  await page.waitForFunction(() => !!document.querySelector('.match-canvas canvas') && !!window.__r3dViewer?.playing, null, { timeout: 180000 })
  if (f('at', '') === 'goal') console.log(`from 25 s before the goal at second ${await page.evaluate(() => { const R = window.__r3dViewer, g = R.timeline.goals[0].absT; R.seekFraction((g - 25) / R.timeline.duration); R.play(); return g.toFixed(1) })}`)
  await page.waitForTimeout(6000)
  await page.evaluate(([mute, steady, climbs, curve, whole]) => {
    const R = window.__r3dViewer, gl = R.renderer.getContext(), rows = (window.__rows = [])
    if (steady) R.steadyPace = true
    if (climbs) R.qualityClimbs = true
    if (curve) R.timeline.puckCurve = true
    if (whole) R.arena.board.renderer = null
    let row = { kb: 0, prog: 0, told: 0 }, endAt = 0
    const told = R.listener
    R.listener = (v) => { const t = performance.now(); if (!mute) told(v); row.told = performance.now() - t }
    for (const k of ['texImage2D', 'texSubImage2D', 'texStorage2D']) { const was = gl[k]; gl[k] = function (...a) { const s = a[a.length - 1]; row.kb += s?.byteLength ? s.byteLength / 1024 : s?.width ? (s.width * s.height) / 256 : 0; return was.apply(this, a) } }
    const link = gl.linkProgram; gl.linkProgram = function (p) { row.prog++; return link.call(this, p) }
    // (a task of its own after each picture: what is left of the thread's time until then is React and whatever else had waited)
    const ch = new MessageChannel(); let last = null
    ch.port1.onmessage = () => { if (last) last.after = performance.now() - endAt }
    const loop = R.animLoop
    R.animLoop = function (t) {
      const r = (row = { t, kb: 0, prog: 0, told: 0, after: 0 }), a = performance.now()
      r.wait = a - t
      loop.call(this, t)
      endAt = performance.now()
      r.ms = endAt - a; r.heap = performance.memory.usedJSHeapSize / 1048576; r.clock = R.clockPos; r.cut = !!R.camCutFrame; r.step = R.quality
      const m = R.homePoses[1]; r.x = m.rig.root.position.x; r.z = m.rig.root.position.z; r.px = R.puckMesh.position.x; r.pz = R.puckMesh.position.z
      rows.push(r); last = r; ch.port2.postMessage(0)
    }
  }, [f('told', '1') === '0', f('steady', '1') === '1', f('climbs', '0') === '1', f('curve', '0') === '1', f('clock', '1') === '0'])
  const all = []
  // (read once, at the end: reading every 10 s made a late picture of its own each time)
  await page.waitForTimeout(+f('mins', 5) * 60000); all.push(...await page.evaluate(() => window.__rows))
  const q = (xs, p) => { const s = [...xs].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0 }
  all.forEach((r, i) => { r.gap = i ? r.t - all[i - 1].t : 0; r.gc = i ? Math.max(0, all[i - 1].heap - r.heap) : 0 })
  const g = all.slice(1).map((r) => r.gap), steps = new Map()
  for (const x of g) { const n = Math.round((x * hz) / 1000); steps.set(n, (steps.get(n) ?? 0) + 1) }
  console.log(`${all.length} pictures, ${(1000 / (g.reduce((a, x) => a + x, 0) / g.length)).toFixed(1)} a second; gap ms median ${q(g, 0.5).toFixed(1)}, 95% ${q(g, 0.95).toFixed(1)}, 99% ${q(g, 0.99).toFixed(1)}, 99.9% ${q(g, 0.999).toFixed(1)}, most ${q(g, 1).toFixed(1)}; quality step ${all[0].step} to ${all.at(-1).step}`)
  console.log(`refreshes a picture stood (${hz} Hz): ${[...steps].sort((x, y) => x[0] - y[0]).map(([n, c]) => `${n}: ${((100 * c) / g.length).toFixed(1)}%`).join(', ')}; changed from one picture to the next ${((100 * g.slice(1).filter((x, i) => Math.round((x * hz) / 1000) !== Math.round((g[i] * hz) / 1000)).length) / g.length).toFixed(0)}%`)
  // what the pictures were asked to show against the time that really passed: only the renderer's own clock can be wrong here
  const off = all.slice(1).map((r, i) => r.clock - all[i].clock - r.gap / 1000).filter((x) => Math.abs(x) < 1)
  console.log(`match clock against the screen's, per picture: 95% within ${(1000 * q(off.map(Math.abs), 0.95)).toFixed(2)} ms, 99% ${(1000 * q(off.map(Math.abs), 0.99)).toFixed(2)} ms`)
  for (const [n, k] of [['loop', 'ms'], ['told', 'told'], ['after', 'after'], ['wait before it began', 'wait']]) console.log(`${n.padEnd(22)} ms median ${q(all.map((r) => r[k]), 0.5).toFixed(2)}, 95% ${q(all.map((r) => r[k]), 0.95).toFixed(2)}, 99% ${q(all.map((r) => r[k]), 0.99).toFixed(2)}, most ${q(all.map((r) => r[k]), 1).toFixed(1)}`)
  const late = all.filter((r, i) => i > 30 && r.gap > q(all.slice(Math.max(1, i - 60), i + 60).map((x) => x.gap), 0.5) + Math.max(4, 2000 / hz))
  console.log(`late: ${late.length}, ${(late.length / (g.reduce((a, x) => a + x, 0) / 60000)).toFixed(1)} a minute; the 40 worst (the numbers are those of the picture BEFORE it, whose work made it late):`)
  console.log('   gap   loop   told  after  tex KB  prog  GC MB  match s  cut')
  for (const r of late.sort((x, y) => y.gap - x.gap).slice(0, 40)) { const w = all[all.indexOf(r) - 1]; console.log([r.gap, w.ms, w.told, w.after, w.kb, w.prog, r.gc, r.clock].map((x, i) => x.toFixed(i === 4 || i === 5 ? 0 : 1).padStart(i < 4 ? 6 : 7)).join(' ') + (r.cut || w.cut ? '  cut' : '')) }
  if (f('out', '')) writeFileSync(f('out'), JSON.stringify(all))
  if (f('pace', '')) {
    // choppiest: the half minute whose pictures differ most from the one before, in ms a second
    const rough = all.map((r, i) => (i > 1 ? Math.abs(r.gap - all[i - 1].gap) : 0))
    let best = { sum: -1, from: 1, to: all.length }
    for (let i = 1, j = 1, sum = 0; j < all.length; j++) {
      sum += rough[j]
      while (all[j].t - all[i].t > 30000) sum -= rough[i++]
      if (sum > best.sum) best = { sum, from: i, to: j + 1 }
    }
    const ms = all.slice(best.from, best.to).map((r) => +r.gap.toFixed(3)).filter((x) => x > 0 && x < 1000)
    writeFileSync(f('pace'), JSON.stringify({ ms }))
    console.log(`choppiest half minute: match second ${all[best.from].clock.toFixed(1)}, ${ms.length} pictures, in ${f('pace')}`)
  }
} finally { await b.close(); server.close() }
