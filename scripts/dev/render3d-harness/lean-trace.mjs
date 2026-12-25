// Where the DRAWN man's hip joints, neck base and ankles are, 30 times a second, so his lean can be put beside NHL film
//. Draws nothing (no render slot). Run it from the folder the port serves.
//   node scripts/dev/render3d-harness/lean-trace.mjs <port> --out=x.json [--seed=3] [--from=60] [--secs=1200]
// One row per man per picture: [t, x, z, hipX, hipY, hipZ, neckX, neckY, neckZ, LX, LY, LZ, RX, RY, RZ, what] in feet; what: 0 skating, 1 carrier, 2 other.
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 320, height: 200 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.argv[2]}/?hud=0&arena=0&w=320&h=200&seed=${f('seed', 3)}&engine=agent&model=owner&t=0.0002`)
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 })
await p.evaluate((from) => {
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const men = [...R.homePoses, ...R.awayPoses], at = (o) => { const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }, r2 = (v) => Math.round(v * 1000) / 1000
  let now = 1e6, n = 0, part = 0; const step = () => { now += 1000 / 60; R.animLoop(now) }
  performance.now = () => now
  R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 60; i++) step()
  // `part` goes up at every jump of the clock or replay: a stretch never runs across one
  window.__run = (secs) => {
    const to = R.clockPos + secs, out = []
    for (; R.clockPos < to; n++) {
      const t0 = R.clockPos; step(); const dt = R.clockPos - t0
      if (dt <= 0) { part++; if (R.clockPos >= window.__duration - 0.1) break; continue }
      if (dt > 0.03 || R.replayCam) { part++; continue }
      if (n % 2) continue
      men.forEach((q, i) => {
        if (q.rig.goalie || !q.rig.root.visible || !q.rig.visible || !q.playerId) return
        q.rig.root.updateMatrixWorld(true)
        const B = q.rig.bones, L = at(B.thigh_L), Q = at(B.thigh_R)
        const odd = q.mode !== 'play' || R.hitPhys?.isActive(q.rig) || R.fightSolver?.owns(q.rig) || R.goalSeq || q.netTie || q.gripW?.faceoff > 0.2
        out.push([part, i, q.playerId, r2(R.clockPos), r2(q.worldX.pos), r2(q.worldZ.pos), ...L.map((v, k) => r2((v + Q[k]) / 2)), ...at(B.neck).map(r2), ...at(B.foot_L).map(r2), ...at(B.foot_R).map(r2), odd ? 2 : R.lastCarrier === q.playerId ? 1 : 0])
      })
    }
    return { t: R.clockPos, out }
  }
}, Number(f('from', 60)))
const secs = Number(f('secs', 1200)), rows = []; let last = 0
for (let s = 0; s < secs; s += 20) { const { t, out } = await p.evaluate(() => window.__run(20)); if (t === last) break; last = t; for (const r of out) rows.push(r); if (s % 200 === 180) console.error(`clock ${t.toFixed(0)}`) }
await b.close(); writeFileSync(f('out'), JSON.stringify(rows)); console.log(`seed ${f('seed', 3)} rows ${rows.length} to clock ${last.toFixed(0)}`)
