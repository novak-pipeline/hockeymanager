// The beaten goalie after a goal, one row a goal: the reaction the game itself gives him, at the seconds the Director may show him.
//   R3D_PORT=5216 node scripts/dev/render3d-harness/goalie-beaten.mjs <out.jpg> [--seed=3] [--goals=6] [--at=3,4.5,5.5,6.5,7.5,8.5,9.5,10.5] [--w=300] [--end]
//   Draws: only with a render slot. (docs/handoff/goalies.md "Beaten")
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const at = f('at', '3,4.5,5.5,6.5,7.5,8.5,9.5,10.5').split(',').map(Number), w = Number(f('w', 300))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 720, height: 720 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=720&h=720&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3500)
const rows = await p.evaluate(({ at, w, n, end }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const cam = R.camera, V = cam.position.constructor, real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  const step = () => { now += 1000 / 60; R.animLoop(now) }, kinds = R.goalieReactions(), rows = []
  if (end) { // (the end of the game: the beaten one, then the winner from the lens' side and from in front of him)
    const T = R.timeline.duration
    for (const who of ['lost', 'won', 'front']) {
      const c = document.createElement('canvas'); c.width = w * at.length; c.height = w; const x = c.getContext('2d'); x.font = '15px sans-serif'
      R.endHornLook(); R.timeline.setAfter(null); R.tail = 0
      R.setCamera('broadcast'); R.seekFraction((T - 3) / T); R.setSpeed(1); R.play()
      for (const [k, s] of at.entries()) {
        for (let q = 0; q < 1500 && R.clockPos < T + s; q++) { R.hornLook(T); step() }
        if (!R.horn?.won) return [['none: level, or a goal at the end', T, '']]
        R.ownerAtlasUp?.flush()
        const g = (R.horn.won.side === 'home') === (who === 'lost') ? R.awayGoaliePose : R.homeGoaliePose, X = g.worldX.pos, Z = g.worldZ.pos, e = X >= 0 ? 1 : -1, L = R.horn.won.lens ?? -1
        if (who === 'won') cam.position.set(X - e * 8, 5.6, Z + L * 10); else if (who === 'front') cam.position.set(X + Math.sin(g.angle) * 11, 5.6, Z + Math.cos(g.angle) * 11); else cam.position.set(X - e * 9, 5.4, Z + (Z >= 0 ? 5.5 : -5.5))
        cam.fov = 44; cam.near = 0.5; cam.lookAt(new V(X, 3, Z)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
        for (const q of [...R.homePoses, ...R.awayPoses]) if (q.rig.mesh) q.rig.mesh.frustumCulled = false
        g.rig.visible = true; g.rig.root.visible = true; if (g.rig.mesh) g.rig.mesh.visible = true
        R.scene.updateMatrixWorld(true); for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
        real(1 / 60); real(1 / 60)
        x.drawImage(R.renderer.domElement, w * k, 0, w, w); x.fillStyle = '#ff0'; x.fillText(`${who} +${s} ${who === 'lost' ? R.horn.react ?? '' : ''}`, w * k + 5, 16)
      }
      rows.push([who, T, c.toDataURL('image/jpeg', 0.9).slice(23)])
    }
    return rows
  }
  R.benchGoals.slice(0, n).forEach((G, i) => {
    if (Math.abs((G.side === 'home' ? R.nightOf('away') : R.nightOf('home')).track.x[Math.round((G.t + 3) / (R.nightOf('home').track.dt ?? 1 / 30))] ?? 80) < 45) return // (his net was empty)
    const c = document.createElement('canvas'); c.width = w * at.length; c.height = w; const x = c.getContext('2d'); x.font = '15px sans-serif'
    R.setCamera('broadcast'); R.seekFraction((G.t - 1) / window.__duration); R.setSpeed(1); R.play()
    at.forEach((s, k) => {
      for (let q = 0; q < 1500 && R.clockPos < G.t + s; q++) step()
      R.ownerAtlasUp?.flush()
      const g = G.side === 'home' ? R.awayGoaliePose : R.homeGoaliePose, X = g.worldX.pos, Z = g.worldZ.pos, e = X >= 0 ? 1 : -1
      cam.position.set(X - e * 9, 5.4, Z + (Z >= 0 ? 5.5 : -5.5)); cam.fov = 40; cam.near = 0.5; cam.lookAt(new V(X, 3, Z)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
      g.rig.visible = true; g.rig.root.visible = true; if (g.rig.mesh) { g.rig.mesh.visible = true; g.rig.mesh.frustumCulled = false }
      R.scene.updateMatrixWorld(true); for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
      real(1 / 60); real(1 / 60)
      x.drawImage(R.renderer.domElement, w * k, 0, w, w); x.fillStyle = '#ff0'; x.fillText(`${kinds[i]} ${G.t.toFixed(0)} +${s}`, w * k + 5, 16)
    })
    rows.push([kinds[i], G.t, c.toDataURL('image/jpeg', 0.9).slice(23)])
  })
  return rows
}, { at, w, n: Number(f('goals', 6)), end: process.argv.includes('--end') })
rows.forEach(([k, t, d], i) => { const o = process.argv[2].replace(/\.jpg$/, `-${i}-${k}.jpg`); writeFileSync(o, Buffer.from(d, 'base64')); console.log(o, t) })
await b.close()
