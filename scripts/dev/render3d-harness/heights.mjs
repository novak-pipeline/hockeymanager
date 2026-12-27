// The same men, the same play, drawn at other heights: how high their heads are over the ice, how far a limb has to be pulled longer to
// reach its glove or skate, and one picture of three sizes side by side.
//   node scripts/dev/render3d-harness/heights.mjs <port> <out.jpg> [--cm=173,185.5,206] [--from=60] [--secs=60] [--seed=3] [--man=reach]
//   --man=reach: the picture is of the man whose arms are pulled longest at the last size, not of the one who stands straightest
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
const [port, file] = process.argv.slice(2), f = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 900, height: 900 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${port}/?hud=0&w=900&h=900&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 })
await p.waitForTimeout(3500)
const src = `/@fs/${process.cwd().replace(/\\/g, '/')}/src/render3d/build.ts`
const out = await p.evaluate(async ({ src, cms, from, secs, reach }) => {
  const { buildOf } = await import(/* @vite-ignore */ src), R = window.__r3d, V = R.camera.position.constructor
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}; if (R.parked) R.parked.frustum.intersectsSphere = () => true
  const real = R.composer.render.bind(R.composer), men = [...R.homePoses, ...R.awayPoses].filter((q) => !q.rig.goalie), rows = []
  let now = performance.now(); performance.now = () => now
  const step = () => { now += 1000 / 60; R.animLoop(now) }, size = {}
  for (const q of men) { const was = q.rig.setBuild.bind(q.rig); q.rig.setBuild = () => was(size.now); q.rig.reallySize = was }
  const all = (cm) => { size.now = buildOf('x', { heightCm: cm, weightKg: 90.5 * (cm / 185.5) ** 2.2 }); for (const q of men) q.rig.reallySize(size.now) }
  const headTop = (rig) => { const s = rig.mesh.skeleton, i = s.follow.names.indexOf('Head'), v = s.at[i].clone(); return v.applyMatrix4(s.now[i]).applyMatrix4(rig.mesh.matrixWorld).y }
  for (const cm of cms) {
    all(cm); R.composer.render = () => {}
    R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 90; i++) step()
    const to = R.clockPos + secs, arm = [], leg = [], tall = []
    while (R.clockPos < to) { step(); for (const q of men) if (q.mode === 'play' && q.playerId && q.rig.visible) { const s = q.rig.mesh.skeleton.stretch; arm.push(s.arm); leg.push(s.leg); tall.push(headTop(q.rig)) } }
    const at = (a, k) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(k * a.length))].toFixed(3), over = (a, k) => +(100 * a.filter((x) => x > k).length / a.length).toFixed(2)
    rows.push({ cm, n: arm.length, neckMid: at(tall, 0.5), neckHigh: at(tall, 0.95), 'arm>1.02 %': over(arm, 1.02), 'arm>1.1 %': over(arm, 1.1), armMost: at(arm, 1), 'leg>1.02 %': over(leg, 1.02), 'leg>1.1 %': over(leg, 1.1), legMost: at(leg, 1) })
  }
  // the picture: one man standing most upright, in each size where he is
  const q = men.filter((m) => m.mode === 'play' && m.rig.visible && m.playerId).sort((a, c) => (reach ? c.rig.mesh.skeleton.stretch.arm - a.rig.mesh.skeleton.stretch.arm : headTop(c.rig) - headTop(a.rig)))[0]
  const c = document.createElement('canvas'); c.width = 600 * cms.length; c.height = 900
  const g = c.getContext('2d'), cam = R.camera, root = q.rig.root.position, yaw = q.rig.root.rotation.y
  if (R.lensPass) R.lensPass.enabled = false
  for (const m of [...men, R.homeGoaliePose, R.awayGoaliePose]) if (m !== q) m.rig.visible = false
  for (const [i, cm] of cms.entries()) {
    all(cm); q.rig.root.updateMatrixWorld(true); q.rig.mesh.skeleton.update()
    cam.position.set(root.x + Math.sin(yaw + 0.5) * 17, 3.6, root.z + Math.cos(yaw + 0.5) * 17); cam.fov = 30; cam.aspect = 1; cam.lookAt(new V(root.x, 3.1, root.z)); cam.updateProjectionMatrix()
    R.scene.updateMatrixWorld(true); real(1 / 60)
    g.drawImage(R.renderer.domElement, R.renderer.domElement.width / 6, 0, R.renderer.domElement.width * 2 / 3, R.renderer.domElement.height, i * 600, 0, 600, 900)
    g.fillStyle = '#ff0'; g.font = '30px sans-serif'; const inch = Math.round(cm / 2.54); g.fillText(`${Math.floor(inch / 12)}'${inch % 12}" (${cm} cm)`, i * 600 + 14, 40)
  }
  return { rows, jpg: c.toDataURL('image/jpeg', 0.92).slice(23) }
}, { src, cms: f('cm', '173,185.5,206').split(',').map(Number), from: Number(f('from', 60)), secs: Number(f('secs', 60)), reach: f('man') === 'reach' })
mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(out.jpg, 'base64')); console.table(out.rows); await b.close()
