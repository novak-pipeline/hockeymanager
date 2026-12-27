// Long carries in the game the harness plays, as man@second for man-film.mjs: with a man near all along, and in open ice. Silent.
// (Asked of the page itself: the same seed is another game in Node, its arithmetic is not the browser's to the last digit.)
//   R3D_PORT=5202 node scripts/dev/render3d-harness/carries.mjs [--seed=3] [--near=4] [--open=2]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const opt = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 320, height: 180 } })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5202}/?hud=0&w=320&h=180&seed=${opt('seed', 3)}&engine=agent&model=owner&arena=0`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 120000 })
const found = await p.evaluate(() => {
  const R = window.__r3d, tl = R.timeline ?? R.tl, out = []
  for (const [k, lo, hi, vmin] of [['near', 4, 11, 5], ['open', 18, 200, 8]]) {
    let c = null, a = 0, px = 0, py = 0
    for (let t = 0; t < window.__duration; t += 0.25) {
      const s = tl.sampleAt(t), id = s?.carrier ?? null
      let ok = false
      if (id) {
        const h = s.homeIds.indexOf(id), m = h >= 0 ? s.home[h] : s.away[s.awayIds.indexOf(id)]
        if (m) { const foe = Math.min(...(h >= 0 ? s.away : s.home).map((q) => Math.hypot((q.x - m.x) * 100, (q.y - m.y) * 42.5))), v = Math.hypot(m.x * 100 - px, m.y * 42.5 - py) * 4; px = m.x * 100; py = m.y * 42.5; ok = foe > lo && foe < hi && (v > vmin || id !== c) }
      }
      if (!ok || id !== c) { if (c && t - a >= 2.4) out.push({ k, s: t - a, job: `${c}@${((t + a) / 2).toFixed(1)}` }); c = ok ? id : null; a = t }
    }
  }
  return out
})
for (const k of ['near', 'open']) console.log(k, found.filter((q) => q.k === k).sort((x, y) => y.s - x.s).slice(0, Number(opt(k, k === 'near' ? 4 : 2))).map((q) => q.job).join(' '))
await b.close()
