/**
 * The skates of a man tied up in front of the net or on the boards. The brace (netFront.ts, boardBattle.ts) shoves his body about and
 * the old foot layer let his skates go with it. Here a man who is all but still stands on skates that stay where they are, his legs
 * giving under the shoves, and he takes a step once he has been moved too far off one. Runs last, over the finished legs, and hands
 * back to the skating core as it takes him over.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { limbQuats } from '../fightPose'
import { solveTwoBone } from '../pose'

type Side = 'L' | 'R'
const SIDES: readonly Side[] = ['L', 'R']
const sm = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x) }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Pinned under the first speed, let go over the second (ft/s); a step once a skate is this far or this much turned off its place. */
export const TIE_STANCE = { stand: [1.7, 2.8], ft: 0.5, rad: 0.6, stepS: 0.34, liftFt: 0.2, holdS: 0.16 } as const

interface Foot { x: number; z: number; yaw: number; lift: number; q: THREE.Quaternion; from: { x: number; z: number; yaw: number }; step: number; to: { x: number; z: number } }
interface Stance { who: string; x: number; z: number; hold: number; feet: Record<Side, Foot> | null }

const _hip = new THREE.Vector3(), _knee = new THREE.Vector3(), _ank = new THREE.Vector3(), _at = new THREE.Vector3(), _hint = new THREE.Vector3(), _pole = new THREE.Vector3()
const _fq = new THREE.Quaternion(), _p = new THREE.Quaternion(), _wt = new THREE.Quaternion(), _ws = new THREE.Quaternion(), _turn = new THREE.Quaternion(), _was = new THREE.Quaternion(), _boot = new THREE.Quaternion()
const _up = new THREE.Vector3(0, 1, 0)

/** Where a rise of `sm` stands at `y` (0..1): a skate already off the ice joins a step where it is. */
export const unsm = (y: number): number => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, y))) / 3)

export class TieStance {
  private readonly men = new WeakMap<AthleteRig, Stance>()

  drop(rig: AthleteRig): void { this.men.delete(rig) }

  /** Where his skates stand, if they are planted. */
  standing(rig: AthleteRig): Record<Side, { x: number; z: number; yaw: number; lift: number }> | null {
    const s = this.men.get(rig)
    // (he was put somewhere else since, by a seek or a replay: those spots are not his any more, his boots flew there and back)
    if (!s?.feet || s.hold < 1 || Math.hypot(rig.root.position.x - s.x, rig.root.position.z - s.z) > 1.5) return null
    return s.feet
  }

  /** `tied`: he is in a tie-up now; `share`: how much of him is not the core's (0..1); `dt` in game seconds. */
  step(rig: AthleteRig, who: string, dt: number, tied: boolean, share: number): void {
    let s = this.men.get(rig)
    if (!s && !tied) return
    const R = rig.root.position
    if (!s || s.who !== who) this.men.set(rig, (s = { who, x: R.x, z: R.z, hold: 0, feet: null }))
    const moved = Math.hypot(R.x - s.x, R.z - s.z)
    s.x = R.x; s.z = R.z
    if (moved > 1.5 || share <= 0) { this.men.delete(rig); return }
    const v = dt > 0 ? moved / dt : 0
    if (dt > 0) {
      // (a skate that is down stands where it is, at once; as the core takes him back it stands on the same spot)
      if ((tied || s.hold > 0) && (v < TIE_STANCE.stand[0] || (s.hold >= 1 && v < TIE_STANCE.stand[1]))) {
        // (let go half way and slow again: he stands where his skates are by now, not where they were)
        if (s.hold < 1 && s.feet) for (const h of SIDES) { const f = s.feet[h]; f.x += (f.to.x - f.x) * (1 - sm(s.hold)); f.z += (f.to.z - f.z) * (1 - sm(s.hold)) }
        s.hold = 1
      }
      else s.hold = Math.max(0, s.hold - dt / TIE_STANCE.holdS)
    }
    if (s.hold <= 0) { s.feet = null; if (!tied) this.men.delete(rig); return }
    rig.root.updateMatrixWorld(true)
    const now = {} as Record<Side, { x: number; z: number; yaw: number; lift: number; q: THREE.Quaternion }>
    for (const h of SIDES) {
      const f = rig.bones[`foot_${h}`], e = f.matrixWorld.elements, sk = rig.dims.skate
      now[h] = { x: e[12]! - e[4]! * sk, z: e[14]! - e[6]! * sk, yaw: Math.atan2(e[8]!, e[10]!), lift: Math.max(0, e[13]! - e[5]! * sk), q: f.getWorldQuaternion(new THREE.Quaternion()) }
    }
    const begin = (n: (typeof now)['L']): Foot => ({ ...n, q: n.q.clone(), from: n, to: n, step: n.lift > 0.04 ? 0.32 * unsm(n.lift / TIE_STANCE.liftFt) : -1 })
    s.feet ??= { L: begin(now.L), R: begin(now.R) }
    const w = sm(s.hold)
    for (const h of SIDES) {
      const f = s.feet[h], o = s.feet[h === 'L' ? 'R' : 'L'], n = now[h]
      f.to = n
      const off = Math.hypot(f.x - n.x, f.z - n.z), turned = Math.abs(wrap(f.yaw - n.yaw))
      if (f.step < 0 && o.step < 0 && s.hold >= 1 && (off > TIE_STANCE.ft || turned > TIE_STANCE.rad)) { f.step = 0; f.from = { x: f.x, z: f.z, yaw: f.yaw } }
      let lift = 0
      if (f.step >= 0) {
        f.step = Math.min(1, f.step + dt / TIE_STANCE.stepS)
        // up first, then across, then down
        const k = sm((f.step - 0.22) / 0.56)
        f.x = f.from.x + (n.x - f.from.x) * k
        f.z = f.from.z + (n.z - f.from.z) * k
        const yaw = f.from.yaw + wrap(n.yaw - f.from.yaw) * k
        f.q.premultiply(_turn.setFromAxisAngle(_up, wrap(yaw - f.yaw)))
        f.yaw = yaw
        lift = TIE_STANCE.liftFt * sm(f.step / 0.32) * sm((1 - f.step) / 0.32)
        if (f.step >= 1) f.step = -1
      }
      f.lift = lift
      this.leg(rig, h, f, lift, w, n.q, sm(1 - share))
    }
  }

  private leg(rig: AthleteRig, h: Side, f: Foot, lift: number, w: number, to: THREE.Quaternion, back: number): void {
    const d = rig.dims, foot = rig.bones[`foot_${h}`]
    _ank.setFromMatrixPosition(foot.matrixWorld)
    // (the boot as it stood, eased in from the one the pose has)
    foot.getWorldQuaternion(_was)
    // (and righted as the core takes him back: the two agree on the spot, not on how far the boot is tipped over, and his ankle jumped)
    _boot.copy(f.q).slerp(to, back)
    _fq.copy(_was).slerp(_boot, w)
    _at.set(0, d.skate, 0).applyQuaternion(_boot)
    _at.set(f.x + _at.x, _at.y + lift, f.z + _at.z)
    _at.lerpVectors(_ank, _at, w)
    legTo(rig, h, _at, _fq)
  }
}

/** His leg to an ankle at `at` (world) with the boot as `fq` has it, his knee toward `knee` (world), or on the side it is on. Moves `at` within his reach. */
export function legTo(rig: AthleteRig, h: Side, at: THREE.Vector3, fq: THREE.Quaternion, knee?: THREE.Vector3): void {
  const B = rig.bones, d = rig.dims, thigh = B[`thigh_${h}`], shin = B[`shin_${h}`], foot = B[`foot_${h}`]
  _hip.setFromMatrixPosition(thigh.matrixWorld)
  _knee.setFromMatrixPosition(shin.matrixWorld)
  _ank.setFromMatrixPosition(foot.matrixWorld)
  const reach = 0.992 * (d.thigh + d.shin)
  if (at.distanceTo(_hip) > reach) at.sub(_hip).setLength(reach).add(_hip)
  // his knee stays on the side it is on
  _hint.copy(_knee).sub(_hip).addScaledVector(_pole.copy(_ank).sub(_hip).normalize(), -_knee.clone().sub(_hip).dot(_pole))
  if (knee) _hint.copy(knee)
  else if (_hint.lengthSq() < 1e-4) _hint.set(0, 0, 1).applyQuaternion(fq)
  _hint.normalize()
  _pole.copy(_hip).add(at).multiplyScalar(0.5).addScaledVector(_hint, 3)
  const k = solveTwoBone(_hip, at, d.thigh, d.shin, _pole)
  limbQuats(_hip.clone(), new THREE.Vector3(k.elbow.x, k.elbow.y, k.elbow.z), new THREE.Vector3(k.hand.x, k.hand.y, k.hand.z), _hint, -1, _wt, _ws)
  thigh.quaternion.copy(thigh.parent!.getWorldQuaternion(_p).invert()).multiply(_wt)
  shin.quaternion.copy(_p.copy(_wt).invert()).multiply(_ws)
  foot.quaternion.copy(_p.copy(_ws).invert()).multiply(fq)
  thigh.updateMatrixWorld(true)
}

/** How far up and down his sole the runner is asked about (ft ahead of the ankle): the heel and the toe of the blade. */
const RUNNER = [-0.3, 0.55] as const

/**
 * The ice under a man who falls, lies and gets up: a skate that would be in it is on it, his leg folding that much more. (The ragdoll
 * and the keyed way up had a skate up to 0.7 ft under the ice, in nearly half of the frames.) Returns how deep the deeper one was (ft).
 */
export function skatesOnIce(rig: AthleteRig): number {
  rig.root.updateMatrixWorld(true)
  let most = 0
  for (const h of SIDES) {
    const foot = rig.bones[`foot_${h}`]
    let deep = 0
    for (const z of RUNNER) deep = Math.max(deep, -_at.set(0, -rig.dims.skate, z).applyMatrix4(foot.matrixWorld).y)
    if (deep < 1e-4) continue
    most = Math.max(most, deep)
    foot.getWorldQuaternion(_fq)
    _at.setFromMatrixPosition(foot.matrixWorld)
    _at.y += deep
    legTo(rig, h, _at, _fq)
  }
  return most
}
