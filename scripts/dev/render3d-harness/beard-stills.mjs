// The beards of the Cup night, close: the captain with the Cup up in the show's own camera, then each bearded man without a helmet from the front. Silent.
//   R3D_PORT=5231 node scripts/dev/render3d-harness/beard-stills.mjs <outDir> [headsDir who,who (men of the pack instead of the general head)]
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const [out, heads, who] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.exposeFunction('keep', (n, u) => writeFileSync(`${out}/${n}.png`, Buffer.from(u.split(',')[1], 'base64')))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=1920&h=1080&seed=3&engine=agent&model=owner&kits=1&style=tvBroadcast&after=won`)
await p.waitForFunction(() => '__pregame' in window, null, { timeout: 120000 })
await p.waitForTimeout(3000)
console.log(await p.evaluate(async ({ base, who, src }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now() + 1000
  window.__pregame()
  const S = window.__show, up = S.shots.find((q) => q.name === 'captain-up'), to = up.from + (up.to - up.from) * 0.7
  while (R.clockPos + S.secs < to) R.animLoop((now += 1000 / 60))
  if (who.length) {
    const { loadManFace, putFace } = await import(src + '/manFace.ts')
    let k = 0
    for (const q of R.homePoses) { const f = await loadManFace(`${base}/${who[k++ % who.length]}`); q.rig.setSkinTone(f?.tone ?? 2); putFace(q.rig.mesh.material[1], f) }
    for (let i = 0; i < 4; i++) R.animLoop((now += 1000 / 240))
  }
  const shot = async (n) => window.keep(n, R.renderer.domElement.toDataURL('image/png'))
  R.composer.render(1 / 60); await shot('captain')
  const cam = R.camera, V3 = cam.position.constructor, names = []
  for (const q of R.homePoses) {
    if (!q.rig.visible || !q.rig.root.visible) continue
    let hair = null; q.rig.root.traverse((o) => { if (o.name === 'cup-hair') hair = o })
    if (!hair || hair.material.userData.uTop.value < 8 || (!who.length && hair.material.userData.uBeard.value < 0.4)) continue
    const h = q.rig.bones.head, t = h.getWorldPosition(new V3()), f = new V3(0, 0, 1).transformDirection(h.matrixWorld)
    for (const [n, d] of [['near', 4], ['far', 11]]) {
      cam.position.set(t.x + f.x * d + f.z * d * 0.4, t.y + 0.1, t.z + f.z * d - f.x * d * 0.4); cam.fov = 26; cam.lookAt(t.x, t.y + 0.1, t.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      R.composer.render(1 / 60); await shot(`${n}-${names.length}`)
    }
    names.push(`${q.playerId} beard ${hair.material.userData.uBeard.value.toFixed(2)}`)
    if (names.length >= 4) break
  }
  return names.join('\n')
}, { base: heads ? '/@fs/' + resolve(heads).replace(/\\/g, '/') : '', who: who ? who.split(',') : [], src: '/@fs/' + resolve('src/render3d').replace(/\\/g, '/') }))
await b.close()
