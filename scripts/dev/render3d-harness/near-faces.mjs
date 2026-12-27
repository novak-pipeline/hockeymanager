// The fans' faces in the game's own close pictures: goal replays from both sides, the end zone and the action camera. Looks through a game for the
// moments where a fan's head is largest (sharp or not), then shoots them; with --moments the same ones again (before / after).
//   R3D_PORT=5209 node scripts/dev/render3d-harness/near-faces.mjs <out-prefix> [--seed=3] [--n=3: of each kind] [--moments=<prefix of a run before>]
//   writes <prefix>-<kind>-<i>.jpg (1920 x 1080), <prefix>-<kind>-<i>-crop.jpg (round the largest heads, twice the size) and <prefix>.json   (draws: only with a render slot)
//   prints for each: the largest head (px high), how bright the near heads are of 255 (dark tenth, middle, bright tenth), the share of them that is black (< 14), and the ice
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
const out = process.argv[2], f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const old = f('moments', '') ? JSON.parse(readFileSync(`${f('moments', '')}.json`, 'utf8')) : null
let broken = false
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => { if (/Shader Error/i.test(m.text())) { console.log(m.text().slice(0, 1500)); broken = true } })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1920&h=1080&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002&${f('q', '')}`, { timeout: 120000 })
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(4000)
await p.evaluate(() => {
  const R = window.__r3d, V = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const real = R.composer.render.bind(R.composer), none = () => {}
  const step = (n) => { for (let i = 0; i < n; i++) R.animLoop((now += 1000 / 30)) }
  /** the heads of the bodies in the picture: [x, y, px high] */
  const heads = () => {
    const cam = R.camera, a = [], v = new V(), im = R.arena.impostors, near = R.arena.near, H = 1080
    if (!near) return a
    im.people.forEach((q, i) => {
      if (!near.is[i]) return
      v.set(q.x, q.y + (q.pose === undefined ? 3.6 : 5.3), q.z)
      const d = v.distanceTo(cam.position); v.project(cam)
      if (v.z > 1 || Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.93) return
      a.push([(v.x + 1) * 960, (1 - v.y) * 540, (0.78 / (2 * d * Math.tan((cam.fov * Math.PI) / 360) / cam.zoom)) * H])
    })
    return a.sort((x, y) => y[2] - x[2])
  }
  const go = (m) => {
    R.composer.render = none
    R.setReplay(null); R.setCamera(m.kind === 'replay' ? 'broadcast' : m.kind)
    if (m.kind === 'replay') R.setReplay(m.goal, { side: m.side })
    R.seekFraction((m.t - (m.kind === 'replay' ? 3 : 4)) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 400 && R.clockPos < m.t; i++) step(1)
  }
  window.__find = (kind, n) => {
    const all = []
    const goals = window.__stream.filter((e) => e.type === 'goal').map((e) => e.playT ?? (e.period - 1) * 1200 + e.t)
    const look = (m) => { const h = heads(); if (h.length > 4) all.push({ ...m, px: h[2][2] }) }
    if (kind === 'replay') for (const goal of goals.slice(0, 5)) for (const side of [1, -1]) {
      go({ kind, goal, side, t: goal - 2.5 })
      for (let k = 0; k < 7; k++) { step(15); look({ kind, goal, side, t: R.clockPos }) }
    }
    else for (let t = 100; t < Math.min(3500, window.__duration - 60); t += 85) { go({ kind, t }); look({ kind, t }) }
    all.sort((x, y) => y.px - x.px)
    const pick = []
    for (const m of all) if (pick.length < n && pick.every((q) => Math.abs(q.t - m.t) > 1.2)) pick.push(m)
    return pick
  }
  window.__shoot = (m, i) => {
    now = 5e6 + i * 1e5 // (the fans live by the clock: the same one for the same picture, or before and after show them in other poses)
    go(m); R.ownerAtlasUp?.flush(); R.composer.render = real; step(4)
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(R.renderer.domElement, 0, 0, 1920, 1080)
    const d = g.getImageData(0, 0, 1920, 1080).data, Y = (x, y) => { const i = (Math.min(1079, Math.max(0, Math.round(y))) * 1920 + Math.min(1919, Math.max(0, Math.round(x)))) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] }
    const h = heads(), lum = [], ice = [], v = new V()
    for (const [x, y, s] of h) { let q = 0; for (let a = -2; a < 3; a++) for (let e = -2; e < 3; e++) q += Y(x + a * s * 0.1, y + e * s * 0.12) / 25; lum.push(q) }
    for (let i = 0; i < 1200; i++) { v.set((i % 40) * 5 - 98, 0, Math.floor(i / 40) * 2.7 - 40).project(R.camera); if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) ice.push(Y((v.x + 1) * 960, (1 - v.y) * 540)) }
    const pc = (a, k) => { a.sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor(a.length * k)]) : null }
    const big = h.slice(0, 5), cx = big.reduce((q, z) => q + z[0], 0) / (big.length || 1), cy = big.reduce((q, z) => q + z[1], 0) / (big.length || 1)
    const o = document.createElement('canvas'); o.width = 1920; o.height = 1080
    o.getContext('2d').drawImage(c, Math.min(960, Math.max(0, cx - 480)), Math.min(540, Math.max(0, cy - 270)), 960, 540, 0, 0, 1920, 1080)
    return { row: { ...m, n: h.length, head: h[0] ? Math.round(h[0][2]) : 0, heads: [pc(lum, 0.1), pc(lum, 0.5), pc(lum, 0.9)], black: +(lum.filter((x) => x < 14).length / Math.max(1, lum.length)).toFixed(2), ice: pc(ice, 0.5) }, pic: c.toDataURL('image/jpeg', 0.93), crop: o.toDataURL('image/jpeg', 0.93) }
  }
})
const moments = old ?? []
if (!old) for (const kind of ['replay', 'endzone', 'action']) moments.push(...await p.evaluate(([k, n]) => window.__find(k, n), [kind, Number(f('n', 3))]))
writeFileSync(`${out}.json`, JSON.stringify(moments))
const seen = {}
for (const [k, m] of moments.entries()) {
  const { row, pic, crop } = await p.evaluate(([m, k]) => window.__shoot(m, k), [m, k]), i = (seen[m.kind] = (seen[m.kind] ?? 0) + 1)
  console.log(JSON.stringify(row))
  for (const [n, d] of [['', pic], ['-crop', crop]]) writeFileSync(`${out}-${m.kind}-${i}${n}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'))
}
await b.close()
if (broken) { console.log('A SHADER IS BROKEN: these pictures are worth nothing'); process.exit(1) }
