import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig, RIDE } from './athlete'
import { bodyOf, shaftDepth } from './armRoom'
import { FOUL_STICKS, foulPose } from './foulStick'
import { keyRig } from './swingRig'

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
let clock = 0
/** One foul on a man `far` ft off at `deg` off the way he faces (+ = his stick's side): the blade from the foul to a tenth of a second on. */
const stroke = (kind: string, far: number, deg: number) => {
  const { r, rest } = carrying(0, 0.3), him = { x: Math.sin((deg * Math.PI) / 180) * far, z: Math.cos((deg * Math.PI) / 180) * far }
  clock += 10
  let top = 0, low = 9, inside = 0
  for (let u = -0.6; u < 0.9; u += 1 / 60) {
    rest(); clock += 1 / 60
    const p = foulPose(kind, u, him)
    if (p) keyRig(r, p, p.w, { ...p.blade, wide: 0 }, 1, true, { now: clock, dt: 1 / 60, of: 'foul' })
    const b = r.bladeWorld()!
    if (u > -0.2 && u < 0.2) top = Math.max(top, b.y)
    if (u > -0.02 && u < 0.12) low = Math.min(low, b.y)
    const knob = v(0, r.dims.stickLen, 0).applyQuaternion(r.bones.stick.quaternion).add(r.bones.stick.position)
    inside = Math.max(inside, shaftDepth(bodyOf(r), r.bones.stick.position, knob, 0.05))
  }
  return { top, low, inside }
}
describe('a stick foul on the rig', () => {
  // (as a reception, by whose rule his arms give a move up, the blade never left the ice: 0.0 ft in every foul at every distance)
  it.each([2.8, 4.5, 6])('%s ft apart: the stick is where the foul is, and never through his own trunk', (far) => {
    for (const deg of [-60, -30, 0, 30, 60]) {
      const at = Object.fromEntries(Object.keys(FOUL_STICKS).map((k) => [k, stroke(k, far, deg)])), of = `${deg}`
      expect(at['high-sticking']!.low, of).toBeGreaterThan(4.5) // his face
      expect(at['hooking']!.low, of).toBeGreaterThan(2.3) // his waist
      expect(at['hooking']!.top, of).toBeLessThan(3.6)
      expect(at['slashing']!.top, of).toBeGreaterThan(4.5) // raised, and down on his gloves
      expect(at['slashing']!.low, of).toBeLessThan(2.4)
      expect(at['tripping']!.top, of).toBeLessThan(0.6) // his skates
      for (const k of Object.values(at)) expect(k.inside, of).toBeLessThan(0.05)
    }
  }, 60000)
})
