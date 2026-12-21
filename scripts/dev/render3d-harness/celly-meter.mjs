// Celebration meter: the four goal-celebration checks on a fixed 60 Hz clock, at the broadcast camera.
//   frame    the celebrating group (scorer + the men who came to him) inside the broadcast picture: share of
//            sampled frames with every joint of every one of them on screen, from the celly cut to --to seconds
//   arrive   each team-mate on the ice: when his chest first comes within 3.6 ft of the scorer's (s), and his top
//            drawn speed and the largest single-frame step of his root (ft/s; a teleport shows as a huge step)
//   sticks   frames (30 Hz) where a scoring-side shaft or blade crosses a team-mate's body capsules (torso, head,
//            thighs, shins, arms), 1.1 s to 7.4 s
//   ending   how the reaction ended (GoalGather.ending, when the build has it)
// Each run forces one reaction (--reactions), cycling over the goals of the seeds, so eight runs see all eight.
//   R3D_PORT=5189 node scripts/dev/render3d-harness/celly-meter.mjs <outDir> [--seeds=3,5] [--runs=8] [--to=9]
//     [--ending=huddle] [--reactions=knee,double,punch,point,wide,salute,raise,tap] [--shots=1.2,2.5,3.8,5,6.2,7.5,8.8] [--style=arenaLights]
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const args = process.argv.slice(2)
const out = args.find((a) => !a.startsWith('--')) ?? 'build/celly-meter'
const flag = (k, d) => { const f = args.find((a) => a.startsWith(`--${k}=`)); return f ? f.slice(k.length + 3) : d }
mkdirSync(out, { recursive: true })
const seeds = flag('seeds', '3,5').split(',').map(Number)
const reactions = flag('reactions', 'knee,double,punch,point,wide,salute,raise,tap').split(',')
const runs = Number(flag('runs', reactions.length))
const to = Number(flag('to', 9))
const shots = flag('shots', '1.2,2.5,3.8,5,6.2,7.5,8.8').split(',').map(Number)
const W = 960, H = 540
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: false, args: ['--mute-audio', '--window-size=1000,640', '--window-position=-4000,-4000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const pages = {}
async function pageFor(seed) {
  if (pages[seed]) return pages[seed]
  const page = await b.newPage({ viewport: { width: W, height: H } })
  page.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
  await page.goto(`http://localhost:${process.env.R3D_PORT ?? 5189}/?hud=0&w=${W}&h=${H}&seed=${seed}&engine=agent&model=owner&cam=broadcast&style=${flag('style', 'arenaLights')}&blur=0`)
  await page.waitForFunction(() => '__r3d' in window, null, { timeout: 240000 })
  await page.waitForTimeout(1500)
  const goals = await page.evaluate(() => { const R = window.__r3d; R.renderer.setAnimationLoop(null); R.renderNormally ??= R.composer.render.bind(R.composer); R.composer.render = () => {}; return R.benchGoals.map((g) => g.t) })
  const athletes = await page.evaluate(() => window.__r3d.debugInfo().athletes)
  return (pages[seed] = { page, goals, athletes })
}
const plan = []
for (let i = 0, g = 0; plan.length < runs; g++) for (const seed of seeds) {
  if (plan.length >= runs) break
  plan.push({ seed, g, reaction: reactions[plan.length % reactions.length] })
}
const results = []
for (const [run, job] of plan.entries()) {
  const P = await pageFor(job.seed)
  const gt = P.goals[job.g % P.goals.length]
  const res = await P.page.evaluate(async ({ gt, reaction, to, shots, endingSet }) => {
    const R = window.__r3d
    const V = () => R.camera.position.clone()
    let clock = performance.now()
    const step = () => { clock += 1000 / 60; R.animLoop(clock) }
    R.setCamera('broadcast')
    R.seekFraction(Math.max(0, gt - 2) / window.__duration); R.setSpeed(1); R.play()
    for (let i = 0; i < 600 && !(R.goalSeq && R.gather); i++) step()
    if (!R.gather) return null
    if (reaction) R.gather.reaction = reaction
    if (endingSet) R.gather.endingSet = endingSet
    const scorer = R.gather.scorer
    const poses = () => [...R.homePoses, ...R.awayPoses].filter((p) => p.rig.visible && p.mode === 'play' && p.playerId)
    const S = () => poses().find((p) => p.playerId === scorer)
    const team = S()?.team
    const wp = (p, n) => { const v = V(); p.rig.bones[n].getWorldPosition(v); return v }
    const group = new Set([scorer]), arrive = {}, last = {}, frames = []
    const imgs = {}
    let ending = null, scorerTop = [0, 0], stickLog = [], sticks = 0, stickFrames = 0, stickPairs = {}
    const segHit = (p, q, r, s, t2, h) => {
      const u = q.clone().sub(p), v = t2.clone().sub(s), w = p.clone().sub(s)
      const A = u.dot(u) || 1e-9, Bq = u.dot(v), C = v.dot(v) || 1e-9, D = u.dot(w), E = v.dot(w)
      const det = A * C - Bq * Bq, cl = (x) => Math.max(0, Math.min(1, x))
      let sc = det > 1e-8 ? cl((Bq * E - C * D) / det) : 0
      const tc = cl((Bq * sc + E) / C); sc = cl((Bq * tc - D) / A)
      return w.add(u.multiplyScalar(sc)).sub(v.multiplyScalar(tc)).length() < r + h
    }
    const body = (p) => {
      const g = (n) => wp(p, n), head = g('head'), top = head.clone(); top.y += .36
      const parts = [[g('hips'), g('neck'), .5], [head, top, .45]]
      for (const s of ['L', 'R']) parts.push([g(`thigh_${s}`), g(`shin_${s}`), .3], [g(`shin_${s}`), g(`foot_${s}`), .22], [g(`upperarm_${s}`), g(`forearm_${s}`), .2], [g(`forearm_${s}`), g(`hand_${s}`), .18])
      return parts
    }
    const stick = (p) => {
      const heel = wp(p, 'stick'), axis = V().setFromMatrixColumn(p.rig.bones.stick.matrixWorld, 1).setLength(p.rig.dims.stickLen)
      const bl = p.rig.bladeWorld?.()
      const segs = [[heel, axis.add(heel), .05]]
      if (bl) segs.push([heel, bl.clone().lerp(heel, -1), .06])
      return segs
    }
    while (R.goalSeq && R.goalSeq.t < to) {
      step(); step()
      const t = R.goalSeq?.t
      if (t === undefined) break
      if (R.gather) { for (const id of R.gather.slots.keys()) group.add(id); ending = R.gather.ending ?? ending }
      const s = S(); if (!s) continue
      const sc = wp(s, 'chest')
      const mates = poses().filter((p) => p.team === team && p !== s)
      { const r = s.rig.root.position, l = last.__s; if (l && t > 0.4) { const st = Math.hypot(r.x - l.x, r.z - l.z) * 30; if (st > scorerTop[0]) scorerTop = [st, +t.toFixed(2)] }; last.__s = { x: r.x, z: r.z } }
      for (const p of mates) {
        const c = wp(p, 'chest'), d = Math.hypot(c.x - sc.x, c.z - sc.z), id = p.playerId
        const a = (arrive[id] ??= { first: null, min: 99, top: 0, jump: 0, startD: d, slot: null })
        if (R.gather?.slots.has(id)) a.slot = R.gather.slots.get(id)
        a.min = Math.min(a.min, d)
        if (a.first === null && d < 3.6) a.first = +t.toFixed(2)
        const r = p.rig.root.position, l = last[id]
        if (l && t > 0.4 && t < 7) { const st = Math.hypot(r.x - l.x, r.z - l.z) * 30; if (st > a.top) { a.top = st; a.topT = +t.toFixed(2) }; if (st > 36) (a.fast ??= []).push([+t.toFixed(2), +st.toFixed(0)]); if (l.st !== undefined) a.jump = Math.max(a.jump, Math.abs(st - l.st) * 30) }
        last[id] = { x: r.x, z: r.z, st: l ? Math.hypot(r.x - l.x, r.z - l.z) * 30 : undefined }
      }
      // sticks through team-mates
      if (t > 1.1 && t < 7.4) {
        const side = [s, ...mates]
        let hit = 0
        for (const a of side) for (const q of side) {
          if (a === q) continue
          const ca = wp(a, 'chest'), cq = wp(q, 'chest')
          if (Math.hypot(ca.x - cq.x, ca.z - cq.z) > 9) continue
          const bq = body(q)
          if (stick(a).some(([p1, p2, r]) => bq.some(([s1, s2, h]) => segHit(p1, p2, r, s1, s2, h)))) { hit++; const k = a.playerId === scorer ? 'scorer' : 'mate'; stickPairs[k] = (stickPairs[k] ?? 0) + 1; stickLog.push([+t.toFixed(2), a.playerId === scorer ? 'S' : (R.gather?.slots.get(a.playerId) ?? arrive[a.playerId]?.slot ?? 'x'), q.playerId === scorer ? 'S' : (R.gather?.slots.get(q.playerId) ?? arrive[q.playerId]?.slot ?? 'x'), JSON.stringify(R.gather?.stickYaw.get(a.playerId) ?? null)]) }
        }
        sticks += hit; if (hit) stickFrames++
      }
      // the group in the broadcast picture
      const cam = R.camera
      cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
      let inside = 0, members = 0, worst = 0
      for (const id of group) {
        const p = poses().find((q) => q.playerId === id); if (!p) continue
        members++
        let ok = true
        for (const n of ['head', 'foot_L', 'foot_R', 'hand_L', 'hand_R', 'hips']) {
          const v = wp(p, n); if (n === 'head') v.y += .35
          v.project(cam)
          const o = Math.max(Math.abs(v.x), Math.abs(v.y), v.z > 1 ? 9 : 0)
          worst = Math.max(worst, o)
          if (o > 1) ok = false
        }
        if (ok) inside++
      }
      frames.push({ t: +t.toFixed(3), members, inside, worst: +worst.toFixed(2), shot: R.goalSeq?.phase })
      const due = shots.find((x) => !imgs[x] && t >= x)
      if (due !== undefined) { R.renderNormally(1 / 30); imgs[due] = R.renderer.domElement.toDataURL('image/jpeg', .85) }
    }
    return { scorer, scorerTop, stickLog, ending, group: [...group], arrive, frames, sticks, stickFrames, stickPairs, imgs }
  }, { gt, reaction: job.reaction, to, shots, endingSet: flag('ending', '') })
  if (!res) { console.log('no goal', job); continue }
  for (const [k, url] of Object.entries(res.imgs)) writeFileSync(join(out, `r${run}-${job.reaction}-t${k}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
  delete res.imgs
  const cel = res.frames.filter((f) => f.t >= Number(flag('from', 5.36)))
  const full = cel.filter((f) => f.inside === f.members).length
  const lost = cel.filter((f) => f.inside < f.members)
  const mates = Object.values(res.arrive)
  const summary = {
    run, seed: job.seed, goal: job.g, reaction: job.reaction, ending: res.ending, group: res.group.length,
    framed: +(full / Math.max(1, cel.length)).toFixed(3), firstLost: lost[0]?.t ?? null, worstNdc: Math.max(...cel.map((f) => f.worst)),
    arrived: mates.filter((a) => a.first !== null).length, mates: mates.length,
    arrivals: mates.map((a) => a.first).sort((x, y) => (x ?? 99) - (y ?? 99)), lateBy46: mates.filter((a) => a.slot !== null && (a.first === null || a.first > 4.6)).length,
    slotted: mates.filter((a) => a.slot !== null).length,
    topSpeed: +Math.max(...mates.map((a) => a.top)).toFixed(1), fastFrames: mates.reduce((n, a) => n + (a.fast?.length ?? 0), 0), topAccel: +Math.max(...mates.map((a) => a.jump)).toFixed(0),
    scorerTop: res.scorerTop.map((x) => +x.toFixed(2)), sticks: res.sticks, stickFrames: res.stickFrames, stickPairs: res.stickPairs,
  }
  console.log(JSON.stringify(summary))
  results.push({ summary, detail: res })
  writeFileSync(join(out, 'meter.json'), JSON.stringify(results, null, 1))
}
const sum = results.map((r) => r.summary)
const tot = {
  athletes: Object.values(pages)[0]?.athletes,
  framedMean: +(sum.reduce((a, s) => a + s.framed, 0) / sum.length).toFixed(3), fullyFramedRuns: sum.filter((s) => s.framed === 1).length,
  slotted: sum.reduce((a, s) => a + s.slotted, 0), arrivedSlotted: sum.reduce((a, s) => a + s.slotted - s.lateBy46, 0),
  mates: sum.reduce((a, s) => a + s.mates, 0), arrivedAny: sum.reduce((a, s) => a + s.arrived, 0),
  topSpeed: Math.max(...sum.map((s) => s.topSpeed)), fastFrames: sum.reduce((a, s) => a + s.fastFrames, 0), topAccel: Math.max(...sum.map((s) => s.topAccel)),
  sticks: sum.reduce((a, s) => a + s.sticks, 0), stickFrames: sum.reduce((a, s) => a + s.stickFrames, 0),
  endings: [...new Set(sum.map((s) => s.ending))],
}
console.log('TOTAL', JSON.stringify(tot))
writeFileSync(join(out, 'summary.json'), JSON.stringify({ tot, runs: sum }, null, 1))
await b.close()
