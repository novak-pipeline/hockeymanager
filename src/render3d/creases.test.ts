import { expect, it } from 'vitest'
import * as THREE from 'three'
import { readCrease } from './creases'

const V = THREE.Vector3, S = new V(0.79, 5.1, -0.23), E = new V(1.55, 5.01, -0.27), still = new THREE.Quaternion()
/** An arm bent forward by `bend`, its forearm turned with it from rest. */
const arm = (bend: number, plain = 1, turn = still): number[] => {
  const u = E.clone().sub(S).normalize(), q = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), -bend), f = u.clone().applyQuaternion(q), out = [0, 0]
  const at = (v: THREE.Vector3): THREE.Vector3 => v.clone().applyQuaternion(turn)
  readCrease(at(S), at(E), at(E.clone().addScaledVector(f, 0.75)), turn, turn.clone().multiply(q), plain, out, 0)
  return out
}

it('has no crease in a straight arm, more with every bit of bend, and never jumps', () => {
  expect(arm(0)[1]).toBe(0)
  expect(arm(0.4)[1]).toBe(0)
  let was = 0
  for (let b = 0.4; b < 2; b += 0.02) { const s = arm(b)[1]!; expect(s).toBeGreaterThanOrEqual(was); expect(s - was).toBeLessThan(0.03); was = s }
  expect(was).toBe(1)
})

it('lies in the crook, on the side his forearm folds to, however he is turned', () => {
  for (const turn of [still, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, -1.2, 2))]) expect(arm(1.4, 1, turn)[0]).toBeCloseTo(Math.PI / 2, 1)
})

it('is only as strong as he wears the plain sleeve', () => {
  expect(arm(1.9, 0.3)[1]).toBeCloseTo(0.3)
  expect(arm(1.9, -0.1)[1]).toBe(0)
})
