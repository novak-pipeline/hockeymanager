// The officials up close, a frame every so often, camera beside each man: how do they skate?
//   node scripts/dev/render3d-harness/ref-look.mjs <out dir> [--port=5195] [--at=0.2] [--moving=8 (ft/s)] [--extra=...]
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const [out, ...f] = process.argv.slice(2), opt = (k, d) => f.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 360, height: 360 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)))
await p.goto(`http://localhost:${opt('port', 5195)}/?hud=0&w=360&h=360&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&${opt('extra', 'skater=new&teams=both')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 60000 }); await p.waitForTimeout(3000)
const r = await p.evaluate(({ at, n, every, moving }) => {
  const R = window.__r3d, draw = R.composer.render.bind(R.composer), imgs = [], log = []
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play(); R.composer.render = () => {}
  let c = performance.now() + 1000; R.seekFraction(at)
  for (let i = 0; i < 60; i++) { c += 1000 / 60; R.animLoop(c) }
  R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false
  const men = R.officials().map((o) => o.rig), cam = R.camera, V3 = cam.position.constructor, last = []
  // --moving: only the first man who gets up to speed, from his first strides on
  if (moving) {
    let who = null
    for (let i = 0; i < 6000 && !who; i++) { c += 1000 / 60; R.animLoop(c); who = R.officials().find((o) => Math.hypot(o.vx, o.vz) > moving) }
    if (who) men.splice(0, men.length, who.rig)
  }
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < every; i++) { c += 1000 / 60; R.animLoop(c) }
    men.forEach((rig, m) => {
      const h = rig.bones.hips.getWorldPosition(new V3()), q = new V3(0, 0, 1).transformDirection(rig.bones.hips.matrixWorld), a = Math.atan2(q.x, q.z) + 1.2
      const v = last[m] ? Math.hypot(h.x - last[m].x, h.z - last[m].z) * 60 / every : 0, dir = last[m] ? Math.atan2(h.x - last[m].x, h.z - last[m].z) : 0
      last[m] = h; const fy = ['footL', 'footR'].map((b) => rig.bones[b]?.getWorldPosition(new V3()).y.toFixed(2))
      log.push(`${m} ${k} v ${v.toFixed(1)} body-vs-path ${(((dir - Math.atan2(q.x, q.z)) * 180 / Math.PI + 540) % 360 - 180).toFixed(0)} feet ${fy} hips ${h.y.toFixed(2)}`)
      const was = [cam.position.clone(), cam.quaternion.clone(), cam.fov]
      cam.position.set(h.x + Math.sin(a) * 13, 4.2, h.z + Math.cos(a) * 13); cam.fov = 32; cam.lookAt(h.x, 3, h.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
      draw(1 / 60); imgs.push([`${m}-${String(k).padStart(2, '0')}`, R.renderer.domElement.toDataURL('image/jpeg', 0.9)])
      cam.position.copy(was[0]); cam.quaternion.copy(was[1]); cam.fov = was[2]; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
    })
  }
  return { imgs, log, keys: men.length }
}, { at: Number(opt('at', 0.2)), n: Number(opt('n', 10)), every: Number(opt('every', 12)), moving: Number(opt('moving', 0)) })
console.log(r.keys, 'officials'); console.log(r.log.sort().join('\n'))
for (const [k, u] of r.imgs) writeFileSync(`${out}/${k}.jpg`, Buffer.from(u.split(',')[1], 'base64'))
await b.close()
