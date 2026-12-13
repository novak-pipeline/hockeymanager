// Goal-tap probe: after a goal the scoring line skates along its bench and taps gloves with the men there
// (agentSim celebration + rink3dRenderer gloveTaps / benchLook bump). On a fixed 60 Hz clock over the first
// --goals goals of a game, reports per goal:
//   taps      skaters who went past the bench, and how many of them had a glove MEET a bench glove (wrists within
//             0.6 ft at some frame: two gloves touching); the closest each got (ft)
//   spread    while the line goes along the bench: the gap from each skater to his nearest teammate (ft, p10/p50),
//             and frames with two of them closer than 3 ft (the five bunched)
//   arms      bench men and skaters while reaching: elbow outside 25..178 deg (bent backward / locked)
// With an outDir: the broadcast director's own frames (the renderer's camera) at several moments of each goal
// sequence (g<k>-<t>.png).
//   R3D_PORT=5193 node scripts/dev/render3d-harness/goal-tap-probe.mjs [outDir] [--seed=3] [--goals=3] [--q=extra]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? null
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
if (outDir) mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&seed=${flag('seed', 3)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const goals = await page.evaluate(() => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  return R.benchGoals.map((g) => ({ t: g.t, side: g.side }))
})
const shotsAt = [0.6, 2.0, 5.0, 8.6, 9.4, 10.2, 11.0]
for (const [k, g] of goals.slice(0, Number(flag('goals', 3))).entries()) {
  await page.evaluate(({ g }) => {
    const R = window.__r3d
    window.__gt = { c: performance.now(), mem: new Map(), seen: new Map(), gaps: [], bunched: 0, lineFrames: 0, elbowBad: 0, elbowN: 0, badBy: {} }
    R.seekFraction(Math.max(0, g.t - 1.5) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 400 && !R.goalSeq; i++) { window.__gt.c += 1000 / 60; R.animLoop(window.__gt.c) }
    window.__gt.at = R.goalSeq ? R.goalSeq.t : 0
  }, { g })
  let tPrev = 0
  for (const at of [...shotsAt, 13.5]) {
    await page.evaluate(({ g, at }) => {
      const R = window.__r3d, S = window.__gt
      const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
      const ang = (a, m, c) => { const u = [a[0] - m[0], a[1] - m[1], a[2] - m[2]], v = [c[0] - m[0], c[1] - m[1], c[2] - m[2]]; return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))) * 180 / Math.PI }
      const elbowOk = (rig, h, who) => { const a = ang(V(rig.bones['upperarm_' + h]), V(rig.bones['forearm_' + h]), V(rig.bones['hand_' + h])); S.elbowN++; if (a < 25 || a > 178) { S.elbowBad++; S.badBy[who] = (S.badBy[who] || 0) + 1 } }
      const W = 42.5
      // (by the goal sequence's own clock while it runs - the replay after it moves the playback clock about - else frames)
      const cap = Math.round((at - (S.at ?? 0)) * 60 * 3) + 10
      for (let fr = 0; fr < cap; fr++) {
        if (R.goalSeq ? R.goalSeq.t >= at : fr >= Math.round((at - (S.at ?? 0)) * 60)) break
        S.c += 1000 / 60; R.animLoop(S.c)
        const poses = (g.side === 'home' ? R.homePoses : R.awayPoses).filter((p) => p.rig.visible && p.playerId)
        const line = poses.filter((p) => p.worldZ.pos > W - 9)
        if (line.length >= 2) {
          S.lineFrames++
          for (const p of line) {
            let best = 1e9
            for (const q of line) if (q !== p) best = Math.min(best, Math.hypot(q.worldX.pos - p.worldX.pos, q.worldZ.pos - p.worldZ.pos))
            S.gaps.push(best)
          }
          for (let a = 0; a < line.length; a++) for (let c = a + 1; c < line.length; c++) if (Math.hypot(line[a].worldX.pos - line[c].worldX.pos, line[a].worldZ.pos - line[c].worldZ.pos) < 3) { S.bunched++; a = 99; break }
        }
        const figs = R.bench ? R.bench[g.side].skaters.filter((f) => f.shown && f.look && f.look.reach && f.rig.visible) : []
        for (const f of figs) elbowOk(f.rig, f.look.reach.hand, 'bench')
        for (const p of poses) {
          if (p.worldZ.pos < W - 6) continue
          const s = S.seen.get(p.playerId) ?? { best: 1e9 }
          S.seen.set(p.playerId, s)
          for (const h of ['L', 'R']) {
            const hp = V(p.rig.bones['hand_' + h])
            for (const f of figs) { const gp = V(f.rig.bones['hand_' + f.look.reach.hand]); s.best = Math.min(s.best, Math.hypot(hp[0] - gp[0], hp[1] - gp[1], hp[2] - gp[2])) }
          }
          if (figs.length) elbowOk(p.rig, p.rig.rightHanded ? 'R' : 'L', 'skater')
        }
      }
      S.at = at
      R.renderer.render(R.scene, R.camera)
    }, { g, at })
    if (outDir && at < 13) await page.screenshot({ path: join(outDir, `g${k}-${String(at.toFixed(1)).padStart(4, '0')}.png`) })
    tPrev = at
  }
  const r = await page.evaluate(() => {
    const S = window.__gt
    const best = [...S.seen.values()].map((s) => s.best)
    const q = (a, p) => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) }
    return { past: best.length, met: best.filter((x) => x < 0.6).length, closest: best.map((x) => +x.toFixed(2)), gap10: q(S.gaps, 0.1), gap50: q(S.gaps, 0.5), bunched: S.bunched, lineFrames: S.lineFrames, elbowBad: S.elbowBad, elbowN: S.elbowN, badBy: S.badBy }
  })
  console.log(`goal ${k} t=${g.t.toFixed(1)} ${g.side}: taps ${r.met} of ${r.past} past the bench (closest ${JSON.stringify(r.closest)}); spread p10/p50 ${r.gap10}/${r.gap50} ft, bunched ${r.bunched} of ${r.lineFrames} frames; elbows out of range ${r.elbowBad} of ${r.elbowN} ${JSON.stringify(r.badBy)}`)
}
await b.close()
