// The beaten goalie and his bottle, picture by picture at each net: from the camera the game itself has then, and close.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/goalie-drink.mjs <out-prefix> [--seed=3] [--at=3,3.6,...] [--w=300] [--film=25] [--cols=8] [--views=game,close,back] [--net=left|right]
//   Every goal is given the bottle; --film writes every frame as <prefix>-<net>-<view>-0001.jpg. Draws: only with a render slot.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const film = Number(f('film', 0)), w = Number(f('w', 300)), cols = Number(f('cols', 8)), views = f('views', 'game,close').split(','), out = process.argv[2]
const at = f('at', '') ? f('at').split(',').map(Number) : film ? Array.from({ length: Math.round(10 * film) }, (_, i) => 2 + i / film) : Array.from({ length: 24 }, (_, i) => 3 + i * 0.36)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => { if (m.type() === 'error' && !/X4122|X4000|Failed to load/.test(m.text())) console.log('PAGE', m.text().slice(0, 600)) })
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1280&h=720&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3500)
const goals = await p.evaluate(() => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  R.goalieReactions(); R.reactions = R.benchGoals.map(() => 'bottle'); R.reactSide.clear(); R.nights = null
  const got = {}
  R.benchGoals.forEach((G, i) => {
    const s = R.timeline.sampleAt(G.t + 2.5), g = G.side === 'home' ? s.awayGoalie : s.homeGoalie, k = g.x < 0 ? 'left' : 'right'
    const n = R.nightOf(G.side === 'home' ? 'away' : 'home'), X = Math.abs(n.track.x[Math.round((G.t + 1) / n.track.dt)])
    if (X > 80 && !(k in got)) got[k] = { i, t: G.t, side: G.side, x: X }
  })
  window.__now = performance.now(); performance.now = () => window.__now
  window.__real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  return got
})
console.log(JSON.stringify(goals))
for (const [net, G] of Object.entries(goals)) {
  if (f('net', net) !== net) continue
  await p.evaluate(({ G }) => {
    // (the Director's own shot of the beaten goalie, for the whole of both its slots)
    const R = window.__r3d; R.setCamera('director'); R.seekFraction((G.t - 1) / window.__duration); R.setSpeed(1); R.play()
    for (let q = 0; q < 20; q++) { window.__now += 1000 / 60; R.animLoop(window.__now) }
    const D = R.director, who = G.side === 'home' ? R.awayGoaliePose.playerId : R.homeGoaliePose.playerId
    if (!D) { console.error('no director'); return }
    const from = G.t + 5.4, to = G.t + 10.7, keep = D.shots.filter((s) => s.to <= from || s.from >= to)
    D.shots.splice(0, D.shots.length, ...keep, { from, to, view: { cam: 'man', end: G.x < 0 ? -1 : 1, x: 0, z: 0, who }, why: 'goal: the beaten goalie', live: false })
    D.shots.sort((a, b) => a.from - b.from)
  }, { G: { ...G, x: net === 'left' ? -1 : 1 } })
  const sheets = Object.fromEntries(views.map((v) => [v, []])), size = film ? 640 : w
  for (let k = 0; k < at.length; k += 12) {
    const got = await p.evaluate(({ G, at, views, w }) => {
      const R = window.__r3d, cam = R.camera, V = cam.position.constructor, res = []
      const had = { fov: 0 }
      for (const s of at) {
        for (let q = 0; q < 1500 && R.clockPos < G.t + s; q++) { window.__now += 1000 / 60; R.animLoop(window.__now) }
        R.ownerAtlasUp?.flush()
        const g = G.side === 'home' ? R.awayGoaliePose : R.homeGoaliePose, X = g.worldX.pos, Z = g.worldZ.pos, e = X >= 0 ? 1 : -1
        const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, near: cam.near }
        for (const v of views) {
          if (v !== 'game') {
            const c = { close: [X - e * 2.5, 5.6, Z - 7.5, 34, 4.1], face: [X - Math.sin(g.angle + 0.5) * -6, 5.8, Z + Math.cos(g.angle + 0.5) * 6, 32, 4.4], back: [X + e * 8, 6.4, Z + 3, 34, 4.1], hand: [X - e * 1.5, 5.6, Z - 5, 24, 4.9], right: [X + Math.sin(g.angle - 1) * 5.5, 5.9, Z + Math.cos(g.angle - 1) * 5.5, 30, 4.7] }[v]
            cam.position.set(c[0], c[1], c[2]); cam.fov = c[3]; cam.near = 0.3; cam.lookAt(new V(X + (v === 'hand' ? e * 0.7 : 0), c[4], Z)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
            g.rig.root.visible = true; if (g.rig.mesh) { g.rig.mesh.visible = true; g.rig.mesh.frustumCulled = false }
            for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
          }
          R.scene.updateMatrixWorld(true)
          window.__real(1 / 60); if (v === 'game' || views.length > 1) window.__real(1 / 60)
          const c = document.createElement('canvas'), wide = v === 'game' ? 16 / 9 : 1; c.width = Math.round(w * wide); c.height = w; const x = c.getContext('2d'), D = R.renderer.domElement
          const sw = wide > 1 ? D.width : D.height
          x.drawImage(D, (D.width - sw) / 2, 0, sw, D.height, 0, 0, c.width, w); x.font = '14px sans-serif'; x.fillStyle = '#ff0'; x.fillText(`+${s.toFixed(2)}`, 5, 15)
          res.push([v, c.toDataURL('image/jpeg', 0.9).slice(23)])
        }
        cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.fov = keep.fov; cam.near = keep.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
      }
      return res
    }, { G, at: at.slice(k, k + 12), views, w: size })
    for (const [v, d] of got) sheets[v].push(d)
  }
  for (const v of views) {
    if (film) { sheets[v].forEach((d, i) => writeFileSync(`${out}-${net}-${v}-${String(i + 1).padStart(4, '0')}.jpg`, Buffer.from(d, 'base64'))); continue }
    const sheet = await p.evaluate(async ({ list, cols }) => {
      const im = await Promise.all(list.map((d) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = 'data:image/jpeg;base64,' + d })))
      const c = document.createElement('canvas'), W = im[0].width, H = im[0].height; c.width = W * Math.min(cols, im.length); c.height = H * Math.ceil(im.length / cols)
      const x = c.getContext('2d'); im.forEach((q, i) => x.drawImage(q, (i % cols) * W, Math.floor(i / cols) * H)); return c.toDataURL('image/jpeg', 0.88).slice(23)
    }, { list: sheets[v], cols: v === 'game' ? Math.min(cols, 6) : cols })
    writeFileSync(`${out}-${net}-${v}.jpg`, Buffer.from(sheet, 'base64')); console.log(`${out}-${net}-${v}.jpg`)
  }
}
await b.close()
