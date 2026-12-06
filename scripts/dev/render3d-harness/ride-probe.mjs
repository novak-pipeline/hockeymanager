// Ride probe: what athlete.ts rideGrips does to each skater's hold over a stretch of real play, on a
// fixed 60 Hz clock, grouped by what he is doing (clips playing + grip state). Server must be running.
//   R3D_PORT=5183 node scripts/dev/render3d-harness/ride-probe.mjs [--secs=15] [--from=0.3] [--seed=3] [--q=extra&query] [--worst=8]
// Per group: frames, the elbows' interior angle (deg, 180 = straight), how far each wrist was moved off the
// clip's own place (ft), each arm's stretch (share of full reach), the hold's move clear of the thighs (ft),
// the top hand's give and the blade's shortfall on the puck (ft), the low hand's slide (ft), and elbow pops
// (an elbow moving faster than 12 ft/s in his own frame) with what changed in the frames around the worst.
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const secs = Number(flag('secs', 15)), from = Number(flag('from', 0.3)), seed = Number(flag('seed', 3)), nWorst = Number(flag('worst', 8))
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage()
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&arena=0&seed=${seed}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)
const out = await page.evaluate(({ secs, from, nWorst }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  let c = 1000
  R.seekFraction(from); R.setSpeed(1); R.play()
  const groups = {}, last = new Map(), worst = []
  const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }
  for (let i = 0; i < secs * 60 + 90; i++) {
    c += 1000 / 60; R.animLoop(c)
    if (i < 90) continue
    for (const p of [...R.homePoses, ...R.awayPoses]) {
      if (!p.rig.visible || p.mode === 'idle') { last.delete(p); continue }
      const st = p.rig.rideStat
      if (!st) continue
      const B = p.rig.bones
      const inv = p.rig.root.matrixWorld.clone().invert()
      const pos = (bn) => B[bn].getWorldPosition(new B[bn].position.constructor()).applyMatrix4(inv)
      const ang = (a, m, z) => { const u = a.clone().sub(m), v = z.clone().sub(m); return (Math.acos(Math.max(-1, Math.min(1, u.dot(v) / (u.length() * v.length() || 1)))) * 180) / Math.PI }
      const eL = pos('forearm_L'), eR = pos('forearm_R')
      const elbL = ang(pos('upperarm_L'), eL, pos('hand_L')), elbR = ang(pos('upperarm_R'), eR, pos('hand_R'))
      const key = (p.layer && p.layer.playing.length ? p.layer.playing.join('+') : '(none)') + ' / ' + (p.rig.gripState ?? '-') + (st.on ? '' : ' [no ride]')
      const g = (groups[key] ??= { n: 0, elbL: [], elbR: [], moveL: [], moveR: [], extL: [], extR: [], clear: [], give: [], short: [], low: 0, popsL: 0, popsR: 0 })
      g.n++
      g.elbL.push(elbL); g.elbR.push(elbR)
      if (st.on) { g.moveL.push(st.moveL); g.moveR.push(st.moveR); g.extL.push(st.extL); g.extR.push(st.extR); g.clear.push(st.clear); g.give.push(Math.abs(st.give)); g.short.push(st.short); if (Math.abs(st.lowSlide) > 1e-4) g.low++ }
      const snap = { eL, eR, elbL, elbR, key, clock: R.clockPos, id: p.playerId, st: { ...st } }
      const was = last.get(p)
      if (was) {
        for (const h of ['L', 'R']) {
          const v = snap['e' + h].distanceTo(was['e' + h]) * 60
          if (v > 12) {
            g['pops' + h]++
            const d = (k) => +(snap.st[k] - was.st[k]).toFixed(3)
            worst.push({ v: +v.toFixed(1), h, key, was: was.key === key ? '' : was.key, clock: +snap.clock.toFixed(2), id: snap.id, elb: [+was['elb' + h].toFixed(0), +snap['elb' + h].toFixed(0)], d: { move: d('move' + h), ext: d('ext' + h), clear: d('clear'), give: d('give'), low: d('lowSlide'), kR: d('kR'), kL: d('kL'), slide: d('slide'), heelY: d('heelY') }, on: [was.st.on, snap.st.on] })
          }
        }
      }
      last.set(p, snap)
    }
    for (const p of [...last.keys()]) if (!p.rig.visible) last.delete(p)
  }
  const rows = Object.entries(groups).sort((a, z) => z[1].n - a[1].n).slice(0, 16).map(([k, g]) => ({
    k, n: g.n,
    elbL: [Math.round(pct(g.elbL, 0.5)), Math.round(pct(g.elbL, 0.95))], elbR: [Math.round(pct(g.elbR, 0.5)), Math.round(pct(g.elbR, 0.95))],
    moveL: [+pct(g.moveL, 0.5).toFixed(2), +pct(g.moveL, 0.95).toFixed(2)], moveR: [+pct(g.moveR, 0.5).toFixed(2), +pct(g.moveR, 0.95).toFixed(2)],
    extL: [+pct(g.extL, 0.5).toFixed(3), +pct(g.extL, 0.95).toFixed(3)], extR: [+pct(g.extR, 0.5).toFixed(3), +pct(g.extR, 0.95).toFixed(3)],
    clear: [+pct(g.clear, 0.5).toFixed(2), +pct(g.clear, 0.95).toFixed(2)], give: [+pct(g.give, 0.5).toFixed(2), +pct(g.give, 0.95).toFixed(2)], short: [+pct(g.short, 0.5).toFixed(2), +pct(g.short, 0.95).toFixed(2)],
    lowSlidePct: +(100 * g.low / g.n).toFixed(1), popsL: g.popsL, popsR: g.popsR,
  }))
  worst.sort((a, z) => z.v - a.v)
  return { rows, worst: worst.slice(0, nWorst), pops: worst.length }
}, { secs, from, nWorst })
console.log('elbow pops (>12 ft/s):', out.pops)
for (const r of out.rows) console.log(JSON.stringify(r))
console.log('worst:')
for (const w of out.worst) console.log(JSON.stringify(w))
await b.close()
