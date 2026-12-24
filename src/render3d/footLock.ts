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
import { wrapAngle } from './math'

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
  /** the same for their sway across and along (skaters with a carriage of their own, skaterHabits.ts) */
  swayHalflife: 0.06,
  /** The body counts as standing under this speed (ft/s), fully free over `goFt`. */
  stillFt: 1.85,
  goFt: 4,
  /** A skate is on the ice within this of its rest height (ft). */
  onIceFt: 0.13,
  /** A plant lets go when the clip's skate is this far from it (ft): he steps. */
  releaseFt: 0.48,
  /** Plant weight easing (s). */
  tau: 0.06,
  /** ANKLE IN THE BOOT (align): the knee swings over the toes, the boot takes what is left past foldDeg. */
  align: true,
  /** How far sideways a skate boot lets the shin tip before the boot itself rolls (deg). */
  foldDeg: 9,
  /** The knee's swing about the hip-ankle line: at most this far off straight ahead (rad). */
  kneeSwing: 0.8,
  /** Half-life of the boot's extra roll (s). */
  rollHalflife: 0.03,
  /** Half-life of the skate turn (skateHeading) the knee follows (s). */
  kneeTurnHalflife: 0.06,
  /** Half-life of the weight align takes from the skating load (s). */
  weightHalflife: 0.08,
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
  /** the hips' sway across and along (spring: value, velocity) */
  hx: [number, number]
  hz: [number, number]
  /** GROUND: how far the body is let down so the lower skate is on the ice, and its rate (a spring). */
  gd: [number, number]
  /** The legs were solved this frame (align runs after skateHeading only then). */
  live: boolean
  /** align: its weight (a spring on the skating load). */
  aw: [number, number]
  /** align: per leg, the boot's roll spring. */
  al: { L: LegAlign; R: LegAlign }
}

interface LegAlign {
  rs: [number, number]
  /** skateHeading's turn of this skate, eased: the knee follows this, not every flick of the toe. */
  ys: [number, number]
}

const _hip = new THREE.Vector3()
const _ank = new THREE.Vector3()
const _fq = new THREE.Quaternion()
const _wt = new THREE.Quaternion()
const _ws = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _cq = new THREE.Quaternion()
const _knee = new THREE.Vector3()
const _end = new THREE.Vector3()
const _off = new THREE.Vector3()
const _mid = new THREE.Vector3()
const _hint = new THREE.Vector3()
const _pole = new THREE.Vector3()
const clipAnk = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const clipKnee = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const _bq = new THREE.Quaternion()
const _bf = new THREE.Vector3()
const _bu = new THREE.Vector3()
const _bs = new THREE.Vector3()
const _n = new THREE.Vector3()
const _c = new THREE.Vector3()
const _kd = new THREE.Vector3()
const _e1 = new THREE.Vector3()
const _e2 = new THREE.Vector3()
const _want = new THREE.Vector3()
const _br = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _ks = new THREE.Vector3()
const footQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }

/** Remove toe pitch at contact while preserving the edge and direction.
 * A recovering boot keeps more of the clip's pitch as it rises. */
export function skateContact(q: THREE.Quaternion, lift: number, load: number): void {
  _off.set(0, 0, 1).applyQuaternion(q)
  _hint.set(_off.x, 0, _off.z)
  if (_hint.lengthSq() < 1e-6) return
  const weight = load / (1 + 2 * Math.max(0, lift))
  _hint.normalize().lerp(_off, 1 - weight).normalize()
  // (its own temporary: borrowing _pq overwrote the boot target step() had just built, and a glide slerped the
  // boot toward that leftover instead, up to ~80 deg off his heading and swinging frame to frame)
  q.premultiply(_cq.setFromUnitVectors(_off, _hint))
}

/** A boot's roll off its own heading (rad, + toward its +x side up), as the ankle probe reads it. */
function bootRoll(q: THREE.Quaternion): number {
  const u = _br.set(0, 1, 0).applyQuaternion(q)
  const ux = u.x, uy = u.y, uz = u.z
  const f = _br.set(0, 0, 1).applyQuaternion(q)
  const l = Math.hypot(f.x, f.z) || 1
  return Math.atan2((ux * f.z - uz * f.x) / l, uy)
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
   * action on the stick is playing (a shot, a pass, a deke, a poke): his skates stay on the ice under it. `legs` = an
   * official: he skates the players' cycle without their load, and at speed both his skates rode 2 in over the ice; his
   * legs reach down to it, his body stays where it is.
   */
  step(rig: AthleteRig, who: string, dt: number, free: boolean, ground = false, legs = false): void {
    const r = rig.root
    const B = rig.bones
    // (a shot's or a celebration's own body work: the skating's level hips stand back for it, and its rounded recovery for the skate it lifts)
    const hipLoad = rig.skatingLoad * (1 - rig.bodyLed)
    const lifted = rig.rightHanded ? 'R' : 'L'
    const load = rig.skatingLoad
    let st = this.rigs.get(rig)
    if (!st || st.who !== who || !(dt > 0)) {
      st = { moving: 0, L: null, R: null, curve: [0, 0], rx: r.position.x, rz: r.position.z, who, hs: [B.hips.position.y, 0], hx: [B.hips.position.x, 0], hz: [B.hips.position.z, 0], gd: [0, 0], live: false, aw: [Math.min(1, 3 * load), 0], al: { L: { rs: [NaN, 0], ys: [0, 0] }, R: { rs: [NaN, 0], ys: [0, 0] } } }
      this.rigs.set(rig, st)
      return
    }
    st.live = !free
    // (a fall or a fight lets the legs go: align eases back in after it, so the knee doesn't jump on the way up)
    if (free) { st.aw[0] = 0; st.aw[1] = 0 }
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
      followSpring(st.hs, y + ((rig.habit ? 2.61 + (rig.habit.hip - 2.61) * rig.habit.w * (1 - rig.brake) : 2.61) - y) * hipLoad - 0.025 * rig.coast - 0.74 * rig.brake, FOOT_LOCK.hipHalflife, dt)
      // (a man who stands taller than the clip's crouch is meant to be that far off it: the safety stop moves with him)
      const most = 0.6 + (rig.habit ? 0.75 * Math.min(1, rig.habit.w * 4) : 0)
      if (Math.abs(st.hs[0]! - y) > most) { st.hs[0] = y + Math.sign(st.hs[0]! - y) * most; st.hs[1] = 0 }
      // (and his sway: the cycles swing the hips a third of a foot across and turn them round in a frame or two, which
      // threw the head once a man off the puck strides as fast as he works; the skates stay where the clip has them)
      const p = B.hips.position
      followSpring(st.hx, p.x, FOOT_LOCK.swayHalflife, dt)
      followSpring(st.hz, p.z, FOOT_LOCK.swayHalflife, dt)
      const sway = rig.habit ? rig.habit.w * (1 - rig.brake) : 0
      if (Math.abs(st.hs[0]! - y) > 1e-4 || sway > 0) {
        p.y = st.hs[0]!
        p.x += (st.hx[0]! - p.x) * sway
        p.z += (st.hz[0]! - p.z) * sway
        r.updateMatrixWorld(true)
        moved = true
      }
    } else {
      st.hs[0] = B.hips.position.y
      st.hs[1] = 0
      st.hx[0] = B.hips.position.x
      st.hz[0] = B.hips.position.z
      st.hx[1] = st.hz[1] = 0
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
    if (!free && (load > 0 || legs) && low > 0) {
      // A bank can leave both skates airborne. Keep the lifted skate's
      // recovery height relative to the support foot.
      const settle = Math.min(0.72, low) * (legs ? 1 : load)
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
    const drive = st.moving * load * (1 - rig.brake) ** 4
    const recoveryTau = 0.061 + (0.91 + 3.15 * (1 - rig.brake)) * Math.max(0, 1 / 30 - dt)
    const yaw = r.rotation.y
    // Let the underpush finish as speed falls through the coast blend.
    const turn = -r.rotation.z * (1 - Math.max(rig.coast, rig.brake)) * load
    followSpring(st.curve, turn, 0.047, dt)
    for (const h of ['L', 'R'] as const) {
      const load = rig.skatingLoad * (h === lifted ? 1 - rig.liftLed : 1)
      const c = clipAnk[h]
      let f = st[h]
      if (!f) f = st[h] = { x: c.x, y: c.y, z: c.z, planted: false, release: 0, w: 0, local: null }
      // Round the recovery in skater space, so a fast rush doesn't drag
      // the foot behind him. Keep the current blade height at touchdown.
      if (!free && load > 0) {
        const y = c.y
        _off.copy(c).sub(r.position).applyQuaternion(_pq.copy(r.quaternion).invert())
        const side = h === 'L' ? 1 : -1
        const settle = Math.max(rig.coast, rig.brake)
        const recovery = load / (1 + 1.25 * _off.z * _off.z)
        _off.x *= 1 - 0.09 * load - 0.12 * recovery
        _off.z *= 1 - 0.53 * recovery
        // (a glide stands on one skate a little ahead of the other: the last push's; habit.lead)
        const own = (rig.habit?.w ?? 0) * (1 - rig.brake)
        const lead = own * (side * (rig.habit?.lead ?? 0) * 0.3 - 0.1)
        _off.x += (side * (0.49 - 0.06 * own) * (1 - 1.48 * rig.brake) + 0.46 * rig.brake - _off.x) * settle * 0.86
        _off.z += (0.24 + lead + rig.brake * (0.64 - side * 0.8) - _off.z) * settle * 0.94
        // Place the outside skate ahead of the support skate through
        // the bank. Keep its path continuous through a change of edge.
        const curve = st.curve[0] * load
        _off.z -= side * curve * 0.64
        _off.x += curve * 0.42
        // Separate the paths in depth before the outside foot crosses.
        const bank = Math.min(1, Math.abs(curve) * 2.35)
        // Open the trailing leg diagonally. Leave the crossing path and brake alone.
        const stride = (1 - bank) * (1 - settle) * load
        const push = Math.min(1, Math.max(0, -_off.z * 0.72)) * stride
        _off.x += side * (0.12 * stride + 0.32 * push)
        _off.z -= push * (0.17 * drive - 0.13)
        const beat = 0.5 - 0.5 * rig.crossBeat
        // Reopen after the outside skate passes. Fade the extra width before planting.
        _off.x += side * drive * (0.19 + bank * (0.24 + 0.64 * (1 - beat)))
        const step = bank * beat * (0.35 + 0.65 * bank)
        _off.z -= side * curve * (bank * (0.65 + beat * 1.60))
        _off.x += (curve * 0.32 - side * 1.36 - _off.x) * step
        if (f.local) _off.lerp(f.local, Math.exp(-dt / (recoveryTau + 0.045 * Math.min(1, 4 * bank))) * (load + bank * (1 - load ** 2) * 0.48))
        else f.local = new THREE.Vector3()
        f.local.copy(_off)
        c.copy(_off).applyQuaternion(r.quaternion).add(r.position)
        const lift = Math.max(0, y - d.skate)
        // The blade follows the turn, banking less than the body.
        // Avoid interpolating through a reversed toe at push-off.
        const heading = yaw + 1.57 * rig.brake + 1.2 * curve + side * (1 - settle) * 0.14
        _pq.setFromAxisAngle(_off.set(0, 1, 0), heading)
        _pq.multiply(_fq.setFromAxisAngle(_off.set(0, 0, 1), r.rotation.z * 0.65 - 0.34 * rig.brake + side * push * 0.38))
        if (load >= 1) footQ[h].copy(_pq)
        else {
          skateContact(footQ[h], lift, load)
          footQ[h].slerp(_pq, load)
        }
        // The ankle is above the steel along the boot's up axis. On an
        // edge that offset is shorter in world Y than in an upright boot.
        const up = _off.set(0, 1, 0).applyQuaternion(footQ[h]).y
        const edge = d.skate * (1 - Math.max(0.78, up))
        const rise = 0.078 * Math.tanh(lift * 3) * (1 - settle) * (1 - bank)
        c.y = y - (lift - rise + edge + 0.012) * load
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

  /**
   * ANKLE IN THE BOOT (owner, 2026-12-21: skates "bend weird ways" and "jitter one way then the opposite way"): the
   * last word on a skater's legs, after skateHeading has turned the skates. A skate boot lets the shin tip sideways
   * only ~10-15 deg, but the wide stance, the inside-edge push and the heading turn left the shin folded over the
   * boot's side (p90 47 deg, ankle probe). Each knee swings about its hip-ankle line (the knee's bend and the skate's
   * spot on the ice stay as they are) to where the shin rises out of the boot's top: knee over the toes. What the
   * knee can't reach, the boot takes by rolling onto that edge, only past FOOT_LOCK.foldDeg, on a short spring so it
   * never rocks one way and straight back. skateHeading's turn of the skate (turnL/turnR) reaches the knee eased
   * (kneeTurnHalflife): a flick of the toe turns the boot under a steady knee instead of whipping the leg round.
   * Full from a third of the skating load, so a glide that is half the idle clip is covered too.
   */
  align(rig: AthleteRig, dt: number, turnL = 0, turnR = 0): void {
    const st = this.rigs.get(rig)
    if (!st) return
    const live = st.live
    st.live = false
    if (!live || !FOOT_LOCK.align || !(dt > 0)) return
    // full from a third of the skating load, eased (a poke or a deke swings the load in a few frames)
    followSpring(st.aw, Math.min(1, Math.max(0, 3 * rig.skatingLoad)), FOOT_LOCK.weightHalflife, dt)
    const w = Math.min(1, Math.max(0, st.aw[0]))
    const B = rig.bones
    const cap = (FOOT_LOCK.foldDeg * Math.PI) / 180
    for (const h of ['L', 'R'] as const) {
      const leg = st.al[h]
      if (w <= 0) { leg.rs[0] = NaN; leg.rs[1] = 0; leg.ys[0] = h === 'L' ? turnL : turnR; leg.ys[1] = 0; continue }
      followSpring(leg.ys, h === 'L' ? turnL : turnR, FOOT_LOCK.kneeTurnHalflife, dt)
      const flick = (h === 'L' ? turnL : turnR) - leg.ys[0]
      const thigh = B[`thigh_${h}`]
      const shin = B[`shin_${h}`]
      const foot = B[`foot_${h}`]
      foot.updateWorldMatrix(true, false)
      _hip.setFromMatrixPosition(thigh.matrixWorld)
      _knee.setFromMatrixPosition(shin.matrixWorld)
      _end.setFromMatrixPosition(foot.matrixWorld)
      foot.getWorldQuaternion(_bq)
      _bf.set(0, 0, 1).applyQuaternion(_bq)
      _bu.set(0, 1, 0).applyQuaternion(_bq)
      _bs.set(1, 0, 0).applyQuaternion(_bq)
      _n.copy(_end).sub(_hip)
      const len = _n.length()
      if (len < 1e-3) continue
      _n.multiplyScalar(1 / len)
      _c.copy(_hip).addScaledVector(_n, _off.copy(_knee).sub(_hip).dot(_n))
      _kd.copy(_knee).sub(_c)
      const r = _kd.length()
      // knee over the toes as they were before the last instant of skateHeading's turn (the boot takes that flick)
      _ks.copy(_bs).applyAxisAngle(_up, -flick)
      _e1.copy(_bf).applyAxisAngle(_up, -flick)
      _e1.addScaledVector(_n, -_e1.dot(_n))
      let bent = false
      if (r > 0.02 && _e1.lengthSq() > 1e-6) {
        _e1.normalize()
        _e2.crossVectors(_n, _e1)
        // the shin's sideways lean over the boot, as the knee goes round: c0 + R cos(th - phi); the root nearest
        // "knee straight ahead" (th = 0), or the closest it can get
        const p = _e1.dot(_ks) * r
        const q = _e2.dot(_ks) * r
        const c0 = _off.copy(_c).sub(_end).dot(_ks)
        const R = Math.hypot(p, q)
        const phi = Math.atan2(q, p)
        let th = 0
        if (R > 1e-6) {
          if (Math.abs(c0) <= R) {
            const b = Math.acos(-c0 / R)
            const t1 = wrapAngle(phi + b)
            const t2 = wrapAngle(phi - b)
            th = Math.abs(t1) < Math.abs(t2) ? t1 : t2
          } else th = c0 > 0 ? wrapAngle(phi + Math.PI) : phi
        }
        th = Math.max(-FOOT_LOCK.kneeSwing, Math.min(FOOT_LOCK.kneeSwing, th))
        _want.copy(_e1).multiplyScalar(Math.cos(th)).addScaledVector(_e2, Math.sin(th))
        // the whole leg turns rigidly about the hip-ankle line: the skate's spot and the knee's bend are exact
        _kd.multiplyScalar(1 / r)
        const turn = Math.atan2(_off.crossVectors(_kd, _want).dot(_n), _kd.dot(_want)) * w
        if (Math.abs(turn) > 1e-5) {
          _fq.setFromAxisAngle(_n, turn)
          thigh.getWorldQuaternion(_wt).premultiply(_fq)
          shin.getWorldQuaternion(_ws).premultiply(_fq)
          thigh.quaternion.copy(thigh.parent!.getWorldQuaternion(_pq).invert()).multiply(_wt)
          _knee.sub(_hip).applyQuaternion(_fq).add(_hip)
          bent = true
        }
      }
      // what is left of the lean, past the boot's give, the boot takes on its edge (judged against the boot as it was
      // before the flick: rolled to meet every flick, the boot rocked)
      _e1.copy(_bf).applyAxisAngle(_up, -flick)
      _e2.copy(_bu).applyAxisAngle(_up, -flick)
      _kd.copy(_knee).sub(_end)
      _kd.addScaledVector(_e1, -_kd.dot(_e1))
      const lean = Math.atan2(_kd.dot(_ks), _kd.dot(_e2))
      const over = (lean - Math.max(-cap, Math.min(cap, lean))) * w
      // The boot's lie on the ice (its roll off its own heading) rides a spring toward that, so a heading or edge
      // change upstream that lands in one frame is spread over a few and never rocks back the next.
      const now = bootRoll(_bq)
      const g = (bootRoll(_fq.setFromAxisAngle(_bf, 0.01).multiply(_bq)) - now) / 0.01
      if (Math.abs(g) < 0.2) { leg.rs[0] = NaN; if (!bent) continue }
      else {
        const goal = now - g * over
        if (!Number.isFinite(leg.rs[0]) || Math.abs(leg.rs[0] - goal) > 0.8) { leg.rs[0] = goal; leg.rs[1] = 0 }
        followSpring(leg.rs, goal, FOOT_LOCK.rollHalflife, dt)
        const roll = (leg.rs[0] - now) / g
        if (!bent && Math.abs(roll) < 1e-4) continue
        _bq.premultiply(_fq.setFromAxisAngle(_bf, roll))
      }
      if (!bent) shin.getWorldQuaternion(_ws)
      foot.quaternion.copy(_fq.copy(_ws).invert()).multiply(_bq)
      thigh.updateMatrixWorld(true)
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
