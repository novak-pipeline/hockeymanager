// The new skater's faces and skin tones, one picture each, close up (newSkater.ts).
//   R3D_PORT=5193 node scripts/dev/render3d-harness/new-faces.mjs <outDir>
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const out = process.argv[2], port = process.env.R3D_PORT ?? 5193
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 640, height: 640 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)))
await p.goto(`http://localhost:${port}/?hud=0&w=640&h=640&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&skater=new&teams=both${process.argv[3] ?? ''}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
await p.waitForTimeout(3000)
const imgs = await p.evaluate(() => {
  const R = window.__r3d, o = {}
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play(); R.seekFraction(0.2)
  let c = performance.now() + 1000
  const draw = R.composer.render.bind(R.composer); R.composer.render = () => {}
  for (let i = 0; i < 60; i++) { c += 1000 / 60; R.animLoop(c) }
  R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false
  const r = R.homePoses.filter((q) => q.rig.visible && !q.rig.goalie)[1].rig, u = r.mesh.material[1].userData, cam = R.camera
  const hair = [[0.03, 0.019, 0.012], [0.2, 0.115, 0.05], [0.062, 0.034, 0.018], [0.01, 0.008, 0.007], [0.115, 0.045, 0.016], [0.01, 0.008, 0.007]]
  for (let f = 0; f < 6; f++) for (const [k, az] of [['front', 0.15], ['side', 1.1]]) {
    r.setSkinTone([1, 0, 3, 7, 6, 4][f]); u.uFace.value = f; u.uHair.value.set(...hair[f]); u.uEye.value.set(...[[0.1, 0.2, 0.32], [0.17, 0.22, 0.24], [0.12, 0.17, 0.08], [0.085, 0.038, 0.017], [0.085, 0.038, 0.017], [0.17, 0.08, 0.03]][f])
    const h = r.bones.head.getWorldPosition(cam.position.clone()), a = r.root.rotation.y + az
    cam.position.set(h.x + Math.sin(a) * 2.6, h.y + 0.1, h.z + Math.cos(a) * 2.6); cam.fov = 26; cam.lookAt(h.x, h.y + 0.12, h.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld()
    draw(1 / 60); o[`${f}-${k}`] = R.renderer.domElement.toDataURL('image/png')
  }
  return o
})
for (const [n, u] of Object.entries(imgs)) writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64'))
await b.close()
