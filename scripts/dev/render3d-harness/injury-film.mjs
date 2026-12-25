// A man hurt, picture by picture: the game's own camera, and close from the ice beside him (or from ahead on his way off).
//   R3D_PORT=5209 node scripts/dev/render3d-harness/injury-film.mjs <out-prefix> --seed=117 [--n=0] [--from=-1] [--to=30] [--fps=15] [--views=game,close] [--w=640] [--choppy=1] [--light=1]
//   --light=1 plays it as a light injury: he gets up and goes off by himself.
//   Seconds are from the fall (R.injuries[n].t0). Writes <prefix>-<view>-0001.jpg. Draws: only with a render slot.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const out = process.argv[2], fps = Number(f('fps', 15)), from = Number(f('from', -1)), to = Number(f('to', 30)), views = f('views', 'game,close').split(',')
const at = Array.from({ length: Math.round((to - from) * fps) }, (_, i) => from + i / fps)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=1280&h=720&seed=${f('seed', 117)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3500)
console.log(await p.evaluate(({ i, from, light }) => {
  const R = window.__r3d, F = (window.__F = R.injuries[i])
  if (!F) return 'none'
  if (light) Object.assign(F, { serious: false, helpers: [] })
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  window.__now = performance.now(); performance.now = () => window.__now
  window.__real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  R.seekFraction((F.t0 + from - 1.5) / window.__duration); R.setSpeed(1); R.play()
  return JSON.stringify(F)
}, { i: Number(f('n', 0)), from, light: f('light', '') === '1' }))
let n = 0
for (let k = 0; k < at.length; k += 10) {
  const got = await p.evaluate(({ at, views, w, choppy }) => {
    const R = window.__r3d, F = window.__F, cam = R.camera, V = cam.position.constructor, res = []
    for (const s of at) {
      for (let q = 0; q < 3000 && R.clockPos < F.t0 + s; q++) { window.__now += choppy ? [17, 50, 33, 67, 17, 33][(window.__n = (window.__n ?? 0) + 1) % 6] : 1000 / 60; R.animLoop(window.__now) }
      R.ownerAtlasUp?.flush()
      const all = [...R.homePoses, ...R.awayPoses], h = all.find((m) => m.playerId === F.id && m.rig.visible)
      const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov, near: cam.near }
      for (const v of views) {
        if (v !== 'game' && h) {
          const x = h.worldX.pos, z = h.worldZ.pos, sp = Math.hypot(h.vx, h.vz)
          // from the open ice; on his way off from ahead of him and a little to the side, eased round
          const k2 = Math.min(1, Math.max(0, (F.t0 + s - F.go - 0.5) / 2)), yaw0 = Math.atan2(-x * 0.3, -Math.sign(z) * 30)
          const yaw1 = v === 'behind' ? Math.atan2(h.vx, h.vz) + 2.6 : Math.atan2(h.vx, h.vz) + 0.5
          const d = Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0)), yaw = yaw0 + (sp > 1 ? d * k2 : 0)
          cam.position.set(x + Math.sin(yaw) * 11, 5.2, z + Math.cos(yaw) * 11); cam.fov = 40; cam.lookAt(new V(x, 2.7, z))
          cam.near = 0.3; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
          R.parked.sort(cam, R.menOnIce())
          for (const m of all) { m.rig.root.visible = m.rig.visible; m.rig.mesh.frustumCulled = false }
          for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
        }
        R.scene.updateMatrixWorld(true)
        window.__real(1 / 60); if (views.length > 1) window.__real(1 / 60)
        const c = document.createElement('canvas'), src = R.renderer.domElement; c.width = w; c.height = Math.round(w * 9 / 16)
        const g = c.getContext('2d'); g.drawImage(src, 0, 0, c.width, c.height); g.fillStyle = '#ff0'; g.font = '12px sans-serif'; g.fillText(`${s >= 0 ? '+' : ''}${s.toFixed(2)}  ${v === 'game' ? R.camPreset : v}`, 4, 14)
        res.push([v, c.toDataURL('image/jpeg', 0.9)])
        cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.fov = keep.fov; cam.near = keep.near; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); R.parked.sort(cam, R.menOnIce())
      }
    }
    return res
  }, { at: at.slice(k, k + 10), views, w: Number(f('w', 640)), choppy: f('choppy', '') === '1' })
  got.forEach(([v, d], j) => writeFileSync(`${out}-${v}-${String(n + Math.floor(j / views.length) + 1).padStart(4, '0')}.jpg`, Buffer.from(d.slice(d.indexOf(',') + 1), 'base64')))
  n += got.length / views.length
}
console.log(`${n} pictures`)
await b.close()
