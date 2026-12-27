// Is the DRAWN man in a shape a body can be in? Every skater, every frame, through whole stretches of ordinary play (no chosen
// moments), against the ranges of a person; how fast each joint turns; and after which layer of the frame each fault first shows.
//   node scripts/dev/render3d-harness/body-truth.mjs <port> [--seed=3] [--from=60] [--secs=1200] [--pace=60|30|choppy] [--q=quality=3] [--body=1] [--off=lastWord,blend,...] [--out=x.json]
//   Draws nothing (no render slot). Run it from the folder the port serves. --off switches layers off, one run each. (docs/handoff/arms.md "Body truth")
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { LEG_FAST, LEG_LIM, LEG_TURN, readLegs } from './leg-truth.mjs'
const f = (k, d) => { const x = process.argv.slice(3).find((a) => a.startsWith(`--${k}=`)); return x ? x.slice(k.length + 3) : d }
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 320, height: 200 } })
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await p.addInitScript(() => { window.WebSocket = class extends EventTarget { close() {} send() {} } })
await p.goto(`http://localhost:${process.argv[2]}/?hud=0&arena=0&w=320&h=200&seed=${f('seed', 3)}&engine=agent&model=owner&t=0.0002${f('body') ? `&body=${f('body')}` : ''}${f('q') ? `&${f('q')}` : ''}`, { timeout: 180000 })
await p.waitForFunction(() => '__r3d' in window && window.__duration > 0, null, { timeout: 600000 })
await p.evaluate(({ from, off, legs, pace }) => {
  const readLegs = new Function(`return (${legs.read})`)()
  const R = window.__r3d; R.renderer.setAnimationLoop(null); R.composer.render = () => {}; R.adaptQuality = () => {}
  const V = R.camera.position.constructor, Q = R.camera.quaternion.constructor, DEG = 180 / Math.PI
  const none = () => {}
  // ── layers that can be switched off ──
  const OFF = {
    lastWord: () => { R.lastWord.step = none }, restore: () => { R.core.restore = none }, idle: () => { R.idleLife = none },
    ground: () => { R.groundStick = none }, boards: () => { R.stickOffBoards = none }, swing: () => { R.swingFor = () => null },
    pass: () => { R.passFor = () => null }, shield: () => { R.shieldFor = () => null }, habit: () => { R.habitFor = () => null },
    core: () => { R.skatingCore = false }, feint: () => { R.strokeMove = false }, ice: () => { R.iceUnder = none; R.skatesDown = none },
    blend: () => { const was = R.inertialize; R.inertialize = function (pose, dt) { const l = pose.liveBlend; if (l) l.step = none; return was.call(this, pose, dt) } },
    fit: () => { for (const q of [...R.homePoses, ...R.awayPoses]) q.rig.fitHeldStick = none },
  }
  for (const o of off) { if (!OFF[o]) throw new Error('no layer ' + o); OFF[o]() }

  // ── the ranges: [comfortable, the end of it] degrees (a trained adult in gear; a bit wide on purpose) ──
  const LIM = {
    elbowFold: [130, 145], elbowOver: [2, 8], elbowSide: [10, 20], elbowOut: [75, 110], armUp: [85, 120], armBack: [35, 55], armAcross: [35, 55],
    armTwistIn: [75, 95], armTwistOut: [50, 80], wristBend: [45, 65], wristSide: [22, 32], foreTwist: [65, 85],
    lowBackBend: [40, 55], lowBackArch: [12, 22], lowBackSide: [20, 30], lowBackTurn: [12, 22], chestBend: [25, 38], chestArch: [10, 20], chestSide: [15, 24], chestTurn: [25, 38],
    trunkBend: [60, 80], trunkSide: [30, 42], trunkTurn: [38, 52], neckBend: [35, 50], neckArch: [40, 58], neckSide: [25, 38], neckTurn: [60, 80],
  }
  /** Degrees a second: ordinary play / nobody at all. */
  const FAST = { spine: [220, 450], chest: [220, 450], trunk: [300, 600], upperarm: [600, 1300], elbow: [700, 1700], hand: [700, 1500], neck: [350, 700] }
  Object.assign(LIM, legs.lim); Object.assign(FAST, legs.fast)
  const q0 = new Q(), q1 = new Q(), q2 = new Q(), q3 = new Q(), v0 = new V(), v1 = new V(), v2 = new V(), Y = new V(0, 1, 0)
  const wq = (o, t) => o.getWorldQuaternion(t), rel = (a, b, t) => wq(a, q0) && t.copy(q0.invert()).multiply(wq(b, q1))
  /** Forward, turn, side of a turn whose y runs up the back (YXZ). */
  const split = (q) => { const { x, y, z, w } = q, sx = 2 * (w * x - y * z)
    return [Math.asin(Math.max(-1, Math.min(1, sx))) * DEG, Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) * DEG, Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) * DEG] }
  const twistY = (q) => { let a = 2 * Math.atan2(q.y, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a * DEG }
  const two = (out, name, a) => { out[name[0]] = Math.max(0, a); out[name[1]] = Math.max(0, -a) }
  function read(rig) {
    const B = rig.bones, o = {}
    const back = (a, b, n) => { const [x, y, z] = split(rel(a, b, q2)); two(o, [n + 'Bend', n + 'Arch'], x); o[n + 'Turn'] = Math.abs(y); o[n + 'Side'] = Math.abs(z) }
    back(B.hips, B.spine, 'lowBack'); back(B.spine, B.chest, 'chest'); back(B.hips, B.chest, 'trunk'); back(B.chest, B.head, 'neck')
    const chestInv = wq(B.chest, new Q()).invert()
    for (const h of ['L', 'R']) {
      const s = h === 'L' ? 1 : -1, U = B[`upperarm_${h}`], F = B[`forearm_${h}`], H = B[`hand_${h}`]
      const S = v0.setFromMatrixPosition(U.matrixWorld).clone(), E = v1.setFromMatrixPosition(F.matrixWorld).clone(), W = v2.setFromMatrixPosition(H.matrixWorld).clone()
      const u = E.clone().sub(S).normalize(), w = W.clone().sub(E).normalize(), a = {}
      const cu = u.clone().applyQuaternion(chestInv), fore = Math.acos(Math.max(-1, Math.min(1, u.dot(w)))) * DEG
      // which way the elbow bends in its own upper arm: an elbow is a hinge, the forearm comes up in front
      const lw = w.clone().applyQuaternion(wq(U, q0).invert())
      a.elbowFold = fore
      a.elbowOver = lw.z < 0 ? Math.min(fore, Math.asin(Math.min(1, -lw.z)) * DEG) : 0
      a.elbowSide = Math.asin(Math.min(1, Math.abs(lw.x))) * DEG
      // where the upper arm is from the chest
      a.armUp = Math.acos(Math.max(-1, Math.min(1, -cu.y))) * DEG
      const level = Math.hypot(cu.x, cu.z)
      a.armBack = cu.z < 0 ? Math.asin(Math.min(1, -cu.z)) * DEG : 0
      a.armAcross = cu.x * s < 0 ? Math.asin(Math.min(1, -cu.x * s)) * DEG : 0
      // the humerus about its own line, from the way it hangs, the shortest swing taken out
      const local = chestInv.clone().multiply(wq(U, q0)), sw = new Q().setFromUnitVectors(new V(0, -1, 0), cu), tw = twistY(sw.invert().multiply(local)) * s
      const sure = level > 0.98 && cu.y > 0 ? 0 : 1
      a.armTwistIn = Math.max(0, -tw) * sure; a.armTwistOut = Math.max(0, tw) * sure
      // the elbow about the line from shoulder to wrist, from where an elbow hangs (out, down and a little back)
      const ax = W.clone().sub(S), reach = ax.length(); ax.normalize().applyQuaternion(chestInv)
      const hang = new V(0.55 * s, -0.8, -0.25).normalize(), e = cu.clone(); const sureE = hang.addScaledVector(ax, -hang.dot(ax)).length()
      e.addScaledVector(ax, -e.dot(ax))
      a.elbowOut = fore > 20 && sureE > 0.35 && e.length() > 0.05 ? hang.angleTo(e) * DEG : 0
      // the glove on the forearm
      const hq = rel(F, H, q3), t = twistY(hq); a.foreTwist = Math.abs(t)
      const swing = hq.clone().multiply(new Q().setFromAxisAngle(Y, -t / DEG)), d = new V(0, -1, 0).applyQuaternion(swing)
      a.wristBend = Math.abs(Math.atan2(d.x, -d.y)) * DEG; a.wristSide = Math.abs(Math.atan2(d.z, -d.y)) * DEG
      for (const k in a) o[`${k}_${h}`] = a[k]
      o[`reach_${h}`] = reach / (rig.dims.upperArm + rig.dims.forearm)
    }
    return readLegs(rig, o, V, Q)
  }
  const TURN = { spine: ['hips', 'spine'], chest: ['spine', 'chest'], trunk: ['hips', 'chest'], neck: ['chest', 'head'], upperarm_L: ['chest', 'upperarm_L'], upperarm_R: ['chest', 'upperarm_R'], elbow_L: ['upperarm_L', 'forearm_L'], elbow_R: ['upperarm_R', 'forearm_R'], hand_L: ['forearm_L', 'hand_L'], hand_R: ['forearm_R', 'hand_R'] }
  Object.assign(TURN, legs.turn)
  const bone = (rig, n) => (n === 'root' ? rig.root : rig.bones[n])
  const base = (k) => k.replace(/_[LR]$/, '')
  // ── what he is doing ──
  const doing = (q) => {
    const id = q.playerId, clips = (q.layer?.playing ?? []).join('+')
    if (q.mode !== 'play') return q.mode
    if (R.hitPhys?.isActive(q.rig)) return 'hit'
    if (R.fightSolver?.owns(q.rig)) return 'fight'
    if (R.goalSeq) return 'goal'
    if (q.netTie) return 'tie-up'
    if ((q.swingW ?? 0) > 0.05) return 'shot / getting up'
    if (R.lastCarrier === id) return 'carrier'
    if (q.gripW?.faceoff > 0.2) return 'faceoff'
    if (/pass|poke|receive|reach|shot|check|block|lift/.test(clips)) return 'action clip'
    return Math.hypot(q.vx, q.vz) < 3 ? 'standing' : 'skating'
  }
  // ── the layers, in the order the frame has them: the pose is read after each ──
  const STAGES = [], order = (s) => { let i = STAGES.indexOf(s); if (i < 0) i = STAGES.push(s) - 1; return i }
  let take = false, seen = new Map()
  const note = (rig, stage) => { if (!take || rig.goalie || !rig.root.visible) return; rig.root.updateMatrixWorld(true); let l = seen.get(rig); if (!l) seen.set(rig, (l = [])); l.push([order(stage), read(rig)]) }
  const wrap = (obj, name, stage, rigOf) => { const was = obj[name]; if (typeof was !== 'function') return; obj[name] = function (...a) { const r = was.apply(this, a); const g = rigOf(a, this); if (g) note(g, stage); return r } }
  const men = [...R.homePoses, ...R.awayPoses]
  for (const q of men) if (!q.rig.goalie) {
    wrap(q.rig, 'settleTorso', '1 body, clips, brace', (a, r) => r)
    wrap(q.rig, 'gripArm', '2 hold solve', (a, r) => (a[2] === 'R' ? r : null))
    wrap(q.rig, 'rideGrips', '3 ride the clip hold', (a, r) => r)
    wrap(q.rig, 'apply', '4 end of apply', (a, r) => r)
  }
  wrap(R.core, 'pose', '1b skating core', (a) => a[0])
  if (R.hitPhys) wrap(R.hitPhys, 'afterApply', '5 hit', (a) => a[0])
  wrap(R, 'inertialize', '6 blends, body put back, stick fitted', (a) => a[0].rig)
  { const was = R.lastWordFor.set.bind(R.lastWordFor); R.lastWordFor.set = (k, v) => { note(k.rig, '7 shot, pass, take, idle keys'); return was(k, v) } }
  wrap(R, 'groundStick', '8 stick to the ice', (a) => a[0].rig); wrap(R, 'stickOffBoards', '9 stick off the boards', (a) => a[0].rig)
  wrap(R, 'iceUnder', '9b skates to the ice', (a) => a[0].rig)
  wrap(R.lastWord, 'step', '9c last word', (a) => a[0])

  const add = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n }
  const S = { men: 0, over: {}, end: {}, by: {}, menBy: {}, first: {}, firstEnd: {}, fast: {}, fastEnd: {}, anyC: 0, anyE: 0, worst: {}, reach: {}, staged: 0, hist: {} }
  const last = new Map()
  // (choppy: uneven frame times, 16 to 90 ms, as stick-snap.mjs has them)
  let turn = 0
  const gapMs = () => { if (pace !== 'choppy') return 1000 / Number(pace); const h = Math.abs(Math.sin(++turn * 12.9898) * 43758.5453) % 1, g = Math.abs(Math.sin(turn * 78.233) * 12543.123) % 1; return h < 0.08 ? 60 + 30 * g : h < 0.3 ? 16.7 : 25 + 15 * g }
  let now = 1e6; const step = () => { now += gapMs(); R.animLoop(now) }
  performance.now = () => now
  R.seekFraction(from / window.__duration); R.setSpeed(1); R.play(); for (let i = 0; i < 60; i++) step()
  let n = 0
  window.__run = (secs) => {
    const to = R.clockPos + secs
    for (; R.clockPos < to; n++) {
      take = n % 6 === 0; if (take) seen = new Map()
      const t0 = R.clockPos; step(); const dt = R.clockPos - t0
      if (dt <= 0) { last.clear(); if (R.clockPos >= window.__duration - 0.1) break; continue }
      if (dt > 0.12 || R.replayCam) { last.clear(); continue }
      for (const q of men) {
        if (q.rig.goalie || !q.rig.root.visible || !q.rig.visible || !q.playerId) { last.delete(q); continue }
        q.rig.root.updateMatrixWorld(true)
        const o = read(q.rig), what = doing(q); let c = false, e = false
        S.men++; add(S.menBy, what)
        for (const k in o) { const L = LIM[base(k)]; if (!L) continue
          const bin = Math.min(35, Math.floor(o[k] / 5)); (S.hist[base(k)] ??= Array(36).fill(0))[bin]++
          if (o[k] <= L[0]) continue
          c = true; add(S.over, base(k)); add((S.by[base(k)] ??= {}), what)
          if (o[k] > L[1]) { e = true; add(S.end, base(k)); const w = (S.worst[base(k)] ??= []), past = o[k] - L[1]
            const same = w.find((x) => x.id === q.playerId && Math.abs(x.t - R.clockPos) < 3)
            if (same) { if (past > same.past) Object.assign(same, { past: +past.toFixed(1), at: +o[k].toFixed(0), t: +R.clockPos.toFixed(2), what }) } else w.push({ past: +past.toFixed(1), at: +o[k].toFixed(0), t: +R.clockPos.toFixed(2), id: q.playerId, what, clips: (q.layer?.playing ?? []).join('+') })
            if (w.length > 80) { w.sort((a, b) => b.past - a.past); w.length = 40 } } }
        if (c) S.anyC++; if (e) S.anyE++
        const now1 = {}, was = last.get(q)
        for (const k in TURN) { now1[k] = rel(bone(q.rig, TURN[k][0]), bone(q.rig, TURN[k][1]), new Q()).clone(); if (was && was.id === q.playerId) { const v = (was.q[k].angleTo(now1[k]) * DEG) / dt, L = FAST[base(k)]; if (v > L[0]) add(S.fast, base(k)); if (v > L[1]) add(S.fastEnd, base(k)) } }
        last.set(q, { id: q.playerId, q: now1 })
        // which layer brought it: the last one after which it was still in range, and the next one
        const l = take ? seen.get(q.rig) : null
        if (l?.length) { S.staged++
          for (const k in o) { const L = LIM[base(k)]; if (!L || o[k] <= L[0]) continue
            let i = l.length - 1; while (i >= 0 && l[i][1][k] > L[0]) i--
            const who = i === l.length - 1 ? 'after the last word' : STAGES[l[i + 1][0]]
            add((S.first[base(k)] ??= {}), who); if (o[k] > L[1]) add((S.firstEnd[base(k)] ??= {}), who) } }
      }
    }
    return R.clockPos
  }
  window.__sum = () => ({ ...S, LIM, FAST })
}, { from: Number(f('from', 60)), off: f('off', '').split(',').filter(Boolean), pace: f('pace', '60'), legs: { read: readLegs.toString(), lim: LEG_LIM, fast: LEG_FAST, turn: LEG_TURN } })
const secs = Number(f('secs', 1200)); let at = 0
for (let s = 0; s < secs; s += 20) { const t = await p.evaluate(() => window.__run(20)); if (t === at) break; at = t; if (s % 200 === 180) console.error(`clock ${t.toFixed(0)}`) }
const S = await p.evaluate(() => window.__sum()); await b.close()
const pc = (x) => ((100 * (x ?? 0)) / S.men).toFixed(2).padStart(6), top = (o, n = 3) => { const all = Object.values(o ?? {}).reduce((a, x) => a + x, 0) || 1; return Object.entries(o ?? {}).sort((a, c) => c[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${((100 * v) / all).toFixed(0)}%`).join(', ') }
console.log(`seed ${f('seed', 3)}  clock ${f('from', 60)}+${secs}s  pace ${f('pace', '60')}  off: ${f('off', 'nothing')}  man-frames ${S.men}`)
console.log(`in a shape past comfortable: ${pc(S.anyC)}%   past the end of the range: ${pc(S.anyE)}%   (% of man-frames; an arm's row counts both arms)`)
console.log('joint          range     over%   past%   worst   brought by (past comfortable) | while')
for (const k of Object.keys(S.LIM).sort((a, c) => (S.end[c] ?? 0) - (S.end[a] ?? 0) || (S.over[c] ?? 0) - (S.over[a] ?? 0))) {
  const w = (S.worst[k] ?? []).sort((a, c) => c.past - a.past)[0]
  console.log(`${k.padEnd(13)} ${S.LIM[k].join('/').padEnd(8)} ${pc(S.over[k])}  ${pc(S.end[k])}   ${String(w?.at ?? '').padEnd(4)}   ${top(S.first[k])} | ${top(S.by[k])}`)
}
console.log('turning too fast (deg/s)  over% / past%: ' + Object.keys(S.FAST).map((k) => `${k} ${S.FAST[k].join('/')}: ${pc(S.fast[k]).trim()} / ${pc(S.fastEnd[k]).trim()}`).join('   '))
if (f('out')) writeFileSync(f('out'), JSON.stringify(S))
