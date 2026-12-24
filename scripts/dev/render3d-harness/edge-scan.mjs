// Edge scan (WORK-QUEUE 1f, iceSpray.ts): every hard stop and sharp turn in a stretch of a real game on a fixed 60 Hz clock,
// and how much snow is in the air. Prints <seconds>:<player id> for action-lab --at=.
//   R3D_PORT=5194 node scripts/dev/render3d-harness/edge-scan.mjs [--seed=5] [--from=60] [--for=120] [--q=]
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const f = (k, d) => { const x = flags.find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
try {
  const page = await b.newPage({ viewport: { width: 640, height: 360 } })
  page.on('pageerror', (e) => console.log('page error', String(e)))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5194}/?hud=0&arena=0&w=640&h=360&seed=${f('seed', 5)}&engine=agent&model=owner&${f('q', '')}`)
  await page.waitForFunction(() => !!window.__r3d && window.__duration > 0, null, { timeout: 180000 })
  const r = await page.evaluate(async ({ from, len, url }) => {
    const S = await import(url), R = window.__r3d
    R.renderer.setAnimationLoop(null)
    R.composer.render = () => { R.scene.updateMatrixWorld(true) }
    let c = 1000
    const step = () => { c += 1000 / 60; R.animLoop(c) }
    R.pace = 1; R.seekFraction(from / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 60; i++) step()
    const men = new Map(), out = [], pulls = [], air = []
    while (R.clockPos < from + len) {
      const t0 = R.clockPos; step(); const dt = R.clockPos - t0
      if (dt <= 0) { if (!R.playing) break; continue }
      air.push(R.shavings.visible ? R.shavings.geometry.drawRange.count : 0)
      for (const p of [...R.homePoses, ...R.awayPoses]) {
        if (!p.rig.visible || p.rig.goalie || p.mode !== 'play') continue
        const st = R.spray.men.get(p); if (!st) continue
        const v = Math.hypot(p.vx, p.vz); if (v > 10) pulls.push(Math.abs(st.pull))
        for (const [kind, k] of [['stop', S.stopForce(p.rig.brake, v)], ['turn', S.turnForce(st.pull, v)]]) {
          const key = p.playerId + kind, was = men.get(key)
          if (k > 0.05) { if (!was || R.clockPos - was.end > 0.5) { const e = { kind, id: p.playerId, t: R.clockPos, end: R.clockPos, k, v, pull: st.pull }; men.set(key, e); out.push(e) } else { was.end = R.clockPos; if (k > was.k) Object.assign(was, { k, t: R.clockPos, v, pull: st.pull }) } }
        }
      }
    }
    pulls.sort((a, z) => a - z); air.sort((a, z) => a - z)
    const q = (a, k) => a[Math.floor(k * (a.length - 1))]
    return { out, pull: [0.5, 0.9, 0.97, 0.99].map((k) => +q(pulls, k).toFixed(1)), air: { none: +(air.filter((x) => !x).length / air.length).toFixed(2), p50: q(air, 0.5), p95: q(air, 0.95), max: q(air, 1) } }
  }, { from: Number(f('from', 60)), len: Number(f('for', 120)), url: `/@fs/${encodeURI(process.cwd().replace(/\\/g, '/'))}/src/render3d/iceSpray.ts` })
  for (const kind of ['stop', 'turn']) {
    const l = r.out.filter((e) => e.kind === kind).sort((a, z) => z.k - a.k)
    console.log(`${kind}s ${l.length}: ${l.slice(0, 10).map((e) => `${e.t.toFixed(2)}:${e.id} k${e.k.toFixed(2)} ${e.v.toFixed(0)}ft/s ${e.pull.toFixed(0)}ft/s2`).join(' | ')}`)
  }
  console.log('sideways pull over 10 ft/s, p50 p90 p97 p99:', r.pull.join(' '), ' flakes in the air:', JSON.stringify(r.air))
} finally { await b.close() }
