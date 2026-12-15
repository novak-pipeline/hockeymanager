/** The stick in a gathering line's hands when no celebration clip has them (a model without the clips), in world feet. */
import { Bone, Quaternion, Vector3 } from 'three'
import type { AthleteRig } from './athlete'

function aim(bone: Bone, from: Vector3, to: Vector3, weight: number) {
  const rot = new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())
  const parent = bone.parent!.getWorldQuaternion(new Quaternion())
  const local = rot.multiply(parent).premultiply(parent.invert())
  bone.quaternion.premultiply(new Quaternion().slerp(local, weight))
  bone.updateMatrixWorld(true)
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
export function keepGrip(r: AthleteRig) {
  const stick = r.bones.stick
  if (stick.scale.x < .5) return
  const axis = new Vector3().setFromMatrixColumn(stick.matrixWorld, 1).normalize()
  const heel = stick.getWorldPosition(new Vector3())
  const delta = (side: 'L' | 'R') => {
    const offset = r.bones[`hand_${side}`].localToWorld(r.gripPalm[side].clone()).sub(heel)
    const distance = Math.max(0, Math.min(r.dims.stickLen - .12, offset.dot(axis)))
    return offset.addScaledVector(axis, -distance)
  }
  const top = r.mirrorW > .5 ? 'L' : 'R'
  const shift = delta(top)
  if (shift.lengthSq() < .01 || delta(top === 'R' ? 'L' : 'R').lengthSq() < .01) return
  stick.position.copy(stick.parent!.worldToLocal(heel.add(shift)))
  stick.updateMatrixWorld(true)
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
