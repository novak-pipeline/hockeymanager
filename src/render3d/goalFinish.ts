/** Short goal accents layered over the current skating pose, in world feet. */
import { Bone, Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'
import { rise, type GoalGather } from './goalGather'

function aim(bone: Bone, from: Vector3, to: Vector3, weight: number) {
  const rot = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  const parent = bone.parent!.getWorldQuaternion(new Quaternion())
  const local = rot.multiply(parent).premultiply(parent.invert())
  bone.quaternion.premultiply(new Quaternion().slerp(local, weight))
  bone.updateMatrixWorld(true)
}

function leg(a: Bone, b: Bone, dir: Vector3, weight: number) {
  aim(a,b.getWorldPosition(new Vector3()).sub(a.getWorldPosition(new Vector3())),dir,weight)
}

// Turn about the retained palm. Both the knob and the heel follow the same rigid rotation.
function pivot(r: AthleteRig, direction: Vector3, weight: number) {
  const b = r.bones.stick
  const h = r.mirrorW > .5 ? 'L' : 'R'
  const palm = r.bones[`hand_${h}`].localToWorld(r.gripPalm[h].clone())
  aim(b,new Vector3().setFromMatrixColumn(b.matrixWorld,1),direction,weight)
  palm.addScaledVector(new Vector3().setFromMatrixColumn(b.matrixWorld,1).normalize(), .2-r.dims.stickLen)
  b.position.copy(b.parent!.worldToLocal(palm))
  b.updateMatrixWorld(true)
}

// A crossfade between two gripped clips can leave both palms off the
// interpolated shaft. Preserve its direction and slide it to the retained hand.
/** `slid`: his glove may be anywhere on the shaft (the scorer slides it down to hold his stick up), not only at the butt end. */
export function keepGrip(r: AthleteRig, requireTop = false, slid = false) {
  const stick = r.bones.stick
  if (!requireTop && stick.scale.x < .5) return
  const axis = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize()
  const heel = stick.getWorldPosition(new Vector3())
  const delta = (side: 'L' | 'R') => {
    const offset = r.bones[`hand_${side}`].localToWorld(r.gripPalm[side].clone()).sub(heel)
    const distance = Math.max(slid ? 1.2 : requireTop ? r.dims.stickLen - .24 : 0, Math.min(r.dims.stickLen - .12, offset.dot(axis)))
    return offset.addScaledVector(axis, -distance)
  }
  const top = r.mirrorW > .5 ? 'L' : 'R'
  const shift = delta(top)
  if (!requireTop && (shift.lengthSq() < .01 || delta(top === 'R' ? 'L' : 'R').lengthSq() < .01)) return
  stick.position.copy(stick.parent!.worldToLocal(heel.add(shift)))
  stick.updateMatrixWorld(true)
  r.bones.stick_blade.position.copy(stick.position)
  r.bones.stick_blade.updateMatrixWorld(true)
}

export function finishPose(r: AthleteRig, yaw: number, finish: GoalGather['finish'], t: number) {
  const f = new Vector3(Math.sin(yaw),0,Math.cos(yaw))
  const B = r.bones
  const w = rise((t-1.12)/.53)*(1-rise((t-2.48)/.65))
  if (!w) return
  if (finish === 'slide') {
    for (const h of ['L','R'] as const) {
      const sign = h === 'L' ? 1 : -1
      leg(B[`thigh_${h}`],B[`shin_${h}`],new Vector3(.16*sign*f.z,-1,-.16*sign*f.x),w)
      leg(B[`shin_${h}`],B[`foot_${h}`],f.clone().negate().setY(.23),w)
    }
    r.root.position.y += (.32-B.shin_L.getWorldPosition(new Vector3()).y)*w
    r.root.updateMatrixWorld(true)
    pivot(r,f.negate().setY(.38),w)
  } else if (finish === 'ride') {
    const top = r.mirrorW > .5 ? 'L' : 'R'
    const hip = B.hips.getWorldPosition(new Vector3()).addScaledVector(f,1.18)
    hip.y -= .48
    const hand = B[`hand_${top}`]
    r.reachHand(top,hand.getWorldPosition(new Vector3()).lerp(hip,w))
    hand.updateWorldMatrix(true,false)
    pivot(r,f.setY(.24),w)
  } else if (finish === 'glass') {
    const flight = Math.max(0,1-((t-2.04)/.37)**2)
    r.root.position.y += 1.12*flight
    r.root.updateMatrixWorld(true)
    leg(B.shin_R,B.foot_R,f.clone().negate().setY(-.6),flight)
  }
}

export function stickTap(r: AthleteRig, t: number, delay: number) {
  const beat = (t-2.5-delay)*2.7
  if (beat<=0 || beat>=2) return
  const b = r.bones.stick
  const up = new Vector3().setFromMatrixColumn(b.matrixWorld,1).normalize()
  const y = b.getWorldPosition(new Vector3()).y
  const delta = (.08+.5*Math.sin(Math.PI*beat)**2-y)/r.dims.stickLen
  const pitch = Math.asin(Math.max(-1,Math.min(1,up.y-delta)))
  up.y = 0
  pivot(r,up.setLength(Math.cos(pitch)).setY(Math.sin(pitch)),Math.min(1,beat*5,(2-beat)*5))
}
