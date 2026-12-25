// Arms from close by: the scorer, his mates and both benches at set moments, for judging hands and elbows. Fixed clock, one browser.
//   R3D_PORT=5206 node scripts/dev/render3d-harness/arm-shots.mjs <out.jpg> --shots=raise:scorer:2.2,ear:bench0:3,calm:bench1:400 [--seed=5] [--w=640] [--cols=4]
//   A shot: reaction (or `calm`), whom (scorer, mateN, p12 = that player, benchN = the N-th stretch of the bench, coach, manN, goalieN, refN, wide = the match camera), seconds after the goal (calm: game time), [:front|side|back|lens]
import { createRequire } from 'node:module'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const args = process.argv.slice(2), opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 960, height: 720 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 600)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5206}/?hud=0&w=960&h=720&seed=${opt('seed', 5)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 240000 })
await p.waitForTimeout(3500)
await p.evaluate(() => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  let now = performance.now(); performance.now = () => now
  const cam = R.camera, V = cam.position.constructor, real = R.composer.render.bind(R.composer)
  if (R.lensPass) R.lensPass.enabled = false
  const cull = R.cullBench.bind(R); let all = false; R.cullBench = () => { if (all) for (const f of R.benchFigs()) f.rig.visible = !!(f.shown && f.spot); else cull() }
  R.composer.render = () => {}
  const step = () => { now += 1000 / 60; R.animLoop(now) }
  let key = null
  window.__shot = (kind, who, t, side, w) => {
    const goals = R.benchGoals, order = ['swipe', 'drag', 'snipe', 'up', 'point', 'raise', 'ear', 'outta', 'tap']
    const gi = Math.max(0, order.indexOf(kind)) % goals.length, G = goals[gi]
    if (kind === 'calm') { if (key !== 'calm' || R.clockPos > t) { R.setCamera('broadcast'); R.seekFraction((t - 4) / window.__duration); R.play(); R.gather = null } key = 'calm'; all = true; for (let i = 0; i < 6000 && R.clockPos < t; i++) step() }
    else {
      if (key !== kind || !R.goalSeq || R.goalSeq.t > t) { R.setCamera('broadcast'); R.seekFraction((G.t - 2) / window.__duration); R.setSpeed(1); R.play(); R.gather = null; for (let i = 0; i < 900 && !R.gather; i++) step(); if (R.gather) R.gather.reaction = kind }
      key = kind; all = true
      for (let i = 0; i < 1200 && R.goalSeq && R.goalSeq.t < t; i++) step()
    }
    step(); R.ownerAtlasUp?.flush()
    const men = [...R.homePoses, ...R.awayPoses].filter((q) => q.rig.visible && q.playerId && !q.rig.goalie)
    let at, dir, dist = 8.5, fov = 40
    if (who.startsWith('bench') || who === 'coach') {
      const s = kind === 'calm' ? 'home' : G.side, c = s === 'home' ? -26 : 26
      if (who === 'coach') { at = new V(c, 5.6, 48.6); dir = new V(0, 0.12, -1); dist = 11 } else { at = new V(c - 9 + 6 * Number(who.slice(5)), 3.9, 46); dir = new V(0, 0.18, -1); dist = 10.5; fov = 42 }
    } else if (who === 'wide') { R.setCamera('broadcast'); step() } else if (who.startsWith('man') || who.startsWith('goalie') || who.startsWith('ref')) {
      // calm play: the N-th skater, goalie or official from close by
      const list = who.startsWith('ref') ? R.officials().filter((q) => q.rig.visible) : [...R.homePoses, ...R.awayPoses].filter((q) => q.rig.visible && !!q.rig.goalie === who.startsWith('goalie'))
      const q = list[Number(who.replace(/\D/g, ''))]; if (!q) return null
      const h = q.rig.bones.hips.matrixWorld.elements, a = q.rig.root.rotation.y + ({ front: 0.35, side: 1.5, left: -1.2, back: Math.PI - 0.4 }[side] ?? 0.35)
      at = new V(h[12], 2.9, h[14]); dir = new V(Math.sin(a), 0.16, Math.cos(a))
    } else {
      const g = R.gather, q = who === 'scorer' ? men.find((m) => m.playerId === g?.scorer) : /^p\d+$/.test(who) ? men.find((m) => m.playerId === who) : men.filter((m) => g?.slots.has(m.playerId))[Number(who.slice(4))]
      if (!q) return null
      const h = q.rig.bones.hips.matrixWorld.elements, a = q.rig.root.rotation.y + ({ front: 0.35, side: 1.5, left: -1.2, back: Math.PI - 0.4 }[side] ?? 0.35)
      at = new V(h[12], Math.max(2.7, h[13] + 0.7), h[14]); dir = new V(Math.sin(a), 0.16, Math.cos(a))
    }
    if (at) { cam.position.copy(at).addScaledVector(dir.normalize(), dist); cam.fov = fov; cam.near = 0.5; cam.lookAt(at) } cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
    const ppf = 720 / 2 / Math.tan((cam.fov * Math.PI) / 360); for (const m of men) m.rig.syncStick(cam, ppf)
    R.scene.updateMatrixWorld(true); for (const q of [R.lensPass, R.blurPass]) if (q) q.enabled = false
    real(1 / 60); real(1 / 60) // (twice: the first is smeared by the cut)
    const c = document.createElement('canvas'); c.width = w; c.height = w * 0.75; const x = c.getContext('2d'); x.drawImage(R.renderer.domElement, 0, 0, c.width, c.height)
    x.fillStyle = '#ff0'; x.font = '16px sans-serif'; x.fillText(`${kind} ${who} ${t}`, 6, 18)
    return c.toDataURL('image/jpeg', 0.92).slice(23)
  }
})
const w = Number(opt('w', 640)), cols = Number(opt('cols', 4)), pics = []
for (const s of opt('shots', '').split(',')) { const [k, who, t, side] = s.split(':'); pics.push(await p.evaluate((a) => window.__shot(...a), [k, who, Number(t), side ?? 'front', w])) }
const jpg = await p.evaluate(async ({ pics, w, cols }) => {
  const c = document.createElement('canvas'), h = w * 0.75; c.width = w * cols; c.height = h * Math.ceil(pics.length / cols); const g = c.getContext('2d')
  for (const [i, s] of pics.entries()) { if (!s) continue; const im = new Image(); im.src = 'data:image/jpeg;base64,' + s; await im.decode(); g.drawImage(im, (i % cols) * w, Math.floor(i / cols) * h) }
  return c.toDataURL('image/jpeg', 0.9).slice(23)
}, { pics, w, cols })
mkdirSync(dirname(args[0]), { recursive: true }); writeFileSync(args[0], Buffer.from(jpg, 'base64')); await b.close(); console.log('wrote', args[0])
