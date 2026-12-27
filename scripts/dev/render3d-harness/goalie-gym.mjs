// Every goalie shape (src/render3d/goalie/shapes.ts) on the real goalie in his crease: front, his left, behind; one row a shape, with
// what each limb could not reach. For authoring.   R3D_PORT=5206 node scripts/dev/render3d-harness/goalie-gym.mjs <out.jpg> [--only=SET,FLY] [--w=520] [--cams=front,left,back,rear,low] [--at=12]
//   --try='{"A":{"glove":{"p":[1.5,2.5,1]}}}': the stance with parts of it changed, one row each
import { createRequire } from 'node:module'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 900, height: 700 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 600)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=900&h=700&seed=3&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 180000 })
await p.waitForTimeout(3500)
const src = `/@fs/${process.cwd().replace(/\\/g, '/')}/src/render3d/goalie/`
const out = await p.evaluate(async ({ src, only, w, cams, tries, at }) => {
  const S = await import(/* @vite-ignore */ src + 'shapes.ts'), G = await import(/* @vite-ignore */ src + 'goalieRig.ts')
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; if (R.parked) R.parked.frustum.intersectsSphere = () => true // (or a man off the game camera is not drawn)
  let now = performance.now(); for (let i = 0; i < 5; i++) R.animLoop((now += 33)); R.ownerAtlasUp?.flush()
  for (const [k, part] of Object.entries(tries)) S.SHAPES[k] = S.withPart(S.SET, part)
  const names = only ? only.split(',') : Object.keys(tries).length ? Object.keys(tries) : Object.keys(S.SHAPES), h = Math.round(w * 700 / 900)
  const c = document.createElement('canvas'); c.width = w * cams.length; c.height = h * names.length
  const g = c.getContext('2d'), cam = R.camera, V = cam.position.constructor, log = []
  for (const p of [...R.homePoses, ...R.awayPoses]) p.rig.visible = false
  const gk = R.homeGoaliePose, e = Math.sign(gk.worldX.pos), real = R.composer.render.bind(R.composer)
  if (R.lensPass) R.lensPass.enabled = false
  // --at=12: that far out from the goal line, clear of the net
  for (const [i, n] of names.entries()) {
    G.poseGoalie(gk.rig, { x: e * (84.5 - at), z: 0, yaw: -e * Math.PI / 2, shape: S.SHAPES[n], puck: [0.5, 0.1, 25] })
    log.push(n + ' ' + JSON.stringify(Object.fromEntries(Object.entries(G.lastReach).map(([k, x]) => [k, +x.toFixed(2)]))))
    for (const [j, k] of cams.entries()) {
      const f = { front: [-10, 3, 0], left: [0, 3, e > 0 ? 10 : -10], back: [9.5, 5, 0], three: [-8, 4, e > 0 ? 6 : -6], top: [-0.01, 12, 0], rear: [5, 4.4, 6], low: [-7, 1.4, e > 0 ? 3 : -3] }[k]
      cam.position.set(e * (84.5 - at + f[0]), f[1], f[2]); cam.fov = 34; cam.lookAt(new V(e * (84.5 - at), 2, 0)); cam.updateProjectionMatrix(); R.scene.updateMatrixWorld(true); real(1 / 60)
      g.drawImage(R.renderer.domElement, j * w, i * h, w, h)
      g.fillStyle = '#ff0'; g.font = '18px sans-serif'; g.fillText(n + ' ' + k, j * w + 6, i * h + 20)
    }
  }
  return { log, jpg: c.toDataURL('image/jpeg', 0.9).slice(23) }
}, { src, only: opt('only', ''), w: Number(opt('w', 520)), cams: opt('cams', 'front,left,back').split(','), tries: JSON.parse(opt('try', '{}')), at: Number(opt('at', 0)) })
mkdirSync(dirname(args[0]), { recursive: true }); writeFileSync(args[0], Buffer.from(out.jpg, 'base64')); console.log(out.log.join('\n')); await b.close()
