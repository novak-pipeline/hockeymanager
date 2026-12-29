/**
 * The last word on a skater's arms and stick, after every other layer has had its say (skating core only).
 *
 * What a hold, a clip or a hand-over asks of the stick can jump from one frame to the next. Smoothing it all would make
 * every carry soft, so ordinary motion passes through here untouched: only a throw no arm could make is caught. The
 * difference is carried on top and let go over a few frames. Then both arms are fitted to the stick against the chest as
 * it is drawn, with no elbow, forearm or glove inside it.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { followStep, type Spring } from '../springs'
import { legTo } from './tieStance'
import type { BodyWord } from './bodyWord'

/** The hardest a point may be thrown (ft/s² in his own frame), how fast a carried difference is let go (s). */
export const LAST_WORD = { heel: 380, hand: 215, letGo: 0.05, shots: 8, handShots: 3, passes: 1.5, handPasses: 1.8, meetS: 0.2, through: 20, wrist: 215, glove: 390, head: 64, headPull: 10, elbow: 150, turn: 70, turnLetGo: 0.08, face: 260, faceLetGo: 0.06 }
/** ...and with room for a loose sleeve. */
const SLEEVE_ROOM = [0.84, 0.65] as const
/** A wrist stays this far from its own shoulder (ft). */
const ARM_ROOM = 0.85
/** How straight an arm goes before it gives, and the straightest it gets (of its length). */
const ARM_RUN = [0.9, 0.985] as const
/** An elbow hangs out, down and a little back (his chest's frame, to his own side): turns of the arm are counted from there. */
const POLE = [0.9, -0.75, -0.25] as const
/** The trunk's oval with room for a glove (half-width, half-depth, ft). */
const GLOVE_ROOM = [0.62, 0.6] as const

const V = (): THREE.Vector3 => new THREE.Vector3()
const Q = (): THREE.Quaternion => new THREE.Quaternion()
type Side = 'L' | 'R'
const SIDES = ['L', 'R'] as const

/** One point that cannot be thrown harder than `most`: `at` is what is drawn. */
export class Eased {
  readonly at = V()
  private readonly v = V()
  private readonly off = V()
  private on = false
  reset(): void { this.on = false }
  /** Something else has him: only remember where it has him and how fast, so that what comes after starts from there. */
  watch(at: THREE.Vector3, dt: number): void {
    if (this.on && dt > 0) this.v.copy(at).sub(this.at).divideScalar(dt)
    else this.v.setScalar(0)
    this.at.copy(at); this.off.setScalar(0); this.on = true; this.fresh = 0
  }
  /** It was drawn `x`, `z` off from here: that is where it is; and it goes `vx`, `vz` faster than this thinks. */
  shift(x: number, z: number, vx: number, vz: number): void {
    this.at.x += x; this.at.z += z; this.v.x += vx; this.v.z += vz
  }
  /** What it is held against has moved by `d`: it goes along, and only what it does on top of that is eased. */
  carry(d: THREE.Vector3): void { if (this.on) this.at.add(d) }
  step(goal: THREE.Vector3, dt: number, most: number, letGo = LAST_WORD.letGo): THREE.Vector3 {
    if (!this.on || dt <= 0) {
      if (!this.on) { this.at.copy(goal); this.v.setScalar(0); this.off.setScalar(0); this.on = true; this.fresh = 2 }
      return this.at
    }
    this.off.multiplyScalar(Math.exp((-Math.LN2 * dt) / letGo))
    const next = _n.copy(goal).add(this.off)
    const v = _v.copy(next).sub(this.at).divideScalar(dt)
    if (this.fresh > 0) this.fresh--
    else {
      const dv = _d.copy(v).sub(this.v)
      const cap = most * dt
      if (dv.length() > cap) {
        v.copy(this.v).add(dv.setLength(cap))
        next.copy(this.at).addScaledVector(v, dt)
        this.off.copy(next).sub(goal)
      }
    }
    this.v.copy(v)
    return this.at.copy(next)
  }
  /** Straight for `to`, to be there `left` s after this picture moving at `speed`, by the gentlest way from where it is and how it moves. */
  steer(to: THREE.Vector3, speed: THREE.Vector3, left: number, dt: number, most: number, goal: THREE.Vector3): THREE.Vector3 {
    if (!this.on || dt <= 0) return this.step(goal, dt, most)
    // (along the curve itself, to where it is after `dt`: its push times the step made up what was left six times over in the picture before
    // the puck went. At 60 pictures a second `most` hid it; at 11 it threw the blade 6 ft off and back)
    // (`left` counts from this picture, his place and speed are from the one before it)
    const t = Math.max(0, left) + dt, s = dt / t, r = 1 - s
    const next = _n.copy(this.at).multiplyScalar((1 + 2 * s) * r * r).addScaledVector(this.v, s * r * r * t).addScaledVector(to, s * s * (3 - 2 * s)).addScaledVector(speed, -s * s * r * t)
    const v = _v2.copy(to).sub(this.at).multiplyScalar((6 * s * r) / t).addScaledVector(this.v, r * (1 - 3 * s)).addScaledVector(speed, s * (3 * s - 2))
    // (off the way he was going, no further than `most` takes it)
    const off = _d.copy(next).sub(this.at).addScaledVector(this.v, -dt)
    if (off.length() > 0.5 * most * dt * dt) off.setLength(0.5 * most * dt * dt)
    this.at.addScaledVector(this.v, dt).add(off)
    const dv = _d.copy(v).sub(this.v)
    if (dv.length() > most * dt) dv.setLength(most * dt)
    this.v.add(dv)
    this.off.copy(this.at).sub(goal)
    return this.at
  }
  private fresh = 0
}
const _n = V(), _v = V(), _d = V(), _v2 = V()

/**
 * One point that goes with its goal, and after a jump comes back to it without swinging past. `Eased` never brakes: thrown off its goal it
 * runs over it at full push and back again, and his head swung half a foot up and down that way over a body that stood still.
 */
export class Settled {
  readonly at = V()
  private readonly v = V()
  private readonly goal = V()
  private readonly gv = V()
  /** Frames left in which it takes the goal as it comes; -1 = it knows nothing yet. */
  private fresh = -1
  reset(): void { this.fresh = -1 }
  watch(at: THREE.Vector3, dt: number): void {
    if (this.fresh >= 0 && dt > 0) this.v.copy(at).sub(this.at).divideScalar(dt)
    else this.v.setScalar(0)
    this.gv.copy(this.v); this.at.copy(at); this.goal.copy(at); this.fresh = 0
  }
  /** `most`: the hardest push (ft/s²); `pull`: how quickly it comes home (1/s). */
  step(goal: THREE.Vector3, dt: number, most: number, pull: number): THREE.Vector3 {
    if (this.fresh < 0) { this.at.copy(goal); this.goal.copy(goal); this.v.setScalar(0); this.gv.setScalar(0); this.fresh = 2 }
    if (dt <= 0) return this.at
    const gv = _n.copy(goal).sub(this.goal).divideScalar(dt)
    if (this.fresh > 0) { this.fresh--; this.v.copy(goal).sub(this.at).divideScalar(dt); this.at.copy(goal) }
    else {
      // (the goal's own push, and a damped spring on what is left; solved for the end of the frame, so a long frame does not set it swinging)
      const k = 1 / (1 + 2 * pull * dt + pull * pull * dt * dt)
      const push = _d.copy(goal).sub(this.at).multiplyScalar(pull * pull * dt).addScaledVector(gv, 1 + 2 * pull * dt).sub(this.gv).add(this.v).multiplyScalar(k).sub(this.v)
      if (push.length() > most * dt) push.setLength(most * dt)
      this.v.add(push)
      this.at.addScaledVector(this.v, dt)
    }
    this.gv.copy(gv); this.goal.copy(goal)
    return this.at
  }
}

/** The same for a turn: `at` is what is drawn (his own frame), thrown round no harder than `most` (rad/s²). */
export class EasedPose {
  readonly at = Q()
  private readonly v = V()
  private readonly off = Q()
  private fresh = -1
  reset(): void { this.fresh = -1 }
  watch(at: THREE.Quaternion, dt: number): void {
    if (this.fresh >= 0 && dt > 0) turnBy(this.at, at, this.v).divideScalar(dt)
    else this.v.setScalar(0)
    this.at.copy(at); this.off.identity(); this.fresh = 0
  }
  /** What it is held against has turned by `d`: it goes along, and only what it does on top of that is eased. */
  carry(d: THREE.Quaternion): void { if (this.fresh >= 0) this.at.premultiply(d) }
  step(goal: THREE.Quaternion, dt: number, most: number, letGo: number): THREE.Quaternion {
    if (this.fresh < 0) { this.at.copy(goal); this.v.setScalar(0); this.off.identity(); this.fresh = 2 }
    if (dt <= 0) return this.at
    this.off.slerp(_id, 1 - Math.exp((-Math.LN2 * dt) / letGo))
    const next = _nq.copy(this.off).multiply(goal)
    const v = turnBy(this.at, next, _v).divideScalar(dt)
    if (this.fresh > 0) this.fresh--
    else {
      const dv = _d.copy(v).sub(this.v), cap = most * dt
      if (dv.length() > cap) {
        v.copy(this.v).add(dv.setLength(cap))
        const a = v.length() * dt
        next.copy(this.at)
        if (a > 1e-9) next.premultiply(_dq.setFromAxisAngle(_n.copy(v).normalize(), a))
        this.off.copy(next).multiply(_dq.copy(goal).invert())
      }
    }
    this.v.copy(v)
    return this.at.copy(next).normalize()
  }
}
const _id = Q(), _nq = Q(), _dq = Q()
/** The turn from one to the other, the short way, as axis times angle. */
function turnBy(a: THREE.Quaternion, b: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
  _dq.copy(a).invert().premultiply(b)
  const s = Math.hypot(_dq.x, _dq.y, _dq.z), k = _dq.w < 0 ? -1 : 1
  return s < 1e-9 ? out.setScalar(0) : out.set(_dq.x, _dq.y, _dq.z).multiplyScalar((k * 2 * Math.atan2(s, Math.abs(_dq.w))) / s)
}
const TRUNK = ['spine', 'chest', 'neck', 'head'] as const

/** A turn that starts and stops as a wrist does. */
class EasedTurn {
  readonly at = Q()
  private v = 0
  private on = false
  reset(): void { this.on = false }
  step(goal: THREE.Quaternion, dt: number): THREE.Quaternion {
    if (!this.on || dt <= 0) { if (!this.on) { this.at.copy(goal); this.v = 0; this.on = true } return this.at }
    const left = this.at.angleTo(goal)
    this.v = Math.min(left / dt, this.v + WRIST.push * dt, Math.sqrt(2 * WRIST.push * left), WRIST.most)
    this.at.rotateTowards(goal, this.v * dt)
    return this.at
  }
}
const WRIST = { push: 150, most: 16 }

/** Where an elbow is about the line from shoulder to wrist: its turn and speed, and the way it points off that line (his chest's frame). */
interface Elbow { s: Spring; off: number; axis: THREE.Vector3; dir: THREE.Vector3 }

/** How a glove sits on the shaft: the palm's place and the hand's turn in the stick's own frame, and how much it holds it. */
interface Hold { out: Eased; /** the wrist as drawn */ all: Eased; palm: Eased; turn: EasedTurn; /** the glove's turn as drawn (his own frame) */ face: EasedPose; on: Spring | null }

interface Man { trunk: EasedPose[]; head: Settled; short: Eased; /** the stick as it was drawn last (his own frame) */ was: { at: THREE.Vector3; dir: THREE.Vector3 } | null; knob: Eased; heel: Eased; hand: Record<Side, Eased>; hold: Record<Side, Hold>; elbow: Record<Side, Elbow | null>; who: string }

/** A pass: how quick his hands may be (0..1), how long to the release (s), where the puck leaves from and the way it goes (his own frame, level). */
export interface PassWord { quick: number; left: number; at: { x: number; z: number }; go: { x: number; z: number } }

/** Where his gloves sit on the stick, in the stick's own frame: noted before something turns the stick out of his hands. */
export interface Kept { q: THREE.Quaternion; /** the stick does not come in to him (the puck is on it) */ still?: boolean; on: Partial<Record<Side, { spot: THREE.Vector3; turn: THREE.Quaternion }>> }
/** A palm further off the shaft than this has let go of it: that is no hold to keep (ft). */
const KEEP_FT = 0.3
/** How far such a hold comes in to the arm that falls short (ft). */
const KEPT_IN_FT = 0.45
/** The hold as it is now; the caller sets `q` once the stick has been turned. */
export function keepHold(rig: AthleteRig): Kept {
  const B = rig.bones, inv = B.stick.getWorldQuaternion(Q()).invert(), heel = V().setFromMatrixPosition(B.stick.matrixWorld), on: Kept['on'] = {}
  for (const h of SIDES) {
    const hand = B[`hand_${h}`]
    const spot = hand.localToWorld(rig.palm(h)).sub(heel).applyQuaternion(inv)
    if (Math.hypot(spot.x, spot.z) < KEEP_FT && spot.y > 0 && spot.y < rig.dims.stickLen + 0.2) on[h] = { spot, turn: inv.clone().multiply(hand.getWorldQuaternion(Q())) }
  }
  return { q: B.stick.quaternion.clone(), on }
}

export class LastWord {
  private readonly men = new WeakMap<AthleteRig, Man>()

  drop(rig: AthleteRig): void { this.men.delete(rig) }

  /** `fast` 0..1 = a swing at the puck is on: his hands may be as quick as the clip has them. */
  step(rig: AthleteRig, who: string, dt: number, fast: number, watch = false, pass: PassWord | null = null, kept: Kept | null = null, /** the owner of his trunk and legs (?body=1): it settles them here, in place of the two blocks below */ body: BodyWord | null = null): void {
    const B = rig.bones
    if (!rig.stick || !B.stick) return
    let m = this.men.get(rig)
    if (!m || m.who !== who) this.men.set(rig, (m = { trunk: TRUNK.map(() => new EasedPose()), knob: new Eased(), heel: new Eased(), hand: { L: new Eased(), R: new Eased() }, elbow: { L: null, R: null }, short: new Eased(), was: null, head: new Settled(), hold: { L: { out: new Eased(), all: new Eased(), palm: new Eased(), turn: new EasedTurn(), face: new EasedPose(), on: null }, R: { out: new Eased(), all: new Eased(), palm: new Eased(), turn: new EasedTurn(), face: new EasedPose(), on: null } }, who }))
    const root = rig.root
    root.updateMatrixWorld(true)
    const inv = root.matrixWorld.clone().invert()
    // (his head is followed upright, whichever way a brace tips the whole of him)
    const upright = new THREE.Matrix4().makeRotationY(root.rotation.y).setPosition(root.position)
    const toUpright = upright.clone().invert().multiply(root.matrixWorld), fromUpright = toUpright.clone().invert()
    const L = rig.dims.stickLen
    const local = (n: 'chest' | 'spine' | 'head' | 'hips' | 'neck' | `${'hand' | 'upperarm' | 'forearm'}_${Side}`): THREE.Vector3 => V().setFromMatrixPosition(B[n].matrixWorld).applyMatrix4(inv)
    if (watch) {
      body?.step(rig, who, dt, true)
      m.heel.watch(B.stick.position, dt)
      m.short.watch(V(), dt)
      m.head.watch(local('head').applyMatrix4(toUpright), dt)
      const back = root.getWorldQuaternion(Q()).invert()
      TRUNK.forEach((n, i) => m!.trunk[i]!.watch(B[n].getWorldQuaternion(Q()).premultiply(back), dt))
      m.knob.watch(V().set(0, L, 0).applyQuaternion(B.stick.quaternion).add(B.stick.position), dt)
      for (const h of SIDES) { m.hand[h].watch(local(`hand_${h}`), dt); m.elbow[h] = elbowOut(rig, h, null, 0, true); m.hold[h].out.watch(m.hand[h].at, dt); m.hold[h].all.watch(m.hand[h].at, dt); m.hold[h].palm.reset(); m.hold[h].turn.reset(); m.hold[h].face.watch(B[`hand_${h}`].getWorldQuaternion(Q()).premultiply(back), dt); m.hold[h].on = null }
      m.was = null
      return
    }
    const quick = Math.max(1 + (LAST_WORD.shots - 1) * fast, 1 + (LAST_WORD.passes - 1) * (pass?.quick ?? 0))
    const handQuick = Math.max(1 + (LAST_WORD.handShots - 1) * fast, 1 + (LAST_WORD.handPasses - 1) * (pass?.quick ?? 0))
    const handMost = LAST_WORD.hand * handQuick
    const heel0 = B.stick.position.clone(), q0 = B.stick.quaternion.clone()
    const dir0 = V().set(0, 1, 0).applyQuaternion(q0)
    // a hand is on the stick when its palm is at the shaft
    const on = {} as Record<Side, number>
    const wrist = {} as Record<Side, THREE.Vector3>
    const turn = {} as Record<Side, THREE.Quaternion>
    const rootQ = root.getWorldQuaternion(Q()).invert()
    for (const h of SIDES) {
      wrist[h] = local(`hand_${h}`)
      turn[h] = rootQ.clone().multiply(B[`hand_${h}`].getWorldQuaternion(Q()))
      // (the stick was turned out of his hands, off the boards: they are where they were on it)
      const own = kept?.on[h]
      if (own) {
        turn[h].copy(q0).multiply(own.turn)
        // (the low glove slides up the shaft to where his arm reaches it best, before the whole hold comes in for it)
        if (B[`hand_${h}`] !== rig.topHand && kept.on[h === 'L' ? 'R' : 'L']) slideUp(rig, h, own.spot, turn[h], heel0, q0, inv, kept.on[h === 'L' ? 'R' : 'L']!.spot.y)
        wrist[h].copy(own.spot).applyQuaternion(q0).add(heel0).sub(rig.palm(h).applyQuaternion(turn[h]))
        on[h] = 1
        continue
      }
      const p = B[`hand_${h}`].localToWorld(rig.palm(h)).applyMatrix4(inv).sub(heel0)
      const along = p.dot(dir0)
      const gap = p.addScaledVector(dir0, -along).length()
      on[h] = along < -0.3 || along > L + 0.3 ? 0 : 1 - THREE.MathUtils.smoothstep(gap, B[`hand_${h}`] === rig.topHand ? 0.7 : 0.12, B[`hand_${h}`] === rig.topHand ? 1.4 : 0.4)
    }
    // (his hands were read above, on the stick as it is: they stay there, whatever his back does now)
    if (body) body.step(rig, who, dt, false, quick)
    // a layer that takes his shoulders over (or lets them go) turns them as a back turns, not in a frame; the hands stay where they were
    else {
      const to = TRUNK.map((n, i) => m!.trunk[i]!.step(rootQ.clone().multiply(B[n].getWorldQuaternion(Q())), dt, LAST_WORD.turn * quick, LAST_WORD.turnLetGo))
      let up = rootQ.clone().multiply(B.hips.getWorldQuaternion(Q()))
      TRUNK.forEach((n, i) => { B[n].quaternion.copy(up.invert().multiply(to[i]!)); up = to[i]!.clone() })
      B.spine.updateMatrixWorld(true)
    }
    // his head is never thrown either: what a hand-over would do to it in a frame his back takes up over a few
    if (!body) {
      const head = local('head'), spine = local('spine')
      const to = V().copy(m.head.step(head.clone().applyMatrix4(toUpright), dt, LAST_WORD.head, LAST_WORD.headPull)).applyMatrix4(fromUpright)
      if (to.distanceToSquared(head) > 1e-6) {
        const bend = Q().setFromUnitVectors(head.sub(spine).normalize(), to.sub(spine).normalize())
        const most = 0.9, a = 2 * Math.acos(Math.min(1, Math.abs(bend.w)))
        if (a > most) bend.slerp(Q(), 1 - most / a)
        const parent = B.spine.parent!.getWorldQuaternion(Q()).premultiply(root.getWorldQuaternion(Q()).invert())
        B.spine.quaternion.premultiply(parent.clone().invert().multiply(bend).multiply(parent))
        B.spine.updateMatrixWorld(true)
        // (bending cannot hold his head up or down: his hips take what is left, over skates that stay where they are)
        const left = m.head.at.y - local('head').applyMatrix4(toUpright).y
        if (Math.abs(left) > 0.004) {
          const feet = SIDES.map((h) => ({ at: V().setFromMatrixPosition(B[`foot_${h}`].matrixWorld), q: B[`foot_${h}`].getWorldQuaternion(Q()) }))
          B.hips.position.y += Math.max(-0.1, Math.min(0.1, left))
          B.hips.updateMatrixWorld(true)
          SIDES.forEach((h, i) => legTo(rig, h, feet[i]!.at, feet[i]!.q))
        }
      }
    }
    // the gloves stay out of his chest: the whole hold goes forward by what is missing
    const toChest = B.chest.matrixWorld.clone().invert().multiply(root.matrixWorld)
    const fore = V().set(0, 0, 1).transformDirection(B.chest.matrixWorld).transformDirection(inv)
    fore.y = 0
    let out = 0
    const own = { L: 0, R: 0 }
    for (const h of SIDES) {
      const c = wrist[h].clone().applyMatrix4(toChest)
      const wide = Math.abs(c.x) / GLOVE_ROOM[0]
      // (a hand up against its own shoulder folds the elbow through him: it is kept an elbow's room off)
      const close = ARM_ROOM - wrist[h].distanceTo(local(`upperarm_${h}`))
      if (close > 0) { own[h] = close; out = Math.max(out, close * on[h]) }
      if (c.y < -1.1 || c.y > 1.2 || wide >= 1) continue
      const end = Math.min(1, (c.y + 1.1) / 0.3, (1.2 - c.y) / 0.3)
      own[h] = Math.max(own[h], (GLOVE_ROOM[1] * Math.sqrt(1 - wide * wide) - c.z) * end)
      out = Math.max(out, own[h] * on[h])
    }
    // (level, however far he leans: the more he does, the further it has to go to be as far in front of him)
    const ahead = fore.clone().divideScalar(Math.max(0.35, fore.lengthSq()))
    fore.copy(ahead).multiplyScalar(Math.min(out, 0.8))
    // (a passer's blade comes to the puck on the frame it leaves, not whenever a slowed hand gets it there)
    const heelTo = V().copy(heel0).add(fore)
    let heel: THREE.Vector3
    if (pass && pass.left > 0 && pass.left < LAST_WORD.meetS && rig.bladeWorld()) {
      const off = rig.bladeWorld()!.clone().applyMatrix4(inv).sub(heel0)
      const to = V().set(pass.at.x - off.x, heelTo.y, pass.at.z - off.z)
      heel = m.heel.steer(to, V().set(pass.go.x, 0, pass.go.z).multiplyScalar(LAST_WORD.through), pass.left, dt, LAST_WORD.heel * quick, heelTo)
    } else heel = m.heel.step(heelTo, dt, LAST_WORD.heel * quick)
    const knob = m.knob.step(V().copy(heel0).addScaledVector(dir0, L).add(fore), dt, handMost)
    // (the top of the stick is where the hands are: it is kept, and the blade is a stick's length from it)
    const dir = V().copy(knob).sub(heel)
    if (dir.lengthSq() < 0.01) dir.copy(dir0)
    dir.normalize()
    const swing = Q().setFromUnitVectors(dir0, dir)
    const at = knob.clone().addScaledVector(dir, -L)
    let short = V()
    const was = m.was, swung = Q().setFromUnitVectors(dir, was?.dir ?? dir)
    const put: Partial<Record<Side, [THREE.Vector3, THREE.Quaternion, THREE.Vector3]>> = {}
    for (const h of SIDES) {
      const g = m.hold[h]
      if (!g.on) g.on = [on[h], 0]
      else followStep(g.on, on[h], 0.035, dt, 700)
      const held = THREE.MathUtils.clamp(g.on[0], 0, 1)
      // on the stick: palm and glove go where the stick goes, and may slide or turn on it no faster than a hand does
      const palm = rig.palm(h)
      const inv0 = q0.clone().invert()
      const spot = V().copy(palm).applyQuaternion(turn[h]).add(wrist[h]).sub(heel0).applyQuaternion(inv0)
      if (on[h] < 0.02) { g.palm.reset(); g.turn.reset(); spot.set(0, spot.y, 0) }
      // (a glove that is not fast on it has a place there, but no speed: beside a stick that swings round, that place runs along the shaft at any
      // speed, and as the glove took hold it ran on, feet past the knob, and the stick was pulled after it)
      if (on[h] >= 0.02 && on[h] < 0.98) g.palm.watch(spot, 0)
      const p = g.palm.step(spot, dt, handMost)
      const q1 = swing.clone().multiply(q0)
      const gloveOn = q1.clone().multiply(on[h] < 0.02 ? inv0.multiply(turn[h]) : g.turn.step(inv0.multiply(turn[h]), dt))
      // (it turns with the shaft as that swings, but on it no harder than a wrist does: the shaft rolls a quarter turn and more in one picture where
      // one clip takes over from another, and a hold that ends lets the hand turn back to its clip's. The glove was thrown right round with it, its
      // palm to the far side of the shaft, and hung beside the stick until his arm had come after it)
      if (was) g.face.carry(Q().slerp(swung.clone().invert(), held))
      const hq = g.face.step(turn[h].clone().slerp(gloveOn, held), dt, LAST_WORD.face * handQuick, LAST_WORD.faceLetGo).clone()
      const with_ = V().copy(p).applyQuaternion(q1).add(at).sub(palm.applyQuaternion(hq))
      const free = m.hand[h].step(V().copy(wrist[h]).addScaledVector(ahead, Math.min(own[h], 0.8)).lerp(with_, held), dt, handMost)
      const goal = V().copy(free).lerp(with_, held)
      const S = local(`upperarm_${h}`), far = goal.distanceTo(S)
      const miss = goal.clone().sub(S).multiplyScalar(armRuns(rig, far) / Math.max(far, 1e-3) - 1)
      put[h] = [goal, hq, with_]
      if (on[h] > 0.5 && miss.lengthSq() > short.lengthSq()) short = miss
    }
    // (brought in over a turned stick the top forearm comes across his chest: only so far)
    if (kept && short.length() > KEPT_IN_FT) short.setLength(KEPT_IN_FT)
    if (kept?.still) short.setScalar(0)
    // (only this shift is eased, and as gently as a hand: the ends of the stick were above. Easing the whole stick here, and each wrist after it at
    // half its push, left the glove up to a foot behind a stick that swung hard)
    const came = V().copy(m.short.step(short, dt, LAST_WORD.wrist * handQuick))
    B.stick.position.copy(at).add(came)
    m.was = { at: B.stick.position.clone(), dir: dir.clone() }
    // (the stick comes to the arm that falls short, and both gloves with it, or the other one was left beside the shaft: but never so
    // near its own shoulder that the elbow folds shut)
    for (const h of SIDES) {
      const [goal, hq, with_] = put[h]!, S = local(`upperarm_${h}`), before = goal.distanceTo(S), g = m.hold[h], held = THREE.MathUtils.clamp(g.on![0], 0, 1)
      goal.addScaledVector(came, on[h])
      const room = Math.min(before, FOLD * (rig.dims.upperArm + rig.dims.forearm)), now = goal.distanceTo(S)
      if (now < room && now > 1e-3) goal.sub(S).multiplyScalar(room / now).add(S)
      // (a glove on the stick goes where the shaft goes; what it does beside that is no faster than a hand. The shaft's roll is not carried: it
      // jumps where one clip takes over from another, and threw both wrists half a foot round it in one picture)
      const spot = with_.add(came)
      if (was) g.out.carry(V().copy(spot).sub(V().copy(spot).sub(m.was.at).applyQuaternion(swung).add(was.at)).multiplyScalar(held))
      else if (held > 0.5) g.out.watch(goal, 0)
      // (the stick's push and the glove's own may add up to more than an arm has: the whole of it has a limit too)
      const own = g.out.step(goal, dt, LAST_WORD.wrist * handQuick)
      reach(rig, h, g.all.step(own, dt, Math.max(LAST_WORD.glove, LAST_WORD.wrist * handQuick)).clone(), hq, inv, rootQ)
    }
    B.stick.quaternion.premultiply(swing)
    B.stick_blade.position.copy(B.stick.position)
    for (const h of SIDES) m.elbow[h] = elbowOut(rig, h, m.elbow[h], dt, false, THREE.MathUtils.clamp(m.hold[h].on?.[0] ?? 0, 0, 1))
    root.updateMatrixWorld(true)
  }
}

/** The least the gloves are apart on the shaft (ft). */
const APART_FT = 1.15
/** `spot` (on the stick) moved toward the knob, only as far as the arm needs to reach it with some bend left, and no nearer the top glove than APART_FT. */
function slideUp(rig: AthleteRig, h: Side, spot: THREE.Vector3, turn: THREE.Quaternion, heel: THREE.Vector3, stick: THREE.Quaternion, inv: THREE.Matrix4, top: number): void {
  const S = V().setFromMatrixPosition(rig.bones[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const dir = V().set(0, 1, 0).applyQuaternion(stick)
  const from = V().copy(spot).applyQuaternion(stick).add(heel).sub(rig.palm(h).applyQuaternion(turn)).sub(S)
  const arm = ARM_RUN[0] * (rig.dims.upperArm + rig.dims.forearm)
  const along = -from.dot(dir), miss = from.lengthSq() - along * along
  // (where the shaft comes within reach, or, if it never does, where it is nearest)
  const need = from.lengthSq() <= arm * arm ? 0 : along - Math.sqrt(Math.max(0, arm * arm - miss))
  spot.y += THREE.MathUtils.clamp(need, 0, Math.max(0, top - APART_FT - spot.y))
}

/** How far out an arm of length `all` goes when it is asked `far`. */
function runs(all: number, far: number): number {
  const soft = all * ARM_RUN[0], most = all * ARM_RUN[1]
  return far > soft ? soft + (most - soft) * (1 - Math.exp((soft - far) / (most - soft))) : far
}
const armRuns = (rig: AthleteRig, far: number): number => runs(rig.dims.upperArm + rig.dims.forearm, far)

/** The arm to a wrist place and a glove's turn (his own frame), the elbow on the side it was. */
function reach(rig: AthleteRig, h: Side, goal: THREE.Vector3, turn: THREE.Quaternion, inv: THREE.Matrix4, rootQ: THREE.Quaternion): void {
  const B = rig.bones
  const upper = B[`upperarm_${h}`], fore = B[`forearm_${h}`], hand = B[`hand_${h}`]
  const S = V().setFromMatrixPosition(upper.matrixWorld).applyMatrix4(inv)
  const E = V().setFromMatrixPosition(fore.matrixWorld).applyMatrix4(inv)
  const W = V().setFromMatrixPosition(hand.matrixWorld).applyMatrix4(inv)
  const a = E.distanceTo(S), b = W.distanceTo(E)
  const x0 = W.clone().sub(S).normalize(), x1 = goal.clone().sub(S)
  // (an arm runs out to straight softly: the last inch of reach is forty degrees of elbow)
  const d = Math.max(Math.abs(a - b) + 0.05, runs(a + b, x1.length()))
  x1.normalize()
  const side = E.clone().sub(S)
  side.addScaledVector(x0, -side.dot(x0))
  if (side.lengthSq() < 1e-6) side.set(h === 'L' ? 1 : -1, -0.5, 0)
  side.applyQuaternion(Q().setFromUnitVectors(x0, x1))
  side.addScaledVector(x1, -side.dot(x1)).normalize()
  const along = (a * a - b * b + d * d) / (2 * d)
  const E1 = S.clone().addScaledVector(x1, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)))
  const W1 = S.clone().addScaledVector(x1, d)
  const qU = Q().setFromUnitVectors(E.clone().sub(S).normalize(), E1.clone().sub(S).normalize())
  const wasU = rootQ.clone().multiply(upper.getWorldQuaternion(Q())), wasF = rootQ.clone().multiply(fore.getWorldQuaternion(Q()))
  const parent = rootQ.clone().multiply(upper.parent!.getWorldQuaternion(Q()))
  const newU = qU.clone().multiply(wasU)
  const f = W.clone().sub(E).applyQuaternion(qU).normalize()
  const newF = Q().setFromUnitVectors(f, W1.clone().sub(E1).normalize()).multiply(qU).multiply(wasF)
  upper.quaternion.copy(parent.invert().multiply(newU))
  fore.quaternion.copy(newU.invert().multiply(newF))
  hand.quaternion.copy(newF.invert().multiply(turn))
  upper.updateMatrixWorld(true)
}

/** The nearest a glove that follows the stick comes to its own shoulder, of a whole arm (an elbow at about 135 degrees). */
const FOLD = 0.38
/** The turns of an elbow that are tried, and how far they go to each side of where it hangs (rad). */
const TURNS = 27, MOST = 2.3
/** ...and how much more an elbow is held to where it hangs while he stands at ease: upright, the blade on the ice, the glove would have it up in front of his face to spare the wrist. */
const HANG = 1.5
const _cost = new Float64Array(TURNS), _q0 = Q(), _q1 = Q(), _q2 = Q(), _q3 = Q()
/**
 * What a place for the elbow costs: `deep` in his body (share of it), the wrist's `bend` and `twist` (rad), the elbow `high` over his
 * shoulder (ft). A wrist does about 35 degrees without a thought and 60 at most; the forearm turns 80; the elbow stays below the shoulder.
 */
export function armWants(deep: number, bend: number, twist: number, high: number): number {
  const over = (x: number, most: number): number => Math.max(0, x - most) ** 2
  return 26 * Math.max(0, deep) ** 2 + 1.2 * over(bend, 0.6) + 5 * over(bend, 1.05) + 0.5 * over(twist, 1.4) + 5 * over(high, -0.15)
}

/**
 * The elbow swings about the line from shoulder to wrist until it and the forearm are clear of his chest; hand and stick
 * do not move. A hand that HOLDS the stick is fixed on it, so there the elbow also decides how the wrist is bent: it goes where the
 * forearm lies best behind the glove (`armWants`). The turn is counted from where an elbow hangs, so the way from any place to any other never goes through him.
 */
function elbowOut(rig: AthleteRig, h: Side, was: Elbow | null, dt: number, look = false, held = 0): Elbow | null {
  const B = rig.bones
  const upper = B[`upperarm_${h}`], fore = B[`forearm_${h}`], hand = B[`hand_${h}`]
  const toChest = B.chest.matrixWorld.clone().invert()
  const at = (b: THREE.Object3D): THREE.Vector3 => V().setFromMatrixPosition(b.matrixWorld).applyMatrix4(toChest)
  const S = at(upper), E = at(fore), W = at(hand)
  const low = at(B.hips).y - 0.1
  const axis = W.clone().sub(S).normalize()
  const side = Math.sign(S.x) || 1
  const pole = V().set(POLE[0] * side, POLE[1], POLE[2])
  pole.normalize().addScaledVector(axis, -pole.dot(axis))
  const sure = pole.length()
  pole.normalize()
  const arm = E.clone().sub(S)
  const foot = S.clone().addScaledVector(axis, arm.dot(axis))
  const r = E.distanceTo(foot)
  if (r < 0.02) return was
  const cross = V().crossVectors(axis, pole)
  const now = Math.atan2(E.clone().sub(foot).dot(cross), E.clone().sub(foot).dot(pole))
  const clear = (a: number): boolean => {
    const e = foot.clone().addScaledVector(pole, r * Math.cos(a)).addScaledVector(cross, r * Math.sin(a))
    if (e.x * side < 0.3 && e.y > low) return false
    for (let i = 0; i <= 7; i++) {
      const q = _n.copy(e).lerp(W, i / 8)
      if (q.y > low && (q.x / SLEEVE_ROOM[0]) ** 2 + (q.z / SLEEVE_ROOM[1]) ** 2 < 1) return false
    }
    return true
  }
  // where an arm would have its elbow with the glove held just so
  const lies = (): number => {
    const chestQ = _q0.copy(B.chest.getWorldQuaternion(_q0)).invert()
    const fq = _q1.copy(chestQ).multiply(fore.getWorldQuaternion(_q2)), hq = _q3.copy(chestQ).multiply(hand.getWorldQuaternion(_q2))
    // (near where it was, so that of two good places he keeps the one he has)
    let last = now
    if (was) { _d.copy(was.dir).applyQuaternion(_q2.setFromUnitVectors(was.axis, axis)); last = Math.atan2(_d.dot(cross), _d.dot(pole)) }
    let best = 0, low1 = Infinity
    // the hand seen from the forearm, its elbow turned by `a` about the axis: fq^-1 (cos - axis sin) hq, two fixed turns weighed
    const A = _q2.copy(fq).invert(), fx = A.x, fy = A.y, fz = A.z, fw = A.w
    A.multiply(hq)
    const Bq = _q1.set(fx, fy, fz, fw).multiply(_q0.set(-axis.x, -axis.y, -axis.z, 0)).multiply(hq)
    const span = 1 / SLEEVE_ROOM[0], deepZ = 1 / SLEEVE_ROOM[1]
    for (let i = 0; i < TURNS; i++) {
      const a = ((i - (TURNS - 1) / 2) / ((TURNS - 1) / 2)) * MOST
      const ca = r * Math.cos(a), sa = r * Math.sin(a)
      const ex = foot.x + pole.x * ca + cross.x * sa, ey = foot.y + pole.y * ca + cross.y * sa, ez = foot.z + pole.z * ca + cross.z * sa
      let near = 1
      for (let k = 0; k <= 5; k++) {
        const t = k / 6, y = ey + (W.y - ey) * t
        if (y <= low) continue
        const x = (ex + (W.x - ex) * t) * span, z = (ez + (W.z - ez) * t) * deepZ
        near = Math.min(near, x * x + z * z)
      }
      let deep = 1 - Math.sqrt(near)
      if (ey > low) deep = Math.max(deep, 0.3 - ex * side)
      // its turn about the forearm, and how far it is bent off its line
      const c = Math.cos((a - now) / 2), n = Math.sin((a - now) / 2)
      const qx = A.x * c + Bq.x * n, qy = A.y * c + Bq.y * n, qz = A.z * c + Bq.z * n, qw = A.w * c + Bq.w * n
      const bend = Math.acos(THREE.MathUtils.clamp(1 - 2 * (qx * qx + qz * qz), -1, 1))
      const twist = 2 * Math.atan2(Math.abs(qy), Math.abs(qw))
      const off = Math.abs(a - last) % (2 * Math.PI), way = off > Math.PI ? 2 * Math.PI - off : off
      _cost[i] = armWants(deep, bend, twist, ey - S.y) + (0.1 + HANG * rig.hang) * a * a + 0.12 * way * way
      if (_cost[i]! < low1) { low1 = _cost[i]!; best = i }
    }
    // (between the places tried, by how good the ones round the best are)
    let sum = 0, w = 0
    for (let i = Math.max(0, best - 2); i <= Math.min(TURNS - 1, best + 2); i++) { const k = Math.exp(-(_cost[i]! - low1) * 14); sum += k * ((i - (TURNS - 1) / 2) / ((TURNS - 1) / 2)) * MOST; w += k }
    return sum / w
  }
  // toward where it hangs, the least that clears (nowhere clear: as it hangs)
  const out = (a: number): number => {
    if (clear(a)) return a
    let bad = a
    for (let i = 1; i <= 16; i++) {
      let good = a * (1 - i / 16)
      if (!clear(good)) { bad = good; continue }
      for (let k = 0; k < 5; k++) { const mid = (good + bad) / 2; if (clear(mid)) good = mid; else bad = mid }
      return good
    }
    // (hanging it is in him too: on past it, whichever way is nearer)
    for (let i = 1; i <= 12; i++) for (const s of a > 0 ? [-1, 1] : [1, -1]) if (clear(s * i * 0.12)) return s * i * 0.12
    return a
  }
  const want = look ? now : held > 0.5 ? lies() : out(now)
  const s: Spring = [want, 0]
  if (was) {
    // (from where the elbow was, carried round with the arm: as the arm swings past the way an elbow hangs, the count turns, the elbow does not)
    const d = was.dir.clone().applyQuaternion(Q().setFromUnitVectors(was.axis, axis))
    s[0] = Math.atan2(d.dot(cross), d.dot(pole)); s[1] = was.s[1]
  }
  let off = 0
  if (was && dt > 0) {
    // (as a hand: ordinary motion as it is, a throw taken up over a few frames)
    const to = sure < 0.45 ? s[0] + THREE.MathUtils.euclideanModulo(want - s[0] + Math.PI, 2 * Math.PI) - Math.PI : want
    const v = (to + was.off * Math.exp((-Math.LN2 * dt) / 0.06) - s[0]) / dt
    const cap = (LAST_WORD.elbow / Math.max(0.3, r)) * dt
    s[1] += THREE.MathUtils.clamp(v - s[1], -cap, cap)
    s[0] += s[1] * dt
    off = s[0] - to
  }
  const is: Elbow = { s, off, axis: axis.clone(), dir: V().addScaledVector(pole, Math.cos(s[0])).addScaledVector(cross, Math.sin(s[0])) }
  const turn = s[0] - now
  if (Math.abs(turn) > 1e-3) {
    const chestQ = B.chest.getWorldQuaternion(Q())
    const held = hand.getWorldQuaternion(Q())
    const world = axis.applyQuaternion(chestQ)
    const parent = upper.parent!.getWorldQuaternion(Q())
    upper.quaternion.premultiply(Q().setFromAxisAngle(world.applyQuaternion(parent.invert()), turn))
    upper.updateMatrixWorld(true)
    hand.quaternion.copy(fore.getWorldQuaternion(Q()).invert().multiply(held))
    hand.updateMatrixWorld(true)
  }
  return is
}
