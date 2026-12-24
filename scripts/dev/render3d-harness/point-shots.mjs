// The point celebration (pointCelly.ts) from every side: the scorer close up at chosen moments from several bearings, and the
// broadcast picture; and, at 60 Hz, the numbers it may never break (elbow angle, glove against shoulder, eyes and finger off the passer).
//   R3D_PORT=5203 node scripts/dev/render3d-harness/point-shots.mjs <outDir> [--seed=3] [--goal=0] [--react=point] [--at=1.6,1.9,2.05,2.3,2.7,3.2,3.6] [--az=0,60,120,180,240,300] [--dist=9] [--h=4.6]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [outDir, ...fl] = process.argv.slice(2)
const f = (k, d) => { const x = fl.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const at = f('at', '1.6,1.9,2.05,2.3,2.7,3.2,3.6').split(',').map(Number), az = f('az', '0,60,120,180,240,300').split(',').map(Number)
mkdirSync(outDir, { recursive: true })
const W = 640, H = 640
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.R3D_PORT ?? 5203}/?hud=0&w=${W}&h=${H}&seed=${f('seed', 3)}&engine=agent&model=owner&kits=1&style=tvBroadcast&cam=broadcast&blur=0`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 180000 })
await p.waitForTimeout(2500)
const goals = await p.evaluate(() => window.__r3d.benchGoals.map((g) => ({ t: g.t, passer: g.passer ?? null, scorer: g.scorer })))
console.log(goals.map((g, i) => `${i}:${g.t.toFixed(1)}${g.passer ? '' : ' (alone)'}`).join('  '))
const res = await p.evaluate(async ({ gt, at, az, dist, h, react }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.adaptQuality = () => {}
  const real = R.composer.render.bind(R.composer); R.composer.render = () => {}
  let now = performance.now(); const step = () => { now += 1000 / 60; R.animLoop(now) }
  R.seekFraction((gt - 2) / window.__duration); R.setSpeed(1); R.play()
  for (let i = 0; i < 600 && !(R.goalSeq && R.gather); i++) step()
  if (!R.gather) return null
  R.gather.reaction = react
  const V = R.camera.position.constructor, men = () => [...R.homePoses, ...R.awayPoses]
  const S = () => men().find((q) => q.playerId === R.gather?.scorer), pos = (r, n) => new V().setFromMatrixPosition(r.bones[n].matrixWorld)
  const log = [], shots = []
  const todo = [...at]
  while (R.goalSeq && R.gather && R.goalSeq.t < 4.2) {
    step()
    const t = R.goalSeq?.t, s = S(); if (!s || t === undefined) break
    if (t > 1.3) {
      const r = s.rig, k = r.mirrorW > .5 ? 'R' : 'L', a = pos(r, `upperarm_${k}`), e = pos(r, `forearm_${k}`), w = pos(r, `hand_${k}`)
      const elbow = a.clone().sub(e).angleTo(w.clone().sub(e)) * 57.3, tip = w.clone().add(w.clone().sub(e).normalize().multiplyScalar(.7))
      const m = men().find((q) => q.playerId === R.gather.passer && q.rig.visible), o = m && pos(m.rig, 'head')
      const flat = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))) * 57.3
      const hd = r.bones.head.matrixWorld.elements
      const to = o ? Math.atan2(o.x - a.x, o.z - a.z) : 0
      log.push({ t: +t.toFixed(2), elbow: +elbow.toFixed(0), under: +(a.y - Math.max(w.y, tip.y)).toFixed(2), finger: o ? +flat(Math.atan2(w.x - e.x, w.z - e.z), to).toFixed(0) : null, eyes: o ? +flat(Math.atan2(hd[8], hd[10]), to).toFixed(0) : null, far: o ? +Math.hypot(o.x - a.x, o.z - a.z).toFixed(1) : null })
    }
    if (todo.length && t >= todo[0]) {
      const T = todo.shift(), c = R.camera, keep = [c.position.clone(), c.quaternion.clone(), c.fov]
      const lens = R.lensPass?.enabled; if (R.lensPass) R.lensPass.enabled = false
      for (const z of ['tv', ...az]) {
        if (z !== 'tv') {
          const q = s.rig.root.position, an = s.angle + (z * Math.PI) / 180
          c.position.set(q.x + Math.sin(an) * dist, h, q.z + Math.cos(an) * dist); c.fov = 42; c.lookAt(q.x, 3.6, q.z)
        }
        c.updateProjectionMatrix(); c.updateMatrixWorld(true)
        const ppf = 320 / Math.tan((c.fov * Math.PI) / 360); for (const q of men()) if (q.rig.visible) q.rig.syncStick(c, ppf)
        R.scene.updateMatrixWorld(true); real(1 / 60)
        shots.push({ n: `t${T.toFixed(2)}-${z === 'tv' ? 'tv' : 'a' + String(z).padStart(3, '0')}`, d: R.renderer.domElement.toDataURL('image/jpeg', .88).slice(23) })
        c.position.copy(keep[0]); c.quaternion.copy(keep[1]); c.fov = keep[2]; c.updateProjectionMatrix()
      }
      if (R.lensPass) R.lensPass.enabled = lens
    }
  }
  return { log, shots }
}, { gt: goals[Number(f('goal', 0))].t, at, az, dist: Number(f('dist', 9)), h: Number(f('h', 4.6)), react: f('react', 'point') })
await b.close()
if (!res) { console.log('no goal'); process.exit(1) }
for (const s of res.shots) writeFileSync(join(outDir, s.n + '.jpg'), Buffer.from(s.d, 'base64'))
const L = res.log, on = L.filter((x) => x.t > 2.25 && x.t < 3.3)
console.log('elbow most open', Math.max(...L.map((x) => x.elbow)), 'glove under shoulder least', Math.min(...L.map((x) => x.under)), 'held: finger off', Math.max(...on.map((x) => x.finger)), 'eyes off', Math.max(...on.map((x) => x.eyes)), 'far', on[0]?.far, on.at(-1)?.far)
writeFileSync(join(outDir, 'log.json'), JSON.stringify(L))
