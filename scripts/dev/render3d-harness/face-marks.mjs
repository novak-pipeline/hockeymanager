// The marks of a fight on a man's face (src/render3d/faceMarks.ts), close, under the match's own lamps. Silent. Draws: only with a render slot.
//   R3D_PORT=5209 node scripts/dev/render3d-harness/face-marks.mjs <out.jpg> '<json: rows of cells>' [--px=480] [--heads=<dir of head files, man-faces.mjs>]
// A cell: { head?: 'dhm-0001.a28' (none = the general head), tone?: 0..5, marks: [{ place, side, force, cut? }], days?: n, since?: s since the punch (days 0), wiped?: s since it was wiped,
//   az?: degrees round to his left, blood?: false, say?: caption, sweater?: 1 (further back, with his chest), away?: 1 (the side in white) }
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const [out, json, ...rest] = process.argv.slice(2), opt = (k, d) => rest.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const rows = JSON.parse(json), px = Number(opt('px', 480)), base = '/@fs/' + resolve(opt('heads', '.')).replace(/\\/g, '/')
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: px * 2, height: px * 2 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
p.on('console', (m) => (m.type() === 'error' || /no face|Shader|unavailable/.test(m.text())) && !/X4122|X4000|Failed to load/.test(m.text()) && console.log(m.text().slice(0, 900)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5209}/?hud=0&w=${px * 2}&h=${px * 2}&seed=9&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&detail=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await p.waitForTimeout(3000)
p.setDefaultTimeout(0)
await p.evaluate((s) => { window.__src = s }, resolve('src/render3d').replace(/\\/g, '/'))
const url = await p.evaluate(async ({ rows, px, base }) => {
  const R = window.__r3d, src = '/@fs/' + window.__src
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  const draw = R.composer.render.bind(R.composer); R.composer.render = () => {}
  let c = performance.now() + 1000; performance.now = () => c
  R.seekFraction(0.2); R.play(); for (let i = 0; i < 90; i++) { c += 1000 / 60; R.animLoop(c) }
  R.ownerAtlasUp?.flush(); if (R.lensPass) R.lensPass.enabled = false; if (R.blurPass) R.blurPass.enabled = false
  const { loadManFace, putFace } = await import(src + '/manFace.ts'), { markedAt, putMarks } = await import(src + '/faceMarks.ts')
  const men = [R.homePoses, R.awayPoses].map((l) => l.filter((m) => m.rig.visible && !m.rig.goalie)[1])
  const cam = R.camera, V = cam.position.constructor, sheet = document.createElement('canvas'), n = Math.max(...rows.map((r) => r.length)); sheet.width = n * px; sheet.height = rows.length * px
  const x = sheet.getContext('2d'); x.font = '15px sans-serif'
  for (const [j, row] of rows.entries()) for (const [i, q] of row.entries()) {
    const man = q.away ? men[1] : men[0], rig = man.rig, gear = rig.mesh.material[1], bones = rig.bones
    if (q.tone !== undefined) rig.setSkinTone(q.tone)
    putFace(gear, q.head ? await loadManFace(`${base}/${q.head}`) : null)
    // (tonight's as a fight `since` s ago would leave them: the same sums)
    const days = q.days ?? 0, since = q.since ?? 1200, worn = q.marks.map((m) => ({ ...m, days }))
    let on
    if (days > 0) on = markedAt('x', 0, worn, [], q.blood !== false)
    else on = markedAt('x', since, [], [{ absT: 0, home: 'x', away: 'y', beats: [], boxAt: since - 20 - (q.wiped ?? -1), blows: { home: q.marks.map((m) => ({ ...m, at: 0 })), away: [] } }], q.blood !== false)
    putMarks(gear, on); rig.setStained(on?.drops ?? 0, on?.dry ?? 0, 0.37); rig.mesh.skeleton.swung?.()
    rig.root.updateMatrixWorld(true)
    const H = bones.head.getWorldPosition(new V()), f = new V(0, 0, 1).applyQuaternion(bones.head.getWorldQuaternion(cam.quaternion.clone())); f.y = 0; f.normalize()
    const a = ((q.az ?? 0) * Math.PI) / 180, d = new V(f.x * Math.cos(a) + f.z * Math.sin(a), 0.04, f.z * Math.cos(a) - f.x * Math.sin(a))
    H.y += q.sweater ? -0.55 : 0.1; cam.position.copy(H).addScaledVector(d, q.sweater ? 5.5 : 2.6); cam.fov = 24; cam.near = 0.2; cam.lookAt(H); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
    R.parked.sort(cam, R.menOnIce()); for (const m of [...R.homePoses, ...R.awayPoses]) { m.rig.root.visible = m === man; m.rig.mesh.frustumCulled = false }
    R.scene.updateMatrixWorld(true); draw(1 / 60); draw(1 / 60)
    x.drawImage(R.renderer.domElement, i * px, j * px, px, px)
    if (q.say) { x.fillStyle = '#000a'; x.fillRect(i * px, j * px, px, 24); x.fillStyle = '#fff'; x.fillText(q.say, i * px + 6, j * px + 17) }
  }
  return sheet.toDataURL('image/jpeg', 0.92)
}, { rows, px, base }).catch((e) => { console.log(String(e).slice(0, 900)); return null })
if (url) writeFileSync(out, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
await b.close()
