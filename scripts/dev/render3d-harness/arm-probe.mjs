// Arm probe: how fast each skater's upper arms, forearms and elbows move frame
// to frame on a fixed 60 Hz clock, by what he is doing. A solved arm that flips
// its elbow or trades between two answers shows up here as a pop.
//   node scripts/dev/render3d-harness/arm-probe.mjs [--secs=20] [--from=0.3] [--seed=3] [--q=dyn=0]
// Elbow speed is measured in his own frame (ft/s, body travel taken out).
import { strideSample } from './stride-sample.mjs'
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const secs = Number(flag('secs', 20)), from = Number(flag('from', 0.3)), seed = Number(flag('seed', 3))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage()
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${seed}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
// --stride includes raw measurements so recovery and crossover samples can
// be distinguished from the peak push when reviewing the recorded run.
const stride = flags.includes('--stride')
if (stride) await page.addScriptTag({ content: 'window.sampleStride = ' + strideSample.toString() })
const out = await page.evaluate(({ secs, from, stride }) => {
  const samples = []
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  let c = 1000
  R.seekFraction(from); R.setSpeed(1); R.play()
  const last = new Map(), ctx = {}, n = {}, all = [], worst = []
  const BONES = ['upperarm_L', 'upperarm_R', 'forearm_L', 'forearm_R']
  for (let i = 0; i < secs * 60 + 90; i++) {
    c += 1000 / 60; R.animLoop(c)
    if (i < 90) continue
    for (const p of [...R.homePoses, ...R.awayPoses]) {
      if (!p.rig.visible) { last.delete(p); continue }
      if (stride && !p.rig.goalie && p.mode === 'play' && p.rig.skatingLoad > 0.9 && Math.hypot(p.vx, p.vz) > 4) {
        samples.push({ i, id: p.playerId, grip: p.rig.gripState, ...window.sampleStride(p.rig, p.vx, p.vz, !samples.length) })
      }
      const B = p.rig.bones
      const inv = p.rig.root.matrixWorld.clone().invert()
      const cur = { q: {}, e: {} }
      for (const bn of BONES) cur.q[bn] = B[bn].quaternion.clone()
      for (const h of ['L', 'R']) cur.e[h] = B['forearm_' + h].getWorldPosition(B.hips.position.clone()).applyMatrix4(inv)
      const was = last.get(p)
      last.set(p, cur)
      if (!was) continue
      const key = `${(p.layer?.playing ?? []).join('+') || '-'} ${p.rig.gripState ?? ''}`
      n[key] = (n[key] ?? 0) + 1
      for (const h of ['L', 'R']) {
        const v = cur.e[h].distanceTo(was.e[h]) * 60
        const w = Math.max(was.q['upperarm_' + h].angleTo(cur.q['upperarm_' + h]), was.q['forearm_' + h].angleTo(cur.q['forearm_' + h])) * 60
        all.push(v)
        if (v > 12 || w > 14) {
          const role = ((p.rig.mirrorW ?? 0) > 0.5 ? 'L' : 'R') === h ? 'top' : 'low'
          ctx[key + ' ' + role] = (ctx[key + ' ' + role] ?? 0) + 1
          if (worst.length < 12 && v > 25) worst.push({ key, h, elbowFtS: +v.toFixed(0), radS: +w.toFixed(0), clock: +R.clockPos.toFixed(2), id: p.playerId, mirror: +(p.rig.mirrorW ?? 0).toFixed(2) })
        }
      }
    }
  }
  all.sort((a, b) => a - b)
  const frames = Object.values(n).reduce((a, b) => a + b, 0)
  const pops = Object.values(ctx).reduce((a, b) => a + b, 0)
  return { samples: stride ? samples : undefined, frames, popsPerSkaterSec: +(pops / (frames / 60)).toFixed(2), elbowP50: +all[Math.floor(all.length * 0.5)].toFixed(1), elbowP99: +all[Math.floor(all.length * 0.99)].toFixed(1), byContext: Object.entries(ctx).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}: ${v} of ${n[k.replace(/ (top|low)$/, '')]}`), worst }
}, { secs, from, stride })
console.log(JSON.stringify(out, null, 1))
await b.close()
