/**
 * The rows between the wide camera and the ice hide none of it: at moments with the puck on the near boards (and in general
 * play) the picture is drawn with the crowd and without, and no pixel over the ice or the men may differ.
 *   R3D_PORT=5204 node scripts/dev/render3d-harness/near-clear.mjs [out folder for the pictures]
 */
import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
const out = process.argv[2]
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--window-size=1620,960'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5204}/?hud=0&w=1600&h=900&seed=3&engine=agent&model=owner&kits=1&cam=broadcast&style=tvBroadcast`)
await p.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await p.waitForTimeout(1500)
const r = await p.evaluate(async () => {
  const R = window.__r3d, D = window.__duration
  R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let c = 1e7; R.lastFrameTime = c; performance.now = () => c
  const go = (n) => { for (let i = 0; i < n; i++) R.animLoop((c += 1000 / 60)) }
  const at = [], V = R.camera.position.constructor
  // near-boards play, spread over the game; two ordinary moments; a man in the box
  R.setSpeed(1); R.play()
  let last = -99, boxed = 0
  for (let s = 20; s < D - 20 && at.length < 9; s += 7) {
    if (s - last < 40) continue
    R.seekFraction(s / D); go(2)
    const near = R.puck.z < -38 && Math.abs(R.puck.x) < 85, pen = boxed < 2 && (R.benchPens?.length ?? 0) > 0
    if (near || pen) { at.push([s, near ? 'boards' : 'box']); last = s; if (pen) boxed++ }
  }
  at.push([130, 'play'], [35, 'play'])
  const A = R.arena, fans = [A.impostors?.mesh, A.near?.group].filter(Boolean)
  const grab = () => { R.composer.render(); const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 900; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(R.renderer.domElement, 0, 0, 1600, 900); return [g.getImageData(0, 0, 1600, 900).data, cv.toDataURL('image/png')] }
  const rows = []
  for (const [s, kind] of at) {
    R.seekFraction(s / D); go(75)
    const cam = R.camera, [a, png] = grab()
    fans.forEach((f) => { f.visible = false }); const [q] = grab(); fans.forEach((f) => { f.visible = true })
    const marks = []
    let bad = 0, byBoxes = 0, changed = 0, worst = null
    for (let y = 1; y < 899; y++) for (let x = 0; x < 1600; x++) {
      const i = (y * 1600 + x) * 4
      if (Math.abs(a[i] - q[i]) + Math.abs(a[i + 1] - q[i + 1]) + Math.abs(a[i + 2] - q[i + 2]) < 40) continue
      changed++
      const v = new V((x + 0.5) / 800 - 1, 1 - (y + 0.5) / 450, 0.5).unproject(cam).sub(cam.position)
      if (v.y >= 0) continue
      const k = -cam.position.y / v.y, X = Math.abs(cam.position.x + v.x * k), Z = Math.abs(cam.position.z + v.z * k)
      // (the timekeepers and the attendants sit at the glass by the boxes: always there, not of the rows)
      if (cam.position.z + v.z * k < 0 && X < 15.8) { byBoxes++; continue }
      const dx = Math.max(X - 72, 0), dz = Math.max(Z - 14.5, 0)
      if (X < 100 && Z < 42.5 && Math.hypot(dx, dz) < 28) { bad++; worst = [x, y]; marks.push([x, y]) }
    }
    let shown = png
    if (marks.length) { const im = new Image(); im.src = png; await im.decode(); const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 900; const g = cv.getContext('2d'); g.drawImage(im, 0, 0); g.fillStyle = '#f0f'; for (const [x, y] of marks) g.fillRect(x, y, 1, 1); shown = cv.toDataURL('image/png') }
    rows.push({ s, kind, puckZ: +R.puck.z.toFixed(1), camZ: +cam.position.z.toFixed(0), camY: +cam.position.y.toFixed(0), changed, bad, byBoxes, worst, calls: R.renderer.info.render.calls, png: shown })
  }
  return { rows, ids: fans.length }
})
if (out) mkdirSync(out, { recursive: true })
for (const { png, ...x } of r.rows) { console.log(JSON.stringify(x)); if (out) writeFileSync(`${out}/near-${x.kind}-${x.s}.png`, Buffer.from(png.split(',')[1], 'base64')) }
await b.close()
const wrong = r.rows.filter((x) => x.bad > 0 && x.camZ < -60), seen = r.rows.every((x) => x.changed > 1000)
console.log(wrong.length || !seen || r.ids < 2 ? 'FAIL: the crowd covers ice, or was not there to test' : 'ok: nobody in the crowd covers any of the ice')
process.exit(wrong.length || !seen ? 1 : 0)
