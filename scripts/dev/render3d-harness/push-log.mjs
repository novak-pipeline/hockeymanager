// Every push the skating core makes, off the puck and not in a hit: how big, how long, how many in a row, and how long he rides between.
// Not a verdict by itself: rows to count from. A leg throw = one push alone between two rides on both skates, the feet 3 ft apart or more (under 2 as it began).
// Draws nothing (no render slot). Run it from the folder the port serves.
//   node scripts/dev/render3d-harness/push-log.mjs <port> [--seed=58] [--from=60] [--secs=300] [--men=p14@119.0,p42@255.6] [--debt=0] [--out=x.json]
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { realBody, stopOnStandIn } from './real-body.mjs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 320, height: 200 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
stopOnStandIn(p)
await p.goto(`http://localhost:${process.argv[2]}/?hud=0&arena=0&w=320&h=200&seed=${f('seed', 58)}&engine=agent&model=owner&t=0.0002&${f('q', '')}`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 }); await realBody(p)
await p.evaluate(({ from, debt }) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const men = [...R.homePoses, ...R.awayPoses], at = (o) => { const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }, r3 = (v) => Math.round(v * 1000) / 1000
  let now = 1e6, n = 0, part = 0; const step = () => { if (!debt) for (const q of men) { const e = R.efforts.get(q); if (e) { e.debt = 0; e.paying = false } } now += 1000 / 60; R.animLoop(now) }
  performance.now = () => now
  window.__to = (t) => { R.seekFraction(t / window.__duration); R.setSpeed(1); R.play(); part++ }
  window.__to(from)
  // [part, man, t, speed, need, gain, uL, uR, ampL, ampR, secsL, secsR, kindL, kindR, pushes, run, runFor, what, hip x y z, foot L x y z, foot R x y z, facing]
  window.__run = (secs) => {
    const to = R.clockPos + secs, out = []
    for (; R.clockPos < to; n++) {
      const t0 = R.clockPos; step(); const dt = R.clockPos - t0
      if (dt <= 0) { part++; if (R.clockPos >= window.__duration - 0.1) break; continue }
      if (dt > 0.03 || R.replayCam) { part++; continue }
      for (const q of men) {
        const s = R.core.men.get(q.rig)
        if (!s || q.rig.goalie || !q.rig.root.visible || !q.rig.visible || !q.playerId || R.coreShare(q) < 0.99) continue
        q.rig.root.updateMatrixWorld(true)
        const B = q.rig.bones, a = at(B.thigh_L), c = at(B.thigh_R), odd = q.mode !== 'play' || R.hitPhys?.isActive(q.rig) || R.goalSeq || q.netTie || s.stopping || s.back
        out.push([part, q.playerId, r3(R.clockPos), r3(Math.hypot(q.vx, q.vz)), r3(s.need[0]), r3(s.gain[0]), r3(s.legs.L.u), r3(s.legs.R.u), r3(s.legs.L.amp), r3(s.legs.R.amp), r3(s.legs.L.secs), r3(s.legs.R.secs), s.legs.L.kind, s.legs.R.kind, s.pushes, s.run, s.runFor, odd ? 2 : R.lastCarrier === q.playerId ? 1 : 0, ...a.map((v, k) => r3((v + c[k]) / 2)), ...at(B.foot_L).map(r3), ...at(B.foot_R).map(r3), r3(q.angle)])
      }
    }
    return { t: R.clockPos, out }
  }
}, { from: Number(f('from', 60)), debt: f('debt', '1') !== '0' })
const rows = [], men = f('men')
if (men) for (const m of men.split(',')) {
  const [id, t] = m.split('@'), lead = Number(f('lead', 3))
  await p.evaluate((t) => window.__to(t), Number(t) - lead)
  const { out } = await p.evaluate((s) => window.__run(s), lead + 1.2)
  for (const r of out) if (r[1] === id) rows.push(r)
} else { let last = 0; for (let s = 0; s < Number(f('secs', 300)); s += 20) { const { t, out } = await p.evaluate(() => window.__run(20)); if (t === last) break; last = t; for (const r of out) rows.push(r) } }
await b.close(); if (f('out')) writeFileSync(f('out'), JSON.stringify(rows)); console.log(`seed ${f('seed', 58)} rows ${rows.length}`)
