// Animation gym, in-context half: close-up film strips of the REAL renderer
// around real stream events (shots, passes, receptions, hits), stepped frame by
// frame on a fixed 60 fps clock (no wall-clock jitter), with per-frame measures
// of the things the owner complains about: where the drawn blade is against
// the drawn puck, how bent each elbow is, which clips are playing.
// Server must be running (see vite.config.mjs), e.g. on R3D_PORT=5181.
//
//   node scripts/dev/render3d-harness/event-strips.mjs <outDir> [--ev=shot] [--n=8] [--skip=0]
//        [--seed=3] [--engine=agent] [--model=owner] [--pre=0.9] [--post=0.5] [--every=0.1]
//        [--az=40] [--dist=13] [--h=4.5] [--fov=30] [--who=shooter|to|from]
//
// Writes <outDir>/<ev>-<k>/f-<NN>.png (one per sample) and <outDir>/<ev>.json:
//   per event: type, shot type, per-frame { u (s from the event), gap (ft, blade
//   to puck, counting how far the heel is sunk under the ice), heelY (ft, < 0 =
//   blade buried), bodyLag (ft, drawn body behind the sim's spot), elbowL/elbowR
//   (deg, 180 = straight), clips }.
// Tile the frames with scripts/dev/render3d-harness/strip-tile.py.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [outDir = 'event-strips', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const ev = String(flag('ev', 'shot'))
const n = Number(flag('n', 8)), skip = Number(flag('skip', 0))
const seed = Number(flag('seed', 3))
const engine = String(flag('engine', 'agent')), model = String(flag('model', 'owner'))
const pre = Number(flag('pre', 0.9)), post = Number(flag('post', 0.5)), every = Number(flag('every', 0.1))
const az = Number(flag('az', 40)), dist = Number(flag('dist', 13)), camH = Number(flag('h', 4.5)), fov = Number(flag('fov', 30))
const whoKey = flag('who', null)
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1000,800', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
const errs = []
page.on('pageerror', (e) => errs.push(String(e)))
await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=900&h=700&seed=${seed}&engine=${engine}&model=${model}&${flag("q", "")}`)
await page.waitForFunction(() => '__r3d' in window, null, { timeout: 120000 })
await page.waitForTimeout(1500)

// the events, on the playback timeline
const events = await page.evaluate(({ ev, whoKey }) => {
  const stream = window.__stream
  // period bases for streams without playT
  const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t)
  const actorOf = (e) => (whoKey ? e[whoKey] : (e.shooter ?? e.scorer ?? e.from ?? e.by ?? e.player ?? e.hitter ?? null))
  return stream
    .filter((e) => e.type === ev && (ev !== 'pass' || e.completed))
    .map((e) => ({ t: abs(e), actor: typeof actorOf(e) === 'object' ? actorOf(e)?.id ?? null : actorOf(e), shotType: e.shotType ?? e.kind ?? null, windupS: e.windupS ?? e.releaseS ?? null, period: e.period, clock: e.t }))
    .filter((e) => e.actor)
}, { ev, whoKey })
console.log(`${events.length} ${ev} events; taking ${n} from #${skip}`)

// take the frame loop off the wall clock: we step it
await page.evaluate(() => {
  const R = window.__r3d
  R.renderer.setAnimationLoop(null)
  window.__clock = 1000
  window.__step = (frames = 1) => { for (let i = 0; i < frames; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) } }
  window.__poseOf = (id) => [...R.homePoses, ...R.awayPoses].find((p) => p.playerId === id && p.rig.visible) ?? null
  window.__measure = (id) => {
    const p = window.__poseOf(id)
    if (!p) return null
    const B = p.rig.bones
    const wp = (b) => { const m = b.matrixWorld.elements; return [m[12], m[13], m[14]] }
    const ang = (a, b, c) => {
      const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
      const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1)
      return Math.round((Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI)
    }
    const bw = p.rig.bladeWorld?.()
    const pk = R.puckMesh.position
    // the stick bone's origin is the blade's heel: below the ice = the drawn blade is buried
    // (bladeWorld() clamps its height to the ice, so a planar gap alone reads 0 for a buried blade)
    const heelY = wp(B.stick)[1]
    const sunk = Math.max(0, -heelY)
    return {
      gap: bw ? +Math.hypot(bw.x - pk.x, bw.z - pk.z, sunk).toFixed(2) : null,
      bladeY: bw ? +bw.y.toFixed(2) : null,
      heelY: +heelY.toFixed(2),
      ...(() => {
        // the sim's own truth this frame (norm -> ft: x*100, y*42.5): how far the drawn body and the
        // drawn puck sit from where the sim has them, and how far the sim has the puck from him
        const s = R.lastSnap
        if (!s) return {}
        const ids = [...(s.homeIds ?? []), ...(s.awayIds ?? [])], ps = [...s.home, ...s.away]
        const k = ids.indexOf(id)
        if (k < 0) return {}
        const bx = ps[k].x * 100, bz = ps[k].y * 42.5, px = s.puck.x * 100, pz = s.puck.y * 42.5
        return {
          bodyLag: +Math.hypot(p.worldX.pos - bx, p.worldZ.pos - bz).toFixed(2),
          puckLag: +Math.hypot(pk.x - px, pk.z - pz).toFixed(2),
          simPuckFromBody: +Math.hypot(px - bx, pz - bz).toFixed(2),
        }
      })(),
      puckFromBody: +Math.hypot(pk.x - p.worldX.pos, pk.z - p.worldZ.pos).toFixed(2),
      puckY: +pk.y.toFixed(2),
      elbowL: ang(wp(B.upperarm_L), wp(B.forearm_L), wp(B.hand_L)),
      elbowR: ang(wp(B.upperarm_R), wp(B.forearm_R), wp(B.hand_R)),
      ...(() => {
        // the hold: where each palm sits along the drawn shaft (ft from the heel), how far off it,
        // and how far apart the hands are (two gloves clasped together at the knob read as gap < 1)
        const e = B.stick.matrixWorld.elements
        const heel = [e[12], e[13], e[14]], dir = [e[4], e[5], e[6]]
        const dl = Math.hypot(...dir) || 1
        const out = {}
        for (const h of ['L', 'R']) {
          const hb = B['hand_' + h]
          const gp = p.rig.gripPalm?.[h]
          const w = gp ? hb.localToWorld(gp.clone()) : { x: wp(hb)[0], y: wp(hb)[1], z: wp(hb)[2] }
          const d = [w.x - heel[0], w.y - heel[1], w.z - heel[2]]
          const t = (d[0] * dir[0] + d[1] * dir[1] + d[2] * dir[2]) / dl
          out['t' + h] = +t.toFixed(2)
          out['off' + h] = +Math.hypot(d[0] - (dir[0] / dl) * t, d[1] - (dir[1] / dl) * t, d[2] - (dir[2] / dl) * t).toFixed(2)
          // how far the glove's grip line is off the shaft (deg; 0 = closed square round it)
          const ga = p.rig.gripAxis?.[h]
          if (ga) {
            const o = hb.localToWorld(ga.clone().set(0, 0, 0)), q = hb.localToWorld(ga.clone())
            const v = [q.x - o.x, q.y - o.y, q.z - o.z], vl = Math.hypot(...v) || 1
            // (a mirrored right shot holds each glove the other way round: fold the half turn away)
            const deg = (Math.acos(Math.max(-1, Math.min(1, (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / (vl * dl)))) * 180) / Math.PI
            out['ax' + h] = +Math.min(deg, 180 - deg).toFixed(0)
            out['over' + h] = +(p.rig.holdOver?.[h] ?? 0).toFixed(2)
          }
        }
        out.handGap = +(out.tR - out.tL).toFixed(2)
        out.stickLen = +(p.rig.dims?.stickLen ?? 0).toFixed(2)
        const sh = wp(B.upperarm_L), sr = wp(B.upperarm_R), hp = wp(B.hips)
        out.shoulderY = +((sh[1] + sr[1]) / 2).toFixed(2)
        out.hipY = +hp[1].toFixed(2)
        return out
      })(),
      clips: p.layer?.playing ?? [],
      grip: p.rig.gripState ?? null,
    }
  }
})

const report = []
for (let k = skip; k < Math.min(events.length, skip + n); k++) {
  const e = events[k]
  const dir = join(outDir, `${ev}-${String(k).padStart(2, '0')}`)
  mkdirSync(dir, { recursive: true })
  // seek 1.5 s ahead of the window and run up to it (springs, grips and clip fades settle)
  await page.evaluate(({ t, pre }) => {
    const R = window.__r3d
    R.seekFraction(Math.max(0, t - pre - 1.5) / window.__duration)
    R.setSpeed(1)
    R.play()
    // run up to the window's first sample (a seek can land in a stoppage hold, so step to the clock, not a count)
    window.__step(60)
    for (let i = 0; i < 1800 && R.clockPos < t - pre - 1 / 60; i++) window.__step(1)
  }, { t: e.t, pre })
  const frames = []
  const samples = Math.round((pre + post) / every) + 1
  let camA = null
  for (let i = 0; i < samples; i++) {
    const m = await page.evaluate(({ id, az, dist, camH, fov, camA, stepN }) => {
      const R = window.__r3d
      const aim = () => {
        const p = window.__poseOf(id)
        if (!p) return null
        const a = camA ?? p.angle + (az * Math.PI) / 180
        R.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * dist, py: camH, pz: p.worldZ.pos + Math.cos(a) * dist, lx: p.worldX.pos, ly: 2.6, lz: p.worldZ.pos, fov })
        return a
      }
      if (stepN > 0) { aim(); window.__step(stepN - 1) }
      const a = aim()
      window.__step(1)
      return { a, m: window.__measure(id), clock: R.clockPos }
    }, { id: e.actor, az, dist, camH, fov, camA, stepN: i === 0 ? 0 : Math.round(every * 60) })
    if (camA === null && m.a !== null) camA = m.a
    await page.waitForTimeout(40)
    await page.screenshot({ path: join(dir, `f-${String(i).padStart(2, '0')}.png`) })
    frames.push({ u: +(m.clock - e.t).toFixed(2), ...(m.m ?? { missing: true }) })
  }
  report.push({ k, ...e, frames })
  const gaps = frames.filter((f) => f.gap != null && f.u <= 0).map((f) => f.gap)
  console.log(`${ev} #${k} ${e.shotType ?? ''} P${e.period} ${Math.round(e.clock)}s  blade-puck gap before release: ${gaps.map((g) => g.toFixed(1)).join(' ')}`)
}
await browser.close()
writeFileSync(join(outDir, `${ev}.json`), JSON.stringify(report, null, 1))
if (errs.length) console.log('page errors:', errs.slice(0, 5))
