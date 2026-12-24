// A skater's head, neck and collar close up, in the same frozen skating frame for every variant: head up, turned, dropped.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/head-shots.mjs <outDir> --v=today: --v=new:skater=new [--at=0.2] [--man=1] [--team=home] [--only=up-front]
// Silent. Writes <pose>-<view>-<variant>.png and <pose>-<view>.jpg (variants side by side, needs Python + Pillow).
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), out = args[0]
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const variants = args.filter((a) => a.startsWith('--v=')).map((a) => { const s = a.slice(4), i = s.indexOf(':'); return [s.slice(0, i), s.slice(i + 1)] })
const px = Number(opt('px', 1000)), only = opt('only', '').split(',').filter(Boolean)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ executablePath: opt('chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const names = new Set()
for (const [v, extra] of variants) {
  const p = await b.newPage({ viewport: { width: px, height: px } })
  p.on('pageerror', (e) => console.log('ERR', v, String(e).slice(0, 300)))
  p.on('console', (m) => (m.type() === 'error' || /unavailable|not loaded|Shader/.test(m.text())) && console.log(v, m.text().slice(0, 500)))
  await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5193}/?hud=0&w=${px}&h=${px}&seed=${opt('seed', 3)}&engine=agent&model=owner&kits=1&cam=broadcast&blur=0&style=arenaLights&${extra}`)
  await p.waitForFunction(() => '__r3d' in window, null, { timeout: 90000 })
  await p.waitForTimeout(4000)
  const imgs = await p.evaluate(({ at, man, team, only }) => {
    const R = window.__r3d, imgs = {}
    R.renderer.setAnimationLoop(null)
    R.adaptQuality = () => {}
    const draw = R.composer.render.bind(R.composer)
    R.play()
    R.composer.render = () => {}
    let c = performance.now() + 1000
    R.seekFraction(at)
    for (let i = 0; i < 120; i++) { c += 1000 / 60; R.animLoop(c) }
    R.ownerAtlasUp?.flush()
    if (R.lensPass) R.lensPass.enabled = false
    const cam = R.camera, V3 = cam.position.constructor, up = new V3(0, 1, 0)
    const rig = (team === 'home' ? R.homePoses : R.awayPoses).filter((q) => q.rig.visible && !q.rig.goalie).map((q) => q.rig)[man]
    const B = rig.bones, was = [B.neck.quaternion.clone(), B.head.quaternion.clone()]
    const ahead = () => new V3(0, 0, 1).transformDirection(B.head.matrixWorld)
    const chest = new V3(0, 0, 1).transformDirection(B.chest.matrixWorld); chest.y = 0; chest.normalize()
    const side = new V3().crossVectors(up, chest).normalize(), a0 = Math.atan2(chest.x, chest.z)
    const pose = (yaw, pitch) => {
      B.neck.quaternion.copy(was[0]); B.head.quaternion.copy(was[1]); R.scene.updateMatrixWorld(true)
      // from wherever the clip has it, his face goes level and square to his chest, then turns as asked
      const f = ahead(), y0 = Math.atan2(f.x, f.z) - a0, y = Math.atan2(Math.sin(y0), Math.cos(y0))
      R.turnBone(B.neck, up, (yaw - y) * 0.45); R.turnBone(B.head, up, (yaw - y) * 0.55)
      R.scene.updateMatrixWorld(true)
      const g = ahead(), across = new V3().crossVectors(up, new V3(g.x, 0, g.z)).normalize(), p0 = -Math.asin(Math.max(-1, Math.min(1, g.y)))
      R.turnBone(B.neck, across, (pitch - p0) * 0.45); R.turnBone(B.head, across, (pitch - p0) * 0.55)
      R.scene.updateMatrixWorld(true)
      return p0
    }
    const D = Math.PI / 180, views = { front: [0, 4.2, 0.15], quarter: [40, 4.2, 0.15], side: [90, 4.2, 0.1], back: [155, 4.2, 0.5] }
    const poses = { up: [0, 0], turn: [45, 0], turnR: [-45, 0], drop: [0, 32] }
    const info = []
    for (const [n, [yaw, pitch]] of Object.entries(poses)) {
      info.push(Math.round(pose(yaw * D, pitch * D) / D))
      for (const [k, [az, d, h]] of Object.entries(views)) {
        if (only.length && !only.some((o) => `${n}-${k}`.startsWith(o))) continue
        const at = B.neck.getWorldPosition(new V3()), a = a0 + az * D
        cam.position.set(at.x + Math.sin(a) * d, at.y + h, at.z + Math.cos(a) * d); cam.fov = 26
        cam.lookAt(at.x, at.y + 0.08, at.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.scene.updateMatrixWorld(true)
        draw(1 / 60)
        imgs[`${n}-${k}`] = R.renderer.domElement.toDataURL('image/png')
      }
    }
    return { imgs, info }
  }, { at: Number(opt('at', 0.2)), man: Number(opt('man', 1)), team: opt('team', 'home'), only })
  console.log(v, 'head was pitched', imgs.info[0], 'deg in the clip')
  for (const [n, u] of Object.entries(imgs.imgs)) { names.add(n); writeFileSync(`${out}/${n}-${v}.png`, Buffer.from(u.split(',')[1], 'base64')) }
  await p.close()
}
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
console.log('pictures', names.size, r.status === 0 ? 'ok' : 'montage failed')
