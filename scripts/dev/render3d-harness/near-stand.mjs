// The fans between the main camera and the ice, seen from behind and above, at both ends: stills of the main camera, and how bright they are.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/near-stand.mjs <out-prefix> [--seed=3] [--q=style=...]   (draws: only with a render slot)
//   Prints, of 255: the near stand's middle and dark tenth, how much of it is black (< 14), the same for the far stand, and the ice.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const out = process.argv[2], f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => { if (/shader|WebGL.*error/i.test(m.text())) console.log(m.text().slice(0, 800)) })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1920&h=1080&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002&${f('q', '')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(4000)
const got = await p.evaluate(() => {
  const R = window.__r3d, cam = R.camera, V = cam.position.constructor, out = []
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const real = R.composer.render.bind(R.composer)
  // moments with the puck low on the near side, near one end, near the other and in the middle
  const at = (t) => { const s = R.timeline.sampleAt(t); return [s.puck.x * 100, s.puck.y * 42.5] }
  for (const [name, x0, x1] of [['left', -85, -45], ['right', 45, 85], ['middle', -15, 15]]) {
    let t = 0
    for (let q = 60; q < window.__duration - 60 && !t; q += 0.5) if ([0, 0.5, 1, 1.5, 2].every((e) => { const [x, z] = at(q - e); return x > x0 && x < x1 && z < -22 })) t = q
    if (!t) continue
    R.composer.render = () => {}
    R.seekFraction((t - 4) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 600 && R.clockPos < t; i++) R.animLoop((now += 1000 / 60))
    R.ownerAtlasUp?.flush()
    R.composer.render = real
    for (let i = 0; i < 6; i++) R.animLoop((now += 1000 / 60))
    const c = document.createElement('canvas'); c.width = 1920; c.height = 1080
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(R.renderer.domElement, 0, 0, 1920, 1080)
    const d = g.getImageData(0, 0, 1920, 1080).data, Y = (x, y) => { const i = (y * 1920 + x) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] }
    // the box a cut of the near side bowl fills on the picture, by where its heads come out
    const near = [], far = [], ice = [], v = new V()
    for (const q of R.arena.impostors.people) {
      if (q.pose !== undefined) continue
      const side = q.z < 0
      v.set(q.x, q.y + (side ? 4.8 - 1.4 : 5.4), q.z).project(cam)
      const X = Math.round((v.x + 1) * 960), W = Math.round((1 - v.y) * 540)
      if (v.z > 1 || X < 4 || X > 1915 || W < 4 || W > 1075) continue
      let s = 0; for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) s += Y(X + a, W + e) / 25
      ;(side && W > 540 ? near : !side ? far : []).push(s)
    }
    for (let i = 0; i < 400; i++) { v.set((i % 20) * 4 - 40 + cam.position.x * 0, 0, Math.floor(i / 20) * 3 - 30).project(cam); const X = Math.round((v.x + 1) * 960), W = Math.round((1 - v.y) * 540); if (X > 0 && X < 1920 && W > 0 && W < 1080) ice.push(Y(X, W)) }
    const pc = (a, k) => { a.sort((x, y) => x - y); return a.length ? Math.round(a[Math.floor(a.length * k)]) : null }
    out.push({ name, t, n: near.length, near: [pc(near, 0.1), pc(near, 0.5), pc(near, 0.9)], black: +(near.filter((x) => x < 14).length / Math.max(1, near.length)).toFixed(2), far: [pc(far, 0.1), pc(far, 0.5), pc(far, 0.9)], ice: pc(ice, 0.5), jpg: c.toDataURL('image/jpeg', 0.94) })
  }
  return out
})
for (const { jpg, ...r } of got) { console.log(JSON.stringify(r)); writeFileSync(`${out}-${r.name}.jpg`, Buffer.from(jpg.slice(jpg.indexOf(',') + 1), 'base64')) }
await b.close()
