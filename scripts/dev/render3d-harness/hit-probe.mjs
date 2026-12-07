// Physics-hit probe (docs/PHYSICS-HITS.md): film strips + numbers for the body
// contact the ragdoll owns (src/render3d/hitPhysics.ts), on a fixed 60 fps clock.
// Server must be running (see vite.config.mjs), e.g. R3D_PORT=5191.
//
//   node scripts/dev/render3d-harness/hit-probe.mjs <outDir> [--kind=knockdown|pinned|boards|open|fight|any]
//        [--n=4] [--skip=0] [--seed=3] [--engine=agent] [--model=owner] [--pre=0.4] [--post=3.2]
//        [--every=0.2] [--az=35] [--dist=17] [--h=6] [--fov=30] [--shots=1] [--repeat=2] [--jitter=0]
//        [--physics=on|off] [--cam=close|broadcast]
//
// Per event (the man hit; for a fight, the man who goes down or the home man):
//   frames f-NN.png (when --shots=1) and, per frame, in <outDir>/<kind>.json:
//     minY      lowest drawn joint, less its limb radius (ft; < 0 = through the ice)
//     beyond    furthest any joint is past the boards line (ft; > 0 = through the boards)
//     hipsOff   drawn hips from the sim's man over the ice (ft)
//     ragdoll   the ragdoll owns him this frame
//     coreW     fastest core bone (rad/s)
//   and a summary: worst minY / beyond, frames through the ice, hipsOff when the
//   reaction ended, and determinism: the same event played --repeat times (the
//   later runs with --jitter ms of frame-time noise if asked), worst joint
//   difference (ft) against the first run.
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [outDir = 'hit-probe', ...flags] = process.argv.slice(2)
const flag = (k, d) => { const f = flags.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const kind = String(flag('kind', 'knockdown'))
const n = Number(flag('n', 4)), skip = Number(flag('skip', 0))
const seed = Number(flag('seed', 3))
const engine = String(flag('engine', 'agent')), model = String(flag('model', 'owner'))
const pre = Number(flag('pre', 0.4)), post = Number(flag('post', 3.2)), every = Number(flag('every', 0.2))
const az = Number(flag('az', 35)), dist = Number(flag('dist', 17)), camH = Number(flag('h', 6)), fov = Number(flag('fov', 30))
const shots = flag('shots', '1') !== '0'
const repeat = Number(flag('repeat', 2)), jitter = Number(flag('jitter', 0))
const physics = String(flag('physics', 'on'))
const cam = String(flag('cam', 'close'))
const reload = flag('reload', '1') !== '0'
const lookY = Number(flag('ly', 2.2))
const port = process.env.R3D_PORT ?? 5175
mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1000,800', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } })
  // the frame loop is ours from before its first frame (wall-clock frames would make every load differ)
  await page.addInitScript(() => { let r; Object.defineProperty(window, '__r3d', { configurable: true, get: () => r, set: (v) => { r = v; queueMicrotask(() => v?.renderer?.setAnimationLoop(null)) } }) })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  if (physics === 'off') await page.addInitScript(() => { try { localStorage.setItem('hockey.dev.hitPhysics', 'off') } catch {} })
  else await page.addInitScript(() => { try { localStorage.removeItem('hockey.dev.hitPhysics') } catch {} })
  const load = async () => {
  await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=900&h=700&seed=${seed}&engine=${engine}&model=${model}${physics === 'off' ? '&probe=1' : ''}`)
  await page.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 120000 })
  await page.waitForTimeout(600)
  }
  await load()

  const events = await page.evaluate(({ kind }) => {
    const stream = window.__stream
    const abs = (e) => (e.playT !== undefined ? e.playT : (e.period - 1) * 1200 + e.t)
    const out = []
    for (const e of stream) {
      if (kind === 'fight') {
        if (e.type !== 'fight') continue
        const down = e.down ?? e.home
        const lastBeat = e.beats?.find((b) => b.kind === 'down')
        out.push({ t: abs(e), victim: down, hitter: down === e.home ? e.away : e.home, label: `fight down=${e.down ? 'yes' : 'no'}`, downAt: lastBeat ? lastBeat.at : null, durationS: e.durationS, beats: e.beats })
        continue
      }
      if (e.type !== 'hit') continue
      const k = e.knockdown ? 'knockdown' : e.pinned ? 'pinned' : e.kind === 'boards' ? 'boards' : 'open'
      if (kind !== 'any' && k !== kind) continue
      out.push({ t: abs(e), victim: e.on, hitter: e.by, label: `${k} ${e.kind ?? ''} force ${(e.force ?? 0).toFixed(2)}`, wx: e.pos.x * 100, wz: e.pos.y * 42.5 })
    }
    return out
  }, { kind })
  console.log(`${events.length} ${kind} events; taking ${n} from #${skip}`)

  const install = () => page.evaluate(() => {
    const R = window.__r3d
    R.renderer.setAnimationLoop(null)
    window.__clock = 1000
    for (let i = 0; i < 90; i++) { window.__clock += 1000 / 60; R.animLoop(window.__clock) }
    // a small deterministic noise source for frame-time jitter
    let s = 12345
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
    window.__step = (frames = 1, jitterMs = 0) => { for (let i = 0; i < frames; i++) { window.__clock += 1000 / 60 + (jitterMs ? (rnd() - 0.5) * 2 * jitterMs : 0); R.animLoop(window.__clock) } }
    window.__poseOf = (id) => [...R.homePoses, ...R.awayPoses].find((p) => p.playerId === id && p.rig.visible) ?? null
    const RAD = { head: 0.34, hips: 0.4, spine: 0.38, chest: 0.42, neck: 0.2, upperarm_L: 0.18, upperarm_R: 0.18, forearm_L: 0.16, forearm_R: 0.16, hand_L: 0.15, hand_R: 0.15, thigh_L: 0.26, thigh_R: 0.26, shin_L: 0.2, shin_R: 0.2, foot_L: 0.12, foot_R: 0.12 }
    const HALF_L = 100, HALF_W = 42.5, CORNER = 28
    // signed distance past the boards line (rounded rectangle), > 0 = outside
    const beyond = (x, z) => {
      const ax = Math.abs(x) - (HALF_L - CORNER), az = Math.abs(z) - (HALF_W - CORNER)
      if (ax > 0 && az > 0) return Math.hypot(ax, az) - CORNER
      return Math.max(Math.abs(x) - HALF_L, Math.abs(z) - HALF_W)
    }
    let prevQ = null
    window.__hitMeasure = (id, dt) => {
      const p = window.__poseOf(id)
      if (!p) return null
      const B = p.rig.bones
      let minY = Infinity, minBone = '', out = -Infinity
      const joints = []
      for (const [name, r] of Object.entries(RAD)) {
        const b = B[name]
        if (!b) continue
        const m = b.matrixWorld.elements
        joints.push(+m[12].toFixed(4), +m[13].toFixed(4), +m[14].toFixed(4))
        // feet ride on skate blades: the foot joint sits above the ice by design; a head end point too
        let y = m[13] - r
        if (name === 'head') y = Math.min(y, m[13] + m[5] * 0.5 - r)
        if (y < minY) { minY = y; minBone = name }
        out = Math.max(out, beyond(m[12], m[14]) + r * 0.5)
      }
      const s = R.lastSnap
      let simX = null, simZ = null
      if (s) {
        const ids = [...(s.homeIds ?? []), ...(s.awayIds ?? [])], ps = [...s.home, ...s.away]
        const k = ids.indexOf(id)
        if (k >= 0) { simX = ps[k].x * 100; simZ = ps[k].y * 42.5 }
      }
      const h = B.hips.matrixWorld.elements
      const core = ['hips', 'spine', 'chest', 'head'].map((nm) => B[nm].quaternion.clone())
      let coreW = 0
      if (prevQ && prevQ.id === id && dt > 0) core.forEach((q, i) => (coreW = Math.max(coreW, prevQ.q[i].angleTo(q) / dt)))
      prevQ = { id, q: core }
      return {
        minY: +minY.toFixed(3), minBone, beyond: +out.toFixed(3),
        hipsOff: simX === null ? null : +Math.hypot(h[12] - simX, h[14] - simZ).toFixed(2),
        rootOff: simX === null ? null : +Math.hypot(p.worldX.pos - simX, p.worldZ.pos - simZ).toFixed(2),
        hipsY: +h[13].toFixed(2), headY: +B.head.matrixWorld.elements[13].toFixed(2),
        ragdoll: !!R.hitPhys?.isActive(p.rig), coreW: +coreW.toFixed(1), physMs: R.hitPhys?.stats.ms ?? 0, stepMs: R.hitPhys?.stats.stepMs ?? 0,
        clips: p.layer?.playing ?? [], joints,
      }
    }
  })
  await install()

  const report = []
  for (let k = skip; k < Math.min(events.length, skip + n); k++) {
    const e = events[k]
    const dir = join(outDir, `${kind}-${String(k).padStart(2, '0')}`)
    if (shots) mkdirSync(dir, { recursive: true })
    // a fight: film the end of it (the last blows and the fall)
    // (--tau=<s after the gloves dropped> films that moment instead, e.g. a landed punch; --who=hitter films the other man)
    const tau = flag('tau', null)
    if (flag('who', 'victim') === 'hitter') [e.victim, e.hitter] = [e.hitter, e.victim]
    const t0 = kind === 'fight' ? e.t + (tau !== null ? Number(tau) : (e.downAt ?? Math.max(0, e.durationS - 3)) - 2.2) : e.t
    const runs = []
    for (let r = 0; r < Math.max(1, repeat); r++) {
      const jit = r > 0 ? jitter : 0
      // a fresh page per repeat: the same hit from the same start (a seek alone leaves stride phases and springs where they were)
      if ((r > 0 || k > skip) && reload && repeat > 1) { await load(); await install() }
      await page.evaluate(({ t, pre, jit }) => {
        const R = window.__r3d
        R.seekFraction(Math.max(0, t - pre - 1.5) / window.__duration)
        R.setSpeed(1)
        R.play()
        window.__step(60)
        for (let i = 0; i < 1800 && R.clockPos < t - pre - 1 / 60; i++) window.__step(1, jit)
      }, { t: t0, pre, jit })
      const frames = []
      const total = Math.round((pre + post) * 60)
      const stepN = Math.max(1, Math.round(every * 60))
      let camA = null
      for (let i = 0; i <= total; i++) {
        const shot = shots && r === 0 && i % stepN === 0
        const m = await page.evaluate(({ id, az, dist, camH, fov, camA, jit, cam, lookY }) => {
          const R = window.__r3d
          let a = camA
          if (cam === 'close') {
            const p = window.__poseOf(id)
            if (p) {
              const h = p.rig.bones.hips.matrixWorld.elements
              // from the centre-ice side (never from behind the boards), turned by --az
              a = camA ?? Math.atan2(-h[12], h[14]) + (az * Math.PI) / 180
              R.setDebugCamera({ px: h[12] + Math.sin(a) * dist, py: camH, pz: h[14] - Math.cos(a) * dist, lx: h[12], ly: lookY, lz: h[14], fov })
            }
          }
          const c0 = R.clockPos
          window.__step(1, jit)
          return { a, m: window.__hitMeasure(id, R.clockPos - c0), clock: R.clockPos }
        }, { id: e.victim, az, dist, camH, fov, camA, jit, cam, lookY })
        if (camA === null && m.a !== null) camA = m.a
        if (shot) {
          await page.waitForTimeout(30)
          await page.screenshot({ path: join(dir, `f-${String(i / stepN).padStart(2, '0')}.png`) })
        }
        frames.push({ u: +(m.clock - t0).toFixed(3), shot, ...(m.m ?? { missing: true }) })
      }
      runs.push(frames)
    }
    const f0 = runs[0].filter((f) => !f.missing)
    const active = f0.filter((f) => f.ragdoll)
    const lastActive = active.length ? active[active.length - 1].u : null
    const after = lastActive === null ? null : f0.find((f) => f.u > lastActive)
    // determinism: worst joint difference between run 0 and each later run, frame by frame (same game time)
    // (detBefore: the same measure over the half second BEFORE the hit: what the replay itself differs by)
    let det = 0, detBefore = 0
    for (let r = 1; r < runs.length; r++) {
      const other = runs[r]
      for (const f of f0) {
        if (f.u < -0.5 || !f.joints) continue
        let best = null
        for (const g of other) if (g.joints && (best === null || Math.abs(g.u - f.u) < Math.abs(best.u - f.u))) best = g
        if (!best || Math.abs(best.u - f.u) > 0.012) continue
        let d = 0
        for (let j = 0; j < f.joints.length; j += 3) d = Math.max(d, Math.hypot(f.joints[j] - best.joints[j], f.joints[j + 1] - best.joints[j + 1], f.joints[j + 2] - best.joints[j + 2]))
        if (f.u < 0) detBefore = Math.max(detBefore, d)
        else det = Math.max(det, d)
      }
    }
    // the ragdoll's own frames (what the clips do before and after is theirs)
    const post0 = active.length ? active : f0.filter((f) => f.u >= 0)
    const sum = {
      worstMinY: Math.min(...post0.map((f) => f.minY)),
      framesUnderIce: post0.filter((f) => f.minY < -0.05).length,
      worstBeyond: Math.max(...post0.map((f) => f.beyond)),
      framesBeyondBoards: post0.filter((f) => f.beyond > 0.05).length,
      detBeforeFt: runs.length > 1 ? +detBefore.toFixed(4) : null,
      maxHipsOff: Math.max(...post0.map((f) => f.hipsOff ?? 0)),
      lowestHead: Math.min(...post0.map((f) => f.headY)),
      ragdollS: active.length ? +(active.length / 60).toFixed(2) : 0,
      hipsOffAtEnd: after ? after.hipsOff : null,
      rootOffAtEnd: after ? after.rootOff : null,
      maxCoreW: Math.max(...post0.map((f) => f.coreW)),
      determinismFt: runs.length > 1 ? +det.toFixed(4) : null,
      // wall ms the physics cost per frame it ran (every ragdoll alive in the window)
      stepMsPerFrame: active.length ? +((f0[f0.length - 1].stepMs - f0[0].stepMs) / active.length).toFixed(3) : 0,
      physMsPerFrame: active.length ? +((f0[f0.length - 1].physMs - f0[0].physMs) / active.length).toFixed(3) : 0,
    }
    console.log(`${kind} #${k} ${e.label} t=${e.t.toFixed(1)}  ${JSON.stringify(sum)}`)
    report.push({ k, ...e, beats: undefined, summary: sum, frames: f0.filter((f) => f.shot || !shots).map(({ joints, ...f }) => f) })
  }
  writeFileSync(join(outDir, `${kind}.json`), JSON.stringify(report, null, 1))
  if (errs.length) console.log('page errors:', errs.slice(0, 5))
} finally {
  await browser.close()
}
