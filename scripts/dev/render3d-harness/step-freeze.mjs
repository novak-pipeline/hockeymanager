/**
 * What a step down the quality ladder costs in the picture it happens in: the longest picture of the ten after each step
 * beside the usual one, and every shader program built for it (there must be none: qualityLadder.ts).
 *
 *   R3D_PORT=5204 node scripts/dev/render3d-harness/step-freeze.mjs [--style=tvBroadcast]
 *
 * A fresh browser profile each time, so nothing comes from the browser's own store of built programs. Steps in the wide
 * view, then looks through a close one, a low one and the bench: a program first met there would freeze that cut instead.
 */
import { chromium } from 'playwright-core'
const f = (k, d) => process.argv.find((q) => q.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--window-size=1620,960', '--disable-gpu-shader-disk-cache'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
p.on('console', (m) => { if (/^card /.test(m.text())) console.log(m.text()) })
p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1600&h=900&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=${f('style', 'tvBroadcast')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await p.evaluate(() => { window.__r3d.qualityAuto = false })
await p.waitForTimeout(1500)
const rows = await p.evaluate(async () => {
  const R = window.__r3d, gl = R.renderer.getContext(), px = new Uint8Array(4), out = []
  R.renderer.setAnimationLoop(null); R.qualityAuto = false
  let c = performance.now()
  const now = performance.now.bind(performance)
  const picture = () => { const t = now(); R.animLoop((c += 1000 / 60)); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return now() - t }
  const many = (n) => Array.from({ length: n }, picture), mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
  const progs = () => new Set(R.renderer.info.programs.map((q) => q.cacheKey)), u = R.updateCamera.bind(R)
  const looks = { close: [[0, 6, -20], [0, 4, 10], 40], low: [[-60, 5.5, -30], [40, 9, 60], 50], bench: [[-14, 7, 22], [-27, 5, 50], 50] }
  const look = (v) => { R.updateCamera = v ? (dt) => { u(dt); R.camera.position.set(...v[0]); R.camera.lookAt(...v[1]); R.camera.fov = v[2]; R.camera.updateProjectionMatrix() } : u }
  R.seekFraction(82 / window.__duration); R.setSpeed(1); R.play(); many(60)
  for (const v of Object.values(looks)) { look(v); many(4) }
  look(null); many(20)
  for (let s = 1; s <= 3; s++) {
    const usual = mid(many(30)), had = progs(), t = now()
    R.setQuality(s)
    const call = now() - t, after = many(10), news = R.renderer.info.programs.filter((q) => !had.has(q.cacheKey)).map((q) => q.name || q.type || '?')
    const row = { step: s, usual, call, first: after[0], worst: Math.max(...after), at: after.indexOf(Math.max(...after)), news, cuts: {} }
    for (const k in looks) {
      const h = progs(); look(looks[k]); const t2 = many(6)
      row.cuts[k] = [Math.max(...t2), R.renderer.info.programs.filter((q) => !h.has(q.cacheKey)).length]
    }
    look(null); many(20); out.push(row)
  }
  const g = gl.getExtension('WEBGL_debug_renderer_info')
  console.log('card ' + (g ? gl.getParameter(g.UNMASKED_RENDERER_WEBGL) : '?'))
  return out
})
const n = (x) => x.toFixed(1)
for (const r of rows) {
  const names = {}; for (const q of r.news) names[q] = (names[q] ?? 0) + 1
  console.log(`step ${r.step}: usual ${n(r.usual)} ms, the call ${n(r.call)}, first picture ${n(r.first)}, longest ${n(r.worst)} (picture ${r.at + 1}), new programs ${r.news.length} ${JSON.stringify(names)}; then ${Object.entries(r.cuts).map(([k, v]) => `${k} ${n(v[0])} ms/${v[1]} new`).join(', ')}`)
}
// (the picture of the step, over the usual one: a step may cost 50 ms, and no program at all, then or at the next cuts)
const bad = rows.filter((r) => r.news.length || Object.values(r.cuts).some((v) => v[1]) || r.worst - r.usual > 50)
console.log(bad.length ? `FAIL: step ${bad.map((r) => r.step).join(', ')}` : 'ok: no step builds a program or holds the picture up')
await b.close()
process.exit(bad.length ? 1 : 0)
