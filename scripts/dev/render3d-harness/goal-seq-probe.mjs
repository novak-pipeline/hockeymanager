// Goal sequence probe (owner, 2026-12-14: "the celly close-up happened before the camera zoomed in on the player";
// "he's glitching into the goalie"). For every goal of a game, on the real renderer with a fixed 60 Hz clock, from
// the goal to 5 s after: when the scorer's celebration clip starts (s after the goal) against the broadcast's cut
// to him (GOAL_SEQ.celly), and how close any skater's body comes to the beaten goalie's (chest to chest, ft; under
// 1.6 ft = inside him).
//   R3D_PORT=5203 node scripts/dev/render3d-harness/goal-seq-probe.mjs [--seed=5] [--n=8] [--q=...]
import { chromium } from 'playwright-core'
const flags = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 640, height: 360 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5203}/?hud=0&arena=0&w=640&h=360&seed=${flag('seed', 5)}&engine=agent&model=owner&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const rows = await page.evaluate((n) => {
  const R = window.__r3d; const tl = R.timeline; R.renderer.setAnimationLoop(null)
  const goals = window.__stream.filter((e) => e.type === 'goal' && e.playT !== undefined).slice(0, n)
  const out = []
  let c = 1000
  for (const g of goals) {
    R.seekFraction(Math.max(0, g.playT - 1.5) / tl.duration); R.setSpeed(1); R.play()
    let guard = 0
    while (R.clockPos < g.playT - 0.02 && guard++ < 200) { c += 1000 / 60; R.animLoop(c) }
    let cellyAt = null, minG = Infinity, inside = 0, frames = 0
    guard = 0
    while (R.clockPos < g.playT + 5 && guard++ < 600) {
      c += 1000 / 60; R.animLoop(c)
      const u = R.clockPos - g.playT
      const s = [...R.homePoses, ...R.awayPoses].find((q) => q.playerId === g.scorer && q.rig.visible)
      if (s && cellyAt === null && (s.layer?.playing ?? []).some((x) => x.startsWith('celly'))) cellyAt = u
      const gl = [R.homeGoaliePose, R.awayGoaliePose].filter((q) => q && q.rig.visible).sort((a, b2) => Math.abs(Math.abs(b2.worldX.pos)) - Math.abs(Math.abs(a.worldX.pos)))
      const goalie = gl.find((q) => Math.sign(q.worldX.pos) === Math.sign(s ? s.worldX.pos : 1)) ?? gl[0]
      if (!goalie) continue
      const gc = goalie.rig.bones.chest.matrixWorld.elements
      frames++
      let m = Infinity
      for (const p of [...R.homePoses, ...R.awayPoses]) {
        if (!p.rig.visible || p.mode === 'idle') continue
        const e = p.rig.bones.chest.matrixWorld.elements
        m = Math.min(m, Math.hypot(e[12] - gc[12], e[14] - gc[14]))
      }
      minG = Math.min(minG, m)
      if (m < 1.6) inside++
    }
    out.push({ t: +g.playT.toFixed(1), cellyAt: cellyAt === null ? null : +cellyAt.toFixed(2), minToGoalie: +minG.toFixed(2), insideFrames: inside, frames })
  }
  return out
}, Number(flag('n', 8)))
for (const r of rows) console.log(JSON.stringify(r))
const cel = rows.filter((r) => r.cellyAt !== null)
console.log(`goals ${rows.length}; celly starts (s after the goal) ${cel.map((r) => r.cellyAt).join(', ')}; a body inside the goalie (< 1.6 ft) on ${rows.filter((r) => r.insideFrames > 0).length} goals, ${rows.reduce((a, r) => a + r.insideFrames, 0)} frames`)
await b.close()
