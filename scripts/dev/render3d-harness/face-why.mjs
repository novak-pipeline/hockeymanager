// Why does a face look worse in the arena than in the studio? The same man, held still, one thing changed at a time.
//   node scripts/dev/render3d-harness/face-why.mjs <out dir> [--port=5193] [--man=1] [--extra=skater=new]
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const [out, ...f] = process.argv.slice(2), opt = (k, d) => f.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 800, height: 800 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)))
await p.goto(`http://localhost:${opt('port', 5193)}/?hud=0&w=800&h=800&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&${opt('extra', 'skater=new')}`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 60000 }); await p.waitForTimeout(4000)
const imgs = await p.evaluate((man) => {
  const R = window.__r3d, imgs = {}, draw = R.composer.render.bind(R.composer)
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; R.play(); R.composer.render = () => {}
  let c = performance.now() + 1000; R.seekFraction(0.2)
  for (let i = 0; i < 90; i++) { c += 1000 / 60; R.animLoop(c) }
  R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false
  const cam = R.camera, V3 = cam.position.constructor
  const rigs = [...R.homePoses, ...R.awayPoses].filter((q) => q.rig.visible && !q.rig.goalie).map((q) => q.rig), rig = rigs[man]
  const h = rig.bones.head.getWorldPosition(new V3()), w = new V3(0, 0, 1).transformDirection(rig.bones.head.matrixWorld), a0 = Math.atan2(w.x, w.z)
  const at = (deg, d, up) => new V3(h.x + Math.sin(a0 + (deg * Math.PI) / 180) * d, h.y + up, h.z + Math.cos(a0 + (deg * Math.PI) / 180) * d)
  cam.position.copy(at(18, 3.4, 0.25)); cam.fov = 20; cam.lookAt(h.x, h.y + 0.2, h.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  for (const g of rigs) g.syncStick(cam, 400 / Math.tan((cam.fov * Math.PI) / 360))
  R.scene.updateMatrixWorld(true)
  const shot = (n, direct) => { if (direct) { R.renderer.setRenderTarget(null); R.renderer.render(R.scene, cam) } else draw(1 / 60); imgs[n] = R.renderer.domElement.toDataURL('image/png') }
  shot('1 arena as is')
  const skins = new Set(); R.scene.traverse((o) => { for (const m of [o.material].flat()) if (m?.userData?.uSkin) skins.add(m) })
  shot('2 no picture grading', true)
  // the studio: big lamps in front of him, light from all round
  const L = []; R.scene.traverse((o) => { if (o.isLight) L.push([o, o.intensity]) })
  const spot = R.bankLights[0], env = R.scene.environmentIntensity
  for (const [l] of L) l.intensity = 0
  const lamps = [[50, 7, 5, 2.6], [-60, 8, 2, 1.1], [180, 8, 6, 2]].map(([deg, d, up, e]) => { const l = new spot.constructor(0xffffff, e, 0, 0.35, 0.5, 0); l.position.copy(at(deg, d, up)); l.target.position.copy(h); R.scene.add(l, l.target); return l })
  R.scene.environmentIntensity = 0.75; R.scene.updateMatrixWorld(true)
  shot('3 studio lamps, same arena')
  for (const l of lamps) R.scene.remove(l, l.target)
  for (const [l, i] of L) l.intensity = i
  R.scene.environmentIntensity = env
  // arena lamps, plus light coming back up off the ice
  R.hemiLight.groundColor.set(0xffffff); R.hemiLight.intensity *= 5
  shot('4 arena plus ice bounce')
  return { imgs, n: skins.size }
}, Number(opt('man', 1)))
console.log('skins', imgs.n)
for (const [k, u] of Object.entries(imgs.imgs)) writeFileSync(`${out}/${k}.png`, Buffer.from(u.split(',')[1], 'base64'))
await b.close()
