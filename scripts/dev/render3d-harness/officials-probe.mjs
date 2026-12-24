// Officials probe: the crew over a stretch of real play on a fixed 60 Hz clock (the real renderer).
//   crew       how many officials are on the ice (linesmen / referees), per frame
//   traffic    share of official-frames within 3 ft of a skater (in the way), nearest skater p10 (ft)
//   middle     share of official-frames out in the middle of the ice (more than 14 ft off the side boards
//              and not at a faceoff dot of his own): an official belongs on the boards
//   dot        at each drop: officials other than the one dropping within 12 ft of the dot (crowding)
//   dropper    how far the linesman dropping it is off his place beside the dot at the drop (ft)
//   look       how far the puck is off where his HEAD points (deg, p50/p90)
//   onFallen   frames an official's skate is within 1.5 ft of a man lying on the ice
// With an outDir: broadcast stills (bc-NN.png) at --shots moments, and close stills of each official at a drop.
//   R3D_PORT=5193 node scripts/dev/render3d-harness/officials-probe.mjs [outDir] [--seed=5] [--from=0.15] [--secs=90] [--shots=6] [--fo=<k: start 4 s before the k-th faceoff's set>] [--q=extra]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? null
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
if (outDir) mkdirSync(outDir, { recursive: true })
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1300,780', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5175}/?hud=0&seed=${flag('seed', 5)}&engine=agent&model=${flag('model', 'owner')}&${flag('q', '')}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 180000 })
await page.waitForTimeout(1500)
const secs = Number(flag('secs', 90)), shots = Number(flag('shots', 6))
await page.evaluate(({ from, fo }) => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  window.__op = { c: performance.now(), n: 0, crew: {}, traffic: 0, near: [], middle: 0, dots: [], late: [], look: [], onFallen: 0, doneDrops: new Set() }
  const f = fo >= 0 ? R.faceoffs[fo] : null
  R.seekFraction(f ? Math.max(0, f.set - 4) / window.__duration : from); R.setSpeed(1); R.play()
  for (let i = 0; i < 30; i++) { window.__op.c += 1000 / 60; R.animLoop(window.__op.c) }
}, { from: Number(flag('from', 0.15)), fo: Number(flag('fo', -1)) })
const chunk = secs / Math.max(1, shots)
for (let k = 0; k < shots; k++) {
  await page.evaluate(({ frames }) => {
    const R = window.__r3d, S = window.__op
    const V = (o) => { o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return [e[12], e[13], e[14]] }
    const crewOf = () => [R.linesman, R.linesman2, ...(R.referees ?? [])].filter((p) => p && p.rig.visible)
    for (let i = 0; i < frames; i++) {
      S.c += 1000 / 60; R.animLoop(S.c)
      const crew = crewOf()
      S.crew[crew.length] = (S.crew[crew.length] || 0) + 1
      const skaters = [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.mode !== 'idle')
      const lying = []
      for (const p of skaters) if (V(p.rig.bones.hips)[1] < 2.1) lying.push(V(p.rig.bones.chest), V(p.rig.bones.hips))
      const fo = R.faceoffs.find((f) => Math.abs(f.t - R.clockPos) < 0.6)
      for (const o of crew) {
        S.n++
        const x = o.worldX.pos, z = o.worldZ.pos
        let best = 1e9
        for (const p of skaters) best = Math.min(best, Math.hypot(p.worldX.pos - x, p.worldZ.pos - z))
        S.near.push(best)
        if (best < 3) S.traffic++
        const atDot = fo && Math.hypot(fo.x - x, fo.z - z) < 12
        if (Math.abs(z) < 42.5 - 14 && !atDot) S.middle++
        // where his head points (the head bone's forward, flattened)
        const e = o.rig.bones.head.matrixWorld.elements
        const hf = Math.atan2(e[8], e[10])
        const toP = Math.atan2(R.puck.x - x, R.puck.z - z)
        let d = Math.abs(((hf - toP + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI)
        S.look.push(d * 180 / Math.PI)
        for (const ft of ['foot_L', 'foot_R']) { const fp = V(o.rig.bones[ft]); for (const q of lying) if (Math.hypot(fp[0] - q[0], fp[2] - q[2]) < 1.5) { S.onFallen++; break } }
      }
      if (fo && R.clockPos >= fo.t && !S.doneDrops.has(fo.t)) {
        S.doneDrops.add(fo.t)
        const near = crew.filter((o) => Math.hypot(fo.x - o.worldX.pos, fo.z - o.worldZ.pos) < 12).length
        S.dots.push(Math.max(0, near - 1))
        const dr = R.dropperFor.get(fo.t)
        if (dr) S.late.push(Math.abs(Math.hypot(fo.x - dr.worldX.pos, fo.z - dr.worldZ.pos) - 3.2))
      }
    }
    R.renderer.render(R.scene, R.camera)
  }, { frames: Math.round(chunk * 60) })
  if (outDir) await page.screenshot({ path: join(outDir, `bc-${String(k).padStart(2, '0')}.png`) })
}
const r = await page.evaluate(() => {
  const S = window.__op
  const q = (a, p) => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1) }
  return { n: S.n, crew: S.crew, traffic: (100 * S.traffic / S.n).toFixed(1), near10: q(S.near, 0.1), middle: (100 * S.middle / S.n).toFixed(1), dots: S.dots, late: S.late.map((x) => x.toFixed(1)), look50: q(S.look, 0.5), look90: q(S.look, 0.9), onFallen: S.onFallen }
})
console.log(`crew     official-frames ${r.n}; officials on the ice (count: frames) ${JSON.stringify(r.crew)}`)
console.log(`traffic  within 3 ft of a skater ${r.traffic}%; nearest skater p10 ${r.near10} ft`)
console.log(`middle   out in the middle of the ice ${r.middle}%`)
console.log(`dot      drops ${r.dots.length}; others within 12 ft of the dot at the drop: ${JSON.stringify(r.dots)}`)
console.log(`dropper  off his place at each drop (ft): ${r.late.join(' ')}`)
console.log(`look     puck off his head's line p50/p90 ${r.look50}/${r.look90} deg`)
console.log(`fallen   official skate within 1.5 ft of a man lying on the ice: ${r.onFallen} frames`)
await b.close()
