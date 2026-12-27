// How the arena's light falls on a skater: the same frozen frames drawn with one thing changed, close up and from the game camera.
//   node scripts/dev/render3d-harness/player-light.mjs <outDir> --v=before:5195:?shadows=0 --v=now:5195: [--men=1,3] [--at=0.2] [--style=arenaLights]
// ?tone=agx|aces,<exposure>. ?light=<ambient>,<surroundings>,<banks>[,<back lights>] multiplies the arena's lights. ?shadows=0|1 is set on the page here (player bodies receive shadows or not). Silent. Writes sheet.jpg, one row per variant.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), out = args[0]
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const variants = args.filter((a) => a.startsWith('--v=')).map((a) => { const [n, port, ...x] = a.slice(4).split(':'); return { n, port, extra: x.join(':') } })
const px = Number(opt('px', 800))
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
let names = []
for (const { n, port, extra } of variants) {
  const p = await b.newPage({ viewport: { width: px, height: px } })
  p.on('pageerror', (e) => console.log('ERR', n, String(e).slice(0, 300)))
  p.on('console', (m) => (m.type() === 'error' || /Shader/.test(m.text())) && console.log(n, m.text().slice(0, 400)))
  await p.goto(`http://localhost:${port}/?hud=0&w=${px}&h=${px}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=${opt('style', 'arenaLights')}&${extra}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await p.waitForTimeout(4000)
  const r = await p.evaluate(({ at, men, shadows, light, tone }) => {
    const R = window.__r3d, imgs = {}
    R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
    const draw = R.composer.render.bind(R.composer)
    if (shadows !== null) for (const g of R.batch.rigs) { g.mesh.receiveShadow = shadows; for (const m of [g.mesh.material].flat()) m.needsUpdate = true }
    if (tone) { R.renderer.toneMapping = tone[0]; R.renderer.toneMappingExposure = tone[1] }
    if (light) {
      R.hemiLight.intensity *= light[0]; R.scene.environmentIntensity *= light[1]
      for (const l of R.bankLights) l.intensity *= light[2]
      for (const l of R.rimLights) l.intensity *= light[3] ?? 1
    }
    R.play(); R.composer.render = () => {}
    let c = performance.now() + 1000
    R.seekFraction(at)
    for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) }
    R.ownerAtlasUp?.flush()
    if (R.lensPass) R.lensPass.enabled = false
    draw(1 / 60); imgs.broadcast = R.renderer.domElement.toDataURL('image/png')
    const cam = R.camera, V3 = cam.position.constructor
    const all = [...R.homePoses, ...R.awayPoses].filter((q) => q.rig.visible && !q.rig.goalie).map((q) => q.rig)
    for (const k of men) for (const [v, az, d] of [['front', 30, 8.5], ['back', 200, 8.5], ['face', 12, 3.6]]) {
      const B = all[k].bones, ch = B.chest.getWorldPosition(new V3()), f = new V3(0, 0, 1).transformDirection(B.chest.matrixWorld)
      const a = Math.atan2(f.x, f.z) + (az * Math.PI) / 180
      cam.position.set(ch.x + Math.sin(a) * d, ch.y + (v === 'face' ? 0.9 : 1.2), ch.z + Math.cos(a) * d); cam.fov = 32
      if (v === 'face') { const h = B.head.getWorldPosition(new V3()); cam.lookAt(h.x, h.y + 0.1, h.z) } else cam.lookAt(ch.x, ch.y - 0.7, ch.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
      // (the game thickens far sticks so they can be seen: size them for THIS camera, or a close-up shows a plank)
      const ppf = R.renderer.domElement.height / 2 / Math.tan((cam.fov * Math.PI) / 360); for (const g of all) g.syncStick(cam, ppf)
      R.scene.updateMatrixWorld(true)
      draw(1 / 60); imgs[`m${k}-${v}`] = R.renderer.domElement.toDataURL('image/png')
    }
    // the cost of a frame, drawn 60 times and waited for
    const gl = R.renderer.getContext(), px4 = new Uint8Array(4), t0 = performance.now()
    for (let i = 0; i < 60; i++) { draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px4) }
    return { imgs, ms: (performance.now() - t0) / 60 }
  }, { at: Number(opt('at', 0.2)), men: opt('men', '1,7').split(',').map(Number), shadows: extra.includes('shadows=0') ? false : extra.includes('shadows=1') ? true : null, light: /light=([\d.,]+)/.exec(extra)?.[1].split(',').map(Number) ?? null, tone: /tone=(\w+),([\d.]+)/.test(extra) ? [RegExp.$1 === 'agx' ? 6 : 4, Number(RegExp.$2)] : null })
  names = Object.keys(r.imgs)
  console.log(n, 'draw', r.ms.toFixed(1), 'ms')
  for (const [k, u] of Object.entries(r.imgs)) writeFileSync(`${out}/${n}-${k}.png`, Buffer.from(u.split(',')[1], 'base64'))
  await p.close()
}
await b.close()
const py = `import sys
from PIL import Image,ImageDraw
out,vs,ns=sys.argv[1],sys.argv[2].split(','),sys.argv[3].split(',')
a=[[Image.open(f'{out}/{v}-{n}.png').convert('RGB') for n in ns] for v in vs]; s=a[0][0].width
w=Image.new('RGB',(s*len(ns),s*len(vs)))
for y,r in enumerate(a):
  for x,i in enumerate(r): w.paste(i,(x*s,y*s))
  ImageDraw.Draw(w).text((10,y*s+10),vs[y],fill='yellow')
w.save(f'{out}/sheet.jpg',quality=92)`
spawnSync('python', ['-c', py, out, variants.map((v) => v.n).join(','), names.join(',')], { stdio: 'inherit' })
