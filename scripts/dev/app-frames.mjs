#!/usr/bin/env node
/**
 * app-frames.mjs - what the match screen itself adds to the 3D picture, and whether its frames come evenly: the REAL MatchViewer
 * (release React, overlays, score bug, labels, commentary) in a production build, a fictional league, no save touched. Silent.
 *   NODE_ENV=production node ../../../node_modules/vite/bin/vite.js build --config scripts/dev/vite.renderer-dev.config.mjs --outDir <dir>
 *   node scripts/dev/app-frames.mjs <dir>[,<older build>] [--at=80] [--rounds=4] [--secs=3] [--panel=closed|stats|feed] [--quality=high]
 *     [--size=1920x1080] [--parts=all,...] [--profile=1] [--slow=1: what the slowest tenth of the pictures spend more on than the middle ones]
 * Parts, played in turns in one match so that a busy PC hits them alike: all = as it is; quiet = the picture tells the screen nothing
 * (no React); bare = quiet and nothing drawn over the picture (no overlays, no name plates).
 * Gaps are between pictures (what the eye gets); work = the picture's own loop; js, style, layout = the page's, all per picture.
 */
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const dirs = process.argv[2].split(','), secs = +f('secs', 3), parts = f('parts', 'all,quiet,bare').split(','), [w, h] = f('size', '1920x1080').split('x').map(Number)
const LAB = `${(process.env.ARENA_LAB || 'K:/arena-lab').replace(/\\/g, '/')}/export/`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0 }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', `--window-size=${w + 20},${h + 100}`, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] })
for (const dir of dirs) {
  const server = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname), lab = '/@fs/K:/arena-lab/export/'
    const file = p.startsWith(lab) ? LAB + p.slice(lab.length).replace(/[\\/]/g, '') : join(dir, normalize(p))
    if (p.includes('..') || !existsSync(file)) { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
  }).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  const page = await b.newPage({ viewport: { width: w, height: h } })
  page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 200)))
  await page.addInitScript(([quality, panel]) => {
    for (const [k, v] of [['hockeyMatchArtStyle', 'tvBroadcast'], ['hockeyMatchQuality', quality], ['hockeyMatchRenderer', '3d'], ['hockeyMatchPanel', panel], ['hockeyMatchCamera', 'broadcast']]) localStorage.setItem(k, v)
  }, [f('quality', 'high'), f('panel', 'closed')])
  await page.goto(`http://127.0.0.1:${server.address().port}/dev/broadcast-harness.html?r=3d&seed=3&days=0&fixture=3&at=${f('at', 80)}`, { timeout: 180000 })
  await page.waitForFunction(() => !!document.querySelector('.match-canvas canvas') && !!window.__r3dViewer?.playing, null, { timeout: 180000 })
  await page.waitForTimeout(6000)
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable')
  const info = await page.evaluate(() => {
    const R = window.__r3dViewer, was = R.animLoop.bind(R), told = R.listener
    window.__f = { at: [], ms: [], told: [] }
    R.listener = (v) => { const t = performance.now(); told(v); window.__f.told.push(performance.now() - t) }
    const loud = R.listener
    R.animLoop = (t) => { const a = performance.now(); was(t); window.__f.at.push(t); window.__f.ms.push(performance.now() - a) }
    const css = document.head.appendChild(document.createElement('style'))
    window.__part = (p) => { R.listener = p === 'all' ? loud : () => {}; css.textContent = p === 'bare' ? '.bc-layer, .st-in, .match-canvas canvas ~ canvas { display: none !important }' : ''; for (const k in window.__f) window.__f[k].length = 0 }
    const c = R.renderer.domElement
    return `picture ${c.width}x${c.height} of ${innerWidth}x${innerHeight}, step ${R.quality}, canvases ${document.querySelectorAll('.match-canvas canvas').length}, elements ${document.querySelectorAll('*').length}`
  })
  console.log(`== ${dir.split(/[\\/]/).pop()}: ${info}`)
  if (f('profile', '')) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }) }
  const sum = Object.fromEntries(parts.map((p) => [p, { gap: [], ms: [], told: [], m: {}, n: 0, uneven: 0 }]))
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  for (let r = 0; r < +f('rounds', 4); r++) for (let k = 0; k < parts.length; k++) {
    const p = parts[(k + r) % parts.length], s = sum[p]
    await page.evaluate((p) => window.__part(p), p); await page.waitForTimeout(200)
    await page.evaluate(() => { for (const k in window.__f) window.__f[k].length = 0 })
    const m0 = await metrics(); await page.waitForTimeout(secs * 1000)
    const [d, m1] = [await page.evaluate(() => window.__f), await metrics()]
    const gap = d.at.slice(1).map((t, i) => t - d.at[i])
    s.gap.push(...gap); s.ms.push(...d.ms); s.told.push(...d.told); s.n += d.at.length
    s.uneven += gap.slice(1).filter((g, i) => Math.abs(g - gap[i]) > 6).length
    for (const n of ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration']) s.m[n] = (s.m[n] ?? 0) + m1[n] - m0[n]
  }
  for (const p of parts) {
    const s = sum[p], per = (n) => ((s.m[n] * 1000) / s.n).toFixed(2)
    console.log(`${p.padEnd(6)} ${(1000 / (s.gap.reduce((a, x) => a + x, 0) / s.gap.length)).toFixed(1)} a second | gap median ${q(s.gap, 0.5).toFixed(1)} 95% ${q(s.gap, 0.95).toFixed(1)} 99% ${q(s.gap, 0.99).toFixed(1)} most ${q(s.gap, 1).toFixed(0)} | step in gap > 6 ms: ${((100 * s.uneven) / s.n).toFixed(0)}% | work ${q(s.ms, 0.5).toFixed(1)} (95% ${q(s.ms, 0.95).toFixed(1)}), telling ${q(s.told, 0.5).toFixed(2)} | page: task ${per('TaskDuration')} js ${per('ScriptDuration')} style ${per('RecalcStyleDuration')} layout ${per('LayoutDuration')}`)
  }
  if (f('slow', '')) {
    await page.evaluate(() => {
      const R = window.__r3dViewer, rows = (window.__rows = []); let row = {}
      const time = (o, k, name) => { const was = o?.[k]; if (typeof was !== 'function') return; o[k] = function (...a) { const t = performance.now(); try { return was.apply(this, a) } finally { row[name] = (row[name] ?? 0) + performance.now() - t } } }
      for (const k of ['renderAt', 'syncSide', 'updateOfficials', 'updateBench', 'updateArena', 'updateCamera', 'updateMarkers', 'drawLabels', 'emit', 'renderReflection', 'worldMatrices', 'cullBench', 'updateGoalie']) time(R, k, k)
      for (const p of R.composer.passes) time(p, 'render', `pass ${p.constructor.name}`)
      time(R.composer, 'render', 'composer'); time(R.renderer.shadowMap, 'render', 'shadows')
      for (const u of ['atlasUp', 'benchUp', 'benchOwnerUp', 'ownerAtlasUp']) time(R[u], 'flush', u)
      for (const c of R.cloth ?? []) time(c, 'step', 'cloth')
      const loop = R.animLoop; R.animLoop = (t) => { row = {}; const a = performance.now(); loop(t); row.all = performance.now() - a; row.t = t; rows.push(row) }
    })
    await page.evaluate(() => window.__part('all')); await page.waitForTimeout(9000)
    const rows = (await page.evaluate(() => window.__rows)).slice(5), line = q(rows.map((r) => r.all), 0.9), mid = [q(rows.map((r) => r.all), 0.3), q(rows.map((r) => r.all), 0.6)]
    const A = rows.filter((r) => r.all >= line), B = rows.filter((r) => r.all >= mid[0] && r.all <= mid[1]), avg = (x, k) => x.reduce((a, r) => a + (r[k] ?? 0), 0) / x.length
    console.log(`slow pictures (${A.length}, from ${line.toFixed(1)} ms) against middle ones (${B.length}, ${mid.map((x) => x.toFixed(1)).join(' to ')} ms)`)
    for (const k of [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => k !== 't').sort((x, y) => avg(A, y) - avg(B, y) - avg(A, x) + avg(B, x))) console.log(`  ${k.padEnd(24)} ${avg(A, k).toFixed(2)} against ${avg(B, k).toFixed(2)}`)
    console.log('in order:', rows.slice(0, 90).map((r) => r.all.toFixed(0)).join(' '))
  }
  if (f('profile', '')) {
    await page.evaluate(() => window.__part('all')); await cdp.send('Profiler.start'); await page.waitForTimeout(6000)
    const { profile } = await cdp.send('Profiler.stop'), n = await page.evaluate(() => window.__f.at.length), self = new Map(), by = new Map(profile.nodes.map((x) => [x.id, x]))
    profile.samples.forEach((id, i) => { const c = by.get(id).callFrame, k = `${c.functionName || '(anon ' + c.lineNumber + ')'}`; self.set(k, (self.get(k) ?? 0) + profile.timeDeltas[i] / 1000 / n) })
    console.log([...self].sort((a, z) => z[1] - a[1]).slice(0, 45).map(([k, v]) => `${v.toFixed(2)} ${k}`).join('\n'))
  }
  await page.close(); server.close()
}
await b.close()
