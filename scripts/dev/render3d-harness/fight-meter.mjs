// Fight meter: does a fight in the 3D view read as two men fighting EACH OTHER? Reads the real
// renderer over every fight of a game on a fixed 60 Hz clock and reports, per fight:
//   grab      while a man has hold (from the grab beat to the clinch / the fall / the linesmen, less the
//             moments his left is off throwing a punch): his
//             nearer palm to the other man's sweater (signed ft: < 0 inside his body): share of frames
//             on it (-0.15..0.2 ft), in the air, through him; and, with the two-body solver on, the
//             grab hand's miss from its own target (ft)
//   punches   at each punch beat, the nearer fist to the other man's helmet (ft from its surface;
//             < 0 = inside it): a landed punch should read ~0, a miss 0.2 to 1 ft beside it
//   pen       frames where one man's torso / head is inside the other's, or a forearm is inside
//             either man's torso / head (capsules; `--deep` ft of tolerance)
//   joints    elbow angles outside 30..170 deg, wrists bent past 0.95 rad or turned past 1.5 rad
//   pops      from the square-up on. Arm bones in his own frame, the sleeve's twist bones included:
//             one-frame spikes of angular speed (a jump, not a fast move), and the
//             arm-probe's count (elbow > 12 ft/s in his own frame or a bone > 14 rad/s); core bones
//             (hips, spine, chest, head) over the motion probe's 12 rad/s line
//   feet      skates on the ice: how fast they slide, and how fast ACROSS the blade (a skid);
//             frames with a skate under the ice or both skates off it
//   down      once a man lies on the ice: frames where the other fighter's or a linesman's skate
//             stands on his body
// Server must be running on R3D_PORT (see vite.config.mjs).
//   R3D_PORT=5191 node scripts/dev/render3d-harness/fight-meter.mjs [outDir] [--seeds=4,5,7] [--model=owner]
//        [--deep=0.12] [--trace=1] [--q=<extra query, e.g. fightpose=0>] [--fights=<n per seed>]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const outDir = args.find((a) => !a.startsWith('--')) ?? null
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
const seeds = String(flag('seeds', '4,5,7')).split(',').map(Number)
const model = String(flag('model', 'owner'))
const deep = Number(flag('deep', 0.12))
const trace = flag('trace', '0') !== '0'
const extra = String(flag('q', ''))
const maxFights = Number(flag('fights', 9))
const port = process.env.R3D_PORT ?? 5175
if (outDir) mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--mute-audio', '--window-size=1000,700', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
})
const all = []
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } })
  // the frame loop is ours from before its first frame
  await page.addInitScript(() => { let r; Object.defineProperty(window, '__r3d', { configurable: true, get: () => r, set: (v) => { r = v; queueMicrotask(() => v?.renderer?.setAnimationLoop(null)) } }) })
  const errs = []
  page.on('pageerror', (e) => errs.push(String(e)))
  for (const seed of seeds) {
    await page.goto(`http://localhost:${port}/?hud=0&arena=0&w=900&h=600&seed=${seed}&engine=agent&model=${model}${extra ? '&' + extra : ''}`)
    await page.waitForFunction(() => !!window.__r3d && !!window.__stream && window.__duration > 0, null, { timeout: 180000 })
    await page.waitForTimeout(500)
    const n = await page.evaluate(() => window.__r3d.fights.length)
    for (let fi = 0; fi < Math.min(n, maxFights); fi++) {
      const res = await page.evaluate(measureFight, { fi, deep, trace })
      res.seed = seed
      all.push(res)
      if (outDir && trace) writeFileSync(join(outDir, `trace-s${seed}-f${fi}.json`), JSON.stringify(res.trace))
      delete res.trace
      print(res)
    }
  }
  if (errs.length) console.log('page errors:', errs.slice(0, 5))
} finally {
  await browser.close()
}
if (all.length > 1) print(total(all))
if (outDir) writeFileSync(join(outDir, 'fight-meter.json'), JSON.stringify(all, null, 1))

function pct(a, b) { return b ? +((100 * a) / b).toFixed(1) : 0 }
function q(arr, p) { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) }

function print(r) {
  const g = r.grab, pn = r.pen, j = r.joints, pp = r.pops, ft = r.feet, d = r.down
  console.log(`\n== ${r.label} ==`)
  console.log(`frames ${r.frames} (locked ${r.lockedFrames}, ${(r.lockedFrames / 60).toFixed(1)} s)  solver ${r.solver ? 'ON' : 'off'}`)
  console.log(`grab     on the sweater ${pct(g.on, g.n)}%  in the air ${pct(g.air, g.n)}%  through him ${pct(g.through, g.n)}%  |d| p50 ${q(g.absd, 0.5)} p90 ${q(g.absd, 0.9)} ft${g.err.length ? `  target miss p50 ${q(g.err, 0.5)} p90 ${q(g.err, 0.9)} max ${q(g.err, 1)} ft` : ''}`)
  const land = r.punches.filter((p) => p.landed), miss = r.punches.filter((p) => !p.landed)
  console.log(`punches  landed ${land.length}: fist to helmet at the beat p50 ${q(land.map((p) => Math.abs(p.atBeat)), 0.5)} p90 ${q(land.map((p) => Math.abs(p.atBeat)), 0.9)} worst ${q(land.map((p) => Math.abs(p.atBeat)), 1)} ft; within 0.15 ft: ${land.filter((p) => Math.abs(p.atBeat) <= 0.15).length}`)
  console.log(`         missed ${miss.length}: nearest pass p50 ${q(miss.map((p) => p.near), 0.5)} min ${q(miss.map((p) => p.near), 0)} max ${q(miss.map((p) => p.near), 1)} ft; clean misses (0.1..1.2 ft): ${miss.filter((p) => p.near >= 0.1 && p.near <= 1.2).length}`)
  if (land.some((p) => p.knock0 !== null)) {
    const lt = land.filter((p) => !p.heavy), hv = land.filter((p) => p.heavy)
    const f = (a, k) => (a.length ? `p50 ${q(a.map((p) => p[k]), 0.5)} max ${q(a.map((p) => p[k]), 1)}` : '-')
    console.log(`knock    head off its pose after a landed punch (rad): light (${lt.length}) ${f(lt, 'knock')}; heavy (${hv.length}) ${f(hv, 'knock')}; after a miss (${miss.length}) max ${q(miss.map((p) => p.knock), 1)}  |  off his spot (ft): light ${f(lt, 'sway')}; heavy ${f(hv, 'sway')}`)
  }
  console.log(`pen      torso in torso ${pct(pn.torsoTorso, r.lockedFrames)}%  head in torso ${pct(pn.headTorso, r.lockedFrames)}%  head in head ${pct(pn.headHead, r.lockedFrames)}%  forearm in his body ${pct(pn.foreOther, r.lockedFrames * 2)}%  forearm in own body ${pct(pn.foreOwn, r.lockedFrames * 2)}%  hand in own head ${pct(pn.handOwnHead, r.lockedFrames * 2)}%  closest torsos ${q(pn.torsoGap, 0)} ft (p50 ${q(pn.torsoGap, 0.5)})`)
  console.log(`joints   elbow outside 30..170: ${pct(j.elbowOut, j.n)}% (min ${j.elbowMin} max ${j.elbowMax} deg)  wrist bend > 0.95: ${pct(j.bendOver, j.n)}% (max ${j.bendMax})  wrist turn > 1.5: ${pct(j.twistOver, j.n)}% (max ${j.twistMax})`)
  console.log(`pops     arm spikes ${pp.spikes} (${(pp.spikes / Math.max(1e-9, pp.manSec)).toFixed(2)} a man-second)  arm-probe pops ${(pp.armProbe / Math.max(1e-9, pp.manSec)).toFixed(2)} a man-second  core over 12 rad/s ${pp.core} (${(pp.core / Math.max(1e-9, pp.manSec)).toFixed(3)} a man-second)  ${JSON.stringify(pp.coreBy ?? {})}  root jumps ${pp.rootJumps}  arm p99 ${q(pp.armW, 0.99)} max ${q(pp.armW, 1)} rad/s`)
  console.log(`feet     slide p50 ${q(ft.slide, 0.5)} p90 ${q(ft.slide, 0.9)} max ${q(ft.slide, 1)} ft/s  across the blade p50 ${q(ft.lateral, 0.5)} p90 ${q(ft.lateral, 0.9)} max ${q(ft.lateral, 1)} ft/s  skid > 1 ft/s ${pct(ft.latOver, ft.n)}%  under the ice ${pct(ft.under, ft.n)}%  both skates off the ice ${pct(ft.float, ft.manFrames)}%`)
  console.log(`down     he lies ${d.frames} frames; the other man stands on him ${d.other} frames (closest ${d.otherMin ?? '-'} ft), a linesman ${d.linesmen} frames (closest ${d.linesMin ?? '-'} ft)`)
  if (r.worstPops?.length) console.log('         worst spikes: ' + r.worstPops.map((w) => `${w.bone}@${w.tau} ${w.rad}rad`).join('  '))
}

function total(list) {
  const sum = (f) => list.reduce((a, r) => a + f(r), 0)
  const cat = (f) => list.flatMap(f)
  return {
    label: `ALL ${list.length} fights`, frames: sum((r) => r.frames), lockedFrames: sum((r) => r.lockedFrames), solver: list.every((r) => r.solver),
    grab: { n: sum((r) => r.grab.n), on: sum((r) => r.grab.on), air: sum((r) => r.grab.air), through: sum((r) => r.grab.through), absd: cat((r) => r.grab.absd), err: cat((r) => r.grab.err) },
    punches: cat((r) => r.punches),
    pen: { torsoTorso: sum((r) => r.pen.torsoTorso), headTorso: sum((r) => r.pen.headTorso), headHead: sum((r) => r.pen.headHead), foreOther: sum((r) => r.pen.foreOther), foreOwn: sum((r) => r.pen.foreOwn), handOwnHead: sum((r) => r.pen.handOwnHead), torsoGap: cat((r) => r.pen.torsoGap) },
    joints: { n: sum((r) => r.joints.n), elbowOut: sum((r) => r.joints.elbowOut), bendOver: sum((r) => r.joints.bendOver), twistOver: sum((r) => r.joints.twistOver), elbowMin: Math.min(...list.map((r) => r.joints.elbowMin)), elbowMax: Math.max(...list.map((r) => r.joints.elbowMax)), bendMax: Math.max(...list.map((r) => r.joints.bendMax)), twistMax: Math.max(...list.map((r) => r.joints.twistMax)) },
    pops: { spikes: sum((r) => r.pops.spikes), armProbe: sum((r) => r.pops.armProbe), core: sum((r) => r.pops.core), coreBy: Object.fromEntries(['hips', 'spine', 'chest', 'head'].map((b) => [b, sum((r) => r.pops.coreBy?.[b] ?? 0)])), coreAt: [], rootJumps: sum((r) => r.pops.rootJumps), manSec: sum((r) => r.pops.manSec), armW: cat((r) => r.pops.armW) },
    feet: { n: sum((r) => r.feet.n), manFrames: sum((r) => r.feet.manFrames), latOver: sum((r) => r.feet.latOver), under: sum((r) => r.feet.under), float: sum((r) => r.feet.float), slide: cat((r) => r.feet.slide), lateral: cat((r) => r.feet.lateral) },
    down: { frames: sum((r) => r.down.frames), other: sum((r) => r.down.other), linesmen: sum((r) => r.down.linesmen), otherMin: Math.min(...list.map((r) => r.down.otherMin ?? 99)), linesMin: Math.min(...list.map((r) => r.down.linesMin ?? 99)) },
  }
}

// ── in the page ─────────────────────────────────────────────────────────────
function measureFight({ fi, deep, trace }) {
  const R = window.__r3d
  const f = R.fights[fi]
  const dur = window.__duration
  R.renderer.setAnimationLoop(null)
  let clock = (window.__fmClock ?? 1000)
  const step = () => { clock += 1000 / 60; R.animLoop(clock) }
  R.seekFraction(Math.max(0, f.absT - 2.5) / dur)
  R.setSpeed(1)
  R.play()
  for (let i = 0; i < 4000 && R.clockPos < f.absT - 0.5; i++) step()

  // ── geometry ──
  const P = (m, x, y, z) => { const e = m.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]] }
  const J = (rig, n) => { const e = rig.bones[n].matrixWorld.elements; return [e[12], e[13], e[14]] }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const len = (a) => Math.hypot(a[0], a[1], a[2])
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  const ptSeg = (p, a, b) => { const ab = sub(b, a); const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1))); return len(sub(p, lerp(a, b, t))) }
  const segSeg = (p1, q1, p2, q2) => {
    const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), ff = dot(d2, r)
    let s = 0, t = 0
    if (a > 1e-9 && e > 1e-9) { const b = dot(d1, d2), c = dot(d1, r), den = a * e - b * b; s = den > 1e-9 ? Math.min(1, Math.max(0, (b * ff - c * e) / den)) : 0; t = (b * s + ff) / e; if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)) } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)) } }
    else if (e > 1e-9) t = Math.min(1, Math.max(0, ff / e))
    else if (a > 1e-9) s = Math.min(1, Math.max(0, -dot(d1, r) / a))
    return len(sub(lerp(p1, q1, s), lerp(p2, q2, t)))
  }
  const HEAD_R = 0.36, FORE_R = 0.16
  const headC = (rig) => P(rig.bones.head.matrixWorld, 0, 0.3, 0.05)
  // (a bare fist is smaller than the glove: the solver says how the hand is drawn)
  const palmOf = (rig, h) => { const g = rig.gripPalm?.[h]; const b = rig.bones['hand_' + h]; const k = R.fightSolver?.handScaleOf ? R.fightSolver.handScaleOf(rig) : 1; return g && (g.x || g.y || g.z) ? P(b.matrixWorld, g.x * k, g.y * k, g.z * k) : P(b.matrixWorld, 0, -0.3 * k, 0) }
  // (the top capsule stops at the shoulder line: its round end is the slope of the shoulders, not a ball round the neck)
  const torso = (rig) => { const a = J(rig, 'hips'), b = J(rig, 'spine'), c = J(rig, 'chest'), d = J(rig, 'neck'); return [[a, b, 0.4], [b, c, 0.42], [c, lerp(c, d, 0.75), 0.44]] }
  // the sweater a hand can take hold of: the trunk (a rounded box in the chest's frame, down to the hips), the shoulder caps, the sleeves
  const inv = (m) => m.clone().invert()
  const sweater = (rig, p) => {
    const B = rig.bones
    const l = P(inv(B.chest.matrixWorld), p[0], p[1], p[2])
    const c = [0, 0.3, -0.06], h = [0.5, 0.92, 0.44], rd = 0.1
    const qx = Math.abs(l[0] - c[0]) - (h[0] - rd), qy = Math.abs(l[1] - c[1]) - (h[1] - rd), qz = Math.abs(l[2] - c[2]) - (h[2] - rd)
    let d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rd
    for (const s of ['L', 'R']) {
      d = Math.min(d, len(sub(p, J(rig, 'upperarm_' + s))) - 0.34)
      d = Math.min(d, ptSeg(p, J(rig, 'upperarm_' + s), J(rig, 'forearm_' + s)) - 0.24)
    }
    return d
  }
  const twistSwing = (qt) => {
    // local rotation → turn about the bone's own line (Y) and the bend off it
    const tl = Math.hypot(qt.y, qt.w)
    const tw = tl > 1e-9 ? 2 * Math.atan2(qt.y / tl, qt.w / tl) : 0
    const twist = Math.atan2(Math.sin(tw), Math.cos(tw))
    // swing = q · twist⁻¹; its angle: w_s = w·tw + y·ty (the twist's unit parts)
    const ws = tl > 1e-9 ? (qt.w * qt.w + qt.y * qt.y) / tl : 0
    return { twist, bend: 2 * Math.acos(Math.min(1, Math.abs(ws))) }
  }
  const poseOf = (id) => [...R.homePoses, ...R.awayPoses].find((p) => p.playerId === id && p.rig.visible) ?? null

  // ── the beats ──
  const beats = f.beats
  const grabAt = beats.find((b) => b.kind === 'grab')?.at ?? 2
  const squareAt = Math.min(grabAt - 0.6, beats.find((b) => b.kind === 'square')?.at ?? 1)
  const downB = beats.find((b) => b.kind === 'down') ?? null
  const endAt = downB ? downB.at : f.separateAt
  const clinchAt = (tau) => { let c = false; for (const b of beats) { if (b.at > tau) break; if (b.kind === 'clinch' || b.kind === 'tired') c = true; else if (b.kind === 'grab' || b.kind === 'punch') c = false } return c }
  const punches = beats.filter((b) => b.kind === 'punch').map((b) => ({ tau: b.at, by: b.by, hand: b.hand, landed: !!b.landed, heavy: !!b.heavy, atBeat: null, near: Infinity, nearHand: null, done: false, knock0: null, knock: 0, sway: 0 }))

  const out = {
    label: `fight #${fi} t=${f.absT.toFixed(1)} (${f.durationS.toFixed(0)} s, ${downB ? downB.how + ': ' + downB.by + ' down' : 'nobody down'})`,
    frames: 0, lockedFrames: 0, solver: false,
    grab: { n: 0, on: 0, air: 0, through: 0, absd: [], err: [] },
    punches,
    pen: { torsoTorso: 0, headTorso: 0, headHead: 0, foreOther: 0, foreBy: {}, foreOwn: 0, handOwnHead: 0, torsoGap: [] },
    joints: { n: 0, elbowOut: 0, bendOver: 0, twistOver: 0, elbowMin: 180, elbowMax: 0, bendMax: 0, twistMax: 0 },
    pops: { spikes: 0, armProbe: 0, core: 0, coreBy: {}, coreAt: [], rootJumps: 0, manSec: 0, armW: [] },
    feet: { n: 0, manFrames: 0, latOver: 0, under: 0, float: 0, slide: [], lateral: [] },
    down: { frames: 0, other: 0, linesmen: 0, otherMin: null, linesMin: null },
    worstPops: [], trace: [],
  }
  const ARM = ['upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R']
  const TWIST = ['uptwist_L', 'foretwist_L', 'uptwist_R', 'foretwist_R']
  const tmpQ = R.homePoses[0].rig.bones.hips.quaternion.clone(), tmpQ2 = tmpQ.clone()
  const CORE = ['hips', 'spine', 'chest', 'head']
  const mem = new Map() // rig → { q: {bone: Quaternion}, steps: {bone: [s0, s1]}, elbow: {L, R}, root, foot: {L, R} }
  const sides = [['home', f.home], ['away', f.away]]
  const total = Math.ceil((f.boxAt + 2.5) * 60 / 0.5)
  for (let i = 0; i < total; i++) {
    step()
    const tau = R.clockPos - f.absT
    if (tau > f.boxAt + 1.5) break
    if (tau < squareAt) continue
    const ph = poseOf(f.home), pa = poseOf(f.away)
    if (!ph || !pa) continue
    out.frames++
    const men = { home: ph, away: pa }
    const solver = R.fightSolver && R.fightSolver.debug ? R.fightSolver.debug : null
    if (solver && solver.active) out.solver = true
    const locked = tau >= grabAt && tau < endAt
    const clinch = clinchAt(tau)
    const rec = trace ? { tau: +tau.toFixed(3) } : null
    if (locked) out.lockedFrames++

    // ── per man ──
    for (const [side, id] of sides) {
      const me = men[side], him = men[side === 'home' ? 'away' : 'home']
      const rig = me.rig, B = rig.bones
      const isDown = downB && downB.by === side && tau >= downB.at
      let m = mem.get(rig)
      if (!m) mem.set(rig, (m = { q: {}, steps: {}, elbow: {}, root: null, foot: {} }))
      // joints + pops (not while the ragdoll has him: a fall is its own thing)
      const rootInv = inv(rig.root.matrixWorld)
      const rootQi = rig.root.getWorldQuaternion(tmpQ2).invert()
      if (tau < f.separateAt && !isDown) {
        out.pops.manSec += 1 / 60
        for (const h of ['L', 'R']) {
          const S = J(rig, 'upperarm_' + h), E = J(rig, 'forearm_' + h), W = J(rig, 'hand_' + h)
          if (locked) {
            const a = sub(S, E), b = sub(W, E)
            const ang = (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b) || 1)))) * 180) / Math.PI
            out.joints.n++
            if (ang < 30 || ang > 170) out.joints.elbowOut++
            out.joints.elbowMin = Math.min(out.joints.elbowMin, +ang.toFixed(0)); out.joints.elbowMax = Math.max(out.joints.elbowMax, +ang.toFixed(0))
            const hs = twistSwing(B['hand_' + h].quaternion), fs = twistSwing(B['forearm_' + h].quaternion)
            const tw = Math.abs(hs.twist + fs.twist)
            if (hs.bend > 0.95) out.joints.bendOver++
            if (tw > 1.5) out.joints.twistOver++
            out.joints.bendMax = Math.max(out.joints.bendMax, +hs.bend.toFixed(2)); out.joints.twistMax = Math.max(out.joints.twistMax, +tw.toFixed(2))
            if (rec) { rec[side + 'Elbow' + h] = +ang.toFixed(0); rec[side + 'Bend' + h] = +hs.bend.toFixed(2); rec[side + 'Twist' + h] = +(hs.twist + fs.twist).toFixed(2) }
          }
          // the arm-probe's measure: elbow speed in his own frame
          const el = P(rootInv, E[0], E[1], E[2])
          const was = m.elbow[h]
          m.elbow[h] = el
          let fast = false
          if (was) fast = len(sub(el, was)) * 60 > 12
          for (const bn of ['upperarm_' + h, 'forearm_' + h]) { const pq = m.q[bn]; if (pq && pq.angleTo(B[bn].quaternion) * 60 > 14) fast = true }
          if (fast && was) out.pops.armProbe++
        }
        for (const bn of [...ARM, ...(rig.hasTwist ? TWIST : []), ...CORE]) {
          // arm bones as the eye sees them: in his own (root) frame, the sleeve's twist bones included
          const isCore = CORE.includes(bn)
          const cur = isCore ? B[bn].quaternion : B[bn].getWorldQuaternion(tmpQ).premultiply(rootQi)
          const pq = m.q['v:' + bn]
          if (pq) {
            const s2 = pq.angleTo(cur)
            const st = m.steps[bn] ?? (m.steps[bn] = [0, 0])
            const isArm = !isCore
            if (isArm) out.pops.armW.push(s2 * 60)
            else if (s2 * 60 > 12) { out.pops.core++; out.pops.coreBy[bn] = (out.pops.coreBy[bn] ?? 0) + 1; if (out.pops.coreAt.length < 40) out.pops.coreAt.push(side[0] + ':' + bn + '@' + tau.toFixed(2)) }
            // a one-frame spike: last frame's step stood well over its neighbours'
            if (isArm && st[1] > 0.2 && st[1] > 2.5 * Math.max(st[0], s2) + 0.05) {
              out.pops.spikes++
              out.worstPops.push({ bone: side + ':' + bn, tau: +(tau - 0.014).toFixed(2), rad: +st[1].toFixed(2) })
            }
            st[0] = st[1]; st[1] = s2
            pq.copy(cur)
          } else m.q['v:' + bn] = cur.clone()
        }
        for (const bn of ['upperarm_L', 'forearm_L', 'upperarm_R', 'forearm_R']) { if (m.q[bn]) m.q[bn].copy(B[bn].quaternion); else m.q[bn] = B[bn].quaternion.clone() }
        const rp = [rig.root.position.x, rig.root.position.z]
        if (m.root && Math.hypot(rp[0] - m.root[0], rp[1] - m.root[1]) > 0.5) out.pops.rootJumps++
        m.root = rp
      } else { m.q = {}; m.steps = {}; m.elbow = {}; m.root = null }

      // feet
      if (locked && !isDown) {
        out.feet.manFrames++
        let off = 0
        for (const h of ['L', 'R']) {
          const fb = B['foot_' + h]
          const e = fb.matrixWorld.elements
          const p = [e[12], e[13], e[14]]
          const rest = rig.dims.skate
          const was = m.foot[h]
          m.foot[h] = p
          if (p[1] > rest + 0.12) { off++; continue }
          out.feet.n++
          if (p[1] < rest - 0.08) out.feet.under++
          if (!was) continue
          const vx = (p[0] - was[0]) * 60, vz = (p[2] - was[2]) * 60
          const dl = Math.hypot(e[8], e[10]) || 1
          const lat = Math.abs(vx * (e[10] / dl) - vz * (e[8] / dl))
          out.feet.slide.push(Math.hypot(vx, vz)); out.feet.lateral.push(lat)
          if (lat > 1) out.feet.latOver++
        }
        if (off === 2) out.feet.float++
      } else m.foot = {}

      if (!locked) continue
      // the grab: his nearer palm to the other man's sweater
      const palms = { L: palmOf(rig, 'L'), R: palmOf(rig, 'R') }
      // (not while his own left is off throwing a punch, nor in the moment the grabbed man takes his own hold)
      const leftBusy = punches.some((p) => p.by === side && p.hand === 'L' && tau > p.tau - 0.45 && tau < p.tau + 0.6)
      if (!clinch && !isDown && !leftBusy && tau > grabAt + 0.4) {
        const d = Math.min(sweater(him.rig, palms.L), sweater(him.rig, palms.R))
        out.grab.n++
        if (d < -0.15) out.grab.through++
        else if (d > 0.2) out.grab.air++
        else out.grab.on++
        out.grab.absd.push(Math.abs(d))
        if (rec) rec[side + 'Grab'] = +d.toFixed(2)
        const e = solver?.[side]?.grabErr
        if (typeof e === 'number' && e >= 0) { out.grab.err.push(e); if (rec) rec[side + 'GrabErr'] = +e.toFixed(3) }
      }
      // forearms through a body (his, then my own); a fist in my own helmet
      const hisT = torso(him.rig), myT = torso(rig), hisH = headC(him.rig), myH = headC(rig)
      for (const h of ['L', 'R']) {
        const E = J(rig, 'forearm_' + h), W = J(rig, 'hand_' + h)
        let hit = false
        for (const [a, b, r] of hisT) if (segSeg(E, W, a, b) < FORE_R + r - deep) hit = true
        if (ptSeg(hisH, E, W) < FORE_R + HEAD_R - deep) hit = true
        if (hit) { out.pen.foreOther++; if (locked) { const k = h + (clinch ? ':tied' : ''); out.pen.foreBy[k] = (out.pen.foreBy[k] ?? 0) + 1 } }
        let own = false
        for (const [a, b, r] of myT) if (segSeg(E, W, a, b) < FORE_R + r - deep) own = true
        if (ptSeg(myH, E, W) < FORE_R + HEAD_R - deep) own = true
        if (own) out.pen.foreOwn++
        if (len(sub(palms[h], myH)) < HEAD_R + 0.12 - deep) out.pen.handOwnHead++
      }
    }

    // ── the pair ──
    if (locked) {
      const tH = torso(ph.rig), tA = torso(pa.rig), hH = headC(ph.rig), hA = headC(pa.rig)
      let gap = Infinity
      for (const [a, b, r] of tH) for (const [c, d, s] of tA) gap = Math.min(gap, segSeg(a, b, c, d) - r - s)
      out.pen.torsoGap.push(gap)
      if (gap < -deep) out.pen.torsoTorso++
      let ht = false
      for (const [a, b, r] of tA) if (ptSeg(hH, a, b) < HEAD_R + r - deep) ht = true
      for (const [a, b, r] of tH) if (ptSeg(hA, a, b) < HEAD_R + r - deep) ht = true
      if (ht) out.pen.headTorso++
      if (len(sub(hH, hA)) < 2 * HEAD_R - deep) out.pen.headHead++
      if (rec) { rec.torsoGap = +gap.toFixed(2); rec.rootGap = +Math.hypot(ph.rig.root.position.x - pa.rig.root.position.x, ph.rig.root.position.z - pa.rig.root.position.z).toFixed(2); rec.simGap = +Math.hypot(ph.worldX.pos - pa.worldX.pos, ph.worldZ.pos - pa.worldZ.pos).toFixed(2) }
    }
    // punches: the nearer fist to his helmet around each beat
    for (const p of punches) {
      if (p.done || tau < p.tau - 0.13) continue
      const me = men[p.by], him = men[p.by === 'home' ? 'away' : 'home']
      const hc = headC(him.rig)
      let best = Infinity, hand = null
      for (const h of ['L', 'R']) { const d = len(sub(palmOf(me.rig, h), hc)) - HEAD_R - 0.1; if (d < best) { best = d; hand = h } }
      if (best < p.near) { p.near = +best.toFixed(2); p.nearHand = hand }
      if (p.atBeat === null && tau >= p.tau - 0.008) { p.atBeat = +best.toFixed(2); p.beatHand = hand }
      if (tau > p.tau + 0.09) p.done = true
    }
    // what each punch does to the man it is thrown at: his head knocked off its pose (rad) and he off his spot (ft), in the half second after
    if (solver) for (const p of punches) {
      if (tau < p.tau - 0.02 || tau > p.tau + 0.5) continue
      const d = solver[p.by === 'home' ? 'away' : 'home']
      if (!d || d.knock === undefined) continue
      if (p.knock0 === null) p.knock0 = d.knock
      p.knock = Math.max(p.knock, +(d.knock - p.knock0).toFixed(3))
      p.sway = Math.max(p.sway, +d.sway.toFixed(2))
    }
    // a man down: nobody stands on him
    if (downB && tau >= downB.at) {
      const dn = men[downB.by], up = men[downB.by === 'home' ? 'away' : 'home']
      const B = dn.rig.bones
      if (J(dn.rig, 'hips')[1] < 1.9) {
        out.down.frames++
        const segs = [['hips', 'chest', 0.45], ['chest', 'head', 0.4], ['thigh_L', 'shin_L', 0.3], ['shin_L', 'foot_L', 0.25], ['thigh_R', 'shin_R', 0.3], ['shin_R', 'foot_R', 0.25], ['upperarm_L', 'forearm_L', 0.2], ['forearm_L', 'hand_L', 0.2], ['upperarm_R', 'forearm_R', 0.2], ['forearm_R', 'hand_R', 0.2]]
        void B
        const flat = (p) => [p[0], 0, p[2]]
        const near = (rig) => {
          let best = Infinity
          for (const h of ['L', 'R']) {
            const ft = flat(J(rig, 'foot_' + h))
            for (const [a, b, r] of segs) {
              const pa2 = J(dn.rig, a), pb2 = J(dn.rig, b)
              if (Math.min(pa2[1], pb2[1]) > 1.6) continue // that part of him is up off the ice
              best = Math.min(best, ptSeg(ft, flat(pa2), flat(pb2)) - r - 0.3)
            }
          }
          return best
        }
        const o = near(up.rig)
        if (o < 0) out.down.other++
        out.down.otherMin = out.down.otherMin === null ? +o.toFixed(2) : Math.min(out.down.otherMin, +o.toFixed(2))
        for (const l of [R.linesman, R.linesman2]) {
          if (!l || !l.rig.visible) continue
          const d = near(l.rig)
          if (d < 0) out.down.linesmen++
          out.down.linesMin = out.down.linesMin === null ? +d.toFixed(2) : Math.min(out.down.linesMin, +d.toFixed(2))
        }
      }
    }
    if (rec) out.trace.push(rec)
  }
  window.__fmClock = clock
  out.pops.list = out.worstPops.map((w) => `${w.bone}@${w.tau}:${w.rad}`)
  out.worstPops = out.worstPops.sort((a, b) => b.rad - a.rad).slice(0, 8)
  for (const p of punches) delete p.done
  const r2 = (a) => a.map((x) => +x.toFixed(3))
  out.grab.absd = r2(out.grab.absd); out.grab.err = r2(out.grab.err); out.pen.torsoGap = r2(out.pen.torsoGap)
  out.pops.armW = r2(out.pops.armW); out.feet.slide = r2(out.feet.slide); out.feet.lateral = r2(out.feet.lateral)
  if (!trace) delete out.trace
  return out
}
