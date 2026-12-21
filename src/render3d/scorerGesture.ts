/** Goal accents in shoulder space. The skating layer keeps both edges and the top glove. */
import { Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { rise, type Reaction } from './goalGather'
import { stickTap } from './goalFinish'
import { restoreArm, saveArm } from './netFront'

// Blend the solved rotations too. Solving a nearly unchanged hand target still
// switches the elbow pole and resets the wrist in reachHand.
export function easeArm(r: AthleteRig, h: 'L' | 'R', target: Vector3, weight: number) {
  const from = saveArm(r, h)
  r.reachHand(h, target)
  const to = saveArm(r, h)
  restoreArm(r, h, from.map((q, i) => q.slerp(to[i]!, weight)))
}

function beat(t: number, start: number, peak: number, hold: number, end: number) {
  return rise((t - start) / (peak - start)) * (1 - rise((t - hold) / (end - hold)))
}

export function scorerGesture(r: AthleteRig, yaw: number, kind: Reaction, t: number) {
  if (t < 1.08 || t > 3.92) return
  const B = r.bones
  const h = r.topHand === B.hand_L ? 'R' : 'L'
  const shoulder = B[`upperarm_${h}`]
  const side = shoulder.getWorldPosition(new Vector3()).sub(B[`upperarm_${h === 'L' ? 'R' : 'L'}`].getWorldPosition(new Vector3()))
  side.y = 0
  side.normalize()
  const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw))
  const lift = beat(t, 1.32, 1.91, 2.34, 3.28)
  const look = beat(t, 1.36, 2.03, 2.56, 3.66)
  const turn = (axis: Vector3, angle: number) => {
    const parent = B.neck.parent!.getWorldQuaternion(new Quaternion())
    B.neck.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.applyQuaternion(parent.invert()), angle))
    B.neck.updateMatrixWorld(true)
  }
  turn(new Vector3(0, 1, 0), side.dot(new Vector3(f.z, 0, -f.x)) * look * (kind === 'point' ? .57 : .23))
  if (kind === 'tap') {
    turn(new Vector3(f.z, 0, -f.x), .28 * beat(t, 1.52, 1.89, 1.96, 2.46))
    stickTap(r, t, -.92)
    return
  }
  if (kind === 'knee') return
  // Wind through the trunk first, then let the shoulder catch up.
  const wind = beat(t, 1.29, 1.76, 2.18, 3.39)
  const unwind = beat(t, 2.23, 2.71, 2.86, 3.41)
  const sign = side.x * f.z - side.z * f.x
  const axis = new Vector3(f.z, 0, -f.x)
  {
    for (const [bone, angle] of [[B.spine, -.16 * wind], [B.chest, -.13 * lift + .045 * unwind]] as const) {
      const local = axis.clone().applyQuaternion(bone.parent!.getWorldQuaternion(new Quaternion()).invert())
      bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(local, angle))
      bone.updateMatrixWorld(true)
    }
    const twist = new Vector3(0, 1, 0).applyQuaternion(B.chest.parent!.getWorldQuaternion(new Quaternion()).invert())
    B.chest.quaternion.premultiply(new Quaternion().setFromAxisAngle(twist, sign * (.15 * lift - .1 * unwind)))
    B.chest.updateMatrixWorld(true)
  }
  const first = beat(t, 1.29, 1.78, 1.9, 2.4)
  const second = beat(t, 2.15, 2.61, 2.72, 3.33)
  const w = kind === 'double' ? first + second : kind === 'punch' ? first : beat(t, 1.28, 1.92, 2.55, 3.46)
  if (!w) return
  const target = shoulder.getWorldPosition(new Vector3())
  const high = kind === 'raise' || kind === 'double'
  const across = kind === 'wide' ? 1.67 : kind === 'point' ? 1.05 : .5
  target.addScaledVector(side, across).addScaledVector(f, kind === 'point' ? 1.45 : kind === 'punch' ? 1.12 : .67)
  target.y += (high ? 1.42 : kind === 'punch' ? 1.04 : kind === 'salute' ? .78 : .19) + .13 * Math.sin(6 * (t - 1.7))
  easeArm(r, h, target, w)
  if (kind === 'raise' || kind === 'wide') {
    // Keep the shaft clear of his face as the stick arm opens.
    const hand = r.topHand, stick = B.stick
    const top = h === 'L' ? 'R' : 'L'
    const palm = hand.localToWorld(r.gripPalm[top].clone())
    const offset = stick.getWorldPosition(new Vector3()).sub(palm)
    const goal = B[`upperarm_${top}`].getWorldPosition(new Vector3())
    goal.addScaledVector(side, kind === 'wide' ? -1.55 : -.78).addScaledVector(f, .85)
    goal.y += kind === 'wide' ? .05 : 1.3
    easeArm(r, top, goal, lift)
    const next = hand.localToWorld(r.gripPalm[top].clone())
    stick.position.copy(stick.parent!.worldToLocal(next.add(offset)))
    stick.updateMatrixWorld(true)
  }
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
