// Where a frame's processor time goes, function by function (Chrome's own profiler), in a playing match. Silent.
//   R3D_PORT=5204 node scripts/dev/render3d-harness/cpu-profile.mjs [--views=wide,net,close] [--at=82,1100] [--frames=240] [--top=25]
//     [--base=5224,5214: more harnesses (older commits) measured in turns with the first, so a busy PC hits both; 5204@3 = that one on rung 3 of the ladder] [--rounds=2]
//     [--alloc=1: bytes made per frame by function instead of time] [--q=<harness query>] [--out=<json>] [--step=<rung of the quality ladder>]
//     [--time=1: no profiler: a few frames of each harness in turns, neighbour against neighbour, by the clock and by the page's own
//       processor time (its main thread only; what other programs take is not in it). The fair one for totals.]
//     [--raw=<json>: the call trees themselves, for frame-table.mjs]
// self = in the function itself, all = with what it calls. The wait for the graphics card is left out.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const CAMS = { wide: null, net: [[95, 5.2, 6], [60, 3.6, -14], 38], close: 'man' }
const views = f('views', 'wide,net,close').split(','), ats = f('at', '82,1100').split(',').map(Number), frames = +f('frames', 240), top = +f('top', 25), alloc = f('alloc', '') === '1'
const ports = [process.env.R3D_PORT ?? '5204', ...f('base', '').split(',').filter(Boolean)]
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false,
  args: ['--mute-audio', '--window-size=1940,1180', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
})
const pages = [], raws = []
for (const name of ports) {
  const [port, rung] = name.split('@')
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.log(port, 'page error', String(e)))
  await page.goto(`http://localhost:${port}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast&${f('q', '')}`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
  await page.waitForTimeout(1500)
  await page.evaluate((step) => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    if (step) R.setQuality(step)
    window.__clock = 1000
    window.__step = (k) => { const gl = R.renderer.getContext(), px = new Uint8Array(4), ms = []; for (let i = 0; i < k; i++) { window.__clock += 1000 / 60; const t = performance.now(); R.animLoop(window.__clock); ms.push(performance.now() - t); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) } return ms }
  }, +(rung ?? f('step', 0)))
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 })
  pages.push({ port: name, page, cdp, sum: {} })
}
const name = (c) => { const file = c.url.split('?')[0].split('/').pop() || 'native'; return `${c.functionName || '(anon ' + (c.lineNumber + 1) + ')'} ${file}` }
const put = (S, n, self, all) => { const e = (S.fn[n] ??= [0, 0]); e[0] += self; e[1] += all }
const start = async (P, at, v) => {
  await P.page.evaluate(({ at, cam }) => {
    const R = window.__r3d, C = R.camera
    R.updateCamera = !cam ? Object.getPrototypeOf(R).updateCamera : () => {
      let c = cam
      if (cam === 'man') { const p = R.allPoses().filter((q) => q.rig.visible && q.mode === 'play' && !q.rig.goalie).sort((a, b) => Math.abs(a.worldX.pos) - Math.abs(b.worldX.pos))[0], x = p.worldX.pos, z = p.worldZ.pos; c = [[x + 3, 5.6, z - 12], [x, 3.6, z], 34] }
      C.position.set(...c[0]); C.up.set(0, 1, 0); C.fov = c[2]; C.lookAt(...c[1]); C.updateProjectionMatrix(); C.updateMatrixWorld()
    }
    R.seekFraction(at / window.__duration); R.setSpeed(1); R.play(); window.__step(90)
  }, { at, cam: CAMS[v] })
}
if (f('time', '') === '1') {
  const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
  for (const v of views) {
    const ms = pages.map(() => []), own = pages.map(() => [])
    const spent = async (P) => (await P.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000
    for (const at of ats) {
      for (const P of pages) await start(P, at, v)
      for (let s = 0; s < +f('slices', 24); s++) for (let k = 0; k < pages.length; k++) { const i = (k + s) % pages.length; const t = await spent(pages[i]); ms[i].push(mid(await pages[i].page.evaluate(() => window.__step(7)))); own[i].push((await spent(pages[i]) - t) / 7) }
    }
    pages.forEach((P, i) => console.log(`${v} port ${P.port}: ${mid(ms[i]).toFixed(2)} ms a frame, ${(100 * mid(ms[i].map((x, j) => x / ms[0][j]))).toFixed(0)}% of port ${pages[0].port}; own ${mid(own[i]).toFixed(2)} ms, ${(100 * mid(own[i].map((x, j) => x / own[0][j]))).toFixed(0)}%`))
  }
  await browser.close(); process.exit(0)
}
for (let round = 0; round < +f('rounds', 1); round++) for (const at of ats) for (const v of views) for (const P of pages) {
  await P.page.bringToFront()
  await start(P, at, v)
  const S = (P.sum[v] ??= { frames: 0, total: 0, ms: [], fn: {} })
  S.frames += frames
  if (alloc) {
    await P.cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
    await P.page.evaluate((k) => { window.__step(k) }, frames)
    const { profile } = await P.cdp.send('HeapProfiler.stopSampling')
    const walk = (n, seen) => { const k = name(n.callFrame), mine = n.selfSize; let all = mine; const s2 = new Set(seen).add(k); for (const c of n.children) all += walk(c, s2); put(S, k, mine, seen.has(k) ? 0 : all); return all }
    S.total += walk(profile.head, new Set())
  } else {
    await P.cdp.send('Profiler.start')
    const ms = await P.page.evaluate((k) => window.__step(k), frames)
    const { profile } = await P.cdp.send('Profiler.stop')
    S.ms.push(...ms)
    if (f('raw', '')) raws.push({ view: v, port: P.port, frames, profile })
    const by = new Map(profile.nodes.map((n) => [n.id, { ...n, t: 0 }]))
    profile.samples.forEach((id, i) => { by.get(id).t += (profile.timeDeltas[i + 1] ?? 0) / 1000 })
    const walk = (n, seen) => { const k = name(n.callFrame); if (/^(readPixels|\(idle\)|\(program\)) /.test(k)) return 0; let all = n.t; const s2 = new Set(seen).add(k); for (const c of n.children ?? []) all += walk(by.get(c), s2); put(S, k, n.t, seen.has(k) ? 0 : all); return all }
    S.total += walk(profile.nodes[0] && by.get(profile.nodes[0].id), new Set())
  }
}
const u = alloc ? 1024 : 1, unit = alloc ? 'KB' : 'ms', out = {}
for (const v of views) {
  for (const P of pages) {
    const S = P.sum[v]; S.ms.sort((a, b) => a - b)
    console.log(`\n== ${v} port ${P.port}: ${(S.total / S.frames / u).toFixed(2)} ${unit} a frame${alloc ? '' : `, median ${S.ms[S.ms.length >> 1].toFixed(2)}, quiet tenth ${S.ms[Math.floor(S.ms.length / 10)].toFixed(2)}`}`)
    const rows = Object.entries(S.fn).map(([k, [s, a]]) => [k, s / S.frames / u, a / S.frames / u])
    out[`${v}:${P.port}`] = rows.sort((a, b) => b[1] - a[1])
    const line = (r) => `${r[1].toFixed(2).padStart(7)} self ${r[2].toFixed(2).padStart(7)} all  ${r[0]}`
    if (P === pages[0] || f('both', '') === '1') { console.log(rows.slice(0, top).map(line).join('\n')); console.log('-- with what they call'); console.log([...rows].sort((a, b) => b[2] - a[2]).slice(0, top).map(line).join('\n')) }
  }
}
if (f('raw', '')) writeFileSync(f('raw'), JSON.stringify(raws))
if (f('out', '')) writeFileSync(f('out'), JSON.stringify(out))
await browser.close()
