// What the hair of the after-game scenes costs a frame (manHair.ts, worn through cup/heads.ts): one page, the same scene, the hair drawn
// and not drawn in turn (ABAB), medians. Hair is on nobody during a game. Silent.
//   R3D_PORT=5231 node scripts/dev/render3d-harness/hair-cost.mjs [--after=series|won|lost] [--rounds=16] [--frames=24 (a run)] [--from=4 (seconds into the show)]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl-developer-extensions'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('page error', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } }) // (a file saved meanwhile must not reload it)
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&style=tvBroadcast&after=${opt('after', 'series')}`)
await p.waitForFunction(() => '__pregame' in window, null, { timeout: 120000 })
await p.waitForTimeout(3000)
const out = await p.evaluate(async ({ rounds, frames, from }) => {
  const R = window.__r3d, gl = R.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now() + 1000
  window.__pregame()
  for (let i = 0; i < from * 60; i++) R.animLoop((now += 1000 / 60))
  const hairs = () => { const l = []; R.scene.traverse((o) => { if (o.name === 'cup-hair') l.push(o) }); return l }
  const run = async (on) => {
    const cpu = [], open = []
    for (let i = 0; i < frames; i++) {
      for (const h of hairs()) h.visible = on
      const q = ext && gl.createQuery(); if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
      const t = performance.now(); R.animLoop((now += 1000 / 60 / 8)); cpu.push(performance.now() - t)
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); open.push(q) }
      await new Promise((r) => setTimeout(r, 0))
    }
    const gpu = []
    for (const q of open) { for (let k = 0; k < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 2)); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q) }
    const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
    return { cpu: med(cpu), gpu: med(gpu) }
  }
  await run(true); await run(false)
  const w = [], wo = []
  for (let k = 0; k < rounds; k++) for (const on of k % 2 ? [false, true] : [true, false]) (on ? w : wo).push(await run(on))
  const l = hairs(), seen = l.filter((h) => { for (let o = h; o; o = o.parent) if (o !== h && !o.visible) return false; return true })
  return { w, wo, timer: !!ext, men: l.length, drawn: seen.length, bare: seen.filter((h) => h.material.userData.uTop.value > 8).length, triangles: seen.reduce((n, h) => n + (h.geometry.index ? h.geometry.index.count : h.geometry.attributes.position.count) / 3, 0) }
}, { rounds: Number(opt('rounds', 16)), frames: Number(opt('frames', 24)), from: Number(opt('from', 4)) })
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
console.log(`${opt('after', 'series')} at ${opt('from', 4)} s: hair on ${out.men} men (${out.drawn} drawn, ${out.bare} without helmet or cap), ${Math.round(out.triangles)} triangles, card timer ${out.timer}`)
for (const k of ['gpu', 'cpu']) {
  const d = out.w.map((v, i) => v[k] - out.wo[i][k]).sort((x, y) => x - y)
  console.log(k === 'gpu' ? 'graphics ' : 'processor', 'with', med(out.w.map((v) => v[k])).toFixed(2), 'without', med(out.wo.map((v) => v[k])).toFixed(2), 'ms; difference: median', med(d).toFixed(2), 'middle half', d[d.length >> 2].toFixed(2), 'to', d[(3 * d.length) >> 2].toFixed(2))
}
await b.close()
