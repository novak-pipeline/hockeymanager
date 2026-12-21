/**
 * Skates on the ice (docs/3D-ANIM-HANDOFF.md "Animation smoothness", phase 2 steps 2 and 3).
 *
 * PLANT (step 2, contact IK): a man who is standing (or nearly) keeps a skate that is on the ice where it was
 * put down, instead of letting the idle / stride clip slide it about under him (the jank meter's "still body,
 * skate sliding" read 49-66% of on-ice frames). A skate is planted at its world spot when the body is slow and
 * the clip's skate is on the ice; it lets go (a step) when the clip lifts it, wanders FOOT_LOCK.releaseFt from
 * the plant, or the body gets going; the plant's weight eases in and out.
 *
 * LEVEL HIPS (step 3): the owner's skating cycle keys the hips 13 cm up and down with a V at the bottom of each
 * push (hips y 2.64 -> 2.59 -> 2.63 ft in one sample): the head bounced every push (10-13% of steady head frames
 * over 25 m/s²). The hips' height now follows the clip's on a critically damped spring (FOOT_LOCK.hipHalflife),
 * which rounds the V and takes the bob down, and the legs are re-solved onto the skates where the clip put them,
 * so the knees take up the difference and the skates stay on the ice.
 *
 * Both re-solve a leg with two-bone IK onto its target (the net-front brace's solve, netFront.ts braceRig); the
 * skate keeps the clip's own heading and lie. Runs after the rig is fully posed (and after inertia.ts), before
 * skateHeading.
 */

import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { solveTwoBone } from './pose'
import { limbQuats } from './fightPose'

export const FOOT_LOCK = {
  /** Step 2: plant skates while standing. */
  plant: true,
  /** Step 3: level the hips (spring on their height) and keep the skates where the clip put them. */
  hipSmooth: true,
  /** GROUND: at most this far down (ft), on a spring of this half-life (s). */
  groundMaxFt: 0.5,
  groundHalflife: 0.05,
  /** Half-life of the hips' height spring (s). */
  hipHalflife: 0.07,
  /** The body counts as standing under this speed (ft/s), fully free over `goFt`. */
  stillFt: 1.85,
  goFt: 4,
  /** A skate is on the ice within this of its rest height (ft). */
  onIceFt: 0.13,
  /** A plant lets go when the clip's skate is this far from it (ft): he steps. */
  releaseFt: 0.48,
  /** Plant weight easing (s). */
  tau: 0.06,
}

interface FootState {
  local: THREE.Vector3 | null
  x: number
  y: number
  z: number
  planted: boolean
  release: number
  w: number
}

interface RigLock {
  L: FootState | null
  R: FootState | null
  curve: [number, number]
  moving: number
  rx: number
  rz: number
  who: string
  /** The hips' height spring: [height, velocity] (ft, ft/s, the hips' local y). */
  hs: [number, number]
  /** GROUND: how far the body is let down so the lower skate is on the ice, and its rate (a spring). */
  gd: [number, number]
}

const _hip = new THREE.Vector3()
const _ank = new THREE.Vector3()
const _fq = new THREE.Quaternion()
const _wt = new THREE.Quaternion()
const _ws = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _knee = new THREE.Vector3()
const _end = new THREE.Vector3()
const _off = new THREE.Vector3()
const _mid = new THREE.Vector3()
const _hint = new THREE.Vector3()
const _pole = new THREE.Vector3()
const clipAnk = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const clipKnee = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const footQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }

/** Remove toe pitch at contact while preserving the edge and direction.
 * A recovering boot keeps more of the clip's pitch as it rises. */
export function skateContact(q: THREE.Quaternion, lift: number, load: number): void {
  _off.set(0, 0, 1).applyQuaternion(q)
  _hint.set(_off.x, 0, _off.z)
  if (_hint.lengthSq() < 1e-6) return
  const weight = load / (1 + 2 * Math.max(0, lift))
  _hint.normalize().lerp(_off, 1 - weight).normalize()
  q.premultiply(_pq.setFromUnitVectors(_off, _hint))
}

/** Exact critically damped spring step toward `goal` (goal velocity 0); s = [x, v]. (After D. Holden, Spring-It-On, MIT.) */
export function followSpring(s: [number, number], goal: number, halflife: number, dt: number): void {
  const y = (4 * Math.LN2) / Math.max(1e-5, halflife) / 2
  const j0 = s[0] - goal
  const j1 = s[1] + j0 * y
  const e = Math.exp(-y * dt)
  s[0] = e * (j0 + j1 * dt) + goal
  s[1] = e * (s[1] - j1 * y * dt)
}

export class FootLock {
  private readonly rigs = new WeakMap<AthleteRig, RigLock>()

  /** Keep downstream leg smoothing out of world-space plants. */
  swing(rig: AthleteRig): number {
    return this.rigs.get(rig)?.moving ?? 0
  }

  reset(rig: AthleteRig): void {
    this.rigs.delete(rig)
  }

  /**
   * `free` = something else owns the legs this frame (a fall, a fight, a full-body clip): let go. `ground` = an
   * action on the stick is playing (a shot, a pass, a deke, a poke): his skates stay on the ice under it.
   */
  step(rig: AthleteRig, who: string, dt: number, free: boolean, ground = false): void {
    const r = rig.root
    const B = rig.bones
    let st = this.rigs.get(rig)
    if (!st || st.who !== who || !(dt > 0)) {
      st = { moving: 0, L: null, R: null, curve: [0, 0], rx: r.position.x, rz: r.position.z, who, hs: [B.hips.position.y, 0], gd: [0, 0] }
      this.rigs.set(rig, st)
      return
    }
    const sp = Math.hypot(r.position.x - st.rx, r.position.z - st.rz) / dt
    st.rx = r.position.x
    st.rz = r.position.z
    const d = rig.dims
    r.updateMatrixWorld(true)
    // where the clip has the skates and knees (world), before anything moves the hips
    for (const h of ['L', 'R'] as const) {
      clipAnk[h].setFromMatrixPosition(B[`foot_${h}`].matrixWorld)
      clipKnee[h].setFromMatrixPosition(B[`shin_${h}`].matrixWorld)
      B[`foot_${h}`].getWorldQuaternion(footQ[h])
    }
    // LEVEL HIPS: the spring carries the hips' height; it follows the clip's
    let moved = false
    if (FOOT_LOCK.hipSmooth && !free) {
      // a critically damped spring chasing the clip's height (goal velocity 0: the V's corner is filtered out)
      const y = B.hips.position.y
      followSpring(st.hs, y + (2.61 - y) * rig.skatingLoad - 0.025 * rig.coast - 0.74 * rig.brake, FOOT_LOCK.hipHalflife, dt)
      if (Math.abs(st.hs[0]! - y) > 0.6) { st.hs[0] = y + Math.sign(st.hs[0]! - y) * 0.6; st.hs[1] = 0 }
      if (Math.abs(st.hs[0]! - y) > 1e-4) {
        B.hips.position.y = st.hs[0]!
        r.updateMatrixWorld(true)
        moved = true
      }
    } else {
      st.hs[0] = B.hips.position.y
      st.hs[1] = 0
    }
    // GROUND (owner, 2026-12-14: "it looks like their skates are rising off the ground" when they shoot): an upper-
    // body clip turns the pelvis to its own (animLayer leadHips) and the hip joints swing with it, so both skates
    // came up off the ice (lowest skate 0.17 ft up, p50 over a game's shots; 0 before the swing). The body is let
    // down onto the lower skate on a spring and the legs go with it: a deeper load into the shot, skates on the ice.
    const low = Math.min(clipAnk.L.y, clipAnk.R.y) - d.skate
    followSpring(st.gd, ground && !free ? Math.max(0, Math.min(FOOT_LOCK.groundMaxFt, low)) : 0, FOOT_LOCK.groundHalflife, dt)
    const drop = Math.max(0, st.gd[0])
    if (drop > 1e-3) {
      B.hips.position.y -= drop
      for (const h of ['L', 'R'] as const) {
        clipAnk[h].y -= drop
        clipKnee[h].y -= drop
      }
      r.updateMatrixWorld(true)
      moved = true
    }
    // ON THE ICE, NOT IN IT: a skate under the ice surface is put back on it (the leg re-solved, the knee takes it).
    // The bank into a turn rolls the whole body about the skates' line (pose.ts ROLL, up to 45 deg) and swung the
    // inside skate up to 0.7 ft under the ice; a kneeling one-timer's pelvis drop pushed both skates in.
    if (!free && rig.skatingLoad > 0 && low > 0) {
      // A bank can leave both skates airborne. Keep the lifted skate's
      // recovery height relative to the support foot.
      const settle = Math.min(0.72, low) * rig.skatingLoad
      clipAnk.L.y -= settle
      clipAnk.R.y -= settle
      moved = true
    }
    if (!free) for (const h of ['L', 'R'] as const) {
      const under = d.skate - clipAnk[h].y
      if (under > 0.02) {
        clipAnk[h].y = d.skate
        moved = true
      }
    }
    // PLANT
    const still = free || !FOOT_LOCK.plant ? 0 : 1 - Math.min(1, Math.max(0, (sp - FOOT_LOCK.stillFt) / (FOOT_LOCK.goFt - FOOT_LOCK.stillFt)))
    st.moving = free ? 0 : Math.min(1, Math.max(0, (sp - FOOT_LOCK.stillFt) / 6))
    // Let go over several frames even when the boot has reached the
    // edge of its planted range. Keep the quicker response on landing.
    const k = 1 - Math.exp(-dt / Math.max(FOOT_LOCK.tau, dt * 3.6))
    const plant = 1 - Math.exp(-dt * 2.85 / FOOT_LOCK.tau)
    // Reserve a little more filtering for recovery jitter when
    // sampling faster than 30 Hz.
    const drive = st.moving * rig.skatingLoad * (1 - rig.brake) ** 4
    const recoveryTau = 0.061 + (0.91 + 3.15 * (1 - rig.brake)) * Math.max(0, 1 / 30 - dt)
    const yaw = r.rotation.y
    // Let the underpush finish as speed falls through the coast blend.
    const turn = -r.rotation.z * (1 - Math.max(rig.coast, rig.brake)) * rig.skatingLoad
    followSpring(st.curve, turn, 0.047, dt)
    for (const h of ['L', 'R'] as const) {
      const c = clipAnk[h]
      let f = st[h]
      if (!f) f = st[h] = { x: c.x, y: c.y, z: c.z, planted: false, release: 0, w: 0, local: null }
      // Round the recovery in skater space, so a fast rush doesn't drag
      // the foot behind him. Keep the current blade height at touchdown.
      if (!free && rig.skatingLoad > 0) {
        const y = c.y
        _off.copy(c).sub(r.position).applyQuaternion(_pq.copy(r.quaternion).invert())
        const side = h === 'L' ? 1 : -1
        const settle = Math.max(rig.coast, rig.brake)
        const recovery = rig.skatingLoad / (1 + 1.25 * _off.z * _off.z)
        _off.x *= 1 - 0.09 * rig.skatingLoad - 0.12 * recovery
        _off.z *= 1 - 0.53 * recovery
        _off.x += (side * 0.49 * (1 - 1.48 * rig.brake) + 0.46 * rig.brake - _off.x) * settle * 0.86
        _off.z += (0.24 + rig.brake * (0.64 - side * 0.8) - _off.z) * settle * 0.94
        // Place the outside skate ahead of the support skate through
        // the bank. Keep its path continuous through a change of edge.
        const curve = st.curve[0] * rig.skatingLoad
        _off.z -= side * curve * 0.64
        _off.x += curve * 0.42
        // Separate the paths in depth before the outside foot crosses.
        const bank = Math.min(1, Math.abs(curve) * 2.35)
        // Open the trailing leg diagonally. Leave the crossing path and brake alone.
        const stride = (1 - bank) * (1 - settle) * rig.skatingLoad
        const push = Math.min(1, Math.max(0, -_off.z * 0.72)) * stride
        _off.x += side * (0.12 * stride + 0.32 * push)
        _off.z -= push * (0.17 * drive - 0.13)
        const beat = 0.5 - 0.5 * rig.crossBeat
        // Reopen after the outside skate passes. Fade the extra width before planting.
        _off.x += side * drive * (0.19 + bank * (0.24 + 0.64 * (1 - beat)))
        const step = bank * beat * (0.35 + 0.65 * bank)
        _off.z -= side * curve * (bank * (0.65 + beat * 1.60))
        _off.x += (curve * 0.32 - side * 1.36 - _off.x) * step
        if (f.local) _off.lerp(f.local, Math.exp(-dt / (recoveryTau + 0.045 * Math.min(1, 4 * bank))) * (rig.skatingLoad + bank * (1 - rig.skatingLoad ** 2) * 0.48))
        else f.local = new THREE.Vector3()
        f.local.copy(_off)
        c.copy(_off).applyQuaternion(r.quaternion).add(r.position)
        const lift = Math.max(0, y - d.skate)
        // The blade follows the turn, banking less than the body.
        // Avoid interpolating through a reversed toe at push-off.
        const heading = yaw + 1.57 * rig.brake + 1.2 * curve + side * (1 - settle) * 0.14
        _pq.setFromAxisAngle(_off.set(0, 1, 0), heading)
        _pq.multiply(_fq.setFromAxisAngle(_off.set(0, 0, 1), r.rotation.z * 0.65 - 0.34 * rig.brake + side * push * 0.38))
        if (rig.skatingLoad >= 1) footQ[h].copy(_pq)
        else {
          skateContact(footQ[h], lift, rig.skatingLoad)
          footQ[h].slerp(_pq, rig.skatingLoad)
        }
        // The ankle is above the steel along the boot's up axis. On an
        // edge that offset is shorter in world Y than in an upright boot.
        const up = _off.set(0, 1, 0).applyQuaternion(footQ[h]).y
        const edge = d.skate * (1 - Math.max(0.78, up))
        const rise = 0.078 * Math.tanh(lift * 3) * (1 - settle) * (1 - bank)
        c.y = y - (lift - rise + edge + 0.012) * rig.skatingLoad
        moved = true
      } else f.local = null
      // A quiet weight shift may move the animated ankle without a step.
      // Retain the anchor until the skate actually lifts or runs out of reach.
      // Judge contact after settling the boot onto its edge.
      const onIce = c.y < d.skate + FOOT_LOCK.onIceFt + (f.planted ? 0.12 : 0)
      const far = Math.hypot(c.x - f.x, c.z - f.z) > FOOT_LOCK.releaseFt + still * 0.56
      const want = still > 0.01 && onIce && !(f.planted && far)
      if (want && !f.planted && f.w < 0.05) {
        f.x = c.x
        f.y = c.y
        f.z = c.z
        f.planted = true
      } else if (!want) f.planted = false
      // Ramp the release rate so the first frame of a step does not
      // spend the entire correction at once. Lifted blades then catch up.
      f.release = f.planted ? 0 : Math.min(1, f.release + dt / 0.065)
      f.w += ((f.planted ? still : 0) - f.w) * (f.planted ? plant : k * f.release)
      if (f.w < 0.005 && !moved) continue
      _ank.set(f.x, f.y, f.z).lerp(c, 1 - Math.min(1, f.w))
      this.solveLeg(rig, h, _ank, clipKnee[h], footQ[h], yaw + rig.brake * 1.50)
    }
  }

  private solveLeg(rig: AthleteRig, h: 'L' | 'R', target: THREE.Vector3, kneeWas: THREE.Vector3, fq: THREE.Quaternion, yaw: number): void {
    const B = rig.bones
    const d = rig.dims
    const thigh = B[`thigh_${h}`]
    const shin = B[`shin_${h}`]
    const foot = B[`foot_${h}`]
    _hip.setFromMatrixPosition(thigh.matrixWorld)
    const reach = 0.985 * (d.thigh + d.shin)
    _off.copy(target).sub(_hip)
    const length = _off.length()
    // Round the last few centimetres of extension so the knee never
    // snaps from bending to the IK limit on a deep push.
    const margin = reach * 0.035 * rig.skatingLoad
    if (length > reach - margin) {
      const remaining = Math.max(0, reach + margin - length)
      const limit = margin > 0 ? reach - remaining * remaining / (4 * margin) : reach
      target.copy(_hip).addScaledVector(_off, limit / length)
    }
    // the knee keeps the way the clip bent it
    _hint.set(Math.sin(yaw), 0, Math.cos(yaw)).addScaledVector(_off.set(Math.cos(yaw), 0, -Math.sin(yaw)), h === 'L' ? 0.35 : -0.35).normalize()
    _mid.copy(_hip).add(target).multiplyScalar(0.5)
    _off.copy(kneeWas).sub(_mid)
    if (_off.lengthSq() < 1e-4) _off.copy(_hint)
    _off.normalize().lerp(_hint, 0.46 * rig.skatingLoad + 0.50 * Math.max(rig.coast, rig.brake))
    _pole.copy(_mid).addScaledVector(_off, 3)
    const s = solveTwoBone(_hip, target, d.thigh, d.shin, _pole)
    _knee.set(s.elbow.x, s.elbow.y, s.elbow.z)
    _end.set(s.hand.x, s.hand.y, s.hand.z)
    limbQuats(_hip, _knee, _end, _hint, -1, _wt, _ws)
    thigh.quaternion.copy(thigh.parent!.getWorldQuaternion(_pq).invert()).multiply(_wt)
    shin.quaternion.copy(_fq.copy(_wt).invert()).multiply(_ws)
    foot.quaternion.copy(_fq.copy(_ws).invert()).multiply(fq)
    thigh.updateMatrixWorld(true)
  }
}
