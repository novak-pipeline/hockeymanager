// The Director camera, measured on the DRAWN picture over whole games: every frame of the full-game cut is stepped on
// a fixed clock with the GPU passes skipped, and the camera that came out is judged.
//   R3D_PORT=5291 node scripts/dev/render3d-harness/director-meter.mjs [--seeds=3,4,5] [--cuts=normal] [--hz=30] [--from=0 --to=600]
// Reports: cuts a minute (live, dead), share of time per camera, puck in the picture on live frames, goals in the
// picture as they go in (puck and net), and cuts inside 1.5 s of a goal.
import { chromium } from 'playwright-core'
const flag = (k, d) => { const f = process.argv.slice(2).find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-position=-4000,-4000', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] })
for (const seed of flag('seeds', '3').split(',')) {
  const page = await b.newPage({ viewport: { width: 1280, height: 720 } })
  // (an edit under src must not reload the page in the middle of a game)
  await page.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
  page.on('pageerror', (e) => console.error('page:', e.message))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5291}/?hud=0&arena=0&seed=${seed}&engine=agent&model=owner&style=arenaLights&cam=${flag('cam', 'director')}&cuts=${flag('cuts', 'normal')}`)
  await page.waitForFunction(() => '__r3d' in window && '__stream' in window, null, { timeout: 180000 })
  await page.evaluate(() => {
    const r = window.__r3d
    r.renderer.setAnimationLoop(null)
    r.composer.render = () => {}
    r.renderReflection = () => {}
    r.adaptQuality = () => {}
    r.drawLabels = () => {}
    let now = performance.now()
    performance.now = () => now
    const V = r.camera.position.constructor
    const dur = window.__duration
    const goals = window.__stream.filter((e) => e.type === 'goal').map((e) => e.playT).sort((x, y) => x - y)
    const M = (window.__m = { t: 0, live: 0, dead: 0, cuts: { live: 0, dead: 0 }, share: {}, deadShare: {}, lost: {}, lostFrames: 0, frames: 0, longest: 0, goals: [], nearGoal: [], lostAt: [], cutTimes: [], shortShots: 0, ms: 0 })
    const v = new V()
    const on = (x, y, z, m = 1) => { v.set(x, y, z).project(r.camera); return v.z < 1 && Math.abs(v.x) <= m && Math.abs(v.y) <= m }
    let run = 0, lastCam = null, lastCut = 0, gi = 0
    window.__go = (hz, from, to, budget) => {
      const end = Math.min(dur, to)
      if (M.t < from) { r.seekFraction(from / dur); M.t = from }
      r.play()
      const t00 = Date.now()
      while (M.t < end - 0.05 && Date.now() - t00 < budget) {
        const seg = window.__fullPlan.find((s) => r.clockPos >= s.fromAbsT && r.clockPos < s.toAbsT)
        if (seg && seg.speed > 5) { r.seekFraction((seg.toAbsT + 0.001) / dur); r.play() }
        now += 1000 / hz
        const c0 = r.directorLog.length
        r.animLoop(now)
        r.camera.updateMatrixWorld()
        const t = (M.t = r.clockPos)
        const dead = r.deadAt(t) !== null
        const w = 1 / hz
        const cam = r.directorNow()?.cam ?? (r.bcam.push > 0.6 ? 'push' : 'broadcast')
        const cut = r.camCutFrame
        ;(dead ? M.deadShare : M.share)[cam] = ((dead ? M.deadShare : M.share)[cam] ?? 0) + w
        if (dead) M.dead += w; else M.live += w
        if (cut) {
          M.cuts[dead ? 'dead' : 'live']++
          const why = r.directorLog.length > c0 ? r.directorLog[r.directorLog.length - 1] : null
          if (!dead && t - lastCut < 2) M.shortShots++
          M.cutTimes.push([+t.toFixed(2), dead ? 0 : 1, why ? `${why.cam}: ${why.why}` : cam])
          lastCut = t
        }
        const p = r.puckMesh.position
        if (!dead) {
          M.frames++
          if (!on(p.x, p.y, p.z)) {
            M.lostFrames++; M.lost[cam] = (M.lost[cam] ?? 0) + 1; run++
            if (run === 1) M.lostAt.push([+t.toFixed(1), cam, +v.x.toFixed(2), +v.y.toFixed(2)])
            M.longest = Math.max(M.longest, run / hz)
          } else run = 0
        }
        while (gi < goals.length && t >= goals[gi]) {
          const e = Math.sign(p.x) || 1
          M.goals.push({ t: +goals[gi].toFixed(1), cam: r.directorNow()?.why ?? cam, puck: on(p.x, p.y, p.z), net: on(e * 89, 2, 0), sinceCut: +(goals[gi] - lastCut).toFixed(2), lastCutTo: lastCam })
          gi++
        }
        if (cut) lastCam = cam
      }
      return M.t >= end - 0.05
    }
  })
  const t0 = Date.now()
  while (!(await page.evaluate(([hz, a, z]) => window.__go(hz, a, z, 4000), [Number(flag('hz', 30)), Number(flag('from', 0)), Number(flag('to', 1e9))]))) { if (flag('progress')) console.error(await page.evaluate(() => [Math.round(window.__m.t), window.__m.frames].join(' ')), Math.round((Date.now() - t0) / 1000) + 's')  }
  const m = await page.evaluate(() => window.__m)
  const pct = (o, n) => Object.fromEntries(Object.entries(o).sort((a, c) => c[1] - a[1]).map(([k, x]) => [k, +((100 * x) / n).toFixed(1)]))
  console.log(JSON.stringify({
    seed, pace: flag('cuts', 'normal'), took: Math.round((Date.now() - t0) / 1000), liveMin: +(m.live / 60).toFixed(1), deadMin: +(m.dead / 60).toFixed(1),
    cutsPerMinLive: +(m.cuts.live / (m.live / 60)).toFixed(2), cutsPerMinDead: +(m.cuts.dead / (m.dead / 60)).toFixed(1),
    shareLive: pct(m.share, m.live), shareDead: pct(m.deadShare, m.dead),
    puckInLivePct: +(100 - (100 * m.lostFrames) / m.frames).toFixed(3), lost: m.lost, longestLostS: +m.longest.toFixed(2), under2s: m.shortShots,
    goalsIn: `${m.goals.filter((g) => g.puck && g.net).length}/${m.goals.length}`, cutNearGoal: m.goals.filter((g) => g.sinceCut < 1.5).length,
  }))
  if (flag('v')) { console.log('goals', JSON.stringify(m.goals)); console.log('lost', JSON.stringify(m.lostAt.slice(0, 60))); console.log(m.cutTimes.map((c) => c.join(' ')).join('\n')) }
  await page.close()
}
await b.close()
