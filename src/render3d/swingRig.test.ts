import { afterEach, describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { measureGrip } from './gripTruth'
import { gripShaft, seatLowerGlove, SURE_ARM } from './swingRig'

const v = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z)
/** How far the low palm is left off its place, for shafts that lie every way in front of him with that place `far` from the shoulder. */
const misses = (far: number): number[] => {
  const r = new AthleteRig(false, 3, new THREE.MeshBasicMaterial()), B = r.bones, out: number[] = []
  // (the bones of a glove as the hold has it: the shaft across the palm, a hand's length down)
  r.gripPalm.L = v(-0.02, -0.33, 0.07)
  r.gripAxis.L = v(1, 0, 0)
  r.root.updateMatrixWorld(true)
  const at = v().setFromMatrixPosition(B.upperarm_L.matrixWorld)
  for (let a = -60; a <= 60; a += 10) for (let d = 20; d <= 80; d += 10) for (let s = -160; s <= 160; s += 20) {
    const A = (a * Math.PI) / 180, D = (d * Math.PI) / 180, W = (s * Math.PI) / 180
    const place = at.clone().add(v(Math.sin(A) * Math.cos(D), -Math.sin(D), Math.cos(A) * Math.cos(D)).multiplyScalar(far))
    const dir = v(Math.sin(W) * 0.87, 0.5, Math.cos(W) * 0.87).normalize(), t = 2.8, heel = place.clone().addScaledVector(dir, -t)
    gripShaft(r, heel, dir, v(0, 0, 1), { L: t }, 1, 0, {}, false, {}, true)
    r.root.updateMatrixWorld(true)
    out.push(B.hand_L.localToWorld(r.gripPalm.L.clone()).distanceTo(place))
  }
  return out
}

afterEach(() => { SURE_ARM.on = true })

describe('a glove brought to its place on the shaft', () => {
  it('is never left further off it than the plain rounds left it, and far less often half a foot off', () => {
    let before = 0, after = 0
    for (const far of [1.4, 1.7, 1.9]) {
      const now = misses(far)
      SURE_ARM.on = false
      const was = misses(far)
      SURE_ARM.on = true
      now.forEach((m, i) => expect(m).toBeLessThanOrEqual(Math.max(was[i]!, SURE_ARM.near) + 1e-4))
      const off = (l: number[]): number => l.filter((m) => m > 0.3).length
      before += off(was)
      after += off(now)
    }
    expect(before).toBeGreaterThan(20)
    expect(after).toBeLessThan(before / 2)
  })
})

it('clears the puck on a turnover without letting go of the shaft', () => {
  for (const side of [-1, 1]) {
    const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
    rig.mirrorW = side < 0 ? 1 : 0
    rig.rightHanded = side < 0
    const b = rig.bones
    b.stick.position.set(.25 * side, .02, 2.2)
    b.stick.quaternion.setFromUnitVectors(v(0, 1, 0), v(-side, 4.5, -1).normalize())
    rig.root.updateMatrixWorld(true)
    seatLowerGlove(rig, true, { weight: 1, lift: .21 })
    const sample = measureGrip(rig)!
    expect(sample.bladeY).toBeGreaterThan(.085)
    expect(sample.bottomOff).toBeLessThan(.2)
    for (const hand of [b.hand_L, b.hand_R]) expect(hand.matrixWorld.elements[1]! * side).toBeLessThan(0)
  }
})

it('keeps the shootout carry on the shaft with the top palm down and bottom palm up on both sides', () => {
  for (const side of [-1, 1]) {
    const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
    rig.mirrorW = side < 0 ? 1 : 0
    rig.rightHanded = side < 0
    const b = rig.bones
    b.stick.position.set(1.5 * side, .02, 2.4)
    b.stick.quaternion.setFromUnitVectors(v(0, 1, 0), v(-2.5 * side, 3.7, -1.5).normalize())
    rig.root.updateMatrixWorld(true)
    seatLowerGlove(rig, true)
    expect(measureGrip(rig)!.bottomOff).toBeLessThan(.2)
    // The left mitt faces inward on -X, the right on +X.
    for (const hand of [b.hand_L, b.hand_R]) {
      expect(hand.matrixWorld.elements[1]! * side).toBeLessThan(0)
    }
  }
})

it('turns the shaft below the ribs with both elbows down through the last handle', () => {
  for (const side of [-1, 1]) {
    const rig = new AthleteRig(false, 3, new THREE.MeshBasicMaterial())
    rig.mirrorW = side < 0 ? 1 : 0
    rig.rightHanded = side < 0
    const b = rig.bones
    const across: number[] = []
    for (const sweep of [-1.14, -.5, 0, .5, 1.14]) {
      b.stick.position.set(.25 * side, .02, 2.2)
      b.stick.quaternion.setFromUnitVectors(v(0, 1, 0), v(-side, 4.5, -1).normalize())
      rig.root.updateMatrixWorld(true)
      seatLowerGlove(rig, true, { weight: 1, settle: 1, sweep, lift: .21 })
      across.push(rig.bladeWorld()!.x * side)
      expect(rig.topHand.matrixWorld.elements[13]!).toBeLessThan(b.chest.matrixWorld.elements[13]!)
      for (const h of ['L', 'R'] as const) {
        expect(b[`forearm_${h}`].matrixWorld.elements[13]!).toBeLessThan(b[`upperarm_${h}`].matrixWorld.elements[13]!)
      }
      expect(measureGrip(rig)!.bottomOff).toBeLessThan(.2)
    }
    expect(Math.min(...across)).toBeLessThan(0)
    expect(Math.max(...across)).toBeGreaterThan(1)
    expect(Math.max(...across) - Math.min(...across)).toBeLessThanOrEqual(3)
  }
})
