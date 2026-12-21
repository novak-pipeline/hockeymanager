/** Meet the moving pads after skating, grounding and follow springs have settled. */
import { Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { lane, rise } from './goalGather'
import { braceRig } from './netFront'
import { crouchRig } from './faceoffPose'
import { keepGrip } from './goalFinish'
import { easeArm } from './scorerGesture'

const delayOf = (k: number) => k === 1 ? 0 : k === -1 ? .14 : k === 2 ? .29 : .42

/** Turn the blade toward `trail` by `w` and pitch the shaft so it reaches the ice from the top glove. */
function aimShaft(r: AthleteRig, top: 'L' | 'R', trail: number, w: number) {
  const stick = r.bones.stick
  const axis = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize()
  const palm = r.bones[`hand_${top}`].localToWorld(r.gripPalm[top].clone())
  const start = Math.atan2(-axis.x, -axis.z)
  const angle = start + w * Math.atan2(Math.sin(trail - start), Math.cos(trail - start))
  const y = Math.min(.94, (palm.y - .04) / (r.dims.stickLen - .16))
  const flat = Math.sqrt(1 - y * y)
  const dir = new Vector3(-flat * Math.sin(angle), y, -flat * Math.cos(angle))
  const parent = stick.parent!.getWorldQuaternion(new Quaternion()).invert()
  stick.quaternion.premultiply(new Quaternion().setFromUnitVectors(axis.applyQuaternion(parent), dir.applyQuaternion(parent)))
  stick.updateMatrixWorld(true)
  r.bones.stick_blade.quaternion.copy(stick.quaternion)
  keepGrip(r, true)
}

/** The scorer straightens into the hug instead of folding under it: blade kept on the ice, lower glove on the shaft. */
export function standScorer(r: AthleteRig, t: number, knee: boolean) {
  const from = knee ? 3.75 : 3
  const w = rise((t - from) / .8) * (1 - rise((t - 5) / .8))
  if (!w) return
  const top = r.topHand === r.bones.hand_L ? 'L' : 'R', low = top === 'L' ? 'R' : 'L'
  const palm = () => r.bones[`hand_${low}`].localToWorld(r.gripPalm[low].clone())
  const line = () => ({
    heel: new Vector3().setFromMatrixPosition(r.bones.stick.matrixWorld),
    axis: new Vector3().setFromMatrixColumn(r.bones.stick.matrixWorld, 1).normalize(),
  })
  const was = line(), held = palm().sub(was.heel)
  const along = held.dot(was.axis)
  const gripped = 1 - rise((held.addScaledVector(was.axis, -along).length() - .25) / .4)
  braceRig(r, -.36, 0, 0, w)
  crouchRig(r, { lean: .28, twist: 0, look: .06, drop: 0, widen: 0 }, w * .85)
  r.root.updateMatrixWorld(true)
  keepGrip(r, true)
  aimShaft(r, top, 0, 0)
  if (!gripped) return
  const now = line()
  const wrist = new Vector3().setFromMatrixPosition(r.bones[`hand_${low}`].matrixWorld)
  easeArm(r, low, now.heel.addScaledVector(now.axis, along).sub(palm().sub(wrist)), gripped)
}

/** Nobody hugs from a skating squat: hips up over planted skates, chest up, eyes on the scorer. */
export function standTall(r: AthleteRig, k: number, t: number) {
  const delay = delayOf(k)
  const w = rise((t - 2.95 - delay) / .8) * (1 - rise((t - 5 - delay * .35) / .8))
  if (!w) return
  braceRig(r, -.42, 0, 0, w)
  crouchRig(r, { lean: .3, twist: 0, look: .12, drop: 0, widen: 0 }, w * .85)
}

/** Step 1, before the huddle spacing and its follow spring: where his body wants to be. */
export function greetPlace(r: AthleteRig, scorer: AthleteRig, yaw: number, k: number, t: number) {
  const delay = delayOf(k)
  const u = rise((t - 3.02 - delay) / .94) * (1 - rise((t - 4.86 - delay * .35) / .54))
  if (!u) return
  const out = new Vector3(Math.sin(yaw + lane(k)), 0, Math.cos(yaw + lane(k)))
  const offset = new Vector3().setFromMatrixPosition(scorer.bones.chest.matrixWorld).addScaledVector(out, k === 1 ? 2.34 : Math.abs(k) === 1 ? 2.68 : 2.85)
    .sub(new Vector3().setFromMatrixPosition(r.bones.chest.matrixWorld))
  offset.y = 0
  r.root.position.addScaledVector(offset, u)
  r.root.updateMatrixWorld(true)
}

/** Step 2, from wherever he was actually drawn: gloves onto the scorer, stick trailed outside. */
export function greet(r: AthleteRig, scorer: AthleteRig, yaw: number, k: number, t: number) {
  const delay = delayOf(k)
  const theta = yaw + lane(k)
  const out = new Vector3(Math.sin(theta), 0, Math.cos(theta))
  const across = new Vector3(out.z, 0, -out.x)
  const at = (b: keyof typeof scorer.bones) => new Vector3().setFromMatrixPosition(scorer.bones[b].matrixWorld)
  const chest = at('chest')
  const B = r.bones
  const top = r.topHand === B.hand_L ? 'L' : 'R'
  const weight = rise((t - 3.18 - delay) / .76) * (1 - rise((t - 4.74 - delay * .35) / .54))
  if (!weight) return
  const left = at('upperarm_L'), right = at('upperarm_R')
  for (const h of ['L','R'] as const) {
    const sh = new Vector3().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld)
    if (h === top && k !== 1) {
      // The stick glove rides at his own outside hip, so the knob never pokes the back he is patting.
      const hip = new Vector3().setFromMatrixPosition(B.hips.matrixWorld)
      const wide = sh.clone().sub(new Vector3().setFromMatrixPosition(B.chest.matrixWorld)).setY(0).normalize()
      easeArm(r, h, hip.addScaledVector(wide, 1).addScaledVector(out, .12).setY(hip.y + .3), weight)
      continue
    }
    const near = sh.distanceToSquared(left) < sh.distanceToSquared(right) ? left : right
    const target = near.clone().addScaledVector(out, .64)
    if (k === 1) {
      const sign = Math.sign(sh.clone().sub(chest).dot(across))
      target.copy(chest).addScaledVector(across, sign * .88).addScaledVector(out, .23)
      target.y += .62
    } else if (k === -1) {
      target.copy(at('head')).addScaledVector(out, .79)
      target.y += .28 + .09 * Math.sin(10 * t)
    } else if (k === -2) {
      target.copy(chest).addScaledVector(out, .92 + .09 * Math.sin(12 * t))
      target.y += .43
    }
    // The solver positions the wrist. Leave room for the padded fist.
    target.addScaledVector(sh.clone().sub(target).normalize(), .42)
    // A man still on his way keeps his glove down instead of reaching at air.
    const elbow = new Vector3().setFromMatrixPosition(B[`forearm_${h}`].matrixWorld)
    const arm = sh.distanceTo(elbow) + elbow.distanceTo(new Vector3().setFromMatrixPosition(B[`hand_${h}`].matrixWorld))
    const near01 = rise((arm + .55 - sh.distanceTo(target)) / .45)
    if (near01) easeArm(r, h, target, weight * near01)
  }
  // Trail the rigid shaft outside the huddle, pivoting at the retained glove.
  const side = top === 'L' ? 1 : -1
  aimShaft(r, top, theta + side * (k === 1 ? 1.34 : 1.06), weight)
}

const UP = new Vector3(0, 1, 0)
function shaftHits(r: AthleteRig, torsos: [Vector3, Vector3][]) {
  const heel = new Vector3().setFromMatrixPosition(r.bones.stick.matrixWorld)
  const axis = new Vector3().setFromMatrixColumn(r.bones.stick.matrixWorld, 1).normalize()
  const x = new Vector3(), ab = new Vector3(), ap = new Vector3()
  for (let i = 1; i <= 9; i++) {
    x.copy(heel).addScaledVector(axis, r.dims.stickLen * i / 10)
    for (const [a, b] of torsos) {
      ab.subVectors(b, a); ap.subVectors(x, a)
      const s = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()))
      if (ap.addScaledVector(ab, -s).lengthSq() < .36) return true
    }
  }
  return false
}
function yawStick(r: AthleteRig, by: number) {
  if (!by) return
  const stick = r.bones.stick
  const world = stick.getWorldQuaternion(new Quaternion())
  const turned = new Quaternion().setFromAxisAngle(UP, by).multiply(world)
  const parent = stick.parent!.getWorldQuaternion(new Quaternion()).invert()
  stick.quaternion.copy(parent.multiply(turned))
  stick.updateMatrixWorld(true)
  r.bones.stick_blade.quaternion.copy(stick.quaternion)
  keepGrip(r, true)
}
const TRIES = [0, .3, -.3, .6, -.6, .9, -.9, 1.2, -1.2, 1.6, -1.6]
/** Step 3, after the huddle has its final spacing: swing a shaft that would cross a teammate's body
 *  out to the nearest clear line, at a stick-waving speed rather than a snap. */
export function clearShafts(mates: { id: string; r: AthleteRig }[], bodies: AthleteRig[], yaw: Map<string, number>, dt: number) {
  const torsos = bodies.map(b => [new Vector3().setFromMatrixPosition(b.bones.hips.matrixWorld),
    new Vector3().setFromMatrixPosition(b.bones.chest.matrixWorld)] as [Vector3, Vector3])
  for (const { id, r } of mates) {
    const own = bodies.indexOf(r)
    const others = torsos.filter((_, i) => i !== own)
    const was = yaw.get(id) ?? 0
    yawStick(r, was)
    let want = was
    if (shaftHits(r, others)) {
      want = 0
      for (const d of TRIES) {
        yawStick(r, d - was)
        const hit = shaftHits(r, others)
        yawStick(r, was - d)
        if (!hit) { want = d; break }
      }
    } else if (was) {
      yawStick(r, -was)
      if (!shaftHits(r, others)) want = 0
      yawStick(r, was)
    }
    const step = Math.max(-4 * dt, Math.min(4 * dt, want - was))
    yawStick(r, step)
    yaw.set(id, was + step)
  }
}
