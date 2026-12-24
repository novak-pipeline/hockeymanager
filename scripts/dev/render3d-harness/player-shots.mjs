// Close-up stills of the players, the same frozen frame in every variant, for judging model and kit work.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/player-shots.mjs <outDir> --v=before:round=1 --v=after: [--at=0.2,0.37] [--only=front,back]
// A variant is name:extra-url-query. Writes <shot>-<variant>.png and <shot>.jpg (variants side by side, needs Python + Pillow).
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), out = args[0]
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const variants = args.filter((a) => a.startsWith('--v=')).map((a) => { const s = a.slice(4), i = s.indexOf(':'); return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)] })
if (!variants.length) variants.push(['now', ''])
const at = opt('at', '0.2,0.37').split(',').map(Number), only = opt('only', '')?.split(',').filter(Boolean)
const px = Number(opt('px', 900)), style = opt('style', 'arenaLights'), port = process.env.R3D_PORT ?? 5193, seed = opt('seed', 3)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const names = new Set()
await Promise.all(variants.map(async ([v, extra]) => {
  const p = await b.newPage({ viewport: { width: px, height: px } })
  p.on('pageerror', (e) => console.log('ERR', v, String(e).slice(0, 300)))
  p.on('console', (m) => (m.type() === 'error' || /unavailable|Shader|not loaded/.test(m.text())) && console.log(v, m.text().slice(0, 500)))
  await p.goto(`http://localhost:${port}/?hud=0&w=${px}&h=${px}&seed=${seed}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=${style}&${extra}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await p.waitForTimeout(3000)
  const imgs = await p.evaluate(({ at, only }) => {
    const R = window.__r3d, imgs = {}
    R.renderer.setAnimationLoop(null)
    R.adaptQuality = () => {}
    const draw = R.composer.render.bind(R.composer)
    R.play()
    let c = performance.now() + 1000
    at.forEach((f, n) => {
      R.composer.render = () => {}
      R.seekFraction(f)
      for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) }
      R.ownerAtlasUp?.flush()
      const want = (k) => !only.length || only.some((o) => `${n}-${k}`.includes(o))
      const lens = R.lensPass?.enabled
      if (want('wide')) { draw(1 / 60); imgs[`${n}-wide`] = R.renderer.domElement.toDataURL('image/png') }
      const cam = R.camera, was = [cam.position.clone(), cam.quaternion.clone(), cam.fov]
      const shot = (k, rig, az, d, y, fov, drop = 0.4, bone = 'chest') => {
        if (!rig || !want(k)) return
        const h = rig.bones[bone].getWorldPosition(cam.position.clone()), a = rig.root.rotation.y + az
        if (R.lensPass) R.lensPass.enabled = false
        cam.position.set(h.x + Math.sin(a) * d, y, h.z + Math.cos(a) * d)
        cam.fov = fov
        cam.lookAt(h.x, h.y - drop, h.z)
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
        // (the game thickens far sticks so they can be seen: size them for THIS camera, or a close-up shows a plank)
        const ppf = R.renderer.domElement.height / 2 / Math.tan((cam.fov * Math.PI) / 360); for (const g of [...H, ...A, ...G]) g.syncStick(cam, ppf)
        R.scene.updateMatrixWorld(true)
        draw(1 / 60)
        imgs[`${n}-${k}`] = R.renderer.domElement.toDataURL('image/png')
      }
      const vis = (a, g) => a.filter((q) => q.rig.visible && !!q.rig.goalie === g).map((q) => q.rig)
      const H = vis(R.homePoses, false), A = vis(R.awayPoses, false)
      const G = Object.values(R).flatMap((v) => (Array.isArray(v) ? v : [v])).filter((q) => q?.rig?.goalie && q.rig.visible && q.rig.mesh).map((q) => q.rig)
      shot('homeFront', H[1], 0.35, 6.5, 4.8, 36)
      shot('homeBack', H[0], 2.8, 6.5, 4.8, 36)
      shot('homeSide', H[2], 1.5, 6.5, 4.4, 36)
      shot('awayFront', A[1], 0.4, 6.5, 4.8, 36)
      shot('awayBack', A[0], 2.6, 6.5, 4.8, 36)
      shot('awaySide', A[2], -1.5, 6.5, 4.4, 36)
      shot('legs', H[1], 0.6, 5.5, 2.6, 40, 0.6, 'hips')
      // the same man turned under the same lamps (the camera stays)
      for (const [t, rig] of [['Home', H[1]], ['Away', A[1]]]) for (const deg of [0, 90, 180]) {
        if (!rig || !want('turn' + t + deg)) continue
        const was = rig.root.rotation.y, by = (deg * Math.PI) / 180
        rig.root.rotation.y = was + by; R.scene.updateMatrixWorld()
        shot('turn' + t + deg, rig, 0.35 - by, 6.5, 4.8, 36)
        rig.root.rotation.y = was; R.scene.updateMatrixWorld()
      }
      shot('skate', A[1], 0.9, 2.6, 1.6, 34, 0.35, 'foot_L')
      shot('glove', A[1], 0.5, 2.4, 4.0, 30, 0.1, 'hand_L')
      shot('gloveBack', A[1], -0.6, 2.4, 4.0, 30, 0.1, 'hand_R')
      shot('face', H[1], 0.3, 3, 5.6, 24, 0, 'head')
      shot('goalieFront', G[0], 0.3, 7.5, 4.4, 36, 0.8)
      shot('goalieBack', G[1], 2.8, 7.5, 4.6, 36, 0.8)
      shot('mid', H[1], 0.6, 16, 6.5, 30, 0.8)
      shot('official', R.officials().map((l) => l.rig).filter((r) => r.visible)[0], 0.4, 6.8, 4.8, 36, 0.6)
      const crew = R.officials().map((l) => l.rig).filter((r) => r.visible)
      shot('officialBack', crew[0], 2.7, 7.5, 4.8, 36, 0.8)
      shot('officialFar', crew[1], 0.6, 13, 6, 34, 1)
      shot('officialFeet', crew[0], 0.4, 3.4, 1.8, 34, 0.35, 'foot_R')
      shot('officialNeck', crew[0], 0.4, 3, 5.4, 34, 0.3, 'neck')
      shot('hand', crew[0], 0.7, 2.6, 4.2, 28, 0.1, 'hand_L')
      shot('handBack', crew[1] ?? crew[0], -2.4, 2.6, 4.2, 28, 0.1, 'hand_R')
      if (R.lensPass) R.lensPass.enabled = lens
      cam.position.copy(was[0]); cam.quaternion.copy(was[1]); cam.fov = was[2]; cam.updateProjectionMatrix()
    })
    return imgs
  }, { at, only: only ?? [] })
  for (const [n, u] of Object.entries(imgs)) { names.add(n); writeFileSync(`${out}/${n}-${v}.png`, Buffer.from(u.split(',')[1], 'base64')) }
}))
await b.close()
const py = `import sys
from PIL import Image
out,vs,ns=sys.argv[1],sys.argv[2].split(','),sys.argv[3].split(',')
for n in ns:
  a=[Image.open(f'{out}/{n}-{v}.png').convert('RGB') for v in vs]
  w=Image.new('RGB',(sum(i.width for i in a),a[0].height)); x=0
  for i in a: w.paste(i,(x,0)); x+=i.width
  w.save(f'{out}/{n}.jpg',quality=92)`
const r = spawnSync('python', ['-c', py, out, variants.map((v) => v[0]).join(','), [...names].join(',')], { stdio: 'inherit' })
console.log('shots', names.size, 'variants', variants.length, 'montage', r.status === 0 ? 'ok' : 'failed')
