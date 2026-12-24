import * as THREE from 'three'
import { expect, it } from 'vitest'
import { GLOVE, gloveAt, holdCost } from './holdCost'
import { solveTwoBone, type V3 } from './pose'

const H = { faceW: 0.5, wristBend: 0.95, wristTwist: 1.5, minReach: 0.7, foldW: 8 }

/** The hold's cost the long way, with matrices and quaternions, as AthleteRig.holdAt works it out for the arm it places. */
function long(R0: THREE.Quaternion, d: number, s: THREE.Vector3, palm: THREE.Vector3, T: THREE.Vector3, sh: V3, pole: V3, a: number, b: number): number {
  const v = (p: V3) => new THREE.Vector3(p.x, p.y, p.z)
  const Rh = new THREE.Quaternion().setFromAxisAngle(s, d).multiply(R0), W = palm.clone().applyQuaternion(Rh).negate().add(T)
  const { elbow, hand } = solveTwoBone(sh, W, a, b, pole)
  const u = v(elbow).sub(v(sh)).normalize(), f = v(hand).sub(v(elbow)).normalize(), p = v(pole).sub(v(sh))
  const away = u.clone().multiplyScalar(p.dot(u)).sub(p).normalize()
  const z = f.clone().addScaledVector(u, -f.dot(u)).addScaledVector(away, 0.08).normalize()
  const x = u.clone().negate().cross(z).normalize(), y = f.clone().negate(), w = x.clone().cross(y).normalize()
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, w)).invert().multiply(Rh)
  const tl = Math.hypot(q.y, q.w), t = new THREE.Quaternion(0, q.y / tl, 0, q.w / tl), sw = q.clone().multiply(t.clone().invert())
  const bend = 2 * Math.acos(Math.min(1, Math.abs(sw.w))), t2 = 2 * Math.atan2(t.y, t.w), twist = Math.abs(Math.atan2(Math.sin(t2), Math.cos(t2)))
  return Math.max(0, H.minReach * (a + b) - W.distanceTo(v(sh))) * H.foldW + v(hand).distanceTo(W) * 8 + bend + twist * 0.35 + Math.abs(d) * H.faceW +
    Math.max(0, bend - H.wristBend) * 3 + Math.max(0, twist - H.wristTwist) * 3
}

it('weighs a hold as the arm that takes it does', () => {
  let seed = 5
  const r = (k = 1): number => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * k
  const g = new Float64Array(GLOVE * 2)
  let worst = 0
  for (let i = 0; i < 4000; i++) {
    const R0 = new THREE.Quaternion(r(), r(), r(), r()).normalize(), s = new THREE.Vector3(r(), r(), r()).normalize(), palm = new THREE.Vector3(r(0.2), r(0.4), r(0.2))
    const sh = { x: r(), y: 4.5 + r(0.5), z: r() }, T = new THREE.Vector3(sh.x + r(1.8), sh.y + r(1.8), sh.z + r(1.8)), pole = { x: sh.x + r(2), y: sh.y - 1.3, z: sh.z + r() }
    const d = r(0.9), at = (i % 2) * GLOVE
    gloveAt(g, at, R0, d, s, palm, T)
    worst = Math.max(worst, Math.abs(holdCost(g, at, d, sh, pole, 1.05, 0.95, H) - long(R0, d, s, palm, T, sh, pole, 1.05, 0.95)))
  }
  expect(worst).toBeLessThan(1e-5)
})
