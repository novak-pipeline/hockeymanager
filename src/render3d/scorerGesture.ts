/** The quiet goal, and the scorer's boots on the ice. */
import { Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { rise } from './goalGather'
import { stickTap } from './goalFinish'
import { restoreArm, saveArm } from './netFront'

// Blend the solved rotations too. Solving a nearly unchanged hand target still
// switches the elbow pole and resets the wrist in reachHand.
export function easeArm(r: AthleteRig, h: 'L' | 'R', target: Vector3, weight: number) {
  const from = saveArm(r, h)
  r.reachHand(h, target)
  const to = saveArm(r, h)
  restoreArm(r, h, from.map((q, i) => q.slerp(to[i]!, weight)))
  r.place(h, weight)
}

function beat(t: number, start: number, peak: number, hold: number, end: number) {
  return rise((t - start) / (peak - start)) * (1 - rise((t - hold) / (end - hold)))
}

/** The quiet one, down big: he looks at his stick and taps it on the ice as he turns for the bench. (The rest are clips: celly.py.) */
export function quietGesture(r: AthleteRig, yaw: number, t: number) {
  if (t < 1.08 || t > 3.92) return
  const B = r.bones
  const h = r.topHand === B.hand_L ? 'R' : 'L'
  const side = B[`upperarm_${h}`].getWorldPosition(new Vector3()).sub(B[`upperarm_${h === 'L' ? 'R' : 'L'}`].getWorldPosition(new Vector3()))
  side.y = 0
  side.normalize()
  const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw))
  const turn = (axis: Vector3, angle: number) => {
    const parent = B.neck.parent!.getWorldQuaternion(new Quaternion())
    B.neck.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.applyQuaternion(parent.invert()), angle))
    B.neck.updateMatrixWorld(true)
  }
  turn(new Vector3(0, 1, 0), side.dot(new Vector3(f.z, 0, -f.x)) * beat(t, 1.36, 2.03, 2.56, 3.66) * .23)
  turn(new Vector3(f.z, 0, -f.x), .28 * beat(t, 1.52, 1.89, 1.96, 2.46))
  stickTap(r, t, -.92)
}

// Sample the lower surface of each boot once in bind space. A hard edge or the
// entry to a slide can put the toe below the ice even with the ankle above it.
const contacts = new WeakMap<AthleteRig['mesh']['geometry'], number[]>()

export function settleEdges(r: AthleteRig, t: number) {
  if (t <= .7 || t >= 5) return
  const m = r.mesh, geo = m.geometry
  const pos = geo.getAttribute('position')
  let ids = contacts.get(geo)
  if (!ids) {
    const index = geo.getAttribute('skinIndex'), weights = geo.getAttribute('skinWeight')
    const left = m.skeleton.bones.indexOf(r.bones.foot_L), right = m.skeleton.bones.indexOf(r.bones.foot_R)
    const low = new Map<number, number>()
    for (let i = 0; i < pos.count; i++) {
      const bone = index.getX(i)
      if ((bone !== left && bone !== right) || weights.getX(i) < .8) continue
      const cell = Math.round(pos.getX(i) * 8) * 1024 + Math.round(pos.getZ(i) * 8)
      const old = low.get(cell)
      if (old === undefined || pos.getY(i) < pos.getY(old)) low.set(cell, i)
    }
    ids = [...low.values()]
    contacts.set(geo, ids)
  }
  let y = 0
  const point = new Vector3()
  for (const id of ids) y = Math.min(y, m.applyBoneTransform(id, point.fromBufferAttribute(pos, id)).applyMatrix4(m.matrixWorld).y)
  if (y >= -.015) return
  r.root.position.y += Math.min(.2, -y - .015) * beat(t, .7, 1.1, 4.55, 5)
  r.root.updateMatrixWorld(true)
}
