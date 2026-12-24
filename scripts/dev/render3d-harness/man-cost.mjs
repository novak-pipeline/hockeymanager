// What the new skater costs against today's, on a PC that is busy: two pages, short runs in turn (ABAB), medians. Silent.
// Graphics time from the card's own timer; processor time of the whole frame, and of his bones and his cloth apart.
//   R3D_PORT=5201 node scripts/dev/render3d-harness/man-cost.mjs [--rounds=12] [--a=skater=today] [--b=] [--low=1] [--at=0.2] [--cam=broadcast]
//     [--js=<run on page b>] [--frames=20 (a run)]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl-draft-extensions'] })
const V = { a: opt('a', 'skater=today'), b: opt('b', '') }, pg = {}
for (const n in V) {
  const p = pg[n] = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)))
  await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } }) // (a file saved meanwhile must not reload it)
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&cam=${opt('cam', 'broadcast')}&style=tvBroadcast&${V[n]}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
  await p.waitForTimeout(2500)
  await p.evaluate(({ low, at }) => {
    const R = window.__r3d, gl = R.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    R.renderer.setAnimationLoop(null); if (low) R.setQuality(3); R.adaptQuality = () => {}
    R.play(); R.seekFraction(at)
    let now = performance.now() + 1000
    const own = { bones: 0, cloth: 0 }, seen = new Set()
    const wrap = () => {
      for (const q of [...R.homePoses, ...R.awayPoses]) { const s = q.rig.mesh.skeleton; if (seen.has(s)) continue; seen.add(s); const u = s.update.bind(s); s.update = () => { const t = performance.now(); u(); own.bones += performance.now() - t } }
      for (const c of R.cloth ?? []) { if (seen.has(c)) continue; seen.add(c); const u = c.step.bind(c); c.step = (...x) => { const t = performance.now(), k = own.bones; u(...x); own.cloth += performance.now() - t - (own.bones - k) } }
    }
    window.__run = async (n) => {
      wrap()
      const out = [], open = []
      for (let i = 0; i < n; i++) {
        own.bones = own.cloth = 0
        const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
        const t = performance.now(); R.animLoop((now += 1000 / 60)); const cpu = performance.now() - t
        if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); open.push(q) }
        out.push([0, cpu, own.bones, own.cloth])
        await new Promise((r) => setTimeout(r, 0))
      }
      for (let i = 0; i < open.length; i++) { for (let k = 0; k < 200 && !gl.getQueryParameter(open[i], gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 2)); out[i][0] = gl.getQueryParameter(open[i], gl.QUERY_RESULT) / 1e6; gl.deleteQuery(open[i]) }
      return out
    }
  }, { low: !!opt('low', ''), at: Number(opt('at', 0.2)) })
  if (n === 'b' && opt('js', '')) await p.evaluate(opt('js', ''))
  await p.evaluate(() => window.__run(40))
}
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], runs = { a: [], b: [] }
for (let k = 0; k < Number(opt('rounds', 12)); k++) for (const n of k % 2 ? ['b', 'a'] : ['a', 'b']) runs[n].push(await pg[n].evaluate((n) => window.__run(n), Number(opt('frames', 20))))
const what = ['graphics', 'processor', 'his bones', 'his cloth']
for (let w = 0; w < 4; w++) {
  const m = (n) => runs[n].map((r) => med(r.map((x) => x[w]))), A = m('a'), B = m('b'), d = B.map((v, i) => v - A[i]).sort((x, y) => x - y)
  console.log(what[w].padEnd(10), 'a', med(A).toFixed(2), 'b', med(B).toFixed(2), 'ms; b - a: median of the pairs', med(d).toFixed(2), 'middle half', d[d.length >> 2].toFixed(2), 'to', d[(3 * d.length) >> 2].toFixed(2))
}
for (const n in V) console.log(n, await pg[n].evaluate(() => { const i = window.__r3d.renderer.info; return JSON.stringify({ calls: i.render.calls, triangles: i.render.triangles }) }))
await b.close()
