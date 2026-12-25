import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, RIDE } from './athlete'
import { ARM_ROOM } from './armRoom'
import { PASS_MOVES, PASS_SPOT, passPose, passSpan, type PassMove } from './passMoves'
import { keyRig } from './swingRig'

const v = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z)
/** A left shot in his carry: the blade on the ice (or `up` over it) ahead on his stick's side, both gloves on the shaft. */
const carrying = (up: number): { r: AthleteRig; rest: () => void } => {
  const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()), B = r.bones
  r.root.updateMatrixWorld(true)
  const heel = v(1.7, RIDE.iceFt + up, 2.6), knob = v(-0.55, 3.3, 1.1), dir = knob.clone().sub(heel).normalize()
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
})
