import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, RIDE } from './athlete'
import { ARM_ROOM, bodyOf, shaftDepth } from './armRoom'
import { PASS_MOVES, PASS_SPOT, passPose, passSpan, type PassMove } from './passMoves'
import { atOwnLean, keyRig, OWN_HOLD } from './swingRig'

const v = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z)
/** A left shot in his carry: the blade on the ice (or `up` over it) ahead on his stick's side, both gloves on the shaft. `low`: how far he leans from the hips as he skates (rad). */
const carrying = (up: number, low = 0): { r: AthleteRig; rest: () => void } => {
  const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()), B = r.bones
  if (low) {
    const q = new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), low)
    B.hips.quaternion.premultiply(q)
    for (const h of ['L', 'R'] as const) B[`thigh_${h}`].quaternion.premultiply(q.clone().invert())
    B.hips.position.y -= 0.35
  }
  r.root.updateMatrixWorld(true)
  const on = low * 1.6, heel = v(1.7, RIDE.iceFt + up, 2.6 + on), knob = v(-0.55, 3.3, 1.1 + on), dir = knob.clone().sub(heel).normalize()
  heel.copy(knob).addScaledVector(dir, -(r.dims.stickLen - RIDE.knobFt))
  // (the palm on its place, not the wrist)
  for (const [h, at] of [['R', knob], ['L', heel.clone().addScaledVector(dir, r.dims.stickLen - 1.6)]] as const) {
    const wrist = at.clone()
    for (let i = 0; i < 12; i++) { r.reachHand(h, wrist.clone()); r.root.updateMatrixWorld(true); wrist.add(at).sub(B[`hand_${h}`].localToWorld(r.palm(h))) }
  }
  B.stick.position.copy(heel)
  B.stick_blade.position.copy(heel)
  B.stick.quaternion.copy(r.stickFrame(dir, v(0.4, 0.6, 0.9).normalize()))
  const was = new Map(Object.values(B).map((b) => [b, { p: b.position.clone(), q: b.quaternion.clone() }]))
  const rest = (): void => { for (const [b, w] of was) { b.position.copy(w.p); b.quaternion.copy(w.q) } r.root.updateMatrixWorld(true) }
  rest()
  return { r, rest }
}
/** The whole hold turned about his own middle: another carry, from one picture to the next. */
const swingRound = (r: AthleteRig): void => {
  const B = r.bones, q = new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), 1.1), top = B.hand_R.localToWorld(r.palm('R'))
  B.stick.position.sub(top).applyQuaternion(q).add(top)
  B.stick.quaternion.premultiply(q)
  B.stick_blade.position.copy(B.stick.position)
  r.root.updateMatrixWorld(true)
}
let clock = 0
/** The most the blade and the butt end go in one picture of a pass, from the hold he has to the hold he has again (ft). */
const most = (move: PassMove, aim: number, up = 0, lets = false): { blade: number; butt: number; at: number } => {
  const { r, rest } = carrying(up), [t0, t1] = passSpan(move), out = { blade: 0, butt: 0, at: 0 }
  const spot = { x: PASS_SPOT.x, z: PASS_SPOT.z }
  const now = (): [THREE.Vector3, THREE.Vector3] => [r.bladeWorld()!.clone(), v(0, r.dims.stickLen, 0).applyQuaternion(r.bones.stick.quaternion).add(r.bones.stick.position)]
  let last = now()
  clock += 10
  for (let u = t0; u < t1 + 1 / 60; u += 1 / 60) {
    rest()
    // (`lets`: the puck leaves him, and the hold underneath is suddenly another one, the blade five feet round him)
    if (lets && u >= 0) swingRound(r)
    const p = passPose(move, u, aim, spot), n = passPose(move, u + ARM_ROOM.leadS, aim, spot)
    clock += 1 / 60
    if (p) keyRig(r, p, p.w, { ...p.blade, wide: 0.3 }, 1, true, { now: clock, dt: 1 / 60, of: 'pass', next: n ? { p: n, w: n.w, blade: { ...n.blade, wide: 0.3 } } : undefined })
    const x = now(), a = x[0].distanceTo(last[0]), b = x[1].distanceTo(last[1])
    if (a > out.blade) { out.blade = a; out.at = u }
    out.butt = Math.max(out.butt, b)
    last = x
  }
  return out
}

describe('the stick through a pass', () => {
  const aims = [-2.4, -1.6, -0.8, 0, 0.5, 1, 1.6, 2.2]
  it('never comes out somewhere else in one picture, whatever pass he makes and wherever it goes', () => {
    for (const move of Object.keys(PASS_MOVES) as PassMove[]) for (const aim of aims) {
      const m = most(move, aim)
      expect(m.blade, `${move} ${aim} at ${m.at.toFixed(2)}`).toBeLessThan(0.7)
      expect(m.butt, `${move} ${aim}`).toBeLessThan(0.9)
    }
  })
  it('nor as the puck leaves him and the hold under the pass is another one all at once', () => {
    for (const move of ['sweep', 'snap', 'backhand'] as const) for (const aim of [-0.8, 0.5, 1.6]) expect(most(move, aim, 0, true).blade, `${move} ${aim}`).toBeLessThan(0.7)
  })
  it('and he lets go of it slowly: the hold it goes back to may be feet away', () => {
    for (const move of Object.keys(PASS_MOVES) as PassMove[]) {
      const w = (u: number): number => passPose(move, u, 0.5, PASS_SPOT)?.w ?? 0
      let most = 0
      for (let u = 0; u < passSpan(move)[1]; u += 1 / 60) most = Math.max(most, w(u) - w(u + 1 / 60))
      expect(most, move).toBeLessThan(0.085)
      // (not before he has followed through)
      expect(w(0.12), move).toBeGreaterThan(0.98)
    }
  })
  it('nor when his blade is off the ice as he begins or ends', () => {
    for (const move of ['sweep', 'backhand', 'saucer'] as const) for (const up of [0.9, 1.1, 1.6]) expect(most(move, 0.8, up).blade, `${move} from ${up} ft up`).toBeLessThan(0.7)
  })
  it('nor does it go through him, nor his top hand get thrown back past him, as he follows through with his shoulders ahead of his skates', () => {
    for (const move of Object.keys(PASS_MOVES) as PassMove[]) for (const aim of [-0.8, 0, 0.5, 1, 1.3, 1.6]) for (const spot of [{ x: 0.3, z: 3 }, { x: 1.2, z: 3 }, { x: 2.9, z: 1.8 }]) {
      const { r, rest } = carrying(0, 0.7), [t0, t1] = passSpan(move)
      let was: THREE.Vector3 | null = null
      clock += 10
      for (let u = t0; u < t1; u += 1 / 60) {
        rest()
        const p = passPose(move, u, aim, spot), n = passPose(move, u + ARM_ROOM.leadS, aim, spot)
        clock += 1 / 60
        if (p) keyRig(r, p, p.w, { ...p.blade, wide: 0.3 }, 1, true, { now: clock, dt: 1 / 60, of: 'pass', next: n ? { p: n, w: n.w, blade: { ...n.blade, wide: 0.3 } } : undefined })
        if (u < 0.1) continue
        const b = bodyOf(r), at = (o: THREE.Object3D, y = 0): THREE.Vector3 => r.root.worldToLocal(o.localToWorld(v(0, y, 0))).applyMatrix4(b.chest)
        // (the ovals the trunk is counted with: half its width and depth, a limb's thickness on it, an inch and a half of cloth off it)
        const least = (a: THREE.Vector3, c: THREE.Vector3, x: number, z: number): number => { let m = 9; for (let k = 0; k <= 40; k++) { const q = a.clone().lerp(c, k / 40); if (q.y > b.lo && q.y < b.hi) m = Math.min(m, Math.hypot(q.x / x, q.z / z)) } return m }
        const where = `${move} ${aim} from ${spot.x} at ${u.toFixed(2)}`
        const hand = r.bones.hand_R.getWorldPosition(v())
        if (was) expect(hand.distanceTo(was), `top hand in one picture, ${where}`).toBeLessThan(0.7)
        was = hand
        expect(least(at(r.bones.stick), at(r.bones.stick, r.dims.stickLen), 0.53, 0.33), `shaft, ${where}`).toBeGreaterThan(1)
        expect(least(at(r.bones.forearm_R), at(r.bones.hand_R), 0.64, 0.44), `top arm, ${where}`).toBeGreaterThan(1)
      }
    }
  }, 60000)
  it('and a shaft is found in him wherever along it he is', () => {
    const { r } = carrying(0), b = bodyOf(r), at = (x: number, y: number, z: number): THREE.Vector3 => v(x, y, z).applyMatrix4(b.chest.clone().invert())
    const mid = (b.lo + b.hi) / 2
    for (const k of [0.1, 0.33, 0.5, 0.71, 0.97]) expect(shaftDepth(b, at(0.1, mid, -5 * k), at(0.1, mid, 5 * (1 - k)), 0.05), `${k}`).toBeGreaterThan(0.4)
    expect(shaftDepth(b, at(1.2, mid, -2), at(1.2, mid, 3), 0.05)).toBe(0)
    expect(shaftDepth(b, at(0, b.hi + 0.1, -2), at(0, b.hi + 0.1, 3), 0.05)).toBe(0)
  })
})

describe('his low hand in a pass', () => {
  /** How far the low palm is off the shaft, and has slid along it, with a pass at weight `w` laid over a hold turned `yaw` round his top hand. */
  const low = (yaw: number, w: number): { off: number; slid: number; had: number } => {
    const { r } = carrying(0, 0.7), B = r.bones
    r.gripPalm.L = v(-0.02, -0.33, 0.07)
    r.gripAxis.L = v(1, 0, 0)
    B.chest.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), yaw))
    r.root.updateMatrixWorld(true)
    const on = (): { off: number; t: number } => { const a = B.stick.position, d = v(0, 1, 0).applyQuaternion(B.stick.quaternion), q = B.hand_L.localToWorld(r.gripPalm.L.clone()).sub(a), t = q.dot(d); return { t, off: q.addScaledVector(d, -t).length() } }
    // (the heel on the ice, the knob in front of him, each wrist as its forearm has it and the palm brought onto the shaft)
    const L = r.dims.stickLen - RIDE.knobFt, knob = v(-0.45, 3.2, 2.5), flat = Math.sqrt(L * L - (3.2 - RIDE.iceFt) ** 2)
    const heel = v(knob.x + 0.75 * flat, RIDE.iceFt, knob.z + 0.66 * flat), d = knob.clone().sub(heel).normalize()
    heel.copy(knob).addScaledVector(d, -L)
    B.stick.position.copy(heel)
    B.stick_blade.position.copy(heel)
    B.stick.quaternion.copy(r.stickFrame(d, v(0.4, 0.6, 0.9).normalize()))
    for (const [h, at] of [['R', knob], ['L', heel.clone().addScaledVector(d, L - 1.2)]] as const) {
      const wrist = at.clone()
      for (let n = 0; n < 20; n++) { r.reachHand(h, wrist.clone()); r.root.updateMatrixWorld(true); wrist.add(at).sub(B[`hand_${h}`].localToWorld(r.gripPalm[h].clone())) }
    }
    const was = on(), p = passPose('sweep', 0, 0.4, { x: PASS_SPOT.x, z: PASS_SPOT.z })!
    keyRig(r, p, w, { ...p.blade, wide: 0.3 }, 1, true, { now: (clock += 10), dt: 1 / 60, of: 'pass', next: undefined })
    r.root.updateMatrixWorld(true)
    const now = on()
    return { off: now.off, slid: Math.abs(now.t - was.t), had: was.off }
  }
  it('starts from the hold he has and ends in it: no weight of a pass, no change', () => {
    let held = 0
    for (let yaw = -1.6; yaw <= -0.55; yaw += 0.1) {
      const x = low(yaw, 0.002)
      if (x.had > 0.02) continue
      held++
      expect(x.off, `off the shaft, chest turned ${yaw.toFixed(2)}`).toBeLessThan(0.03)
      expect(x.slid, `slid along it, chest turned ${yaw.toFixed(2)}`).toBeLessThan(0.15)
    }
    expect(held).toBeGreaterThan(6)
    OWN_HOLD.on = false
    let worst = 0
    for (let yaw = -1.6; yaw <= -0.55; yaw += 0.1) { const x = low(yaw, 0.002); worst = Math.max(worst, x.off) }
    OWN_HOLD.on = true
    expect(worst).toBeGreaterThan(0.3)
  })
})

describe('his back in a pass', () => {
  it('a man bent over stays bent over: a pass turns his shoulders, it does not stand him up', () => {
    const bend = (r: AthleteRig): number => Math.acos(v(0, 1, 0).applyQuaternion(r.bones.chest.getWorldQuaternion(new THREE.Quaternion())).y)
    for (const move of Object.keys(PASS_MOVES) as PassMove[]) {
      const [t0, t1] = passSpan(move)
      let up = 0
      for (let u = t0; u < t1; u += 0.05) {
        const { r } = carrying(0, 1), own = bend(r), p = passPose(move, u, 0.4, { x: PASS_SPOT.x, z: PASS_SPOT.z })
        if (!p) continue
        keyRig(r, atOwnLean(r, p, 0.8), p.w, { ...p.blade, wide: 0.3 }, 1, true, { now: (clock += 10), dt: 1 / 60, of: 'pass', next: undefined })
        up = Math.max(up, own - bend(r))
      }
      expect(up, move).toBeLessThan(0.2)
    }
  })
})
