/**
 * How a referee or a linesman stands and skates (owner, 2026-12-24: "the ref/ linesman skate kind of weird"). They used
 * to borrow the players' stride, a deep crouch with the feet behind the hips, under a back turned straight up: it read
 * as a jogger on skates and, standing, as a man on an invisible chair. This is their own, laid over the finished pose.
 *
 * Judged against 10 officials in real broadcast clips: standing, legs nearly straight, hands low in front or at the
 * thighs; moving, long two-foot glides broken by single low pushes out to the side and back (0.5-0.65 s each), the free
 * skate returning just over the ice, elbows bent, the trunk 10-25 degrees forward with speed.
 *
 * Each push is its own event (`Leg.u` 0..1: out on the edge, then back over the ice), begun only when he needs the
 * speed, so he glides whenever he can and never pops between a glide and a stride. A skate on the ice points the way it
 * is really going over it, so it never skids; a standing man's skates are pinned and he steps to turn.
 */
import * as THREE from 'three'
import type { AthleteRig, BoneName } from './athlete'
import { limbQuats } from './fightPose'
import { solveTwoBone } from './pose'
import { followSpring } from './footLock'

type Side = 'L' | 'R'
type Spring = [number, number]
const SIDES: readonly Side[] = ['L', 'R']
const sideOf = (h: Side): 1 | -1 => (h === 'L' ? 1 : -1)
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const sm = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x) }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** Where in a push the skate leaves the ice. */
export const PUSH_END = 0.54
/** One leg's push at `u` (0..1): how far out it is (0..1) and how high off the ice (0..1). */
export function strokeAt(u: number): { out: number; lift: number } {
  if (u <= 0 || u >= 1) return { out: 0, lift: 0 }
  if (u < PUSH_END) return { out: sm(u / PUSH_END), lift: 0 }
  const r = (u - PUSH_END) / (1 - PUSH_END)
  return { out: 1 - sm(r), lift: Math.sin(Math.PI * r) ** 2 }
}
/** How hard he has to work (0..1) to go `v` ft/s while gaining `a` ft/s²: nothing while he slows, a push now and then to hold his speed. */
export function skateNeed(v: number, a: number): number {
  return clamp((a + 1.2 + 0.06 * v) / 9, 0, 1)
}
/** His trunk's lean from the vertical and his knees' bend (rad) at `v` ft/s working at `e`. */
export function officialStance(v: number, e: number): { lean: number; knee: number } {
  return { lean: 0.14 + 0.0175 * Math.min(v, 21) + 0.09 * e, knee: 0.24 + 0.034 * Math.min(v, 20) + 0.22 * e }
}

/** An arm in the chest's heading: forward swing, out to the side, turned in, elbow, wrist turn (rad). */
type Arm = readonly [number, number, number, number, number]
const ARMS = {
  /** hands together low in front */
  front: [0.12, 0.1, 0.72, 1.12, 1.0],
  /** hanging, hands by the thighs */
  hang: [0.06, 0.13, 0.35, 0.34, 1.2],
  skate: [-0.2, 0.24, 0.62, 1.42, 1.1],
  bent: [0.62, 0.12, 0.3, 0.5, 1.2],
} as const satisfies Record<string, Arm>

interface Leg {
  /** the push: progress, or -1 = this skate just glides; its size, fixed when it starts */
  u: number
  amp: number
  /** a standing man's skate stays on this spot; its share, and a step's progress (-1 = none) with where it began */
  pin: { x: number; z: number; yaw: number } | null
  hold: number
  step: number
  from: { x: number; z: number; yaw: number }
  yaw: Spring
  /** how far it came down across the other (a turn's crossover) */
  cross: Spring
  was: { x: number; z: number } | null
}
interface Man {
  legs: Record<Side, Leg>
  last: Side
  since: number
  t: number
  seed: number
  v: Spring
  acc: Spring
  need: Spring
  curve: Spring
  vx: number
  vz: number
  travel: number
  back: boolean
  pelvis: Spring
  hip: Spring
  sway: Spring
  lean: Spring
  roll: Spring
  swing: Spring
  arms: number
  rest: Spring
  fresh: boolean
}

const newLeg = (): Leg => ({ u: -1, amp: 0, pin: null, hold: 0, step: -1, from: { x: 0, z: 0, yaw: 0 }, yaw: [0, 0], cross: [0, 0], was: null })
const newMan = (seed: number): Man => ({
  legs: { L: newLeg(), R: newLeg() }, last: 'R', since: 9, t: seed * 3.7, seed, v: [0, 0], acc: [0, 0], need: [0, 0], curve: [0, 0], vx: 0, vz: 0, travel: 0, back: false,
  pelvis: [0, 0], hip: [0, 0], sway: [0, 0], lean: [0, 0], roll: [0, 0], swing: [0, 0], arms: 1, rest: [seed % 2, 0], fresh: true,
})

export interface OfficialMove {
  /** Game seconds since the last frame; `cut` = a seek: take the pose at once. */
  dt: number
  cut: boolean
  /** Over the ice, ft/s. */
  vx: number
  vz: number
  /** Where he looks, off his heading (rad, eased by the caller). */
  look: number
  /** Something else (parting two men) has his arms. */
  busyArms: boolean
  /** 0..1 bent over a dot. */
  bend: number
}

const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _p = new THREE.Quaternion()
const _t = new THREE.Quaternion()
const _e = new THREE.Euler()
const _hip = new THREE.Vector3()
const _up = new THREE.Vector3()
const _pole = new THREE.Vector3()
const _hint = new THREE.Vector3()
const _wt = new THREE.Quaternion()
const _ws = new THREE.Quaternion()

/** STEP: a standing skate moves once it is this far (ft) or turned this much (rad) off where he would put it. */
const STEP = { ft: 0.42, rad: 0.5, s: 0.36, lift: 0.07 } as const
/** Under this speed (ft/s) his skates are pinned; over the second they run. */
const STAND = [0.9, 1.6] as const
const HALF_STANCE = 0.46
/** The quickest a skate turns (rad/s). */
const YAW_RATE = 8

export class OfficialSkating {
  private readonly men = new WeakMap<AthleteRig, Man>()
  private count = 0

  /** Lay his own stance or stride over the rig, which already stands where it should, turned as it should. */
  pose(rig: AthleteRig, m: OfficialMove): void {
    let s = this.men.get(rig)
    if (!s) this.men.set(rig, (s = newMan(this.count++)))
    if (m.cut) {
      const { seed } = s
      this.men.set(rig, (s = newMan(seed)))
    }
    const dt = Math.min(0.1, Math.max(0, m.dt))
    const root = rig.root
    const yaw = root.rotation.y
    this.advance(s, m, dt, yaw)
    const snap = s.fresh
    const go = sm((s.v[0] - 1) / 4)
    const need = clamp(s.need[0], 0, 1)
    const d = rig.dims
    const B = rig.bones

    // ── the skates on the ice (ft, world) ──
    root.rotation.z = -0.4 * Math.tanh(-root.rotation.z / 0.4) * go
    const px = root.position.x
    const pz = root.position.z
    const bladeRun = s.travel + (s.back ? Math.PI : 0)
    const pel = yaw + s.pelvis[0]
    const fx = Math.sin(pel), fz = Math.cos(pel)
    const lx = fz, lz = -fx
    const tx = Math.sin(s.travel), tz = Math.cos(s.travel)
    const feet = {} as Record<Side, { x: number; z: number; lift: number; yaw: number }>
    let sway = 0
    let swing = 0
    for (const h of SIDES) {
      const leg = s.legs[h]
      const k = sideOf(h)
      const st = strokeAt(leg.u)
      // out to his own side, square to the way he goes, and a little behind
      let nx = lx * k, nz = lz * k
      const along = nx * tx + nz * tz
      // (not made whole again: going sideways the push is all behind him, and never flips from one side to the other)
      nx -= tx * along * go; nz -= tz * along * go
      const out = st.out * leg.amp
      const stagger = go * k * (s.last === 'L' ? -1 : 1) * 0.16
      // a skate he stands on alone comes in under him
      const other = s.legs[h === 'L' ? 'R' : 'L']
      const under = strokeAt(other.u).out * other.amp * 0.14
      const wide = HALF_STANCE - 0.1 * go - under - leg.cross[0]
      let x = px + lx * k * wide + fx * (stagger - 0.02 + 0.55 * Math.max(0, leg.cross[0])) + nx * 1.3 * out - tx * 0.62 * out * st.out
      let z = pz + lz * k * wide + fz * (stagger - 0.02 + 0.55 * Math.max(0, leg.cross[0])) + nz * 1.3 * out - tz * 0.62 * out * st.out
      let lift = st.lift * (0.1 + 0.16 * leg.amp) * (s.back ? 0.35 : 1)
      const homeYaw = yaw + k * 0.16
      if (s.v[0] < STAND[0] && leg.u < 0 && !leg.pin) leg.pin = snap ? { x, z, yaw: homeYaw } : { x: leg.was?.x ?? x, z: leg.was?.z ?? z, yaw: leg.yaw[0] }
      if (leg.pin) {
        if (s.v[0] > STAND[1] || leg.u >= 0) { leg.pin = { ...leg.pin }; leg.hold = Math.max(0, leg.hold - dt / 0.3); if (leg.hold <= 0) { leg.pin = null; leg.step = -1 } }
        else {
          leg.hold = snap ? 1 : Math.min(1, leg.hold + dt / 0.25)
          const off = Math.hypot(leg.pin.x - x, leg.pin.z - z)
          if (leg.step < 0 && other.step < 0 && leg.hold >= 1 && (off > STEP.ft || Math.abs(wrap(leg.pin.yaw - homeYaw)) > STEP.rad)) { leg.step = 0; leg.from = { ...leg.pin } }
          if (leg.step >= 0) {
            leg.step += dt / STEP.s
            const w = sm(leg.step)
            leg.pin.x = mix(leg.from.x, x, w)
            leg.pin.z = mix(leg.from.z, z, w)
            leg.pin.yaw = leg.from.yaw + wrap(homeYaw - leg.from.yaw) * w
            lift = Math.max(lift, STEP.lift * Math.sin(Math.PI * clamp(leg.step, 0, 1)))
            if (leg.step >= 1) leg.step = -1
          }
        }
      }
      if (leg.pin) { const w = sm(leg.hold); x = mix(x, leg.pin.x, w); z = mix(z, leg.pin.z, w) }
      // the blade runs the way it is really going over the ice
      let want = homeYaw
      const w = leg.was
      const air = clamp(lift / 0.06, 0, 1)
      if (w && dt > 0 && s.v[0] > 0.6) {
        const vx = (x - w.x) / dt, vz = (z - w.z) / dt
        const run = Math.atan2(vx, vz) + (s.back ? Math.PI : 0)
        const off = clamp(wrap(run - bladeRun), -0.8, 0.8) * (1 - air) * clamp(Math.hypot(vx, vz) / 2, 0, 1)
        want = homeYaw + wrap(bladeRun + off - homeYaw) * sm((s.v[0] - 0.6) / 1.6)
      }
      if (leg.pin) want += wrap(leg.pin.yaw - want) * sm(leg.hold)
      if (snap) leg.yaw = [want, 0]
      else {
        // (a skate turned round pivots; it is never flicked)
        const from = leg.yaw[0]
        followSpring(leg.yaw, from + wrap(want - from), mix(0.045, 0.09, air), dt)
        const most = YAW_RATE * dt
        if (Math.abs(leg.yaw[0] - from) > most) { leg.yaw[0] = from + clamp(leg.yaw[0] - from, -most, most); leg.yaw[1] = clamp(leg.yaw[1], -YAW_RATE, YAW_RATE) }
      }
      if (dt > 0 || !w) leg.was = { x, z }
      feet[h] = { x, z, lift, yaw: leg.yaw[0] }
      sway -= k * out * 0.3
      swing += k * out
    }

    // ── the trunk ──
    const idle = 1 - go
    const breathe = Math.sin(s.t * 0.9) * 0.6 + Math.sin(s.t * 0.37 + 1.3) * 0.4
    const want = officialStance(s.v[0], need)
    const slow = clamp(-s.acc[0] / 10, 0, 1) * go
    const spring = (a: Spring, to: number, hl: number): number => { if (snap) { a[0] = to; a[1] = 0 } else followSpring(a, to, hl, dt); return a[0] }
    const lean = spring(s.lean, want.lean * (s.back ? 0.75 : 1) - 0.12 * slow, 0.16)
    const side = spring(s.sway, sway + idle * 0.09 * breathe, 0.09)
    const arms = spring(s.swing, swing, 0.08)
    // (no more than standing height less his knees' bend; and never so high that a skate on the ice can't reach it)
    const knee = want.knee + 0.18 * slow
    const len = Math.sqrt(d.thigh ** 2 + d.shin ** 2 + 2 * d.thigh * d.shin * Math.cos(knee))
    const tall = spring(s.hip, len + d.skate, 0.12)
    B.hips.quaternion.setFromEuler(_e.set(lean * 0.45, s.pelvis[0], side * 0.12, 'YXZ'))
    B.hips.position.set(0, tall, 0)
    const back = -0.42 * Math.sin(lean)
    B.hips.position.x = Math.cos(s.pelvis[0]) * side + Math.sin(s.pelvis[0]) * back
    B.hips.position.z = -Math.sin(s.pelvis[0]) * side + Math.cos(s.pelvis[0]) * back
    root.updateMatrixWorld(true)
    const joint = (h: Side): THREE.Vector3 => _hip.setFromMatrixPosition(B[`thigh_${h}`].matrixWorld)
    let y = Infinity
    const mid = (joint('L').y + joint('R').y) / 2
    const reach = 0.992 * (d.thigh + d.shin)
    for (const h of SIDES) {
      const j = joint(h), f = feet[h]
      const flat = Math.hypot(j.x - f.x, j.z - f.z)
      y = Math.min(y, d.skate * 0.97 + f.lift + Math.sqrt(Math.max(0.5, reach * reach - flat * flat)) - (j.y - mid))
    }
    B.hips.position.y += Math.min(tall, y) - mid
    root.updateMatrixWorld(true)
    for (const h of SIDES) this.leg(rig, h, feet[h], pel)

    const L = clamp(m.look, -1.9, 1.9)
    const twist = -0.09 * arms * go
    const lat = -side * 0.1
    const set = (b: BoneName, pitch: number, turn: number, tilt: number): void => {
      root.getWorldQuaternion(_q).invert()
      const parent = B[b].parent!.getWorldQuaternion(_p).premultiply(_q)
      _t.setFromEuler(_e.set(pitch, turn, tilt, 'YXZ'))
      B[b].quaternion.copy(parent.invert().multiply(_t))
      B[b].updateMatrixWorld(true)
    }
    const armsWere = SIDES.map((h) => (['shoulder', 'upperarm', 'forearm', 'hand'] as const).map((n) => B[`${n}_${h}`].quaternion.clone()))
    set('spine', lean * 0.85, mix(s.pelvis[0], twist, 0.5) + L * 0.12, lat * 0.5)
    set('chest', lean * 1.12, twist + L * 0.28, lat)
    set('neck', lean * 0.6, L * 0.58, lat * 0.3)
    set('head', 0.05 + lean * 0.12, L, 0)

    // ── the arms ──
    s.arms = snap ? (m.busyArms ? 0 : 1) : clamp(s.arms + (m.busyArms ? -dt : dt) / 0.35, 0, 1)
    // (standing he changes his hands now and then)
    spring(s.rest, Math.sin(s.t * 0.29 + s.seed * 2.1) > 0 ? 1 : 0, 0.28)
    const heading = twist + L * 0.28
    const mine = sm(s.arms)
    SIDES.forEach((h, i) => {
      const k = sideOf(h)
      const a = [0, 1, 2, 3, 4].map((j) => mix(mix(mix(ARMS.front[j]!, ARMS.hang[j]!, clamp(s!.rest[0], 0, 1)), ARMS.skate[j]!, go), ARMS.bent[j]!, m.bend)) as unknown as [number, number, number, number, number]
      const push = arms * k
      a[0] += (push * 0.62 - 0.05) * go
      a[3] += push * 0.3 * go
      a[1] += 0.03 * breathe * idle
      root.getWorldQuaternion(_q).invert()
      B[`shoulder_${h}`].quaternion.identity()
      B[`shoulder_${h}`].updateMatrixWorld(true)
      const parent = B[`shoulder_${h}`].getWorldQuaternion(_p).premultiply(_q)
      _t.setFromAxisAngle(Y, heading).multiply(_q2.setFromAxisAngle(X, lean * 0.5))
      _t.multiply(_q2.setFromAxisAngle(Z, k * a[1])).multiply(_q2.setFromAxisAngle(X, -a[0])).multiply(_q2.setFromAxisAngle(Y, -k * a[2]))
      const goal = [new THREE.Quaternion(), parent.invert().multiply(_t).clone(), new THREE.Quaternion().setFromAxisAngle(X, -a[3]), new THREE.Quaternion().setFromAxisAngle(Y, -k * a[4])]
      ;(['shoulder', 'upperarm', 'forearm', 'hand'] as const).forEach((n, j) => B[`${n}_${h}`].quaternion.copy(armsWere[i]![j]!).slerp(goal[j]!, mine))
    })
    root.updateMatrixWorld(true)
    rig.settleTwist()
    s.fresh = false
  }

  /** Skating (not standing): his hands are loosely closed. */
  skating(rig: AthleteRig): boolean {
    return (this.men.get(rig)?.v[0] ?? 0) > 2.5
  }

  /** His speed, how hard he works, and which leg pushes. */
  private advance(s: Man, m: OfficialMove, dt: number, yaw: number): void {
    const v = Math.hypot(m.vx, m.vz)
    if (s.fresh) { s.v = [v, 0]; s.travel = v > 0.5 ? Math.atan2(m.vx, m.vz) : yaw; s.vx = m.vx; s.vz = m.vz }
    if (!(dt > 0)) return
    s.t += dt
    followSpring(s.v, v, 0.05, dt)
    followSpring(s.acc, clamp((v - Math.hypot(s.vx, s.vz)) / dt, -30, 30), 0.12, dt)
    const turn = v > 4 ? (s.vz * m.vx - s.vx * m.vz) / (v * v) / dt : 0
    followSpring(s.curve, clamp(turn * v, -20, 20), 0.15, dt)
    s.vx = m.vx
    s.vz = m.vz
    if (v > 0.5) s.travel = Math.atan2(m.vx, m.vz)
    const off = wrap(s.travel - yaw)
    const was = s.back
    s.back = Math.abs(off) > Math.PI / 2 + (s.back ? -0.3 : 0.3)
    if (was !== s.back) for (const h of SIDES) s.legs[h].yaw[1] = 0
    const go = sm((s.v[0] - 1) / 4)
    const fold = s.back ? wrap(off - Math.PI) : off
    followSpring(s.pelvis, clamp(fold * 0.55, -0.7, 0.7) * go, 0.14, dt)
    const need = v < 0.7 ? 0 : skateNeed(s.v[0], s.acc[0])
    followSpring(s.need, need, need > s.need[0] ? 0.06 : 0.25, dt)
    s.since += dt
    const e = clamp(s.need[0], 0, 1)
    for (const h of SIDES) {
      const leg = s.legs[h]
      if (leg.u >= 0) {
        leg.u += dt / mix(1.2, 0.86, leg.amp)
        // (in a turn the outside skate comes down across the inside one)
        const outside = s.curve[0] * sideOf(h) < 0
        if (leg.u > PUSH_END) followSpring(leg.cross, outside ? 0.62 * clamp((Math.abs(s.curve[0]) - 5) / 8, 0, 1) : 0, 0.09, dt)
        if (leg.u >= 1) leg.u = -1
      } else followSpring(leg.cross, 0, 0.3, dt)
      if (leg.u >= 0 && leg.u <= PUSH_END) followSpring(leg.cross, 0, 0.1, dt)
    }
    const next: Side = s.last === 'L' ? 'R' : 'L'
    const old = s.legs[s.last]
    if (v > 0.7 && e > 0.14 && s.legs[next].u < 0 && (old.u < 0 || old.u > mix(0.95, 0.68, e)) && s.since > mix(1.5, 0.52, sm(e * 1.5))) {
      s.legs[next].u = 0
      s.legs[next].amp = clamp(0.5 + 0.55 * e, 0.5, 1) * mix(0.45, 1, sm(s.v[0] / 6))
      s.last = next
      s.since = 0
    }
  }

  /** A leg from the hip to a skate whose steel is on (or `lift` over) the ice, the boot tipped with the shin onto its edge. */
  private leg(rig: AthleteRig, h: Side, f: { x: number; z: number; lift: number; yaw: number }, pel: number): void {
    const B = rig.bones
    const d = rig.dims
    const thigh = B[`thigh_${h}`], shin = B[`shin_${h}`], foot = B[`foot_${h}`]
    _hip.setFromMatrixPosition(thigh.matrixWorld)
    const cx = Math.cos(f.yaw), sz = -Math.sin(f.yaw)
    const inward = clamp(((_hip.x - f.x) * cx + (_hip.z - f.z) * sz) / Math.max(1, _hip.y - d.skate), -0.7, 0.7)
    const roll = -Math.atan(inward) * 0.8
    // (off the ice the toe hangs a little; it never dips into the ice)
    const pitch = 0.28 * sm(f.lift / 0.2)
    const fq = _q.setFromEuler(_e.set(pitch, f.yaw, roll, 'YXZ')).clone()
    _up.set(0, d.skate, 0).applyQuaternion(fq)
    const at = new THREE.Vector3(f.x + _up.x * 0, _up.y + f.lift + 0.6 * Math.sin(pitch) * 0.6, f.z)
    const reach = 0.995 * (d.thigh + d.shin)
    const off = at.clone().sub(_hip)
    if (off.length() > reach) at.copy(_hip).addScaledVector(off, reach / off.length())
    // (as a sine: a skate pointing well away from his hips never flips the knee from one side to the other)
    const ky = pel + 0.45 * Math.sin(f.yaw - pel) + sideOf(h) * 0.12
    _hint.set(Math.sin(ky), 0, Math.cos(ky))
    _pole.copy(_hip).add(at).multiplyScalar(0.5).addScaledVector(_hint, 3)
    const k = solveTwoBone(_hip, at, d.thigh, d.shin, _pole)
    limbQuats(_hip, new THREE.Vector3(k.elbow.x, k.elbow.y, k.elbow.z), new THREE.Vector3(k.hand.x, k.hand.y, k.hand.z), _hint, -1, _wt, _ws)
    thigh.quaternion.copy(thigh.parent!.getWorldQuaternion(_p).invert()).multiply(_wt)
    shin.quaternion.copy(_t.copy(_wt).invert()).multiply(_ws)
    foot.quaternion.copy(_t.copy(_ws).invert()).multiply(fq)
    thigh.updateMatrixWorld(true)
  }
}
